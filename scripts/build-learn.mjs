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
  title: "How to make a SaaS demo video: 2026 guide",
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
    ["How Demoripple fits in", `<p>Demoripple is built for steps 4 to 6. You upload or record your screen, add your brand kit and product notes, and it writes a script from the recording. You read and edit the script, and nothing is voiced until you approve it. Then it adds an AI narration, your branding and one of six templates, and renders the video. Your first video is free, and after that there are two plans: Starter at ₹499 per month for 10 minutes of finished video, and Pro at ₹1,499 per month for 45 minutes. Scripts and voices can contain mistakes, so always watch the full video before you publish it.</p>`],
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
  title: "Product demo script template for SaaS",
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
  title: "How long should a product demo video be?",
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
  title: "Marketing demo vs tutorial video: which first?",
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
  title: "How to add AI voiceover to a screen recording",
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
{
  slug: "how-to-record-your-screen-for-a-product-demo",
  date: "2026-12-06", cat: "Make a demo",
  title: "How to record your screen for a product demo",
  h1: "How to record your screen for a product demo: setup, settings and habits",
  desc: "How to record your screen for a product demo video: built-in recorders for Windows and Mac, window size, cursor habits, demo data and what to fix before you hit record.",
  answer: "To record your screen for a product demo, use a built-in recorder or a screen recording tool, set the window to a standard size such as 1920 by 1080, load realistic demo data, close notifications, and record one slow, continuous pass through a single flow without talking. Add the voice and branding afterwards.",
  sections: [
    ["Choose a recorder", `<p>You do not need special software to start. Windows has Xbox Game Bar (open it with Win + G, or start and stop recording with Win + Alt + R). On a Mac, press Shift + Command + 5 to open the screenshot and recording toolbar. Browsers and many screen recording tools can also capture a single tab or window. Pick whichever you will actually use, because a simple tool you use beats a powerful one you avoid.</p><p>Whatever you choose, record the screen only. A separate voiceover is easier to fix than a live commentary. See <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">how to add an AI voiceover to a screen recording</a>.</p>`],
    ["Set up the screen", `<ul><li><strong>Window size.</strong> Record at a common size such as 1920 by 1080, or crop to just the app window. Avoid recording a huge monitor, because text becomes tiny when the video plays on a phone.</li><li><strong>Zoom.</strong> Raise the browser zoom to 110 or 125 percent so buttons and labels are readable.</li><li><strong>Theme.</strong> Choose one theme and stay on it. Switching between light and dark inside one video looks like an error.</li><li><strong>Notifications.</strong> Turn on Do Not Disturb. A message pop-up in the middle of the recording means a retake.</li></ul>`],
    ["Prepare realistic demo data", `<p>Empty dashboards say nothing and real customer data is a privacy risk. Create a demo account with believable but invented names, numbers and records. Make sure the data supports the story you are telling: if the video says "see which customers are at risk", the screen should contain a few at-risk customers.</p>`],
    ["Record with calm hands", `<ul><li>Move the cursor slowly and in straight lines. Fast, circling movements are hard to follow.</li><li>Pause for a second after each important click so the viewer can see what changed.</li><li>Scroll slowly and stop on what you want people to read.</li><li>Do not narrate while recording. Pauses are fine and can be tightened later.</li><li>If you make a mistake, pause, then redo that step. You can cut the gap afterwards.</li></ul>`],
    ["Record one flow, not the whole product", `<p>Decide the single flow before you start, for example "create a project and invite a teammate". Record it from start to finish. If you need to show a second flow, record it separately so each video does one job. The <a href="/learn/how-to-make-a-saas-product-demo-video-2026">step-by-step demo guide</a> explains how to pick the flow.</p>`],
    ["Check the file before moving on", `<p>Play the recording back at full screen. Look for cursor jitter, hidden personal data in tabs or bookmarks, and moments that are too fast to read. Keep the original file untouched and work from a copy. A clean recording makes every later step, from the script to the final render, easier.</p>`],
    ["Where Demoripple fits", `<p>Demoripple starts from your recording. Upload the screen recording, add your brand kit and product notes, and it drafts a script from what happens on screen. You edit and approve the script before anything is voiced. Your first video is free. AI scripts can contain mistakes, so always check the script against your product.</p>`],
  ],
  faq: [
    ["What resolution should I record a product demo in?", "1920 by 1080 is a safe choice. Zoom the browser or app a little so text stays readable on small screens."],
    ["Should I talk while I record my screen?", "For demos you plan to edit or voice later, no. Record the screen quietly and add the narration afterwards, so you can fix the script without recording again."],
    ["How do I stop my cursor from looking messy?", "Move slowly in straight lines, pause after each click, and avoid circling the cursor around the screen."],
    ["Can I use a built-in recorder?", "Yes. Xbox Game Bar on Windows and the Shift + Command + 5 toolbar on a Mac are enough for a first demo."],
  ],
  related: ["how-to-make-a-saas-product-demo-video-2026", "product-demo-script-template-for-saas", "product-demo-video-checklist-before-you-publish"],
},
{
  slug: "saas-onboarding-video-what-to-include",
  date: "2026-12-06", cat: "Use cases",
  title: "SaaS onboarding video: what to include",
  h1: "SaaS onboarding video: what to include and how to structure it",
  desc: "What a SaaS onboarding video should include: the first result a new user needs, a short structure, how long to make it, where to place it and how to keep it up to date.",
  answer: "A SaaS onboarding video should help a new user reach their first useful result, not tour every feature. Open with what they will have by the end, show the two to four steps that get them there, finish by confirming the result and pointing to the next step, and keep it to two to five minutes.",
  sections: [
    ["Start from the first result", `<p>Ask what a new user must achieve to feel the product is worth it. For a reporting tool it might be "connect a data source and see the first chart". For a scheduling tool, "create a booking page and share the link". Build the video around that single outcome. Everything else can wait for a later video.</p>`],
    ["A simple structure", `<ol><li><strong>The outcome (10 seconds).</strong> "In the next three minutes you will connect your data and see your first report."</li><li><strong>Before you start (15 seconds).</strong> What the user needs on hand, such as an API key or a CSV file.</li><li><strong>The steps (the main part).</strong> Two to four steps, each ending in something visible on screen.</li><li><strong>The result (15 seconds).</strong> Show the finished outcome and say it is done.</li><li><strong>Next step (10 seconds).</strong> Point to one next action, such as inviting a teammate.</li></ol><p>This is a tutorial, not a sales pitch. If you are unsure of the difference, read <a href="/learn/marketing-demo-vs-tutorial-video-which-to-make">marketing demo vs tutorial video</a>.</p>`],
    ["How long should it be?", `<p>Two to five minutes is a practical range, as a rule of thumb. If setup needs more, split it into chapters of two to five minutes so people can jump to the part they need. The <a href="/learn/how-long-should-a-product-demo-video-be">length guide</a> has word counts for each duration.</p>`],
    ["Write it for someone who is slightly lost", `<p>Use the same words your interface uses so users can match the narration to the labels on screen. Say where to click ("select Settings in the left menu") instead of only what to do. Pause after each step. Avoid jargon the user has not met yet.</p>`],
    ["Where to put it", `<ul><li>In the welcome email, linked to the first-result video.</li><li>On the empty state of the main screen, where a new user lands.</li><li>In the help centre next to the matching article.</li><li>In a checklist inside the product, one video per step.</li></ul>`],
    ["Keep it from going stale", `<p>An onboarding video that shows an old interface causes confusion and support tickets. When the interface changes, re-record the affected steps and update the script. Keep the original recording and the script together so refreshing a video takes minutes, not a day.</p>`],
    ["Making it with Demoripple", `<p>Record the setup flow once, add your brand kit and your product notes, and Demoripple drafts a script from the recording. You edit it, approve it, choose a narration voice and render a branded video. When your interface changes, you can record the changed steps and render again. Your first video is free, and plans start at ₹499 per month for 10 minutes. Always watch the full video before you share it.</p>`],
  ],
  faq: [
    ["What should a SaaS onboarding video cover?", "The first useful result a new user needs, with only the two to four steps that get them there."],
    ["How long should an onboarding video be?", "Two to five minutes is a practical range. Split longer setup into chapters."],
    ["Should onboarding videos be narrated?", "Narration helps users follow along, and captions help those watching without sound. Either way, match the words to the labels on screen."],
    ["How often should I update onboarding videos?", "Whenever the interface or the steps change in a way that makes the video wrong."],
  ],
  related: ["marketing-demo-vs-tutorial-video-which-to-make", "how-long-should-a-product-demo-video-be", "how-to-make-a-product-feature-announcement-video"],
},
{
  slug: "how-to-make-a-product-feature-announcement-video",
  date: "2026-12-06", cat: "Use cases",
  title: "How to make a product feature announcement video",
  h1: "How to make a product feature announcement video",
  desc: "How to make a short feature announcement or release-note video: what to show, a 30 to 60 second script structure, where to post it and how to update it.",
  answer: "A feature announcement video should show what changed, who it helps and how to use it, in 30 to 60 seconds. Open with the problem the feature solves, show it working once, say where to find it, and end with one call to action. Record only the new part of the product.",
  sections: [
    ["Decide what the announcement is for", `<p>Release notes tell people what changed. A video should show why they should care. Pick the one feature that matters most to your users and lead with it. A release with ten small changes is better served by a written changelog and a short video on the one that people will notice.</p>`],
    ["A 30 to 60 second structure", `<pre>SCENE 1: THE PROBLEM (0-6s, about 15 words)
"Until now, [painful task] meant [old way]."

SCENE 2: THE NEW THING (6-15s, about 25 words)
"Today we are adding [feature], so you can [result]."

SCENE 3: SHOW IT (15-40s, about 60 words)
Record the feature in use, one realistic example,
narrating each click in a few words.

SCENE 4: WHERE TO FIND IT (40-50s, about 25 words)
"You will find it under [menu]. It is available on [plan]."

SCENE 5: NEXT STEP (50-60s, about 20 words)
"Try it today, and tell us what you think."</pre><p>The word counts assume a speaking pace of roughly 140 to 160 words per minute. See the <a href="/learn/product-demo-script-template-for-saas">full demo script template</a> for a longer format.</p>`],
    ["Record only what is new", `<p>Do not walk through the whole product. Start the recording at the screen where the feature lives, use realistic demo data, and finish when the result appears. Follow the habits in <a href="/learn/how-to-record-your-screen-for-a-product-demo">how to record your screen for a product demo</a>.</p>`],
    ["Where to publish", `<ul><li>In the release email, with the video as the first thing people see.</li><li>On your changelog or release-notes page, next to the written notes.</li><li>In an in-app announcement for existing users.</li><li>On social channels, cut to the first 30 seconds.</li></ul>`],
    ["Keep a reusable template", `<p>If you ship often, reuse the same intro, colours, voice and closing line for every announcement. Viewers then recognise your releases, and each new video only needs a new recording and a short script.</p>`],
    ["With Demoripple", `<p>Upload the recording of the new feature, and Demoripple drafts the script from what happens on screen and your product notes. You approve it before it is voiced, pick a voice and render in your brand colours. Scripts and voices can contain mistakes, so check the finished video before you post it.</p>`],
  ],
  faq: [
    ["How long should a feature announcement video be?", "Thirty to 60 seconds is a practical range, because the viewer already knows the product."],
    ["What should I show in a release video?", "The one feature that matters most, working once with a realistic example, and where to find it."],
    ["Do I need a script for a short video?", "Yes. Even 40 words written down keeps it focused and makes the narration easy to change."],
    ["Should every release have a video?", "Not necessarily. Use a video for changes users will notice and a written changelog for small ones."],
  ],
  related: ["saas-onboarding-video-what-to-include", "how-to-record-your-screen-for-a-product-demo", "how-long-should-a-product-demo-video-be"],
},
{
  slug: "how-to-make-a-sales-demo-video-for-outreach",
  date: "2026-12-06", cat: "Use cases",
  title: "How to make a sales demo video for outreach",
  h1: "How to make a short sales demo video for outreach and follow-ups",
  desc: "How to make a short sales demo video for cold outreach and follow-ups: pick one problem, personalise the opening, keep it to 45 to 90 seconds and end with one ask.",
  answer: "A sales demo video for outreach should be 45 to 90 seconds, built around one problem the prospect has. Open by naming that problem, show one result in the product, and end with a single ask such as a call or a trial. Reuse one recording and change only the opening line for each segment.",
  sections: [
    ["What a sales demo video is for", `<p>The job is not to show everything. It is to make a busy person think "this could solve my problem" and take one next step. Compare it with a link to your homepage: the video shows the result instead of asking the prospect to find it.</p>`],
    ["Pick one problem per segment", `<p>If you sell to several kinds of buyer, make one short video per problem, not one video for everyone. For example, one for ops teams about saving time on reporting and one for founders about seeing revenue at a glance. The recording can be the same flow. Only the opening line and the result you highlight change.</p>`],
    ["A 60 second structure", `<ol><li><strong>Name their problem (5 to 8 seconds).</strong> "Teams like yours often spend Monday morning building the same report by hand."</li><li><strong>Show the result (30 to 40 seconds).</strong> One flow in the product, ending in the outcome.</li><li><strong>Add a proof point (5 to 10 seconds).</strong> A real fact you can support, such as the time it saves in a case you have measured. Do not invent numbers.</li><li><strong>One ask (5 to 8 seconds).</strong> "If that is useful, reply and I will set up a call."</li></ol><p>See the <a href="/learn/how-long-should-a-product-demo-video-be">length guide</a> for word counts that fit these timings.</p>`],
    ["Make it feel personal without re-recording", `<p>Change the first line for each prospect or segment, and keep the rest. If your tool lets you edit the script and render again, you can produce a new version in minutes. Mention the prospect's role or industry, never details you cannot confirm.</p>`],
    ["Delivery tips", `<ul><li>Put a descriptive thumbnail or the first frame in the email, so people know it is a video.</li><li>Keep the message short and name the length: "a 60 second video".</li><li>Do not attach large files. Link to a hosted video.</li><li>Follow up once with a different angle, not the same video again.</li></ul>`],
    ["Using Demoripple for this", `<p>Record the flow once. Add your product notes so the script uses your real feature names, approve it, and render. Make a copy of the script with a different opening line for each segment. Plans start at ₹499 per month for 10 minutes, which fits a handful of short outreach videos. Check each video before you send it.</p>`],
  ],
  faq: [
    ["How long should a sales demo video be?", "For outreach, 45 to 90 seconds is a practical range, as a rule of thumb. Longer videos suit prospects who have already shown interest."],
    ["Should I personalise every outreach video?", "Personalise the opening line and the result you highlight for each segment. Reuse the same recording."],
    ["What should the call to action be?", "One clear ask: a reply, a call booking or a trial sign-up, not all three."],
    ["Do I need to be on camera?", "No. A narrated screen recording is enough, and often clearer for software."],
  ],
  related: ["marketing-demo-vs-tutorial-video-which-to-make", "product-demo-script-template-for-saas", "product-demo-video-checklist-before-you-publish"],
},
{
  slug: "how-to-add-captions-to-a-product-demo-video",
  date: "2026-12-06", cat: "Scripts and voice",
  title: "How to add captions to a product demo video",
  h1: "How to add captions to a product demo video",
  desc: "How to add captions to a product demo video: why they help, burned-in captions versus caption files, writing readable lines and checking them before you publish.",
  answer: "To add captions to a product demo video, start from the script, break it into short lines of one to two sentences, time each line to the audio, and either burn the captions into the video or upload a caption file such as SRT to the platform. Check spelling of product names and keep lines easy to read.",
  sections: [
    ["Why captions matter for demos", `<p>Many people watch videos with the sound off, for example at work or on a phone. Captions let them follow your demo anyway. They also help viewers who are deaf or hard of hearing, and those who find a second language easier to read than to hear. Captions are a basic part of making a video accessible.</p>`],
    ["Two ways to add them", `<table><thead><tr><th></th><th>Burned-in captions</th><th>Caption file (such as SRT)</th></tr></thead><tbody><tr><td>What it is</td><td>Text drawn on the video itself</td><td>A separate text file with timings</td></tr><tr><td>Works everywhere</td><td>Yes, always visible</td><td>Only where the player supports it</td></tr><tr><td>Viewer can turn off</td><td>No</td><td>Yes</td></tr><tr><td>Style control</td><td>Full: font, colour, position</td><td>Limited by the player</td></tr><tr><td>Good for</td><td>Social posts, ads, autoplay on mute</td><td>Hosted video on your site or a video platform</td></tr></tbody></table><p>You can also do both: burn in for social posts and upload a file for the hosted version.</p>`],
    ["Write captions people can read", `<ul><li>Keep each caption to one or two short lines.</li><li>Break at natural pauses, not in the middle of a phrase.</li><li>Show each caption long enough to read it, usually at least a second.</li><li>Keep captions away from the part of the screen where the action happens.</li><li>Use the exact spelling of your product and feature names.</li></ul>`],
    ["Start from your script", `<p>If you wrote a script first, as in our <a href="/learn/product-demo-script-template-for-saas">script template</a>, you already have clean text. Split it into caption lines and attach timing from the audio. Auto-generated captions from the audio are a useful first draft, but they often misspell product names, so correct them by hand.</p>`],
    ["Check before you publish", `<ol><li>Watch the video once with sound off and make sure it still makes sense.</li><li>Check names, numbers and punctuation.</li><li>Confirm that captions are readable on a phone screen.</li><li>Make sure they do not cover buttons or text you are pointing at.</li></ol>`],
    ["With Demoripple", `<p>Demoripple builds captions into the rendered video from your approved script, in your brand colours. Because the captions come from the script you reviewed, product names are spelled the way you wrote them. As with every AI-assisted video, watch it end to end before you publish.</p>`],
  ],
  faq: [
    ["Should I burn captions into my demo video?", "Burn them in for social and autoplay-on-mute placements. Use a caption file on platforms where viewers can toggle them."],
    ["What is an SRT file?", "A plain text caption file that lists each caption with its start and end time. Many video platforms accept it."],
    ["Are auto-generated captions good enough?", "They are a useful first draft, but check product names and numbers by hand before publishing."],
    ["How long should each caption show?", "Long enough to read comfortably, usually at least a second for short lines."],
  ],
  related: ["how-to-add-ai-voiceover-to-a-screen-recording", "product-demo-script-template-for-saas", "product-demo-video-checklist-before-you-publish"],
},
{
  slug: "product-demo-video-checklist-before-you-publish",
  date: "2026-12-06", cat: "Make a demo",
  title: "Product demo video checklist: before you publish",
  h1: "Product demo video checklist: 20 things to check before you publish",
  desc: "A product demo video checklist covering goal, recording, script, voice, captions, branding, accuracy and publishing, to run through before you share a demo.",
  answer: "Before you publish a product demo video, check that it has one clear goal, a clean recording with realistic data, a script that matches the screen, a voice that pronounces your names correctly, readable captions, consistent branding, accurate claims and one call to action. Watch it once in full with sound on and once with sound off.",
  sections: [
    ["Goal and audience", `<ol><li>The video has one goal that fits in a sentence.</li><li>It is made for one kind of viewer.</li><li>The length fits where it will be used. See <a href="/learn/how-long-should-a-product-demo-video-be">how long a demo video should be</a>.</li></ol>`],
    ["Recording", `<ol start="4"><li>The recording shows one flow from start to finish.</li><li>The screen uses realistic, invented demo data with no real customer information.</li><li>No notifications, personal tabs, bookmarks or private emails are visible.</li><li>Text is readable at phone size.</li><li>The cursor moves slowly and pauses after clicks. See <a href="/learn/how-to-record-your-screen-for-a-product-demo">recording tips</a>.</li></ol>`],
    ["Script and voice", `<ol start="9"><li>Each line describes a benefit or a result, not only a click.</li><li>The words match what is on screen at that moment.</li><li>Product names, acronyms and numbers are pronounced correctly.</li><li>The pace is comfortable, roughly 140 to 160 words per minute.</li><li>If the voice is AI-generated, your disclosure policy is followed. See <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">adding an AI voiceover</a>.</li></ol>`],
    ["Captions and branding", `<ol start="14"><li>Captions are accurate and easy to read. See <a href="/learn/how-to-add-captions-to-a-product-demo-video">adding captions</a>.</li><li>Logo, colours and fonts match your brand.</li><li>The video opens on something useful, not a long logo animation.</li></ol>`],
    ["Accuracy and publishing", `<ol start="17"><li>Every claim in the script is true of the product today.</li><li>There is exactly one call to action at the end.</li><li>You watched the final video once with sound on and once with sound off.</li><li>You know where it will live and when you will update it.</li></ol>`],
    ["Review AI output carefully", `<p>If an AI tool wrote the script or the voice, treat the result as a draft. AI can misstate a feature or mispronounce a name. Demoripple makes you approve the script before anything is voiced, but the final check of the finished video is still yours.</p>`],
  ],
  faq: [
    ["What should I check before publishing a demo video?", "The goal, recording quality, script accuracy, voice pronunciation, captions, branding and call to action, then watch it with sound on and off."],
    ["How do I make sure no private data is in the recording?", "Use a demo account with invented data, close unrelated tabs and turn on Do Not Disturb before recording."],
    ["Do I need to tell viewers the voice is AI?", "Check the rules of the platform where you publish and your own policy. Many require or recommend disclosure."],
    ["How often should I re-check an old demo?", "Whenever your interface or pricing changes, and at least every few months."],
  ],
  related: ["how-to-make-a-saas-product-demo-video-2026", "how-to-record-your-screen-for-a-product-demo", "how-to-add-captions-to-a-product-demo-video"],
},
{
  slug: "demoripple-vs-loom-for-product-demo-videos",
  date: "2026-12-06", cat: "Compare and choose",
  title: "Demoripple vs Loom for product demo videos",
  h1: "Demoripple vs Loom: which is better for product demo videos?",
  desc: "Demoripple vs Loom compared for product demo videos: what each is built for, how pricing works, editing, branding and narration, and when to choose which.",
  answer: "Loom is built for recording and sharing quick videos of yourself and your screen, usually as messages inside a team. Demoripple is built to turn a screen recording into a finished, branded demo video with a script you approve and an AI narration. Choose Loom for fast async updates and Demoripple for polished product demos you will publish.",
  sections: [
    ["What each tool is for", `<p><strong>Loom</strong> is a video messaging tool. You hit record, talk through what is on your screen, and share a link. That is excellent for bug reports, walkthroughs for a colleague and quick updates.</p><p><strong>Demoripple</strong> starts from a screen recording you have already made. It drafts a script from what happens on screen and your product notes, you edit and approve the script, and it renders a video with an AI voice, your brand colours and one of six templates. It is meant for videos you put on a homepage, in outreach or in onboarding.</p>`],
    ["Side by side", `<table><thead><tr><th></th><th>Loom</th><th>Demoripple</th></tr></thead><tbody><tr><td>Main job</td><td>Record and share quick videos</td><td>Produce a finished, branded demo video</td></tr><tr><td>Starting point</td><td>You record yourself talking</td><td>You upload a silent screen recording</td></tr><tr><td>Script</td><td>You speak it live</td><td>Drafted from the recording and your notes; you approve it before voicing</td></tr><tr><td>Voice</td><td>Your own voice</td><td>AI narration, chosen from a voice list</td></tr><tr><td>Branding</td><td>Workspace branding; removing Loom branding is listed on its paid plans</td><td>Your brand kit applied to six templates</td></tr><tr><td>How pricing is measured</td><td>Per user per month</td><td>Per month, by minutes of finished video</td></tr></tbody></table><p>Loom details are from the Loom pricing page on 6 December 2026. Plans change, so check their site before you decide.</p>`],
    ["Pricing models are different", `<p>On its pricing page Loom lists a free Starter plan (25 videos, with recordings of up to five minutes), a Business plan at $18 per user per month, and a Business plus AI plan at $24 per user per month, with an Enterprise option for larger organisations. Pricing is based on how many people on your team record.</p><p>Demoripple has two monthly plans priced by the minutes of finished video you render: Starter at ₹499 for 10 minutes and Pro at ₹1,499 for 45 minutes, after a free first video. It does not charge per team member recording, because you usually need only a few finished videos, not a video per person. The currencies differ, so compare the model rather than the numbers.</p>`],
    ["Choose Loom when", `<ul><li>You want to send a quick explanation to a colleague or customer today.</li><li>Your own voice and face matter more than polish.</li><li>Many people on your team will record videos regularly.</li><li>You need comments and reactions on videos inside a team.</li></ul>`],
    ["Choose Demoripple when", `<ul><li>You need a polished video for your homepage, outreach or onboarding.</li><li>You want the same brand look and voice on every video.</li><li>You would rather edit a written script than record several takes.</li><li>You need to update a video when your interface changes without re-recording your voice.</li></ul>`],
    ["Using both", `<p>The tools do not compete for every job. Many teams use a recorder like Loom for quick messages and Demoripple for the handful of published demos. You can even record the screen with any tool, including Loom or the built-in recorders described in <a href="/learn/how-to-record-your-screen-for-a-product-demo">how to record your screen for a product demo</a>, and upload the file to Demoripple.</p>`],
    ["Limits to know", `<p>Demoripple needs a screen recording to start and generates AI narration, so scripts and voices can contain mistakes. Review the whole video before you publish. It is not designed for live, spontaneous messages. For a wider comparison with other demo tools, see the <a href="/blog/trupeer-clueso-supademo-alternatives">Trupeer, Clueso, Supademo and Demoripple comparison</a>.</p>`],
  ],
  faq: [
    ["Is Loom good for product demo videos?", "Loom is good for quick, personal screen videos. For a polished, branded demo you will publish, a tool that edits a script, adds narration and applies branding fits better."],
    ["Can I upload a Loom recording to Demoripple?", "You can upload any screen recording file. Download the video from Loom if your plan allows downloads, or record with another tool."],
    ["How does Demoripple pricing differ from Loom?", "Loom prices by user. Demoripple prices by minutes of finished video per month."],
    ["Do I need to speak to use Demoripple?", "No. You record the screen silently and the narration is generated from the script you approve."],
  ],
  related: ["screen-recorder-vs-demo-video-maker", "how-to-make-a-saas-product-demo-video-2026", "how-to-record-your-screen-for-a-product-demo"],
},
{
  slug: "screen-recorder-vs-demo-video-maker",
  date: "2026-12-06", cat: "Compare and choose",
  title: "Screen recorder vs demo video maker",
  h1: "Screen recorder vs demo video maker: which do you need?",
  desc: "The difference between a screen recorder and a product demo video maker, what each produces, and how to decide which one, or both, your team needs.",
  answer: "A screen recorder captures what happens on your screen. A demo video maker turns that footage into a finished video with a script, narration, branding and structure. If you only need a quick shared clip, a recorder is enough. If you are publishing the video for customers, you need a demo video maker, or an editor you drive by hand.",
  sections: [
    ["What a screen recorder gives you", `<p>A screen recorder produces a raw video of your screen, sometimes with your voice and webcam. It is fast and free or cheap. Windows and Mac both include basic recorders. What you get is exactly what you did, including every pause and mistake.</p>`],
    ["What a demo video maker adds", `<ul><li><strong>A script.</strong> Words matched to each moment on screen.</li><li><strong>Narration.</strong> A clean voice, often AI-generated, that you can change by editing text.</li><li><strong>Timing.</strong> The footage is slowed, held or trimmed so words land on the right action.</li><li><strong>Branding.</strong> Logo, colours, intro and outro cards that match your company.</li><li><strong>Consistency.</strong> The same look across every video you publish.</li></ul>`],
    ["Side by side", `<table><thead><tr><th></th><th>Screen recorder</th><th>Demo video maker</th></tr></thead><tbody><tr><td>Output</td><td>Raw recording</td><td>Finished, branded video</td></tr><tr><td>Effort per video</td><td>Low to record, high to polish</td><td>Moderate: record, review the script, render</td></tr><tr><td>Best for</td><td>Internal updates, quick walkthroughs</td><td>Homepage, outreach, onboarding, launches</td></tr><tr><td>Fixing a mistake</td><td>Re-record</td><td>Edit the script and re-render</td></tr><tr><td>Updating after a change</td><td>Re-record everything</td><td>Re-record the changed part and re-render</td></tr></tbody></table>`],
    ["A simple decision rule", `<ol><li>Will customers or prospects watch it? If yes, you need more than a raw recording.</li><li>Will it need updating when the product changes? If yes, a script you can edit saves time.</li><li>Is it a one-off message to one person? Then a recorder is enough.</li></ol>`],
    ["You usually need both", `<p>A demo video maker does not replace the recorder. You still record the screen, ideally following <a href="/learn/how-to-record-your-screen-for-a-product-demo">these recording habits</a>, and then let the maker handle the script, voice and look. For a direct example, see <a href="/learn/demoripple-vs-loom-for-product-demo-videos">Demoripple vs Loom</a>.</p>`],
    ["How Demoripple fits", `<p>Demoripple is the demo video maker in this picture. Upload a silent recording, add your brand kit and notes, edit the script it drafts, approve it, and render. Your first video is free. Review the finished video before you publish it, because AI scripts and voices can make mistakes.</p>`],
  ],
  faq: [
    ["What is the difference between a screen recorder and a video editor?", "A recorder captures the screen. An editor lets you cut, add audio and text by hand. A demo video maker automates the script, voice, timing and branding."],
    ["Can I make a demo video with only a screen recorder?", "Yes, if you are comfortable speaking live and accept a rough result. For a polished, branded video you will need editing or a demo video maker."],
    ["Is a demo video maker the same as an interactive demo tool?", "No. An interactive demo lets the viewer click through screenshots. A demo video maker produces a narrated video."],
    ["Do I still need to record my screen?", "Yes. The recording is the raw footage that the demo video maker builds on."],
  ],
  related: ["demoripple-vs-loom-for-product-demo-videos", "how-to-make-a-saas-product-demo-video-2026", "product-demo-video-vs-interactive-product-tour"],
},
{
  slug: "product-demo-video-vs-interactive-product-tour",
  date: "2026-12-06", cat: "Compare and choose",
  title: "Product demo video vs interactive product tour",
  h1: "Product demo video vs interactive product tour: when to use each",
  desc: "A product demo video and an interactive product tour do different jobs. Compare them by viewer control, effort, upkeep and best use, and decide which to build first.",
  answer: "A product demo video is a narrated recording the viewer watches. An interactive product tour lets the viewer click through screens at their own pace. Use a video when you want to explain a story and show a result quickly. Use an interactive tour when viewers want to explore and try the flow themselves.",
  sections: [
    ["What each one is", `<p>A <strong>demo video</strong> is linear: you control the order, pace and message. A <strong>product tour</strong> is interactive: the viewer clicks hotspots or steps through screens, often built from screenshots or captured pages.</p>`],
    ["Side by side", `<table><thead><tr><th></th><th>Demo video</th><th>Interactive tour</th></tr></thead><tbody><tr><td>Viewer control</td><td>Press play, pause, skip</td><td>Click through at their pace</td></tr><tr><td>Storytelling</td><td>Strong: voice, pacing, emphasis</td><td>Weaker: viewer may skip around</td></tr><tr><td>Reach</td><td>Plays anywhere video plays, including social and email</td><td>Needs an embed or link and a tour viewer</td></tr><tr><td>Effort to build</td><td>Record once, write a script</td><td>Capture each step and add hotspots</td></tr><tr><td>Updating</td><td>Re-record the changed part and re-render</td><td>Recapture the changed screens</td></tr><tr><td>Best for</td><td>Homepage, outreach, launches, ads</td><td>Evaluation by people who want to explore</td></tr></tbody></table>`],
    ["When a video is the better first choice", `<ul><li>Strangers need a clear explanation in under two minutes.</li><li>You want to post it on social channels or in email.</li><li>Your product value is easiest to see in motion, such as a workflow or a report being built.</li></ul>`],
    ["When a tour is the better first choice", `<ul><li>Buyers are evaluating and want to try the flow without signing up.</li><li>The product has many paths, and different people care about different parts.</li><li>You want to collect data on which steps viewers click.</li></ul>`],
    ["Use them together", `<p>A short video on the homepage explains the product. A tour deeper in the site lets evaluators explore. Start with the video, because the same recording and script help you everywhere. See the <a href="/learn/how-to-make-a-saas-product-demo-video-2026">demo video guide</a> and <a href="/learn/marketing-demo-vs-tutorial-video-which-to-make">marketing demo vs tutorial</a>.</p>`],
    ["Where Demoripple fits", `<p>Demoripple makes the video. It does not build clickable tours. Upload a recording, approve the script, and it renders a narrated, branded video. Always review the finished video before publishing.</p>`],
  ],
  faq: [
    ["Is an interactive demo better than a video?", "Neither is better for every case. A video tells a story quickly. An interactive tour suits viewers who want to explore."],
    ["Which is faster to make?", "A video from one recording and a short script is usually faster than capturing and annotating every step of a tour."],
    ["Can I use a video inside a product tour?", "Yes. Many teams put a short video at the start of a tour to explain the goal."],
    ["Do product tours work on social media?", "Videos do. Interactive tours need a link and a viewer, so they fit a website better."],
  ],
  related: ["screen-recorder-vs-demo-video-maker", "marketing-demo-vs-tutorial-video-which-to-make", "how-to-make-a-saas-product-demo-video-2026"],
},
{
  slug: "how-to-write-a-product-demo-script-from-a-screen-recording",
  date: "2026-12-06", cat: "Scripts and voice",
  title: "How to write a demo script from a screen recording",
  h1: "How to write a product demo script from a screen recording",
  desc: "How to write a product demo script from a screen recording: watch and mark steps, write one line per screen change, turn clicks into benefits, check timing and read it aloud.",
  answer: "To write a demo script from a screen recording, watch the recording and list each screen change with its timestamp, write one short spoken line for each, turn each click into a benefit, keep the total near 150 words per minute of video, then read the script aloud while playing the footage and trim any line that runs long.",
  sections: [
    ["1. Watch and mark the steps", `<p>Play the recording once without writing. Then play it again and note each moment where something meaningful changes: a new screen, a result appearing, a dialog opening. Write down the timestamp and a plain description, such as "0:14 report filters applied". These are your scenes.</p>`],
    ["2. Write one line per scene", `<p>For each scene write a single sentence you could say in one breath. Start with what the viewer gets, then what you do. Compare "Click Export" with "Send the report to your team in one click." The second says why the click matters.</p>`],
    ["3. Add a hook and a close", `<p>Before the first scene, add one line that names the viewer's problem. After the last scene, add one call to action. Use the structure in the <a href="/learn/product-demo-script-template-for-saas">script template</a> if you want a ready-made frame.</p>`],
    ["4. Check the timing", `<p>A comfortable speaking pace is roughly 140 to 160 words per minute. Count the words in each scene and compare them with the length of that part of the recording. Fifteen words need about six seconds. If a line is too long, cut words, not speed.</p>`],
    ["5. Read it aloud over the footage", `<p>Play the recording and read the script as it plays. Mark lines that arrive too early or too late, awkward phrases and anywhere you stumble. Spoken language is shorter and plainer than written language, so rewrite anything that sounds like a document.</p>`],
    ["6. Check facts and names", `<p>Check every feature name and claim against the product. Write how to pronounce unusual names if you will use an AI voice. See <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">adding an AI voiceover</a> for what to listen for.</p>`],
    ["Letting a tool draft it", `<p>Demoripple does steps 1 and 2 for you: it looks at the recording, drafts a script for each scene using your product notes, and lets you edit and approve every line before anything is voiced. You can request up to two rewrites with your own instructions. AI drafts can contain mistakes, so the checks in steps 5 and 6 are still yours to do.</p>`],
  ],
  faq: [
    ["How many words should a demo script have?", "About 150 words per minute of video at a comfortable pace, so a 60 second demo needs roughly 150 words."],
    ["Should the script describe clicks or benefits?", "Describe the benefit, and mention the click only when the viewer needs to know where to go."],
    ["Can AI write a demo script from a recording?", "It can draft one from what appears on screen. Review every line for accuracy before you use it."],
    ["How do I make the script sound natural?", "Use short spoken sentences, read the script aloud over the footage and rewrite anything that sounds written."],
  ],
  related: ["product-demo-script-template-for-saas", "how-to-add-ai-voiceover-to-a-screen-recording", "how-long-should-a-product-demo-video-be"],
},
{
  slug: "what-makes-a-good-product-demo-video",
  date: "2026-12-06", cat: "Make a demo",
  title: "What makes a good product demo video",
  h1: "What makes a good product demo video: seven traits to check",
  desc: "What makes a good product demo video: one clear goal, a fast opening, real results, a steady pace, readable screens, consistent branding and one call to action.",
  answer: "A good product demo video has one clear goal for one kind of viewer, opens with the viewer's problem, shows a real result, moves at a steady pace, keeps text readable on small screens, looks like your brand and ends with a single call to action. It is as short as it can be while still doing its job.",
  sections: [
    ["1. One goal, one viewer", `<p>Good demos can say who they are for and what the viewer should do next in one sentence. Weak demos try to please everyone and end up explaining nothing in particular.</p>`],
    ["2. A fast, relevant opening", `<p>The first few seconds should name a problem the viewer recognises. Skip long logo animations and welcome speeches. Put the most useful moment early and save details for later.</p>`],
    ["3. A real result on screen", `<p>People remember outcomes, not menus. Show the finished report, the sent message or the saved time, not only the path to it. Realistic demo data makes results believable.</p>`],
    ["4. A steady pace", `<p>A comfortable speaking pace is roughly 140 to 160 words per minute, with short pauses between ideas. The cursor should move slowly, and the screen should hold still long enough to read. See the <a href="/learn/how-to-record-your-screen-for-a-product-demo">recording tips</a>.</p>`],
    ["5. Readable on a phone", `<p>Zoom the interface so text is legible at small sizes, crop away unneeded space and add captions for people watching without sound. The <a href="/learn/how-to-add-captions-to-a-product-demo-video">captions guide</a> covers the options.</p>`],
    ["6. It looks like you", `<p>Use your logo, colours and tone, and keep them the same across videos. Consistency makes a small company look established. The <a href="/blog/why-your-demo-video-should-look-like-your-brand">post on brand-consistent demos</a> goes deeper.</p>`],
    ["7. One call to action", `<p>End with a single next step: start a trial, book a call or read a guide. Two or three competing asks lower the chance the viewer does any of them.</p>`],
    ["Run the full check", `<p>When the video is ready, go through the <a href="/learn/product-demo-video-checklist-before-you-publish">pre-publish checklist</a>. If an AI tool helped write the script or the voice, check the finished video carefully, because AI output can contain mistakes.</p>`],
  ],
  faq: [
    ["What is the most important part of a product demo video?", "A clear goal for one kind of viewer. Everything else follows from it."],
    ["How long should a good demo be?", "As short as it can be while doing its job. For a homepage that is usually 30 to 90 seconds, as a rule of thumb."],
    ["Should a demo video include a voiceover?", "Usually yes, with captions for people who watch without sound."],
    ["Do good demos always show the whole product?", "No. They show one flow that leads to a clear result."],
  ],
  related: ["product-demo-video-checklist-before-you-publish", "how-to-make-a-saas-product-demo-video-2026", "how-long-should-a-product-demo-video-be"],
},
{
  slug: "reuse-one-screen-recording-for-multiple-demo-videos",
  date: "2026-12-06", cat: "Make a demo",
  title: "How to reuse one screen recording for several videos",
  h1: "How to reuse one screen recording for several demo videos",
  desc: "How to get several demo videos from one screen recording: a short homepage demo, a longer tutorial, a sales clip and a feature video, each with its own script.",
  answer: "Record one clean pass through a flow, then write a separate script for each use: a 60 second marketing demo, a longer tutorial, a short outreach clip and a feature announcement. Keep the footage the same and change the words, the length and the ending. That gives you several videos for the effort of one recording.",
  sections: [
    ["Why this works", `<p>Recording is often the slowest part. Because narration is added afterwards, the same silent footage can support several scripts. You change what the viewer hears and where the video ends, not the clicks.</p>`],
    ["Four videos from one recording", `<table><thead><tr><th>Video</th><th>Length</th><th>What changes in the script</th></tr></thead><tbody><tr><td>Homepage demo</td><td>45 to 90 seconds</td><td>Benefit-led, ends with "start free"</td></tr><tr><td>Tutorial</td><td>2 to 5 minutes</td><td>Every step, ends by confirming the task is done</td></tr><tr><td>Outreach clip</td><td>45 to 60 seconds</td><td>Opens with the prospect's problem, ends with one ask</td></tr><tr><td>Feature announcement</td><td>30 to 60 seconds</td><td>Opens with what is new</td></tr></tbody></table><p>See the lengths explained in <a href="/learn/how-long-should-a-product-demo-video-be">how long should a demo video be</a>.</p>`],
    ["Record with reuse in mind", `<ul><li>Do the flow slowly and completely, including the finish.</li><li>Pause after each important action so you can hold or trim it.</li><li>Use neutral demo data that suits several audiences.</li><li>Keep the original file and a note of what each section shows.</li></ul>`],
    ["Write each script separately", `<p>Do not trim one script into another. Start each from its own goal, using the <a href="/learn/how-to-write-a-product-demo-script-from-a-screen-recording">script-from-recording method</a>. A marketing demo and a tutorial need different words even when the clicks are identical, as explained in <a href="/learn/marketing-demo-vs-tutorial-video-which-to-make">marketing demo vs tutorial</a>.</p>`],
    ["Know when to re-record", `<p>Re-record when the interface changes in the steps you show, when you rename features or when the demo data looks outdated. A small change in one part may need only that part re-recorded.</p>`],
    ["With Demoripple", `<p>Upload the recording once and create a script for each purpose, with your product notes and brand kit applied each time. Plans are priced by the minutes of finished video: Starter is ₹499 per month for 10 minutes and Pro is ₹1,499 for 45, so short videos fit more of them in a month. Check each rendered video before you share it.</p>`],
  ],
  faq: [
    ["Can I use one recording for a demo and a tutorial?", "Yes. Use the same footage with two scripts: a short benefit-led one and a longer step-by-step one."],
    ["How many videos can I get from one recording?", "Three or four is realistic: homepage, tutorial, outreach and feature announcement."],
    ["When should I re-record?", "When the interface or product naming changes in the steps you show."],
    ["Does reusing footage hurt quality?", "No, as long as the footage is clean and the script fits the new purpose."],
  ],
  related: ["how-to-write-a-product-demo-script-from-a-screen-recording", "how-to-record-your-screen-for-a-product-demo", "marketing-demo-vs-tutorial-video-which-to-make"],
},
{
  slug: "product-demo-video-on-a-saas-landing-page",
  date: "2026-12-06", cat: "Use cases",
  title: "Product demo video on a SaaS landing page",
  h1: "How to put a product demo video on your SaaS landing page",
  desc: "Where to place a product demo video on a SaaS landing page, how long it should be, how to handle autoplay, captions and page speed, and what the surrounding text should say.",
  answer: "Put a 30 to 90 second demo video near the top of your landing page, next to the main call to action. Show a poster image that names the result, let visitors press play instead of forcing autoplay with sound, add captions, host it so it loads fast, and write the headline so the page still makes sense without watching.",
  sections: [
    ["Decide the job of the video", `<p>On a landing page the video answers one question: "what does this do for me?" It supports the headline instead of replacing it. Many visitors will read first and watch only if the headline interests them, so the page must work without the video.</p>`],
    ["Where to place it", `<ul><li><strong>Beside the headline and call to action,</strong> where the visitor decides whether to stay.</li><li><strong>Again near the pricing or sign-up section,</strong> using a longer walkthrough for visitors who are close to a decision.</li></ul><p>Avoid burying the only video at the bottom of a long page. Use the poster image to say what the video shows, such as "See a report built in 60 seconds".</p>`],
    ["Length and content", `<p>Thirty to 90 seconds is a practical range for a homepage video, as a rule of thumb. Open with the problem, show one result and end with the same call to action as the page. The <a href="/learn/how-long-should-a-product-demo-video-be">length guide</a> has word counts, and the <a href="/learn/product-demo-script-template-for-saas">script template</a> gives a structure.</p>`],
    ["Autoplay, sound and captions", `<ul><li>Browsers often block autoplay with sound, and it annoys visitors who did not ask for it. Let people press play.</li><li>If you autoplay a muted preview, add captions so it still communicates. See <a href="/learn/how-to-add-captions-to-a-product-demo-video">adding captions</a>.</li><li>Provide a visible play button and pause control.</li></ul>`],
    ["Keep the page fast", `<p>A heavy video can slow the page. Use a lightweight poster image, load the video only when the visitor clicks play or scrolls close, and compress the file to a sensible size. Test the page on a phone connection. A fast page with a short video beats a slow page with a perfect one.</p>`],
    ["Support it with text", `<p>Add two or three short lines under the video that repeat the key points, and a transcript or summary for people who cannot watch. This also gives search engines text to read. Keep the headline specific, such as "Turn a screen recording into a branded demo video", not "Welcome".</p>`],
    ["Check it before it goes live", `<p>Watch the video on desktop and phone, with sound on and off, and run the <a href="/learn/product-demo-video-checklist-before-you-publish">pre-publish checklist</a>. Refresh the video when your interface changes so the page never shows an old product.</p>`],
  ],
  faq: [
    ["Should a landing page demo video autoplay?", "Usually no, at least not with sound. Let visitors press play, or use a muted preview with captions."],
    ["How long should a landing page video be?", "Thirty to 90 seconds is a practical range for a first video, with a longer one deeper on the page."],
    ["Does a video help SEO?", "Not by itself. Add a text summary or transcript near the video so search engines have words to read."],
    ["Where should I host the video?", "Use a host that loads quickly and lets you control the player. Test it on a phone connection."],
  ],
  related: ["how-long-should-a-product-demo-video-be", "what-makes-a-good-product-demo-video", "product-demo-video-checklist-before-you-publish"],
},
{
  slug: "make-a-product-demo-video-without-a-microphone-or-camera",
  date: "2026-12-06", cat: "Make a demo",
  title: "Make a product demo video without a microphone or camera",
  h1: "How to make a product demo video without a microphone or camera",
  desc: "How to make a product demo video with no microphone, no camera and no on-screen presenter: record the screen, write a script, add an AI or text-based narration and captions.",
  answer: "You can make a product demo video with only a screen recording. Record the screen silently, write a short script, add an AI voiceover or on-screen captions in place of your voice, and add your branding. No microphone, camera or on-screen presenter is needed, and you can change the words later without re-recording.",
  sections: [
    ["What you actually need", `<ul><li>A screen recorder. Windows and Mac both include one, as described in <a href="/learn/how-to-record-your-screen-for-a-product-demo">how to record your screen for a product demo</a>.</li><li>A script of what to say.</li><li>A way to add a voice or text to the recording.</li></ul><p>No camera, no headset and no quiet room are needed, because the recording is silent.</p>`],
    ["Three ways to add the voice", `<table><thead><tr><th>Option</th><th>How it works</th><th>Good for</th></tr></thead><tbody><tr><td>AI voiceover</td><td>A synthetic voice reads your script</td><td>Videos you update often</td></tr><tr><td>Captions only</td><td>On-screen text tells the story, no sound</td><td>Social feeds and muted autoplay</td></tr><tr><td>Hybrid</td><td>AI voice plus captions</td><td>Most published demos</td></tr></tbody></table><p>See <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">adding an AI voiceover</a> and <a href="/learn/how-to-add-captions-to-a-product-demo-video">adding captions</a>.</p>`],
    ["Why this approach is easier", `<ul><li>You do not need to record several takes of your voice.</li><li>Fixing a sentence means editing text, not recording again.</li><li>You can make a version in another tone or length from the same footage.</li><li>You do not need to appear on camera if you prefer not to.</li></ul>`],
    ["Where the human touch comes from", `<p>Without your own voice, the personality comes from the script. Write short, plain sentences, use your customers' words and keep the tone consistent. Choose a voice that fits your brand and listen to your own script read aloud, not just the sample line.</p>`],
    ["Limits to be honest about", `<ul><li>An AI voice can mispronounce product names. Listen to the whole video.</li><li>Some viewers prefer a real person for trust-building videos, such as founder messages. Use your own voice for those.</li><li>Check the rules of the platform where you publish, because some ask for disclosure of synthetic voices.</li></ul>`],
    ["With Demoripple", `<p>Demoripple is built for this: upload a silent screen recording, add your brand kit, review the script it drafts and approve it, choose a voice, and it renders the finished video with captions. Your first video is free. Review the result before publishing, because AI scripts and voices can contain mistakes.</p>`],
  ],
  faq: [
    ["Can I make a demo video without recording my voice?", "Yes. Record the screen silently and add an AI voiceover, captions, or both."],
    ["Do I need to be on camera for a product demo?", "No. A narrated screen recording is usually clearer for software than a presenter on camera."],
    ["Is an AI voice good enough for a demo?", "Often, if you write a natural script and check pronunciation. Use your own voice when personal trust matters most."],
    ["What if I want to change a sentence later?", "Edit the script and generate that line again. You do not need to record the screen again."],
  ],
  related: ["how-to-add-ai-voiceover-to-a-screen-recording", "how-to-record-your-screen-for-a-product-demo", "ai-voiceover-for-product-demos-pros-and-cons"],
},
{
  slug: "ai-voiceover-for-product-demos-pros-and-cons",
  date: "2026-12-06", cat: "Scripts and voice",
  title: "AI voiceover for product demos: pros and cons",
  h1: "AI voiceover for product demos: pros, cons and when to use your own voice",
  desc: "The pros and cons of using an AI voiceover for product demo videos: speed, consistency and updates versus pronunciation, warmth and disclosure, with a rule for when to choose a human voice.",
  answer: "An AI voiceover is fast, consistent and easy to update, which suits product demos that change often. Its drawbacks are occasional mispronunciation, less warmth than a real person and platform rules about disclosure. Use AI for feature and tutorial videos, and your own voice for founder messages and trust-building stories.",
  sections: [
    ["The advantages", `<ul><li><strong>Speed.</strong> The narration is generated in minutes, with no recording session.</li><li><strong>Easy edits.</strong> Change a line of text and regenerate only that scene.</li><li><strong>Consistency.</strong> Every video in the series sounds the same, whoever made it.</li><li><strong>No equipment.</strong> No microphone, quiet room or retakes.</li><li><strong>Multiple versions.</strong> A long tutorial and a short demo can use the same voice.</li></ul>`],
    ["The drawbacks", `<ul><li><strong>Pronunciation.</strong> Product names, acronyms and unusual words can be read wrongly.</li><li><strong>Less warmth.</strong> Some viewers find synthetic voices impersonal.</li><li><strong>Pacing quirks.</strong> Stress and pauses can feel slightly off in long sentences.</li><li><strong>Disclosure rules.</strong> Some platforms or markets ask you to say when a voice is synthetic. Check the rules where you publish.</li><li><strong>Trust.</strong> For a personal message from a founder, an AI voice can feel distant.</li></ul>`],
    ["When to choose which", `<table><thead><tr><th>Video</th><th>Better choice</th></tr></thead><tbody><tr><td>Feature announcement</td><td>AI voice</td></tr><tr><td>Onboarding or how-to</td><td>AI voice</td></tr><tr><td>Homepage demo you will update</td><td>AI voice</td></tr><tr><td>Founder story or customer thank-you</td><td>Your own voice</td></tr><tr><td>Sales message to one named person</td><td>Your own voice</td></tr></tbody></table>`],
    ["Get the best result from an AI voice", `<ol><li>Write for the ear: short sentences, plain words.</li><li>Spell tricky names the way they should sound, or add a pronunciation note.</li><li>Pick a voice that suits your brand and test it on your own script.</li><li>Generate scene by scene so you can fix one line without redoing all.</li><li>Listen to the full video before you publish. See the <a href="/learn/product-demo-video-checklist-before-you-publish">checklist</a>.</li></ol>`],
    ["Related reading", `<p>For a walkthrough of the process see <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">how to add an AI voiceover to a screen recording</a>. If you want to avoid a microphone altogether, read <a href="/learn/make-a-product-demo-video-without-a-microphone-or-camera">how to make a demo video without a microphone or camera</a>.</p>`],
    ["How Demoripple handles it", `<p>Demoripple lets you choose a narration voice, generates audio per scene so unchanged lines are reused, and you approve the script before anything is voiced. It cannot guarantee perfect pronunciation, so listen to the finished video.</p>`],
  ],
  faq: [
    ["Is an AI voiceover okay for a business video?", "Yes for product demos, tutorials and announcements, as long as you check the pronunciation and any platform disclosure rules."],
    ["Do I have to disclose that a voice is AI?", "It depends on the platform and your market. Check the rules where you publish and follow your own policy."],
    ["Can an AI voice say my product name correctly?", "Often, but not always. Listen for it and adjust the spelling in the script if needed."],
    ["Should I use my own voice instead?", "For personal or trust-building videos, yes. For frequently updated product videos, AI is usually more practical."],
  ],
  related: ["how-to-add-ai-voiceover-to-a-screen-recording", "make-a-product-demo-video-without-a-microphone-or-camera", "product-demo-video-checklist-before-you-publish"],
},
{
  slug: "product-demo-videos-for-agencies-and-freelancers",
  date: "2026-12-06", cat: "Use cases",
  title: "Product demo videos for agencies and freelancers",
  h1: "Product demo videos for agencies and freelancers: a repeatable process",
  desc: "A repeatable process for agencies and freelancers making product demo videos for several clients: intake, recording, scripts, client approval, branding per client and updates.",
  answer: "To make product demo videos for several clients, standardise the process: collect a brief and brand assets, record one clean flow, write the script from the recording, get the client's approval on the words before voicing, apply the client's brand kit, and keep each client's recording and script together for easy updates.",
  sections: [
    ["Start with an intake brief", `<p>Ask each client for the goal, the viewer, the single flow to show, the call to action, their logo and colours, and a few facts about the product. One page is enough. A written brief prevents rework later and gives the client a record of what they asked for.</p>`],
    ["Record once, carefully", `<p>Get access to a demo account with realistic data, rehearse the flow and record it using the habits in <a href="/learn/how-to-record-your-screen-for-a-product-demo">how to record your screen for a product demo</a>. A clean recording saves time in every later step.</p>`],
    ["Script from the recording, approve before voicing", `<p>Write the script from what is on screen, as in <a href="/learn/how-to-write-a-product-demo-script-from-a-screen-recording">this method</a>, and send it to the client before you add any voice. Changing words is cheap. Changing a finished voiceover is not. Limit the revision rounds in your agreement, for example one or two.</p>`],
    ["Keep each client's brand separate", `<ul><li>Store logo, colours, fonts and tone notes for each client in one place.</li><li>Use the same template structure across clients but their branding on top.</li><li>Name files with the client, flow and date so you can find them months later.</li></ul>`],
    ["Plan for updates", `<p>Products change. Offer an update service: when a client's interface changes, you re-record the affected steps and update the script. Because you kept the recording and script, this is hours, not days. It can be a recurring retainer.</p>`],
    ["Quote by the finished minute", `<p>Because effort scales with the length of the finished video, quoting by the minute is easy to explain to clients. Short marketing demos of 60 to 90 seconds fit many budgets, and you can add longer tutorials later. See the <a href="/learn/how-long-should-a-product-demo-video-be">length guide</a>.</p>`],
    ["Tools that fit this workflow", `<p>Demoripple is priced by minutes of finished video each month, not by team member, so it suits a small agency with several clients. Starter is ₹499 for 10 minutes and Pro is ₹1,499 for 45 minutes with teammate invites. Each client video starts from a recording, uses their brand kit and needs the script approved before voicing. Always check the final video before sending it to a client.</p>`],
  ],
  faq: [
    ["How do agencies make demo videos for clients?", "With a standard process: brief, clean recording, script approved by the client, branding, render and a plan for updates."],
    ["How many revisions should I allow?", "One or two script revisions before voicing is common. Agree it in writing."],
    ["How should I price demo videos?", "Many freelancers quote by the finished minute or by a fixed package for a 60 to 90 second video."],
    ["How do I handle client branding?", "Keep each client's logo, colours and tone in a brand kit and apply it to a consistent template."],
  ],
  related: ["how-to-write-a-product-demo-script-from-a-screen-recording", "reuse-one-screen-recording-for-multiple-demo-videos", "how-to-make-a-saas-product-demo-video-2026"],
},
{
  slug: "how-to-update-a-demo-video-when-your-product-changes",
  date: "2026-12-06", cat: "Make a demo",
  title: "How to update a demo video when your product changes",
  h1: "How to update a demo video when your product changes",
  desc: "How to update a product demo video after an interface or feature change: decide what is outdated, re-record only the changed steps, edit the script and re-render without starting over.",
  answer: "To update a demo video, list which steps of the footage no longer match your product, re-record only those steps, edit the matching lines of the script, and render again. Keep the original recording and script together so you are never starting from scratch, and plan a regular review of every public video.",
  sections: [
    ["Why videos go stale", `<p>A button moves, a menu is renamed or a feature changes. The video still plays, but it shows a product that no longer exists. That confuses new users and makes your site look unmaintained.</p>`],
    ["Decide what is outdated", `<ol><li>Watch the video next to the live product.</li><li>Note each timestamp where the screen, label or step is wrong.</li><li>Mark whether the change is visual only, a wording change or a changed flow.</li></ol><p>A colour change on one screen may need only that clip. A changed flow needs the whole section re-recorded.</p>`],
    ["Re-record only what changed", `<p>Record the changed steps with the same settings: same window size, theme and demo data, so the new clips match the old ones. See <a href="/learn/how-to-record-your-screen-for-a-product-demo">recording tips</a> for the setup to keep consistent.</p>`],
    ["Update the script", `<p>Edit only the lines that describe the changed steps. Keep the rest of the wording so the video still sounds like one voice. If you use AI narration, regenerate only the edited scenes, which keeps the unchanged audio identical.</p>`],
    ["Re-render and recheck", `<p>Watch the new version end to end, with sound on and off, and run the <a href="/learn/product-demo-video-checklist-before-you-publish">pre-publish checklist</a>. Replace the old video everywhere it appears: your site, help centre, emails and any embedded copies.</p>`],
    ["Build a review habit", `<ul><li>Keep a list of every public video and where it is used.</li><li>Check them whenever you ship a visible change.</li><li>Do a full review every few months, even if nothing seems to have changed.</li><li>Store the recording, script and brand settings for each video in one folder.</li></ul>`],
    ["With Demoripple", `<p>Because the script is separate from the footage, updating means uploading a new recording of the changed flow, editing the script lines and rendering again. Unchanged voice lines are reused. Your plan counts the minutes of finished video you render, so short refreshes are cheap. Check every updated video before you publish it.</p>`],
  ],
  faq: [
    ["How often should I update a demo video?", "Whenever the interface or steps shown change, and review every public video every few months."],
    ["Do I have to re-record the whole video?", "Usually not. Re-record the steps that changed and edit the matching script lines."],
    ["How do I keep an updated section consistent with the rest?", "Use the same window size, theme, demo data and voice as the original."],
    ["Where do old copies of the video hide?", "In your help centre, emails, embedded pages, social posts and sales decks. Make a list when you publish."],
  ],
  related: ["reuse-one-screen-recording-for-multiple-demo-videos", "product-demo-video-checklist-before-you-publish", "how-to-record-your-screen-for-a-product-demo"],
},
{
  slug: "product-demo-video-hook-examples",
  date: "2026-12-06", cat: "Scripts and voice",
  title: "Product demo video hooks: 10 opening line patterns",
  h1: "Product demo video hooks: 10 opening line patterns you can adapt",
  desc: "Ten opening line patterns for product demo videos, with fill-in-the-blank examples for SaaS: problem hooks, result hooks, question hooks and more, plus mistakes to avoid.",
  answer: "A good demo video hook names the viewer's problem or promises a specific result in the first sentence, in about 15 words and six seconds. Patterns that work include the problem statement, the before and after, the specific result, the question and the common mistake. Avoid greetings, company history and feature lists as openers.",
  sections: [
    ["What a hook has to do", `<p>The opening line decides whether a viewer keeps watching. It should show the viewer that the video is about them, and promise something worth waiting for. Keep it to one sentence of about 15 words, which takes about six seconds to say.</p>`],
    ["Ten patterns", `<ol><li><strong>The problem.</strong> "[Role] spend [time] on [task] every [period]."</li><li><strong>The result.</strong> "Here is how to [specific result] in [short time]."</li><li><strong>Before and after.</strong> "It used to take [old effort]. Now it takes [new effort]."</li><li><strong>The question.</strong> "What if [painful task] took one click?"</li><li><strong>The mistake.</strong> "Most [role] make this mistake with [task]."</li><li><strong>The audience call-out.</strong> "If you [situation], this is for you."</li><li><strong>The proof.</strong> "This is how [type of team] [achieved a specific, true result]." Use only facts you can support.</li><li><strong>The shortcut.</strong> "Skip [tedious step]. Do this instead."</li><li><strong>The demo first.</strong> Start on the finished result and say "Here is what you will have in two minutes."</li><li><strong>The myth.</strong> "You do not need [assumed requirement] to [result]."</li></ol>`],
    ["Examples for a SaaS demo", `<ul><li>"Support teams spend hours every week answering the same question."</li><li>"Here is how to build a weekly report in under a minute."</li><li>"It used to take an afternoon to prepare a client update. Now it takes two clicks."</li><li>"You do not need a designer to make your demo video match your brand."</li></ul><p>Replace the placeholders with the words your customers use, not internal jargon.</p>`],
    ["What to avoid", `<ul><li>Greetings: "Hi, welcome to our video".</li><li>Company history before the problem.</li><li>A feature list in the first sentence.</li><li>Claims you cannot support, such as made-up numbers.</li><li>Long sentences that run past ten seconds.</li></ul>`],
    ["Fit it into the script", `<p>The hook is scene 1 of the <a href="/learn/product-demo-script-template-for-saas">script template</a>, followed by a one-line promise. For a short video, see the timing in <a href="/learn/how-long-should-a-product-demo-video-be">how long should a demo video be</a>. Test two hooks on the same footage and keep the one that holds viewers longer.</p>`],
    ["Writing it with Demoripple", `<p>Demoripple drafts the hook and the rest of the script from your recording and product notes, and you can edit every line before it is voiced. Treat the draft as a starting point and rewrite the first line in your customers' words. Check the finished video before you publish it.</p>`],
  ],
  faq: [
    ["How long should a demo video hook be?", "About 15 words, or six seconds, in a single sentence."],
    ["Should I start with my company name?", "No. Start with the viewer's problem or a specific result. Introduce the company later, if at all."],
    ["Can I test different hooks?", "Yes. Use the same footage with two different first lines and compare how long viewers keep watching."],
    ["Is a question a good hook?", "It can be, if it names a problem the viewer really has. Avoid vague questions."],
  ],
  related: ["product-demo-script-template-for-saas", "how-to-write-a-product-demo-script-from-a-screen-recording", "what-makes-a-good-product-demo-video"],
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
const foot = `<footer><a href="/about">About</a> · <a href="/blog">Blog</a> · <a href="/learn">Guides</a> · <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/faq">FAQ</a> · <a href="/support">Support</a> · Demoripple</footer>`;
const head = (url, title, desc, ld) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-T6BQDCBZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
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
    { "@type": "Article", "@id": url + "#article", headline: p.h1, description: p.desc, url, mainEntityOfPage: url, datePublished: p.date || DATE, dateModified: p.date || DATE, inLanguage: "en", image: SITE + "/og.png", author: { "@type": "Organization", name: "Demoripple", url: SITE }, publisher: { "@type": "Organization", name: "Demoripple", url: SITE } },
    { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Demoripple", item: SITE + "/" },
      { "@type": "ListItem", position: 2, name: "Guides", item: SITE + "/learn" },
      { "@type": "ListItem", position: 3, name: p.h1, item: url } ] },
    { "@type": "FAQPage", mainEntity: p.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
  ] };
  const body = `<h1>${esc(p.h1)}</h1><p class="muted">Updated ${p.date || DATE} · By Demoripple</p>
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
const idxDesc = "Practical guides to making SaaS product demo videos: recording, scripts, length, voiceover, captions, onboarding, feature announcements and sales outreach.";
const idxLd = { "@context": "https://schema.org", "@type": "CollectionPage", name: "Demoripple guides", url: idxUrl, description: idxDesc, inLanguage: "en", hasPart: PAGES.map((p) => ({ "@type": "Article", headline: p.h1, url: `${SITE}/learn/${p.slug}` })) };
writeFileSync(join(root, "learn.html"), head(idxUrl, "Guides to making product demo videos", idxDesc, idxLd).replace('og:type" content="article"', 'og:type" content="website"') + `<h1>Guides to making product demo videos</h1><p>Practical, step-by-step guides for SaaS founders and small teams.</p>${[...new Set(PAGES.map((p) => p.cat || "Make a demo"))].map((c) => `<h2>${esc(c)}</h2><ul class="rel">${PAGES.filter((p) => (p.cat || "Make a demo") === c).map((p) => `<li><a href="/learn/${p.slug}"><strong>${esc(p.h1)}</strong></a><br><span class="muted">${esc(p.desc)}</span></li>`).join("")}</ul>`).join("")}${cta("Ready to make your first demo?")}${foot}</main></body></html>\n`);
console.log("Wrote learn.html");

// Sitemap: keep the existing entries, add or refresh the guide URLs.
import { readFileSync } from "node:fs";
const smPath = join(root, "sitemap.xml");
let sm = readFileSync(smPath, "utf8").replace(/\s*<url><loc>https:\/\/demoripple\.app\/learn[^<]*<\/loc>.*?<\/url>/g, "");
const entries = [`${SITE}/learn`, ...PAGES.map((p) => `${SITE}/learn/${p.slug}`)].map((u) => `  <url><loc>${u}</loc><lastmod>${(PAGES.find((p) => u.endsWith("/" + p.slug)) || {}).date || DATE}</lastmod><changefreq>monthly</changefreq><priority>${u.endsWith("/learn") ? "0.7" : "0.8"}</priority></url>`).join("\n");
sm = sm.replace("</urlset>", entries + "\n</urlset>");
writeFileSync(smPath, sm);
console.log("Updated sitemap.xml");

// llms.txt: list the guides once.
const llmPath = join(root, "llms.txt");
let llm = readFileSync(llmPath, "utf8").replace(/\n## Guides[\s\S]*?(?=\n## |$)/, "");
llm = llm.replace("\n## Contact", "\n## Guides" + "\n" + PAGES.map((p) => `- [${p.h1}](${SITE}/learn/${p.slug}): ${p.desc}`).join("\n") + "\n\n## Contact");
writeFileSync(llmPath, llm);
console.log("Updated llms.txt");
