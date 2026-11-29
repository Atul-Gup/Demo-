import { trackLlm } from "./usage.js";
import Anthropic from "@anthropic-ai/sdk";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

/**
 * Automatic crop of a screen recording to the product's own viewport.
 * 1. ffmpeg cropdetect finds black bars exactly.
 * 2. Claude (vision) estimates where the app viewport is, ignoring browser UI,
 *    taskbars and floating overlays such as screen-recorder widgets.
 * 3. Code snaps each estimated edge to the nearest strong pixel edge, because
 *    the model's coordinates are only approximate.
 */
export interface CropResult {
  crop: [number, number, number, number]; // x,y,w,h in source pixels
  notes: string[];
}

const Est = z.object({
  viewport: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }),
  overlays: z.array(z.object({ what: z.string(), part_of_product: z.boolean().default(false), x: z.number(), y: z.number(), w: z.number(), h: z.number() })).default([]),
  has_browser_ui: z.boolean(),
});

const probe = (video: string) => {
  const [w, h, d] = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration", "-of", "csv=p=0:s=,", video])
    .toString().trim().split(/[,\r\n]+/).map(Number);
  return { w, h, dur: d };
};

function blackBars(video: string, dur: number) {
  let best: number[] | null = null;
  for (const t of [dur * 0.2, dur * 0.5, dur * 0.8]) {
    try {
      const out = execFileSync("ffmpeg", ["-hide_banner", "-ss", t.toFixed(2), "-i", video, "-t", "1.5", "-vf", "cropdetect=limit=24:round=2:reset=0", "-f", "null", "-"], { stdio: ["ignore", "pipe", "pipe"] });
      void out;
    } catch (e) {
      const text = String((e as { stderr?: Buffer }).stderr ?? "");
      const m = [...text.matchAll(/crop=(\d+):(\d+):(\d+):(\d+)/g)].pop();
      if (m) {
        const c = m.slice(1).map(Number);
        best = best ? [Math.min(best[0], c[0]), Math.min(best[1], c[1]), Math.max(best[2], c[2]), Math.max(best[3], c[3])] : c;
      }
    }
  }
  return best; // may be null
}

