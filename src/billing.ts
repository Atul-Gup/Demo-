// Subscriptions (Razorpay) and the video-minutes meter.
// Billing is OFF until RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are set, so nothing changes for anyone before then.
// Razorpay is the source of truth for payment status: this file only mirrors it and counts minutes used.
import { createHmac, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, mkdirSync } from "node:fs";
import { writeJsonAtomic } from "./safe.js";
import { dirname } from "node:path";

const envN = (k: string, d: number) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? n : d; };
export const PLAN_MINUTES = envN("PLAN_MINUTES", 45);
export const TRIAL_MAX_SEC = envN("TRIAL_MAX_SEC", 120);
export const TRIAL_MAX_RENDERS = envN("TRIAL_MAX_RENDERS", 1);
export const TRIAL_DAYS = envN("TRIAL_DAYS", 7);
const KEY_ID = process.env.RAZORPAY_KEY_ID ?? "", KEY_SECRET = process.env.RAZORPAY_KEY_SECRET ?? "", HOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
const PLAN_IDS: Record<string, string> = { INR: process.env.RAZORPAY_PLAN_INR ?? "", USD: process.env.RAZORPAY_PLAN_USD ?? "" };
export const PRICES = { INR: process.env.PRICE_INR_LABEL ?? "₹1,499", USD: process.env.PRICE_USD_LABEL ?? "$20" };
export const billingOn = () => !!(KEY_ID && KEY_SECRET);

/** Plans. "pro" is the original plan. "starter" is the smaller one: fewer minutes, same product knowledge, no teammates. */
export type Tier = "starter" | "pro";
export const TIERS: Record<Tier, { name: string; minutes: number; team: boolean; planIds: Record<string, string>; prices: Record<string, string> }> = {
  starter: { name: "Starter", minutes: envN("STARTER_PLAN_MINUTES", 10), team: false, planIds: { INR: process.env.RAZORPAY_PLAN_INR_STARTER ?? "", USD: process.env.RAZORPAY_PLAN_USD_STARTER ?? "" }, prices: { INR: process.env.PRICE_INR_STARTER_LABEL ?? "₹499", USD: process.env.PRICE_USD_STARTER_LABEL ?? "" } },
  pro: { name: "Pro", minutes: PLAN_MINUTES, team: true, planIds: PLAN_IDS, prices: PRICES },
};
const isTier = (x: unknown): x is Tier => x === "starter" || x === "pro";

export class BillingError extends Error { constructor(public status: number, msg: string, public code?: string) { super(msg); } }

type Sub = { id: string; tier?: Tier; status: string; currency: "INR" | "USD"; periodStart: number; periodEnd: number; cancelAtEnd: boolean };
type Account = { trialStart?: number; trialSec: number; trialRenders: number; usedSec: number; periodStart: number; sub?: Sub; choice?: "trial" | "paid" };
let FILE = "";
export const initBilling = (file: string) => { FILE = file; };
const load = (): Record<string, Account> => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {});
const save = (all: Record<string, Account>) => { mkdirSync(dirname(FILE), { recursive: true }); writeJsonAtomic(FILE, all); };
const blank = (): Account => ({ trialSec: 0, trialRenders: 0, usedSec: 0, periodStart: 0 });
const getAcc = (uid: string) => load()[uid] ?? blank();
/** Plan of a paid account. Subscriptions made before plans existed have no tier and are Pro. */
const tierOf = (a: Account): Tier => (isTier(a.sub?.tier) ? a.sub.tier : "pro");
const minutesOf = (a: Account) => TIERS[tierOf(a)].minutes;
function update(uid: string, fn: (a: Account) => void) { const all = load(), a = all[uid] ?? blank(); fn(a); all[uid] = a; save(all); return a; }

const nowS = () => Math.floor(Date.now() / 1000);
/** Paid access: a subscription that is active, or cancelled but still inside the period that was paid for. */
const paidActive = (s?: Sub) => !!s && (s.status === "active" ? true : s.status === "cancelled" && s.periodEnd > nowS());

