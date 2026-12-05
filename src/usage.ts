import { AsyncLocalStorage } from "node:async_hooks";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

// A per-video ledger of everything that costs money: every Claude call (tokens) and every voice request (characters).
// Jobs run inside withLedger(); the call sites only need to call trackLlm / trackTts.
interface Ctx { file: string; step: string }
const als = new AsyncLocalStorage<Ctx>();
export const withLedger = <T>(file: string, step: string, fn: () => Promise<T>): Promise<T> => als.run({ file, step }, fn);

export interface Entry { t: number; step: string; kind: "llm" | "tts"; model: string; input?: number; output?: number; cacheRead?: number; cacheWrite?: number; chars?: number }

const read = (f: string): Entry[] => { try { return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Entry[]) : []; } catch { return []; } };
const add = (e: Omit<Entry, "t" | "step">) => {
  const c = als.getStore();
  if (!c) return; // not inside a video job (for example a voice preview): not part of any video's cost
  writeFileSync(c.file, JSON.stringify([...read(c.file), { t: Date.now(), step: c.step, ...e }], null, 1));
};

export const trackLlm = (model: string, u: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null }) =>
  add({ kind: "llm", model, input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 });
export const trackTts = (model: string, chars: number) => add({ kind: "tts", model, chars });

// Prices as published (USD per 1M tokens): Claude Haiku 5.5 and Sonnet 5.5 (Anthropic, checked 2026-11-30), ElevenLabs (see below).
// Haiku 5.5 charges $0.50 / $2.50 for prompts above 100K tokens.
const PRICE: Record<string, { inp: number; out: number; read: number; write: number; bigInp?: number; bigOut?: number }> = {
  "claude-haiku-5-5": { inp: 0.1, out: 0.5, read: 0.01, write: 0.125, bigInp: 0.5, bigOut: 2.5 },
  "claude-sonnet-5-5": { inp: 2, out: 10, read: 0.1, write: 2.5 },
};
// ElevenLabs bills credits per character on a monthly plan; the effective USD per 1,000 characters depends on the plan (set ELEVENLABS_USD_PER_1K_CHARS; 0.22 is an assumed Creator-plan rate, to be checked against the invoice).
const ELEVEN_USD_PER_1K_CHARS = Number(process.env.ELEVENLABS_USD_PER_1K_CHARS) || 0.22;
const USD_INR = Number(process.env.USD_INR) || 90; // assumed exchange rate, set USD_INR to change it

export function summarize(file: string) {
  const rows = read(file);
  const steps: Record<string, { calls: number; input: number; output: number; chars: number; usd: number; inr: number }> = {};
  let usd = 0, inr = 0;
  for (const e of rows) {
    const s = (steps[e.step] ??= { calls: 0, input: 0, output: 0, chars: 0, usd: 0, inr: 0 });
    s.calls++;
    if (e.kind === "llm") {
      const p = PRICE[e.model], big = !!p?.bigInp && (e.input ?? 0) > 100_000;
      const cost = p ? (((e.input ?? 0) * (big ? p.bigInp! : p.inp) + (e.output ?? 0) * (big ? p.bigOut! : p.out) + (e.cacheRead ?? 0) * p.read + (e.cacheWrite ?? 0) * p.write) / 1e6) : 0;
      s.input += (e.input ?? 0) + (e.cacheRead ?? 0) + (e.cacheWrite ?? 0); s.output += e.output ?? 0; s.usd += cost; usd += cost;
    } else {
      const cost = ((e.chars ?? 0) / 1000) * ELEVEN_USD_PER_1K_CHARS * USD_INR;
      s.chars += e.chars ?? 0; s.inr += cost; inr += cost;
    }
  }
  return { steps, calls: rows.length, usd, inr, usdInr: USD_INR, totalInr: inr + usd * USD_INR, totalUsd: usd + inr / USD_INR, entries: rows };
}
