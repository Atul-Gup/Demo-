import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { join } from "node:path";
import { dominantColors } from "./logo.js";

/** Only public web addresses may be fetched. The server must never be pointed at internal addresses. */
export const privateIp = (ip: string) => {
  const v = ip.toLowerCase();
  if (isIP(v) === 4) return /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|192\.0\.0\.|198\.1[89]\.|22[4-9]\.|2[3-5]\d\.)/.test(v);
  // IPv6: loopback, unspecified, IPv4-mapped (::ffff:...), NAT64, unique-local, link-local and site-local ranges.
  return /^(::|0:0:0:0:0:|64:ff9b:|f[cd][0-9a-f]{2}:|fe[89abc][0-9a-f]:)/.test(v) || v === "::1";
};
export async function assertPublicUrl(u: string): Promise<URL> {
  let url: URL;
  try { url = new URL(u); } catch { throw new Error(`${u} is not a valid web address`); }
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http and https addresses are allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal") || host.endsWith(".local")) throw new Error("That address is not public");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(privateIp)) throw new Error("That address is not public");
  return url;
}

/** Looks up a name and refuses private answers. It runs again at connection time, so a site cannot answer "public" to the check and "127.0.0.1" to the real request. */
const safeLookup = ((host: string, opts: { all?: boolean; family?: number }, cb: (...a: unknown[]) => void) => {
  lookup(host, { all: true, family: opts?.family }).then((list) => {
    const ok = list.filter((a) => !privateIp(a.address));
    if (!ok.length || ok.length !== list.length) return cb(new Error("That address is not public"));
    if (opts?.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family);
  }, (e) => cb(e));
}) as unknown as NonNullable<import("node:http").RequestOptions["lookup"]>;

function getOnce(url: URL, accept: string, maxBytes: number): Promise<{ status: number; headers: import("node:http").IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, { method: "GET", lookup: safeLookup, timeout: 9000, headers: { "user-agent": "Mozilla/5.0 (compatible; demo-engine)", accept } }, (res) => {
      const chunks: Buffer[] = []; let n = 0;
      res.on("data", (d: Buffer) => { n += d.length; if (n > maxBytes) { req.destroy(new Error(`${url.href} is too large`)); return; } chunks.push(d); });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timed out")));
    req.on("error", reject);
    req.end();
  });
}

/** GET a public page (or file), following up to 3 redirects, with a size and time limit. */
export async function fetchPublic(u: string, maxBytes = 1_500_000, accept = "text/html,*/*"): Promise<{ body: Buffer; type: string; url: string }> {
  let cur = u;
  for (let hop = 0; hop < 4; hop++) {
    const url = await assertPublicUrl(cur);
    const res = await getOnce(url, accept, maxBytes);
    const loc = res.headers.location;
    if (res.status >= 300 && res.status < 400 && loc) { cur = new URL(loc, url).href; continue; }
    if (res.status < 200 || res.status >= 300) throw new Error(`${cur} -> HTTP ${res.status}`);
    return { body: res.body, type: String(res.headers["content-type"] ?? ""), url: cur };
  }
  throw new Error(`${u} redirects too many times`);
}

// ---------------------------------------------------------------- brand from a website

export interface SiteBrand { v?: number; url: string; name?: string; tagline?: string; accent?: string; secondary?: string; primary?: string; logo?: string; at: number }

const dec = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/\s+/g, " ").trim();
const meta = (html: string, key: string) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i"));
  const c = m?.[0].match(/content=["']([^"']*)["']/i);
  return c ? dec(c[1]) : "";
};
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexOf = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const hsl = (h: string) => {
  const [r, g, b] = rgb(h).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let hue = 0;
  if (d) hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: ((hue * 60) + 360) % 360, s, l };
};

