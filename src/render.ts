import { execFile, execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { assetPath, cropOf } from "./safe.js";
import { DEFAULT_STYLE, isStyleId, layoutFor, makeBackground, makeCard, planLabel, resolveBrandInfo, windowMask } from "./backgrounds.js";

/**
 * Draft renderer (ffmpeg only). 1280x720, brand gradient background, framed window,
 * slow push-in, caption strip, intro/outro cards.
 * Known draft limits: zoom is a centered push-in (no click detection yet), captions are
 * timed by word share, not by real word timestamps.
 */
const W = 1280, H = 720, FPS = 30;
const TAIL = 0.35; // seconds of air after each line

interface Scene {
  id: string;
  kind: "intro" | "step" | "outro";
  title?: string;
  narration: string;
  caption?: string;
  source_range_ms?: [number, number];
  audio: { file: string; duration_ms: number };
}
interface Brand {
  name: string;
  tagline?: string;
  website?: string;
  logo?: string;
  fontFile?: string;
  colors: { primary: string; secondary: string; background: string; accent: string };
}

const hex = (c: string) => c.replace("#", "");
// Async so the server keeps answering progress polls while a render runs.
const ff = (args: string[], cwd: string) =>
  new Promise<void>((ok, fail) => {
    execFile("ffmpeg", ["-v", "error", "-y", ...args], { cwd, maxBuffer: 1 << 24 }, (e, _out, stderr) => {
      if (e) {
        const why = e.signal ? `stopped by ${e.signal}${e.signal === "SIGKILL" ? " (the server most likely ran out of memory)" : ""}` : `exit code ${e.code}`;
        fail(new Error(`ffmpeg failed, ${why}: ${String(stderr || "no message from ffmpeg").trim().slice(-1500)}`));
      } else ok();
    });
  });

function captionChunks(text: string, maxWords = 8): string[] {
  // Break at punctuation first, merge tiny pieces, then split anything still too long evenly.
  const pieces = text.split(/(?<=[,.!?:;])\s+/).map((s) => s.trim()).filter(Boolean);
  const merged: string[] = [];
  for (const p of pieces) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.split(/\s+/).length < 3 || p.split(/\s+/).length < 3) && prev.split(/\s+/).length + p.split(/\s+/).length <= maxWords) {
      merged[merged.length - 1] = `${prev} ${p}`;
    } else merged.push(p);
  }
  const out: string[] = [];
  for (const m of merged) {
    const words = m.split(/\s+/);
    const parts = Math.ceil(words.length / maxWords);
    const size = Math.ceil(words.length / parts);
    for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(" "));
  }
  return out;
}

function captionFilters(text: string, dur: number, work: string, prefix: string, y: number, size: number, color: string, cx = 640, maxWords = 8): string {
  const chunks = captionChunks(text, maxWords);
  const total = chunks.reduce((n, c) => n + c.split(/\s+/).length, 0);
  let t = 0;
  return chunks
    .map((c, i) => {
      const len = (c.split(/\s+/).length / total) * Math.max(dur - TAIL, 0.5);
      const f = `${prefix}_${i}.txt`;
      writeFileSync(join(work, f), c);
      const filt = `drawtext=fontfile=brandfont.ttf:textfile=${f}:fontsize=${size}:fontcolor=${color}:box=1:boxcolor=black@0.6:boxborderw=16:x=${cx}-text_w/2:y=${y}:enable='between(t,${t.toFixed(2)},${(t + len).toFixed(2)})'`;
      t += len;
      return filt;
    })
    .join(",");
}

/** Work out the source slice for a step so footage matches the audio length. */
function planFootage(sc: Scene, all: Scene[], videoMs: number, segDur: number) {
  const idx = all.indexOf(sc);
  const steps = all.filter((s) => s.kind === "step");
  const si = steps.indexOf(sc);
  const [a, b] = sc.source_range_ms!;
  const prevEnd = si > 0 ? steps[si - 1].source_range_ms![1] : 2500; // skip recorder widget at start
  const nextStart = si < steps.length - 1 ? steps[si + 1].source_range_ms![0] : videoMs - 3000; // and at end
  let start = a, end = b;
  const have = (b - a) / 1000;
  if (have < segDur) {
    const need = (segDur - have) * 1000;
    const availBack = Math.max(0, a - prevEnd);
    const availFwd = Math.max(0, nextStart - b);
    const fwd1 = Math.min(availFwd, need / 2);
    const back = Math.min(availBack, need - fwd1);
    const fwd2 = Math.min(availFwd - fwd1, need - fwd1 - back);
    start = a - back;
    end = b + fwd1 + fwd2;
  }
  const footage = (end - start) / 1000;
  let speed = footage / segDur;
  let hold = 0;
  if (speed < 1) { hold = segDur - footage; speed = 1; }
  if (speed > 2) speed = 2; // never faster than 2x; extra footage is trimmed
  return { start: start / 1000, footage: Math.min(footage, segDur * speed), speed, hold, idx };
}

