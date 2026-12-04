// Builds the SEO guide pages: web/learn.html (index) and web/learn/<slug>.html.
//   node scripts/build-learn.mjs
// Facts about Demoripple (price, free video, templates) must match web/index.html and web/faq.html.
// CTA: the working copy of the site is open sign-up ("Start free"). If production is still invite-only
// when these pages go live, change CTA_TEXT / CTA_HREF below before deploying.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const SITE = "https://demoripple.app";
const CTA_TEXT = "Start free";
const CTA_HREF = "/app#/signup";
const DATE = "2026-12-04";
const esc = (s) => s.split("&").join("&amp;").split("<").join("&lt;").split('"').join("&quot;");
const strip = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

const cta = (line) => `<div class="cta"><p><strong>${line}</strong> Demoripple turns a screen recording into a branded, narrated demo video, and you approve the script before anything is voiced. Your first video is free.</p><a class="btn" href="${CTA_HREF}">${CTA_TEXT}</a></div>`;

const PAGES = [
{
  slug: "how-to-make-a-saas-product-demo-video-2026",
  title: "How to make a SaaS product demo video (2026 step-by-step guide)",
  h1: "How to make a SaaS product demo video: a step-by-step guide for 2026",
  desc: "A practical guide to making a SaaS product demo video: pick one goal, prepare your product, record your screen, write a short script, add a voiceover and publish.",
  answer: "To make a SaaS product demo video, pick one goal and one viewer, clean up your product, record the screen once while walking through a single flow, write a short script that matches the clicks, add a voiceover and your branding, then publish it where the viewer decides. For a marketing demo, aim for 60 to 90 seconds.",
  sections: [
    ["1. Pick one goal and one viewer", `<p>A demo that tries to show everything shows nothing. Decide who is watching and what you want them to do next. A founder landing on your homepage needs a quick answer to "what does this do for me?". A new user who just signed up needs to learn how to finish setup. Those are two different videos.</p><p>Write the goal as one sentence: "After watching, a <em>[viewer]</em> will <em>[action]</em>." If you cannot finish that sentence, the video is not ready to record. If you are unsure which kind of video you need, read <a href="/learn/marketing-demo-vs-tutorial-video-which-to-make">marketing demo vs tutorial video</a>.</p>`],
    ["2. Prepare the product before you record", `<ul><li><strong>Use realistic demo data.</strong> Empty screens look unfinished, and real customer names are a privacy risk. Create a demo account with believable but fake data.</li><li><strong>Remove distractions.</strong> Hide bookmarks, close other tabs, turn off notifications and log out of personal accounts.</li><li><strong>Set a clean window size.</strong> Record at a common size such as 1920 by 1080 and zoom the browser so text is readable on a phone screen.</li><li><strong>Rehearse the flow.</strong> Click through it twice so you do not hesitate on camera.</li></ul>`],
    ["3. Record your screen", `<p>Record one continuous pass through the single flow you chose. Move the cursor slowly and deliberately, pause for a second after each important click, and avoid scrolling past things you want viewers to read. Do not talk while you record. You will add the voice afterwards, which lets you fix mistakes without re-recording.</p><p>Most browsers can record a tab, and many tools can record the full screen. Whatever you use, keep the original file, because you may want to re-use it when your interface changes.</p>`],
    ["4. Write the script from the recording", `<p>Watch the recording and write one short sentence for each screen change. Describe the benefit, not only the click: say "see which customers are at risk" instead of "click Reports". Keep sentences short enough to say in one breath. Our <a href="/learn/product-demo-script-template-for-saas">product demo script template</a> gives you a structure you can copy.</p><p>Check the timing. A comfortable narration speed is roughly 140 to 160 words per minute, so a 60-second video is about 150 words.</p>`],
    ["5. Add a voiceover", `<p>You can record your own voice or use an AI voice. A human voice carries personality but takes retakes. An AI voice is fast to change when the script changes, but it can mispronounce product names. Either way, play the whole video back before you publish. See <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">how to add an AI voiceover to a screen recording</a>.</p>`],
    ["6. Brand it and keep it short", `<p>Add your logo, your brand colours and a clear call to action at the end, such as "Start your free trial". Captions help viewers who watch with the sound off. Cut anything that does not serve the goal from step 1. If you are deciding how long to make it, see <a href="/learn/how-long-should-a-product-demo-video-be">how long a product demo video should be</a>.</p>`],
    ["7. Publish it where the decision happens", `<p>Put the video on your homepage near the main call to action, in your onboarding emails, and in outreach messages. Update it when your interface changes. An outdated demo is worse than none, because it shows a product that no longer exists.</p>`],
    ["How Demoripple fits in", `<p>Demoripple is built for steps 4 to 6. You upload or record your screen, add your brand kit and product notes, and it writes a script from the recording. You read and edit the script, and nothing is voiced until you approve it. Then it adds an AI narration, your branding and one of six templates, and renders the video. Your first video is free, and the plan after that is ₹1,499 per month for 45 minutes of finished video. Scripts and voices can contain mistakes, so always watch the full video before you publish it.</p>`],
  ],
  faq: [
    ["How long does it take to make a product demo video?", "A short marketing demo can take an afternoon: about 30 minutes to prepare and record, 30 minutes to write and review the script, and the rest to add voice and branding. Most of the time goes into choosing the one flow to show."],
    ["Do I need video editing skills?", "No. If you record the screen once and write a short script, tools like Demoripple handle the voiceover, branding and rendering. You still need to review the script and watch the final video."],
    ["What should a SaaS demo video show?", "One flow that delivers a clear result for one type of viewer, ideally the moment where your product saves them time or shows them something they could not see before."],
    ["Should I record my own voice or use AI?", "Record your own voice if personality matters and you can do clean retakes. Use an AI voice when the script changes often or you need to update the video quickly. Always check pronunciation of product names."],
  ],
  related: ["product-demo-script-template-for-saas", "how-long-should-a-product-demo-video-be", "how-to-add-ai-voiceover-to-a-screen-recording"],
},
{
  slug: "product-demo-script-template-for-saas",
  title: "Product demo script template for SaaS (copy and paste)",
  h1: "Product demo script template for SaaS: a copy-and-paste structure",
  desc: "A free product demo script template for SaaS videos, with a hook, problem, walkthrough and call to action, plus word counts per scene and a filled-in example.",
  answer: "A good SaaS product demo script has five parts: a hook that names the viewer's problem, a one-line promise, a walkthrough of two to four steps that each show a result, one piece of proof, and a single call to action. Write each line to be spoken aloud and keep it to about 15 words per 6 seconds of footage.",
  sections: [
    ["The template", `<p>Copy this and replace the brackets. Times are for a 60 to 75 second marketing demo.</p><pre>SCENE 1: HOOK (0-6s, about 15 words)
"[Viewer] spends [time/effort] on [painful task] every [period]."

SCENE 2: PROMISE (6-14s, about 20 words)
"[Product] [does the outcome] so you [benefit], without [the pain]."

SCENE 3: STEP 1 (14-28s, about 35 words)
"Start by [action]. [Product] [what happens], so you can [result]."

SCENE 4: STEP 2 (28-42s, about 35 words)
"Then [action]. You see [outcome] at a glance."

SCENE 5: STEP 3 (42-56s, about 35 words)
"Finally, [action]. [Result the viewer cares about]."

SCENE 6: PROOF (56-64s, about 20 words)
"[One concrete fact: a number you can back up, a customer type, or a before and after.]"

SCENE 7: CALL TO ACTION (64-72s, about 20 words)
"[Single next step]. [Where to go]."</pre>`],
    ["How to use the template", `<ol><li><strong>Record first, write second.</strong> Write each scene line while watching your recording so the words match what is on screen.</li><li><strong>Write for the ear.</strong> Use short sentences and plain words. Read every line aloud; if you run out of breath, split it.</li><li><strong>One idea per scene.</strong> If a line needs "and also", make it two scenes.</li><li><strong>Name the benefit.</strong> "See which customers are likely to leave" beats "Click the Reports tab".</li><li><strong>Check the word count.</strong> At roughly 140 to 160 words per minute, a 60-second video holds about 150 words. Cut lines that push you over.</li></ol>`],
    ["A filled-in example", `<p>This is a made-up product, "Plannr", a scheduling tool for clinics. It is only an example.</p><pre>1. "Clinic front desks lose hours every week to double-booked appointments."
2. "Plannr keeps every calendar in sync, so your team stops juggling schedules."
3. "Start by connecting your clinic calendar. Plannr imports every doctor's availability in one click."
4. "Then open the day view. Conflicts show up in red before a patient is ever booked."
5. "Finally, send reminders. Patients confirm by text, and no-shows drop."
6. "Plannr is built for small clinics that book fewer than two hundred visits a week."
7. "Start a free trial at plannr dot com."</pre><p>Notice that every line is short, names a result, and could be matched to one screen on the recording.</p>`],
    ["Common mistakes", `<ul><li><strong>Narrating every click.</strong> Viewers can see the click. Explain what it gives them.</li><li><strong>Feature lists.</strong> Pick the two or three features that matter to this viewer.</li><li><strong>Made-up proof.</strong> Only state numbers you can back up.</li><li><strong>Too many calls to action.</strong> Ask for one thing.</li></ul>`],
    ["Turn the script into a video", `<p>If you would rather not write it by hand, Demoripple drafts the script from your screen recording and your product notes, and you read and edit it before anything is voiced. Your first video is free.</p>`],
  ],
  faq: [
    ["How many words should a product demo script have?", "About 150 words for a 60-second video, based on a comfortable speaking pace of roughly 140 to 160 words per minute. A 90-second demo is about 225 words."],
    ["What is the best structure for a SaaS demo script?", "Hook, promise, two to four walkthrough steps, one piece of proof and one call to action. Keep each scene to one idea."],
    ["Should I write the script before or after recording?", "Record the screen first, then write the script while watching it so the narration matches what is on screen. Rewrite the recording only if the flow itself is wrong."],
    ["Can AI write a product demo script?", "Yes, but it can include mistakes or invent details. Check every claim against your product and approve the final wording yourself."],
  ],
  related: ["how-to-make-a-saas-product-demo-video-2026", "how-long-should-a-product-demo-video-be", "marketing-demo-vs-tutorial-video-which-to-make"],
},
{
  slug: "how-long-should-a-product-demo-video-be",
  title: "How long should a product demo video be? (by use case)",
  h1: "How long should a product demo video be?",
  desc: "How long a product demo video should be for a homepage, a sales follow-up, an onboarding tutorial and a feature announcement, with word counts for each length.",
  answer: "A marketing demo for a homepage or an outreach message should usually run 30 to 90 seconds. A tutorial that teaches a task usually needs two to five minutes. The right length is the shortest one that completes a single job, so choose by purpose, not by a fixed number.",
  sections: [
    ["Length by use case", `<p>These are practical rules of thumb, not measured benchmarks. Test them with your own audience.</p><table><thead><tr><th>Where it is used</th><th>Typical length</th><th>Job of the video</th></tr></thead><tbody><tr><td>Homepage or landing page</td><td>30 to 90 seconds</td><td>Explain what the product does and for whom</td></tr><tr><td>Outreach or sales follow-up</td><td>45 to 90 seconds</td><td>Show one result that matches the viewer's problem</td></tr><tr><td>Feature announcement</td><td>30 to 60 seconds</td><td>Show what changed and why it matters</td></tr><tr><td>Onboarding or how-to tutorial</td><td>2 to 5 minutes</td><td>Help a user finish one task</td></tr><tr><td>Deep product walkthrough</td><td>5 minutes or more</td><td>Answer detailed questions for a serious buyer</td></tr></tbody></table>`],
    ["Why shorter usually wins on a homepage", `<p>People who land on a homepage are still deciding whether to stay. A video that gets to the point quickly respects that. If the first ten seconds do not name a problem the viewer has, many will stop watching. Put your strongest result early and save detail for a longer video that people can choose to watch.</p>`],
    ["When longer is right", `<p>A viewer who has already signed up or booked a call has more patience and wants detail. Tutorials can run longer because the viewer is trying to complete a task and will watch every step. Break long tutorials into chapters of two to five minutes each, so people can find the part they need.</p>`],
    ["Convert length into a script budget", `<p>At a comfortable speaking pace of roughly 140 to 160 words per minute, here is how many words fit:</p><table><thead><tr><th>Video length</th><th>Approximate words</th></tr></thead><tbody><tr><td>30 seconds</td><td>about 75</td></tr><tr><td>60 seconds</td><td>about 150</td></tr><tr><td>90 seconds</td><td>about 225</td></tr><tr><td>2 minutes</td><td>about 300</td></tr><tr><td>5 minutes</td><td>about 750</td></tr></tbody></table><p>Intro and outro cards, pauses and on-screen actions use time too, so leave some room. Our <a href="/learn/product-demo-script-template-for-saas">script template</a> shows how to split the words across scenes.</p>`],
    ["How to cut a video that is too long", `<ul><li>Remove any step that does not lead to the result in your goal sentence.</li><li>Speed up or cut waiting time, such as loading screens.</li><li>Replace descriptions with the result: show the outcome once instead of explaining it twice.</li><li>Split one long video into two: a short marketing demo and a longer tutorial.</li></ul>`],
    ["Make it faster to produce", `<p>Demoripple's free first video is about two minutes long, which is a good size for a first test. It writes a script from your recording, and you can shorten it before approving it.</p>`],
  ],
  faq: [
    ["What is the ideal length for a SaaS product demo video?", "For a homepage or outreach demo, 30 to 90 seconds is a practical range. For a tutorial, two to five minutes. These are rules of thumb, so check your own viewing data."],
    ["How many words is a 60-second demo script?", "About 150 words, at a speaking pace of roughly 140 to 160 words per minute."],
    ["Is a 3-minute demo too long?", "Not if the viewer is already interested, for example after a sign-up or a sales call. For a cold homepage visitor, a shorter video usually works better."],
    ["Should I make several short videos instead of one long one?", "Often yes. One short demo for each job, and chapters for tutorials, are easier to watch and easier to update."],
  ],
  related: ["marketing-demo-vs-tutorial-video-which-to-make", "product-demo-script-template-for-saas", "how-to-make-a-saas-product-demo-video-2026"],
},
{
  slug: "marketing-demo-vs-tutorial-video-which-to-make",
  title: "Marketing demo vs tutorial video: which should you make first?",
  h1: "Marketing demo vs tutorial video: which should you make first?",
  desc: "The difference between a marketing demo video and a tutorial video, with a comparison table and a simple rule for which one a SaaS team should make first.",
  answer: "Make a marketing demo when you want a stranger to understand and want your product. Make a tutorial when someone already uses your product and needs to finish a task. If you are launching or fixing a weak homepage, start with the marketing demo. If your support inbox keeps getting the same how-to question, start with a tutorial.",
  sections: [
    ["The difference at a glance", `<table><thead><tr><th></th><th>Marketing demo</th><th>Tutorial</th></tr></thead><tbody><tr><td>Viewer</td><td>Prospect, still deciding</td><td>User or new sign-up</td></tr><tr><td>Goal</td><td>Create interest and a next step</td><td>Help the viewer complete a task</td></tr><tr><td>Typical length</td><td>30 to 90 seconds</td><td>2 to 5 minutes</td></tr><tr><td>Tone</td><td>Benefit-led, confident, brief</td><td>Clear, patient, step by step</td></tr><tr><td>What it shows</td><td>The result and the best moments</td><td>Every click needed to finish the task</td></tr><tr><td>Ending</td><td>One call to action, such as "start free"</td><td>Confirmation the task is done, and the next task</td></tr><tr><td>Where it lives</td><td>Homepage, ads, outreach, launch posts</td><td>Help centre, onboarding emails, in-app</td></tr></tbody></table>`],
    ["Choose a marketing demo when", `<ul><li>You are launching or relaunching and need a homepage video.</li><li>Prospects ask "what does it actually do?" on calls.</li><li>You are doing outreach and want to send something more convincing than a link.</li></ul>`],
    ["Choose a tutorial when", `<ul><li>New users stall at the same setup step.</li><li>Support gets the same how-to question again and again.</li><li>You are shipping a feature that needs explaining to existing users.</li></ul>`],
    ["Do not mix the two", `<p>A marketing demo that stops to explain every field loses the viewer. A tutorial that skips steps to stay short frustrates the user. Keep each video to one job. If one flow needs both, record it once and make two scripts from the same footage: a short one that sells the result and a longer one that teaches the steps. Our <a href="/learn/how-long-should-a-product-demo-video-be">length guide</a> shows how to budget words for each.</p>`],
    ["A simple order for a small team", `<ol><li>One marketing demo for your homepage.</li><li>One tutorial for the step where new users drop off.</li><li>A short feature video each time you ship something visible.</li><li>Re-record or re-render when your interface changes.</li></ol><p>Start with the <a href="/learn/how-to-make-a-saas-product-demo-video-2026">step-by-step demo video guide</a> and the <a href="/learn/product-demo-script-template-for-saas">script template</a>.</p>`],
  ],
  faq: [
    ["Is a product demo the same as a tutorial?", "No. A demo shows what the product can do for a prospect so they want it. A tutorial shows an existing user how to complete a task."],
    ["Which video converts better?", "They do different jobs, so compare them against different goals. A marketing demo is judged by sign-ups or replies, a tutorial by task completion and fewer support questions."],
    ["Can I use the same screen recording for both?", "Often yes. Record the flow once, then write a short script for the demo and a longer one for the tutorial, using the same footage."],
    ["Which should a new startup make first?", "Usually the marketing demo, because it supports the homepage and every outreach message."],
  ],
  related: ["how-to-make-a-saas-product-demo-video-2026", "how-long-should-a-product-demo-video-be", "product-demo-script-template-for-saas"],
},
{
  slug: "how-to-add-ai-voiceover-to-a-screen-recording",
  title: "How to add an AI voiceover to a screen recording",
  h1: "How to add an AI voiceover to a screen recording",
  desc: "How to add an AI voiceover to a screen recording: write the script, choose a voice, match the narration to the footage, add captions and check pronunciation.",
  answer: "To add an AI voiceover to a screen recording, write a short script that matches what is on screen, generate the narration with an AI voice tool, line the audio up with the matching moments in the footage by slowing, speeding or pausing the video, add captions, and listen to the full result for mispronounced names before publishing.",
  sections: [
    ["1. Record the screen without talking", `<p>Record a clean pass through your product and leave the narration for later. Silent footage is easier to retime and lets you change the script without recording again.</p>`],
    ["2. Write the script for the ear", `<p>Write one short line per screen change. Use plain words and short sentences, and spell out how to say numbers and product names. A comfortable pace is roughly 140 to 160 words per minute. If you need a structure, copy our <a href="/learn/product-demo-script-template-for-saas">demo script template</a>.</p>`],
    ["3. Choose a voice", `<p>Pick a voice that matches your brand: calm and clear for a tool for finance teams, warmer for a consumer app. Listen to a sample of your own script, not just the vendor's demo line. Check how it says your product name, acronyms and any unusual words.</p>`],
    ["4. Generate the narration", `<p>Generate each scene's audio separately. That lets you fix one line without regenerating everything. If the tool lets you add a short pause or adjust the pace, use it between ideas.</p>`],
    ["5. Match the audio to the footage", `<p>The audio for each scene rarely has exactly the same length as the clip. Slow the clip down slightly, hold the last frame for a moment, or speed it up a little so the words land on the right action. Avoid large speed changes, which look unnatural.</p><p>Doing this by hand in a video editor takes a lot of nudging. Tools built for it do the retiming for you.</p>`],
    ["6. Add captions and branding", `<p>Many people watch without sound, so add captions. Add your logo, colours and a closing line with a call to action. Keep the same look across all your videos.</p>`],
    ["7. Check before you publish", `<ul><li>Watch the whole video with sound on.</li><li>Listen for mispronounced names, awkward pauses and unnatural stress.</li><li>Check every claim in the script against your product.</li><li>Tell viewers if your policy requires disclosing that a voice is AI-generated.</li></ul>`],
    ["Doing it with Demoripple", `<p>Demoripple covers steps 2 to 6. It drafts a script from your screen recording and your product notes, you read and edit it, and nothing is voiced until you approve it. You pick a narration voice, and it retimes the footage to the audio, adds captions, your branding and one of six templates, and renders the video. Your first video is free. AI scripts and voices can contain mistakes, so review the whole video before you share it.</p>`],
  ],
  faq: [
    ["Can I add an AI voiceover to an existing screen recording?", "Yes. Write a script that matches the recording, generate the narration, and line it up with the footage. You do not need to re-record the screen."],
    ["How do I make an AI voiceover sound natural?", "Write short, spoken-style sentences, add pauses between ideas, pick a voice that fits your brand, and listen for mispronounced words before publishing."],
    ["How do I sync AI narration with a screen recording?", "Generate narration per scene, then slow, speed up or hold the footage slightly so each line lands on its action. Keep speed changes small."],
    ["Should I use my own voice or an AI voice?", "Use your own voice for personality and when you can do clean takes. Use an AI voice when you update videos often or need fast changes."],
  ],
  related: ["how-to-make-a-saas-product-demo-video-2026", "product-demo-script-template-for-saas", "marketing-demo-vs-tutorial-video-which-to-make"],
},
];

