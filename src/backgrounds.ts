import { execFile, execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { assetPath, cropOf, hexOf } from "./safe.js";
import { createHash } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import { prepareLogo } from "./logo.js";
import { readSite, urlsIn } from "./site.js";

/**
 * Video templates. Six complete looks the customer picks from before rendering. A template styles every scene:
 * the opening and closing cards, and the middle scenes (background, logo, section label, frame around the screen).
 * Designed in the Claude Design canvas "Demoripple video templates". Colours always come from the customer's brand.
 * Painted without any image library: Node paints the shapes and writes PNGs, ffmpeg adds the logo and text.
 */
export const BW = 1280, BH = 720;
/** Bump when a template's look changes, so saved previews are painted again. */
const TEMPLATE_VERSION = "2026-12-02-a";

export interface BgStyle { id: string; name: string; group: "brand" | "style"; blurb: string }
export const BG_STYLES: BgStyle[] = [
  { id: "aurora", name: "Aurora", group: "style", blurb: "Dark navy with a soft brand glow, glowing frame and a glass section pill" },
  { id: "clean", name: "Clean light", group: "style", blurb: "Warm off-white, logo top-left, accent pill, screen with a soft shadow" },
  { id: "browser", name: "Browser window", group: "style", blurb: "Your screen inside a browser window on a soft brand-tinted background" },
  { id: "focus", name: "Focus", group: "style", blurb: "Near-black stage, a big screen and the section name as a lower-third" },
  { id: "side", name: "Side panel", group: "style", blurb: "Logo and section name in a left panel, screen on a grey stage" },
  { id: "bold", name: "Bold brand colour", group: "style", blurb: "Your accent colour everywhere, thick dark frame, hard shadow" },
];
/** Ids saved by earlier versions still render: they map onto the nearest new template. */
const LEGACY_STYLE: Record<string, string> = { midnight: "aurora", topbar: "browser", spotlight: "focus" };
export const isStyleId = (id: unknown): id is string => typeof id === "string" && (BG_STYLES.some((s) => s.id === id) || Object.hasOwn(LEGACY_STYLE, id));
export const DEFAULT_STYLE = "clean";
export const defaultStyleFor = (_hasBrandLogo: boolean) => DEFAULT_STYLE;
const canon = (id: string | null | undefined): string => { const k = id ? (Object.hasOwn(LEGACY_STYLE, id) ? LEGACY_STYLE[id] : id) : ""; return BG_STYLES.some((s) => s.id === k) ? k : DEFAULT_STYLE; };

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
  aurora: { box: [140, 112, 1000, 562], r: 14, border: 1, shadow: null },
  clean: { box: [153, 100, 974, 548], r: 14, border: 1, shadow: { dx: 0, dy: 20, blur: 24, a: 0.22 } },
  browser: { box: [150, 134, 981, 552], r: 10, border: 0, shadow: null },
  focus: { box: [90, 28, 1100, 619], r: 10, border: 0, shadow: { dx: 0, dy: 30, blur: 36, a: 0.75 } },
  side: { box: [340, 60, 880, 580], r: 10, border: 1, shadow: null },
  bold: { box: [153, 100, 974, 548], r: 8, border: 5, shadow: { dx: 9, dy: 9, blur: 0, a: 1 } },
};
const geoOf = (id: string | null) => GEO[canon(id)];
/** The screen is fitted, keeping its shape, into the template's box. */
export function layoutFor(styleId: string | null, srcW: number, srcH: number): Layout {
  const g = geoOf(styleId);
  const [bx, by, bw, bh] = g.box;
  const w = even(Math.min(bw, (bh * srcW) / srcH)), h = even((w * srcH) / srcW);
  const top = canon(styleId) === "browser"; // the page sits right under the browser's title bar
  return { x: even(bx + (bw - w) / 2), y: even(top ? by : by + (bh - h) / 2), w, h, r: g.r, border: g.border };
}

// ---------------------------------------------------------------- painting (RGBA canvas with anti-aliased shapes)

