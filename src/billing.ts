// Subscriptions (Razorpay) and the video-minutes meter.
// Billing is OFF until RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set, so nothing changes for anyone before then.
// Razorpay is the source of truth for payment status: this file only mirrors it and counts minutes used.
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const envN = (k: string, d: number) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? n : d; };
export const PLAN_MINUTES = envN("PLAN_MINUTES", 45);
export const TRIAL_MAX_SEC = envN("TRIAL_MAX_SEC", 120);
export const TRIAL_MAX_RENDERS = envN("TRIAL_MAX_RENDERS", 1);
const KEY_ID = process.env.RAZORPAY_KEY_ID ?? "", KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "", HOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
const PLAN_IDS: Record<string, string> = { INR: process.env.RAZORPAY_PLAN_INR ?? "", USD: process.env.RAZORPAY_PLAN_USD ?? "" };
export const PRICES = { INR: process.env.PRICE_INR_LABEL ?? "₹1,499", USD: process.env.PRICE_USD_LABEL ?? "$20" };
export const billingOn = () => !!(KEY_ID && KEY_SECRET);

export class BillingError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }

type Sub = { id: string; status: string; currency: "INR" | "USD"; periodStart: number; periodEnd: number; cancelAtEnd: boolean };
type Account = { trialSec: number; trialRenders: number; usedSec: number; periodStart: number; sub?: Sub };
let FILE = "";
export const initBilling = (file: string) => { FILE = file; };
const load = (): Record<string, Account> => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {});
const save = (all: Record<string, Account>) => { mkdirSync(dirname(FILE), { recursive: true }); writeFileSync(FILE, JSON.stringify(all, null, 2)); };
const blank = (): Account => ({ trialSec: 0, trialRenders: 0, usedSec: 0, periodStart: 0 });
const getAcc = (uid: string) => load()[uid] ?? blank();
function update(uid: string, fn: (a: Account) => void) { const all = load(), a = all[uid] ?? blank(); fn(a); all[uid] = a; save(all); return a; }

const nowS = () => Math.floor(Date.now() / 1000);
/** Paid access: a subscription that is active, or cancelled but still inside the period that was paid for. */
const paidActive = (s?: Sub) => !!s && (s.status === "active" ? true : s.status === "cancelled" && s.periodEnd > nowS());

export function status(uid: string) {
  const a = getAcc(uid), paid = paidActive(a.sub);
  const total = PLAN_MINUTES * 60, left = Math.max(0, total - a.usedSec);
  return {
    enabled: billingOn(), prices: PRICES, currencies: (["INR", "USD"] as const).filter((k) => !!PLAN_IDS[k]), planMinutes: PLAN_MINUTES, keyId: KEY_ID,
    subscribed: paid, status: a.sub?.status ?? "none", currency: a.sub?.currency ?? null,
    renewsAt: paid && a.sub ? a.sub.periodEnd : 0, cancelAtEnd: !!a.sub?.cancelAtEnd || a.sub?.status === "cancelled",
    minutesLeft: paid ? Math.round((left / 60) * 10) / 10 : 0, minutesUsed: Math.round((a.usedSec / 60) * 10) / 10,
    knowledgeLocked: billingOn() && !paid,
    trial: { usedRenders: a.trialRenders, maxRenders: TRIAL_MAX_RENDERS, usedSec: a.trialSec, maxSec: TRIAL_MAX_SEC, available: a.trialRenders < TRIAL_MAX_RENDERS && a.trialSec < TRIAL_MAX_SEC },
  };
}

/** Product knowledge (documents, links, notes) is a paid-plan feature. Open to everyone while billing is off. */
export const knowledgeAllowed = (uid: string) => !billingOn() || paidActive(getAcc(uid).sub);
export const KNOWLEDGE_LOCKED_MSG = "Product knowledge is part of the paid plan. Subscribe to add your documents, links and notes.";

/** Throws a 402 with code "upgrade" when this account may not start another render. */
export function checkCanRender(uid: string) {
  if (!billingOn()) return;
  const a = getAcc(uid);
  if (paidActive(a.sub)) { if (a.usedSec >= PLAN_MINUTES * 60) throw new BillingError(402, `You have used all ${PLAN_MINUTES} minutes in this billing period. They reset when your plan renews.`, "upgrade"); return; }
  if (a.trialRenders < TRIAL_MAX_RENDERS && a.trialSec < TRIAL_MAX_SEC) return;
  throw new BillingError(402, a.sub ? "Your subscription is not active. Update your payment to keep making videos." : "You have used your free trial video. Subscribe to keep making videos.", "upgrade");
}
/** Call after a render finishes, with the finished video's length. */
export function recordRender(uid: string, seconds: number) {
  if (!billingOn()) return;
  const sec = Math.max(0, Math.round(seconds));
  update(uid, (a) => { if (paidActive(a.sub)) a.usedSec += sec; else { a.trialSec += sec; a.trialRenders += 1; } });
}

