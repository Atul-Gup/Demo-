// Builds the blog: web/blog.html (index) and web/blog/<slug>.html.
//   node scripts/build-blog.mjs
// The blog is for stories and opinions. The how-to guides live under /learn (scripts/build-learn.mjs).
// Facts about Demoripple (plans, trial, templates) must match web/index.html and web/faq.html.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { CSS, FAVICON, FONTS, nav as siteNav, foot as siteFoot } from "./theme.mjs";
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
  title: "Why we built Demoripple: 4 demo video problems",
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
  title: "Why your demo video should look like your brand",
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
  title: "Prompts vs editing: fixing an AI demo script",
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
  title: "Give your AI narrator your product knowledge",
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
  title: "Trupeer Alternatives for Demo Videos (2026)",
  h1: "Trupeer alternatives: Clueso, Supademo, Guidde and Demoripple compared",
  desc: "Compare Trupeer, Clueso, Supademo, Guidde and Demoripple: what each is built for, what to ask before choosing, and where we differ.",
  lede: "We build one of these tools, so take this with a pinch of salt. Here is how we would choose between them if we were not the ones building it.",
  body: [
    ["How we put this together", `<p>We read each tool's own pages and public descriptions in December 2026 and only wrote down what they say about themselves. Features and prices change often, so check each vendor's pricing page before you decide.</p>`],
    ["The tools at a glance", `<table><thead><tr><th>Tool</th><th>Main output</th><th>What its own pages emphasise</th><th>Pricing</th></tr></thead><tbody><tr><td>Trupeer</td><td>Narrated product videos</td><td>Record now and add an AI voiceover later, automatic zoom on clicks, script editing, and AI avatars through a partner.</td><td><a href="https://www.trupeer.ai" rel="nofollow noopener">Check on trupeer.ai</a></td></tr><tr><td>Clueso</td><td>Product videos and step-by-step docs</td><td>Turns recordings, documents or slides into videos, with voiceovers, callouts, blurring of sensitive data and brand-matched templates.</td><td><a href="https://www.clueso.io" rel="nofollow noopener">Check on clueso.io</a></td></tr><tr><td>Supademo</td><td>Interactive demos</td><td>Click-through demos you capture yourself, with custom branding, a call to action at the end, and AI voiceover on steps.</td><td><a href="https://supademo.com" rel="nofollow noopener">Check on supademo.com</a></td></tr><tr><td>Guidde</td><td>How-to videos and guides</td><td>Turns a workflow you perform into a narrated how-to, aimed at support and operations teams.</td><td><a href="https://www.guidde.com" rel="nofollow noopener">Check on guidde.com</a></td></tr><tr><td>Demoripple</td><td>Branded, narrated demo videos</td><td>Screen recording to video with a brand kit, an editable script, a product knowledge base and six templates.</td><td>Free first video, then Starter ₹499 or Pro ₹1,499 a month</td></tr></tbody></table>`],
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
{
  slug: "make-a-product-demo-video-without-talking",
  date: "2026-12-07",
  tag: "Tips",
  title: "Make a product demo video without talking",
  h1: "How to make a product demo video without talking",
  desc: "You don't need a good microphone or a voice you like. Record your screen in silence, then add the script and the voice afterwards. Here is the workflow, and where it can go wrong.",
  lede: "You do not need a quiet room, a good microphone or a voice you like. You need one clean pass through your product, and the rest can be added afterwards.",
  body: [
    ["", `<p>Most of us hate recording a voiceover. We say "um", we click the wrong thing while talking, or the dog barks at minute two. So we put the video off, and the product ships with no demo at all.</p><p>The way out is to split the job in two. First record the screen with no talking. Then add the words and the voice as a separate step.</p>`],
    ["Why recording in silence works better", `<ul><li><strong>You can concentrate on the clicks.</strong> No one can do a smooth demo and narrate it perfectly at the same time.</li><li><strong>Mistakes are cheap to fix.</strong> A wrong sentence is a text edit, not a re-record.</li><li><strong>The script can change.</strong> You may find a better way to say it after you see the footage. With a live voice, that means starting again.</li><li><strong>You can update it later.</strong> When the words change, you do not need the same room and the same mood.</li></ul>`],
    ["How to do it, step by step", `<ol><li><strong>Prepare the screen.</strong> Use demo data, close other tabs and turn off notifications.</li><li><strong>Record one calm pass.</strong> Move the cursor slowly and pause for a second after each important click.</li><li><strong>Write one short line per screen change.</strong> Describe the result, not the click. Our <a href="/learn/product-demo-script-template-for-saas">script template</a> gives you a structure.</li><li><strong>Add the voice.</strong> Use an AI voice, or record your own voice over the finished footage.</li><li><strong>Line it up.</strong> Make sure each sentence lands on the matching action.</li><li><strong>Watch it once with sound on.</strong> Check names, pace and pauses.</li></ol>`],
    ["Where the words come from", `<p>If you do not want to write the script yourself, a tool can draft it from the recording. That is how Demoripple works: it watches the footage and writes a first version, and you edit it line by line before anything is voiced. For the editing side, see <a href="/blog/ai-script-prompts-vs-editing">why you should edit the script, not just re-prompt it</a>.</p>`],
    ["What can go wrong", `<ul><li><strong>Mispronounced names.</strong> AI voices can stumble on product names and acronyms. Write them the way they should sound.</li><li><strong>A script that describes clicks.</strong> "Click Reports" tells viewers nothing. Say what they get.</li><li><strong>Mismatched timing.</strong> If a sentence is longer than its clip, slow the clip slightly or shorten the sentence.</li><li><strong>Not telling people.</strong> If your policy or local rules require saying a voice is AI-generated, say so.</li></ul>`],
    ["When your own voice is the better choice", `<p>A founder talking to the camera, a small audience that knows you, or a product where personality is the point. In those cases the human voice is the feature. For everything else, a clear and even voice added later is usually fine, and a lot less painful. If you want the full voice-over steps, read <a href="/learn/how-to-add-ai-voiceover-to-a-screen-recording">how to add an AI voiceover to a screen recording</a>.</p>`],
  ],
  faq: [
    ["Can I make a demo video with no voice at all?", "Yes. Add captions and a music-free silent cut if you prefer. Most viewers on a landing page watch without sound, so captions matter either way."],
    ["Do I have to write the script myself?", "No. A tool can draft it from your recording. You should still read it, fix names and facts, and approve it."],
    ["Will an AI voice sound natural?", "It can, if the script uses short spoken-style sentences. Listen to the whole video before you publish."],
  ],
},
{
  slug: "feature-release-videos-for-saas",
  date: "2026-12-07",
  tag: "Use cases",
  title: "Feature release videos for SaaS teams",
  h1: "Feature release videos: show it, don't just announce it",
  desc: "A changelog gets skimmed. A 30 to 60 second video shows what changed and why it matters. Here is a simple structure and a repeatable process for small SaaS teams.",
  lede: "Every time you ship a feature, you write a changelog entry that most customers never read. A short video does the same job in less time, and people actually watch it.",
  body: [
    ["", `<p>A line like "Added saved filters to the reports page" is accurate and forgettable. A customer who sees the filter being saved and reused in ten seconds understands it, and may use it the same day.</p><p>The problem is that making a video for every release feels like too much work. So most teams skip it. The answer is a small, repeatable process, not a bigger budget.</p>`],
    ["What a release video needs to do", `<p>Only three things: say what changed, show who it helps, and show one real flow. Nothing else. If it needs more than a minute, you are probably describing two features.</p>`],
    ["A structure that fits in 45 seconds", `<ol><li><strong>The problem (5 to 8 seconds).</strong> "Finding last month's numbers used to mean rebuilding the same report."</li><li><strong>The change (5 seconds).</strong> "Now you can save any report as a view."</li><li><strong>The flow (20 to 25 seconds).</strong> Show it from start to finish, once.</li><li><strong>The next step (5 to 8 seconds).</strong> "Try it under Reports, Saved views." Point to one place.</li></ol><p>That is about 100 words. For longer videos, see <a href="/learn/how-long-should-a-product-demo-video-be">how long a product demo video should be</a>.</p>`],
    ["Make it repeatable", `<ul><li><strong>Keep the same look.</strong> Same logo, colours and layout every time, so a series feels like one company. We wrote about that in <a href="/blog/why-your-demo-video-should-look-like-your-brand">why your demo video should look like your brand</a>.</li><li><strong>Record only the flow that changed.</strong> You do not need to re-record the whole product.</li><li><strong>Reuse your product notes.</strong> If the narration already knows your feature names, the script needs far less editing.</li><li><strong>Make it part of the release checklist.</strong> A video that is "nice to have" never gets made.</li></ul>`],
    ["Where to share it", `<ul><li>In the release email, at the top, not as a link at the bottom.</li><li>Inside the product, next to the feature.</li><li>In your help centre, next to the article that explains it.</li><li>On social media, as a short clip with captions.</li></ul>`],
    ["Common mistakes", `<ul><li><strong>Starting with the roadmap or the team.</strong> Customers care about what they can do now.</li><li><strong>Showing every option.</strong> Pick the main path.</li><li><strong>No call to action.</strong> Tell viewers where to click next.</li><li><strong>Letting it go out of date.</strong> Replace the video when the screen changes.</li></ul>`],
    ["How we would do it", `<p>With Demoripple you record the changed flow once, let it draft the script from the recording and your product notes, edit it, approve it and render. Scripts and voices from any AI can contain mistakes, so we always watch the finished video before sending it. Your first video is free.</p>`],
  ],
  faq: [
    ["How long should a feature release video be?", "Usually 30 to 60 seconds. Show one flow and one result."],
    ["Do I need a video for every small change?", "No. Use video for changes customers will notice or need to learn, and keep small fixes in the changelog."],
    ["Can I reuse the recording for a tutorial?", "Often yes. Write a short script for the announcement and a longer one for the help centre from the same footage."],
  ],
},
{
  slug: "demo-video-vs-interactive-demo",
  date: "2026-12-07",
  tag: "Comparison",
  title: "Demo video or interactive demo?",
  h1: "Demo video or interactive demo: which should a small SaaS team make?",
  desc: "A video tells one story to everyone. An interactive demo lets people click through at their own pace. Here is when each works, and a simple rule for choosing.",
  lede: "Both are called a product demo, and they do different jobs. Picking the wrong one for your goal wastes a month. Here is how we would choose.",
  body: [
    ["", `<p>A demo video is something people watch. An interactive demo is something people do. That small difference changes who each one suits, where you can put it and how you make it.</p><p>We build a video tool, so we are biased. We will say plainly where an interactive demo is the better choice.</p>`],
    ["The two side by side", `<table><thead><tr><th></th><th>Demo video</th><th>Interactive demo</th></tr></thead><tbody><tr><td>What the viewer does</td><td>Watches and listens</td><td>Clicks through steps</td></tr><tr><td>Who controls the pace</td><td>You</td><td>The viewer</td></tr><tr><td>Where it works</td><td>Anywhere you can play a video: email, social, ads, your site, a sales deck</td><td>A page or tool that can host the demo</td></tr><tr><td>Best at</td><td>Telling one clear story and showing a result</td><td>Letting a buyer explore on their own</td></tr><tr><td>Keeping it current</td><td>Re-record or re-render when the screen changes</td><td>Re-capture the steps that changed</td></tr></tbody></table>`],
    ["When a video is the right call", `<ul><li>You need one clear message for strangers, such as on a homepage or in an ad.</li><li>You want to share it in places that cannot host a click-through, like email, chat or social media.</li><li>You are announcing a feature and want people to see it in under a minute.</li><li>You want a voice and a story, not only steps.</li></ul>`],
    ["When an interactive demo is the right call", `<ul><li>Buyers want to try the product themselves before talking to anyone.</li><li>Your sales team sends a link that lets a prospect explore the parts they care about.</li><li>The product has several paths and different viewers need different ones.</li></ul><p>Tools like Supademo and Arcade focus on this kind of click-through demo, according to their own pages. Check their sites for what they offer now. Demoripple makes narrated videos, not click-through demos.</p>`],
    ["A simple rule", `<p>If the goal is <em>"understand this in a minute"</em>, make a video. If the goal is <em>"let me poke around"</em>, make an interactive demo. If you are a small team with time for one, start with the video: it works in more places, and you can reuse the script for a tutorial later. See <a href="/learn/marketing-demo-vs-tutorial-video-which-to-make">marketing demo vs tutorial video</a> for the same thinking applied to videos.</p>`],
    ["You can do both", `<p>The story you work out for the video, which flow, which result, which order, also makes a good skeleton for an interactive demo. Write it once, then use it for both. If you are comparing tools, our <a href="/blog/trupeer-clueso-supademo-alternatives">comparison of Trupeer, Clueso, Supademo and others</a> shows what each is built for.</p>`],
  ],
  faq: [
    ["Is an interactive demo better than a video?", "Not always. It suits buyers who want to explore. A video suits a single clear message and works in more places."],
    ["Which is cheaper to make?", "It depends on the tool and how often your product changes. Check the pricing of whichever tool you pick."],
    ["Can I start with a video and add an interactive demo later?", "Yes. The story and script carry over."],
  ],
},
{
  slug: "review-an-ai-demo-script-in-five-minutes",
  date: "2026-12-09",
  tag: "Tips",
  title: "Review an AI-written demo script in 5 minutes",
  h1: "How to review an AI-written demo script in five minutes",
  desc: "An AI can draft a demo script from your recording in a minute. The review is where it becomes yours. A five-minute checklist: facts, names, order, length and the first line.",
  lede: "The draft takes a minute. The review is the part that decides whether the video is good. Here is the five-minute pass we use before approving any script.",
  body: [
    ["", `<p>A script written from a screen recording is usually close. It follows what is on screen, it is in order and it sounds fine. It is also written by something that has never used your product, so it can be wrong in small, confident ways.</p><p>Do not skim it. Read it once, slowly, with these five checks. Most scripts need one or two fixes, not a rewrite.</p>`],
    ["1. Facts: does every claim match the product?", `<p>Read each sentence and ask whether you could show it on screen right now. Watch for numbers, speed claims ("instantly"), integrations and anything about pricing or plans. If a sentence promises something the footage does not show, cut it or change it.</p>`],
    ["2. Names: are your features called what you call them?", `<p>The most common slip is a generic name where your product has a specific one. "The dashboard" instead of "Saved views". "Reports" instead of "Insights". Viewers will look for that word in the product, so it needs to match. This is the main reason to give the tool your <a href="/blog/give-your-ai-narrator-your-product-knowledge">product notes</a> before it writes.</p>`],
    ["3. Order: does each line land on its screen?", `<p>Each sentence belongs to one scene. Check that the line describing a click is attached to the scene where the click happens, and that nothing jumps ahead of the footage. If a scene is short, its sentence should be short too.</p>`],
    ["4. Length: is it as short as it can be?", `<p>Read it aloud at a normal pace. If you run out of breath, the narration will feel rushed. A product demo rarely needs to be longer than about a minute and a half, and a feature announcement can be much shorter. Cut the line that explains what the viewer can already see. See <a href="/learn/how-long-should-a-product-demo-video-be">how long a product demo video should be</a>.</p>`],
    ["5. The first and last lines", `<p>The first line should say what the viewer gets, not who you are. The last line should tell them one next step. If the draft opens with "Welcome to our product" or ends with "Thanks for watching", rewrite both. Our <a href="/learn/product-demo-video-hook-examples">hook examples</a> help.</p>`],
    ["Fixing it: one instruction, not twenty edits", `<p>When something is off, describe the fix once. For example: "Shorten the opening, call it Saved views everywhere and end by pointing to Reports." In Demoripple the whole script is rewritten from that one instruction, and nothing is voiced until you approve it. Each video allows two change requests, so it is worth putting all your fixes in one clear message. We explain the thinking in <a href="/blog/ai-script-prompts-vs-editing">prompts versus editing</a>.</p>`],
    ["Then watch the finished video once", `<p>The script can be right and the video still wrong: a name pronounced oddly, a pause in the wrong place. Watch it once with sound on before you share it. Scripts and voices from any AI can contain mistakes, so this last pass is not optional. Our <a href="/learn/product-demo-video-checklist-before-you-publish">pre-publish checklist</a> covers it.</p>`],
  ],
  faq: [
    ["How long should reviewing a script take?", "About five minutes for a one-minute video: one slow read, the five checks above and one instruction for any fixes."],
    ["What is the most common mistake in an AI-written script?", "Generic feature names and claims that go further than the footage shows."],
    ["Do I have to approve the script?", "Yes. In Demoripple nothing is voiced or rendered until you approve the script."],
  ],
},
{
  slug: "captions-matter-more-than-the-voice",
  date: "2026-12-09",
  tag: "Opinion",
  title: "Captions matter more than the voice on a demo video",
  h1: "For a product demo, captions matter more than the voice",
  desc: "Many people watch product videos with the sound off, at work, on a train or in a meeting. If your demo only works with sound, some viewers will never get the message. A case for captions first.",
  lede: "We spend hours choosing the voice for a demo video and a few seconds on the captions. We think it should be the other way round.",
  body: [
    ["", `<p>Think about where your demo gets watched. On a homepage a visitor opens in a meeting. In an email someone checks on a phone in a queue. In a chat thread, where videos usually start muted. In many of these places, the sound is off by default.</p><p>If the voice is the only way your message arrives, those viewers get a silent screen recording and a lot of cursor movement.</p>`],
    ["What captions do that a voice cannot", `<ul><li><strong>They work with the sound off.</strong> That is the whole case.</li><li><strong>They help people who cannot hear well,</strong> and people watching in their second language, who can read faster than they can follow speech.</li><li><strong>They make names and numbers clear.</strong> A viewer can see how a feature is spelled.</li><li><strong>They hold attention.</strong> Words on screen give the eye something to follow while the screen changes.</li></ul>`],
    ["Why this changes how you write the script", `<p>If captions carry the message, the script has to read well, not only sound well. Short sentences. One idea per line. No filler. A caption that wraps across four lines is too long, and so is the sentence behind it. Writing for captions usually makes the narration better too.</p>`],
    ["Rules we follow", `<ul><li><strong>Keep captions to one or two short lines</strong> and leave them on screen long enough to read.</li><li><strong>Check the contrast.</strong> White text on a bright screenshot is unreadable. Use a bar or a shadow.</li><li><strong>Do not cover the action.</strong> Keep captions off the part of the screen where the click happens.</li><li><strong>Match the words to the voice.</strong> If the caption says something different from what is spoken, viewers notice.</li></ul>`],
    ["Is the voice still worth it?", `<p>Yes. Many viewers like the voice, and it makes a demo feel finished. The point is that the video should not fall apart without it. Make the captions work on their own and treat the voice as the extra layer. We have a step-by-step guide on <a href="/learn/how-to-add-captions-to-a-product-demo-video">adding captions to a product demo video</a>.</p>`],
    ["In Demoripple", `<p>When you render, there is a setting for captions on the video, so you can show them or not. Whichever you choose, watch the finished video once with the sound off, then once with it on, before you publish. That takes two minutes and catches most problems.</p>`],
  ],
  faq: [
    ["Do I need captions if the video has a voice?", "We think so. Many people watch with the sound off, and captions also help viewers who cannot hear well."],
    ["How long should a caption stay on screen?", "Long enough to read it twice at a normal pace. If you cannot, the line is too long."],
    ["Should captions match the narration exactly?", "Yes, word for word or very close. A different caption and voice confuses viewers."],
  ],
},
{
  slug: "why-you-approve-every-word",
  date: "2026-12-09",
  tag: "Our story",
  title: "Why you approve every word before it is voiced",
  h1: "Why Demoripple makes you approve every word before it is voiced",
  desc: "We could have made Demoripple one click from recording to finished video. We didn't. The script step is where a demo becomes accurate, and here is why we kept it in the way.",
  lede: "The fastest version of our product would skip the review. You would upload a recording and get a video. We decided against that, and it is the decision people ask us about most.",
  body: [
    ["", `<p>An AI can write a script, pick a voice and render a video in a few minutes. It is tempting to hide all of that behind one button. We tried it early on, and the videos were fine in the way that things are fine when nobody has checked them.</p><p>Then we caught a script that called a feature by the wrong name, and another that promised a speed we could not back up. Both read well. That is the problem with AI writing: the mistakes sound as confident as the facts.</p>`],
    ["So there is a gate", `<p>Demoripple writes the script from your recording and your product notes. You read it. You can ask for a change with one instruction, and the whole script is rewritten. Nothing is voiced, and no video minutes are spent on a render, until you approve it. The approval is a deliberate step, not a default.</p>`],
    ["Why not let people edit the text directly?", `<p>Every line of the script is timed to a moment in your footage. Change one sentence by hand and it may no longer fit its scene. So instead of a text box that can break the timing, you describe what you want, and the script is rewritten with the timing kept. Each video allows two change requests, so it helps to put all your fixes in one message. If you want help writing that message, read <a href="/blog/review-an-ai-demo-script-in-five-minutes">how to review an AI-written script in five minutes</a>.</p>`],
    ["What the gate costs you", `<p>A few minutes, once per video. We think that is a fair price for knowing that every claim in the video is one you read and accepted. For a customer-facing demo, it is the difference between a video you are glad to share and one you hope nobody checks.</p>`],
    ["What it does not fix", `<p>Approving the script does not make the video perfect. A voice can still stumble on a product name, and a scene can still look different from how you remember it. We tell everyone the same thing: watch the finished video before you publish it. Our <a href="/learn/product-demo-video-checklist-before-you-publish">pre-publish checklist</a> lists what to look for.</p>`],
    ["Where this fits our story", `<p>We built Demoripple because we wanted branded demo videos without a day of work and without losing control of what they say. The approval step is how those two things fit together. You can read the rest of the reasoning in <a href="/blog/why-we-built-demoripple">why we built Demoripple</a>.</p>`],
  ],
  faq: [
    ["Can I skip the approval step?", "No. Nothing is voiced or rendered until you approve the script."],
    ["How many changes can I ask for?", "Each video allows two change requests, and each rewrites the whole script. Approve to continue."],
    ["Why can't I edit the script text directly?", "Every line is timed to your footage, so a hand edit could break the timing. You describe the change and the script is rewritten."],
  ],
},
];

