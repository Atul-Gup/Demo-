import { execFile, execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { deflateSync, crc32 } from "node:zlib";
import { prepareLogo } from "./logo.js";
import { readSite, urlsIn } from "./site.js";

/**
 * Video backgrounds. Eight ready-made styles the customer picks from before rendering:
 * three carry the company's own branding (logo, name, tagline, website, colours) and five are general.
 * Painted without any image library: Node paints the pixels and writes a PNG, ffmpeg adds the logo and text.
 */
export const BW = 1280, BH = 720;

export interface BgStyle { id: string; name: string; group: "brand" | "style"; blurb: string }
export const BG_STYLES: BgStyle[] = [
  { id: "brand-header", name: "Branded header", group: "brand", blurb: "Your logo and website in a clean top bar, tagline below" },
  { id: "brand-panel", name: "Brand side panel", group: "brand", blurb: "A panel in your colours with logo, name, tagline and website" },
  { id: "brand-watermark", name: "Brand watermark", group: "brand", blurb: "Dark in your colours with your name, logo and website" },
  { id: "soft-light", name: "Soft light", group: "style", blurb: "Bright and airy with a gentle colour glow" },
  { id: "midnight", name: "Midnight", group: "style", blurb: "Deep navy with a soft highlight" },
  { id: "aurora", name: "Aurora", group: "style", blurb: "Dark with flowing blobs of your colours" },
  { id: "grid", name: "Blueprint grid", group: "style", blurb: "Light with a fine grid, crisp and technical" },
  { id: "brand", name: "Brand glow", group: "style", blurb: "Near-black with glows in your accent colour" },
];
export const isStyleId = (id: unknown): id is string => typeof id === "string" && BG_STYLES.some((s) => s.id === id);
export const defaultStyleFor = (hasBrandLogo: boolean) => (hasBrandLogo ? "brand-header" : "soft-light");

export interface BrandInfo {
  name: string; tagline: string; website: string;
  logo: string; // path of a small prepared logo, or ""
  colors: { primary: string; secondary: string; background: string; accent: string };
  fontPath: string;
  from: { colors: string; logo: string; name: string; tagline: string };
}

// ---------------------------------------------------------------- layout: where the screen recording sits

export interface Layout { x: number; y: number; w: number; h: number; ink: "dark" | "light" }
const even = (n: number) => Math.round(n / 2) * 2;
/** The screen is fitted, keeping its shape, into a box that leaves room for the style's branding. */
export function layoutFor(styleId: string | null, srcW: number, srcH: number): Layout {
  const box: Record<string, [number, number, number, number]> = {
    "brand-header": [130, 100, 1020, 540], "brand-panel": [340, 60, 900, 600], "brand-watermark": [110, 62, 1060, 596],
    "soft-light": [100, 56, 1080, 608], midnight: [100, 56, 1080, 608], aurora: [100, 56, 1080, 608], grid: [100, 56, 1080, 608],
  };
  const [bx, by, bw, bh] = (styleId && box[styleId]) || [80, 0, 1120, 720];
  const w = even(Math.min(bw, (bh * srcW) / srcH)), h = even((w * srcH) / srcW);
  const ink = styleId && ["brand-header", "soft-light", "grid"].includes(styleId) ? "dark" : "light";
  return { x: even(bx + (bw - w) / 2), y: even(by + (bh - h) / 2), w, h, ink };
}

// ---------------------------------------------------------------- painting

type RGB = [number, number, number];
const parse = (h: string): RGB => { const s = /^#?[0-9a-f]{6}$/i.test(h) ? h.replace("#", "") : "6366F1"; return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)) as RGB; };
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const glow = (x: number, y: number, cx: number, cy: number, r: number) => Math.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * r * r));
const WHITE: RGB = [255, 255, 255], BLACK: RGB = [0, 0, 0];
const roundRect = (x: number, y: number, rx: number, ry: number, rw: number, rh: number, r: number) => {
  const dx = Math.max(rx - x, 0, x - (rx + rw)), dy = Math.max(ry - y, 0, y - (ry + rh));
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy) < r * 0.0 ? 1 : 0;
  const cx = Math.min(Math.max(x, rx + r), rx + rw - r), cy = Math.min(Math.max(y, ry + r), ry + rh - r);
  return Math.hypot(x - cx, y - cy) <= r ? 1 : 0;
};

