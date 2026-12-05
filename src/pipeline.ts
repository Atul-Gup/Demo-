import "dotenv/config";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { execFileP, writeJsonAtomic } from "./safe.js";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sampleFrames } from "./sample.js";
import { labelFrames } from "./label.js";
import { loadKnowledge } from "./knowledge.js";
import { writeStoryboard, validate, type Storyboard } from "./script.js";
import { autoCrop } from "./autocrop.js";
import { audioMs, elevenTts, TTS_MODEL } from "./voice.js";
import { findVoice } from "./voices.js";
import { renderDraft, type ZoomMode } from "./render.js";

/** Everything the web app (and CLI) call. All paths live under projects/<project>/. */
/** `pct` (0-100) marks a customer-visible stage; messages without it are technical details kept in the job log only. */
export type Log = (msg: string, pct?: number) => void;

// On Railway, DATA_DIR points at the mounted volume (e.g. /data).
export const PROJECTS_DIR = process.env.DATA_DIR ? join(process.env.DATA_DIR, "projects") : "projects";
export const projectPath = (p: string) => join(PROJECTS_DIR, p);
export const outPath = (p: string, rec: string) => join(projectPath(p), "output", rec);
const readJson = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8")) as T;
const writeJson = writeJsonAtomic;

export function videoDurationMs(file: string): number {
  return Math.round(Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString()) * 1000);
}

/** Normalize any uploaded video to constant 30 fps H.264 MP4 (fixes variable frame rate recordings). */
export async function ingest(inputFile: string, outputFile: string, log: Log, trim?: { start?: number; end?: number }) {
  log("Preparing your video", 20);
  const cut = [...(trim?.start && trim.start > 0 ? ["-ss", String(trim.start)] : []), ...(trim?.end && trim.end > (trim.start ?? 0) ? ["-to", String(trim.end)] : [])];
  await execFileP("ffmpeg", ["-v", "error", "-y", "-i", inputFile, ...cut, "-an", "-vf", "fps=30", "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", outputFile]);
}

export async function compileKnowledge(project: string, log: Log): Promise<string> {
  const dir = join(projectPath(project), "knowledge");
  mkdirSync(dir, { recursive: true });
  log("Reading your product documents", 30);
  let website = "";
  try { website = JSON.parse(readFileSync(join(projectPath(project), "brand.json"), "utf8")).website ?? ""; } catch { /* no brand file yet */ }
  const docs = await loadKnowledge(dir, website);
  for (const d of docs) log(`knowledge: ${d.kind} ${d.source}${d.text ? ` (${d.text.length} chars)` : ""}`);
  const text = docs.filter((d) => d.text).map((d) => `# SOURCE: ${d.source}\n${d.text}`).join("\n\n");
  writeFileSync(join(projectPath(project), "knowledge.compiled.md"), text);
  return text;
}

export async function analyzeRecording(project: string, rec: string, log: Log) {
  const proj = projectPath(project);
  const video = join(proj, "recordings", `${rec}.mp4`);
  const out = outPath(project, rec);
  mkdirSync(out, { recursive: true });

  log("Finding the product screen in your recording", 8);
  const settingsFile = join(proj, "recordings", `${rec}.json`);
  const settings = existsSync(settingsFile) ? readJson<Record<string, unknown>>(settingsFile) : {};
  if (!settings.crop || settings.crop_source !== "manual") {
    try {
      const c = await autoCrop(video, join(out, "crop_work"));
      settings.crop = c.crop;
      settings.crop_source = "auto";
      settings.crop_notes = c.notes;
      log(`crop ${JSON.stringify(c.crop)}`);
    } catch (e) {
      log(`auto-crop failed, using full frame: ${e instanceof Error ? e.message : e}`);
    }
    writeJson(settingsFile, settings);
  }

  log("Capturing key moments", 25);
  const frames = sampleFrames(video, join(out, "frames"), 0.5);
  log("Understanding what happens on screen", 40);
  const { steps, usage } = await labelFrames(frames);
  writeJson(join(out, "observed_steps.json"), { steps });
  // A new analysis makes any earlier script stale (it was timed to the old steps), so the customer starts the script fresh.
  rmSync(join(out, "storyboard.json"), { force: true });
  log(`Found ${steps.length} steps (${usage.input_tokens} in / ${usage.output_tokens} out tokens)`);
  log("Analysis complete", 100);
}

export interface ScriptOptions {
  targetSeconds: number;
  tone: string;
  /** "English" (default) or "Hinglish": English narration with natural Hindi words and phrases mixed in. */
  language?: "English" | "Hinglish";
  type: "marketing_demo" | "tutorial";
  /** The customer's own instructions for the script (what to focus on, skip, audience). Kept for every revision. */
  brief?: string;
  /** Customer's change request for a revision round. The script text itself is never edited by hand. */
  feedback?: string;
}

/** First script plus two revisions. */
export const MAX_SCRIPT_ATTEMPTS = 3;

