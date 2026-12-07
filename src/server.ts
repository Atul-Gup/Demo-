import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { execFileSync } from "node:child_process";
import { copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { extname, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  PROJECTS_DIR, analyzeRecording, approveScript, compileKnowledge, generateScript, ingest, outPath, projectPath,
  renderVideo, voicePreview, type ScriptOptions,
} from "./pipeline.js";
import { listVoices } from "./voices.js";
import { summarize, withLedger } from "./usage.js";
import { BillingError, KNOWLEDGE_LOCKED_MSG, billingOn, knowledgeAllowed, teamAllowed, cancelSubscription, checkCanRender, renderSecondsLeft, confirmPayment, handleWebhook, initBilling, recordRender, allAccountSummaries, setChoice, startSubscription, status as billingStatus } from "./billing.js";
import { assetPath, cleanBrand, clientIp, cropOf, execFileP, makeLimiter, readJsonSafe, writeJsonAtomic } from "./safe.js";
import { BG_STYLES, defaultStyleFor, previewBackground, resolveBrandInfo } from "./backgrounds.js";

const app = new Hono();
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? "127.0.0.1"; // Railway: HOST=0.0.0.0
const WEB = resolve("web");

// ---------- CORS (Vercel front end) and password gate ----------
// ALLOWED_ORIGINS: comma-separated, e.g. https://demoforge.vercel.app. Unset = same-origin only (local use).
const ORIGINS = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim().replace(/\/$/, "")).filter(Boolean);
app.use("*", async (c, next) => {
  const origin = c.req.header("origin");
  const ok = !!origin && ORIGINS.includes(origin);
  if (c.req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: ok ? { "access-control-allow-origin": origin!, "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-max-age": "86400", vary: "origin" } : {},
    });
  }
  await next();
  if (ok) { c.res.headers.set("access-control-allow-origin", origin!); c.res.headers.append("vary", "origin"); }
  c.res.headers.set("x-content-type-options", "nosniff");
  c.res.headers.set("referrer-policy", "no-referrer");
});

// APP_PASSWORD unset = open (local use). Set = every /api and /files call needs a token from /api/login.
const APP_PASSWORD = process.env.APP_PASSWORD ?? "";
// Optional second shared password (staging only): signs in as an ordinary customer, so the trial meter, limits and first-login choice can be tried.
const APP_PASSWORD_USER = process.env.APP_PASSWORD_USER ?? "";
const TEST_USER_UID = "test-user-0001";
const makeToken = (kind = "demoforge-session") => createHmac("sha256", process.env.AUTH_SECRET ?? APP_PASSWORD).update(kind).digest("hex");
const sameStr = (x: string, y: string) => { const a = Buffer.from(x), b = Buffer.from(y); return a.length === b.length && timingSafeEqual(a, b); };
const tokenOk = (t: string | undefined | null) => !!t && sameStr(t, makeToken());
const userTokenOk = (t: string | undefined | null) => !!t && !!APP_PASSWORD_USER && sameStr(t, makeToken("demoforge-session-user"));
const loginFails = makeLimiter(10, 15 * 60_000); // wrong passwords per address
app.get("/health", (c) => c.text("ok"));
app.post("/api/login", async (c) => {
  if (!APP_PASSWORD) return SUPABASE_URL ? c.json({ error: "Wrong password" }, 401) : c.json({ token: "", open: true });
  const ip = clientIp(c.req.header);
  if (loginFails.full(ip)) throw new HttpError(429, "Too many wrong passwords. Try again in 15 minutes.");
  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: "" }));
  if (APP_PASSWORD_USER && sameStr(password ?? "", APP_PASSWORD_USER)) { loginFails.clear(ip); return c.json({ token: makeToken("demoforge-session-user") }); }
  if (!sameStr(password ?? "", APP_PASSWORD)) {
    loginFails.add(ip);
    return c.json({ error: "Wrong password" }, 401);
  }
  loginFails.clear(ip);
  return c.json({ token: makeToken() });
});

// Customer sign-in (Google, email link) is handled by Supabase Auth. The browser gets a Supabase access token;
// we ask Supabase who it belongs to (works for any signing key) and cache the answer briefly.
const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY ?? "";
const AUTH_ON = !!APP_PASSWORD || !!SUPABASE_URL;
// Private beta: only these emails may use the app. Empty list = nobody signs in with Supabase (closed by default).
const ALLOWED_EMAILS = new Set((process.env.ALLOWED_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
// The owner's own sign-in: these emails act as admin (see every project and the access requests).
// OPEN_SIGNUP=1: anyone with a confirmed email may create an account and use the free trial. Off = invite-only (the list above).
const OPEN_SIGNUP = process.env.OPEN_SIGNUP === "1";
const ADMIN_EMAILS = new Set((process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
type Who = { uid: string; ok: boolean; exp: number; email: string; member: boolean };
const userCache = new Map<string, Who>();
// Teams: an account owner can add teammates by email. A teammate signs in with their own login but works inside the owner's account.
// Stored as { ownerKey: [emails] }, where ownerKey is "admin" for the platform owner or the owner's user id.
const TEAMS_FILE = join(PROJECTS_DIR, ".teams.json");
const MAX_TEAM = 10;
const readTeams = () => readJson<Record<string, string[]>>(TEAMS_FILE, {});
/** If this email was added by an owner, returns that owner's key. */
const teamOwnerOf = (em: string) => { const t = readTeams(); return Object.keys(t).find((k) => t[k].includes(em)); };
/** Teammates of the platform owner work as "team-admin": they see only projects the admin owns, never other customers'. */
const wsUid = (ownerKey: string) => (ownerKey === "admin" ? "team-admin" : ownerKey);
/** Returns the user id, "" when the person is signed in but not invited, or null when the token is bad. */
async function supabaseUser(t: string): Promise<string | null> {
  const hit = userCache.get(t);
  if (hit && hit.exp > Date.now()) return hit.ok ? hit.uid : "";
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { authorization: "Bearer " + t, apikey: SUPABASE_KEY } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null; confirmed_at?: string | null };
    if (!u.id) return null;
    const em = (u.email ?? "").toLowerCase();
    const isAdmin = !!em && ADMIN_EMAILS.has(em);
    const owner = !!em && (isAdmin || ALLOWED_EMAILS.has(em) || (OPEN_SIGNUP && !!(u.email_confirmed_at || u.confirmed_at)));
    const tk = owner ? undefined : em ? teamOwnerOf(em) : undefined;
    const ok = owner || !!tk;
    const uid = isAdmin ? "admin" : owner ? u.id : tk ? wsUid(tk) : u.id;
    if (userCache.size > 500) userCache.clear();
    userCache.set(t, { uid, ok, exp: Date.now() + 60_000, email: em, member: !owner && !!tk });
    return ok ? uid : "";
  } catch (e) { console.error("supabase check failed:", (e as Error).message); return null; }
}
/** Who is calling: "admin" (the shared password, or local use) or a Supabase user id. */
const uidOf = new WeakMap<Request, string>();
const ownerFile = (p: string) => join(projectPath(p), "owner.json");
const ownerOf = (p: string) => readJson<{ uid?: string }>(ownerFile(p), {}).uid ?? "admin";
const canSee = (uid: string, p: string) => uid === "admin" || ownerOf(p) === realUid(uid) || ownerOf(p) === uid;
// Each customer's projects live under their own prefix, so two customers can both have a project called "Acme".
// The admin works with the raw folder names and sees everyone's.
const realUid = (uid: string) => (uid === "team-admin" ? "admin" : uid);
const pfxOf = (uid: string) => (realUid(uid) === "admin" ? "" : uid.replace(/-/g, "").slice(0, 12) + "__");
const uidFor = (c: { req: { raw: Request } }) => uidOf.get(c.req.raw) ?? "admin";
const proj = (c: { req: { raw: Request; param: (k: string) => string } }) => pfxOf(uidFor(c)) + safe(c.req.param("p"));

app.get("/api/auth-config", (c) => c.json({ password: !!APP_PASSWORD, openSignup: OPEN_SIGNUP, supabase: SUPABASE_URL ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null }));
app.use("*", async (c, next) => {
  const p = c.req.path;
  if (!(p.startsWith("/api/") || p.startsWith("/files/")) || p === "/api/login" || p === "/api/auth-config" || p === "/api/request-access" || p === "/api/invited" || p.startsWith("/api/invite/") || p === "/api/billing/webhook") return next();
  if (!AUTH_ON) { uidOf.set(c.req.raw, "admin"); return next(); }
  const t = c.req.header("authorization")?.replace(/^Bearer /, "") || c.req.query("token") || "";
  let uid: string | null = null;
  if (APP_PASSWORD && tokenOk(t)) uid = "admin";
  else if (APP_PASSWORD && userTokenOk(t)) uid = TEST_USER_UID;
  else if (SUPABASE_URL && t.split(".").length === 3) uid = await supabaseUser(t);
  if (uid === "") return c.json({ error: "Demoripple is invite-only right now. Your account is not on the list yet.", code: "invite" }, 403);
  if (!uid) return c.json({ error: "Login required" }, 401);
  uidOf.set(c.req.raw, uid);
  // Every project route carries the project name: /api/projects/:p/... or /files/:p/...
  const seg = p.startsWith("/api/projects/") ? p.split("/")[3] : p.startsWith("/files/") ? p.split("/")[2] : "";
  if (seg) {
    let name = seg; try { name = decodeURIComponent(seg); } catch {}
    const internal = pfxOf(uid) + name;
    if (existsSync(projectPath(internal)) && !canSee(uid, internal)) return c.json({ error: "Project not found" }, 404);
  }
  return next();
});

// ---------- helpers ----------
const safe = (s: string) => {
  if (!s || !String(s).trim()) throw new HttpError(400, "Enter a name.");
  if (s.length > 60) throw new HttpError(400, "That name is too long. Use 60 characters or fewer.");
  if (s.includes("..") || !/^[\w .\-()]+$/.test(s)) throw new HttpError(400, "Use only letters, numbers, spaces, dots, dashes and brackets in the name.");
  return s;
};
class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }
const ledger = (p: string, rec: string) => join(outPath(p, rec), "usage.json");
const SHARES_FILE = join(PROJECTS_DIR, ".shares.json");
const readJson = readJsonSafe;
const writeJson = writeJsonAtomic;
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".mp4": "video/mp4", ".webm": "video/webm", ".wav": "audio/wav", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".json": "application/json",
};