/** Best-effort read of a company site: name, one-line description, brand colours and logo. Never throws. */
export async function readSite(website: string, projectDir: string): Promise<SiteBrand | null> {
  const cache = join(projectDir, "site-brand.json");
  try {
    if (existsSync(cache)) { const c = JSON.parse(readFileSync(cache, "utf8")) as SiteBrand; if (c.v === 2 && c.url === website && Date.now() - c.at < 24 * 3600_000) return c; }
  } catch { /* re-read */ }
  try {
    const page = await fetchPublic(website);
    const html = page.body.toString("utf8");
    const out: SiteBrand = { v: 2, url: website, at: Date.now() };
    const title = meta(html, "og:site_name") || dec((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").split(/\s[|\-–—:]\s/)[0] ?? "");
    if (title && title.length <= 40) out.name = title;
    const desc = meta(html, "og:description") || meta(html, "description");
    if (desc) out.tagline = (desc.match(/^.{20,110}?[.!?](\s|$)/)?.[0] ?? desc.slice(0, 95).replace(/\s+\S*$/, "")).trim()
    if (out.tagline) out.tagline = out.tagline.replace(/[\s,;:–—-]+$/, "");

    // Colours: the theme colour, then the most used saturated colours in the page and its first two stylesheets.
    let css = html;
    const sheets = [...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi)].map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1]).filter(Boolean).slice(0, 2) as string[];
    for (const h of sheets) { try { css += "\n" + (await fetchPublic(new URL(h, page.url).href, 600_000, "text/css,*/*")).body.toString("utf8"); } catch { /* skip */ } }
    const count = new Map<string, number>();
    // Site builders (Wix, Squarespace...) ship their own default colours in every page; those are not the company's.
    const PLATFORM = new Set(["#116dff", "#3899ec", "#5e97ff", "#07875d", "#fdcd2d", "#ee5951", "#ff4040", "#4eb7f5", "#2b5672", "#00a3ff", "#162d3d", "#7fccf7", "#3b4057"]);
    for (const m of css.matchAll(/#([0-9a-fA-F]{6})\b/g)) { const h = "#" + m[1].toLowerCase(); if (!PLATFORM.has(h)) count.set(h, (count.get(h) ?? 0) + 1); }
    const theme = meta(html, "theme-color");
    if (/^#[0-9a-f]{6}$/i.test(theme)) count.set(theme.toLowerCase(), (count.get(theme.toLowerCase()) ?? 0) + 50);
    const vivid = [...count.entries()].filter(([h]) => { const c = hsl(h); return c.s >= 0.35 && c.l >= 0.18 && c.l <= 0.75; }).sort((a, b) => b[1] - a[1]);
    const picks: string[] = [];
    for (const [h] of vivid) { if (picks.every((p) => Math.abs(hsl(p).h - hsl(h).h) > 25)) picks.push(h); if (picks.length === 2) break; }
    if (picks[0]) { out.accent = picks[0]; out.secondary = picks[1] ?? picks[0]; out.primary = hexOf(rgb(picks[0]).map((v) => v * 0.22)); }

    // Logo: an image whose address mentions "logo", else the share image, else the touch icon.
    const imgs = [...html.matchAll(/<img[^>]+>/gi)].map((m) => m[0]).filter((t) => /logo/i.test(t)).map((t) => t.match(/\ssrc=["']([^"']+)["']/i)?.[1]).filter(Boolean) as string[];
    const icon = html.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*>/i)?.[0].match(/href=["']([^"']+)["']/i)?.[1];
    // The share picture is usually a hero photo, not a logo: use it only to learn the brand colours.
    const ogImg = meta(html, "og:image");
    let imageColors: string[] = [];
    if (ogImg) {
      try {
        const f = await fetchPublic(new URL(ogImg, page.url).href, 3_000_000, "image/*");
        mkdirSync(join(projectDir, "assets"), { recursive: true });
        const p = join(projectDir, "assets", "site_image_src");
        writeFileSync(p, f.body);
        imageColors = dominantColors(p);
      } catch { /* none */ }
    }
    // Many sites (Wix especially) do not call the logo "logo": take the first small, wide picture near the top of the page.
    const headerImgs: string[] = [];
    for (const t of [...html.matchAll(/<img[^>]+>/gi)].map((m) => m[0]).slice(0, 6)) {
      const srcset = t.match(/\ssrcset=["']([^"']+)["']/i)?.[1] ?? "";
      let u = (srcset.split(/\s+\d+(?:\.\d+)?x\s*,?\s*/)[0] || t.match(/\ssrc=["']([^"']+)["']/i)?.[1] || "").trim();
      const wh = u.match(/w_(\d+),h_(\d+)/);
      if (!u || !wh) continue;
      const w = +wh[1], h = +wh[2];
      if (w <= 420 && w / h >= 1.2 && w / h <= 6 && !/\.(jpe?g)(\/|$|\?)/i.test(u)) { headerImgs.push(u.replace(/w_\d+,h_\d+/, `w_${w * 4},h_${h * 4}`).replace(/,enc_avif|,quality_auto/g, "")); }
    }
    for (const cand of [...imgs.slice(0, 2), ...headerImgs.slice(0, 2)]) { // (the touch icon is often the site builder's own, so it is not used)
      try {
        const f = await fetchPublic(new URL(cand, page.url).href, 3_000_000, "image/*");
        if (!/image\/(png|jpe?g|webp|gif)/i.test(f.type)) continue;
        mkdirSync(join(projectDir, "assets"), { recursive: true });
        const raw = join(projectDir, "assets", "site_logo_src"), dst = join(projectDir, "assets", "site_logo.png");
        writeFileSync(raw, f.body);
        execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "image2", "-i", raw, "-frames:v", "1", dst], { stdio: "ignore" });
        out.logo = "assets/site_logo.png";
        imageColors = [...dominantColors(dst), ...imageColors];
        break;
      } catch { /* next candidate */ }
    }
    // Colours seen in the site's own pictures beat the stylesheet (which is often just a site builder's defaults).
    if (imageColors[0]) {
      const lum = (h: string) => (rgb(h)[0] * 0.299 + rgb(h)[1] * 0.587 + rgb(h)[2] * 0.114) / 255;
      out.accent = imageColors[0];
      out.secondary = imageColors[1] ?? imageColors[0];
      out.primary = lum(out.accent) > 0.55 ? "#14141C" : hexOf(rgb(out.accent).map((v) => v * 0.22));
    }
    writeFileSync(cache, JSON.stringify(out, null, 1));
    return out;
  } catch (e) { console.warn("site read failed:", (e as Error).message.slice(0, 160)); return null; }
}

const SKIP = /(^|\.)(linkedin|facebook|twitter|x|youtube|youtu|instagram|google|googleapis|gstatic|w3|schemas\.openxmlformats|microsoft|office|apple|github|wa)\.(com|org|be|me)$/i;
/** URLs mentioned inside the customer's knowledge files (slides, documents, notes). */
export function urlsIn(text: string): string[] {
  const found = (text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? []).map((u) => u.replace(/[.,;:!?]+$/, ""));
  const seen = new Set<string>(), out: string[] = [];
  for (const u of found) { try { const x = new URL(u); if (SKIP.test(x.hostname)) continue; const k = x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, ""); if (!seen.has(k)) { seen.add(k); out.push(u); } } catch { /* ignore */ } }
  return out;
}
/** Bare domains written as text ("www.godiwo.com") also count as the company website. */
export function domainsIn(text: string): string[] {
  return (text.match(/\b(?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/gi) ?? []).map((d) => "https://" + d);
}
