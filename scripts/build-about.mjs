// Builds web/about.html.
//   ABOUT_NAME="Your Name" ABOUT_ROLE="Founder" ABOUT_BIO="Two or three true sentences." node scripts/build-about.mjs
// Optional: ABOUT_LINKEDIN, ABOUT_X (profile URLs, used for the schema sameAs list).
// Without name and bio the page carries visible [PLACEHOLDER] markers and the script exits 1,
// so an unfinished About page is never deployed by accident (use --allow-placeholders to preview).
import { writeFileSync } from "node:fs";
import { CSS, FAVICON, FONTS, nav as siteNav, foot as siteFoot } from "./theme.mjs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const NAME = process.env.ABOUT_NAME || "[YOUR NAME]";
const ROLE = process.env.ABOUT_ROLE || "Founder";
const BIO = process.env.ABOUT_BIO || "[TWO OR THREE TRUE SENTENCES ABOUT YOU: your background, why you built Demoripple]";
const isTeam = /team/i.test(NAME);
const EMAIL = process.env.SUPPORT_EMAIL || "demoripplevideo@gmail.com";
const same = [process.env.ABOUT_LINKEDIN, process.env.ABOUT_X].filter(Boolean);
const placeholders = NAME.startsWith("[") || BIO.startsWith("[");
const esc = (s) => s.split("&").join("&amp;").split("<").join("&lt;").split('"').join("&quot;");
const SITE = "https://demoripple.app";
const desc = "Demoripple is a web app that turns a screen recording into a branded, narrated demo video. Meet the person behind it and see how we handle your data and your approval.";

const ld = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "AboutPage", "@id": SITE + "/about#page", url: SITE + "/about", name: "About Demoripple", about: { "@id": SITE + "/#org" }, inLanguage: "en" },
    ...(isTeam ? [] : [{ "@type": "Person", "@id": SITE + "/about#founder", name: NAME, jobTitle: ROLE, worksFor: { "@id": SITE + "/#org" }, ...(same.length ? { sameAs: same } : {}) }]),
  ],
};

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-T6BQDCBZ');</script><meta name="viewport" content="width=device-width, initial-scale=1">
<title>About Demoripple · Who builds it and how it works</title><meta name="description" content="${desc}"><link rel="canonical" href="${SITE}/about"><meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="website"><meta property="og:site_name" content="Demoripple"><meta property="og:title" content="About Demoripple"><meta property="og:description" content="${desc}"><meta property="og:url" content="${SITE}/about"><meta property="og:image" content="${SITE}/og.png"><meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">${JSON.stringify(ld)}</script>
${FONTS}${FAVICON}<style>${CSS}
.who{background:rgba(255,255,255,.05);border:1px solid var(--line);border-radius:20px;padding:20px 24px}.who b{font-size:18px;color:#fff}</style></head><body>${siteNav("")}<main>
<h1>About Demoripple</h1>
<p><strong>Demoripple is a web app that turns a screen recording of your software into a branded, narrated demo video.</strong> You record your product once. Demoripple watches the recording, writes a script from it, adds an AI voiceover and your branding, and renders the finished video.</p>

<h2>Who builds it</h2>
<div class="who"><b>${esc(NAME)}</b><br><span class="muted">${isTeam ? "Based in India" : esc(ROLE) + ", Demoripple, India"}</span><p>${esc(BIO)}</p></div>

<h2>How we work</h2>
<ul>
<li><strong>You approve every word.</strong> Nothing is voiced or rendered until you approve the script.</li>
<li><strong>Your content stays yours.</strong> We do not use your recordings or notes to train AI models. Parts of them go to our AI and voice providers only to analyse, write and narrate your video.</li>
<li><strong>Plain pricing.</strong> The first video is free. After that there are two plans: Starter at ₹499 per month for 10 minutes of finished video, and Pro at ₹1,499 per month for 45 minutes and teammate invites, and you can cancel any time.</li>
<li><strong>Honest about AI.</strong> Scripts and voices can contain mistakes, so watch the whole video before you publish it.</li>
</ul>

<h2>Contact</h2>
<p>Questions, feedback or a problem? Email <a href="mailto:${EMAIL}">${EMAIL}</a> or see the <a href="/support">support page</a>. Read how we handle data in the <a href="/privacy">privacy policy</a>.</p>
</main>${siteFoot}</body></html>
`;

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "web", "about.html");
writeFileSync(out, html);
console.log("Wrote " + out);
if (placeholders && !process.argv.includes("--allow-placeholders")) { console.error("Name or bio is still a placeholder. Set ABOUT_NAME and ABOUT_BIO, or pass --allow-placeholders to preview."); process.exit(1); }