function sendFile(file: string, range?: string | null): Response {
  if (!existsSync(file) || !statSync(file).isFile()) return new Response("Not found", { status: 404 });
  const size = statSync(file).size;
  const type = MIME[extname(file).toLowerCase()] ?? "application/octet-stream";
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      // "bytes=-500" means the last 500 bytes; a start past the end of the file is refused.
      const suffix = !m[1] && m[2];
      const start = suffix ? Math.max(0, size - Number(m[2])) : m[1] ? Number(m[1]) : 0;
      const end = suffix || !m[2] ? size - 1 : Math.min(Number(m[2]), size - 1);
      if (start >= size || start > end) return new Response("Range not satisfiable", { status: 416, headers: { "content-range": `bytes */${size}` } });
      return new Response(Readable.toWeb(createReadStream(file, { start, end })) as unknown as ReadableStream, {
        status: 206,
        headers: { "content-type": type, "content-range": `bytes ${start}-${end}/${size}`, "accept-ranges": "bytes", "content-length": String(end - start + 1) },
      });
    }
  }
  return new Response(Readable.toWeb(createReadStream(file)) as unknown as ReadableStream, {
    headers: { "content-type": type, "content-length": String(size), "accept-ranges": "bytes", "cache-control": "no-cache" },
  });
}

// ---------- limits: file sizes, storage per customer, free space ----------
const MB = 1024 * 1024;
const envN = (k: string, d: number) => { const n = Number(process.env[k]); return Number.isFinite(n) && n > 0 ? n : d; };
const MAX_VIDEO_MB = envN("MAX_VIDEO_MB", 300), MAX_ASSET_MB = envN("MAX_ASSET_MB", 15), MAX_KNOWLEDGE_MB = envN("MAX_KNOWLEDGE_MB", 25);
const USER_QUOTA_MB = envN("USER_QUOTA_MB", 150); // each customer's projects together (the owner is exempt)
const MIN_FREE_MB = envN("MIN_FREE_MB", 80); // always keep this much of the disk free
function dirSize(d: string): number {
  let n = 0;
  try { for (const e of readdirSync(d, { withFileTypes: true })) n += e.isDirectory() ? dirSize(join(d, e.name)) : statSync(join(d, e.name)).size; } catch { /* gone */ }
  return n;
}
const usedBy = (uid: string) => { const pfx = pfxOf(uid); return readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name.startsWith(pfx)).reduce((n, e) => n + dirSize(join(PROJECTS_DIR, e.name)), 0); };
const freeBytes = () => { try { const s = statfsSync(PROJECTS_DIR); return s.bavail * s.bsize; } catch { return Infinity; } };
/** Saves an upload, refusing files that are too big, a customer who is over their storage, or a nearly full disk. A cut-off upload leaves nothing behind. */
async function saveBody(c: { req: { raw: Request } }, dest: string, maxMb: number) {
  const req = c.req.raw;
  if (!req.body) throw new HttpError(400, "That file is empty. Choose a different file.");
  mkdirSync(PROJECTS_DIR, { recursive: true });
  const uid = uidOf.get(req) ?? "admin", len = Number(req.headers.get("content-length")) || 0;
  const tooBig = new HttpError(413, `That file is too large. The limit is ${maxMb} MB.`);
  const full = new HttpError(413, `Your storage is full (${USER_QUOTA_MB} MB). Delete a video or file you no longer need, then try again.`);
  const low = new HttpError(503, "We are low on storage right now. Please try again later.");
  let room = maxMb * MB, why = tooBig;
  if (realUid(uid) !== "admin") { const left = Math.max(0, USER_QUOTA_MB * MB - usedBy(uid)); if (left < room) { room = left; why = full; } }
  const free = freeBytes() - MIN_FREE_MB * MB;
  if (free < room) { room = Math.max(0, free); why = low; }
  if (room <= 0 || (len && len > room)) throw why;
  mkdirSync(resolve(dest, ".."), { recursive: true });
  let n = 0;
  const counter = new Transform({ transform(chunk, _e, cb) { n += chunk.length; n > room ? cb(why) : cb(null, chunk); } });
  try { await pipeline(Readable.fromWeb(req.body as never), counter, createWriteStream(dest)); }
  catch (e) { rmSync(dest, { force: true }); throw e instanceof HttpError ? e : new HttpError(400, "The upload was interrupted. Please try again."); }
}
/** Half-finished uploads left by a restart are removed. */
function sweepTemp() {
  try {
    for (const d of readdirSync(PROJECTS_DIR, { withFileTypes: true })) {
      const rd = join(PROJECTS_DIR, d.name, "recordings");
      if (!d.isDirectory() || !existsSync(rd)) continue;
      for (const f of readdirSync(rd)) if (f.startsWith("_upload_") && Date.now() - statSync(join(rd, f)).mtimeMs > 3600_000) rmSync(join(rd, f), { force: true });
    }
  } catch { /* nothing to sweep */ }
}
sweepTemp();
// Heavy AI work is capped per customer per day (the owner is exempt) so a bug or a bad actor cannot run up the bill.
const DAILY: Record<string, { max: number; all: number; label: string }> = {
  analyze: { max: envN("LIMIT_ANALYZE_DAY", 10), all: envN("LIMIT_ANALYZE_DAY_ALL", 300), label: "video analyses" },
  script: { max: envN("LIMIT_SCRIPT_DAY", 15), all: envN("LIMIT_SCRIPT_DAY_ALL", 500), label: "script writes" },
  render: { max: envN("LIMIT_RENDER_DAY", 6), all: envN("LIMIT_RENDER_DAY_ALL", 150), label: "video renders" },
};
const COUNTS_FILE = join(PROJECTS_DIR, ".daily-counts.json");
function spend(uid: string, kind: string) {
  if (realUid(uid) === "admin") return;
  const day = new Date().toISOString().slice(0, 10), k = `${day}|${uid}`;
  const all = Object.fromEntries(Object.entries(readJson<Record<string, Record<string, number>>>(COUNTS_FILE, {})).filter(([key]) => key.startsWith(day)));
  const used = all[k]?.[kind] ?? 0;
  // One cap across every customer, so many free accounts together cannot run up the AI and voice bill.
  const gk = `${day}|*all`, total = all[gk]?.[kind] ?? 0;
  if (total >= DAILY[kind].all) throw new HttpError(429, "Demoripple is very busy today and has reached its daily limit. Please try again tomorrow, or contact us.");
  if (used >= DAILY[kind].max) throw new HttpError(429, `You have reached today's limit of ${DAILY[kind].max} ${DAILY[kind].label}. It resets at midnight UTC. Contact us if you need more.`);
  all[k] = { ...all[k], [kind]: used + 1 };
  all[gk] = { ...all[gk], [kind]: total + 1 };
  mkdirSync(PROJECTS_DIR, { recursive: true });
  writeJson(COUNTS_FILE, all);
}
const previewHits = makeLimiter(40, 3600_000), previewAll = makeLimiter(envN("LIMIT_PREVIEW_HOUR_ALL", 600), 3600_000);

