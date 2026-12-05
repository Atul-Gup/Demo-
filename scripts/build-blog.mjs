// Builds the blog: web/blog.html (index) and web/blog/<slug>.html.
//   node scripts/build-blog.mjs
// The blog is for stories and opinions. The how-to guides live under /learn (scripts/build-learn.mjs).
// Facts about Demoripple (plans, trial, templates) must match web/index.html and web/faq.html.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SITE = "https://demoripple.app";
const CTA_TEXT = "Start free";
const CTA_HREF = "/app#/signup";
const AUTHOR = "The Demoripple team";
const esc = (s) => s.split("&").join("&amp;").split("<").join("&lt;").split('"').join("&quot;");
const strip = (s) => s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const fmt = (iso) => new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const POSTS = [
{
  slug: "why-we-built-demoripple",
  date: "2026-12-05",
  tag: "Our story",
  title: "Why we built Demoripple: four problems with every demo video tool we tried",
  h1: "Why we built Demoripple",
  desc: "We kept making product demo videos and kept hitting the same four walls: no time for voiceover, no branding, no way to edit the script and no way to teach the tool our product. So we built the tool we couldn't find.",
  lede: "Every time we tried to make a product demo video, we ran into the same four walls. This is the story of those walls, and why we ended up building our own tool instead of putting up with them.",
  body: [
    ["", `<p>Making a demo video sounds simple. Record your screen, say a few words, upload it. In practice it took us a whole day, and the result still did not look like it came from our company.</p><p>After the third video we wrote down what kept going wrong. It came to four things.</p>`],
    ["1. We never had time to record the voice", `<p>A good demo needs two things at once: a clean screen recording and a calm, clear voice. Doing both live means retakes. You click the wrong thing, stumble over a word, or a notification pops up, and you start again.</p><p>We wanted to record the screen once and add the voice afterwards. That is what Demoripple does: record, and let it write the script and speak it.</p>`],
    ["2. The video never looked like us", `<p>Most tools hand back something generic. A stock title card, someone else's colours, a layout that looks like every other video on the internet. For a small company, the demo is often the first thing a stranger sees, and it should look like yours.</p><p>So we built a brand kit: add your logo and colours once and every video uses them.</p>`],
    ["3. We could prompt, but we couldn't edit", `<p>This was the one that annoyed us most. Once a video was uploaded, the only control was a prompt box. If one sentence in the middle was wrong, we had to type an instruction and hope the new version kept the good parts. It rarely did.</p><p>We wanted to see the script as plain text and change one line. In Demoripple the script is text you edit line by line, and nothing is voiced until you approve it.</p>`],
    ["4. We couldn't teach the tool our product", `<p>None of the tools we tried let us add our own documents and notes when we uploaded a video, at least not on a basic plan. So the narration guessed. It called our features by generic names and described clicks instead of reasons.</p><p>So we added a product knowledge base. You add your documents, links and notes once, and the script uses your real words. It is included in both of our paid plans.</p>`],
    ["Where it stands today", `<p>Demoripple is young, and we are still improving it. Scripts and voices from any AI can contain mistakes, so we always tell people to read the script and watch the finished video before they publish. Your first video is free for seven days, about two minutes long, with no card needed. If you try it, we would like to hear what is wrong with it.</p>`],
  ],
  faq: [
    ["Who is Demoripple for?", "Software founders and small teams who need a branded product demo video without hiring an editor."],
    ["Is the first video really free?", "Yes. Your first video is free, about two minutes long, valid for seven days, with no card needed."],
    ["Do I have to approve the script?", "Yes. Nothing is voiced or rendered until you approve the script."],
  ],
},
{
  slug: "why-your-demo-video-should-look-like-your-brand",
  date: "2026-12-05",
  tag: "Branding",
  title: "Why your demo video should look like your brand, not a template",
  h1: "Your demo video should look like your company",
  desc: "A demo is often the first thing a stranger sees of your company. Here is why a generic video costs you trust, what a simple brand kit needs, and how to keep a whole series consistent.",
  lede: "A stranger who watches your demo video is deciding in a few seconds whether your company is the real thing. A generic video makes that decision harder than it needs to be.",
  body: [
    ["", `<p>Think of the last demo video you skipped. It probably opened with a stock title card, used colours that had nothing to do with the product, and ended with a call to action nobody would remember. It was not necessarily bad. It just looked like everyone else's.</p><p>For a big brand that is fine, because people already know who they are. For a small team, the video has to do some of the work of introducing the company.</p>`],
    ["What people notice without noticing", `<p>Nobody says "that logo placement is inconsistent". They just feel that one company looks organised and another does not. Small things add up: your logo in the same corner every time, the same two colours, captions in the same style, a closing line that sounds like you.</p><p>None of that is clever design. It is repetition, and repetition is cheap if you set it up once.</p>`],
    ["A brand kit is five things", `<ul><li><strong>Your logo</strong>, as a sharp file with a transparent background.</li><li><strong>A primary colour</strong>, the one people associate with you.</li><li><strong>A highlight colour</strong>, for the one thing you want the eye to land on.</li><li><strong>Your name and a one-line description</strong>, for title and closing cards.</li><li><strong>A closing call to action</strong>, one line that asks for one thing.</li></ul><p>That is all. You do not need a design system to make a demo look like you.</p>`],
    ["Where small teams go wrong", `<ul><li><strong>Too many colours.</strong> Stick to your primary and highlight colours, and keep everything else neutral.</li><li><strong>A different look per video.</strong> A series should feel like one product. Pick one layout and reuse it.</li><li><strong>Branding that covers the product.</strong> The screen is the star. Keep logos and bars out of the way of what viewers need to read.</li><li><strong>Low contrast captions.</strong> Test white text against your real footage, not only the colour swatch.</li></ul>`],
    ["How we handle it", `<p>Demoripple has a brand kit built in. You add your logo and colours once and every video uses them, with one of six templates: clean, midnight, bold, side, topbar or spotlight. You can switch template without redoing any work. If you want the full step-by-step for the recording itself, our guide to <a href="/learn/how-to-make-a-saas-product-demo-video-2026">making a SaaS product demo video</a> walks through it.</p>`],
  ],
  faq: [
    ["What is a brand kit for video?", "A saved set of your logo, colours, highlight colour, name and closing call to action, so every video carries the same look."],
    ["Should every demo use the same template?", "Usually yes. One layout, reused, makes a series look like it came from one company."],
    ["What logo file should I use?", "A vector file or a high-resolution image with a transparent background."],
  ],
},
{
  slug: "ai-script-prompts-vs-editing",
  date: "2026-12-05",
  tag: "Opinion",
  title: "Prompts vs editing: why you should be able to change one line of an AI script",
  h1: "You should be able to edit the script, not just re-prompt it",
  desc: "Many AI video tools only give you a prompt box once the script exists. Here is why editing the text directly is faster, safer and more accurate, and a quick checklist for reviewing an AI script.",
  lede: "If one sentence in an AI-written script is wrong, the fix should take ten seconds. In most tools it takes a prompt, a wait and a prayer.",
  body: [
    ["", `<p>Here is a scene we know well. The AI writes a decent script. Line six calls your feature by the wrong name. You type "please fix the name in line six" and wait. The new script arrives, the name is right, and lines two and four are now different, and worse.</p><p>That is the problem with having only a prompt box. You are not editing a draft, you are asking for a new one.</p>`],
    ["Editing is how people actually fix drafts", `<p>When a colleague sends you a draft, you do not email back a description of what to change and ask for a whole new draft. You fix the sentence. You keep what works, because most of a good draft is already fine.</p><p>An AI draft deserves the same treatment. Treat it as a head start, and make it accurate and yours.</p>`],
    ["A quick checklist for reviewing an AI script", `<ol><li><strong>Is it true?</strong> Check every claim and number. Delete anything you cannot back up.</li><li><strong>Is the name right?</strong> Feature names, capitals and abbreviations.</li><li><strong>Does it match the screen?</strong> The words should describe what the viewer sees at that moment.</li><li><strong>Does it say why?</strong> Replace "click here" with the result the viewer gets.</li><li><strong>Can you say it in one breath?</strong> Read it aloud and split long lines.</li><li><strong>One call to action.</strong> Ask for one thing at the end.</li></ol>`],
    ["Make it sound spoken", `<p>A script is for the ear. Write numbers the way you want them said, spell out acronyms the first time, use short sentences and contractions, and start a new line where you want a pause.</p>`],
    ["Approve once, then voice it", `<p>Voicing and rendering take time, and in many tools they use up your plan's minutes. Do the editing first and approve once. That is how Demoripple works: the script is text you change line by line, and nothing is voiced or rendered until you approve it. If you want a structure to start from, try our <a href="/learn/product-demo-script-template-for-saas">product demo script template</a>.</p>`],
  ],
  faq: [
    ["Can I edit an AI-written demo script?", "In tools that show the script as editable text, yes. Edit it line by line and approve it before it is voiced."],
    ["Why not just re-prompt?", "Re-prompting can change lines that were already right. Editing gives you control over each sentence."],
    ["How long does a review take?", "A few minutes for a short demo. Most of it goes into checking facts and names."],
  ],
},
{
  slug: "give-your-ai-narrator-your-product-knowledge",
  date: "2026-12-05",
  tag: "Product knowledge",
  title: "Give your AI narrator your product knowledge, and the voiceover stops guessing",
  h1: "Give your AI narrator your product knowledge",
  desc: "When an AI only sees a screen recording, it describes clicks and guesses at names. Adding your own documents and notes changes that. Here is what to include and how to keep it accurate.",
  lede: "An AI that only sees your screen can tell people what you clicked. It cannot tell them why it matters, or even what the feature is really called.",
  body: [
    ["", `<p>Watch a silent recording and write the script the way an AI does. You see a tab labelled "Reports", a date picker, a chart. So you write: "Open the reports tab and pick a date range to see your data."</p><p>It is clear, and it sounds like it was written by a stranger, because it was.</p>`],
    ["The same scene with your knowledge", `<p>Now imagine the narrator has read your notes. It knows the page is called Smart Reports, that it shows live revenue by region, and that teams use it to spot a dip early. The line becomes: "Open Smart Reports and pick a date range. Your team sees live revenue by region, so you spot a dip the same day instead of at month end."</p><p>That is an illustration, not a real customer. The point is that the second version names the feature correctly and says why it matters, which is what viewers remember.</p>`],
    ["What to put in a knowledge base", `<ul><li><strong>Feature names</strong>, spelled and capitalised the way you write them.</li><li><strong>One-sentence descriptions</strong> of what each feature does and who it is for.</li><li><strong>Why it matters</strong>, in the words your customers use.</li><li><strong>Recent changes</strong>, such as release notes, so the video does not describe an old screen.</li><li><strong>Things to avoid saying</strong>, like claims you cannot back up.</li></ul>`],
    ["Keep it honest and current", `<p>The narrator repeats whatever you give it, so add only facts you can stand behind. Prefer short, clear notes to long documents full of old information, update it when you ship something visible, and remove anything outdated. An old pricing page can end up in a new script.</p>`],
    ["It does not replace reading the script", `<p>A knowledge base cuts down wrong names and vague wording, but it does not make a script perfect. Always read the script before it is voiced, and watch the finished video before you publish it.</p>`],
    ["How we do it", `<p>In Demoripple you add documents, links and notes to a project, and the script is written from your recording and that knowledge. It is part of both paid plans, Starter at ₹499 a month and Pro at ₹1,499 a month. The free trial video is written from the recording alone. For the voice side of the process, see our guide to <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">adding an AI voiceover to a screen recording</a>.</p>`],
  ],
  faq: [
    ["What is a product knowledge base for AI video?", "Your own documents, links and notes about your product that the AI reads before writing a script, so it uses your real names and facts."],
    ["Does it stop the AI making mistakes?", "It reduces them but does not remove them. Always read the script and watch the video."],
    ["What should I add first?", "Your feature names, a one-line description of each, and your latest release notes."],
  ],
},
{
  slug: "trupeer-clueso-supademo-alternatives",
  date: "2026-12-05",
  tag: "Comparison",
  title: "Trupeer, Clueso, Supademo and Demoripple: which demo video tool fits you?",
  h1: "Trupeer, Clueso, Supademo and Demoripple: which fits you?",
  desc: "A fair, honest comparison of tools that turn a screen recording into a product video: what each says it is built for, the questions to ask before choosing, and where we are different.",
  lede: "We build one of these tools, so take this with a pinch of salt. Here is how we would choose between them if we were not the ones building it.",
  body: [
    ["How we put this together", `<p>We read each tool's own pages and public descriptions in December 2026 and only wrote down what they say about themselves. Features and prices change often, so check each vendor's pricing page before you decide.</p>`],
    ["The tools at a glance", `<table><thead><tr><th>Tool</th><th>Main output</th><th>What its own pages emphasise</th></tr></thead><tbody><tr><td>Trupeer</td><td>Narrated product videos</td><td>Record now and add an AI voiceover later, automatic zoom on clicks, script editing, and AI avatars through a partner.</td></tr><tr><td>Clueso</td><td>Product videos and step-by-step docs</td><td>Turns recordings, documents or slides into videos, with voiceovers, callouts, blurring of sensitive data and brand-matched templates.</td></tr><tr><td>Supademo</td><td>Interactive demos</td><td>Click-through demos you capture yourself, with custom branding, a call to action at the end, and AI voiceover on steps.</td></tr><tr><td>Guidde</td><td>How-to videos and guides</td><td>Turns a workflow you perform into a narrated how-to, aimed at support and operations teams.</td></tr><tr><td>Demoripple</td><td>Branded, narrated demo videos</td><td>Screen recording to video with a brand kit, an editable script, a product knowledge base and six templates.</td></tr></tbody></table>`],
    ["When each one is a good fit", `<ul><li><strong>Trupeer or Clueso</strong> if you want a recording turned into a polished narrated video from a more established product, and documentation features matter to you.</li><li><strong>Supademo</strong> if you want people to click through a live-feeling demo on your site instead of watching a video.</li><li><strong>Guidde</strong> if you mostly need many how-to guides for customers or staff.</li><li><strong>Demoripple</strong> if what you care about is the video carrying your brand, editing the script text yourself, and the script using your own product facts.</li></ul>`],
    ["Questions worth asking any of them", `<ol><li><strong>What do you need to publish?</strong> A video file, an interactive demo, or a help article?</li><li><strong>Can you edit the script as text,</strong> or only re-prompt?</li><li><strong>Can you teach it your product,</strong> and on which plan?</li><li><strong>How is the limit counted?</strong> Minutes a month, length per recording, or number of videos.</li><li><strong>How does branding work?</strong> Once for the workspace, or per video?</li><li><strong>What currency do you pay in,</strong> and are there annual-billing conditions?</li></ol>`],
    ["Where we are different", `<p>We built Demoripple because, in the tools we tried, we could not edit a script point by point after upload, our branding was hard to apply, and we could not give the tool our product knowledge. So the script is text you edit and approve, a saved brand kit applies to every video, and you can add documents, links and notes that the script draws on.</p><p>Our free trial is one video of about two minutes, for seven days, with no card. Paid plans are Starter at ₹499 a month for 10 minutes and Pro at ₹1,499 a month for 45 minutes. Payments are not refundable, so use the trial first. Try it on a real recording and compare the result with the others. If you want the story behind it, read <a href="/blog/why-we-built-demoripple">why we built Demoripple</a>.</p>`],
  ],
  faq: [
    ["What is the best alternative to Trupeer?", "It depends on the output you want. Clueso is the closest in approach, Supademo suits interactive demos, and Demoripple suits branded videos with an editable script and product knowledge."],
    ["What is the best alternative to Clueso?", "Trupeer is the closest, Guidde suits how-to guides, and Demoripple suits teams that want a branded demo video with a script they edit line by line."],
    ["Can I try Demoripple before paying?", "Yes. Your first video is free for seven days, about two minutes long, with no card needed."],
  ],
},
];

