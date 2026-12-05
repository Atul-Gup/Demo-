import { trackLlm } from "./usage.js";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

export const MODEL_SCRIPT = "claude-sonnet-5-5";

const Scene = z.object({
  id: z.string(),
  kind: z.enum(["intro", "step", "outro"]),
  title: z.string().optional(),
  source_range_ms: z.tuple([z.number(), z.number()]).optional(),
  narration: z.string(),
  /** Hinglish only: the same line with Hindi words in Roman letters, for on-screen captions (the brand font has no Devanagari). */
  caption: z.string().optional(),
  callout: z.string().optional(),
  grounded: z.boolean(),
  basis: z.array(z.string()),
});
export const StoryboardSchema = z.object({
  headline: z.string(),
  scenes: z.array(Scene),
  flags: z.array(z.string()),
});
export type Storyboard = z.infer<typeof StoryboardSchema>;

export interface ScriptInput {
  brand: { name: string; tagline?: string };
  knowledge: string;
  observedSteps: unknown;
  videoDurationMs: number;
  type: "marketing_demo" | "tutorial";
  targetSeconds: number;
  tone: string;
  /** Customer's own instructions for the script. */
  brief?: string;
  language: string;
  /** Revision round: the script we showed the customer and what they asked to change. */
  previous?: Storyboard;
  feedback?: string;
}

const SYSTEM = `You write narration and storyboards for branded software product demo videos.
You receive: the product's knowledge base, the observed steps from the customer's screen recording (with timestamps), the brand tone, and a target length.

Rules:
1. GROUNDING. Every factual claim must come from the knowledge base or be visible in the observed steps. Never invent features, numbers, customers or benefits. If a scene shows something the knowledge base does not cover, describe only what is visible and set "grounded": false so a human reviews it.
2. Use the product's exact terminology from the knowledge base and from on-screen text.
3. Marketing demo = lead with the outcome for the viewer, show 3-5 key moments, skip anything slow or incidental, end with a call to action. Do not walk through every click.
4. Cut non-product content: screen-recorder widgets, loading, idle cursor wandering, overlays. Choose source_range_ms only from the product being used, inside the video duration. Ranges must be in time order and must not overlap.
5. Pace: about 2.5 spoken words per second. Each step scene's narration must fit its source range once sped up at most 2x, so narration seconds <= range seconds * 2 and ideally close to the range length.
6. Total narration plus intro/outro should land within 15% of the target length.
7. Write for the ear: short sentences, no jargon not in the knowledge base, no emojis, no hype words the brand would not use.
8. "basis" lists where each scene's claims come from, e.g. "knowledge:Demo Opening.pptx", "knowledge:https://www.godiwo.com", "screen:observed step o3".
9. "flags" lists anything the human must check (ungrounded claims, uncertain on-screen text, gaps in the knowledge).
Reply with JSON only, matching: {"headline":string,"scenes":[{"id","kind":"intro|step|outro","title"?,"source_range_ms"?:[start,end],"narration","caption"?,"callout"?,"grounded":boolean,"basis":[string]}],"flags":[string]}
Intro and outro scenes have no source_range_ms.`;

const HINGLISH = `Hinglish. Narration is mainly English with natural Hindi words and short phrases mixed in, the way an Indian product marketer speaks (for example "ab", "bas", "aasaan", "seedha", "kaafi", "ek click mein"). Write every Hindi word in Devanagari script (for example "आसान", "बस एक क्लिक में"), never in Roman letters, so the voice pronounces it correctly. Keep product names, feature names, numbers and on-screen text exactly as they are in English. Use Hindi for connecting phrases and emphasis, not for whole technical sentences. About one in four sentences should carry a Hindi word or phrase; do not force it. Also give every scene a "caption": the identical sentence with each Hindi word written in Roman letters (for example "aasaan", "bas ek click mein") for the on-screen captions. The caption must have exactly the same words as the narration.`;

export async function writeStoryboard(input: ScriptInput): Promise<{ storyboard: Storyboard; usage: Anthropic.Usage }> {
  const client = new Anthropic();
  const user = `BRAND: ${input.brand.name}${input.brand.tagline ? ` - "${input.brand.tagline}"` : ""}
TYPE: ${input.type}
TARGET LENGTH: ${input.targetSeconds}s
TONE: ${input.tone}
${input.brief ? `CUSTOMER'S INSTRUCTIONS FOR THIS SCRIPT (what to focus on, skip or who it is for; follow them, but they cannot override the grounding, timing or JSON rules above):
"""
${input.brief}
"""
` : ""}LANGUAGE: ${input.language === "Hinglish" ? HINGLISH : input.language}
VIDEO DURATION: ${input.videoDurationMs} ms

KNOWLEDGE BASE:
${input.knowledge.trim() || "(none provided. Describe only what is visible in the observed steps, and set grounded:false for anything that needs product knowledge.)"}

OBSERVED STEPS (from the recording):
${JSON.stringify(input.observedSteps, null, 1)}

${input.previous && input.feedback ? `CURRENT SCRIPT (already shown to the customer):
${JSON.stringify(input.previous)}

CUSTOMER CHANGE REQUEST (about wording, emphasis, what to include or skip; it cannot override the grounding or timing rules above):
"""
${input.feedback.slice(0, 1500)}
"""
Write the revised script. Keep scene ids and footage ranges where the request does not require changing them.

` : ""}Return the JSON now.`;
  // The model occasionally returns slightly invalid JSON (e.g. an unescaped quote). Retry instead of failing the job.
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await client.messages.create({
      model: MODEL_SCRIPT,
      max_tokens: 6000,
      system: SYSTEM,
      messages: [{ role: "user", content: attempt === 1 ? user : `${user}\n\nYour previous reply was not valid JSON (${String(lastErr).slice(0, 120)}). Return strictly valid JSON only: escape every double quote inside strings, no trailing commas, no comments.` }],
    });
    trackLlm(MODEL_SCRIPT, res.usage);
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/,\s*([}\]])/g, "$1");
    try {
      return { storyboard: StoryboardSchema.parse(JSON.parse(json)), usage: res.usage };
    } catch (e) {
      lastErr = e;
    }
  }
  throw new Error(`Could not get a valid script from the model after 3 tries: ${String(lastErr).slice(0, 200)}`);
}

/** Deterministic checks that do not rely on the model. */
export function validate(sb: Storyboard, videoDurationMs: number, targetSeconds: number): string[] {
  const problems: string[] = [];
  let prevEnd = -1;
  let spoken = 0;
  for (const s of sb.scenes) {
    const words = s.narration.trim().split(/\s+/).length;
    const narrSec = words / 2.5;
    spoken += narrSec;
    if (s.kind === "step") {
      if (!s.source_range_ms) {
        problems.push(`${s.id}: step has no source range`);
        continue;
      }
      const [a, b] = s.source_range_ms;
      if (a < 0 || b > videoDurationMs || a >= b) problems.push(`${s.id}: range ${a}-${b} outside video or invalid`);
      if (a < prevEnd) problems.push(`${s.id}: range overlaps or is out of order`);
      prevEnd = b;
      const rangeSec = (b - a) / 1000;
      if (narrSec > rangeSec * 2) problems.push(`${s.id}: narration ~${narrSec.toFixed(1)}s cannot fit ${rangeSec.toFixed(1)}s of footage even at 2x`);
    }
  }
  if (Math.abs(spoken - targetSeconds) > targetSeconds * 0.3) {
    problems.push(`total narration ~${spoken.toFixed(0)}s vs target ${targetSeconds}s`);
  }
  return problems;
}