// ---------- jobs (one heavy job at a time: the laptop is small) ----------
interface Job { id: string; title: string; status: "queued" | "running" | "done" | "error"; log: string[]; stage?: string; pct: number; error?: string; result?: unknown }
const jobs = new Map<string, Job>();
const jobInfo = new Map<string, { uid: string; key?: string; at: number }>(); // who owns a job, what it is for, when it started
const MAX_QUEUE = envN("MAX_QUEUE", 8);
let chain: Promise<unknown> = Promise.resolve();
/** key: a second request for the same work while it is still queued or running gets the same job, not a second paid run. */
function startJob(c: { req: { raw: Request } }, title: string, fn: (log: (m: string, pct?: number) => void) => Promise<unknown>, opts: { key?: string; kind?: string } = {}): Job {
  const uid = uidOf.get(c.req.raw) ?? "admin";
  for (const [id, i] of jobInfo) if (Date.now() - i.at > 3600_000 && jobs.get(id)?.status !== "running" && jobs.get(id)?.status !== "queued") { jobs.delete(id); jobInfo.delete(id); }
  if (opts.key) for (const [id, i] of jobInfo) { const j = jobs.get(id); if (i.key === opts.key && j && (j.status === "queued" || j.status === "running")) return j; }
  if ([...jobs.values()].filter((j) => j.status === "queued" || j.status === "running").length >= MAX_QUEUE) throw new HttpError(429, "Demoripple is busy right now. Please try again in a few minutes.");
  if (opts.kind) spend(uid, opts.kind);
  const job: Job = { id: Math.random().toString(36).slice(2, 10), title, status: "queued", log: [], pct: 0 };
  jobs.set(job.id, job); jobInfo.set(job.id, { uid, key: opts.key, at: Date.now() });
  chain = chain.then(async () => {
    job.status = "running";
    try { job.result = await fn((m, pct) => { job.log.push(m); if (pct !== undefined) { job.stage = m; job.pct = Math.max(job.pct, pct); } }); job.pct = 100; job.status = "done"; }
    catch (e) { console.error(e); job.status = "error"; job.error = customerMessage(e); }
  });
  return job;
}

/** Customers never see vendor names, keys or raw provider errors. Details go to the server log only. */
function customerMessage(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/sarvam|elevenlabs|anthropic|claude|api[_ ]?key|credit|rate.?limit|overload|HTTP \d{3}|ECONN|ETIMEDOUT|fetch failed/i.test(m)) return "Our AI service had a problem. Please try again in a minute.";
  return m;
}

// ---------- projects ----------
const defaultBrand = (name: string) => ({
  name, tagline: "", website: "", logo: "", fontFile: "", font: "", template: "gradient-window",
  // Product palette until the customer sets their own brand kit.
  colors: { primary: "#1E1B4B", secondary: "#EC4899", background: "#FFFFFF", accent: "#6366F1" },
});

app.get("/api/voices", async (c) => c.json((await listVoices()).map(({ id, label, gender, useCases, tone, recommended, profiled }) => ({ id, label, gender, useCases, tone, recommended, profiled }))));

app.get("/api/projects", (c) => {
  mkdirSync(PROJECTS_DIR, { recursive: true });
  const uid = uidOf.get(c.req.raw) ?? "admin", pfx = pfxOf(uid);
  const list = readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && canSee(uid, d.name) && d.name.startsWith(pfx)).map((d) => {
    const brand = readJson<{ name?: string; logo?: string }>(join(PROJECTS_DIR, d.name, "brand.json"), {});
    const recs = existsSync(join(PROJECTS_DIR, d.name, "recordings")) ? readdirSync(join(PROJECTS_DIR, d.name, "recordings")).filter((f) => f.endsWith(".mp4")).length : 0;
    const shown = d.name.slice(pfx.length);
    return { id: shown, name: brand.name ?? shown, logo: brand.logo ? `/files/${shown}/${brand.logo}` : null, recordings: recs };
  });
  return c.json(list);
});

app.post("/api/projects", async (c) => {
  const body = await c.req.json<{ name?: string }>().catch(() => ({}) as { name?: string });
  const shown = safe(String(body.name ?? "").trim());
  const id = pfxOf(uidFor(c)) + shown;
  const dir = projectPath(id);
  if (existsSync(dir)) throw new HttpError(409, "A project with that name already exists");
  for (const d of ["assets", "knowledge", "recordings", "output"]) mkdirSync(join(dir, d), { recursive: true });
  writeJson(join(dir, "brand.json"), defaultBrand(shown));
  writeJson(ownerFile(id), { uid: realUid(uidOf.get(c.req.raw) ?? "admin") });
  return c.json({ id: shown });
});