function paint(id: string, c: BrandInfo["colors"], hasLogo: boolean): (x: number, y: number) => RGB {
  const accent = parse(c.accent), second = parse(c.secondary), primary = parse(c.primary), bg = parse(c.background);
  switch (id) {
    case "soft-light": return (x, y) => {
      const g1 = glow(x, y, 1180, 40, 380) * 0.2, g2 = glow(x, y, 100, 700, 420) * 0.14;
      return mix(mix([247, 248, 252], accent, g1), second, g2);
    };
    case "midnight": return (x, y) => mix(mix([8, 13, 32], [20, 29, 64], y / BH), accent, glow(x, y, 1100, -40, 430) * 0.4);
    case "aurora": return (x, y) => {
      let col: RGB = [9, 14, 34];
      col = mix(col, accent, glow(x, y, 250, 640, 420) * 0.6);
      col = mix(col, second, glow(x, y, 1060, 110, 380) * 0.5);
      return mix(col, mix(accent, WHITE, 0.5), glow(x, y, 660, 380, 260) * 0.12);
    };
    case "grid": return (x, y) => {
      const line = x % 40 === 0 || y % 40 === 0, major = x % 200 === 0 || y % 200 === 0;
      const base = mix([249, 250, 252], accent, glow(x, y, 1280, 0, 520) * 0.12);
      return line ? mix(base, accent, major ? 0.22 : 0.1) : base;
    };
    case "brand-header": return (x, y) => {
      if (y < 84) return y === 83 ? accent : WHITE;
      const shadow = y < 98 ? (1 - (y - 84) / 14) * 0.09 : 0;
      return mix(mix(mix(WHITE, bg, 0.5), accent, 0.07), BLACK, shadow);
    };
    case "brand-panel": return (x, y) => {
      if (x < 300) {
        if (hasLogo && roundRect(x, y, 30, 56, 240, 110, 16)) return WHITE;
        return mix(primary, accent, glow(x, y, 0, 720, 360) * 0.45);
      }
      if (x < 304) return accent;
      return mix(mix(primary, BLACK, 0.55), accent, glow(x, y, 1180, 90, 460) * 0.28);
    };
    case "brand-watermark": return (x, y) => {
      if (hasLogo && roundRect(x, y, 36, 16, 190, 56, 14)) return WHITE;
      const dots = x % 28 < 2 && y % 28 < 2 ? 0.05 : 0;
      return mix(mix(mix(primary, BLACK, 0.45), accent, glow(x, y, 900, 760, 560) * 0.4), WHITE, dots);
    };
    default: return (x, y) => { // "brand": the original glow look
      const g = 0.9 * glow(x, y, 110, 780, 400) + 0.28 * glow(x, y, 1220, -60, 340), dots = x % 28 < 2 && y % 28 < 2 ? 14 : 0;
      const ring = Math.abs(Math.hypot(x - 1190, y - 30) - 300) < 1.6 ? 38 : 0;
      return [12 + (accent[0] - 12) * g + dots + ring, 12 + (accent[1] - 12) * g + dots + ring, 14 + (accent[2] - 14) * g + dots + ring].map((v) => Math.min(255, v)) as RGB;
    };
  }
}

function pngOf(rgb: Buffer, w: number, h: number): Buffer {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}

// ---------------------------------------------------------------- text and logo, added with ffmpeg

const ff = (args: string[], cwd: string) => new Promise<void>((ok, fail) => {
  execFile("ffmpeg", ["-v", "error", "-y", ...args], { cwd, maxBuffer: 1 << 24 }, (e, _o, stderr) => (e ? fail(new Error(`background failed: ${String(stderr || e.message).trim().slice(-400)}`)) : ok()));
});
const wrap = (text: string, width: number, maxLines: number) => {
  const lines: string[] = [];
  for (const w of text.trim().split(/\s+/).filter(Boolean)) {
    if (lines.length && (lines[lines.length - 1] + " " + w).length <= width) lines[lines.length - 1] += " " + w; else lines.push(w);
  }
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/[,;:]?$/, "…"); }
  return lines;
};
const hexNo = (h: string) => parse(h).map((v) => v.toString(16).padStart(2, "0")).join("");