function grayFrame(video: string, t: number, w: number, h: number): Buffer {
  return execFileSync("ffmpeg", ["-v", "error", "-ss", t.toFixed(2), "-i", video, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray", "-"], { maxBuffer: w * h * 2 });
}

/**
 * Edge coverage: for each row (axis "y") or column (axis "x"), the share of pixels along it that
 * differ clearly from the previous row/column. A real UI boundary (browser border line, scrollbar
 * edge) spans most of the viewport; text rows and icons only cover part of it.
 */
function edgeProfile(frames: Buffer[], w: number, h: number, axis: "y" | "x", range: [number, number]): number[] {
  const n = axis === "y" ? h : w;
  const prof = new Array(n).fill(0);
  const T = 8;
  for (const g of frames) {
    if (axis === "y") {
      for (let y = 1; y < h; y++) {
        let c = 0, tot = 0;
        for (let x = range[0]; x < range[1]; x += 2) { tot++; if (Math.abs(g[y * w + x] - g[(y - 1) * w + x]) > T) c++; }
        prof[y] += tot ? c / tot : 0;
      }
    } else {
      for (let x = 1; x < w; x++) {
        let c = 0, tot = 0;
        for (let y = range[0]; y < range[1]; y += 2) { tot++; if (Math.abs(g[y * w + x] - g[y * w + x - 1]) > T) c++; }
        prof[x] += tot ? c / tot : 0;
      }
    }
  }
  return prof.map((v) => v / frames.length);
}

/**
 * Snap an estimated edge to the nearby boundary with the widest coverage.
 * "start": returns the first row/column of content after the boundary (past a thin border line).
 * "end": returns the last row/column of content before the boundary.
 */
function snap(prof: number[], est: number, radius: number, side: "start" | "end"): number {
  const lo = Math.max(1, Math.round(est - radius)), hi = Math.min(prof.length - 1, Math.round(est + radius));
  let best = lo;
  for (let i = lo; i <= hi; i++) if (prof[i] > prof[best] + 1e-9 || (Math.abs(prof[i] - prof[best]) < 1e-9 && Math.abs(i - est) < Math.abs(best - est))) best = i;
  if (prof[best] < 0.5) return Math.round(est); // no clear boundary: keep the estimate
  const near = (i: number) => i >= 1 && i < prof.length && prof[i] > prof[best] * 0.6;
  if (side === "start") {
    let e = best;
    for (let k = 1; k <= 3 && near(e + 1); k++) e++;
    return e;
  }
  let e = best;
  for (let k = 1; k <= 3 && near(e - 1); k++) e--;
  return e - 1;
}

export async function autoCrop(video: string, workDir: string): Promise<CropResult> {
  const { w, h, dur } = probe(video);
  const notes: string[] = [];
  mkdirSync(workDir, { recursive: true });

  // 1. black bars
  const bars = blackBars(video, dur);
  let bx = 0, by = 0, bw = w, bh = h;
  if (bars) {
    [bw, bh, bx, by] = bars;
    if (bw < w || bh < h) notes.push(`black bars removed: ${w}x${h} -> ${bw}x${bh}+${bx}+${by}`);
  }

  // 2. model estimate on three frames
  // Include the first and last seconds: recorder widgets usually show there.
  const times = [Math.min(3, dur * 0.1), dur * 0.15, dur * 0.5, dur * 0.85, Math.max(dur - 3, dur * 0.9)];
  const scale = Math.min(1, 1280 / w);
  const content: Anthropic.ContentBlockParam[] = [];
  times.forEach((t, i) => {
    const f = join(workDir, `crop_${i}.jpg`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", t.toFixed(2), "-i", video, "-frames:v", "1", "-vf", `scale=${Math.round(w * scale)}:-2`, "-q:v", "3", f]);
    content.push({ type: "text", text: `Frame ${i + 1} (${Math.round(w * scale)}x${Math.round(h * scale)} pixels)` });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: readFileSync(f).toString("base64") } });
  });
  content.push({
    type: "text",
    text: `These are frames from one screen recording of a software product. Give the pixel rectangle (x,y,w,h, in the pixel coordinates of the frames above) of the PRODUCT'S OWN VIEWPORT: the web app or application content only. Exclude: black bars, browser tabs/address bar/bookmarks bar, operating-system taskbar, window scrollbars, and anything outside the app. Also list floating overlays that sit on top of the app in any frame, with their rectangles, and set part_of_product=true for overlays that belong to the product itself (its own toast, dialog, modal, dropdown, tooltip, cursor highlight) and false for things that do not (screen-recorder widgets, OS or browser notifications, other apps). Reply with JSON only: {"viewport":{"x":0,"y":0,"w":0,"h":0},"overlays":[{"what":"","part_of_product":false,"x":0,"y":0,"w":0,"h":0}],"has_browser_ui":true}`,
  });
  const client = new Anthropic();
  let est: z.infer<typeof Est> | null = null;
  for (let attempt = 0; attempt < 3 && !est; attempt++) {
    const res = await client.messages.create({ model: "claude-haiku-5-5", max_tokens: 800, messages: [{ role: "user", content }] });
    trackLlm("claude-haiku-5-5", res.usage);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    try {
      est = Est.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1")));
    } catch {
      notes.push(`model reply was not valid JSON (attempt ${attempt + 1}), retrying`);
    }
  }
  if (!est) throw new Error("auto-crop: model did not return a usable viewport after 3 tries");
  const v = est.viewport;
  let x0 = v.x / scale, y0 = v.y / scale, x1 = (v.x + v.w) / scale, y1 = (v.y + v.h) / scale;
  notes.push(`model estimate: x${Math.round(x0)} y${Math.round(y0)} to x${Math.round(x1)} y${Math.round(y1)}`);

  // 3. snap each side to the strongest nearby edge (within the black-bar box)
  const frames = times.map((t) => grayFrame(video, t, w, h));
  // Row edges are measured across the estimated viewport width; column edges down its height.
  const xr: [number, number] = [Math.max(0, Math.round(x0)), Math.min(w, Math.round(x1))];
  const yr: [number, number] = [Math.max(0, Math.round(y0)), Math.min(h, Math.round(y1))];
  const py = edgeProfile(frames, w, h, "y", xr);
  const px = edgeProfile(frames, w, h, "x", yr);
  const R = Math.round(Math.min(w, h) * 0.04);
  const top = est.has_browser_ui ? snap(py, y0, R, "start") : Math.max(by, Math.round(y0));
  const bottom = snap(py, y1, R, "end");
  const left = Math.max(bx, snap(px, x0, R, "start") * (x0 < 3 ? 0 : 1));
  const right = x1 >= w - 3 ? bx + bw : snap(px, x1, R, "end");
  x0 = Math.max(bx, left);
  y0 = Math.max(by, top);
  x1 = Math.min(bx + bw, right);
  y1 = Math.min(by + bh, bottom);

  // 4. overlays touching the bottom edge: crop above them and say so
  for (const o of est.overlays) {
    const oy = o.y / scale;
    if (o.part_of_product) {
      notes.push(`overlay "${o.what}" is part of the product: kept`);
    } else if (oy > h * 0.85 && oy < y1) {
      notes.push(`overlay "${o.what}" at the bottom: cropped above it (y=${Math.round(oy)}); also trim the time it is visible`);
      y1 = Math.min(y1, oy);
    } else notes.push(`overlay "${o.what}" detected away from the crop edge; handle by trimming its time range`);
  }

  const even = (n: number) => Math.round(n / 2) * 2;
  const crop: [number, number, number, number] = [even(x0), even(y0), even(x1 - x0), even(y1 - y0)];
  return { crop, notes };
}
