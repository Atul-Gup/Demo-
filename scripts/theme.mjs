// Shared look for the generated content pages (blog, guides, about, legal, FAQ, support).
// The homepage (web/index.html) and the app have their own files; they share the same tokens.
export const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&family=JetBrains+Mono:wght@500&display=swap" rel="stylesheet">`;

export const FAVICON = `<link rel="icon" href="/favicon.ico" sizes="48x48"><link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-180.png"><meta name="theme-color" content="#06232A">`;

const RIPPLE = `<svg class="lo" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="28" fill="none" stroke="#35C1CC" stroke-opacity=".45" stroke-width="5"/><circle cx="32" cy="32" r="17" fill="none" stroke="#35C1CC" stroke-width="9"/><circle cx="32" cy="32" r="5.5" fill="#FF7A59"/></svg>`;
export const logo = (size = 23) => `<a class="logo" href="/" aria-label="Demoripple" style="font-size:${size}px">dem${RIPPLE}ripple</a>`;

export const CSS = `
:root{--ink:#06232A;--teal:#0E7C86;--teal2:#35C1CC;--coral:#FF7A59;--line:rgba(255,255,255,.12);--mut:#9FC4C8;--txt:#D3E8EA}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--ink);color:var(--txt);font:17px/1.75 "Plus Jakarta Sans",system-ui,sans-serif;overflow-x:hidden}
.bg{position:absolute;inset:0 0 auto 0;height:820px;background:radial-gradient(circle at 50% -10%,#0E7C8670,#06232A 62%);pointer-events:none;z-index:0}
a{color:#A8F2F7}
.site-nav{position:sticky;top:14px;z-index:30;width:min(960px,calc(100% - 28px));margin:14px auto 0;display:flex;justify-content:space-between;align-items:center;padding:9px 10px 9px 24px;background:rgba(10,47,55,.82);backdrop-filter:blur(16px);border:1px solid var(--line);border-radius:99px;position:sticky}
.site-nav .l{display:flex;gap:26px;font-size:14px;font-weight:500;color:var(--mut)}
.site-nav .l a{color:var(--mut);text-decoration:none;padding:8px 0}.site-nav .l a:hover,.site-nav .l a.on{color:#fff}
.logo{font-weight:800;letter-spacing:-.03em;line-height:1;display:inline-flex;align-items:center;color:#fff;text-decoration:none}
.logo .lo{width:.88em;height:.88em;margin:0 .03em;position:relative;top:.02em}
.logo .lo circle:first-child{transform-origin:center;animation:lr 3.2s ease-out infinite}
@keyframes lr{0%{transform:scale(.7);opacity:.2}70%{opacity:.7}100%{transform:scale(1.12);opacity:0}}
.btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:11px 24px;border-radius:99px;background:var(--coral);color:#2A0E05;font-weight:800;font-size:15px;text-decoration:none;transition:.25s}
.btn:hover{transform:translateY(-2px);box-shadow:0 14px 36px -10px rgba(255,122,89,.8)}
.site-nav .btn{min-height:40px;padding:9px 20px;font-size:14px}
main{position:relative;z-index:1;max-width:740px;margin:0 auto;padding:64px 22px 40px}
h1{font-size:44px;line-height:1.08;letter-spacing:-.04em;font-weight:800;color:#fff;margin:.35em 0 .3em}
h2{font-size:28px;line-height:1.2;letter-spacing:-.03em;font-weight:800;color:#fff;margin:2em 0 .5em;scroll-margin-top:100px}
h3{font-size:19px;color:#fff;letter-spacing:-.01em}
p{margin:0 0 1.15em}
strong,b{color:#fff}
.muted{color:var(--mut);font-size:14.5px}
.tag{display:inline-block;font:500 11px "JetBrains Mono",monospace;letter-spacing:.1em;text-transform:uppercase;color:#A8F2F7;background:rgba(53,193,204,.12);border:1px solid rgba(53,193,204,.35);padding:4px 12px;border-radius:99px}
.lede{font-size:20px;line-height:1.6;color:#B4D3D6;margin:.4em 0 1.4em}
ul,ol{padding-left:1.3em}li{margin:.35em 0}
.answer{background:rgba(53,193,204,.09);border:1px solid rgba(53,193,204,.35);border-radius:18px;padding:18px 22px;margin:22px 0 8px;color:#E4F3F4}
table{width:100%;border-collapse:collapse;font-size:15px;margin:16px 0;display:block;overflow-x:auto;border-radius:14px}
th,td{border:1px solid var(--line);padding:10px 14px;text-align:left;vertical-align:top}th{background:rgba(255,255,255,.07);color:#fff}td{background:rgba(255,255,255,.03)}
pre{white-space:pre-wrap;background:#041A20;border:1px solid var(--line);color:#CFEFF2;padding:18px;border-radius:16px;font:14px/1.6 ui-monospace,Menlo,Consolas,monospace;overflow-x:auto}
code{font-family:ui-monospace,Menlo,Consolas,monospace;background:rgba(255,255,255,.08);padding:1px 6px;border-radius:6px;font-size:.92em}
.cta{position:relative;overflow:hidden;margin:44px 0 8px;border:1px solid rgba(53,193,204,.5);border-radius:24px;padding:26px 30px;background:linear-gradient(160deg,rgba(14,124,134,.3),rgba(11,59,69,.4))}
.cta p{color:#EAF6F6;position:relative}.cta .btn{position:relative}
.cta:before{content:"";position:absolute;right:-60px;top:-60px;width:220px;height:220px;border-radius:50%;border:1px solid rgba(53,193,204,.28);box-shadow:0 0 0 30px rgba(53,193,204,.05),0 0 0 60px rgba(53,193,204,.03)}
.card{display:block;border:1px solid var(--line);border-radius:24px;padding:24px 28px;margin:16px 0;text-decoration:none;color:inherit;background:linear-gradient(160deg,rgba(255,255,255,.07),rgba(255,255,255,.02));transition:.3s}
.card:hover{border-color:rgba(53,193,204,.6);transform:translateY(-3px)}
.card h2{margin:.6em 0 .25em;font-size:24px;line-height:1.2}.card p{margin:.3em 0 0;color:#B4D3D6;font-size:16px;line-height:1.6}
details{border:1px solid var(--line);border-radius:16px;padding:14px 20px;margin:10px 0;background:rgba(255,255,255,.04)}
summary{cursor:pointer;font-weight:700;color:#fff}details p{margin:10px 0 0;color:#B4D3D6;font-size:16px}
.rel,.more{list-style:none;padding:0}.rel li,.more li{margin:.5em 0}
.rel a,.more a{display:block;border:1px solid var(--line);border-radius:16px;padding:14px 20px;background:rgba(255,255,255,.04);color:#fff;text-decoration:none;font-weight:600;transition:.25s}
.rel a:hover,.more a:hover{border-color:rgba(53,193,204,.6);transform:translateX(4px)}
p.more{margin:1em 0}p.more a{display:inline;border:0;padding:0;background:none;color:#A8F2F7;font-weight:600}
.site-foot{position:relative;z-index:1;border-top:1px solid var(--line);margin-top:70px;padding:30px 28px;color:#7FA5AA;font-size:13px}
.site-foot .in{max-width:1180px;margin:0 auto;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:14px}
.site-foot a{color:var(--mut);text-decoration:none}.site-foot a:hover{color:#fff}.site-foot a.logo{color:#fff}
.site-foot .in>span:nth-child(2){display:flex;flex-wrap:wrap;gap:6px 18px}
@media(max-width:860px){.site-nav .l{display:none}}
@media(max-width:560px){h1{font-size:32px}h2{font-size:24px}body{font-size:16.5px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

// active: "blog" | "guides" | ""
export const nav = (active = "") => `<div class="bg"></div><nav class="site-nav" aria-label="Main">${logo(23)}<div class="l"><a href="/#how">How it works</a><a href="/#features">Features</a><a href="/#pricing">Pricing</a><a href="/learn"${active === "guides" ? ' class="on"' : ""}>Guides</a><a href="/blog"${active === "blog" ? ' class="on"' : ""}>Blog</a></div><a class="btn" href="/app#/signup">Start free</a></nav>`;

export const foot = `<footer class="site-foot"><div class="in">${logo(19)}<span><a href="/about">About</a><a href="/blog">Blog</a><a href="/learn">Guides</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/faq">FAQ</a><a href="/support">Support</a></span><span>© Demoripple</span></div></footer>`;