// Customers can delete their own projects and recordings. Anything still being processed blocks the delete, shares are revoked.
const busyWith = (needle: string) => { for (const [id, i] of jobInfo) { const j = jobs.get(id); if (i.key?.includes(needle) && j && (j.status === "queued" || j.status === "running")) return true; } return false; };
function dropShares(p: string, rec?: string) {
  const all = readJson<Shares>(SHARES_FILE, {});
  let changed = false;
  for (const t of Object.keys(all)) if (all[t].p === p && (!rec || all[t].rec === rec)) { delete all[t]; changed = true; }
  if (changed) writeJson(SHARES_FILE, all);
}
app.delete("/api/projects/:p", (c) => {
  if (whoAmI(c)?.member) throw new HttpError(403, "Only the account owner can delete a project.");
  const p = proj(c), dir = projectPath(p);
  if (!existsSync(dir)) throw new HttpError(404, "Project not found");
  if (busyWith(`:${p}:`)) throw new HttpError(409, "This project is still being processed. Wait for it to finish, then try again.");
  dropShares(p);
  rmSync(dir, { recursive: true, force: true });
  console.log("PROJECT DELETED", p);
  return c.json({ ok: true });
});
app.delete("/api/projects/:p/recordings/:rec", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec")), rdir = join(projectPath(p), "recordings");
  if (!existsSync(join(rdir, `${rec}.mp4`))) throw new HttpError(404, "Recording not found");
  if (busyWith(`:${p}:${rec}`)) throw new HttpError(409, "This recording is still being processed. Wait for it to finish, then try again.");
  dropShares(p, rec);
  for (const f of [`${rec}.mp4`, `${rec}.json`]) rmSync(join(rdir, f), { force: true });
  rmSync(outPath(p, rec), { recursive: true, force: true });
  console.log("RECORDING DELETED", p, rec);
  return c.json({ ok: true });
});
app.get("/api/projects/:p", (c) => {
  const p = proj(c);
  const dir = projectPath(p);
  if (!existsSync(dir)) throw new HttpError(404, "Project not found");
  const brand = readJson<Record<string, unknown>>(join(dir, "brand.json"), {});
  const kdir = join(dir, "knowledge");
  const knowledge = existsSync(kdir) ? readdirSync(kdir).filter((f) => f !== "sources.json").map((f) => ({ name: f, size: statSync(join(kdir, f)).size })) : [];
  const sources = readJson<{ urls?: string[]; notes?: string[] }>(join(kdir, "sources.json"), { urls: [], notes: [] });
  const rdir = join(dir, "recordings");
  const recordings = (existsSync(rdir) ? readdirSync(rdir) : []).filter((f) => f.endsWith(".mp4")).map((f) => {
    const rec = f.replace(/\.mp4$/, "");
    const out = outPath(p, rec);
    const sb = readJson<{ approved?: boolean }>(join(out, "storyboard.json"), {});
    const renders = existsSync(out) ? readdirSync(out).filter((x) => /^draft_.*\.mp4$/.test(x)) : [];
    return {
      name: rec,
      label: String(readJson<{ label?: string }>(join(rdir, `${rec}.json`), {}).label ?? "") || undefined,
      analyzed: existsSync(join(out, "observed_steps.json")),
      hasScript: existsSync(join(out, "storyboard.json")),
      approved: !!sb.approved,
      renders,
      shares: Object.fromEntries(Object.entries(readJson<Record<string, { p: string; rec: string; file: string }>>(SHARES_FILE, {})).filter(([, v]) => v.p === p && v.rec === rec).map(([t, v]) => [v.file, `/s/${t}`])),
      settings: readJson(join(rdir, `${rec}.json`), {}),
      createdAt: statSync(join(rdir, f)).mtimeMs,
    };
  }).sort((a, b) => b.createdAt - a.createdAt); // newest first
  // Screen takes saved but not yet turned into a video.
  const ddir = join(dir, "drafts");
  const drafts = (existsSync(ddir) ? readdirSync(ddir) : []).filter((f) => f.endsWith(".webm")).map((f) => {
    const meta = readJson<{ total?: number; start?: number; end?: number }>(join(ddir, f.replace(/\.webm$/, ".json")), {});
    return { file: f, name: f.replace(/\.webm$/, ""), size: statSync(join(ddir, f)).size, createdAt: statSync(join(ddir, f)).mtimeMs, ...meta };
  }).sort((a, b) => b.createdAt - a.createdAt);
  return c.json({ id: c.req.param("p"), brand, knowledge, sources, recordings, drafts: drafts.map((d) => ({ ...d, expiresAt: d.createdAt + 7 * 24 * 3600 * 1000 })) });
});

// Drafts: a finished screen take is saved here the moment recording stops, so it is never lost.
app.put("/api/projects/:p/drafts/:file", async (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  if (!file.endsWith(".webm")) throw new HttpError(400, "Drafts are .webm takes");
  const dest = join(projectPath(p), "drafts", file);
  await saveBody(c, dest, MAX_VIDEO_MB);
  const num = (k: string) => (Number.isFinite(Number(c.req.query(k))) && c.req.query(k) ? Number(c.req.query(k)) : undefined);
  writeJson(dest.replace(/\.webm$/, ".json"), { total: num("total"), start: num("start"), end: num("end") });
  return c.json({ file });
});
app.delete("/api/projects/:p/drafts/:file", (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  rmSync(join(projectPath(p), "drafts", file), { force: true });
  rmSync(join(projectPath(p), "drafts", file.replace(/\.webm$/, ".json")), { force: true });
  return c.json({ ok: true });
});
// Turn a draft into a video: trim, normalise, then it appears in the project's video list.
app.post("/api/projects/:p/drafts/:file/use", async (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  const { name, start, end } = await c.req.json<{ name?: string; start?: number; end?: number }>();
  if (Number.isFinite(start) && Number.isFinite(end)) needRoom(uidFor(c), (end as number) - (start as number));
  const rec = safe((name ?? file.replace(/\.webm$/, "")).trim());
  const src = join(projectPath(p), "drafts", file);
  if (!existsSync(src)) throw new HttpError(404, "Draft not found");
  const dest = join(projectPath(p), "recordings", `${rec}.mp4`);
  mkdirSync(join(projectPath(p), "recordings"), { recursive: true });
  return c.json(startJob(c, `Prepare ${rec}`, async (log) => {
    await ingest(src, dest, log, { start, end });
    rmSync(src, { force: true }); rmSync(src.replace(/\.webm$/, ".json"), { force: true });
    return { rec };
  }));
});

app.put("/api/projects/:p/brand", async (c) => {
  const p = proj(c);
  const cur = readJson<Record<string, unknown>>(join(projectPath(p), "brand.json"), {});
  writeJson(join(projectPath(p), "brand.json"), cleanBrand(cur, await c.req.json().catch(() => ({}))));
  return c.json({ ok: true });
});

// Brand assets (logo, font file)
app.put("/api/projects/:p/assets/:file", async (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  await saveBody(c, join(projectPath(p), "assets", file), MAX_ASSET_MB);
  return c.json({ path: `assets/${file}` });
});

// Knowledge files and sources. Adding knowledge is a paid-plan feature (admins and billing-off are exempt); removing is always allowed.
const knowledgeOk = (c: { req: { raw: Request } }) => { const uid = uidFor(c); return realUid(uid) === "admin" || knowledgeAllowed(uid); };
const needKnowledge = (c: { req: { raw: Request } }) => { if (!knowledgeOk(c)) throw new BillingError(402, KNOWLEDGE_LOCKED_MSG, "upgrade"); };
app.put("/api/projects/:p/knowledge/:file", async (c) => {
  needKnowledge(c);
  const p = proj(c), file = safe(c.req.param("file"));
  await saveBody(c, join(projectPath(p), "knowledge", file), MAX_KNOWLEDGE_MB);
  return c.json({ ok: true });
});
app.delete("/api/projects/:p/knowledge/:file", (c) => {
  rmSync(join(projectPath(proj(c)), "knowledge", safe(c.req.param("file"))), { force: true });
  return c.json({ ok: true });
});
app.put("/api/projects/:p/sources", async (c) => {
  needKnowledge(c);
  const p = proj(c);
  mkdirSync(join(projectPath(p), "knowledge"), { recursive: true });
  writeJson(join(projectPath(p), "knowledge", "sources.json"), await c.req.json());
  return c.json({ ok: true });
});
app.post("/api/projects/:p/knowledge/compile", (c) => {
  needKnowledge(c);
  const p = proj(c);
  return c.json(startJob(c, "Read knowledge", async (log) => { const t = await compileKnowledge(p, log); return { chars: t.length }; }));
});

// A video may not be longer than the minutes the account has left (free trial, or the plan's monthly minutes).
// Checked as early as possible (when a recording is uploaded or turned into a video) and again at render.
const needRoom = (uid: string, secs: number) => {
  if (realUid(uid) === "admin" || !(secs > 0)) return;
  const room = renderSecondsLeft(uid);
  if (!room || secs <= room.left + 10) return;
  const mins = (s: number) => Math.round((s / 60) * 10) / 10;
  throw new BillingError(402, room.paid ? `This video is about ${mins(secs)} minutes, but you have ${mins(room.left)} minutes left in this billing period. Use a shorter recording, or wait until your plan renews.` : `Your free trial video can be up to ${mins(room.left)} minutes, and this one is about ${mins(secs)}. Trim it, use a shorter recording, or subscribe to make longer videos.`, "upgrade");
};
const probeSecs = (f: string) => { try { return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString()) || 0; } catch { return 0; } };

