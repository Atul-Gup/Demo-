import { execFile, execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Draft renderer (ffmpeg only). 1280x720, brand gradient background, framed window,
 * slow push-in, caption strip, intro/outro cards.
 * Known draft limits: zoom is a centered push-in (no click detection yet), captions are
 * timed by word share, not by real word timestamps.
 */
const W = 1280, H = 720, FPS = 30;
const WIN_W = 1120, WIN_X = 80;
const TAIL = 0.35; // seconds of air after each line

interface Scene {
  id: string;
  kind: "intro" | "step" | "outro";
  title?: string;
  narration: string;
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

/** ffmpeg filter that trims empty margins around a logo (transparent or near-white), or "null" if unsure. */
function trimFilter(logo: string): string {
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

function captionFilters(text: string, dur: number, work: string, prefix: string, y: number, size: number, color: string): string {
  const chunks = captionChunks(text);
  const total = chunks.reduce((n, c) => n + c.split(/\s+/).length, 0);
  let t = 0;
  return chunks
    .map((c, i) => {
      const len = (c.split(/\s+/).length / total) * Math.max(dur - TAIL, 0.5);
      const f = `${prefix}_${i}.txt`;
      writeFileSync(join(work, f), c);
      const filt = `drawtext=fontfile=brandfont.ttf:textfile=${f}:fontsize=${size}:fontcolor=${color}:box=1:boxcolor=black@0.6:boxborderw=16:x=(w-text_w)/2:y=${y}:enable='between(t,${t.toFixed(2)},${(t + len).toFixed(2)})'`;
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

export interface Background { mode: "brand" | "solid" | "image"; color?: string; image?: string }

export async function renderDraft(opts: { projectDir: string; rec: string; speaker: string; zoom?: ZoomMode; outDir?: string; onProgress?: (done: number, total: number) => void }): Promise<string> {
  const { projectDir, rec, speaker } = opts;
  const outBase = opts.outDir ? resolve(opts.outDir) : resolve("output", rec);
  const work = join(outBase, "render_work");
  mkdirSync(work, { recursive: true });
  const brand: Brand = JSON.parse(readFileSync(join(projectDir, "brand.json"), "utf8"));
  const sb = JSON.parse(readFileSync(join(outBase, `storyboard.voiced.${speaker}.json`), "utf8")) as { headline: string; scenes: Scene[] };
  const source = resolve(projectDir, "recordings", `${rec}.mp4`);
  const videoMs = Math.round(Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", source]).toString()) * 1000);
  const logoPath = brand.logo ? resolve(projectDir, brand.logo) : "";
  const logo = logoPath && existsSync(logoPath) ? logoPath : "";
  let logoFile = logo;
  if (logo) {
    // Customers upload logos of any size (a 3545x1642 PNG is common). Decoding that for every frame of every card
    // can use hundreds of MB, so trim and shrink it once to twice the size it is shown at (520x170).
    try {
      execFileSync("ffmpeg", ["-v", "error", "-y", "-i", logo, "-vf", `${trimFilter(logo)},scale=1040:340:force_original_aspect_ratio=decrease`, "-frames:v", "1", join(work, "logo_small.png")]);
      logoFile = join(work, "logo_small.png");
    } catch (e) { console.warn("WARNING: could not shrink the logo, using the original:", (e as Error).message.slice(0, 200)); }
  }
  const logoTrim = logo && logoFile === logo ? trimFilter(logo) : "null";
  const metaPath = resolve(projectDir, "recordings", `${rec}.json`);
  let cropArr: number[] | null = null;
  let metaZoom: ZoomMode | undefined;
  let bgSpec: Background = { mode: "brand" };
  try {
    const meta = JSON.parse(readFileSync(metaPath, "utf8"));
    cropArr = meta.crop ?? null;
    metaZoom = meta.zoom;
    if (meta.background?.mode) bgSpec = meta.background;
  } catch { /* no recording settings file */ }
  // Customer setting. Default: screen stays fixed, no motion.
  const zoom: ZoomMode = opts.zoom ?? metaZoom ?? "off";
  const srcW = cropArr ? cropArr[2] : 1920, srcH = cropArr ? cropArr[3] : 1080;
  const WIN_H = Math.round((WIN_W * srcH) / srcW / 2) * 2;
  const WIN_Y = Math.round((H - WIN_H) / 2);
  // crop file is [x,y,w,h]; ffmpeg crop wants w:h:x:y
  const cropF = cropArr ? `crop=${cropArr[2]}:${cropArr[3]}:${cropArr[0]}:${cropArr[1]},` : "";
  // Brand font from the project (exact font from the knowledge), else Arial Bold fallback.
  const brandFont = brand.fontFile ? resolve(projectDir, brand.fontFile) : null;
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

  const c = brand.colors;
  // Brand background, rendered once: near-black base, two accent glows, faint dot grid and a ring motif.
  const [ar, ag, ab] = [1, 3, 5].map((i) => parseInt(c.accent.replace("#", "").slice(i - 1, i + 1), 16));
  const glow = `(0.9*exp(-(pow(X-110,2)+pow(Y-780,2))/(2*pow(400,2)))+0.28*exp(-(pow(X-1220,2)+pow(Y+60,2))/(2*pow(340,2))))`;
  const dots = `(lt(mod(X,28),2)*lt(mod(Y,28),2)*14)`;
  const ring = `(lt(abs(hypot(X-1190,Y-30)-300),1.6)*38)`;
  const chan = (base: number, accent: number) => `${base}+(${accent}-${base})*${glow}+${dots}+${ring}`;
  const bgImage = bgSpec.mode === "image" && bgSpec.image ? resolve(projectDir, bgSpec.image) : "";
  if (bgSpec.mode === "solid" && /^#[0-9a-fA-F]{6}$/.test(bgSpec.color ?? "")) {
    await ff(["-f", "lavfi", "-i", `color=c=0x${hex(bgSpec.color!)}:s=${W}x${H}:d=1`, "-frames:v", "1", "bg.png"], work);
  } else if (bgImage && existsSync(bgImage)) {
    await ff(["-i", bgImage, "-vf", `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},eq=brightness=-0.1`, "-frames:v", "1", "bg.png"], work);
  } else {
    // Default: the brand gradient (customer colours, or the product's own palette when no brand kit is set).
    await ff(["-f", "lavfi", "-i", `color=c=black:s=${W}x${H}:d=1,format=rgb24,geq=r='${chan(12, ar)}':g='${chan(12, ag)}':b='${chan(14, ab)}'`, "-frames:v", "1", "bg.png"], work);
  }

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
      const caps = captionFilters(sc.narration, segDur, work, sc.id, H - 70, 34, "white");
      writeFileSync(join(work, `${sc.id}_title.txt`), sc.title ?? "");
      const titleF = `drawtext=fontfile=brandfont.ttf:textfile=${sc.id}_title.txt:fontsize=40:fontcolor=white:x=(w-text_w)/2:y=40,drawbox=x=(iw-90)/2:y=96:w=90:h=5:color=0x${hex(c.accent)}:t=fill`;
      const winF = zoom === "push"
        ? `scale=2240:-2,zoompan=z='1+0.05*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${WIN_W}x${WIN_H}:fps=${FPS}`
        : `scale=${WIN_W}:${WIN_H}:flags=lanczos`; // fixed screen, no motion
      const hold = p.hold > 0 ? `,tpad=stop_mode=clone:stop_duration=${p.hold.toFixed(3)}` : "";
      const fc = [
        `[0:v]fps=${FPS},${cropF}setpts=(PTS-STARTPTS)/${p.speed.toFixed(4)}${hold},${winF}[win]`,
        `[1:v]drawbox=x=${WIN_X - 12}:y=${WIN_Y - 12}:w=${WIN_W + 24}:h=${WIN_H + 24}:color=black@0.35:t=fill[bg]`,
        `[bg][win]overlay=${WIN_X}:${WIN_Y}:shortest=1,drawbox=x=${WIN_X - 3}:y=${WIN_Y - 3}:w=${WIN_W + 6}:h=${WIN_H + 6}:color=0x${hex(c.accent)}:t=4,${titleF},${caps}[v]`,
        `[2:a]apad=pad_dur=${TAIL}[a]`,
      ].join(";");
      await ff(["-ss", p.start.toFixed(3), "-t", (p.footage + 0.2).toFixed(3), "-i", source, "-loop", "1", "-framerate", String(FPS), "-i", "bg.png", "-i", audio, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", segDur.toFixed(3), ...enc, seg], work);
      console.log(`${sc.id}: src ${p.start.toFixed(1)}s +${p.footage.toFixed(1)}s speed ${p.speed.toFixed(2)}x hold ${p.hold.toFixed(1)}s -> ${segDur.toFixed(1)}s`);
    } else {
      const title = sc.kind === "intro" ? sb.headline.split(/ with | - /)[0].replace(/[\s,;:]+$/, "") : sc.title ?? "Book a Demo";
      const sub = sc.kind === "intro" ? brand.tagline ?? "" : (brand.website ?? "").replace(/^https?:\/\/(www\.)?/, "");
      // Wrap long titles onto balanced lines so they never run off the card.
      const words = title.split(/\s+/);
      const nLines = Math.max(1, Math.ceil(title.length / 30));
      const per = Math.ceil(words.length / nLines);
      const lines: string[] = [];
      for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(" "));
      // One centred drawtext per line: `text_align` only exists in newer ffmpeg builds.
      lines.forEach((l, i) => writeFileSync(join(work, `${sc.id}_t${i}.txt`), l));
      const titleDraw = lines.map((_, i) => `drawtext=fontfile=brandfont.ttf:textfile=${sc.id}_t${i}.txt:fontsize=48:fontcolor=0x${hex(c.primary)}:x=(w-text_w)/2:y=${380 + i * 60}`).join(",");
      const subY = 380 + lines.length * 60 + 10;
      writeFileSync(join(work, `${sc.id}_s.txt`), sub);
      // Logo if the customer has one, otherwise the brand name as text. Never a hardcoded crop.
      let top: string;
      if (logo) {
        top = `[1:v]${logoTrim},scale=520:170:force_original_aspect_ratio=decrease[lg];color=c=0x${hex(c.background)}:s=${W}x${H}:r=${FPS}:d=${segDur.toFixed(3)}[bg];[bg][lg]overlay=(W-w)/2:150+(170-h)/2:format=auto,`;
      } else {
        writeFileSync(join(work, "brandname.txt"), brand.name || "");
        top = `color=c=0x${hex(c.background)}:s=${W}x${H}:r=${FPS}:d=${segDur.toFixed(3)}[bg];[bg]drawtext=fontfile=brandfont.ttf:textfile=brandname.txt:fontsize=84:fontcolor=0x${hex(c.primary)}:x=(w-text_w)/2:y=190,`;
      }
      const fc = [
        `${top}lutyuv=y='if(gt(val,230),235,val)',drawbox=x=(iw-160)/2:y=330:w=160:h=10:color=0x${hex(c.accent)}:t=fill,${titleDraw},drawtext=fontfile=brandfont.ttf:textfile=${sc.id}_s.txt:fontsize=30:fontcolor=0x555555:x=(w-text_w)/2:y=${subY},fade=t=in:st=0:d=0.3[v]`,
        `[2:a]apad=pad_dur=${TAIL}[a]`,
      ].join(";");
      const logoIn = logo ? ["-loop", "1", "-framerate", String(FPS), "-t", segDur.toFixed(3), "-i", logoFile] : ["-f", "lavfi", "-i", "color=c=black:s=16x16:d=0.1"];
      await ff(["-f", "lavfi", "-i", `color=c=black:s=16x16:d=0.1`, ...logoIn, "-i", audio, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", "-t", segDur.toFixed(3), ...enc, seg], work);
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
