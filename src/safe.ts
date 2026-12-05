// Checks for values that customers can save and that later reach ffmpeg or the file system.
import { resolve, sep } from "node:path";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

/** ffmpeg and ffprobe without freezing the server while they run. */
export const execFileP = promisify(execFile);

/** A crop is [x, y, w, h]: four whole numbers. Anything else is dropped, because it ends up inside an ffmpeg filter. */
export function cropOf(v: unknown): [number, number, number, number] | null {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map((x) => (typeof x === "number" ? x : NaN));
  return n.every((x) => Number.isInteger(x) && x >= 0 && x <= 20000) && n[2] > 0 && n[3] > 0 ? (n as [number, number, number, number]) : null;
}

/** Hex colour like #1A2B3C, or null. */
export const hexOf = (v: unknown): string | null => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : null);

/** A path the customer saved (logo, font): only files inside the project's own assets folder. Returns the full path, or "" if not allowed. */
export function assetPath(projectDir: string, rel: unknown): string {
  if (typeof rel !== "string" || !rel) return "";
  const root = resolve(projectDir, "assets"), full = resolve(projectDir, rel);
  return full.startsWith(root + sep) ? full : "";
}

/** Keeps only the brand fields we know, with safe values. */
export function cleanBrand(cur: Record<string, unknown>, incoming: unknown): Record<string, unknown> {
  const inc = incoming && typeof incoming === "object" && !Array.isArray(incoming) ? (incoming as Record<string, unknown>) : {};
  const out = { ...cur };
  for (const k of ["name", "tagline", "website", "font", "template"]) if (k in inc) out[k] = String(inc[k] ?? "").slice(0, 300);
  // logo and font: empty, or a file directly inside "assets/" (what the upload route returns)
  for (const k of ["logo", "fontFile"]) if (k in inc) { const v = inc[k]; out[k] = v === "" || v === null ? "" : typeof v === "string" && /^assets\/[^/\\]+$/.test(v) && !v.includes("..") ? v : cur[k] ?? ""; }
  if (inc.colors && typeof inc.colors === "object") {
    const colors = { ...((cur.colors as Record<string, string>) ?? {}) };
    for (const [k, v] of Object.entries(inc.colors as Record<string, unknown>)) { const h = hexOf(v); if (h && /^\w{1,20}$/.test(k)) colors[k] = h; }
    out.colors = colors;
  }
  return out;
}

/** Write a JSON file so that a crash in the middle never leaves a half-written file. */
export function writeJsonAtomic(f: string, v: unknown) {
  const tmp = `${f}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(v, null, 2));
  renameSync(tmp, f);
}

/** Read JSON; a damaged file is set aside as "<name>.damaged" (so it can be inspected) and the default is used instead of crashing every request. */
export function readJsonSafe<T>(f: string, fallback?: T): T {
  if (!existsSync(f)) return fallback as T;
  try { return JSON.parse(readFileSync(f, "utf8")) as T; }
  catch (e) {
    console.error("DAMAGED JSON FILE", f, (e as Error).message);
    try { renameSync(f, `${f}.damaged`); } catch { /* ignore */ }
    return fallback as T;
  }
}

/** The caller's address as the hosting proxy saw it: the LAST entry of x-forwarded-for (earlier entries are written by the caller and can be faked). */
export function clientIp(header: (k: string) => string | undefined): string {
  const xs = (header("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return xs[xs.length - 1] ?? "local";
}

/** Counts events per key inside a time window. Old keys are dropped so the table cannot grow without limit. */
export function makeLimiter(max: number, windowMs: number) {
  const m = new Map<string, { n: number; t: number }>();
  const live = (k: string) => { const h = m.get(k); return h && Date.now() - h.t < windowMs ? h : undefined; };
  const add = (k: string) => {
    const now = Date.now();
    if (m.size > 5000) for (const [kk, v] of m) if (now - v.t >= windowMs) m.delete(kk);
    const h = live(k); m.set(k, { n: (h?.n ?? 0) + 1, t: h?.t ?? now });
  };
  return {
    full: (k: string) => (live(k)?.n ?? 0) >= max,
    add,
    /** Counts one more and says whether it was still allowed. */
    take: (k: string) => { if ((live(k)?.n ?? 0) >= max) return false; add(k); return true; },
    clear: (k: string) => { m.delete(k); },
  };
}
