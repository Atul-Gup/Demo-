import { execFileSync, spawnSync } from "node:child_process";

/** The brand colours an image is made of: the most common vivid (not grey, not too dark or light) colours, as #hex, distinct hues only. */
export function dominantColors(img: string, max = 2): string[] {
  try {
    const raw = execFileSync("ffmpeg", ["-v", "error", "-i", img, "-vf", "scale=96:54:force_original_aspect_ratio=decrease,format=rgb24", "-frames:v", "1", "-f", "rawvideo", "-"], { maxBuffer: 1 << 24 });
    const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i + 2 < raw.length; i += 3) {
      const r = raw[i], g = raw[i + 1], b = raw[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510;
      const s = mx === mn ? 0 : (mx - mn) / (255 - Math.abs(mx + mn - 255));
      if (s < 0.45 || l < 0.2 || l > 0.82) continue;
      const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5), e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += r; e.g += g; e.b += b; bins.set(k, e);
    }
    const hue = (c: number[]) => { const [r, g, b] = c.map((v) => v / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (!d) return 0; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
    const out: number[][] = [];
    for (const e of [...bins.values()].sort((a, b) => b.n - a.n)) {
      if (e.n < 12) break;
      const c = [e.r / e.n, e.g / e.n, e.b / e.n];
      const dh = (x: number[]) => { const d = Math.abs(hue(x) - hue(c)); return Math.min(d, 360 - d); };
      if (out.every((o) => dh(o) > 30)) out.push(c);
      if (out.length >= max) break;
    }
    return out.map((c) => "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""));
  } catch { return []; }
}

/** ffmpeg filter that trims empty margins around a logo (transparent or near-white), or "null" if unsure. */
export function trimFilter(logo: string): string {
  try {
    const pf = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt", "-of", "csv=p=0", logo]).toString().trim();
    const pre = /^(rgba|bgra|argb|abgr|yuva|ya|gbrap|pal8)/.test(pf) ? "alphaextract" : "negate";
    const r = spawnSync("ffmpeg", ["-v", "info", "-i", logo, "-vf", `${pre},cropdetect=limit=24:round=2:reset=1`, "-frames:v", "3", "-f", "null", "-"], { encoding: "utf8" });
    const all = [...(r.stderr ?? "").matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)];
    const m = all[all.length - 1];
    if (m && Number(m[1]) >= 16 && Number(m[2]) >= 16) return `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]}`;
  } catch { /* fall through */ }
  return "null";
}

/**
 * Customers upload logos of any size (3545x1642 is common). Trim the empty margins and shrink it once to twice the size
 * it is ever shown at, so every card and background reads a small file. Returns the original path if that fails.
 */
export function prepareLogo(logo: string, outFile: string): string {
  try {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", logo, "-vf", `${trimFilter(logo)},scale=1040:340:force_original_aspect_ratio=decrease`, "-frames:v", "1", outFile]);
    return outFile;
  } catch (e) {
    console.warn("WARNING: could not shrink the logo, using the original:", (e as Error).message.slice(0, 200));
    return logo;
  }
}