const bySlug = Object.fromEntries(POSTS.map((p) => [p.slug, p]));
const mins = (p) => Math.max(2, Math.ceil(strip(p.lede + p.body.map((b) => b[1]).join(" ") + p.faq.map((f) => f.join(" ")).join(" ")).split(" ").length / 200));
const nav = siteNav("blog");
const foot = siteFoot;
const head = (url, title, desc, ld, type) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-T6BQDCBZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Demoripple</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="${type}"><meta property="og:site_name" content="Demoripple"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${FONTS}${FAVICON}<style>${CSS}</style></head><body>${nav}<main>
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
</main>${foot}</body></html>
`;
  writeFileSync(join(root, "blog", p.slug + ".html"), head(url, p.title, p.desc, ld, "article") + body);
  console.log("Wrote blog/" + p.slug + ".html (" + strip(body).split(" ").length + " words)");
}

// Blog index
const idxUrl = SITE + "/blog", idxDesc = "Stories and opinions from the team building Demoripple, a product demo video maker: why we built it, branding, scripts, product knowledge and how the alternatives compare.";
const idxLd = { "@context": "https://schema.org", "@type": "Blog", name: "Demoripple blog", url: idxUrl, description: idxDesc, inLanguage: "en", blogPost: POSTS.map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${SITE}/blog/${p.slug}`, datePublished: p.date })) };
writeFileSync(join(root, "blog.html"), head(idxUrl, "Blog", idxDesc, idxLd, "website") + `<h1>The Demoripple blog</h1><p class="lede">Stories and opinions from the team building Demoripple. Looking for step-by-step instructions? See our <a href="/learn">guides</a>.</p>${POSTS.map((p) => `<a class="card" href="/blog/${p.slug}"><span class="tag">${esc(p.tag)}</span><h2>${esc(p.title)}</h2><p>${esc(p.desc)}</p><p class="muted">${fmt(p.date)} · ${mins(p)} min read</p></a>`).join("")}<div class="cta"><p><strong>Ready to make your first demo?</strong> Your first video is free.</p><a class="btn" href="${CTA_HREF}">${CTA_TEXT}</a></div></main>${foot}</body></html>\n`);
console.log("Wrote blog.html");

