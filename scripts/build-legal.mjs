// Builds web/privacy.html, web/terms.html, web/support.html, web/faq.html.
//   LEGAL_NAME="Acme Ltd" SUPPORT_EMAIL="help@demoripple.app" node scripts/build-legal.mjs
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

const META = {
  "Privacy Policy": ["/privacy", "How Demoripple collects, uses and protects your data, which AI and voice providers process it, how long we keep it, and how to ask us to delete it."],
  "Terms of Service": ["/terms", "The terms for using Demoripple: the free trial and paid plan, monthly billing and cancellation, no refunds, acceptable use and what you own."],
  "Support": ["/support", "Get help with Demoripple. Email our support team, see what to include so we can fix your problem quickly, and find answers to common questions."],
  "Frequently asked questions": ["/faq", "Answers about Demoripple: how a screen recording becomes a branded demo video, what it costs, the free trial, product knowledge, limits, privacy and support."],
};
const SITE = "https://demoripple.app";
const page = (title, body, extra = "") => { const [path, desc] = META[title]; return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-T6BQDCBZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} · Demoripple</title><meta name="description" content="${desc}"><link rel="canonical" href="${SITE}${path}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="Demoripple"><meta property="og:title" content="${title} · Demoripple"><meta property="og:description" content="${desc}"><meta property="og:url" content="${SITE}${path}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">${extra}
<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="apple-touch-icon" href="/icon-180.png"><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%230B3B45'/%3E%3Ccircle cx='16' cy='16' r='14.5' fill='none' stroke='%237FD3D3' stroke-opacity='.5' stroke-width='1.5'/%3E%3Ccircle cx='16' cy='16' r='10.5' fill='none' stroke='%237FD3D3' stroke-opacity='.8' stroke-width='2'/%3E%3Ccircle cx='16' cy='16' r='6.5' fill='%237FD3D3'/%3E%3Cpath d='M14.2 13.2 L19 16 L14.2 18.8 Z' fill='%230B3B45'/%3E%3C/svg%3E">
<style>
  body{margin:0;background:#EEF7F7;color:#0B3B45;font:16px/1.65 "Plus Jakarta Sans",system-ui,sans-serif}
  main{max-width:720px;margin:0 auto;padding:40px 22px 64px}
  a{color:#0B6670} h1{font-size:30px;margin:.2em 0 .1em} h2{font-size:19px;margin:1.8em 0 .3em}
  .top{display:flex;gap:18px;align-items:center;margin-bottom:28px;font-weight:700}
  .top a{text-decoration:none} .muted{color:#4B7380;font-size:14px}
  ul{padding-left:1.2em} footer{margin-top:48px;font-size:14px;color:#4B7380}
</style></head><body><main>
<div class="top"><a href="/">← Demoripple</a><a href="/app#/signin" style="margin-left:auto;padding:12px 6px">Sign in</a><a href="/app#/signup" style="background:#FF7A59;color:#0B3B45;padding:10px 16px;border-radius:12px;font-weight:800">Get started</a></div>
<h1>${title}</h1><p class="muted">Last updated ${UPDATED}</p>
${body}
<footer><a href="/about">About</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/faq">FAQ</a> · <a href="/support">Support</a> · ${LEGAL}</footer>
</main></body></html>
`; };

const privacy = page("Privacy Policy", `
<p>Demoripple ("we") is run by ${LEGAL}. Demoripple turns a screen recording, your brand kit and product notes into a narrated demo video. This page explains what we collect and who handles it. Questions: <a href="mailto:${EMAIL}">${EMAIL}</a>.</p>
<h2>What we collect</h2>
<ul>
<li><b>Account:</b> your email address and name from the sign-in provider (email or Google).</li>
<li><b>Your content:</b> screen recordings, logos and images, brand colours, product notes and documents you upload, the scripts we generate, and the videos we render.</li>
<li><b>Usage:</b> counts of analyses, scripts and renders (to enforce fair-use limits) and basic server logs such as IP address and request time.</li>
</ul>
<p>We do not sell your data and we do not use your content to train AI models ourselves.</p>
<h2>Who processes it</h2>
<p>We use trusted service providers who handle data only to run Demoripple for you:</p>
<ul>
<li><b>Sign-in and account service</b> - checks who you are.</li>
<li><b>Cloud hosting and storage</b> - runs the server and stores your projects and videos.</li>
<li><b>Website delivery service</b> - serves this website.</li>
<li><b>AI analysis and writing providers</b> - read frames and text from your recording and notes to understand the product and write the script.</li>
<li><b>Payment provider</b> - processes your subscription payments. We never see or store your full card details.</li>
<li><b>Voice generation provider</b> - turns the script into narration audio.</li>
<li><b>Website analytics</b> - Google Tag Manager and Google Analytics measure which pages visitors view on our public website, and use cookies to do so. They are not loaded inside your account area.</li>
</ul>
<p>Content is sent to the AI and voice providers only when you ask us to analyse, write or render. Ask us at <a href="mailto:${EMAIL}">${EMAIL}</a> for the current list of providers.</p>
<h2>Where your data is processed</h2>
<p>Your data may be stored and processed outside your country, including in the United States and India. We rely on our providers' contractual safeguards for these transfers.</p>
<h2>How long we keep it</h2>
<p>Your projects and videos stay until you ask us to delete them. Email us and we will delete your projects, or your whole account, within a reasonable time.</p>
<h2>Your choices</h2>
<p>You can ask for a copy of your data, a correction, or deletion at any time by emailing <a href="mailto:${EMAIL}">${EMAIL}</a>. Share links you create are public to anyone who has the link until you turn them off.</p>
<h2>Security</h2>
<p>Traffic is encrypted in transit, each customer's projects are separated from other customers, and access requires sign-in. No system is perfectly secure; tell us promptly if you believe your account was misused.</p>
<h2>Changes</h2>
<p>If we change this policy we will update the date above.</p>`);

const terms = page("Terms of Service", `
<p>These terms govern your use of Demoripple, provided by ${LEGAL}. By using Demoripple you agree to them.</p>
<h2>Your account</h2>
<p>You must be 18 or older to use Demoripple. Keep your sign-in secure. You are responsible for activity on your account and for being allowed to use the content you upload.</p>
<h2>Your content</h2>
<p>You keep ownership of your recordings, brand assets and videos. You give us permission to store and process them, including by the services listed in the <a href="/privacy">Privacy Policy</a>, only to provide Demoripple to you. Do not upload content you have no right to use, or anything unlawful, harmful or infringing.</p>
<h2>Fair use and limits</h2>
<p>To keep the service reliable and affordable we limit upload sizes, storage per customer and the number of analyses, scripts and renders per day. We may change these limits and may suspend accounts that abuse the service.</p>
<h2>Plans, billing and refunds</h2>
<p>New accounts get a free trial of one finished video (up to about two minutes) for 7 days, written from your screen recording alone. Adding product knowledge (documents, links and notes) is part of the paid plan. After the trial you need a paid plan: Starter gives 10 minutes of finished video each month and Pro gives 45 minutes, billed monthly in INR or USD through our payment provider. Unused minutes do not roll over. The plan renews automatically until you cancel.</p>
<p><b>Cancelling:</b> you can cancel any time on the Billing page. Your plan stays active until the end of the period you paid for and does not renew.</p>
<p><b>No refunds:</b> all payments are final and not refundable, including for partly used months and unused minutes. You can cancel any time to stop future renewals; your plan then stays active until the end of the period you paid for. Try the free trial first to make sure Demoripple fits you. If you were charged in error, for example twice for the same period, contact us and we will correct it.</p>
<h2>AI-generated output</h2>
<p>Scripts, narration and videos are produced with AI and can contain mistakes. Review every video before you publish it. You are responsible for how you use it.</p>
<h2>Availability</h2>
<p>Demoripple is provided "as is" without a promise of uninterrupted service. Export videos you care about; we do not guarantee storage forever.</p>
<h2>Liability</h2>
<p>To the extent the law allows, ${LEGAL} is not liable for indirect or consequential loss, and our total liability is limited to the amount you paid us in the last 12 months.</p>
<h2>Ending use</h2>
<p>You can stop using Demoripple at any time and ask us to delete your data. We may suspend or end access for breaking these terms.</p>
<h2>Contact</h2>
<p><a href="mailto:${EMAIL}">${EMAIL}</a></p>`);

const support = page("Support", `
<p>Need help with Demoripple? Email <a href="mailto:${EMAIL}"><b>${EMAIL}</b></a> and include:</p>
<ul><li>the email you sign in with</li><li>the project name</li><li>what you expected and what happened (a screenshot helps)</li></ul>
<h2>Common questions</h2>
<p><b>My upload was rejected.</b> Recordings up to 300 MB, logos/images up to 15 MB and notes up to 25 MB are accepted, and each account has a storage allowance. Email us if you need space freed.</p>
<p><b>I hit a daily limit.</b> Analyses, scripts and renders are limited per day. The counter resets the next day.</p>
<p><b>Delete my data.</b> Email us and we will delete your projects or your account data.</p>`);

const faq = page("Frequently asked questions", `
<h2>What is Demoripple?</h2>
<p>Demoripple turns a screen recording of your product, plus your logo, colours and a few notes, into a polished demo video with a written script and a spoken narration.</p>
<h2>How does it work?</h2>
<p>1) Set up your brand kit and add product notes. 2) Record your screen in the app, or upload a recording. 3) Demoripple watches the recording and writes a script. 4) You read and edit the script. 5) Demoripple adds the narration, your branding and a template, and renders the video.</p>
<h2>Do I approve the script before it is voiced?</h2>
<p>Yes. Nothing is voiced or rendered until you approve the script.</p>
<h2>Do I need to install anything?</h2>
<p>No. Demoripple runs in your browser. Screen recording works in desktop browsers; phone browsers cannot record the screen, but you can upload a recording made on your phone.</p>
<h2>How much does it cost?</h2>
<p>You get a free trial of one finished video, written from your screen recording alone. The trial lasts 7 days. Product knowledge (your documents, links and notes) is part of the paid plan. After the trial, there are two plans: Starter at ₹499 per month for 10 minutes of finished video, and Pro at ₹1,499 per month for 45 minutes and teammate invites (US dollar pricing is coming soon). Unused minutes do not roll over, and you can cancel any time. Payments are not refundable; see the <a href="/terms">Terms</a>.</p>
<h2>Is Demoripple free? How do I get in?</h2>
<p>Create a free account at demoripple.app with your email or Google. Your first video is free and needs no card.</p>
<h2>What are the limits?</h2>
<p>Recordings up to 300 MB, logos and images up to 15 MB, and notes up to 25 MB. Each account has a storage allowance and daily limits on analyses, scripts and renders. If you reach one, you will see a clear message and can try again the next day.</p>
<h2>How long does a video take?</h2>
<p>Analysis, script writing and rendering each run in the background and usually take a few minutes. You can leave the page and come back; your project keeps its progress.</p>
<h2>Can I change how the video looks?</h2>
<p>Yes. Choose from six templates, set your logo, colours and highlight colour in the brand kit, and pick the narration voice.</p>
<h2>Is the narration a real person?</h2>
<p>No. The narration is AI-generated. The script and voice can contain mistakes, so watch the whole video before you publish it.</p>
<h2>Who can see my videos?</h2>
<p>Only you and teammates you add. A video can be opened by anyone who has a share link you create, until you turn that link off.</p>
<h2>Can my team use one account?</h2>
<p>Yes. You can add teammates by email. They sign in with their own login and see the projects, brand kits and videos in your account.</p>
<h2>Is my data used to train AI?</h2>
<p>We do not use your content to train AI models. Parts of your recording and notes are sent to our AI and voice providers only to analyse, write and narrate your video. See the <a href="/privacy">Privacy Policy</a>.</p>
<h2>How do I delete my data?</h2>
<p>Email <a href="mailto:${EMAIL}">${EMAIL}</a> and we will delete your projects or your account data.</p>
<h2>Something went wrong. Who do I contact?</h2>
<p>Email <a href="mailto:${EMAIL}">${EMAIL}</a> with the project name and what happened. See the <a href="/support">Support page</a>.</p>`);

writeFileSync(join(web, "privacy.html"), privacy);
writeFileSync(join(web, "terms.html"), terms);
writeFileSync(join(web, "support.html"), support);
const strip = (h) => h.split("<").map((p) => p.slice(p.indexOf(">") + 1)).join("").split(" ").filter(Boolean).join(" ");
const faqLd = faq.split("<h2>").slice(1).map((blk) => { const [q, rest] = blk.split("</h2>"); const a = (rest || "").split("<p>")[1] || ""; return { "@type": "Question", name: strip(q), acceptedAnswer: { "@type": "Answer", text: strip(a.split("</p>")[0]) } }; });
writeFileSync(join(web, "faq.html"), faq.replace("</head>", '<script type="application/ld+json">' + JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqLd }) + "</script></head>"));
console.log(`Wrote privacy, terms, support, faq in web/${placeholders ? "  (WITH PLACEHOLDERS)" : ""}`);
if (placeholders && !process.argv.includes("--allow-placeholders")) { console.error("Set LEGAL_NAME and SUPPORT_EMAIL before deploying."); process.exit(1); }