export type ZoomMode = "off" | "push";

export interface Background { mode: string; id?: string }

export async function renderDraft(opts: { projectDir: string; rec: string; speaker: string; zoom?: ZoomMode; outDir?: string; onProgress?: (done: number, total: number) => void }): Promise<string> {
  const { projectDir, rec, speaker } = opts;
  const outBase = opts.outDir ? resolve(opts.outDir) : resolve("output", rec);
  const work = join(outBase, "render_work");
  mkdirSync(work, { recursive: true });
  const brand: Brand = JSON.parse(readFileSync(join(projectDir, "brand.json"), "utf8"));
  const sb = JSON.parse(readFileSync(join(outBase, `storyboard.voiced.${speaker}.json`), "utf8")) as { headline: string; scenes: Scene[] };
  const source = resolve(projectDir, "recordings", `${rec}.mp4`);
  const videoMs = Math.round(Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source]).toString()) * 1000);
  const metaPath = resolve(projectDir, "recordings", `${rec}.json`);
  let cropArr: number[] | null = null;
  let metaZoom: ZoomMode | undefined;
  let captionMode: "on" | "large" | "off" = "on"; // customer setting: show captions under the screen, larger, or not at all
  let bgSpec: Background = { mode: "style", id: DEFAULT_STYLE };
  let customTitle = "", customCta = ""; // words the customer chose for the first and last screen
  try {
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    cropArr = cropOf(meta.crop);
    metaZoom = meta.zoom;
    if (meta.captions === "off" || meta.captions === "large") captionMode = meta.captions;
    if (meta.background?.mode) bgSpec = meta.background;
    if (typeof meta.title === "string") customTitle = meta.title.trim();
    if (typeof meta.cta === "string") customCta = meta.cta.trim();
  } catch { /* no recording settings file */ }
  // Customer setting. Default: screen stays fixed, no motion.
  const zoom: ZoomMode = opts.zoom ?? metaZoom ?? "off";
  const srcW = cropArr ? cropArr[2] : 1920, srcH = cropArr ? cropArr[3] : 1080;
  // The chosen template decides where the screen sits and how every scene looks. Anything older than the templates uses the default.
  const styleId = isStyleId(bgSpec.id) ? bgSpec.id : DEFAULT_STYLE;
  const lay = layoutFor(styleId, srcW, srcH);
  const WIN_W = lay.w, WIN_X = lay.x, WIN_H = lay.h, WIN_Y = lay.y;
  // crop file is [x,y,w,h]; ffmpeg crop wants w:h:x:y
  const cropF = cropArr ? `crop=${cropArr[2]}:${cropArr[3]}:${cropArr[0]}:${cropArr[1]},` : "";
  // Brand font from the project (exact font from the knowledge), else Arial Bold fallback.
  const brandFont = assetPath(projectDir, brand.fontFile) || null; // only a file inside the project's assets folder
  if (brandFont && existsSync(brandFont)) copyFileSync(brandFont, join(work, "brandfont.ttf"));
  else {
    console.warn(`WARNING: brand font not found (${brand.fontFile ?? "none set"}); using Arial Bold fallback`);
    const fallbacks = [
      "C:\\Windows\\Fonts\\arialbd.ttf",
      "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
      "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ];
    const fb = fallbacks.find((f) => existsSync(f));
    if (!fb) throw new Error("No fallback font found; set a brand font file.");
    copyFileSync(fb, join(work, "brandfont.ttf"));
  }

  const info = await resolveBrandInfo(projectDir, work);
  await makeBackground(styleId, info, join(work, "bg.png"), work, srcW, srcH);
  const mask = windowMask(styleId, WIN_W, WIN_H, work);

  // Footage must not start before the recorder widget has gone: first usable second.
  const segs: string[] = [];
  const enc = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-ac", "1"];

  let done = 0;
  for (const sc of sb.scenes) {
    opts.onProgress?.(done++, sb.scenes.length);
    const segDur = sc.audio.duration_ms / 1000 + TAIL;
    const seg = `seg_${sc.id}.mp4`;
    const audio = resolve(sc.audio.file);
    if (sc.kind === "step") {
      const p = planFootage(sc, sb.scenes, videoMs, segDur);
      const frames = Math.round(segDur * FPS);
      const capSize = Math.round((WIN_W < 1000 ? 28 : 34) * (captionMode === "large" ? 1.3 : 1));
      const caps = captionMode === "off" ? "" : captionFilters(sc.caption?.trim() || sc.narration, segDur, work, sc.id, H - (captionMode === "large" ? 84 : 70), capSize, "white", WIN_X + WIN_W / 2, (WIN_W < 1000 ? 5 : 8) - (captionMode === "large" ? 1 : 0)); // centred under the screen, so a side panel is never covered
      const lab = planLabel(styleId, info, (sc.title ?? "").replace(/\s+/g, " "), work, sc.id);
      const winF = zoom === "push"
        ? `scale=${WIN_W * 2}:-2,zoompan=z='1+0.05*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${WIN_W}x${WIN_H}:fps=${FPS}`
        : `scale=${WIN_W}:${WIN_H}:flags=lanczos`; // fixed screen, no motion
      const hold = p.hold > 0 ? `,tpad=stop_mode=clone:stop_duration=${p.hold.toFixed(3)}` : "";
      const fc = [
        `[0:v]fps=${FPS},${cropF}setpts=(PTS-STARTPTS)/${p.speed.toFixed(4)}${hold},${winF},format=yuva420p[w0]`,
        `[3:v]format=gray[m]`, `[w0][m]alphamerge[win]`,
        `[1:v][win]overlay=${WIN_X}:${WIN_Y}:shortest=1[o1]`,
        lab.png ? `[o1][4:v]overlay=${lab.x}:${lab.y}[o2]` : `[o1]null[o2]`,
        `[o2]${[lab.draw, caps].filter(Boolean).join(",") || "null"}[v]`,
        `[2:a]apad=pad_dur=${TAIL}[a]`,
      ].join(";");
      const loopIn = (f: string) => ["-loop", "1", "-framerate", String(FPS), "-t", segDur.toFixed(3), "-i", f];
      await ff(["-ss", p.start.toFixed(3), "-t", (p.footage + 0.2).toFixed(3), "-i", source, "-loop", "1", "-framerate", String(FPS), "-i", "bg.png", "-i", audio, ...loopIn(mask), ...(lab.png ? loopIn(lab.png) : []), "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", segDur.toFixed(3), ...enc, seg], work);
      console.log(`${sc.id}: src ${p.start.toFixed(1)}s +${p.footage.toFixed(1)}s speed ${p.speed.toFixed(2)}x hold ${p.hold.toFixed(1)}s -> ${segDur.toFixed(1)}s`);
    } else {
      const title = sc.kind === "intro" ? (customTitle || sb.headline.split(/ with | - /)[0].replace(/[\s,;:]+$/, "")) : (customCta || sc.title || "Book a Demo");
      const sub = sc.kind === "intro" ? brand.tagline || info.tagline || "" : (brand.website || info.website || "").replace(/^https?:\/\/(www\.)?/, "");
      await makeCard(styleId, info, title, sub, join(work, `${sc.id}_card.png`), work);
      const fc = `[0:v]fade=t=in:st=0:d=0.3,format=yuv420p[v];[1:a]apad=pad_dur=${TAIL}[a]`;
      await ff(["-loop", "1", "-framerate", String(FPS), "-t", segDur.toFixed(3), "-i", `${sc.id}_card.png`, "-i", audio, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", segDur.toFixed(3), ...enc, seg], work);
      console.log(`${sc.id}: ${sc.kind} card ${segDur.toFixed(1)}s`);
    }
    segs.push(seg);
  }

  writeFileSync(join(work, "list.txt"), segs.map((s) => `file '${s}'`).join("\n"));
  const out = join(outBase, `draft_${speaker}.mp4`);
  opts.onProgress?.(sb.scenes.length, sb.scenes.length);
  await ff(["-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", out], work);
  return out;
}