// Sitemap: keep other entries, refresh the blog URLs.
const smPath = join(root, "sitemap.xml");
let sm = readFileSync(smPath, "utf8").replace(/\s*<url><loc>https:\/\/demoripple\.app\/blog[^<]*<\/loc>.*?<\/url>/g, "");
const LAST = POSTS.map((p) => p.date).sort().pop();
const entries = [`${SITE}/blog`, ...POSTS.map((p) => `${SITE}/blog/${p.slug}`)].map((u) => `  <url><loc>${u}</loc><lastmod>${LAST}</lastmod><changefreq>monthly</changefreq><priority>${u.endsWith("/blog") ? "0.7" : "0.8"}</priority></url>`).join("\n");
writeFileSync(smPath, sm.replace("</urlset>", entries + "\n</urlset>"));
console.log("Updated sitemap.xml");

// llms.txt: list the posts once.
const llmPath = join(root, "llms.txt");
let llm = readFileSync(llmPath, "utf8").replace(/\n## Blog[\s\S]*?(?=\n## |$)/, "");
llm = llm.replace("\n## Contact", "\n## Blog\n" + POSTS.map((p) => `- [${p.h1}](${SITE}/blog/${p.slug}): ${p.desc}`).join("\n") + "\n\n## Contact");
writeFileSync(llmPath, llm);
console.log("Updated llms.txt");
