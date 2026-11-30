import { execFile, execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { deflateSync, crc32 } from "node:zlib";
import { prepareLogo } from "./logo.js";
import { readSite, urlsIn } from "./site.js";

/**
 * Video templates. Six complete looks the customer picks from before rendering. A template styles every scene:
 * the opening and closing cards, and the middle scenes (background, logo, section label, frame around the screen).
 * Painted without any image library: Node paints the shapes and writes PNGs, ffmpeg adds the logo and text.
 */
export const BW = 1280, BH = 720;

export interface BgStyle { id: string; name: string; group: "brand" | "style"; blurb: string }
export const BG_STYLES: BgStyle[] = [
  { id: "clean", name: "Clean light", group: "style", blurb: "Warm off-white, logo top-left, section pill, screen with a bold shadow" },
  { id: "midnight", name: "Midnight", group: "style", blurb: "Dark navy, logo on a white badge, accent pill and frame" },
  { id: "bold", name: "Bold brand colour", group: "style", blurb: "Your accent colour everywhere, thick frame, hard shadow" },
  { id: "side", name: "Side panel", group: "style", blurb: "Logo and section name in a left panel, screen on a grey stage" },
  { id: "topbar", name: "Top bar", group: "style", blurb: "A header bar with logo and section, screen below" },
  { id: "spotlight", name: "Soft spotlight", group: "style", blurb: "Pale brand tint with round shapes behind a floating screen" },
];
export const isStyleId = (id: unknown): id is string => typeof id === "string" && BG_STYLES.some((s) => s.id === id);
export const DEFAULT_STYLE = "clean";
export const defaultStyleFor = (_hasBrandLogo: boolean) => DEFAULT_STYLE;

export interface BrandInfo {
  name: string; tagline: string; website: string;
  logo: string; // path of a small prepared logo, or ""
  colors: { primary: string; secondary: string; background: string; accent: string; highlight?: string };
  fontPath: string;
  from: { colors: string; logo: string; name: string; tagline: string };
}

// ---------------------------------------------------------------- geometry: where the screen sits in each template

export interface Layout { x: number; y: number; w: number; h: number; r: number; border: number }
const even = (n: number) => Math.round(n / 2) * 2;
type Shadow = null | { dx: number; dy: number; blur: number; a: number };
const GEO: Record<string, { box: [number, number, number, number]; r: number; border: number; shadow: Shadow }> = {
  clean: { box: [70, 100, 1140, 548], r: 14, border: 4, shadow: { dx: 10, dy: 10, blur: 0, a: 1 } },
  midnight: { box: [80, 100, 1120, 548], r: 12, border: 3, shadow: null },
  bold: { box: [70, 100, 1140, 548], r: 8, border: 5, shadow: { dx: 9, dy: 9, blur: 0, a: 1 } },
  side: { box: [340, 60, 880, 580], r: 10, border: 1, shadow: null },
  topbar: { box: [70, 112, 1140, 536], r: 8, border: 1, shadow: null },
  spotlight: { box: [90, 100, 1100, 548], r: 18, border: 0, shadow: { dx: 0, dy: 14, blur: 22, a: 0.3 } },
};
const geoOf = (id: string | null) => GEO[id && GEO[id] ? id : DEFAULT_STYLE];
/** The screen is fitted, keeping its shape, into the template's box. */
export function layoutFor(styleId: string | null, srcW: number, srcH: number): Layout {
  const g = geoOf(styleId);
  const [bx, by, bw, bh] = g.box;
  const w = even(Math.min(bw, (bh * srcW) / srcH)), h = even((w * srcH) / srcW);
  return { x: even(bx + (bw - w) / 2), y: even(by + (bh - h) / 2), w, h, r: g.r, border: g.border };
}

// ---------------------------------------------------------------- painting (RGBA canvas with anti-aliased shapes)

type RGB = [number, number, number];
const parse = (h: string): RGB => { const s = /^#?[0-9a-f]{6}$/i.test(h) ? h.replace("#", "") : "6366F1"; return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB; };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const WHITE: RGB = [255, 255, 255];
const hexNo = (c: RGB | string) => (typeof c === "string" ? parse(c) : c).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

class Canvas {
  d: Uint8ClampedArray;
  constructor(public w: number, public h: number, bg: RGB | null = null) {
    this.d = new Uint8ClampedArray(w * h * 4);
    if (bg) for (let i = 0; i < w * h; i++) { this.d[i * 4] = bg[0]; this.d[i * 4 + 1] = bg[1]; this.d[i * 4 + 2] = bg[2]; this.d[i * 4 + 3] = 255; }
  }
  private put(x: number, y: number, c: RGB, a: number) {
    if (a <= 0 || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4, da = this.d[i + 3] / 255, oa = a + da * (1 - a);
    for (let k = 0; k < 3; k++) this.d[i + k] = (c[k] * a + this.d[i + k] * da * (1 - a)) / oa;
    this.d[i + 3] = oa * 255;
  }
  /** Rounded rectangle; blur > 0 gives a soft shadow edge. */
  rrect(x: number, y: number, w: number, h: number, r: number, c: RGB, a = 1, blur = 0) {
    const cx = x + w / 2, cy = y + h / 2, hw = w / 2, hh = h / 2, pad = Math.ceil(blur * 2) + 2;
    r = Math.min(r, hw, hh);
    for (let py = Math.max(0, Math.floor(y - pad)); py < Math.min(this.h, Math.ceil(y + h + pad)); py++) {
      for (let px = Math.max(0, Math.floor(x - pad)); px < Math.min(this.w, Math.ceil(x + w + pad)); px++) {
        const qx = Math.abs(px + 0.5 - cx) - hw + r, qy = Math.abs(py + 0.5 - cy) - hh + r;
        const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
        let t = blur ? Math.min(1, Math.max(0, 0.5 - sd / (2 * blur))) : Math.min(1, Math.max(0, 0.5 - sd));
        if (blur) t = t * t * (3 - 2 * t);
        this.put(px, py, c, a * t);
      }
    }
  }
  rect(x: number, y: number, w: number, h: number, c: RGB, a = 1) { this.rrect(x, y, w, h, 0, c, a); }
  circle(cx: number, cy: number, r: number, c: RGB, a = 1) {
    for (let py = Math.max(0, Math.floor(cy - r - 1)); py < Math.min(this.h, Math.ceil(cy + r + 1)); py++) {
      for (let px = Math.max(0, Math.floor(cx - r - 1)); px < Math.min(this.w, Math.ceil(cx + r + 1)); px++) {
        this.put(px, py, c, a * Math.min(1, Math.max(0, r - Math.hypot(px + 0.5 - cx, py + 0.5 - cy) + 0.5)));
      }
    }
  }
  png(): Buffer {
    const row = this.w * 4, raw = Buffer.alloc(this.h * (row + 1));
    for (let y = 0; y < this.h; y++) { raw[y * (row + 1)] = 0; Buffer.from(this.d.buffer, y * row, row).copy(raw, y * (row + 1) + 1); }
    const chunk = (type: string, data: Buffer) => {
      const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
      const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
      return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(this.w, 0); ihdr.writeUInt32BE(this.h, 4); ihdr[8] = 8; ihdr[9] = 6;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
  }
}

// ---------------------------------------------------------------- the colours a template works with

interface Pal { accent: RGB; ink: RGB; hi: RGB; onHi: RGB; onAccent: RGB; hiText: RGB; navy: RGB }
function palette(c: BrandInfo["colors"]): Pal {
  const accent = parse(c.accent), prim = parse(c.primary);
  const ink: RGB = lum(prim) < 0.35 ? prim : [17, 17, 17];
  const hi = c.highlight ? parse(c.highlight) : accent;
  return {
    accent, ink, hi,
    onHi: lum(hi) > 0.55 ? [17, 17, 17] : WHITE,
    onAccent: lum(accent) > 0.5 ? [17, 17, 17] : WHITE,
    hiText: lum(hi) > 0.55 ? mix(ink, WHITE, 0.3) : hi, // readable on white: the highlight itself, unless it is a pale colour
    navy: mix([8, 13, 32], ink, 0.35),
  };
}

// ---------------------------------------------------------------- text and logo, added with ffmpeg

const ff = (args: string[], cwd: string) => new Promise<void>((ok, fail) => {
  execFile("ffmpeg", ["-v", "error", "-y", ...args], { cwd, maxBuffer: 1 << 24 }, (e, _o, stderr) => (e ? fail(new Error(`template failed: ${String(stderr || e.message).trim().slice(-400)}`)) : ok()));
});
const wrap = (text: string, width: number, maxLines: number) => {
  const lines: string[] = [];
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    if (lines.length && (lines[lines.length - 1] + " " + w).length <= width) lines[lines.length - 1] += " " + w; else lines.push(w);
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/[,;:]?$/, "…"); }
  return lines;
};
const dimsCache = new Map<string, [number, number]>();
function dimsOf(file: string): [number, number] {
  const k = file + statSync(file).mtimeMs;
  let d = dimsCache.get(k);
  if (!d) { d = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", file]).toString().trim().split("x").map(Number) as [number, number]; dimsCache.set(k, d); }
  return d;
}
const fit = (iw: number, ih: number, mw: number, mh: number): [number, number] => { const s = Math.min(mw / iw, mh / ih, 4); return [Math.max(2, even(iw * s)), Math.max(2, even(ih * s))]; };
function ensureFont(workDir: string, info: BrandInfo) {
  const f = join(workDir, "bgfont.ttf");
  if (!existsSync(f)) copyFileSync(info.fontPath, f);
}
const hashCode = (s: string) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
/** Width in pixels of a line of text in the brand font (drawn once on a blank frame and measured). */
function measure(text: string, size: number, workDir: string): number {
  const f = `m_${Math.abs(hashCode(text + size))}.txt`;
  writeFileSync(join(workDir, f), text);
  const r = spawnSync("ffmpeg", ["-v", "info", "-f", "lavfi", "-i", "color=c=black:s=1800x200:d=0.2", "-vf", `drawtext=fontfile=bgfont.ttf:textfile=${f}:fontsize=${size}:fontcolor=white:x=20:y=40,cropdetect=limit=18:round=1:reset=1`, "-frames:v", "3", "-f", "null", "-"], { cwd: workDir, encoding: "utf8" });
  // The text's left and right edges (a higher limit clips the soft edges of the letters).
  const m = [...(r.stderr ?? "").matchAll(/x1:(\d+) x2:(\d+)/g)].pop();
  return m && Number(m[2]) > Number(m[1]) && Number(m[2]) < 1790 ? Number(m[2]) - Number(m[1]) + 1 : Math.round(text.length * size * 0.62);
}

interface Spot { x: number; y: number; w: number; h: number }
/** Fit the logo into a box (left-aligned or centred) and, if asked, paint a white badge behind it. */
function placeLogo(cv: Canvas, logo: string, box: { x: number; y: number; w: number; h: number; align: "left" | "center" }, badge: boolean): Spot | null {
  if (!logo || !existsSync(logo)) return null;
  const [iw, ih] = dimsOf(logo), pad = badge ? 10 : 0;
  const [w, h] = fit(iw, ih, box.w - pad * 2, box.h - pad * 2);
  const x = Math.round(box.align === "center" ? box.x + (box.w - w) / 2 : box.x + pad), y = Math.round(box.y + (box.h - h) / 2);
  if (badge) cv.rrect(x - pad, y - pad, w + pad * 2, h + pad * 2, 12, WHITE, 1);
  return { x, y, w, h };
}
let textN = 0;
const drawText = (workDir: string, s: string, size: number, color: RGB | string, x: string, y: string | number, alpha = 1) => {
  const f = `tpl_${process.pid}_${textN++}.txt`;
  writeFileSync(join(workDir, f), s);
  return `drawtext=fontfile=bgfont.ttf:textfile=${f}:fontsize=${size}:fontcolor=0x${hexNo(color)}@${alpha}:x=${x}:y=${y}`;
};
/** Overlay the logo (or, with no logo, the brand name as text) and then the given drawtext filters onto a painted canvas. */
async function finish(cv: Canvas, spot: Spot | null, logo: string, texts: string[], outFile: string, workDir: string, tag: string) {
  const base = join(workDir, `tpl_${tag}.png`);
  writeFileSync(base, cv.png());
  const chain = texts.length ? texts.join(",") : "null";
  if (spot) {
    await ff(["-i", base, "-i", logo, "-filter_complex", `[1:v]scale=${spot.w}:${spot.h}[lg];[0:v][lg]overlay=${spot.x}:${spot.y}:format=auto,${chain}[out]`, "-map", "[out]", "-frames:v", "1", outFile], workDir);
  } else {
    await ff(["-i", base, "-vf", chain, "-frames:v", "1", outFile], workDir);
  }
}

// ---------------------------------------------------------------- the six templates: middle-scene background

interface Look { bg: RGB; fg: RGB; logoBox: { x: number; y: number; w: number; h: number; align: "left" | "center" }; badge: boolean }
function look(id: string, p: Pal): Look {
  const head = { x: 56, y: 26, w: 210, h: 48, align: "left" as const };
  switch (id) {
    case "midnight": return { bg: p.navy, fg: WHITE, logoBox: { ...head, w: 230, h: 58 }, badge: true };
    case "bold": return { bg: p.accent, fg: p.onAccent, logoBox: head, badge: false };
    case "side": return { bg: [238, 240, 244], fg: p.ink, logoBox: { x: 36, y: 30, w: 230, h: 60, align: "left" }, badge: false };
    case "topbar": return { bg: [233, 236, 241], fg: p.ink, logoBox: { x: 48, y: 16, w: 200, h: 52, align: "left" }, badge: false };
    case "spotlight": return { bg: mix(WHITE, p.accent, 0.16), fg: p.ink, logoBox: head, badge: false };
    default: return { bg: [245, 245, 240], fg: p.ink, logoBox: head, badge: false };
  }
}

/** Paints a template's background, the frame behind the screen and the logo. Everything except the section label and the screen itself. */
export async function makeBackground(id: string, info: BrandInfo, outFile: string, workDir: string, srcW = 1920, srcH = 1080): Promise<void> {
  workDir = resolve(workDir); outFile = resolve(outFile);
  mkdirSync(workDir, { recursive: true });
  ensureFont(workDir, info);
  const p = palette(info.colors), L = look(id, p), g = geoOf(id), lay = layoutFor(id, srcW, srcH);
  const cv = new Canvas(BW, BH, L.bg);
  if (id === "midnight") { cv.circle(1130, -40, 380, p.accent, 0.14); cv.circle(60, 760, 300, p.accent, 0.08); }
  if (id === "side") { cv.rect(0, 0, 300, BH, WHITE); cv.rect(299, 0, 1, BH, [214, 218, 226]); }
  if (id === "topbar") { cv.rect(0, 0, BW, 84, WHITE); cv.rect(0, 84, BW, 5, p.accent); }
  if (id === "spotlight") { cv.circle(1080, 40, 330, p.accent, 0.5); cv.circle(110, 760, 250, mix(p.accent, WHITE, 0.45), 0.7); }
  // The frame behind the screen: shadow, then the border colour.
  const ink = id === "midnight" ? p.accent : id === "side" || id === "topbar" ? [203, 208, 217] as RGB : p.ink;
  const bold = id === "bold" ? p.onAccent : ink;
  if (g.shadow) cv.rrect(lay.x - lay.border + g.shadow.dx, lay.y - lay.border + g.shadow.dy, lay.w + lay.border * 2, lay.h + lay.border * 2, lay.r + lay.border, id === "bold" || id === "clean" ? bold : [0, 0, 0], g.shadow.a, g.shadow.blur);
  if (lay.border) cv.rrect(lay.x - lay.border, lay.y - lay.border, lay.w + lay.border * 2, lay.h + lay.border * 2, lay.r + lay.border, id === "bold" ? bold : ink, 1);
  const spot = placeLogo(cv, info.logo, L.logoBox, L.badge);
  const texts: string[] = [];
  if (!spot) texts.push(drawText(workDir, info.name, 32, L.fg, String(L.logoBox.x), L.logoBox.y + 6));
  await finish(cv, spot, info.logo, texts, outFile, workDir, `bg_${id}`);
}

/** Rounded-corner mask for the screen window (white = visible), as a PNG the same size as the window. */
export function windowMask(id: string, w: number, h: number, workDir: string): string {
  const out = join(resolve(workDir), `mask_${id}_${w}x${h}.png`);
  if (!existsSync(out)) { const cv = new Canvas(w, h, [0, 0, 0]); cv.rrect(0, 0, w, h, layoutFor(id, w, h).r, WHITE, 1); writeFileSync(out, cv.png()); }
  return out;
}

export interface Label { png: string; x: number; y: number; draw: string }
/** The section label for one middle scene: a pill, header text or panel text depending on the template. */
export function planLabel(id: string, info: BrandInfo, text: string, workDir: string, key: string): Label {
  workDir = resolve(workDir); ensureFont(workDir, info);
  const p = palette(info.colors);
  const t = text.trim();
  if (!t) return { png: "", x: 0, y: 0, draw: "" };
  if (id === "topbar") return { png: "", x: 0, y: 0, draw: drawText(workDir, t.toUpperCase(), 20, p.ink, "w-text_w-56", 30) };
  if (id === "side") {
    const lines = wrap(t, 16, 4);
    const parts = [drawText(workDir, "SECTION", 15, p.hiText, "36", 164)];
    lines.forEach((l, i) => parts.push(drawText(workDir, l, 26, p.ink, "36", 192 + i * 34)));
    const bar = 192 + lines.length * 34 + 12;
    return { png: "", x: 0, y: 0, draw: [...parts, `drawbox=x=36:y=${bar}:w=44:h=5:color=0x${hexNo(p.accent)}:t=fill`].join(",") };
  }
  const label = t.toUpperCase(), size = 17, pad = 24, tw = measure(label, size, workDir), pw = tw + pad * 2, ph = 36;
  const [bg, fg] = id === "midnight" ? [p.accent, p.onAccent] : id === "bold" ? [p.onAccent, p.accent] : id === "spotlight" ? [WHITE, p.ink] : [p.hi, p.onHi];
  const cv = new Canvas(pw, ph);
  cv.rrect(0, 0, pw, ph, ph / 2, bg, id === "spotlight" ? 0.92 : 1);
  const png = join(workDir, `label_${id}_${key}.png`);
  writeFileSync(png, cv.png());
  const x = BW - 56 - pw, y = 32;
  return { png, x, y, draw: drawText(workDir, label, size, fg, String(x + pad), y + 8) };
}

// ---------------------------------------------------------------- the six templates: opening and closing cards

/** One full 1280x720 card (opening or closing) in the template's look. */
export async function makeCard(id: string, info: BrandInfo, title: string, sub: string, outFile: string, workDir: string): Promise<void> {
  workDir = resolve(workDir); outFile = resolve(outFile);
  mkdirSync(workDir, { recursive: true }); ensureFont(workDir, info);
  const p = palette(info.colors), texts: string[] = [];
  let bg: RGB = WHITE, tc: RGB = p.ink, sc: RGB = p.hiText, badge = false;
  const centred = id !== "side";
  if (id === "midnight") { bg = p.navy; tc = WHITE; sc = [184, 192, 216]; badge = true; }
  if (id === "bold") { bg = p.accent; tc = p.onAccent; sc = p.onAccent; }
  if (id === "spotlight") { bg = mix(WHITE, p.accent, 0.16); sc = p.ink; }
  const cv = new Canvas(BW, BH, bg);
  if (id === "midnight") { cv.circle(1160, -60, 420, p.accent, 0.14); }
  if (id === "topbar") cv.rect(0, 0, BW, 10, p.accent);
  if (id === "spotlight") { cv.circle(640, 360, 330, p.accent, 0.5); cv.circle(1180, 640, 120, mix(p.accent, WHITE, 0.4), 0.7); }
  let spot: Spot | null;
  const inCircle = id === "spotlight"; // the title must stay inside the circle (about 560px wide)
  const titleSize = Math.min(title.length > 34 ? 44 : title.length > 22 ? 52 : 60, inCircle ? 46 : 60);
  const lines = wrap(title, centred ? Math.round((inCircle ? 540 : 1000) / (titleSize * 0.55)) : Math.round(620 / (titleSize * 0.58)), inCircle ? 4 : 3);
  if (!centred) {
    cv.rect(0, 0, 500, BH, p.ink);
    spot = placeLogo(cv, info.logo, { x: 50, y: 250, w: 400, h: 220, align: "center" }, true);
    if (!spot) texts.push(drawText(workDir, info.name, 52, WHITE, "60", 330));
    const h0 = 360 - ((lines.length * (titleSize + 12)) / 2) - 20;
    lines.forEach((l, i) => texts.push(drawText(workDir, l, titleSize, p.ink, "560", h0 + i * (titleSize + 12))));
    const yb = h0 + lines.length * (titleSize + 12) + 6;
    cv.rect(560, yb, 56, 6, p.accent);
    if (sub) wrap(sub, 34, 3).forEach((l, i) => texts.push(drawText(workDir, l, 26, mix(p.ink, WHITE, 0.35), "560", yb + 26 + i * 36)));
  } else {
    const logoH = 140, blockH = logoH + 36 + lines.length * (titleSize + 12) + (sub ? 56 : 0), top = Math.round((BH - blockH) / 2);
    spot = placeLogo(cv, info.logo, { x: 340, y: top, w: 600, h: logoH, align: "center" }, badge);
    if (!spot) texts.push(drawText(workDir, info.name, 72, tc, "(w-text_w)/2", top + 30));
    let y = top + logoH + 36;
    lines.forEach((l) => { texts.push(drawText(workDir, l, titleSize, tc, "(w-text_w)/2", y)); y += titleSize + 12; });
    if (id === "midnight") cv.rect(600, y + 2, 80, 4, p.accent);
    if (sub) texts.push(drawText(workDir, wrap(sub, inCircle ? 40 : 70, 1)[0], 28, sc, "(w-text_w)/2", y + (id === "midnight" ? 22 : 8)));
  }
  await finish(cv, spot, info.logo, texts, outFile, workDir, `card_${id}`);
}

// ---------------------------------------------------------------- what we know about the customer's brand

interface BrandFile { name?: string; tagline?: string; website?: string; logo?: string; fontFile?: string; colors?: Partial<BrandInfo["colors"]> }
const DEFAULT_COLORS = { primary: "#1E1B4B", secondary: "#EC4899", background: "#FFFFFF", accent: "#6366F1" };
const FONT_FALLBACKS = ["C:\\Windows\\Fonts\\arialbd.ttf", "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"];

/** The company website: the brand kit, else the first website listed in the knowledge base, else one mentioned in it. */
export function findWebsite(projectDir: string, brand: BrandFile): string {
  if (brand.website && /^https?:\/\//i.test(brand.website)) return brand.website;
  if (brand.website && /\./.test(brand.website)) return "https://" + brand.website;
  try {
    const s = JSON.parse(readFileSync(join(projectDir, "knowledge", "sources.json"), "utf8")) as { urls?: string[] };
    if (s.urls?.[0]) return s.urls[0];
  } catch { /* none */ }
  try {
    const t = readFileSync(join(projectDir, "knowledge.compiled.md"), "utf8");
    const u = urlsIn(t)[0] ?? (t.match(/\b(?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i)?.[0] ? "https://" + t.match(/\b(?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+\b/i)![0] : "");
    if (u) return u;
  } catch { /* not compiled yet */ }
  return "";
}

const cachedLogo = (src: string, out: string) => (existsSync(out) && statSync(out).mtimeMs >= statSync(src).mtimeMs ? out : prepareLogo(src, out));

/** One image per template for the picker: the customer's own recording framed exactly as the render will frame it, or the opening card. */
export async function previewBackground(projectDir: string, rec: string, id: string, workDir: string, opts: { card?: boolean; label?: string } = {}): Promise<Buffer> {
  workDir = resolve(workDir); projectDir = resolve(projectDir);
  mkdirSync(workDir, { recursive: true });
  const info = await resolveBrandInfo(projectDir, workDir);
  ensureFont(workDir, info);
  if (opts.card) {
    const card = join(workDir, `prevcard_${id}.png`), out = join(workDir, `prevcard_${id}_s.png`);
    await makeCard(id, info, "Your video title", info.tagline, card, workDir);
    await ff(["-i", card, "-vf", "scale=640:360", "-frames:v", "1", out], workDir);
    return readFileSync(out);
  }
  const source = join(projectDir, "recordings", `${rec}.mp4`);
  let crop: number[] | null = null;
  try { crop = (JSON.parse(readFileSync(join(projectDir, "recordings", `${rec}.json`), "utf8")) as { crop?: number[] }).crop ?? null; } catch { /* no settings yet */ }
  const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", source]).toString().trim().split(/[\s,]+/).map(Number);
  const [vw, vh] = probe, dur = probe[2] || 10;
  const srcW = crop ? crop[2] : vw, srcH = crop ? crop[3] : vh;
  const lay = layoutFor(id, srcW, srcH);
  const bg = join(workDir, `bgp_${id}.png`), out = join(workDir, `prev_${id}.png`);
  await makeBackground(id, info, bg, workDir, srcW, srcH);
  const mask = windowMask(id, lay.w, lay.h, workDir), lab = planLabel(id, info, opts.label ?? "Your section", workDir, "prev");
  const cropF = crop ? `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},` : "";
  const fc = [
    `[1:v]${cropF}scale=${lay.w}:${lay.h},format=yuva420p[w0]`, `[2:v]format=gray[m]`, `[w0][m]alphamerge[win]`,
    `[0:v][win]overlay=${lay.x}:${lay.y}[o1]`,
    lab.png ? `[o1][3:v]overlay=${lab.x}:${lab.y}[o2]` : `[o1]null[o2]`,
    `[o2]${lab.draw ? lab.draw + "," : ""}scale=640:360[v]`,
  ].join(";");
  const frame = join(workDir, `frame_${rec.replace(/[^\w-]/g, "_")}.png`);
  await ff(["-ss", (dur * 0.4).toFixed(2), "-i", source, "-frames:v", "1", frame], workDir);
  const inputs = ["-i", bg, "-i", frame, "-i", mask, ...(lab.png ? ["-i", lab.png] : [])];
  await ff([...inputs, "-filter_complex", fc, "-map", "[v]", "-frames:v", "1", out], workDir);
  return readFileSync(out);
}

/** Brand details for the backgrounds: the brand kit first, filled in from the website where the kit is empty or still the default. */
export async function resolveBrandInfo(projectDir: string, workDir: string): Promise<BrandInfo> {
  workDir = resolve(workDir); projectDir = resolve(projectDir);
  const brand: BrandFile = JSON.parse(readFileSync(join(projectDir, "brand.json"), "utf8"));
  const website = findWebsite(projectDir, brand);
  const site = website ? await readSite(website, projectDir) : null;
  const kc = { ...DEFAULT_COLORS, ...(brand.colors ?? {}) };
  const kitDefault = (Object.keys(DEFAULT_COLORS) as (keyof typeof DEFAULT_COLORS)[]).every((k) => kc[k].toLowerCase() === DEFAULT_COLORS[k].toLowerCase());
  const useSiteColors = kitDefault && !!site?.accent;
  const colors = useSiteColors ? { primary: site!.primary!, secondary: site!.secondary!, background: "#FFFFFF", accent: site!.accent!, highlight: kc.highlight } : kc;
  const kitLogo = brand.logo ? resolve(projectDir, brand.logo) : "";
  const logoSrc = kitLogo && existsSync(kitLogo) ? kitLogo : site?.logo && existsSync(resolve(projectDir, site.logo)) ? resolve(projectDir, site.logo) : "";
  const generic = !brand.name || /^(project|my project|untitled)\s*\d*$/i.test(brand.name.trim());
  const brandFont = brand.fontFile ? resolve(projectDir, brand.fontFile) : "";
  return {
    name: (generic ? site?.name : brand.name) || brand.name || "Your company",
    tagline: brand.tagline || site?.tagline || "",
    website,
    logo: logoSrc ? cachedLogo(logoSrc, join(workDir, "bg_logo.png")) : "",
    colors,
    fontPath: (brandFont && existsSync(brandFont) ? brandFont : FONT_FALLBACKS.find((f) => existsSync(f))) ?? FONT_FALLBACKS[0],
    from: {
      colors: useSiteColors ? "your website" : kitDefault ? "the Demoji palette (add a brand kit or website to change it)" : "your brand kit",
      logo: kitLogo && existsSync(kitLogo) ? "your brand kit" : logoSrc ? "your website" : "none found",
      name: generic && site?.name ? "your website" : "your brand kit",
      tagline: brand.tagline ? "your brand kit" : site?.tagline ? "your website" : "none",
    },
  };
}
