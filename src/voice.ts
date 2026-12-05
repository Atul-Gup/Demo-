import { trackTts } from "./usage.js";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

export interface VoiceOptions {
  /** ElevenLabs voice id. */
  speaker: string;
  /** Narration speed, 0.7 to 1.2 (1 = normal). */
  pace?: number;
}

/** Multilingual v2: the steadiest model for long narration, and it speaks English and Hindi in the same sentence. */
export const TTS_MODEL = process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2";

/** One line of narration to a WAV file (mono 44.1 kHz), so the rest of the pipeline is unchanged. */
export async function elevenTts(text: string, opts: VoiceOptions): Promise<Buffer> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY missing");
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(opts.speaker)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json", accept: "audio/mpeg" },
    body: JSON.stringify({
      text,
      model_id: TTS_MODEL,
      // Steady, natural delivery for product narration: not theatrical, same pacing from scene to scene.
      voice_settings: { stability: 0.55, similarity_boost: 0.8, style: 0, use_speaker_boost: true, speed: Math.min(1.2, Math.max(0.7, opts.pace ?? 1)) },
    }),
  });
  if (!res.ok) throw new Error(`ElevenLabs TTS HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const mp3 = Buffer.from(await res.arrayBuffer());
  trackTts(`elevenlabs-${TTS_MODEL}`, text.length);
  const dir = mkdtempSync(join(tmpdir(), "el-"));
  try {
    writeFileSync(join(dir, "in.mp3"), mp3);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", join(dir, "in.mp3"), "-ac", "1", "-ar", "44100", join(dir, "out.wav")]);
    return readFileSync(join(dir, "out.wav"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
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
    writeFileSync(file, await elevenTts(s.narration, opts));
    out.push({ id: s.id, file, duration_ms: audioMs(file), chars: s.narration.length });
  }
  return out;
}