// Recordings
app.put("/api/projects/:p/recordings/:file", async (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  const rec = file.replace(/\.[^.]+$/, "");
  const tmp = join(projectPath(p), "recordings", `_upload_${file}`);
  await saveBody(c, tmp, MAX_VIDEO_MB);
  const dest = join(projectPath(p), "recordings", `${rec}.mp4`);
  const ss = Number(c.req.query("ss")), to = Number(c.req.query("to"));
  const trim = { start: Number.isFinite(ss) ? ss : undefined, end: Number.isFinite(to) ? to : undefined };
  try { const len = probeSecs(tmp); needRoom(uidFor(c), (trim.end ?? len) - (trim.start ?? 0)); } catch (e) { rmSync(tmp, { force: true }); throw e; }
  return c.json(startJob(c, `Prepare ${rec}`, async (log) => { try { await ingest(tmp, dest, log, trim); } finally { rmSync(tmp, { force: true }); } return { rec }; }));
});
// Once a video has been rendered it is read-only. Changes start a new video, which counts on its own.
const rendered = (p: string, rec: string) => { const o = outPath(p, rec); return existsSync(o) && readdirSync(o).some((x) => /^draft_.*\.mp4$/.test(x)); };
const LOCKED_MSG = "This video is already rendered, so its analysis and script are locked. Start a new video from this recording to change them.";
app.post("/api/projects/:p/recordings/:rec/copy", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec")), rdir = join(projectPath(p), "recordings");
  if (!existsSync(join(rdir, `${rec}.mp4`))) throw new HttpError(404, "Recording not found");
  const base = rec.replace(/ \(copy( \d+)?\)$/, "");
  let name = `${base} (copy)`;
  for (let i = 2; existsSync(join(rdir, `${name}.mp4`)); i++) name = `${base} (copy ${i})`;
  copyFileSync(join(rdir, `${rec}.mp4`), join(rdir, `${name}.mp4`));
  const crop = readJson<{ crop?: number[] }>(join(rdir, `${rec}.json`), {}).crop;
  if (crop) writeJson(join(rdir, `${name}.json`), { crop });
  return c.json({ name });
});
app.post("/api/projects/:p/recordings/:rec/analyze", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  if (rendered(p, rec) || existsSync(join(outPath(p, rec), "observed_steps.json"))) throw new HttpError(409, rendered(p, rec) ? LOCKED_MSG : "This video is already analyzed. To analyze it again, start a new video from this recording.");
  return c.json(startJob(c, `Analyze ${rec}`, (log) => withLedger(ledger(p, rec), "Analyze the video", () => analyzeRecording(p, rec, log)), { key: `analyze:${p}:${rec}`, kind: "analyze" }));
});
app.get("/api/projects/:p/recordings/:rec/frame", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const t = Math.max(0, Number(c.req.query("t") ?? 5));
  // ?crop=1 applies the saved product crop (used for storyboard thumbnails); ?w= scales it down.
  const crop = cropOf(readJson<{ crop?: unknown }>(join(projectPath(p), "recordings", `${rec}.json`), {}).crop);
  const vf = [c.req.query("crop") && crop ? `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]}` : "", c.req.query("w") ? `scale=${Math.min(1280, Math.max(160, Number(c.req.query("w")) || 640))}:-2` : ""].filter(Boolean).join(",");
  const { stdout: jpg } = await execFileP("ffmpeg", ["-v", "error", "-ss", String(Number.isFinite(t) ? t : 5), "-i", join(projectPath(p), "recordings", `${rec}.mp4`), ...(vf ? ["-vf", vf] : []), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "3", "-"], { maxBuffer: 20_000_000, encoding: "buffer" });
  return new Response(new Uint8Array(jpg), { headers: { "content-type": "image/jpeg", "cache-control": "no-cache" } });
});
// Background styles to pick from before rendering, with what we know about the customer's brand.
let bgQueue: Promise<unknown> = Promise.resolve(); // one background is painted at a time (they share a work folder)
app.get("/api/projects/:p/backgrounds", async (c) => {
  const p = proj(c), dir = projectPath(p), work = join(dir, "output", ".bg");
  mkdirSync(work, { recursive: true });
  const info = await resolveBrandInfo(dir, work);
  return c.json({
    styles: BG_STYLES, default: defaultStyleFor(!!info.logo),
    brand: { name: info.name, tagline: info.tagline, website: info.website, hasLogo: !!info.logo, colors: info.colors, from: info.from },
  });
});
app.get("/api/projects/:p/recordings/:rec/background/:id", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec")), id = c.req.param("id");
  if (!BG_STYLES.some((s) => s.id === id)) throw new HttpError(404, "Unknown background");
  const run = bgQueue.then(() => previewBackground(projectPath(p), rec, id, join(projectPath(p), "output", ".bg"), { card: c.req.query("card") === "end" ? "end" : c.req.query("card") ? "intro" : false, label: c.req.query("label") || undefined, title: (c.req.query("title") || "").slice(0, 90) || undefined }));
  bgQueue = run.catch(() => undefined);
  return new Response(new Uint8Array(await run), { headers: { "content-type": "image/png", "cache-control": "no-cache" } });
});
// What this video cost us to make (owner only): every Claude call and every voice request, priced from the published rates.
app.get("/api/projects/:p/recordings/:rec/usage", (c) => {
  if (uidFor(c) !== "admin") throw new HttpError(403, "Not allowed");
  return c.json(summarize(ledger(proj(c), safe(c.req.param("rec")))));
});
app.get("/api/projects/:p/recordings/:rec/info", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const [w, h, d] = (await execFileP("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", join(projectPath(p), "recordings", `${rec}.mp4`)]))
    .stdout.toString().trim().split(/[,\r\n]+/).map(Number);
  return c.json({ width: w, height: h, duration: d });
});
app.put("/api/projects/:p/recordings/:rec/settings", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const f = join(projectPath(p), "recordings", `${rec}.json`);
  const body = await c.req.json<Record<string, unknown>>();
  // The words on the first and last screen: plain short text only.
  for (const k of ["title", "cta", "label"]) if (k in body) body[k] = String(body[k] ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 90);
  // The product crop goes into an ffmpeg filter: four whole numbers or nothing. Only the analysis (not the customer) may mark it "auto".
  if ("crop" in body) { const cr = cropOf(body.crop); if (cr) body.crop = cr; else delete body.crop; }
  if ("crop_source" in body) body.crop_source = body.crop_source === "manual" ? "manual" : "auto";
  delete body.crop_notes;
  writeJson(f, { ...readJson<Record<string, unknown>>(f, {}), ...body });
  return c.json({ ok: true });
});

// Script
app.post("/api/projects/:p/recordings/:rec/script", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const opts = await c.req.json<ScriptOptions>();
  if (rendered(p, rec)) throw new HttpError(409, LOCKED_MSG);
  return c.json(startJob(c, `Write script for ${rec}`, (log) => withLedger(ledger(p, rec), opts.feedback?.trim() ? "Rewrite the script" : "Write the script", () => generateScript(p, rec, opts, log, knowledgeOk(c))), { key: `script:${p}:${rec}`, kind: "script" }));
});
app.get("/api/projects/:p/recordings/:rec/storyboard", (c) => {
  const f = join(outPath(proj(c), safe(c.req.param("rec"))), "storyboard.json");
  if (!existsSync(f)) throw new HttpError(404, "No script yet");
  return c.json(readJson(f));
});
// Approve exactly as written. Narration is never edited by hand: changes go through a change request so timing stays matched.
app.post("/api/projects/:p/recordings/:rec/storyboard/approve", (c) => c.json(approveScript(proj(c), safe(c.req.param("rec")), [])));

