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
}

// Speaker names returned by the Sarvam API for bulbul:v3 (checked 2026-11-27).
const SARVAM_V3_SPEAKERS = [
  "aditya", "ritu", "ashutosh", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya",
  "amit", "dev", "ishita", "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir",
  "aayan", "shubh", "advait", "anand", "tanya", "tarun", "sunny", "mani", "gokul", "vijay",
  "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali",
];

export const VOICES: VoiceOption[] = SARVAM_V3_SPEAKERS.map((s) => ({
  id: `sarvam:${s}`,
  provider: "sarvam",
  speaker: s,
  languages: ["en-IN", "hi-IN"],
  label: s[0].toUpperCase() + s.slice(1),
}));

export function findVoice(id: string): VoiceOption {
  const v = VOICES.find((x) => x.id === id || x.speaker === id);
  if (!v) throw new Error(`Unknown voice "${id}". Run: npm run engine -- voices`);
  return v;
}
