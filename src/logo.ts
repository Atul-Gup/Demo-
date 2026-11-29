import { execFileSync, spawnSync } from "node:child_process";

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
