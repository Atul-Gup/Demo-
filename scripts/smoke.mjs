// Release smoke test. Makes no paid AI calls and changes no data.
//   node scripts/smoke.mjs                      -> production (demoripple.app)
//   SMOKE_SITE=https://demoforge-dev.vercel.app SMOKE_API=https://api-staging-87b05543.up.railway.app node scripts/smoke.mjs
//   SMOKE_TOKEN=<sign-in token or login token>  -> also checks the signed-in calls (read only)
const SITE = (process.env.SMOKE_SITE ?? "https://demoripple.app").replace(/\/$/, "");
const API = (process.env.SMOKE_API ?? "https://api-production-f9ba84f7.up.railway.app").replace(/\/$/, "");
const TOKEN = process.env.SMOKE_TOKEN ?? "";
let fails = 0;
const out = [];
async function check(name, fn) {
  try { const r = await fn(); if (r === true) out.push(`  ok    ${name}`); else { fails++; out.push(`  FAIL  ${name}: ${r}`); } }
  catch (e) { fails++; out.push(`  FAIL  ${name}: ${e.message}`); }
}
const get = (url, opts = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(15000), ...opts });
const auth = { authorization: "Bearer " + TOKEN };

await check("site loads", async () => { const r = await get(SITE + "/"); const t = await r.text(); return r.status === 200 && /Demoripple|demo/i.test(t) || `status ${r.status}`; });
for (const f of ["app.js", "style.css", "config.js", "recorder.js"]) await check(`site serves ${f}`, async () => { const r = await get(`${SITE}/${f}`); return r.status === 200 || `status ${r.status}`; });
await check("site security headers", async () => {
  const h = (await get(SITE + "/")).headers, miss = ["strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy"].filter((k) => !h.get(k));
  return !miss.length || "missing " + miss.join(", ");
});
await check("site points at the right API", async () => { const t = await (await get(SITE + "/config.js")).text(); return t.includes(API) || "config.js does not mention " + API; });
await check("home is the landing page and the app lives at /app", async () => {
  const home = await (await get(SITE + "/")).text(), app = await get(SITE + "/app"), appHtml = await app.text();
  return (home.includes("application/ld+json") && home.includes("<h1>") && app.status === 200 && appHtml.includes('id="app"') && appHtml.includes("noindex")) || "landing or /app is wrong";
});
await check("robots.txt, sitemap.xml and llms.txt are served and the app is kept out of search", async () => {
  const r = await get(SITE + "/robots.txt"), t = await r.text(), sm = await get(SITE + "/sitemap.xml"), ll = await get(SITE + "/llms.txt");
  const blocksAll = t.split(String.fromCharCode(10)).some((l) => l.trim() === "Disallow: /");
  return (r.status === 200 && t.includes("Disallow: /app") && t.includes("sitemap.xml") && !blocksAll && sm.status === 200 && ll.status === 200) || "a search file is missing or blocks everything";
});
await check("privacy, terms, FAQ and support pages exist", async () => {
  const bad = [];
  for (const p of ["privacy", "terms", "faq", "support"]) { const r = await get(`${SITE}/${p}`); if (r.status !== 200) bad.push(`/${p} ${r.status}`); }
  return !bad.length || bad.join(", ");
});
await check("API /health", async () => { const r = await get(API + "/health"); return (r.status === 200 && (await r.text()).trim() === "ok") || `status ${r.status}`; });
await check("API security headers", async () => { const h = (await get(API + "/health")).headers; return (h.get("x-content-type-options") === "nosniff") || "no nosniff header"; });
await check("API refuses unauthenticated project list", async () => { const r = await get(API + "/api/projects"); return r.status === 401 || `status ${r.status} (should be 401)`; });
await check("API refuses a made-up token", async () => { const r = await get(API + "/api/projects", { headers: { authorization: "Bearer a.b.c" } }); return [401, 403].includes(r.status) || `status ${r.status}`; });
await check("CORS only allows the site", async () => {
  const r = await get(API + "/api/auth-config", { headers: { origin: "https://evil.example" } });
  return !r.headers.get("access-control-allow-origin") || "evil origin was allowed";
});
await check("CORS allows the site itself", async () => { const r = await get(API + "/api/auth-config", { headers: { origin: SITE } }); return r.headers.get("access-control-allow-origin") === SITE || "site origin not allowed"; });
await check("share link with a bad token is 404", async () => { const r = await get(API + "/s/" + "0".repeat(32)); return r.status === 404 || `status ${r.status}`; });
await check("files need sign-in", async () => { const r = await get(API + "/files/x/assets/logo.png"); return [401, 403].includes(r.status) || `status ${r.status}`; });
if (TOKEN) {
  await check("signed in: project list", async () => { const r = await get(API + "/api/projects", { headers: auth }); return r.status === 200 && Array.isArray(await r.json()) || `status ${r.status}`; });
  await check("signed in: voices", async () => { const r = await get(API + "/api/voices", { headers: auth }); return r.status === 200 || `status ${r.status}`; });
  await check("signed in: someone else's job id is unknown", async () => { const r = await get(API + "/api/jobs/doesnotexist", { headers: auth }); return r.status === 404 || `status ${r.status}`; });
} else out.push("  skip  signed-in checks (set SMOKE_TOKEN to include them)");

console.log(`Smoke test: ${SITE}  +  ${API}\n${out.join("\n")}\n${fails ? `${fails} check(s) failed` : "All checks passed"}`);
process.exit(fails ? 1 : 0);