// Voice and render
app.post("/api/voice-preview", async (c) => {
  const who = uidFor(c);
  if (realUid(who) !== "admin") {
    if (!previewHits.take(who)) throw new HttpError(429, "That is a lot of voice previews. Try again in an hour.");
    if (!previewAll.take("all")) throw new HttpError(429, "Voice previews are very busy right now. Please try again in a little while.");
  }
  const { text, voice } = await c.req.json<{ text: string; voice: string }>();
  const buf = await voicePreview(text.slice(0, 300), voice);
  return new Response(new Uint8Array(buf), { headers: { "content-type": "audio/wav" } });
});
app.post("/api/projects/:p/recordings/:rec/render", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const { voice, zoom } = await c.req.json<{ voice: string; zoom: "off" | "push" }>();
  const uid = uidFor(c);
  if (realUid(uid) !== "admin") {
    checkCanRender(uid); // trial and subscription limits (does nothing until payments are switched on)
    // A video must fit in the minutes left. The finished video runs about as long as the recording, so judge by that.
    needRoom(uid, probeSecs(join(projectPath(p), "recordings", `${rec}.mp4`)));
    // Renders are only counted when they finish, so one customer may not have two going at once: that would get around the limit.
    for (const [id, i] of jobInfo) { const j = jobs.get(id); if (i.uid === uid && i.key?.startsWith("render:") && i.key !== `render:${p}:${rec}` && j && (j.status === "queued" || j.status === "running")) throw new HttpError(409, "One of your videos is still being made. Wait for it to finish, then start the next one."); }
  }
  return c.json(startJob(c, `Render ${rec}`, async (log) => {
    const out = await withLedger(ledger(p, rec), "Voice and render", () => renderVideo(p, rec, voice, zoom, log));
    if (realUid(uid) !== "admin") {
      try { recordRender(uid, Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", String(out)]).toString())); }
      catch (e) { console.error("could not measure the finished video", e); recordRender(uid, 60); }
    }
    return { ok: true };
  }, { key: `render:${p}:${rec}`, kind: "render" }));
});

// ---------- billing (Razorpay) ----------
initBilling(join(PROJECTS_DIR, ".billing.json"));
app.get("/api/billing", (c) => { const uid = uidFor(c); return c.json(realUid(uid) === "admin" ? { ...billingStatus(uid), knowledgeLocked: false } : billingStatus(uid)); });
app.post("/api/billing/choice", async (c) => {
  const { choice } = await c.req.json<{ choice?: string }>().catch(() => ({ choice: "" }));
  if (choice !== "trial" && choice !== "paid") throw new HttpError(400, "Choose trial or paid.");
  setChoice(uidFor(c), choice);
  return c.json({ ok: true });
});
app.post("/api/billing/subscribe", async (c) => {
  if (whoAmI(c)?.member) throw new BillingError(403, "Only the account owner can manage billing.");
  const { currency, plan } = await c.req.json<{ currency?: string; plan?: string }>().catch(() => ({ currency: "", plan: "" }));
  return c.json(await startSubscription(uidFor(c), String(currency ?? ""), String(plan || "pro")));
});
app.post("/api/billing/confirm", async (c) => {
  if (whoAmI(c)?.member) throw new BillingError(403, "Only the account owner can manage billing.");
  return c.json(await confirmPayment(uidFor(c), await c.req.json().catch(() => ({}))));
});
app.post("/api/billing/cancel", async (c) => {
  if (whoAmI(c)?.member) throw new BillingError(403, "Only the account owner can manage billing.");
  return c.json(await cancelSubscription(uidFor(c)));
});
// Razorpay calls this itself; it is trusted only if its signature over the raw body checks out.
app.post("/api/billing/webhook", async (c) => {
  const ok = handleWebhook(await c.req.text(), c.req.header("x-razorpay-signature") ?? "");
  return ok ? c.json({ ok: true }) : c.json({ error: "bad signature" }, 400);
});

app.get("/api/jobs/:id", (c) => {
  const j = jobs.get(c.req.param("id")), info = jobInfo.get(c.req.param("id"));
  if (!j || !info || (realUid(uidFor(c)) !== "admin" && info.uid !== uidFor(c))) throw new HttpError(404, "Unknown job");
  return c.json(j);
});

// ---------- who am I, access requests, share links ----------
const whoAmI = (c: { req: { raw: Request; header: (k: string) => string | undefined; query: (k: string) => string | undefined } }) => {
  const t = c.req.header("authorization")?.replace(/^Bearer /, "") || c.req.query("token") || "";
  return userCache.get(t);
};
app.get("/api/me", (c) => { const w = whoAmI(c); return c.json({ admin: uidFor(c) === "admin", member: !!w?.member, email: w?.email ?? "" }); });

// Team: the owner of an account adds and removes teammates. Teammates can use the account but cannot manage the team.
const ownerKeyOf = (c: { req: { raw: Request; header: (k: string) => string | undefined; query: (k: string) => string | undefined } }) => {
  const w = whoAmI(c);
  if (w?.member) throw new HttpError(403, "Only the account owner can manage the team.");
  return uidFor(c);
};
const TEAM_LOCKED_MSG = "Inviting teammates is part of the Pro plan. Subscribe to Pro to add people to your account.";
const teamOk = (c: { req: { raw: Request } }) => { const uid = uidFor(c); return realUid(uid) === "admin" || teamAllowed(uid); };
app.get("/api/team", (c) => {
  const w = whoAmI(c);
  const key = w?.member ? "" : uidFor(c);
  const owner = w?.member ? Object.keys(readTeams()).find((k) => wsUid(k) === uidFor(c)) : key;
  return c.json({ member: !!w?.member, you: w?.email ?? "", members: owner ? readTeams()[owner] ?? [] : [], max: MAX_TEAM, locked: !w?.member && !teamOk(c) });
});
app.post("/api/team", async (c) => {
  const key = ownerKeyOf(c), w = whoAmI(c);
  if (!teamOk(c)) throw new BillingError(402, TEAM_LOCKED_MSG, "upgrade"); // paid plan only (admins, and everyone while billing is off, are exempt)
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: "" }));
  const em = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new HttpError(400, "Enter a valid email address.");
  if (em === w?.email) throw new HttpError(400, "That is your own email. You are already on the team.");
  if (ALLOWED_EMAILS.has(em) || ADMIN_EMAILS.has(em)) throw new HttpError(400, "That person already has their own Demoripple account.");
  const teams = readTeams();
  const other = Object.keys(teams).find((k) => k !== key && teams[k].includes(em));
  if (other) throw new HttpError(409, "That person is already on another team.");
  const list = teams[key] ?? [];
  if (!list.includes(em)) {
    if (list.length >= MAX_TEAM) throw new HttpError(400, `A team can have up to ${MAX_TEAM} people.`);
    teams[key] = [...list, em];
    mkdirSync(PROJECTS_DIR, { recursive: true });
    writeJson(TEAMS_FILE, teams);
    userCache.clear();
  }
  // Adding someone who is already on the team sends the invite again.
  const inv = await inviteTeammate(em, key, w?.email || "Your teammate");
  return c.json({ members: teams[key] ?? list, link: inv.link, emailed: inv.emailed });
});
app.delete("/api/team", (c) => {
  const key = ownerKeyOf(c), em = (c.req.query("email") ?? "").trim().toLowerCase();
  const teams = readTeams();
  teams[key] = (teams[key] ?? []).filter((x) => x !== em);
  if (!teams[key].length) delete teams[key];
  writeJson(TEAMS_FILE, teams);
  userCache.clear(); // a removed teammate loses access right away
  return c.json({ members: teams[key] ?? [] });
});