const bySlug = Object.fromEntries(POSTS.map((p) => [p.slug, p]));
const mins = (p) => Math.max(2, Math.round(strip(p.lede + p.body.map((b) => b[1]).join(" ")).split(" ").length / 200));
const CSS = `body{margin:0;background:#EEF7F7;color:#0B3B45;font:17px/1.75 "Plus Jakarta Sans",system-ui,sans-serif}
main{max-width:700px;margin:0 auto;padding:40px 22px 72px}
a{color:#0B6670} h1{font-size:36px;line-height:1.18;letter-spacing:-.03em;margin:.3em 0 .35em} h2{font-size:23px;line-height:1.3;margin:2em 0 .4em;letter-spacing:-.02em} h3{font-size:18px}
.top{display:flex;gap:18px;align-items:center;margin-bottom:34px;font-weight:700}
.top a{text-decoration:none} .muted{color:#4B7380;font-size:14.5px}
.tag{display:inline-block;background:#E3F3F3;border:1px solid #BFE3E5;color:#0B6670;font-weight:700;font-size:13px;padding:3px 12px;border-radius:99px}
.lede{font-size:20px;line-height:1.6;color:#31606C;margin:.4em 0 1.4em}
ul,ol{padding-left:1.3em} li{margin:.35em 0} footer{margin-top:56px;font-size:14px;color:#4B7380}
table{width:100%;border-collapse:collapse;background:#fff;font-size:15px;margin:14px 0;display:block;overflow-x:auto}
th,td{border:1px solid #D4E7E7;padding:8px 10px;text-align:left;vertical-align:top} th{background:#E1F0F0}
.cta{background:#fff;border:1px solid #D4E7E7;border-radius:16px;padding:22px 24px;margin:44px 0 8px}
.btn{display:inline-block;background:#FF7A59;color:#0B3B45;padding:11px 20px;border-radius:12px;font-weight:800;text-decoration:none}
.card{display:block;background:#fff;border:1px solid #D4E7E7;border-radius:18px;padding:22px 24px;margin:16px 0;text-decoration:none;color:inherit}
.card:hover{border-color:#0E7C86} .card h2{margin:.5em 0 .2em;font-size:22px} .card p{margin:.3em 0 0;color:#31606C;font-size:16px;line-height:1.6}
details{background:#fff;border:1px solid #D4E7E7;border-radius:12px;padding:12px 18px;margin:8px 0} summary{cursor:pointer;font-weight:700}
.more li{margin:.5em 0}
@media(max-width:560px){h1{font-size:29px}}`;
const FAVICON = `<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-180.png">`;
const nav = `<div class="top"><a href="/">← Demoripple</a><a href="/blog" style="margin-left:auto;padding:12px 6px">Blog</a><a href="${CTA_HREF}" style="background:#FF7A59;color:#0B3B45;padding:10px 16px;border-radius:12px;font-weight:800">${CTA_TEXT}</a></div>`;
const foot = `<footer><a href="/about">About</a> · <a href="/blog">Blog</a> · <a href="/learn">Guides</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/faq">FAQ</a> · <a href="/support">Support</a> · Demoripple</footer>`;
const head = (url, title, desc, ld, type) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-T6BQDCBZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Demoripple</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="${type}"><meta property="og:site_name" content="Demoripple"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${FAVICON}<style>${CSS}</style></head><body><main>
${nav}
`;

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
mkdirSync(join(root, "blog"), { recursive: true });

for (const p of POSTS) {
  const url = `${SITE}/blog/${p.slug}`;
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "BlogPosting", "@id": url + "#post", headline: p.title, description: p.desc, url, mainEntityOfPage: url, datePublished: p.date, dateModified: p.date, inLanguage: "en", image: SITE + "/og.png", articleSection: p.tag, author: { "@type": "Organization", name: "Demoripple", url: SITE }, publisher: { "@type": "Organization", name: "Demoripple", url: SITE, logo: { "@type": "ImageObject", url: SITE + "/icon-192.png" } } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Demoripple", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Blog", item: SITE + "/blog" },
      { "@type": "ListItem", position: 3, name: p.h1, item: url } ] },
    { "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ] };
  const others = POSTS.filter((x) => x.slug !== p.slug);
  const body = `<span class="tag">${esc(p.tag)}</span><h1>${esc(p.h1)}</h1><p class="muted">${fmt(p.date)} · ${mins(p)} min read · ${AUTHOR}</p>