type RGB = [number, number, number];
const parse = (h: string): RGB => { const s = /^#?[0-9a-f]{6}$/i.test(h) ? h.replace("#", "") : "6366F1"; return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB; };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lum = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
const WHITE: RGB = [255, 255, 255];
const VIOLET: RGB = [124, 58, 237];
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
  /** A soft radial glow: full strength `a` at the centre, fading smoothly to nothing at radius r. */
  glow(cx: number, cy: number, r: number, c: RGB, a: number) {
    for (let py = Math.max(0, Math.floor(cy - r)); py < Math.min(this.h, Math.ceil(cy + r)); py++) {
      for (let px = Math.max(0, Math.floor(cx - r)); px < Math.min(this.w, Math.ceil(cx + r)); px++) {
        const t = 1 - Math.hypot(px + 0.5 - cx, py + 0.5 - cy) / r;
        if (t > 0) this.put(px, py, c, a * t * t);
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

interface Pal { accent: RGB; ink: RGB; hi: RGB; onHi: RGB; onAccent: RGB; hiText: RGB; navy: RGB; pop: RGB }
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
    pop: lum(hi) > 0.35 ? hi : lum(accent) > 0.35 ? accent : [251, 191, 36], // a bright colour that reads on a dark stage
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
type Align = "left" | "center" | "right";
/** Fit the logo into a box (left, centred or right aligned) and, if asked, paint a white badge behind it. */
function placeLogo(cv: Canvas, logo: string, box: { x: number; y: number; w: number; h: number; align: Align }, badge: boolean): Spot | null {
  if (!logo || !existsSync(logo)) return null;
  const [iw, ih] = dimsOf(logo), pad = badge ? 10 : 0;
  const [w, h] = fit(iw, ih, box.w - pad * 2, box.h - pad * 2);
  const x = Math.round(box.align === "center" ? box.x + (box.w - w) / 2 : box.align === "right" ? box.x + box.w - w - pad : box.x + pad), y = Math.round(box.y + (box.h - h) / 2);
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

interface Look { bg: RGB; fg: RGB; logoBox: { x: number; y: number; w: number; h: number; align: Align }; badge: boolean }
function look(id: string, p: Pal): Look {
  const head = { x: 56, y: 26, w: 210, h: 48, align: "left" as const };
  switch (id) {
    case "aurora": return { bg: p.navy, fg: WHITE, logoBox: { ...head, w: 230, h: 58 }, badge: true };
    case "bold": return { bg: p.accent, fg: p.onAccent, logoBox: head, badge: false };
    case "side": return { bg: [238, 240, 244], fg: p.ink, logoBox: { x: 36, y: 30, w: 230, h: 60, align: "left" }, badge: false };
    case "browser": return { bg: mix(WHITE, p.accent, 0.14), fg: p.ink, logoBox: head, badge: false };
    case "focus": return { bg: [5, 7, 12], fg: WHITE, logoBox: { x: 980, y: 660, w: 210, h: 52, align: "right" }, badge: true };
    default: return { bg: [247, 247, 242], fg: p.ink, logoBox: head, badge: false };
  }
}
const hostOf = (website: string) => { try { return new URL(/^https?:\/\//i.test(website) ? website : "https://" + website).host.replace(/^www\./, ""); } catch { return ""; } };

/** Paints a template's background, the frame behind the screen and the logo. Everything except the section label and the screen itself. */
export async function makeBackground(id0: string, info: BrandInfo, outFile: string, workDir: string, srcW = 1920, srcH = 1080): Promise<void> {
  const id = canon(id0);
  workDir = resolve(workDir); outFile = resolve(outFile);
  mkdirSync(workDir, { recursive: true });
  ensureFont(workDir, info);
  const p = palette(info.colors), L = look(id, p), g = geoOf(id), lay = layoutFor(id, srcW, srcH);
  const cv = new Canvas(BW, BH, L.bg);
  const texts: string[] = [];
  if (id === "aurora") { cv.glow(1180, 0, 600, p.accent, 0.55); cv.glow(40, 760, 560, VIOLET, 0.42); }
  if (id === "browser") { cv.glow(1190, 0, 560, p.accent, 0.35); cv.glow(40, 760, 540, p.hi, 0.3); }
  if (id === "focus") cv.glow(640, 330, 600, WHITE, 0.08);
  if (id === "side") { cv.rect(0, 0, 300, BH, WHITE); cv.rect(299, 0, 1, BH, [214, 218, 226]); }
  if (id === "browser") {
    // A browser window: title bar with three dots and an address bar, the recording fills its page area.
    const wx = 150, wy = 96, ww = 981, wh = 590, chrome: RGB = [238, 242, 244], edge: RGB = [217, 224, 228];
    cv.rrect(wx, wy + 14, ww, wh, 12, p.ink, 0.3, 26);
    cv.rrect(wx, wy, ww, wh, 12, chrome, 1);
    cv.rect(wx, wy + 38, ww, wh - 38 - 12, WHITE); cv.rrect(wx, wy + wh - 30, ww, 30, 12, WHITE);
    cv.rect(wx, wy + 37, ww, 1, edge);
    cv.circle(wx + 20, wy + 19, 6, [255, 95, 87]); cv.circle(wx + 40, wy + 19, 6, [254, 188, 46]); cv.circle(wx + 60, wy + 19, 6, [40, 200, 64]);
    cv.rrect(wx + 84, wy + 7, 420, 24, 8, edge); cv.rrect(wx + 85, wy + 8, 418, 22, 7, WHITE);
    texts.push(drawText(workDir, hostOf(info.website) || "your-product.com", 13, [82, 96, 106], String(wx + 100), wy + 12));
  } else {
    // The frame behind the screen: glow or shadow, then the border colour.
    if (id === "aurora") cv.rrect(lay.x - 6, lay.y - 6, lay.w + 12, lay.h + 12, lay.r + 6, p.accent, 0.45, 16);
    else if (g.shadow) cv.rrect(lay.x - lay.border + g.shadow.dx, lay.y - lay.border + g.shadow.dy, lay.w + lay.border * 2, lay.h + lay.border * 2, lay.r + lay.border, id === "bold" ? p.ink : id === "clean" ? p.ink : [0, 0, 0], g.shadow.a, g.shadow.blur);
    const edge: RGB | null = id === "aurora" ? p.accent : id === "bold" ? p.ink : id === "side" ? [201, 207, 217] : id === "clean" ? [218, 217, 207] : null;
    if (lay.border && edge) cv.rrect(lay.x - lay.border, lay.y - lay.border, lay.w + lay.border * 2, lay.h + lay.border * 2, lay.r + lay.border, edge, 1);
  }
  const spot = placeLogo(cv, info.logo, L.logoBox, L.badge);
  if (!spot) texts.push(drawText(workDir, info.name, id === "focus" ? 24 : 32, L.fg, id === "focus" ? `${L.logoBox.x + L.logoBox.w}-text_w` : String(L.logoBox.x), id === "focus" ? L.logoBox.y + 12 : L.logoBox.y + 6));
  await finish(cv, spot, info.logo, texts, outFile, workDir, `bg_${id}`);
}

/** Rounded-corner mask for the screen window (white = visible), as a PNG the same size as the window. */
export function windowMask(id: string, w: number, h: number, workDir: string): string {
  const out = join(resolve(workDir), `mask_${canon(id)}_${w}x${h}.png`);
  if (!existsSync(out)) { const cv = new Canvas(w, h, [0, 0, 0]); cv.rrect(0, 0, w, h, layoutFor(id, w, h).r, WHITE, 1); writeFileSync(out, cv.png()); }
  return out;
}

export interface Label { png: string; x: number; y: number; draw: string }
/** The section label for one middle scene: a pill, a side-panel title or a lower-third, depending on the template. */
export function planLabel(id0: string, info: BrandInfo, text: string, workDir: string, key: string): Label {
  const id = canon(id0);
  workDir = resolve(workDir); ensureFont(workDir, info);
  const p = palette(info.colors);
  const t = text.trim();
  if (!t) return { png: "", x: 0, y: 0, draw: "" };
  if (id === "side") {
    const lines = wrap(t, 14, 4);
    const parts = [drawText(workDir, "SECTION", 15, p.hiText, "36", 164)];
    lines.forEach((l, i) => parts.push(drawText(workDir, l, 28, p.ink, "36", 192 + i * 36)));
    const bar = 192 + lines.length * 36 + 12;
    return { png: "", x: 0, y: 0, draw: [...parts, `drawbox=x=36:y=${bar}:w=44:h=5:color=0x${hexNo(p.hi)}:t=fill`].join(",") };
  }
  if (id === "focus") {
    // Lower-third over the bottom-left of the screen: a bright bar, a dark panel, a small caption and the section name.
    const name = wrap(t, 38, 1)[0], size = 28, tw = Math.max(measure(name, size, workDir), measure("NOW SHOWING", 13, workDir)), pw = tw + 32 + 34, ph = 76;
    const cv = new Canvas(pw, ph);
    cv.rect(0, 0, 10, ph, p.pop); cv.rect(10, 0, pw - 10, ph, [5, 7, 12], 0.92);
    const png = join(workDir, `label_${id}_${key}.png`);
    writeFileSync(png, cv.png());
    const x = 90, y = 548;
    return { png, x, y, draw: [drawText(workDir, "NOW SHOWING", 13, p.pop, String(x + 32), y + 12), drawText(workDir, name, size, WHITE, String(x + 32), y + 34)].join(",") };
  }
  const label = t.toUpperCase(), size = 17, pad = 24, tw = measure(label, size, workDir), pw = tw + pad * 2, ph = 36;
  const cv = new Canvas(pw, ph);
  let fg: RGB;
  if (id === "aurora") { // glass pill: a light edge around a slightly lifted dark fill
    cv.rrect(0, 0, pw, ph, ph / 2, WHITE, 0.3); cv.rrect(1, 1, pw - 2, ph - 2, (ph - 2) / 2, mix(p.navy, WHITE, 0.1), 1); fg = WHITE;
  } else {
    const [bg, f] = id === "bold" ? [p.onAccent, p.accent] : id === "browser" ? [WHITE, p.ink] : [p.hi, p.onHi];
    cv.rrect(0, 0, pw, ph, ph / 2, bg, 1); fg = f;
  }
  const png = join(workDir, `label_${id}_${key}.png`);
  writeFileSync(png, cv.png());
  const x = BW - 56 - pw, y = 32;
  return { png, x, y, draw: drawText(workDir, label, size, fg, `${x + pw / 2}-text_w/2`, y + 11) };
}

// ---------------------------------------------------------------- the six templates: opening and closing cards

/** One full 1280x720 card (opening or closing) in the template's look. */
export async function makeCard(id0: string, info: BrandInfo, title: string, sub: string, outFile: string, workDir: string): Promise<void> {
  const id = canon(id0);
  workDir = resolve(workDir); outFile = resolve(outFile);
  mkdirSync(workDir, { recursive: true }); ensureFont(workDir, info);
  const p = palette(info.colors), texts: string[] = [];
  let bg: RGB = WHITE, tc: RGB = p.ink, sc: RGB = p.hiText, badge = false;
  if (id === "aurora") { bg = p.navy; tc = WHITE; sc = [184, 192, 216]; badge = true; }
  if (id === "bold") { bg = p.accent; tc = p.onAccent; sc = p.onAccent; }
  if (id === "focus") { bg = [5, 7, 12]; tc = WHITE; sc = [180, 192, 208]; badge = true; }
  if (id === "browser") bg = mix(WHITE, p.accent, 0.14);
  const cv = new Canvas(BW, BH, bg);
  if (id === "aurora") { cv.glow(1180, 0, 680, p.accent, 0.6); cv.glow(60, 760, 620, VIOLET, 0.45); }
  if (id === "browser") { cv.glow(1190, 0, 580, p.accent, 0.35); cv.glow(40, 760, 560, p.hi, 0.3); }
  if (id === "focus") cv.glow(260, 430, 640, WHITE, 0.08);
  if (id === "clean") cv.rect(0, 0, BW, 10, p.accent);
  if (id === "bold") { cv.circle(1230, 40, 290, WHITE, 0.1); cv.circle(1230, 40, 225, bg, 1); }
  let spot: Spot | null = null;
  const baseSize = title.length > 34 ? 44 : title.length > 22 ? 52 : 60;

  if (id === "side") {
    const titleSize = baseSize, lines = wrap(title, Math.round(620 / (titleSize * 0.58)), 3);
    cv.rect(0, 0, 500, BH, p.ink);
    spot = placeLogo(cv, info.logo, { x: 50, y: 250, w: 400, h: 220, align: "center" }, true);
    if (!spot) texts.push(drawText(workDir, info.name, 52, WHITE, "60", 330));
    const h0 = 360 - ((lines.length * (titleSize + 12)) / 2) - 20;
    lines.forEach((l, i) => texts.push(drawText(workDir, l, titleSize, p.ink, "560", h0 + i * (titleSize + 12))));
    const yb = h0 + lines.length * (titleSize + 12) + 6;
    cv.rect(560, yb, 56, 6, p.hi);
    if (sub) wrap(sub, 34, 3).forEach((l, i) => texts.push(drawText(workDir, l, 26, mix(p.ink, WHITE, 0.35), "560", yb + 26 + i * 36)));
  } else if (id === "focus") {
    // Left-aligned: logo top-left, a bright vertical bar beside a large title.
    const size = title.length > 34 ? 56 : title.length > 22 ? 64 : 72, lh = size + 14, lines = wrap(title, Math.round(820 / (size * 0.55)), 3);
    const blockH = lines.length * lh + (sub ? 50 : 0), top = Math.round(BH / 2 - blockH / 2) - 10;
    spot = placeLogo(cv, info.logo, { x: 86, y: 52, w: 300, h: 66, align: "left" }, true);
    if (!spot) texts.push(drawText(workDir, info.name, 34, WHITE, "96", 70));
    cv.rect(96, top, 10, blockH - 6, p.pop);
    lines.forEach((l, i) => texts.push(drawText(workDir, l, size, WHITE, "136", top + i * lh)));
    if (sub) texts.push(drawText(workDir, wrap(sub, 60, 1)[0], 28, sc, "136", top + lines.length * lh + 4));
  } else if (id === "browser") {
    // The opening card is itself a browser window holding the logo, title and tagline.
    const size = title.length > 34 ? 44 : title.length > 22 ? 50 : 56, lh = size + 10, lines = wrap(title, Math.round(760 / (size * 0.55)), 3);
    const winW = 880, chromeH = 40, padT = 52, logoH = 80, gap = 20, subH = sub ? 46 : 0, padB = 56;
    const winH = chromeH + padT + logoH + gap + lines.length * lh + subH + padB, wx = (BW - winW) / 2, wy = Math.round((BH - winH) / 2);
    const chrome: RGB = [238, 242, 244];
    cv.rrect(wx, wy + 16, winW, winH, 16, p.ink, 0.3, 28);
    cv.rrect(wx, wy, winW, winH, 16, chrome, 1);
    cv.rect(wx, wy + chromeH, winW, winH - chromeH - 16, WHITE); cv.rrect(wx, wy + winH - 32, winW, 32, 16, WHITE);
    cv.circle(wx + 24, wy + 20, 6, [255, 95, 87]); cv.circle(wx + 44, wy + 20, 6, [254, 188, 46]); cv.circle(wx + 64, wy + 20, 6, [40, 200, 64]);
    spot = placeLogo(cv, info.logo, { x: wx, y: wy + chromeH + padT, w: winW, h: logoH, align: "center" }, false);
    if (!spot) texts.push(drawText(workDir, info.name, 44, p.ink, "(w-text_w)/2", wy + chromeH + padT + 16));
    let y = wy + chromeH + padT + logoH + gap;
    lines.forEach((l) => { texts.push(drawText(workDir, l, size, p.ink, "(w-text_w)/2", y)); y += lh; });
    if (sub) texts.push(drawText(workDir, wrap(sub, 60, 1)[0], 26, p.hiText, "(w-text_w)/2", y + 8));
  } else {
    // aurora, clean and bold: everything centred, with a short bar under the title.
    const titleSize = id === "bold" ? baseSize + 8 : baseSize, lines = wrap(title, Math.round(1000 / (titleSize * 0.55)), 3);
    const logoH = 140, blockH = logoH + 36 + lines.length * (titleSize + 12) + (sub ? 56 : 0) + 14, top = Math.round((BH - blockH) / 2);
    spot = placeLogo(cv, info.logo, { x: 340, y: top, w: 600, h: logoH, align: "center" }, badge);
    if (!spot) texts.push(drawText(workDir, info.name, 72, tc, "(w-text_w)/2", top + 30));
    let y = top + logoH + 36;
    lines.forEach((l) => { texts.push(drawText(workDir, l, titleSize, tc, "(w-text_w)/2", y)); y += titleSize + 12; });
    if (id === "aurora") { cv.rect(600, y + 4, 40, 4, p.accent); cv.rect(640, y + 4, 40, 4, VIOLET); }
    if (id === "clean") cv.rect(600, y + 4, 80, 5, p.hi);
    if (id === "bold") cv.rect(592, y + 4, 96, 8, p.ink);
    if (sub) texts.push(drawText(workDir, wrap(sub, 70, 1)[0], 28, sc, "(w-text_w)/2", y + 28));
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
export interface PreviewOpts { card?: boolean | "intro" | "end"; label?: string; title?: string }
export async function previewBackground(projectDir: string, rec: string, id0: string, workDir: string, opts: PreviewOpts = {}): Promise<Buffer> {
  const id = canon(id0);
  workDir = resolve(workDir); projectDir = resolve(projectDir);
  mkdirSync(workDir, { recursive: true });
  // A preview only changes when the template code, the brand, or the recording changes: keep each one on disk.
  const stamp = (f: string) => { try { const s = statSync(f); return `${s.size}:${Math.round(s.mtimeMs)}`; } catch { return "-"; } };
  const key = createHash("sha1").update([TEMPLATE_VERSION, id, opts.card ? `card-${opts.card}` : "scene", opts.label ?? "", opts.title ?? "", rec,
    stamp(join(projectDir, "brand.json")), stamp(join(projectDir, "site-brand.json")), stamp(join(projectDir, "knowledge.compiled.md")), stamp(join(projectDir, "knowledge", "sources.json")), stamp(join(projectDir, "recordings", `${rec}.mp4`)), stamp(join(projectDir, "recordings", `${rec}.json`))].join("|")).digest("hex").slice(0, 20);
  const cached = join(workDir, `pv_${key}.png`);
  if (existsSync(cached)) return readFileSync(cached);
  const png = await paintPreview(projectDir, rec, id, workDir, opts);
  writeFileSync(cached, png);
  return png;
}
async function paintPreview(projectDir: string, rec: string, id: string, workDir: string, opts: PreviewOpts): Promise<Buffer> {
  const info = await resolveBrandInfo(projectDir, workDir);
  ensureFont(workDir, info);
  if (opts.card) {
    const end = opts.card === "end", card = join(workDir, `prevcard_${id}${end ? "_end" : ""}.png`), out = join(workDir, `prevcard_${id}${end ? "_end" : ""}_s.png`);
    const sub = end ? info.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : info.tagline;
    await makeCard(id, info, opts.title?.trim() || (end ? "Book a demo" : "Your video title"), sub, card, workDir);
    await ff(["-i", card, "-vf", "scale=640:360", "-frames:v", "1", out], workDir);
    return readFileSync(out);
  }
  const source = join(projectDir, "recordings", `${rec}.mp4`);
  let crop: number[] | null = null;
  try { crop = cropOf((JSON.parse(readFileSync(join(projectDir, "recordings", `${rec}.json`), "utf8")) as { crop?: unknown }).crop); } catch { /* no settings yet */ }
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

/** Colours the customer wrote down in their product knowledge (a note or document), such as "Primary colour #0E7C86". Only labelled colours count. */
function knowledgeColors(projectDir: string): Partial<BrandInfo["colors"]> | null {
  let text = "";
  for (const f of ["knowledge.compiled.md", join("knowledge", "sources.json")]) { try { text += " " + readFileSync(join(projectDir, f), "utf8"); } catch { /* none */ } }
  const found: Record<string, string> = {};
  for (const m of text.matchAll(/\b(primary|secondary|accent|highlight|brand)\b[^#\n]{0,40}?(#[0-9a-f]{6})\b/gi)) { const k = m[1].toLowerCase(); if (!found[k]) found[k] = m[2].toLowerCase(); }
  const main = found.accent ?? found.primary ?? found.brand;
  if (!main) return null;
  const rgb = [1, 3, 5].map((i) => parseInt(main.slice(i, i + 2), 16));
  const dark = "#" + rgb.map((v) => Math.round(v * 0.22).toString(16).padStart(2, "0")).join("");
  return { accent: main, secondary: found.secondary ?? main, primary: found.primary && found.accent ? found.primary : dark };
}

/** Brand details for the backgrounds: the brand kit first, filled in from the website where the kit is empty or still the default. */
export async function resolveBrandInfo(projectDir: string, workDir: string): Promise<BrandInfo> {
  workDir = resolve(workDir); projectDir = resolve(projectDir);
  const brand: BrandFile = JSON.parse(readFileSync(join(projectDir, "brand.json"), "utf8"));
  const website = findWebsite(projectDir, brand);
  const site = website ? await readSite(website, projectDir) : null;
  const kc = { ...DEFAULT_COLORS, ...Object.fromEntries(Object.entries(brand.colors ?? {}).filter(([, v]) => hexOf(v))) } as typeof DEFAULT_COLORS & { highlight?: string };
  const kitDefault = (Object.keys(DEFAULT_COLORS) as (keyof typeof DEFAULT_COLORS)[]).every((k) => kc[k].toLowerCase() === DEFAULT_COLORS[k].toLowerCase());
  const kn = kitDefault ? knowledgeColors(projectDir) : null;
  const useSiteColors = kitDefault && !kn && !!site?.accent;
  const colors = kn ? { ...kc, ...kn } : useSiteColors ? { primary: site!.primary!, secondary: site!.secondary!, background: "#FFFFFF", accent: site!.accent!, highlight: kc.highlight } : kc;
  const kitLogo = assetPath(projectDir, brand.logo);
  const logoSrc = kitLogo && existsSync(kitLogo) ? kitLogo : site?.logo && existsSync(resolve(projectDir, site.logo)) ? resolve(projectDir, site.logo) : "";
  const generic = !brand.name || /^(project|my project|untitled)\s*\d*$/i.test(brand.name.trim());
  const brandFont = assetPath(projectDir, brand.fontFile);
  return {
    name: (generic ? site?.name : brand.name) || brand.name || "Your company",
    tagline: brand.tagline || site?.tagline || "",
    website,
    logo: logoSrc ? cachedLogo(logoSrc, join(workDir, "bg_logo.png")) : "",
    colors,
    fontPath: (brandFont && existsSync(brandFont) ? brandFont : FONT_FALLBACKS.find((f) => existsSync(f))) ?? FONT_FALLBACKS[0],
    from: {
      colors: kn ? "your product knowledge" : useSiteColors ? "your website" : kitDefault ? "the Demoripple palette (add a brand kit or website to change it)" : "your brand kit",
      logo: kitLogo && existsSync(kitLogo) ? "your brand kit" : logoSrc ? "your website" : "none found",
      name: generic && site?.name ? "your website" : "your brand kit",
      tagline: brand.tagline ? "your brand kit" : site?.tagline ? "your website" : "none",
    },
  };
}