// ---- Teammate invites: an email with a one-time link; the link opens a page where the teammate creates their account. ----
const INVITES_FILE = join(PROJECTS_DIR, ".invites.json");
const APP_URL = (process.env.APP_URL ?? "https://demoripple.app").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY ?? ""; // optional: lets the invite page create an already-confirmed account (one email, not two)
type Invite = { email: string; owner: string; from: string; exp: number };
const readInvites = () => readJson<Record<string, Invite>>(INVITES_FILE, {});
async function sendMail(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM || "Demoripple <onboarding@resend.dev>", to: [to], subject, html, text }),
    });
    if (!r.ok) console.log("MAIL FAILED", r.status, (await r.text().catch(() => "")).slice(0, 200));
    return r.ok;
  } catch (e) { console.log("MAIL FAILED", (e as Error).message); return false; }
}
const esc2 = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
let inviteDay = "", inviteCount = 0;
async function inviteTeammate(em: string, owner: string, from: string): Promise<{ link: string; emailed: boolean }> {
  const all = readInvites(), now = Date.now();
  for (const [t, v] of Object.entries(all)) if (v.exp < now || (v.email === em && v.owner === owner)) delete all[t];
  const token = randomBytes(24).toString("hex");
  all[token] = { email: em, owner, from, exp: now + 7 * 86400_000 };
  mkdirSync(PROJECTS_DIR, { recursive: true });
  writeJson(INVITES_FILE, all);
  const link = `${APP_URL}/app#/join/${token}`;
  const day = new Date().toISOString().slice(0, 10);
  if (day !== inviteDay) { inviteDay = day; inviteCount = 0; }
  if (inviteCount >= 50) return { link, emailed: false };
  inviteCount++;
  const who = esc2(from);
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;background:#F2F8F8;padding:32px"><div style="max-width:480px;margin:auto;background:#fff;border-radius:20px;padding:32px;color:#0B3B45">
<div style="font-size:22px;font-weight:700;margin-bottom:18px">Demoripple</div>
<h1 style="font-size:22px;margin:0 0 10px">${who} invited you to their team</h1>
<p style="font-size:15px;line-height:1.5;color:#31606C">Demoripple turns a screen recording into a narrated demo video. Join ${who}'s team to work on their projects and videos with your own login.</p>
<p style="margin:26px 0"><a href="${link}" style="background:#FF7A59;color:#0B3B45;text-decoration:none;font-weight:700;padding:14px 26px;border-radius:999px;display:inline-block">Accept the invite</a></p>
<p style="font-size:13px;color:#4B7380;line-height:1.5">The link works for 7 days. If the button does not work, paste this into your browser:<br>${link}</p>
<p style="font-size:13px;color:#4B7380">Not expecting this? You can ignore the email.</p></div></div>`;
  const text = `${from} invited you to their team on Demoripple.\n\nAccept the invite: ${link}\n\nThe link works for 7 days. If you were not expecting this, ignore this email.`;
  return { link, emailed: await sendMail(em, `${from} invited you to Demoripple`, html, text) };
}
const joinHits = makeLimiter(30, 3600_000);
const joinLimit = (c: { req: { header: (k: string) => string | undefined } }) => {
  if (!joinHits.take(clientIp(c.req.header))) throw new HttpError(429, "Too many requests. Try again later.");
};
const inviteOf = (token: string): Invite => {
  const inv = readInvites()[token];
  if (!inv || inv.exp < Date.now() || teamOwnerOf(inv.email) === undefined) throw new HttpError(410, "This invite has expired or is no longer valid. Ask your teammate to send a new one.");
  return inv;
};
app.get("/api/invite/:token", (c) => { joinLimit(c); const inv = inviteOf(c.req.param("token")); return c.json({ email: inv.email, from: inv.from, instant: !!SERVICE_KEY }); });
app.post("/api/invite/:token/accept", async (c) => {
  joinLimit(c);
  const inv = inviteOf(c.req.param("token"));
  if (!SERVICE_KEY || !SUPABASE_URL) return c.json({ fallback: true });
  const { name, password } = await c.req.json<{ name?: string; password?: string }>().catch(() => ({}) as { name?: string; password?: string });
  const pw = String(password ?? "");
  if (pw.length < 8 || pw.length > 72 || !/[a-z]/i.test(pw) || !/\d/.test(pw)) throw new HttpError(400, "Choose a password with at least 8 characters, a letter and a number.");
  const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: "POST", headers: { apikey: SERVICE_KEY, authorization: "Bearer " + SERVICE_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email: inv.email, password: pw, email_confirm: true, user_metadata: { full_name: String(name ?? "").trim().slice(0, 80) } }),
  });
  if (r.status === 422 || r.status === 409) return c.json({ exists: true });
  if (!r.ok) throw new HttpError(502, "Could not create the account. Try again in a moment.");
  return c.json({ ok: true, email: inv.email });
});

// Used by the sign-in page: only people on a team may be sent a first-time sign-in link.
const invHits = makeLimiter(20, 3600_000);
app.post("/api/invited", async (c) => {
  if (!invHits.take(clientIp(c.req.header))) throw new HttpError(429, "Too many requests. Try again later.");
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: "" }));
  const em = String(email ?? "").trim().toLowerCase();
  return c.json({ ok: !!em && (ALLOWED_EMAILS.has(em) || ADMIN_EMAILS.has(em) || !!teamOwnerOf(em)) });
});

const REQUESTS_FILE = join(PROJECTS_DIR, ".access-requests.json");
// Emails the owner when someone requests access. Needs RESEND_API_KEY and NOTIFY_EMAIL; without them it does nothing.
// Never blocks or fails the request, and sends at most 30 a day however many requests arrive.
let notifyDay = "", notifyCount = 0;
async function notifyAccessRequest(em: string): Promise<void> {
  const key = process.env.RESEND_API_KEY, to = process.env.NOTIFY_EMAIL;
  if (!key || !to) return;
  const day = new Date().toISOString().slice(0, 10);
  if (day !== notifyDay) { notifyDay = day; notifyCount = 0; }
  if (notifyCount >= 30) return;
  notifyCount++;
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ from: process.env.NOTIFY_FROM || "Demoripple <onboarding@resend.dev>", to: [to], subject: `Demoripple access request: ${em}`, text: `${em} asked for access to Demoripple.

Add them to ALLOWED_EMAILS to let them in.` }),
    });
    if (!r.ok) console.log("NOTIFY FAILED", r.status);
  } catch (e) { console.log("NOTIFY FAILED", (e as Error).message); }
}
const reqHits = makeLimiter(5, 3600_000);
app.post("/api/request-access", async (c) => {
  if (!reqHits.take(clientIp(c.req.header))) throw new HttpError(429, "Too many requests. Try again later.");
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: "" }));
  const em = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new HttpError(400, "Enter a valid email address.");
  mkdirSync(PROJECTS_DIR, { recursive: true });
  const list = readJson<{ email: string; at: number }[]>(REQUESTS_FILE, []);
  if (!list.some((r) => r.email === em)) { list.push({ email: em, at: Date.now() }); writeJson(REQUESTS_FILE, list.slice(-500)); console.log("ACCESS REQUEST", em); void notifyAccessRequest(em); }
  return c.json({ ok: true });
});
app.get("/api/access-requests", (c) => {
  if (uidFor(c) !== "admin") throw new HttpError(403, "Not allowed");
  return c.json(readJson<{ email: string; at: number }[]>(REQUESTS_FILE, []).slice().reverse());
});


// Owner dashboard: every account with its plan and usage. Emails come from Supabase and need SUPABASE_SERVICE_KEY.
app.get("/api/admin/overview", async (c) => {
  if (uidFor(c) !== "admin") throw new HttpError(403, "Not allowed");
  type SbUser = { id: string; email?: string; created_at?: string; last_sign_in_at?: string; email_confirmed_at?: string | null; user_metadata?: { full_name?: string } };
  const sb: SbUser[] = []; let emailsKnown = false;
  if (SERVICE_KEY && SUPABASE_URL) {
    for (let page = 1; page <= 10; page++) {
      const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=200`, { headers: { apikey: SERVICE_KEY, authorization: "Bearer " + SERVICE_KEY }, signal: AbortSignal.timeout(10_000) }).catch(() => null);
      if (!r || !r.ok) break;
      const us = ((await r.json().catch(() => ({}))) as { users?: SbUser[] }).users ?? [];
      sb.push(...us); emailsKnown = true;
      if (us.length < 200) break;
    }
  }
  const accs = allAccountSummaries();
  mkdirSync(PROJECTS_DIR, { recursive: true });
  const dirs = readdirSync(PROJECTS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("."));
  const usage = (uid: string) => {
    const pfx = pfxOf(uid); let projects = 0, recordings = 0;
    if (pfx) for (const d of dirs) if (d.name.startsWith(pfx)) { projects++; const rd = join(PROJECTS_DIR, d.name, "recordings"); if (existsSync(rd)) recordings += readdirSync(rd).filter((f) => f.endsWith(".mp4")).length; }
    return { projects, recordings };
  };
  const byId = new Map(sb.map((u) => [u.id, u]));
  const base: { id: string; email: string; name: string; created: string; lastSeen: string; confirmed: boolean }[] = emailsKnown
    ? sb.map((u) => ({ id: u.id, email: (u.email ?? "").toLowerCase(), name: u.user_metadata?.full_name ?? "", created: u.created_at ?? "", lastSeen: u.last_sign_in_at ?? "", confirmed: !!u.email_confirmed_at }))
    : Object.keys(accs).filter((id) => id !== "admin").map((id) => ({ id, email: "", name: "", created: "", lastSeen: "", confirmed: true }));
  const blank = { plan: "trial" as const, subStatus: "none", currency: null, renewsAt: 0, cancelling: false, trialRenders: 0, trialMin: 0, usedMin: 0, choice: null };
  const users = base.map((u) => {
    const owner = !!u.email && ADMIN_EMAILS.has(u.email), tk = u.email ? teamOwnerOf(u.email) : undefined;
    const teamOf = tk ? (tk === "admin" ? "you" : byId.get(tk)?.email ?? "another account") : "";
    const role = owner ? "owner" : tk ? "teammate" : "user";
    return { ...u, role, teamOf, ...(accs[u.id] ?? blank), ...usage(u.id) };
  }).sort((a, b) => (b.created || "").localeCompare(a.created || ""));
  const mine = users.filter((u) => u.role === "user");
  const week = Date.now() - 7 * 86400_000;
  return c.json({
    emailsKnown, billingOn: billingOn(),
    totals: {
      users: mine.length, trial: mine.filter((u) => u.plan === "trial").length, paid: mine.filter((u) => u.plan === "paid").length, lapsed: mine.filter((u) => u.plan === "lapsed").length,
      teammates: users.filter((u) => u.role === "teammate").length, newThisWeek: mine.filter((u) => u.created && Date.parse(u.created) > week).length,
      unconfirmed: users.filter((u) => !u.confirmed).length, minutesRendered: Math.round(users.reduce((n, u) => n + u.trialMin + u.usedMin, 0) * 10) / 10,
      withVideo: mine.filter((u) => u.trialRenders > 0 || u.usedMin > 0).length,
    },
    users,
  });
});