const bySlug = Object.fromEntries(PAGES.map((p) => [p.slug, p]));
const CSS = `body{margin:0;background:#EEF7F7;color:#0B3B45;font:16px/1.65 "Plus Jakarta Sans",system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:40px 22px 64px}
a{color:#0B6670} h1{font-size:30px;line-height:1.25;margin:.2em 0 .3em} h2{font-size:20px;margin:1.8em 0 .3em}
.top{display:flex;gap:18px;align-items:center;margin-bottom:28px;font-weight:700}
.top a{text-decoration:none} .muted{color:#4B7380;font-size:14px}
ul,ol{padding-left:1.3em} footer{margin-top:48px;font-size:14px;color:#4B7380}
.answer{background:#fff;border:1px solid #D4E7E7;border-left:4px solid #0B6670;border-radius:10px;padding:14px 18px;margin:18px 0 8px}
table{width:100%;border-collapse:collapse;background:#fff;font-size:15px;margin:12px 0}
th,td{border:1px solid #D4E7E7;padding:8px 10px;text-align:left;vertical-align:top} th{background:#E1F0F0}
pre{white-space:pre-wrap;background:#0B3B45;color:#EEF7F7;padding:16px;border-radius:10px;font:14px/1.55 ui-monospace,Menlo,Consolas,monospace;overflow-x:auto}
.cta{background:#fff;border:1px solid #D4E7E7;border-radius:14px;padding:18px 20px;margin:36px 0 8px}
.btn{display:inline-block;background:#FF7A59;color:#0B3B45;padding:10px 18px;border-radius:12px;font-weight:800;text-decoration:none}
.rel li{margin:.3em 0}`;
const FAVICON = `<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-180.png">`;
const nav = `<div class="top"><a href="/">← Demoripple</a><a href="/learn" style="margin-left:auto;padding:12px 6px">Guides</a><a href="${CTA_HREF}" style="background:#FF7A59;color:#0B3B45;padding:10px 16px;border-radius:12px;font-weight:800">${CTA_TEXT}</a></div>`;
const foot = `<footer><a href="/about">About</a> · <a href="/learn">Guides</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/faq">FAQ</a> · <a href="/support">Support</a> · Demoripple</footer>`;
const head = (url, title, desc, ld) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Demoripple</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="article"><meta property="og:site_name" content="Demoripple"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${FAVICON}<style>${CSS}</style></head><body><main>
${nav}
`;

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
mkdirSync(join(root, "learn"), { recursive: true });

for (const p of PAGES) {
  const url = `${SITE}/learn/${p.slug}`;
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "Article", "@id": url + "#article", headline: p.h1, description: p.desc, url, mainEntityOfPage: url, datePublished: DATE, dateModified: DATE, inLanguage: "en", image: SITE + "/og.png", author: { "@type": "Organization", name: "Demoripple", url: SITE }, publisher: { "@type": "Organization", name: "Demoripple", url: SITE } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Demoripple", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Guides", item: SITE + "/learn" },
      { "@type": "ListItem", position: 3, name: p.h1, item: url } ] },
    { "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ] };
  const body = `<h1>${esc(p.h1)}</h1><p class="muted">Updated ${DATE} · By Demoripple</p>
