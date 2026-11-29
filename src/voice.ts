import { trackTts } from "./usage.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export interface VoiceOptions {
  speaker: string;
  language: string; // e.g. en-IN
  pace?: number; // 0.5-2.0
}

export async function sarvamTts(text: string, opts: VoiceOptions): Promise<Buffer> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new Error("SARVAM_API_KEY missing in .env");
  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": key, "content-type": "application/json" },
    body: JSON.stringify({
      text,
      target_language_code: opts.language,
      speaker: opts.speaker,
      model: "bulbul:v3",
      ...(opts.pace ? { pace: opts.pace } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Sarvam TTS HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const j = (await res.json()) as { audios: string[] };
  trackTts("sarvam-bulbul-v3", text.length);
  return Buffer.from(j.audios.join(""), "base64");
}

export function audioMs(file: string): number {
  const s = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]).toString();
  return Math.round(Number(s) * 1000);
}

export async function voiceScenes(
  scenes: { id: string; narration: string }[],
  outDir: string,
  opts: VoiceOptions,
): Promise<{ id: string; file: string; duration_ms: number; chars: number }[]> {
  mkdirSync(outDir, { recursive: true });
  const out = [];
  for (const s of scenes) {
    const file = join(outDir, `${s.id}.wav`);
    writeFileSync(file, await sarvamTts(s.narration, opts));
    out.push({ id: s.id, file, duration_ms: audioMs(file), chars: s.narration.length });
  }
  return out;
}
