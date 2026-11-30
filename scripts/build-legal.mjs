// Builds web/privacy.html, web/terms.html, web/support.html.
//   LEGAL_NAME="Acme Ltd" SUPPORT_EMAIL="help@demoji.app" node scripts/build-legal.mjs
// Without the two values the pages carry visible [PLACEHOLDER] markers and the script exits 1,
// so a page with placeholders is never deployed by accident (use --allow-placeholders to preview).
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const LEGAL = process.env.LEGAL_NAME || "[LEGAL NAME]";
const EMAIL = process.env.SUPPORT_EMAIL || "[SUPPORT EMAIL]";
const UPDATED = process.env.LEGAL_DATE || new Date().toISOString().slice(0, 10);
const placeholders = LEGAL.startsWith("[") || EMAIL.startsWith("[");
const web = join(dirname(fileURLToPath(import.meta.url)), "..", "web");

const page = (title, body) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Demoji</title><meta name="robots" content="index,follow">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%236366F1'/%3E%3Cpath d='M12 9.5v13l11-6.5z' fill='%23fff'/%3E%3C/svg%3E">
<style>
  body{margin:0;background:#FAF8FF;color:#1E1B3A;font:16px/1.65 "Plus Jakarta Sans",system-ui,sans-serif}
  main{max-width:720px;margin:0 auto;padding:40px 22px 64px}
  a{color:#4F46E5} h1{font-size:30px;margin:.2em 0 .1em} h2{font-size:19px;margin:1.8em 0 .3em}
  .top{display:flex;gap:18px;align-items:center;margin-bottom:28px;font-weight:700}
  .top a{text-decoration:none} .muted{color:#6B6890;font-size:14px}
  ul{padding-left:1.2em} footer{margin-top:48px;font-size:14px;color:#6B6890}
</style></head><body><main>
<div class="top"><a href="/">← Demoji</a></div>
<h1>${title}</h1><p class="muted">Last updated ${UPDATED}</p>
${body}
<footer><a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/support">Support</a> · ${LEGAL}</footer>
</main></body></html>
`;

const privacy = page("Privacy Policy", `
<p>Demoji ("we") is run by ${LEGAL}. Demoji turns a screen recording, your brand kit and product notes into a narrated demo video. This page explains what we collect and who handles it. Questions: <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>
<h2>What we collect</h2>
<ul>
<li><b>Account:</b> your email address and name from the sign-in provider (email or Google).</li>
<li><b>Your content:</b> screen recordings, logos and images, brand colours, product notes and documents you upload, the scripts we generate, and the videos we render.</li>
<li><b>Usage:</b> counts of analyses, scripts and renders (to enforce fair-use limits) and basic server logs such as IP address and request time.</li>
</ul>
<p>We do not sell your data and we do not use your content to train AI models ourselves.</p>
<h2>Who processes it</h2>
<p>We use trusted service providers who handle data only to run Demoji for you:</p>
<ul>
<li><b>Sign-in and account service</b> - checks who you are.</li>
<li><b>Cloud hosting and storage</b> - runs the server and stores your projects and videos.</li>
<li><b>Website delivery service</b> - serves this website.</li>
<li><b>AI analysis and writing providers</b> - read frames and text from your recording and notes to understand the product and write the script.</li>
<li><b>Voice generation provider</b> - turns the script into narration audio.</li>
</ul>
<p>Content is sent to the AI and voice providers only when you ask us to analyse, write or render. Ask us at <a href="mailto:${EMAIL}">${EMAIL}</a> for the current list of providers.</p>
<h2>Where your data is processed</h2>
<p>Your data may be stored and processed outside your country, including in the United States and India. We rely on our providers' contractual safeguards for these transfers.</p>
<h2>How long we keep it</h2>
<p>Your projects and videos stay until you delete them. You can delete a project in the app, or email us and we will delete your account data.</p>
<h2>Your choices</h2>
<p>You can ask for a copy of your data, a correction, or deletion at any time by emailing <a href="mailto:${EMAIL}">${EMAIL}</a>. Share links you create are public to anyone who has the link until you turn them off.</p>
<h2>Security</h2>
<p>Traffic is encrypted in transit, each customer's projects are separated from other customers, and access requires sign-in. No system is perfectly secure; tell us promptly if you believe your account was misused.</p>
<h2>Changes</h2>
<p>If we change this policy we will update the date above.</p>`);

const terms = page("Terms of Service", `
<p>These terms govern your use of Demoji, provided by ${LEGAL}. By using Demoji you agree to them.</p>
<h2>Your account</h2>
<p>You must be 18 or older to use Demoji. Keep your sign-in secure. You are responsible for activity on your account and for being allowed to use the content you upload.</p>
<h2>Your content</h2>
<p>You keep ownership of your recordings, brand assets and videos. You give us permission to store and process them, including by the services listed in the <a href="/privacy">Privacy Policy</a>, only to provide Demoji to you. Do not upload content you have no right to use, or anything unlawful, harmful or infringing.</p>
<h2>Fair use and limits</h2>
<p>To keep the service reliable and affordable we limit upload sizes, storage per customer and the number of analyses, scripts and renders per day. We may change these limits and may suspend accounts that abuse the service.</p>
<h2>AI-generated output</h2>
<p>Scripts, narration and videos are produced with AI and can contain mistakes. Review every video before you publish it. You are responsible for how you use it.</p>
<h2>Availability</h2>
<p>Demoji is provided "as is" without a promise of uninterrupted service. Export videos you care about; we do not guarantee storage forever.</p>
<h2>Liability</h2>
<p>To the extent the law allows, ${LEGAL} is not liable for indirect or consequential loss, and our total liability is limited to the amount you paid us in the last 12 months.</p>
<h2>Ending use</h2>
<p>You can stop using Demoji at any time and ask us to delete your data. We may suspend or end access for breaking these terms.</p>
<h2>Contact</h2>
<p><a href="mailto:${EMAIL}">${EMAIL}</a></p>`);

const support = page("Support", `
<p>Need help with Demoji? Email <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a> and include:</p>
<ul><li>the email you sign in with</li><li>the project name</li><li>what you expected and what happened (a screenshot helps)</li></ul>
<h2>Common questions</h2>
<p><b>My upload was rejected.</b> Recordings up to 300 MB, logos/images up to 15 MB and notes up to 25 MB are accepted, and each account has a storage allowance. Delete old projects to free space.</p>
<p><b>I hit a daily limit.</b> Analyses, scripts and renders are limited per day. The counter resets the next day.</p>
<p><b>Delete my data.</b> Delete projects in the app, or email us to remove your account data.</p>`);

writeFileSync(join(web, "privacy.html"), privacy);
writeFileSync(join(web, "terms.html"), terms);
writeFileSync(join(web, "support.html"), support);
console.log(`Wrote privacy, terms, support in web/${placeholders ? "  (WITH PLACEHOLDERS)" : ""}`);
if (placeholders && !process.argv.includes("--allow-placeholders")) { console.error("Set LEGAL_NAME and SUPPORT_EMAIL before deploying."); process.exit(1); }