/** The trial clock starts the first time the account is seen. Paid accounts do not need one. */
const trialEnd = (a: Account) => (a.trialStart ?? nowS()) + TRIAL_DAYS * 86400;
const trialOver = (a: Account) => !!a.trialStart && nowS() > trialEnd(a);

export function status(uid: string) {
  let a = getAcc(uid);
  if (!a.trialStart && !paidActive(a.sub)) a = update(uid, (x) => { x.trialStart = nowS(); });
  const paid = paidActive(a.sub);
  const expired = !paid && trialOver(a), endsAt = trialEnd(a);
  const total = minutesOf(a) * 60, left = Math.max(0, total - a.usedSec);
  return {
    enabled: billingOn(), prices: PRICES, currencies: (["INR", "USD"] as const).filter((k) => !!PLAN_IDS[k]), planMinutes: minutesOf(a), keyId: KEY_ID,
    tier: paid ? tierOf(a) : null, teamAllowed: !billingOn() || (paid && TIERS[tierOf(a)].team),
    plans: (Object.keys(TIERS) as Tier[]).map((id) => { const T = TIERS[id], cs = (["INR", "USD"] as const).filter((k) => !!T.planIds[k] && !!T.prices[k]); return { id, name: T.name, minutes: T.minutes, team: T.team, currencies: cs, prices: T.prices }; }).filter((p) => p.currencies.length),
    subscribed: paid, status: a.sub?.status ?? "none", currency: a.sub?.currency ?? null,
    renewsAt: paid && a.sub ? a.sub.periodEnd : 0, cancelAtEnd: !!a.sub?.cancelAtEnd || a.sub?.status === "cancelled",
    minutesLeft: paid ? Math.round((left / 60) * 10) / 10 : 0, minutesUsed: Math.round((a.usedSec / 60) * 10) / 10,
    knowledgeLocked: billingOn() && !paid,
    choice: paid ? "paid" : a.choice ?? null, // what the customer picked on first login
    trialMinutesLeft: Math.round((Math.max(0, TRIAL_MAX_SEC - a.trialSec) / 60) * 10) / 10, trialMinutesUsed: Math.round((Math.min(a.trialSec, TRIAL_MAX_SEC) / 60) * 10) / 10,
    videoSecondsLeft: billingOn() ? (paid ? left : Math.max(0, TRIAL_MAX_SEC - a.trialSec)) : null, // the longest video this account may still make
 trialMinutes: Math.round((TRIAL_MAX_SEC / 60) * 10) / 10,
    trial: { usedRenders: a.trialRenders, maxRenders: TRIAL_MAX_RENDERS, usedSec: a.trialSec, maxSec: TRIAL_MAX_SEC, days: TRIAL_DAYS, endsAt, daysLeft: expired ? 0 : Math.max(1, Math.ceil((endsAt - nowS()) / 86400)), expired, available: !expired && a.trialRenders < TRIAL_MAX_RENDERS && a.trialSec < TRIAL_MAX_SEC },
  };
}

/** Owner dashboard: every account's plan and usage. */
export function allAccountSummaries(): Record<string, { plan: "paid" | "lapsed" | "trial"; subStatus: string; currency: string | null; renewsAt: number; cancelling: boolean; trialRenders: number; trialMin: number; usedMin: number; choice: string | null }> {
  const out: ReturnType<typeof allAccountSummaries> = {};
  for (const [uid, a] of Object.entries(load())) {
    const paid = paidActive(a.sub);
    out[uid] = { plan: paid ? "paid" : a.sub && a.sub.status !== "created" ? "lapsed" : "trial", subStatus: a.sub?.status ?? "none", currency: a.sub?.currency ?? null, renewsAt: paid ? a.sub!.periodEnd : 0, cancelling: !!a.sub?.cancelAtEnd, trialRenders: a.trialRenders, trialMin: Math.round((a.trialSec / 60) * 10) / 10, usedMin: Math.round((a.usedSec / 60) * 10) / 10, choice: a.choice ?? null };
  }
  return out;
}