export async function makeBackground(id: string, info: BrandInfo, outFile: string, workDir: string): Promise<void> {
  workDir = resolve(workDir); outFile = resolve(outFile); // ffmpeg runs inside workDir
  const hasLogo = !!info.logo && existsSync(info.logo);
  const px = paint(id, info.colors, hasLogo), buf = Buffer.alloc(BW * BH * 3);
  for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) { const c = px(x, y), o = (y * BW + x) * 3; buf[o] = c[0]; buf[o + 1] = c[1]; buf[o + 2] = c[2]; }
  copyFileSync(info.fontPath, join(workDir, "bgfont.ttf"));
  const basePng = join(workDir, `bgbase_${id}.png`);
  writeFileSync(basePng, pngOf(buf, BW, BH));

  const parts: string[] = [], inputs = ["-i", basePng];
  let n = 0;
  const text = (s: string, size: number, color: string, x: string, y: number | string, alpha = 1) => {
    const f = `bgt_${id}_${n++}.txt`; writeFileSync(join(workDir, f), s);
    parts.push(`drawtext=fontfile=bgfont.ttf:textfile=${f}:fontsize=${size}:fontcolor=0x${hexNo(color)}@${alpha}:x=${x}:y=${y}`);
  };
  const c = info.colors, site = info.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
  let pre = "";
  if (hasLogo) inputs.push("-i", info.logo);
  const logoAt = (maxW: number, maxH: number, x: string, y: string) => { pre = `[1:v]scale=${maxW}:${maxH}:force_original_aspect_ratio=decrease[lg];[0:v][lg]overlay=${x}:${y}[v0];[v0]`; };

  if (id === "brand-header") {
    if (hasLogo) logoAt(220, 52, "40", "(84-h)/2"); else text(info.name, 34, c.primary, "40", 24);
    if (site) text(site, 22, c.primary, "w-text_w-40", 31, 0.75);
    if (info.tagline) text(wrap(info.tagline, 90, 1)[0], 24, c.primary, "(w-text_w)/2", BH - 40, 0.8);
  } else if (id === "brand-panel") {
    let y = 196;
    if (hasLogo) logoAt(200, 78, "30+(240-w)/2", "56+(110-h)/2"); else y = 90;
    for (const l of wrap(info.name, 15, 3)) { text(l, 30, "#FFFFFF", "36", y); y += 40; }
    y += 14;
    for (const l of wrap(info.tagline, 26, 6)) { text(l, 20, "#FFFFFF", "36", y, 0.78); y += 28; }
    if (site) text(site, 20, "#FFFFFF", "36", BH - 44, 0.9);
  } else if (id === "brand-watermark") {
    if (hasLogo) logoAt(170, 40, "46", "16+(56-h)/2"); else text(info.name, 28, "#FFFFFF", "40", 26);
    text(info.name.split(/\s+/)[0].toUpperCase().slice(0, 9), 170, "#FFFFFF", "max(30\\,w-text_w-30)", BH - 200, 0.05);
    if (site) text(site, 22, "#FFFFFF", "(w-text_w)/2", BH - 40, 0.85);
  }
  const chain = parts.length ? parts.join(",") : "null";
  const fc = pre ? `${pre}${chain}[out]` : `[0:v]${chain}[out]`;
  await ff([...inputs, "-filter_complex", fc, "-map", "[out]", "-frames:v", "1", outFile], workDir);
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

/** One image per style for the picker: the customer's own recording, framed exactly as the render will frame it. */
export async function previewBackground(projectDir: string, rec: string, id: string, workDir: string): Promise<Buffer> {
  workDir = resolve(workDir); projectDir = resolve(projectDir);
  mkdirSync(workDir, { recursive: true });
  const info = await resolveBrandInfo(projectDir, workDir);
  const source = join(projectDir, "recordings", `${rec}.mp4`);
  let crop: number[] | null = null;
  try { crop = (JSON.parse(readFileSync(join(projectDir, "recordings", `${rec}.json`), "utf8")) as { crop?: number[] }).crop ?? null; } catch { /* no settings yet */ }
  const probe = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", source]).toString().trim().split(/[\s,]+/).map(Number);
  const [vw, vh] = probe, dur = probe[2] || 10;
  const srcW = crop ? crop[2] : vw, srcH = crop ? crop[3] : vh;
  const lay = layoutFor(id, srcW, srcH);
  const bg = join(workDir, `bgp_${id}.png`), out = join(workDir, `prev_${id}.png`);
  await makeBackground(id, info, bg, workDir);
  const cropF = crop ? `crop=${crop[2]}:${crop[3]}:${crop[0]}:${crop[1]},` : "";
  const acc = hexNo(info.colors.accent);
  const fc = `[1:v]${cropF}scale=${lay.w}:${lay.h}[win];[0:v]drawbox=x=${lay.x - 12}:y=${lay.y - 12}:w=${lay.w + 24}:h=${lay.h + 24}:color=black@0.35:t=fill[b];[b][win]overlay=${lay.x}:${lay.y},drawbox=x=${lay.x - 3}:y=${lay.y - 3}:w=${lay.w + 6}:h=${lay.h + 6}:color=0x${acc}:t=4,scale=640:360[v]`;
  await ff(["-i", bg, "-ss", (dur * 0.4).toFixed(2), "-i", source, "-filter_complex", fc, "-map", "[v]", "-frames:v", "1", out], workDir);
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
  const colors = useSiteColors ? { primary: site!.primary!, secondary: site!.secondary!, background: "#FFFFFF", accent: site!.accent! } : kc;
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