// ----- Razorpay -----
const auth = () => "Basic " + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString("base64");
async function rz(method: string, path: string, body?: unknown) {
  const r = await fetch("https://api.razorpay.com" + path, { method, signal: AbortSignal.timeout(15_000), headers: { authorization: auth(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = (await r.json().catch(() => ({}))) as { error?: { description?: string } } & Record<string, unknown>;
  if (!r.ok) { console.log("RAZORPAY ERROR", r.status, j.error?.description); throw new BillingError(502, "The payment service could not complete that. Please try again in a moment."); }
  return j;
}
const sameHex = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function startSubscription(uid: string, currency: string) {
  if (!billingOn()) throw new BillingError(503, "Payments are not switched on yet.");
  if (currency !== "INR" && currency !== "USD") throw new BillingError(400, "Choose INR or USD.");
  if (!PLAN_IDS[currency]) throw new BillingError(503, `The ${currency} plan is not set up yet.`);
  if (paidActive(getAcc(uid).sub)) throw new BillingError(409, "You already have an active subscription.");
  const s = (await rz("POST", "/v1/subscriptions", { plan_id: PLAN_IDS[currency], total_count: 120, customer_notify: 1, notes: { uid } })) as { id: string };
  update(uid, (a) => { a.sub = { id: s.id, status: "created", currency: currency as "INR" | "USD", periodStart: 0, periodEnd: 0, cancelAtEnd: false }; });
  return { subscriptionId: s.id, keyId: KEY_ID };
}
type RzSub = { id: string; status: string; current_start?: number; current_end?: number; notes?: { uid?: string }; ended_at?: number };
function apply(uid: string, s: RzSub) {
  update(uid, (a) => {
    const cur = a.sub, start = s.current_start ?? cur?.periodStart ?? 0;
    if (start && start !== a.periodStart) { a.usedSec = 0; a.periodStart = start; } // new billing period: minutes reset
    a.sub = { id: s.id, status: s.status, currency: cur?.currency ?? "USD", periodStart: start, periodEnd: s.current_end ?? cur?.periodEnd ?? 0, cancelAtEnd: s.status === "cancelled" ? true : cur?.cancelAtEnd ?? false };
  });
}
/** The browser reports a finished payment; check Razorpay's signature, then read the real state from Razorpay. */
export async function confirmPayment(uid: string, p: { razorpay_payment_id?: string; razorpay_subscription_id?: string; razorpay_signature?: string }) {
  const { razorpay_payment_id: pay, razorpay_subscription_id: sid, razorpay_signature: sig } = p;
  if (!pay || !sid || !sig) throw new BillingError(400, "Missing payment details.");
  const mine = getAcc(uid).sub?.id;
  if (mine !== sid) throw new BillingError(403, "That subscription does not belong to this account.");
  const want = createHmac("sha256", KEY_SECRET).update(`${pay}|${sid}`).digest("hex");
  if (!sameHex(want, sig)) throw new BillingError(400, "The payment could not be verified.");
  apply(uid, (await rz("GET", `/v1/subscriptions/${sid}`)) as RzSub);
  return status(uid);
}
export async function cancelSubscription(uid: string) {
  const s = getAcc(uid).sub;
  if (!s || !paidActive(s)) throw new BillingError(400, "There is no active subscription to cancel.");
  await rz("POST", `/v1/subscriptions/${s.id}/cancel`, { cancel_at_cycle_end: 1 });
  update(uid, (a) => { if (a.sub) a.sub.cancelAtEnd = true; });
  return status(uid);
}
/** Razorpay webhook: verified by signature over the raw body. Returns false if the signature is wrong. */
export function handleWebhook(raw: string, signature: string): boolean {
  if (!HOOK_SECRET || !signature || !sameHex(createHmac("sha256", HOOK_SECRET).update(raw).digest("hex"), signature)) return false;
  let ev: { event?: string; payload?: { subscription?: { entity?: RzSub } } };
  try { ev = JSON.parse(raw); } catch { return true; }
  const s = ev.payload?.subscription?.entity;
  if (!ev.event?.startsWith("subscription.") || !s) return true;
  const all = load();
  const uid = s.notes?.uid ?? Object.keys(all).find((k) => all[k].sub?.id === s.id);
  if (uid && all[uid]?.sub?.id === s.id) apply(uid, s);
  return true;
}
