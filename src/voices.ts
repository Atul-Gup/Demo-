/**
 * Voice catalog shown to the customer. Each entry is a provider + speaker.
 * The customer picks one per project and can preview it on their own first line.
 * Provider speaker lists come from the provider API; add ElevenLabs entries
 * once its key is configured.
 */
export interface VoiceOption {
  id: string;
  provider: "sarvam" | "elevenlabs";
  speaker: string;
  languages: string[]; // BCP-47 codes
  label: string;
  gender?: "male" | "female";
  /** Where this voice fits best. Only what Sarvam's docs state; empty when unprofiled. */
  useCases?: string;
  /** Delivery style, only where documented. */
  tone?: string;
  /** Profiled voices are shown first; the rest sit under "More voices". */
  profiled: boolean;
  /** Our pick for product demos. */
  recommended?: boolean;
}

// Source: Sarvam docs (Voices page, bulbul v3 best practices), read 2026-11-28. Nothing below is guessed.
const PROFILE: Record<string, { gender?: "male" | "female"; useCases: string; tone?: string; recommended?: boolean }> = {
  shubh: { recommended: true, gender: "male", useCases: "General product demos and tutorials. Our default and top-rated voice.", tone: "Clear and natural" },
  ishita: { recommended: true, gender: "female", useCases: "English (India) narration, support and training videos. Top-rated.", tone: "Clear and natural" },
  ratan: { gender: "male", useCases: "English (India) narration; also used for banking and service explainers." },
  ashutosh: { gender: "male", useCases: "Hindi narration; used for banking and finance content." },
  rohan: { gender: "male", useCases: "Tamil narration." },
  rehan: { gender: "male", useCases: "Bengali narration." },
  mani: { gender: "male", useCases: "Punjabi narration." },
  priya: { gender: "female", useCases: "Hindi, Telugu, Marathi and Gujarati narration; voice assistants." },
  neha: { gender: "female", useCases: "Telugu and Kannada narration." },
  ritu: { gender: "female", useCases: "Tamil, Odia, Marathi and Gujarati narration." },
  suhani: { gender: "female", useCases: "Hindi, Bengali and Punjabi narration." },
  roopa: { gender: "female", useCases: "Bengali and Punjabi narration." },
  pooja: { gender: "female", useCases: "Malayalam and Odia narration." },
  varun: { useCases: "Thrillers, drama and suspense. Not recommended as a neutral default.", tone: "Deep and dramatic" },
};

// Speaker names returned by the Sarvam API for bulbul:v3 (checked 2026-11-27).
const SARVAM_V3_SPEAKERS = [
  "aditya", "ritu", "ashutosh", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya",
  "amit", "dev", "ishita", "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir",
  "aayan", "shubh", "advait", "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay",
  "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali",
];

export const VOICES: VoiceOption[] = SARVAM_V3_SPEAKERS.map((s) => ({
  id: `voice:${s}`,
  provider: "sarvam" as const,
  speaker: s,
  languages: ["en-IN", "hi-IN"],
  label: s[0].toUpperCase() + s.slice(1),
  ...PROFILE[s],
  profiled: !!PROFILE[s],
})).sort((a, b) => {
  const k = Object.keys(PROFILE), ia = k.indexOf(a.speaker), ib = k.indexOf(b.speaker);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
});

export function findVoice(id: string): VoiceOption {
  const v = VOICES.find((x) => x.id === id.replace(/^sarvam:/, "voice:") || x.speaker === id);
  if (!v) throw new Error(`Unknown voice "${id}". Run: npm run engine -- voices`);
  return v;
}
