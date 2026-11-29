import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { extname, join } from "node:path";
import JSZip from "jszip";
import { domainsIn, fetchPublic, urlsIn } from "./site.js";

/**
 * Knowledge sources, any mix of:
 *  - text / markdown / csv / json files
 *  - .pptx and .docx (text extracted)
 *  - .pdf and images (passed to Claude natively as blocks, not parsed here)
 *  - URLs listed in knowledge/sources.json
 *  - free-text notes listed in knowledge/sources.json
 */
export interface KnowledgeDoc {
  source: string;
  kind: "text" | "pdf" | "image";
  text?: string;
  file?: string;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

async function officeText(file: string, ext: string): Promise<string> {
  const zip = await JSZip.loadAsync(readFileSync(file));
  if (ext === ".pptx") {
    const slides = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));
    const out: string[] = [];
    for (const n of slides) {
      const xml = await zip.files[n].async("string");
      const paras = xml.split(/<\/a:p>/).map((p) => [...p.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decode(m[1])).join(""));
      out.push(`## Slide ${n.match(/\d+/)![0]}\n` + paras.filter(Boolean).join("\n"));
    }
    return out.join("\n\n");
  }
  const xml = await zip.files["word/document.xml"].async("string");
  return xml
    .split(/<\/w:p>/)
    .map((p) => [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map((m) => decode(m[1])).join(""))
    .filter(Boolean)
    .join("\n");
}

async function urlText(url: string): Promise<string> {
  const html = (await fetchPublic(url)).body.toString("utf8");
  return decode(
    html
      .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<\/(p|div|h\d|li|section|br)>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+/g, " ")
      .replace(/\n\s*\n+/g, "\n"),
  ).trim();
}

/**
 * `website` is the company website from the brand kit: it is always read, so the script knows what the company does
 * even when the customer only uploaded slides. Web addresses written inside the customer's own files are read too (up to 3).
 */
export async function loadKnowledge(dir: string, website?: string): Promise<KnowledgeDoc[]> {
  const docs: KnowledgeDoc[] = [];
  for (const name of readdirSync(dir)) {
    const file = join(dir, name);
    if (!statSync(file).isFile() || name === "sources.json") continue;
    const ext = extname(name).toLowerCase();
    if ([".txt", ".md", ".csv", ".json"].includes(ext)) docs.push({ source: name, kind: "text", text: readFileSync(file, "utf8") });
    else if ([".pptx", ".docx"].includes(ext)) docs.push({ source: name, kind: "text", text: await officeText(file, ext) });
    else if (ext === ".pdf") docs.push({ source: name, kind: "pdf", file });
    else if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) docs.push({ source: name, kind: "image", file });
  }
  const sp = join(dir, "sources.json");
  if (existsSync(sp)) {
    const s = JSON.parse(readFileSync(sp, "utf8")) as { urls?: string[]; notes?: string[] };
    for (const u of s.urls ?? []) {
      try {
        docs.push({ source: u, kind: "text", text: (await urlText(u)).slice(0, 20000) });
      } catch (e) {
        console.warn("skipped url:", e instanceof Error ? e.message : e);
      }
    }
    if (s.notes?.length) docs.push({ source: "notes", kind: "text", text: s.notes.join("\n") });
  }
  // Websites that are not listed yet: the brand website first, then addresses found in the customer's own documents.
  const key = (u: string) => { try { const x = new URL(u); return x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/$/, ""); } catch { return u; } };
  const listed = new Set(docs.filter((d) => /^https?:/.test(d.source)).map((d) => key(d.source.replace(/ \(.*$/, ""))));
  const text = docs.map((d) => d.text ?? "").join("\n");
  const auto = [...(website && /^https?:\/\//i.test(website) ? [website] : []), ...urlsIn(text), ...domainsIn(text)];
  let added = 0;
  for (const u of auto) {
    if (listed.has(key(u)) || (added >= 3 && u !== website)) continue;
    listed.add(key(u));
    try {
      const t = (await urlText(u)).slice(0, 20000);
      if (t.length > 200) { docs.push({ source: `${u} (website)`, kind: "text", text: t }); if (u !== website) added++; }
    } catch (e) { console.warn("skipped website:", e instanceof Error ? e.message : e); }
  }
  return docs;
}