// A share link is an unguessable address that plays one rendered video without signing in. The owner can stop sharing.
type Shares = Record<string, { p: string; rec: string; file: string }>;
app.post("/api/projects/:p/recordings/:rec/share", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const { file } = await c.req.json<{ file?: string }>().catch(() => ({ file: "" }));
  if (!file || !/^draft_[\w .\-()]*\.mp4$/.test(file) || !existsSync(join(outPath(p, rec), file))) throw new HttpError(404, "That video was not found. Render it first.");
  const all = readJson<Shares>(SHARES_FILE, {});
  let token = Object.keys(all).find((t) => all[t].p === p && all[t].rec === rec && all[t].file === file);
  if (!token) { token = randomBytes(16).toString("hex"); all[token] = { p, rec, file }; mkdirSync(PROJECTS_DIR, { recursive: true }); writeJson(SHARES_FILE, all); }
  return c.json({ url: `/s/${token}` });
});
app.delete("/api/projects/:p/recordings/:rec/share", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec")), file = c.req.query("file") ?? "";
  const all = readJson<Shares>(SHARES_FILE, {});
  for (const t of Object.keys(all)) if (all[t].p === p && all[t].rec === rec && (!file || all[t].file === file)) delete all[t];
  writeJson(SHARES_FILE, all);
  return c.json({ ok: true });
});
app.get("/s/:token", (c) => {
  const t = c.req.param("token");
  const v = /^[0-9a-f]{32}$/.test(t) ? readJson<Shares>(SHARES_FILE, {})[t] : undefined;
  if (!v) return new Response("This link is no longer available.", { status: 404 });
  return sendFile(join(outPath(v.p, v.rec), v.file), c.req.header("range"));
});

// ---------- files and UI ----------
app.get("/files/:p/*", (c) => {
  const p = proj(c), shownP = c.req.param("p");
  const rel = decodeURIComponent(c.req.path.replace(`/files/${encodeURIComponent(shownP)}/`, "").replace(`/files/${shownP}/`, ""));
  const root = resolve(projectPath(p));
  const full = resolve(root, rel);
  if (!full.startsWith(root + sep)) return new Response("Forbidden", { status: 403 });
  const first = full.slice(root.length + 1).split(sep)[0]; // the folder after cleaning up any ".."
  if (!["assets", "output", "recordings", "drafts"].includes(first)) return new Response("Forbidden", { status: 403 });
  return sendFile(full, c.req.header("range"));
});
app.get("/", () => sendFile(join(WEB, "index.html")));
app.get("/app", () => sendFile(join(WEB, "app.html")));
app.get("/web/:f", (c) => sendFile(join(WEB, safe(c.req.param("f")))));
for (const f of ["style.css", "app-look.css", "theme-dark.css", "app.js", "recorder.js", "config.js"]) app.get("/" + f, () => sendFile(join(WEB, f)));

app.onError((e, c) => {
  const status = e instanceof HttpError || e instanceof BillingError ? e.status : 500;
  if (status === 500) console.error(e);
  return c.json({ error: status === 500 ? customerMessage(e) : e.message, ...(e instanceof BillingError && e.code ? { code: e.code } : {}) }, status as 400);
});

// DEV_OPEN=1 is only for the throwaway dev environment: no sign-in, everyone acts as the owner. Never set it in production.
if (HOST !== "127.0.0.1" && !AUTH_ON && process.env.DEV_OPEN !== "1") { console.error("Refusing to listen on a public address without APP_PASSWORD or SUPABASE_URL."); process.exit(1); }
// Drafts live for 7 days, then are deleted (checked at start and every hour).
const DRAFT_TTL_MS = 7 * 24 * 3600 * 1000;
function purgeDrafts() {
  if (!existsSync(PROJECTS_DIR)) return;
  for (const proj of readdirSync(PROJECTS_DIR)) {
    const ddir = join(PROJECTS_DIR, proj, "drafts");
    if (!existsSync(ddir)) continue;
    for (const f of readdirSync(ddir).filter((x) => x.endsWith(".webm"))) {
      if (Date.now() - statSync(join(ddir, f)).mtimeMs > DRAFT_TTL_MS) {
        rmSync(join(ddir, f), { force: true });
        rmSync(join(ddir, f.replace(/\.webm$/, ".json")), { force: true });
      }
    }
  }
}
purgeDrafts();
setInterval(purgeDrafts, 3600 * 1000).unref();

serve({ fetch: app.fetch, port: PORT, hostname: HOST },() => console.log(`Demo platform running at http://${HOST}:${PORT}`));
