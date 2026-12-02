import { mkdirSync, writeFileSync } from "node:fs";
import { BG_STYLES, previewBackground, makeCard, resolveBrandInfo } from "../src/backgrounds.js";

const out = process.argv[2] ?? "tpl-out";
mkdirSync(out, { recursive: true });
const proj = "projects/diwo";
for (const s of BG_STYLES) {
  const scene = await previewBackground(proj, "Analytics", s.id, out, { label: "Create a learning pathway" });
  writeFileSync(`${out}/${s.id}_scene.png`, scene);
  const info = await resolveBrandInfo(proj, out);
  await makeCard(s.id, info, "A quick tour of the analytics dashboard", info.tagline, `${out}/${s.id}_card.png`, out);
  await makeCard(s.id, { ...info, logo: "" }, "Book a demo today", "godiwo.com", `${out}/${s.id}_card_nologo.png`, out);
  const long = await previewBackground(proj, "Analytics", s.id, out, { label: "Review every learner's progress across all teams" });
  writeFileSync(`${out}/${s.id}_scene_long.png`, long);
  console.log("ok", s.id);
}
