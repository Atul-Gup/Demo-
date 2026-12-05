import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { writeStoryboard, validate } from "./script.js";
import { basename, join } from "node:path";
import { sampleFrames } from "./sample.js";
import { labelFrames } from "./label.js";
import { loadKnowledge } from "./knowledge.js";
import { voiceScenes } from "./voice.js";
import { listVoices, findVoice } from "./voices.js";
import { renderDraft } from "./render.js";
import { autoCrop } from "./autocrop.js";

const [cmd, video, ...rest] = process.argv.slice(2);

async function analyze(video: string, fps: number) {
  const name = basename(video).replace(/\.[^.]+$/, "");
  const out = join("output", name);
  mkdirSync(out, { recursive: true });
  const frames = sampleFrames(video, join(out, "frames"), fps);
  console.log(`sampled ${frames.length} frames at ${fps} fps`);
  const { steps, usage } = await labelFrames(frames);
  writeFileSync(join(out, "observed_steps.json"), JSON.stringify({ steps }, null, 2));
  console.log(`steps: ${steps.length}  tokens in/out: ${usage.input_tokens}/${usage.output_tokens}`);
  for (const s of steps) {
    console.log(`${(s.t_start_ms / 1000).toFixed(0)}s-${(s.t_end_ms / 1000).toFixed(0)}s  [${s.screen}] ${s.action}`);
  }
}

if (cmd === "autocrop" && video) {
  // video arg = recording path
  autoCrop(video, join("output", basename(video).replace(/\.[^.]+$/, ""), "crop_work"))
    .then((r) => {
      console.log("crop [x,y,w,h]:", JSON.stringify(r.crop));
      for (const n of r.notes) console.log(" -", n);
    })
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
} else if (cmd === "render" && video) {
  // video arg = project dir; rest[0] = recording; rest[1] = speaker
  const out = await renderDraft({ projectDir: video, rec: rest[0], speaker: rest[1] ?? "", zoom: rest[2] as "off" | "push" | undefined });
  console.log("wrote", out);
} else if (cmd === "voices") {
  listVoices().then((vs) => vs.forEach((v) => console.log(`${v.id.padEnd(34)} ${v.label.padEnd(14)} ${v.recommended ? "*" : " "} ${v.useCases ?? ""}`)));
} else if (cmd === "voice" && video) {
  // video arg = recording base name; rest[0] = speaker
  (async () => {
    const sbPath = join("output", video, "storyboard.json");
    const sb = JSON.parse(readFileSync(sbPath, "utf8"));
    const speaker = (await findVoice(rest[0] ?? "")).speaker;
    const audio = await voiceScenes(sb.scenes, join("output", video, `audio_${speaker}`), { speaker });
    let total = 0;
    for (const a of audio) {
      const sc = sb.scenes.find((s: { id: string }) => s.id === a.id);
      total += a.duration_ms;
      const range = sc.source_range_ms ? (sc.source_range_ms[1] - sc.source_range_ms[0]) / 1000 : null;
      const fit = range ? `footage ${range.toFixed(1)}s -> ratio ${(range / (a.duration_ms / 1000)).toFixed(2)}` : "no footage";
      console.log(`${a.id}  audio ${(a.duration_ms / 1000).toFixed(1)}s  (${fit})`);
      sc.audio = { file: a.file, duration_ms: a.duration_ms, speaker };
    }
    console.log(`total narration ${(total / 1000).toFixed(1)}s`);
    writeFileSync(join("output", video, `storyboard.voiced.${speaker}.json`), JSON.stringify(sb, null, 2));
  })().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
} else if (cmd === "script" && video) {
  // video arg is the project dir; rest[0] = recording base name
  (async () => {
    const proj = video;
    const rec = rest[0];
    const target = Number(rest[1] ?? 45);
    const brand = JSON.parse(readFileSync(join(proj, "brand.json"), "utf8"));
    const knowledge = readFileSync(join(proj, "knowledge.compiled.md"), "utf8");
    const steps = JSON.parse(readFileSync(join("output", rec, "observed_steps.json"), "utf8"));
    const dur = Math.round(Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", join(proj, "recordings", `${rec}.mp4`)]).toString()) * 1000);
    const { storyboard, usage } = await writeStoryboard({
      brand,
      knowledge,
      observedSteps: steps,
      videoDurationMs: dur,
      type: "marketing_demo",
      targetSeconds: target,
      tone: "confident, clear, aspirational; first person plural where natural",
      language: "English",
    });
    const problems = validate(storyboard, dur, target);
    writeFileSync(join("output", rec, "storyboard.json"), JSON.stringify({ ...storyboard, validation: problems }, null, 2));
    console.log(`tokens in/out: ${usage.input_tokens}/${usage.output_tokens}`);
    console.log(`HEADLINE: ${storyboard.headline}`);
    for (const s of storyboard.scenes) {
      const r = s.source_range_ms ? ` [${(s.source_range_ms[0] / 1000).toFixed(1)}-${(s.source_range_ms[1] / 1000).toFixed(1)}s]` : "";
      console.log(`${s.id} ${s.kind}${r}${s.grounded ? "" : " (UNGROUNDED)"}\n   ${s.narration}`);
    }
    console.log("FLAGS:", storyboard.flags);
    console.log("VALIDATION:", problems.length ? problems : "ok");
  })().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
} else if (cmd === "knowledge" && video) {
  // video arg is the knowledge folder here
  loadKnowledge(video)
    .then((docs) => {
      for (const d of docs) {
        const size = d.text ? `${d.text.length} chars` : d.file;
        console.log(`${d.kind.padEnd(5)} ${d.source}  (${size})`);
      }
      const text = docs.filter((d) => d.text).map((d) => `# SOURCE: ${d.source}\n${d.text}`).join("\n\n");
      writeFileSync(join(video, "..", "knowledge.compiled.md"), text);
      console.log(`compiled ${text.length} chars -> knowledge.compiled.md`);
    })
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e);
      process.exit(1);
    });
} else if (cmd === "analyze" && video) {
  const fps = Number(rest[0] ?? 0.5);
  analyze(video, fps).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
} else {
  console.log("usage: npm run engine -- analyze <video> [fps]");
}
