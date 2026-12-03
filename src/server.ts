import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { execFileSync } from "node:child_process";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync, statSync, writeFileSync } from "node:fs";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { extname, join, resolve, sep } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  PROJECTS_DIR, analyzeRecording, approveScript, compileKnowledge, generateScript, ingest, outPath, projectPath,
  renderVideo, voicePreview, type ScriptOptions,
} from "./pipeline.js";
import { VOICES } from "./voices.js";
import { summarize, withLedger } from "./usage.js";
import { BillingError, KNOWLEDGE_LOCKED_MSG, billingOn, knowledgeAllowed, cancelSubscription, checkCanRender, confirmPayment, handleWebhook, initBilling, recordRender, startSubscription, status as billingStatus } from "./billing.js";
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
const makeToken = () => createHmac("sha256", process.env.AUTH_SECRET ?? APP_PASSWORD).update("demoforge-session").digest("hex");
const tokenOk = (t: string | undefined | null) => {
  if (!t) return false;
  const a = Buffer.from(t), b = Buffer.from(makeToken());
  return a.length === b.length && timingSafeEqual(a, b);
};
const loginFails = new Map<string, { n: number; t: number }>();
app.get("/health", (c) => c.text("ok"));
app.post("/api/login", async (c) => {
  if (!APP_PASSWORD) return SUPABASE_URL ? c.json({ error: "Wrong password" }, 401) : c.json({ token: "", open: true });
  const ip = (c.req.header("x-forwarded-for") ?? "local").split(",")[0].trim(), bad = loginFails.get(ip);
  if (bad && Date.now() - bad.t < 15 * 60_000 && bad.n >= 10) throw new HttpError(429, "Too many wrong passwords. Try again in 15 minutes.");
  const { password } = await c.req.json<{ password?: string }>().catch(() => ({ password: "" }));
  const a = Buffer.from(password ?? ""), b = Buffer.from(APP_PASSWORD);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    loginFails.set(ip, { n: bad && Date.now() - bad.t < 15 * 60_000 ? bad.n + 1 : 1, t: bad && Date.now() - bad.t < 15 * 60_000 ? bad.t : Date.now() });
    return c.json({ error: "Wrong password" }, 401);
  }
  loginFails.delete(ip);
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
const ADMIN_EMAILS = new Set((process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
type Who = { uid: string; ok: boolean; exp: number; email: string; member: boolean };
const userCache = new Map<string, Who>();
// Teams: an account owner can add teammates by email. A teammate signs in with their own login but works inside the owner's account.
// Stored as { ownerKey: [emails] }, where ownerKey is "admin" for the platform owner or the owner's user id.
const TEAMS_FILE = join(PROJECTS_DIR, ".teams.json");
const MAX_TEAM = 10;
const readTeams = () => readJson<Record<string, string[]>>(TEAMS_FILE, {});
/** If this email was added by an owner, returns that owner's key. */
const teamOwnerOf = (em: string) => Object.keys(readTeams()).find((k) => readTeams()[k].includes(em));
/** Teammates of the platform owner work as "team-admin": they see only projects the admin owns, never other customers'. */
const wsUid = (ownerKey: string) => (ownerKey === "admin" ? "team-admin" : ownerKey);
/** Returns the user id, "" when the person is signed in but not invited, or null when the token is bad. */
async function supabaseUser(t: string): Promise<string | null> {
  const hit = userCache.get(t);
  if (hit && hit.exp > Date.now()) return hit.ok ? hit.uid : "";
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { authorization: "Bearer " + t, apikey: SUPABASE_KEY } });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string; email?: string };
    if (!u.id) return null;
    const em = (u.email ?? "").toLowerCase();
    const isAdmin = !!em && ADMIN_EMAILS.has(em);
    const owner = !!em && (isAdmin || ALLOWED_EMAILS.has(em));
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

app.get("/api/auth-config", (c) => c.json({ password: !!APP_PASSWORD, supabase: SUPABASE_URL ? { url: SUPABASE_URL, key: SUPABASE_KEY } : null }));
app.use("*", async (c, next) => {
  const p = c.req.path;
  if (!(p.startsWith("/api/") || p.startsWith("/files/")) || p === "/api/login" || p === "/api/auth-config" || p === "/api/request-access" || p === "/api/invited" || p === "/api/billing/webhook") return next();
  if (!AUTH_ON) { uidOf.set(c.req.raw, "admin"); return next(); }
  const t = c.req.header("authorization")?.replace(/^Bearer /, "") || c.req.query("token") || "";
  let uid: string | null = null;
  if (APP_PASSWORD && tokenOk(t)) uid = "admin";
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
const readJson = <T>(f: string, fallback?: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : (fallback as T));
const writeJson = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2));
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
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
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
const DAILY: Record<string, { max: number; label: string }> = {
  analyze: { max: envN("LIMIT_ANALYZE_DAY", 10), label: "video analyses" },
  script: { max: envN("LIMIT_SCRIPT_DAY", 15), label: "script writes" },
  render: { max: envN("LIMIT_RENDER_DAY", 6), label: "video renders" },
};
const COUNTS_FILE = join(PROJECTS_DIR, ".daily-counts.json");
function spend(uid: string, kind: string) {
  if (realUid(uid) === "admin") return;
  const day = new Date().toISOString().slice(0, 10), k = `${day}|${uid}`;
  const all = Object.fromEntries(Object.entries(readJson<Record<string, Record<string, number>>>(COUNTS_FILE, {})).filter(([key]) => key.startsWith(day)));
  const used = all[k]?.[kind] ?? 0;
  if (used >= DAILY[kind].max) throw new HttpError(429, `You have reached today's limit of ${DAILY[kind].max} ${DAILY[kind].label}. It resets at midnight UTC. Contact us if you need more.`);
  all[k] = { ...all[k], [kind]: used + 1 };
  mkdirSync(PROJECTS_DIR, { recursive: true });
  writeJson(COUNTS_FILE, all);
}
const previewHits = new Map<string, { n: number; t: number }>();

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
  if (/sarvam|anthropic|claude|api[_ ]?key|credit|rate.?limit|overload|HTTP \d{3}|ECONN|ETIMEDOUT|fetch failed/i.test(m)) return "Our AI service had a problem. Please try again in a minute.";
  return m;
}