<p class="lede">${p.lede}</p>
${p.body.map(([h, html]) => (h ? `<h2>${esc(h)}</h2>\n` : "") + html).join("\n")}
<div class="cta"><p><strong>Want to see it for yourself?</strong> Demoripple turns a screen recording into a branded, narrated demo video, and you approve the script before anything is voiced. Your first video is free.</p><a class="btn" href="${CTA_HREF}">${CTA_TEXT}</a></div>
<h2>Quick answers</h2>
${p.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n")}
<h2>More from the blog</h2><ul class="more">${others.slice(0, 3).map((o) => `<li><a href="/blog/${o.slug}">${esc(o.h1)}</a></li>`).join("")}</ul>
${foot}
</main></body></html>
`;
  writeFileSync(join(root, "blog", p.slug + ".html"), head(url, p.title, p.desc, ld, "article") + body);
  console.log("Wrote blog/" + p.slug + ".html (" + strip(body).split(" ").length + " words)");
}

// Blog index
const idxUrl = SITE + "/blog", idxDesc = "Stories and opinions from the team building Demoripple, a product demo video maker: why we built it, branding, scripts, product knowledge and how the alternatives compare.";
const idxLd = { "@context": "https://schema.org", "@type": "Blog", name: "Demoripple blog", url: idxUrl, description: idxDesc, inLanguage: "en", blogPost: POSTS.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${SITE}/blog/${p.slug}`, datePublished: p.date })) };
writeFileSync(join(root, "blog.html"), head(idxUrl, "Blog", idxDesc, idxLd, "website") + `<h1>The Demoripple blog</h1><p class="lede">Stories and opinions from the team building Demoripple. Looking for step-by-step instructions? See our <a href="/learn">guides</a>.</p>${POSTS.map((p) => `<a class="card" href="/blog/${p.slug}"><span class="tag">${esc(p.tag)}</span><h2>${esc(p.title)}</h2><p>${esc(p.desc)}</p><p class="muted">${fmt(p.date)} · ${mins(p)} min read</p></a>`).join("")}<div class="cta"><p><strong>Ready to make your first demo?</strong> Your first video is free.</p><a class="btn" href="${CTA_HREF}">${CTA_TEXT}</a></div>${foot}</main></body></html>\n`);
console.log("Wrote blog.html");