/** Product knowledge (documents, links, notes) is a paid-plan feature. Open to everyone while billing is off. */
export const knowledgeAllowed = (uid: string) => !billingOn() || paidActive(getAcc(uid).sub);
/** Inviting teammates is part of the Pro plan only. Open to everyone while billing is off. */
export const teamAllowed = (uid: string) => { if (!billingOn()) return true; const a = getAcc(uid); return paidActive(a.sub) && TIERS[tierOf(a)].team; };
export const KNOWLEDGE_LOCKED_MSG = "Product knowledge is part of the paid plan. Subscribe to add your documents, links and notes.";

/** Remember the first-login choice. "paid" is only a stated intent; payment status still comes from Razorpay. */
export function setChoice(uid: string, choice: string) { if (choice === "trial" || choice === "paid") update(uid, (a) => { a.choice = choice; }); }

/** Throws a 402 with code "upgrade" when this account may not start another render. */
export function checkCanRender(uid: string) {
  if (!billingOn()) return;
  const a = getAcc(uid);
  if (paidActive(a.sub)) { if (a.usedSec >= minutesOf(a) * 60) throw new BillingError(402, `You have used all ${minutesOf(a)} minutes in this billing period. They reset when your plan renews.`, "upgrade"); return; }
  if (!a.trialStart) update(uid, (x) => { x.trialStart = nowS(); });
  else if (trialOver(a)) throw new BillingError(402, `Your ${TRIAL_DAYS}-day free trial has ended. Subscribe to keep making videos.`, "upgrade");
  if (a.trialRenders < TRIAL_MAX_RENDERS && a.trialSec < TRIAL_MAX_SEC) return;
  throw new BillingError(402, a.sub ? "Your subscription is not active. Update your payment to keep making videos." : "You have used your free trial video. Subscribe to keep making videos.", "upgrade");
}
/** Seconds of video this account may still make (trial minutes, or what is left of the plan), or null when billing is off. A video may not run past this. */
export function renderSecondsLeft(uid: string): { left: number; paid: boolean } | null {
  if (!billingOn()) return null;
  const a = getAcc(uid);
  return paidActive(a.sub) ? { left: Math.max(0, minutesOf(a) * 60 - a.usedSec), paid: true } : { left: Math.max(0, TRIAL_MAX_SEC - a.trialSec), paid: false };
}
/** Call after a render finishes, with the finished video's length. */
// Minutes are counted even while billing is off, so the sidebar meter is right from the first video. Limits are only enforced once billing is on.
export function recordRender(uid: string, seconds: number) {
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

export async function startSubscription(uid: string, currency: string, planId = "pro") {
  if (!billingOn()) throw new BillingError(503, "Payments are not switched on yet.");
  if (currency !== "INR" && currency !== "USD") throw new BillingError(400, "Choose INR or USD.");
  const tier: Tier = isTier(planId) ? planId : "pro", T = TIERS[tier];
  if (!T.planIds[currency]) throw new BillingError(503, `The ${T.name} plan is not set up in ${currency} yet.`);
  if (paidActive(getAcc(uid).sub)) throw new BillingError(409, "You already have an active subscription.");
  const s = (await rz("POST", "/v1/subscriptions", { plan_id: T.planIds[currency], total_count: 120, customer_notify: 1, notes: { uid, tier } })) as { id: string };
  update(uid, (a) => { a.sub = { id: s.id, tier, status: "created", currency: currency as "INR" | "USD", periodStart: 0, periodEnd: 0, cancelAtEnd: false }; });
  return { subscriptionId: s.id, keyId: KEY_ID };
}
type RzSub = { id: string; status: string; current_start?: number; current_end?: number; notes?: { uid?: string }; ended_at?: number };
function apply(uid: string, s: RzSub) {
  update(uid, (a) => {
    const cur = a.sub, start = s.current_start ?? cur?.periodStart ?? 0;
    if (start && start !== a.periodStart) { a.usedSec = 0; a.periodStart = start; } // new billing period: minutes reset
    a.sub = { id: s.id, tier: cur?.tier, status: s.status, currency: cur?.currency ?? "USD", periodStart: start, periodEnd: s.current_end ?? cur?.periodEnd ?? 0, cancelAtEnd: s.status === "cancelled" ? true : cur?.cancelAtEnd ?? false };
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