// ---------- projects ----------
const defaultBrand = (name: string) => ({
  name, tagline: "", website: "", logo: "", fontFile: "", font: "", template: "gradient-window",
  // Product palette until the customer sets their own brand kit.
  colors: { primary: "#1E1B4B", secondary: "#EC4899", background: "#FFFFFF", accent: "#6366F1" },
});

app.get("/api/voices", (c) => c.json(VOICES.map(({ id, label, gender, useCases, tone, recommended, profiled }) => ({ id, label, gender, useCases, tone, recommended, profiled }))));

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
  const rec = safe((name ?? file.replace(/\.webm$/, "")).trim());
  const src = join(projectPath(p), "drafts", file);
  if (!existsSync(src)) throw new HttpError(404, "Draft not found");
  const dest = join(projectPath(p), "recordings", `${rec}.mp4`);
  mkdirSync(join(projectPath(p), "recordings"), { recursive: true });
  return c.json(startJob(c, `Prepare ${rec}`, async (log) => {
    ingest(src, dest, log, { start, end });
    rmSync(src, { force: true }); rmSync(src.replace(/\.webm$/, ".json"), { force: true });
    return { rec };
  }));
});

app.put("/api/projects/:p/brand", async (c) => {
  const p = proj(c);
  const cur = readJson<Record<string, unknown>>(join(projectPath(p), "brand.json"), {});
  writeJson(join(projectPath(p), "brand.json"), { ...cur, ...(await c.req.json()) });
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

// Recordings
app.put("/api/projects/:p/recordings/:file", async (c) => {
  const p = proj(c), file = safe(c.req.param("file"));
  const rec = file.replace(/\.[^.]+$/, "");
  const tmp = join(projectPath(p), "recordings", `_upload_${file}`);
  await saveBody(c, tmp, MAX_VIDEO_MB);
  const dest = join(projectPath(p), "recordings", `${rec}.mp4`);
  const ss = Number(c.req.query("ss")), to = Number(c.req.query("to"));
  const trim = { start: Number.isFinite(ss) ? ss : undefined, end: Number.isFinite(to) ? to : undefined };
  return c.json(startJob(c, `Prepare ${rec}`, async (log) => { try { ingest(tmp, dest, log, trim); } finally { rmSync(tmp, { force: true }); } return { rec }; }));
});
app.post("/api/projects/:p/recordings/:rec/analyze", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  return c.json(startJob(c, `Analyze ${rec}`, (log) => withLedger(ledger(p, rec), "Analyze the video", () => analyzeRecording(p, rec, log)), { key: `analyze:${p}:${rec}`, kind: "analyze" }));
});
app.get("/api/projects/:p/recordings/:rec/frame", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const t = Math.max(0, Number(c.req.query("t") ?? 5));
  // ?crop=1 applies the saved product crop (used for storyboard thumbnails); ?w= scales it down.
  const set = readJson<{ crop?: number[] }>(join(projectPath(p), "recordings", `${rec}.json`), {});
  const vf = [c.req.query("crop") && set.crop?.length === 4 ? `crop=${set.crop[2]}:${set.crop[3]}:${set.crop[0]}:${set.crop[1]}` : "", c.req.query("w") ? `scale=${Math.min(1280, Math.max(160, Number(c.req.query("w")) || 640))}:-2` : ""].filter(Boolean).join(",");
  const jpg = execFileSync("ffmpeg", ["-v", "error", "-ss", String(t), "-i", join(projectPath(p), "recordings", `${rec}.mp4`), ...(vf ? ["-vf", vf] : []), "-frames:v", "1", "-f", "image2pipe", "-vcodec", "mjpeg", "-q:v", "3", "-"], { maxBuffer: 20_000_000 });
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
app.get("/api/projects/:p/recordings/:rec/info", (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const [w, h, d] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", join(projectPath(p), "recordings", `${rec}.mp4`)])
    .toString().trim().split(/[,\r\n]+/).map(Number);
  return c.json({ width: w, height: h, duration: d });
});
app.put("/api/projects/:p/recordings/:rec/settings", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const f = join(projectPath(p), "recordings", `${rec}.json`);
  const body = await c.req.json<Record<string, unknown>>();
  // The words on the first and last screen: plain short text only.
  for (const k of ["title", "cta"]) if (k in body) body[k] = String(body[k] ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 90);
  writeJson(f, { ...readJson<Record<string, unknown>>(f, {}), ...body });
  return c.json({ ok: true });
});

// Script
app.post("/api/projects/:p/recordings/:rec/script", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const opts = await c.req.json<ScriptOptions>();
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
  const who = uidFor(c), hit = previewHits.get(who), fresh = !!hit && Date.now() - hit.t < 3600_000;
  if (fresh && hit!.n >= 40 && realUid(who) !== "admin") throw new HttpError(429, "That is a lot of voice previews. Try again in an hour.");
  previewHits.set(who, { n: fresh ? hit!.n + 1 : 1, t: fresh ? hit!.t : Date.now() });
  const { text, voice } = await c.req.json<{ text: string; voice: string }>();
  const buf = await voicePreview(text.slice(0, 300), voice);
  return new Response(new Uint8Array(buf), { headers: { "content-type": "audio/wav" } });
});
app.post("/api/projects/:p/recordings/:rec/render", async (c) => {
  const p = proj(c), rec = safe(c.req.param("rec"));
  const { voice, zoom } = await c.req.json<{ voice: string; zoom: "off" | "push" }>();
  const uid = uidFor(c);
  if (realUid(uid) !== "admin") checkCanRender(uid); // trial and subscription limits (does nothing until payments are switched on)
  return c.json(startJob(c, `Render ${rec}`, async (log) => {
    const out = await withLedger(ledger(p, rec), "Voice and render", () => renderVideo(p, rec, voice, zoom, log));
    if (realUid(uid) !== "admin" && billingOn()) {
      try { recordRender(uid, Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", String(out)]).toString())); }
      catch (e) { console.error("could not measure the finished video", e); recordRender(uid, 60); }
    }
    return { ok: true };
  }, { key: `render:${p}:${rec}`, kind: "render" }));
});

// ---------- billing (Razorpay) ----------
initBilling(join(PROJECTS_DIR, ".billing.json"));
app.get("/api/billing", (c) => { const uid = uidFor(c); return c.json(realUid(uid) === "admin" ? { ...billingStatus(uid), knowledgeLocked: false } : billingStatus(uid)); });
app.post("/api/billing/subscribe", async (c) => {
  if (whoAmI(c)?.member) throw new BillingError(403, "Only the account owner can manage billing.");
  const { currency } = await c.req.json<{ currency?: string }>().catch(() => ({ currency: "" }));
  return c.json(await startSubscription(uidFor(c), String(currency ?? "")));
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
app.get("/api/team", (c) => {
  const w = whoAmI(c);
  const key = w?.member ? "" : uidFor(c);
  const owner = w?.member ? Object.keys(readTeams()).find((k) => wsUid(k) === uidFor(c)) : key;
  return c.json({ member: !!w?.member, you: w?.email ?? "", members: owner ? readTeams()[owner] ?? [] : [], max: MAX_TEAM });
});
app.post("/api/team", async (c) => {
  const key = ownerKeyOf(c), w = whoAmI(c);
  const { email } = await c.req.json<{ email?: string }>().catch(() => ({ email: "" }));
  const em = String(email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em) || em.length > 120) throw new HttpError(400, "Enter a valid email address.");
  if (em === w?.email) throw new HttpError(400, "That is your own email. You are already on the team.");
  if (ALLOWED_EMAILS.has(em) || ADMIN_EMAILS.has(em)) throw new HttpError(400, "That person already has their own Demoripple account.");
  const teams = readTeams();
  const other = Object.keys(teams).find((k) => k !== key && teams[k].includes(em));
  if (other) throw new HttpError(409, "That person is already on another team.");
  const list = teams[key] ?? [];
  if (list.includes(em)) return c.json({ members: list });
  if (list.length >= MAX_TEAM) throw new HttpError(400, `A team can have up to ${MAX_TEAM} people.`);
  teams[key] = [...list, em];
  mkdirSync(PROJECTS_DIR, { recursive: true });
  writeJson(TEAMS_FILE, teams);
  userCache.clear();
  return c.json({ members: teams[key] });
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
// Used by the sign-in page: only people on a team may be sent a first-time sign-in link.
const invHits = new Map<string, { n: number; t: number }>();
app.post("/api/invited", async (c) => {
  const ip = (c.req.header("x-forwarded-for") ?? "local").split(",")[0].trim();
  const hit = invHits.get(ip), fresh = !!hit && Date.now() - hit.t < 3600_000;
  if (fresh && hit!.n >= 20) throw new HttpError(429, "Too many requests. Try again later.");
  invHits.set(ip, { n: fresh ? hit!.n + 1 : 1, t: fresh ? hit!.t : Date.now() });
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
const reqHits = new Map<string, { n: number; t: number }>();
app.post("/api/request-access", async (c) => {
  const ip = (c.req.header("x-forwarded-for") ?? "local").split(",")[0].trim();
  const hit = reqHits.get(ip), fresh = !!hit && Date.now() - hit.t < 3600_000;
  if (fresh && hit!.n >= 5) throw new HttpError(429, "Too many requests. Try again later.");
  reqHits.set(ip, { n: fresh ? hit!.n + 1 : 1, t: fresh ? hit!.t : Date.now() });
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
  const first = rel.split(/[\\/]/)[0];
  if (!full.startsWith(root + sep) || !["assets", "output", "recordings", "drafts"].includes(first)) return new Response("Forbidden", { status: 403 });
  return sendFile(full, c.req.header("range"));
});
app.get("/", () => sendFile(join(WEB, "index.html")));
app.get("/app", () => sendFile(join(WEB, "app.html")));
app.get("/web/:f", (c) => sendFile(join(WEB, safe(c.req.param("f")))));
for (const f of ["style.css", "app.js", "recorder.js", "config.js"]) app.get("/" + f, () => sendFile(join(WEB, f)));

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