// Sitemap: keep other entries, refresh the blog URLs.
const smPath = join(root, "sitemap.xml");
let sm = readFileSync(smPath, "utf8").replace(/\s*<url><loc>https:\/\/demoripple\.app\/blog[^<]*<\/loc>.*?<\/url>/g, "");
const entries = [`${SITE}/blog`, ...POSTS.map((p) => `${SITE}/blog/${p.slug}`)].map((u) => `  <url><loc>${u}</loc><lastmod>${POSTS[0].date}</lastmod><changefreq>monthly</changefreq><priority>${u.endsWith("/blog") ? "0.7" : "0.8"}</priority></url>`).join("\n");
writeFileSync(smPath, sm.replace("</urlset>", entries + "\n</urlset>"));
console.log("Updated sitemap.xml");

// llms.txt: list the posts once.
const llmPath = join(root, "llms.txt");
let llm = readFileSync(llmPath, "utf8").replace(/\n## Blog[\s\S]*?(?=\n## |$)/, "");
llm = llm.replace("\n## Contact", "\n## Blog\n" + POSTS.map((p) => `- [${p.h1}](${SITE}/blog/${p.slug}): ${p.desc}`).join("\n") + "\n\n## Contact");
writeFileSync(llmPath, llm);
console.log("Updated llms.txt");
