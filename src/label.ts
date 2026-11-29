import Anthropic from "@anthropic-ai/sdk";
import { readFileSync } from "node:fs";
import { z } from "zod";
import type { SampledFrame } from "./sample.js";
import { trackLlm } from "./usage.js";

export const MODEL_VISION = "claude-haiku-5-5";

const StepSchema = z.object({
  frame_start: z.number(),
  frame_end: z.number(),
  screen: z.string(),
  action: z.string(),
  ui_elements: z.array(z.string()),
});
const ResultSchema = z.object({ steps: z.array(StepSchema) });
export type ObservedStep = z.infer<typeof StepSchema> & { t_start_ms: number; t_end_ms: number };

const SYSTEM = `You analyze frames sampled from a software screen recording, in time order.
Group consecutive frames into distinct user steps. For each step give:
- frame_start, frame_end: the frame numbers (as labelled) it covers
- screen: the name of the page/screen shown
- action: what the user does, one short sentence in plain language
- ui_elements: names of the buttons/fields/menus involved, using the exact on-screen text where legible
Only describe what is visible. If text is unreadable, say so rather than guessing.
Reply with JSON only: {"steps":[...]}`;

export interface LabelResult {
  steps: ObservedStep[];
  usage: { input_tokens: number; output_tokens: number };
}

export async function labelFrames(frames: SampledFrame[]): Promise<LabelResult> {
  const client = new Anthropic();
  const content: Anthropic.ContentBlockParam[] = [];
  for (const f of frames) {
    content.push({ type: "text", text: `Frame ${f.index} (t=${(f.t_ms / 1000).toFixed(0)}s)` });
    content.push({
      type: "image",
      source: { type: "base64", media_type: "image/jpeg", data: readFileSync(f.file).toString("base64") },
    });
  }
  content.push({ type: "text", text: "Return the JSON now." });

  const res = await client.messages.create({
    model: MODEL_VISION,
    max_tokens: 4000,
    system: SYSTEM,
    messages: [{ role: "user", content }],
  });
  trackLlm(MODEL_VISION, res.usage);
  const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = ResultSchema.parse(JSON.parse(json));
  const steps = parsed.steps.map((s) => ({
    ...s,
    t_start_ms: frames[Math.min(s.frame_start, frames.length - 1)].t_ms,
    t_end_ms: frames[Math.min(s.frame_end, frames.length - 1)].t_ms,
  }));
  return { steps, usage: res.usage };
}