export async function generateScript(project: string, rec: string, opts: ScriptOptions, log: Log, useKnowledge = true) {
  const proj = projectPath(project);
  const out = outPath(project, rec);
  const sbFile = join(out, "storyboard.json");
  const prev = existsSync(sbFile) ? readJson<Storyboard & { attempts?: number; options?: ScriptOptions }>(sbFile) : null;
  const attempts = prev ? (prev.attempts ?? 1) : 0;
  if (attempts >= MAX_SCRIPT_ATTEMPTS) throw new Error("You have used both change requests for this script. Approve it to continue.");
  const feedback = opts.feedback?.trim();
  if (prev && !feedback) throw new Error("Describe what you want changed.");
  if (prev) { opts = { ...opts, type: prev.options?.type ?? opts.type, targetSeconds: prev.options?.targetSeconds ?? opts.targetSeconds, tone: prev.options?.tone ?? opts.tone, language: prev.options?.language ?? opts.language, brief: prev.options?.brief ?? opts.brief }; }
  // Free-trial accounts get scripts from the recording alone; product knowledge is part of the paid plan.
  if (useKnowledge) log("Reading your product knowledge", 10); else log("Reading your recording", 10);
  const knowledge = useKnowledge ? await compileKnowledge(project, log) : "";
  const brand = readJson<{ name: string; tagline?: string }>(join(proj, "brand.json"));
  const steps = readJson(join(out, "observed_steps.json"));
  const dur = videoDurationMs(join(proj, "recordings", `${rec}.mp4`));
  log(feedback ? "Rewriting the script with your changes" : "Writing the script", 35);
  const { storyboard, usage } = await writeStoryboard({
    brand, knowledge, observedSteps: steps, videoDurationMs: dur,
    type: opts.type, targetSeconds: opts.targetSeconds, tone: opts.tone, brief: opts.brief?.trim().slice(0, 1000) || undefined, language: opts.language === "Hinglish" ? "Hinglish" : "English",
    previous: prev ? { headline: prev.headline, scenes: prev.scenes, flags: prev.flags } : undefined, feedback,
  });
  const problems = validate(storyboard, dur, opts.targetSeconds);
  const { feedback: _f, ...saveOpts } = { ...opts, brief: opts.brief?.trim().slice(0, 1000) || undefined };
  // After a rewrite, remember which scenes actually changed so the customer sees only those marked.
  const was = new Map((prev?.scenes ?? []).map((s) => [s.id, `${s.title ?? ""}|${s.narration}`]));
  const changed = prev ? storyboard.scenes.filter((s) => was.get(s.id) !== `${s.title ?? ""}|${s.narration}`).map((s) => s.id) : [];
  writeJson(sbFile, { ...storyboard, changed, validation: problems, approved: false, options: saveOpts, videoDurationMs: dur, attempts: attempts + 1, maxAttempts: MAX_SCRIPT_ATTEMPTS, lastRequest: feedback ?? null });
  log(`Script ready (${usage.input_tokens} in / ${usage.output_tokens} out tokens). Review it before voice.`);
  log("Script ready", 100);
}

export interface EditedScene { id: string; narration: string; title?: string }

/** Save the user's edits and mark the script approved. */
export function approveScript(project: string, rec: string, edits: EditedScene[]) {
  const f = join(outPath(project, rec), "storyboard.json");
  const sb = readJson<Storyboard & { approved?: boolean; edited?: string[] }>(f);
  const edited: string[] = [];
  for (const e of edits) {
    const sc = sb.scenes.find((s) => s.id === e.id);
    if (!sc) continue;
    if (e.narration.trim() && e.narration.trim() !== sc.narration.trim()) { sc.narration = e.narration.trim(); delete (sc as { caption?: string }).caption; sc.grounded = sc.grounded; edited.push(e.id); }
    if (e.title !== undefined && e.title !== sc.title) { sc.title = e.title; edited.push(e.id); }
  }
  sb.approved = true;
  sb.edited = [...new Set([...(sb.edited ?? []), ...edited])];
  writeJson(f, sb);
  return { edited };
}

const hash = (s: string) => createHash("sha1").update(s).digest("hex").slice(0, 12);

/** Voice every scene. Only lines whose text or voice changed are sent to the provider again. */
export async function voiceLines(project: string, rec: string, voiceId: string, log: Log) {
  const out = outPath(project, rec);
  const sb = readJson<Storyboard & { approved?: boolean }>(join(out, "storyboard.json"));
  if (!sb.approved) throw new Error("Approve the script before generating the voice.");
  const voice = await findVoice(voiceId);
  const dir = join(out, `audio_${voice.speaker}`);
  mkdirSync(dir, { recursive: true });
  const manifestFile = join(dir, "manifest.json");
  const manifest: Record<string, string> = existsSync(manifestFile) ? readJson(manifestFile) : {};
  const scenes = [];
  let n = 0;
  for (const sc of sb.scenes) {
    log(`Recording the voice-over (${++n} of ${sb.scenes.length})`, 5 + Math.round((35 * (n - 1)) / sb.scenes.length));
    const file = join(dir, `${sc.id}.wav`);
    const h = hash(sc.narration + voice.speaker + TTS_MODEL);
    if (manifest[sc.id] === h && existsSync(file)) log(`${sc.id}: unchanged, reusing audio`);
    else {
      log(`${sc.id}: generating voice`);
      writeFileSync(file, await elevenTts(sc.narration, { speaker: voice.speaker }));
      manifest[sc.id] = h;
    }
    scenes.push({ ...sc, audio: { file, duration_ms: audioMs(file), speaker: voice.speaker } });
  }
  writeJson(manifestFile, manifest);
  writeJson(join(out, `storyboard.voiced.${voice.speaker}.json`), { ...sb, scenes });
  return voice.speaker;
}

export async function renderVideo(project: string, rec: string, voiceId: string, zoom: ZoomMode, log: Log) {
  const speaker = await voiceLines(project, rec, voiceId, log);
  log("Voice-over ready", 40);
  const out = await renderDraft({
    projectDir: projectPath(project), rec, speaker, zoom, outDir: outPath(project, rec),
    onProgress: (i, total) => log(i < total ? `Building the video (scene ${i + 1} of ${total})` : "Joining scenes into the final video", 40 + Math.round((55 * i) / total)),
  });
  log("Your video is ready", 100);
  return out;
}

export async function voicePreview(text: string, voiceId: string): Promise<Buffer> {
  return elevenTts(text, { speaker: (await findVoice(voiceId)).speaker });
}
