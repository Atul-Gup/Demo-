/**
 * Voice catalog shown to the customer. It is read from the ElevenLabs account behind our API key
 * (its own voices and any voice added from the Voice Library), so adding a good Hindi or English voice
 * in ElevenLabs makes it appear here without a code change. Labels and descriptions come from ElevenLabs, nothing is invented.
 */
export interface VoiceOption {
  id: string;
  provider: "elevenlabs";
  speaker: string; // ElevenLabs voice id
  languages: string[];
  label: string;
  gender?: "male" | "female" | "neutral";
  /** Where this voice fits, from ElevenLabs' own labels and description. */
  useCases?: string;
  tone?: string;
  /** Profiled voices are shown first; the rest sit under "More voices". */
  profiled: boolean;
  /** Our pick for product demos (ids in ELEVENLABS_RECOMMENDED, comma separated, in order). */
  recommended?: boolean;
}

interface ApiVoice { voice_id: string; name: string; category?: string; description?: string | null; labels?: Record<string, string>; verified_languages?: { language: string }[] }

let cache: { t: number; list: VoiceOption[] } | null = null;
const recommendedIds = () => (process.env.ELEVENLABS_RECOMMENDED || "").split(",").map((s) => s.trim()).filter(Boolean);
/** Cut at a word boundary, with an ellipsis, so a description never ends mid-word. */
const short = (t: string, n: number) => (t.length <= n ? t : t.slice(0, n).replace(/\s+\S*$/, "").replace(/[\s.,;:-]+$/, "") + "…");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function toOption(v: ApiVoice, rec: string[]): VoiceOption {
  const L = v.labels ?? {}, g = (L.gender || "").toLowerCase();
  const parts = [L.use_case && cap(L.use_case.replace(/_/g, " ")), L.accent && `${cap(L.accent)} accent`, v.description?.trim()].filter(Boolean) as string[];
  return {
    id: `el:${v.voice_id}`, provider: "elevenlabs", speaker: v.voice_id,
    languages: (v.verified_languages ?? []).map((x) => x.language),
    label: v.name.split(/\s[-–]\s/)[0].trim(),
    gender: g === "male" || g === "female" || g === "neutral" ? g : undefined,
    useCases: parts.length ? short(parts.join(". "), 130) : undefined,
    tone: L.descriptive ? cap(L.descriptive.replace(/_/g, " ")) : undefined,
    profiled: parts.length > 0 && !/character|animation|comic/i.test(L.use_case || ""),
    recommended: rec.includes(v.voice_id) || undefined,
  };
}

export async function listVoices(): Promise<VoiceOption[]> {
  if (cache && Date.now() - cache.t < 600_000) return cache.list;
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error("ELEVENLABS_API_KEY missing");
  const res = await fetch("https://api.elevenlabs.io/v1/voices?show_legacy=false", { headers: { "xi-api-key": key } });
  if (!res.ok) throw new Error(`ElevenLabs voices HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const rec = recommendedIds();
  const list = ((await res.json()) as { voices: ApiVoice[] }).voices.map((v) => toOption(v, rec)).sort((a, b) => {
    const ra = rec.indexOf(a.speaker), rb = rec.indexOf(b.speaker);
    if (ra >= 0 || rb >= 0) return (ra < 0 ? 999 : ra) - (rb < 0 ? 999 : rb);
    return Number(b.profiled) - Number(a.profiled) || a.label.localeCompare(b.label);
  });
  cache = { t: Date.now(), list };
  return list;
}

/** Find a voice by id. A voice saved from the old provider (or one since removed) falls back to the first recommended voice. */
export async function findVoice(id: string): Promise<VoiceOption> {
  const list = await listVoices();
  const v = list.find((x) => x.id === id || x.speaker === id) ?? list.find((x) => x.recommended) ?? list[0];
  if (!v) throw new Error("No voices available. Add a voice in ElevenLabs.");
  return v;
}