<div class="answer"><strong>Short answer:</strong> ${p.answer}</div>
${p.sections.map(([h, html]) => `<h2>${esc(h)}</h2>\n${html}`).join("\n")}
${cta("Want the video without the editing?")}
<h2>Frequently asked questions</h2>
${p.faq.map(([q, a]) => `<h3 style="font-size:17px;margin:1.2em 0 .2em">${esc(q)}</h3><p>${esc(a)}</p>`).join("\n")}
<h2>Related guides</h2><ul class="rel">${p.related.map((s) => `<li><a href="/learn/${s}">${esc(bySlug[s].h1)}</a></li>`).join("")}</ul>
${foot}
</main></body></html>
`;
  writeFileSync(join(root, "learn", p.slug + ".html"), head(url, p.title, p.desc, ld) + body);
  console.log("Wrote learn/" + p.slug + ".html (" + strip(body).split(" ").length + " words)");
}

// Index page
const idxUrl = SITE + "/learn";
const idxDesc = "Practical guides to making SaaS product demo videos: scripts, length, voiceover, and the difference between a marketing demo and a tutorial.";
const idxLd = { "@context": "https://schema.org", "@type": "CollectionPage", name: "Demoripple guides", url: idxUrl, description: idxDesc, inLanguage: "en", hasPart: PAGES.map((p) => ({ "@type": "Article", headline: p.h1, url: `${SITE}/learn/${p.slug}` })) };
writeFileSync(join(root, "learn.html"), head(idxUrl, "Guides to making product demo videos", idxDesc, idxLd).replace('og:type" content="article"', 'og:type" content="website"') + `<h1>Guides to making product demo videos</h1><p>Practical, step-by-step guides for SaaS founders and small teams.</p><ul class="rel">${PAGES.map((p) => `<li><a href="/learn/${p.slug}"><strong>${esc(p.h1)}</strong></a><br><span class="muted">${esc(p.desc)}</span></li>`).join("")}</ul>${cta("Ready to make your first demo?")}${foot}</main></body></html>\n`);
console.log("Wrote learn.html");

// Sitemap: keep the existing entries, add or refresh the guide URLs.
import { readFileSync } from "node:fs";
const smPath = join(root, "sitemap.xml");
let sm = readFileSync(smPath, "utf8").replace(/\s*<url><loc>https:\/\/demoripple\.app\/learn[^<]*<\/loc>.*?<\/url>/g, "");
const entries = [`${SITE}/learn`, ...PAGES.map((p) => `${SITE}/learn/${p.slug}`)].map((u) => `  <url><loc>${u}</loc><lastmod>${DATE}</lastmod><changefreq>monthly</changefreq><priority>${u.endsWith("/learn") ? "0.7" : "0.8"}</priority></url>`).join("\n");
sm = sm.replace("</urlset>", entries + "\n</urlset>");
writeFileSync(smPath, sm);
console.log("Updated sitemap.xml");

// llms.txt: list the guides once.
const llmPath = join(root, "llms.txt");
let llm = readFileSync(llmPath, "utf8").replace(/\n## Guides[\s\S]*?(?=\n## |$)/, "");
llm = llm.replace("\n## Contact", "\n## Guides" + "\n" + PAGES.map((p) => `- [${p.h1}](${SITE}/learn/${p.slug}): ${p.desc}`).join("\n") + "\n\n## Contact");
writeFileSync(llmPath, llm);
console.log("Updated llms.txt");
