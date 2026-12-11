/* Demoripple UI. No framework, no build step. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// API lives on Railway when hosted (config.js sets window.DEMO_API); same origin locally.
const API = (window.DEMO_API || "").replace(/\/$/, "");
const getToken = () => localStorage.getItem("df_token") || "";
const clearSession = () => ["df_token", "df_refresh", "df_exp"].forEach((k) => localStorage.removeItem(k));
// Customer sign-in (Google / email link) runs on Supabase Auth. The server tells us its public URL and key.
let authCfg;
// Dev only: open /app?authdemo=1#/signin to click through every sign-in and sign-up screen against a pretend sign-in service. Nothing is saved or sent anywhere.
const AUTH_DEMO = window.DEMO_ENV === "dev" && /[?&]authdemo\b/.test(location.search);
const DEMO_AUTH = "https://auth-demo.invalid";
if (AUTH_DEMO) {
  const realFetch = window.fetch.bind(window), reply = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { "content-type": "application/json" } });
  window.fetch = async (u, o = {}) => {
    const url = String(u);
    if (!url.startsWith(DEMO_AUTH)) return realFetch(u, o);
    await new Promise((r) => setTimeout(r, 500));
    const b = o.body ? JSON.parse(o.body) : {};
    const acc = JSON.parse(sessionStorage.getItem("demoAcc") || "{}"), save = () => sessionStorage.setItem("demoAcc", JSON.stringify(acc));
    if (url.includes("grant_type=password")) return b.password === "Demo1234" || (b.email && acc[b.email.toLowerCase()] === b.password) ? reply({ access_token: "demo.demo.demo", refresh_token: "", expires_in: 3600 }) : reply({ msg: "Invalid login credentials" }, 400);
    if (url.includes("/signup")) { if (/exists/i.test(b.email || "")) return reply({ identities: [] }); acc[b.email.toLowerCase()] = b.password; sessionStorage.setItem("demoLast", b.email.toLowerCase()); save(); return reply({ id: "demo", identities: [{}] }); }
    if (url.includes("/recover")) { sessionStorage.setItem("demoLast", (b.email || "").toLowerCase()); return reply({}); }
    if (url.includes("/auth/v1/user")) { const last = sessionStorage.getItem("demoLast"); if (last && b.password) { acc[last] = b.password; save(); } return reply({}); }
    return reply({});
  };
}
const getAuthCfg = () => (authCfg ??= AUTH_DEMO ? Promise.resolve({ password: false, openSignup: true, supabase: { url: DEMO_AUTH, key: "demo" } }) : fetch(API + "/api/auth-config").then((r) => r.json()).catch(() => ({ password: true, supabase: null })));
function saveSession(s) {
  localStorage.setItem("df_token", s.access_token); localStorage.setItem("df_refresh", s.refresh_token || "");
  localStorage.setItem("df_exp", String(Date.now() + (Number(s.expires_in) || 3600) * 1000));
}
/** Supabase tokens last about an hour. Swap in a new one shortly before the old one expires. */
async function refreshSession() {
  const rt = localStorage.getItem("df_refresh");
  if (!rt || Number(localStorage.getItem("df_exp") || 0) - Date.now() > 120000) return;
  const { supabase } = await getAuthCfg();
  if (!supabase) return;
  try {
    const r = await fetch(supabase.url + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: supabase.key, "content-type": "application/json" }, body: JSON.stringify({ refresh_token: rt }) });
    if (r.ok) saveSession(await r.json()); else if (r.status === 400 || r.status === 401) clearSession();
  } catch {}
}
setInterval(refreshSession, 60000);
const authHeaders = () => (getToken() ? { authorization: "Bearer " + getToken() } : {});
// URL for <img>/<video>/<a>, which cannot send headers: prefix the API and pass the token in the query.
const media = (u) => API + u + (getToken() ? (u.includes("?") ? "&" : "?") + "token=" + getToken() : "");

async function api(path, opts = {}) {
  await refreshSession();
  const r = await fetch(API + "/api" + path, { ...opts, headers: { ...authHeaders(), ...(opts.body && typeof opts.body === "string" ? { "content-type": "application/json" } : {}) } });
  if (r.status === 401 && path !== "/login") { clearSession(); throw new Error("LOGIN"); }
  if (!r.ok) {
    let m = r.statusText;
    try {
      const j = await r.json();
      m = j.error || m;
      if (r.status === 403 && j.code === "invite") { clearSession(); setTimeout(() => toast(m, true), 300); throw new Error("LOGIN"); }
      if (r.status === 402 && j.code === "upgrade") setTimeout(async () => { if (await ask({ title: "Upgrade needed", body: m, ok: "Open Billing" })) location.hash = "#/billing"; }, 50);
    } catch (e) { if (e.message === "LOGIN") throw e; }
    throw new Error(m);
  }
  return (r.headers.get("content-type") || "").includes("json") ? r.json() : r;
}
const post = (p, b) => api(p, { method: "POST", body: JSON.stringify(b ?? {}) });
const put = (p, b) => api(p, { method: "PUT", body: JSON.stringify(b) });

function upload(url, file, onProgress) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open("PUT", API + url);
    if (getToken()) x.setRequestHeader("authorization", "Bearer " + getToken());
    x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => (x.status < 300 ? res(JSON.parse(x.responseText || "{}")) : rej(new Error(JSON.parse(x.responseText || "{}").error || x.statusText)));
    x.onerror = () => rej(new Error("Upload failed"));
    x.send(file);
  });
}

async function waitJob(job, panel) {
  const draw = (pct, text, err) => {
    if (!panel) return;
    panel.hidden = false; panel.classList.toggle("err", !!err);
    panel.innerHTML = `<div class="prog-top"><span>${esc(text)}</span><b>${err ? "" : Math.round(pct) + "%"}</b></div><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="${esc(text)}"><i style="width:${Math.max(3, pct)}%"></i></div>`;
  };
  draw(0, "Starting…");
  for (;;) {
    const j = await api("/jobs/" + job.id);
    if (j.status === "done") { draw(100, "Done"); return j; }
    if (j.status === "error") { draw(0, "Something went wrong", true); throw new Error(j.error); }
    draw(j.pct || 0, j.status === "queued" ? "Waiting for another task to finish…" : j.stage || "Working…");
    await sleep(800);
  }
}
const activity = () => '<div class="activity" hidden role="status" aria-live="polite"></div>';
const busy = (btn, on, label) => { btn.disabled = on; if (on) { btn.dataset.l = btn.innerHTML; btn.innerHTML = `<span class="spin"></span> ${label || "Working…"}`; } else if (btn.dataset.l) btn.innerHTML = btn.dataset.l; };

// Branded confirmation (replaces the browser's confirm and prompt). Resolves true/false, or with typed text when typeName is set.
function ask(o) {
  return new Promise((res) => {
    const d = document.createElement("dialog"); d.className = "dlg"; d.setAttribute("aria-labelledby", "dlg-t");
    d.innerHTML = `<form method="dialog"><h2 id="dlg-t">${esc(o.title || "Are you sure?")}</h2><p class="sub">${esc(o.body || "").replace(/\n+/g, "<br><br>")}</p>
      ${o.typeName ? `<label for="dlg-i">Type <b>${esc(o.typeName)}</b> to confirm</label><input id="dlg-i" type="text" autocomplete="off">` : ""}${o.field ? `<label for="dlg-i">${esc(o.field.label)}</label><input id="dlg-i" type="text" autocomplete="off" maxlength="60" value="${esc(o.field.value || "")}">` : ""}
      <div class="row dlg-end"><button value="cancel" class="ghost">${esc(o.cancel || "Cancel")}</button><button value="ok" class="${o.danger ? "danger solid" : "primary"}" id="dlg-ok">${esc(o.ok || "Continue")}</button></div></form>`;
    document.body.appendChild(d);
    const inp = d.querySelector("#dlg-i");
    if (inp) inp.oninput = () => (d.querySelector("#dlg-ok").disabled = !inp.value.trim());
    if (inp) d.querySelector("#dlg-ok").disabled = !inp.value.trim();
    d.onclose = () => { const ok = d.returnValue === "ok"; const v = inp ? inp.value : ""; d.remove(); res(o.typeName || o.field ? (ok ? v : null) : ok); };
    d.showModal();
  });
}

function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : ""); t.textContent = msg; if (bad) t.setAttribute("role", "alert");
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), bad ? 10000 : 4500);
}

// ---------- inline validation: a message under the field, cleared as soon as the customer edits it ----------
const MB = 1048576;
let feN = 0;
function clearFieldError(i) {
  if (i._ferr) { i._ferr.remove(); i._ferr = null; }
  if (i._d0 !== undefined) { if (i._d0) i.setAttribute("aria-describedby", i._d0); else i.removeAttribute("aria-describedby"); i._d0 = undefined; }
  i.classList.remove("invalid"); i.removeAttribute("aria-invalid");
}
function fieldError(input, msg, anchor) {
  clearFieldError(input);
  input.classList.add("invalid"); input.setAttribute("aria-invalid", "true");
  const e = document.createElement("div"); e.className = "ferr"; e.setAttribute("role", "alert"); e.textContent = msg;
  e.id = "fe" + (++feN); { input._d0 = input.getAttribute("aria-describedby") || ""; input.setAttribute("aria-describedby", (input._d0 + " " + e.id).trim()); }
  (anchor || input).insertAdjacentElement("afterend", e); input._ferr = e;
  const clear = () => clearFieldError(input);
  input.addEventListener("input", clear, { once: true }); input.addEventListener("change", clear, { once: true });
  if (!/^(INPUT|TEXTAREA|SELECT)$/.test(input.tagName)) setTimeout(clear, 9000);
  return false;
}
/** checks = [[element, message or ""]]. Shows every message, focuses the first one, returns true when all are fine. */
function check(checks) {
  let first = null;
  for (const [el, msg, anchor] of checks) { if (msg) { fieldError(el, msg, anchor); first = first || el; } else clearFieldError(el); }
  if (first) { first.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); if (first.focus) first.focus({ preventScroll: true }); }
  return !first;
}
const isUrl = (v) => {
  try { const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : "https://" + v); return /^https?:$/.test(u.protocol) && (/\.[a-z]{2,}$/i.test(u.hostname) || u.hostname === "localhost"); } catch { return false; }
};
const extOf = (f) => ((f.name.match(/\.([^.]+)$/) || [])[1] || "").toLowerCase();
function fileProblem(f, kind) {
  if (!f) return "Choose a file first.";
  if (!f.size) return `"${f.name}" is empty. Choose a different file.`;
  if (kind === "video") {
    if (!(f.type.startsWith("video/") || ["mp4", "mov", "webm", "m4v", "mkv"].includes(extOf(f)))) return `"${f.name}" is not a video. Use an MP4, MOV or WebM file.`;
    if (f.size > 500 * MB) return `"${f.name}" is too large (${Math.round(f.size / MB)} MB). The limit is 500 MB. Trim the recording or export it at a lower quality.`;
  } else if (kind === "image") {
    if (!(f.type.startsWith("image/") || ["png", "jpg", "jpeg", "webp", "gif", "svg"].includes(extOf(f)))) return `"${f.name}" is not an image. Use a PNG, JPG or WebP file.`;
    if (f.size > 8 * MB) return `"${f.name}" is too large (${(f.size / MB).toFixed(1)} MB). The limit is 8 MB.`;
  } else if (kind === "font") {
    if (!["ttf", "otf"].includes(extOf(f))) return `"${f.name}" is not a font file. Use a .ttf or .otf file.`;
    if (f.size > 15 * MB) return `"${f.name}" is too large. The limit is 15 MB.`;
  } else if (kind === "doc") {
    if (!["txt", "md", "pptx", "docx", "pdf", "png", "jpg", "jpeg", "webp"].includes(extOf(f))) return `"${f.name}" is not a supported type. Use text, Markdown, PowerPoint, Word, PDF or an image.`;
    if (f.size > 25 * MB) return `"${f.name}" is too large (${Math.round(f.size / MB)} MB). The limit is 25 MB.`;
  }
  return "";
}

const root = $("#app"), crumbs = $("#crumbs");
const setCrumbs = (items) => (crumbs.innerHTML = items.map((x, i) => (x.href ? `<a href="${x.href}">${esc(x.t)}</a>` : `<b>${esc(x.t)}</b>`) + (i < items.length - 1 ? '<span class="sep">/</span>' : "")).join(""));
const IC = {
  projects: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6.5h7v5h-7z M13.5 6.5h7v5h-7z M3.5 14.5h7v5h-7z M13.5 14.5h7v5h-7z"/></svg>',
  brand: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 100 17c1.4 0 1.9-1 1.4-2-.6-1.3.3-2.5 1.7-2.5H17a3.5 3.5 0 003.5-3.5c0-4.7-3.8-9-8.5-9z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/></svg>',
  knowledge: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5h10l4 4v11H5z M15 4.5v4h4 M8.5 12.5h7 M8.5 16h7"/></svg>',
  videos: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M10.5 9.5l4 2.5-4 2.5z"/></svg>',
  team: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c0-3 2.4-5 5.5-5s5.5 2 5.5 5 M16 6a3 3 0 010 5.6 M17.5 14c2 .4 3 2 3 5"/></svg>',
  billing: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="2.5"/><path d="M3.5 10.5h17 M7 15h3"/></svg>',
  requests: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/></svg>',
};
function setNav(id, active, brandName) {
  const link = (href, icon, label, on) => `<a href="${href}" class="${on ? "on" : ""}"><span class="ico">${icon}</span>${label}</a>`;
  $("#nav").innerHTML = (id ? `<a class="newbtn" href="#/p/${enc(id)}/new">＋ New video</a>` : "") + link("#/", IC.projects, "Projects", !id) + (id ? `<div class="grp">${esc(brandName || id)}</div>` +
    link(`#/p/${enc(id)}/brand`, IC.brand, "Brand kit", active === "brand") + link(`#/p/${enc(id)}/knowledge`, IC.knowledge, "Knowledge", active === "knowledge") + link(`#/p/${enc(id)}/videos`, IC.videos, "Videos", active === "videos") : "");
}
const bare = (on) => document.body.classList.toggle("bare", on);
let ME = null;
const getMe = async () => { const k = getToken() || "local"; if (ME && ME.k === k) return ME.v; const v = await api("/me").catch(() => ({ admin: false })); ME = { k, v }; return v; };
// Sidebar meter: video minutes left, on trial and on a paid plan. The owner has no limit, so no meter.
// The longest video this account may still make, in seconds (null = no limit). Set when the meter loads and again on the New video page.
let videoLeft = null, videoLeftPaid = false;
const mmins = (s) => Math.round((s / 60) * 10) / 10;
/** A message when a video of `len` seconds would not fit in what is left, otherwise "". */
const videoLimitMsg = (len) => videoLeft === null || !(len > videoLeft + 10) ? "" : videoLeftPaid
  ? `This video is about ${mmins(len)} minutes, but you have ${mmins(videoLeft)} minutes left in this billing period. Use a shorter recording, or wait until your plan renews.`
  : `Your free trial video can be up to ${mmins(videoLeft)} minutes, and this one is about ${mmins(len)}. Trim it, use a shorter recording, or subscribe to make longer videos.`;
function renderMeter(B) {
  let m = $("#meter");
  if (!B) { if (m) m.hidden = true; return; }
  if (!m) { const f = $(".side-foot"); if (!f) return; f.insertAdjacentHTML("beforebegin", '<div class="meter-card" id="meter" role="status"></div>'); m = $("#meter"); }
  const paid = !!B.subscribed;
  const left = paid ? B.minutesLeft : B.trialMinutesLeft, total = paid ? B.planMinutes : B.trialMinutes;
  const pct = total ? Math.max(0, Math.min(100, (left / total) * 100)) : 0;
  const used = !paid && B.trial && B.trial.usedRenders >= B.trial.maxRenders;
  const trialOut = !paid && B.trial && (used || B.trial.expired);
  const tone = trialOut || pct <= 15 ? " low" : pct <= 40 || (!paid && B.trial && B.trial.daysLeft && B.trial.daysLeft <= 2) ? " mid" : "";
  m.className = "meter-card" + tone;
  m.hidden = false;
  m.innerHTML = `<div class="meter-top"><b>${paid ? "Your plan" : "Free trial"}</b>${paid ? "" : '<a href="#/billing">Upgrade</a>'}</div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${left}" aria-label="Video minutes left"><i style="width:${Math.max(left > 0 ? 4 : 0, pct)}%"></i></div>
    <div class="meter-sub">${used ? `Trial video used · ${B.trialMinutesUsed ?? Math.min(total, Math.round((B.trial.usedSec / 60) * 10) / 10)} of ${total} min` : `${left} of ${total} min left`}${!paid && B.trial && B.trial.daysLeft ? ` · ${B.trial.daysLeft} day${B.trial.daysLeft === 1 ? "" : "s"} left` : ""}</div>`;
}
// First time a customer signs in: start with the free trial, or go to the paid plan.
async function firstLogin(B) {
  if (!B || B.choice || B.subscribed || sessionStorage.getItem("choiceLater")) return;
  sessionStorage.setItem("choiceLater", "1"); // asked once per visit
  const paidOn = B.enabled && (B.currencies || []).length;
  const go = await ask({ title: "Welcome to Demoripple", body: `Start with a free trial: ${B.trial ? B.trial.maxRenders : 1} video, up to ${B.trialMinutes} minutes of video, for ${B.trial ? B.trial.days : 7} days. No payment needed.${paidOn ? " Or choose a paid plan, from " + Math.min(...(B.plans && B.plans.length ? B.plans : [{ minutes: B.planMinutes }]).map((p) => p.minutes)) + " minutes a month." : " The paid plan is coming soon."}`, ok: "Start free trial", cancel: paidOn ? "See the paid plan" : "Maybe later" });
  try {
    if (go) { await post("/billing/choice", { choice: "trial" }); toast("Your free trial has started."); }
    else if (paidOn) { await post("/billing/choice", { choice: "paid" }); location.hash = "#/billing"; }
  } catch { /* try again next visit */ }
  meter();
}
let meterBusy = false;
async function meter() {
  if (!getToken() && !window.DEMO_ENV) return; // local single-user runs have no accounts
  if (meterBusy) return; meterBusy = true;
  try {
    const me = await getMe();
    if (me.admin) { videoLeft = null; return renderMeter(null); }
    const B = await api("/billing"); videoLeft = B.videoSecondsLeft ?? null; videoLeftPaid = !!B.subscribed; renderMeter(B); await firstLogin(B);
  } catch { /* the meter is optional */ } finally { meterBusy = false; }
}
const adminLink = () => getMe().then((m) => {
  const nav = $("#nav"); if (!nav) return;
  meter();
  const on = (h) => (location.hash === h ? "on" : "");
  if (getToken() && !$('#nav a[href="#/team"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/team" class="${on("#/team")}"><span class="ico">${IC.team}</span>Team</a>`);
  if (getToken() && !$('#nav a[href="#/billing"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/billing" class="${on("#/billing")}"><span class="ico">${IC.billing}</span>Billing</a>`);
  if (m.admin && !$('#nav a[href="#/dashboard"]')) nav.insertAdjacentHTML("afterbegin", `<a href="#/dashboard" class="${on("#/dashboard")}"><span class="ico">${IC.team}</span>Dashboard</a>`);
  if (m.admin && !$('#nav a[href="#/requests"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/requests" class="${on("#/requests")}"><span class="ico">${IC.requests}</span>Access requests</a>`);
});
$("#menubtn").setAttribute("aria-expanded", "false"); $("#menubtn").setAttribute("aria-controls", "nav");
$("#menubtn").onclick = () => { const o = document.body.classList.toggle("menu-open"); $("#menubtn").setAttribute("aria-expanded", String(o)); };
window.addEventListener("hashchange", () => { document.body.classList.remove("menu-open"); $("#menubtn").setAttribute("aria-expanded", "false"); });
// Sign out starts the page again from scratch, so nothing from the old session (open dialogs, cached account, requests in flight) can leave it stuck.
$("#signout").onclick = () => { clearSession(); sessionStorage.removeItem("choiceLater"); history.replaceState(null, "", location.pathname + "#/signin"); location.reload(); };

// ---------------- router ----------------
window.addEventListener("hashchange", route);
let lastHash = null;
// Tie every label to its field and give placeholder-only fields a name, whatever view just drew them.
let fixTimer = 0, uid = 0;
function fixA11y() {
  root.querySelectorAll("label:not([for])").forEach((l) => {
    if (l.querySelector("input,select,textarea")) return;
    const n = l.nextElementSibling, c = n && (n.matches("input,select,textarea") ? n : n.querySelector("input,select,textarea"));
    if (!c) return; if (!c.id) c.id = "f" + ++uid; l.htmlFor = c.id;
  });
  root.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,select").forEach((i) => {
    if (i.getAttribute("aria-label") || i.getAttribute("aria-labelledby")) return;
    if (i.labels && i.labels.length) return;
    const t = i.placeholder || i.title || (i.type === "range" ? "Position" : ""); if (t) i.setAttribute("aria-label", t);
  });
}
new MutationObserver(() => { clearTimeout(fixTimer); fixTimer = setTimeout(fixA11y, 50); }).observe(root, { childList: true, subtree: true });
// Mark the current page in the sidebar (and tell screen readers), whatever the last view left behind.
function markNav(parts) {
  const nav = $("#nav"); if (!nav) return;
  const page = ["team", "billing", "requests"].includes(parts[0]) ? parts[0] : "";
  if (page) nav.querySelectorAll("a").forEach((a) => a.classList.toggle("on", a.getAttribute("href") === "#/" + page));
  nav.querySelectorAll("a").forEach((a) => (a.classList.contains("on") ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
}
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  // A new screen starts at the top with a placeholder, so the old one never lingers while the next loads.
  const moved = location.hash !== lastHash; lastHash = location.hash;
  if (moved) {
    window.scrollTo(0, 0);
    if (getToken() && parts[0] !== "signin") root.innerHTML = '<div class="skel" aria-hidden="true"><i class="skel-h"></i><i class="skel-c"></i><i class="skel-c"></i></div>';
    root.setAttribute("aria-busy", "true");
  }
  $("#signout").hidden = !getToken();
  bare(!getToken()); // signed out: hide the app shell until we know whether to show sign-in
  const shown = async (v) => { await v; bare(false); await adminLink(); markNav(parts); root.removeAttribute("aria-busy"); const h = root.querySelector("h1"); if (h && moved) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };
  try {
    if (!parts.length) return await shown(viewProjects());
    if (parts[0] === "requests") return await shown(viewRequests());
    if (parts[0] === "dashboard") return await shown(viewDashboard());
    if (parts[0] === "team") return await shown(viewTeam());
    if (parts[0] === "billing") return await shown(viewBilling());
    if (parts[0] === "signin") { root.removeAttribute("aria-busy"); return await viewAuth("signin"); }
    if (parts[0] === "signup" || parts[0] === "forgot" || parts[0] === "reset" || parts[0] === "check-email") { root.removeAttribute("aria-busy"); return await viewAuth(parts[0] === "check-email" ? "check" : parts[0]); }
    if (parts[0] === "join" && parts[1]) { root.removeAttribute("aria-busy"); return await viewAuth("join", parts[1]); }
    if (parts[0] === "access") { root.removeAttribute("aria-busy"); const cf = await getAuthCfg(); return cf.supabase ? await viewAuth("signin") : await viewLogin(true, true); }
    if (parts[0] === "p" && parts[1] && parts[2] === "new") return await shown(viewNew(parts[1], parts[3]));
    if (parts[0] === "p" && parts[1] && parts[2] === "r" && parts[3]) return await shown(viewRecording(parts[1], parts[3], parts[4] || "upload"));
    if (parts[0] === "p" && parts[1]) return await shown(viewProject(parts[1], parts[2]));
  } catch (e) {
    if (e.message === "LOGIN") return viewLogin();
    bare(false);
    root.innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="sub tight">${esc(e.message)}</p></div>`;
  }
}

const GOOGLE_G = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.100 0 24s.9 7.600 2.600 10.800l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.5 0 11.900-2.100 15.900-5.800l-7.500-5.800c-2.100 1.400-4.800 2.300-8.400 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>';

// Right-hand panel shared by the sign-in and invite pages (matches the public landing page).
const AUTH_ART = `<aside class="auth-art"><div class="auth-art-in">
  <div class="art-mock" aria-hidden="true"><div class="am-bar"><i></i><i></i><i></i></div>
    <div class="am-stage"><div class="am-chip"><svg><use href="#logo"/></svg>Your brand</div>
      <div class="am-grid"><i></i><i class="hot"></i><i></i></div>
      <svg class="am-line" viewBox="0 0 200 50" preserveAspectRatio="none"><path d="M0 40 C25 34 40 38 60 25 S100 30 125 16 S170 20 200 6" fill="none" stroke="#0E7C86" stroke-width="3"/></svg>
      <div class="am-zoom"></div><div class="am-cap">“See every metric update the moment a customer clicks.”</div></div></div>
  <h2>A branded demo video from one screen recording</h2>
  <ul class="auth-points"><li>Script written from your recording and product notes</li><li>You approve every word before it is voiced</li><li>Your logo and colours on every video</li></ul></div></aside>`;

// While the product is invite-only (window.DEMO_INVITE_ONLY in config.js), visitors see this page instead of sign-in.
// The sign-in page is untouched and still reachable at #/signin for people on the invite list.
function viewInvite() {
  bare(true); setCrumbs([]);
  root.innerHTML = `<div class="auth"><section class="auth-main"><div class="auth-card"><a class="logo" href="/" aria-label="Demoripple"><span class="wm" aria-hidden="true">dem<svg class="wm-o"><use href="#logo"/></svg>ripple</span></a>
      <span class="pill info invite-pill">Invite only</span>
      <h1>Demoripple is invite-only for now</h1><p class="sub">We are letting in a small group of teams first. Leave your email and we will send you an invite when your turn comes.</p>
      <label for="rq">Your email</label><input type="email" id="rq" placeholder="you@company.com" autocomplete="email" autofocus>
      <button type="button" class="primary wide" id="reqgo">Request an invite</button>
      <p class="small sub" id="reqmsg" style="margin:16px 0 0">No spam. We only use your email to send your invite.</p></div></section>
    ${AUTH_ART}</div>`;
  const send = async () => {
    const rq = $("#rq"), v = rq.value.trim();
    if (!check([[rq, !v ? "Enter your email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
    busy($("#reqgo"), true, "Sending…");
    try {
      const r = await fetch(API + "/api/request-access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not send the request. Try again.");
      $("#reqmsg").innerHTML = "<b style=\"color:var(--ok)\">Thanks.</b> You are on the list. We will email you when your invite is ready.";
      $("#reqgo").hidden = true; rq.disabled = true;
    } catch (e) { busy($("#reqgo"), false); fieldError(rq, /fetch|network/i.test(e.message) ? "Could not reach the server. Check your connection and try again." : e.message); }
  };
  $("#reqgo").onclick = send;
  $("#rq").addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
}

// ---------------- sign in, sign up, forgot and reset (Supabase Auth: Google, email and password, email link) ----------------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const authCard = (inner) => `<div class="auth"><section class="auth-main"><div class="auth-card"><a class="logo" href="/" aria-label="Demoripple"><span class="wm" aria-hidden="true">dem<svg class="wm-o"><use href="#logo"/></svg>ripple</span></a>${inner}</div></section>${AUTH_ART}</div>`;
const termsBox = '<label class="chk accept"><input type="checkbox" id="accept"> <span>I am 18 or older and I accept the <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>';
const passwordIssue = (v) => (v.length < 8 ? "Use at least 8 characters." : !/[a-z]/i.test(v) || !/\d/.test(v) ? "Add at least one letter and one number." : v.length > 72 ? "Keep the password under 72 characters." : "");
const strengthOf = (v) => { if (!v) return 0; if (passwordIssue(v)) return 1; let n = 2; if (v.length >= 12) n = 3; if (v.length >= 12 && (/[^\w\s]/.test(v) || (/[A-Z]/.test(v) && /[a-z]/.test(v)))) n = 4; return n; };
const meterHtml = '<div class="pwmeter" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div class="pwlabel" role="status"></div><ul class="pwrules" id="pwhelp"><li data-r="len">8 or more characters</li><li data-r="let">A letter</li><li data-r="num">A number</li></ul>';
const wireMeter = (pw) => pw.addEventListener("input", () => {
  const v = pw.value, n = strengthOf(v);
  $$(".pwmeter i").forEach((b, i) => b.classList.toggle("on", i < n)); $(".pwmeter").dataset.n = n;
  $(".pwlabel").textContent = v ? ["", "Weak", "OK", "Good", "Strong"][n] : "";
  const ok = { len: v.length >= 8, let: /[a-z]/i.test(v), num: /\d/.test(v) };
  $$(".pwrules li").forEach((li) => li.classList.toggle("ok", ok[li.dataset.r]));
});
const pwField = (id, label, ph, ac, extra = "") => `<label for="${id}">${label}</label><div class="pwwrap"><input type="password" id="${id}" ${ph ? `placeholder="${ph}"` : ""} autocomplete="${ac}" ${extra}><button type="button" class="pwshow" aria-pressed="false" aria-controls="${id}">Show</button></div>`;
const wirePw = () => $$(".pwshow").forEach((b) => (b.onclick = () => { const i = b.closest(".pwwrap").querySelector("input"), show = i.type === "password"; i.type = show ? "text" : "password"; b.textContent = show ? "Hide" : "Show"; b.setAttribute("aria-pressed", String(show)); }));
const landOn = () => { const h = $(".auth-card h1"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };
const legalLine = '<p class="small sub legal">By continuing you agree to the <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>';
const helpLine = '<p class="small sub help">Need help? Visit <a href="/support">support</a>.</p>';

/** One call to Supabase Auth. Returns { ok, status, j } and never throws for an HTTP error. */
async function authCall(sb, method, path, body, token) {
  const r = await fetch(sb.url + "/auth/v1" + path, { method, headers: { apikey: sb.key, "content-type": "application/json", ...(token ? { authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { ok: r.ok, status: r.status, j: await r.json().catch(() => ({})) };
}
function authMessage(res) {
  const m = res.j.msg || res.j.error_description || res.j.message || "";
  if (res.status === 429 || /rate limit|too many/i.test(m)) return "Too many attempts. Wait a minute and try again.";
  if (/invalid login credentials/i.test(m)) return "That email and password do not match. Check them and try again, or";
  if (/not confirmed/i.test(m)) return "Confirm your email first. We sent you a link when you created the account.";
  if (/already (been )?registered|already exists/i.test(m)) return "An account with this email already exists. Sign in instead.";
  if (/password/i.test(m) && /(weak|short|least|character)/i.test(m)) return "Choose a stronger password: at least 8 characters with a letter and a number.";
  if (/same.*password|different from the old/i.test(m)) return "Choose a password you have not used before.";
  return m || "Something went wrong. Try again.";
}
const netError = (e) => (/fetch|network|load failed/i.test(e.message) ? "Could not reach the sign-in service. Check your connection and try again." : e.message);
const enterApp = () => {
  if (AUTH_DEMO) { clearSession(); root.innerHTML = authCard('<h1>You are signed in</h1><p class="sub">Preview only. On the live site this takes you to your projects.</p><a class="btn primary wide" href="#/signin">Back to sign in</a><p class="small sub" style="margin-top:14px">In this preview, an account you create here can sign in with its own password for the rest of this browser session. The password <b>Demo1234</b> always works with any email.</p>'); return; }
  if (location.hash === "#/" || location.hash === "") route(); else location.hash = "#/"; };

async function viewAuth(mode, arg) {
  bare(true); setCrumbs([]);
  const cfg = await getAuthCfg(), sb = cfg.supabase;
  if (!sb) return viewLogin(true, true); // no customer sign-in on this server: the shared access password only
  const back = location.origin + "/"; // the landing page forwards the sign-in fragment on to /app
  const needAccept = () => { const a = $("#accept"); if (!a || a.checked) return false; check([[a, "Tick the box to accept the Terms and Privacy Policy.", a.closest("label")]]); return true; };
  const google = (label) => `<button class="sso wide" id="google" type="button">${GOOGLE_G}<span>${label}</span></button>`;
  const wireGoogle = () => { const g = $("#google"); if (g) g.onclick = () => { if (needAccept()) return; location.href = `${sb.url}/auth/v1/authorize?provider=google&redirect_to=${enc(back)}`; }; };
  const wireRequest = () => { // invite-only: ask for a place on the list
    const t = $("#reqtoggle"); if (!t) return;
    t.onclick = () => { const b = $("#reqbox"); b.hidden = !b.hidden; if (!b.hidden) { $("#rq").value = ($("#em") || {}).value || ""; $("#rq").focus(); } };
    $("#reqgo").onclick = async () => {
      const rq = $("#rq"), v = rq.value.trim();
      if (!check([[rq, !v ? "Enter your email address." : EMAIL_RE.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy($("#reqgo"), true, "Sending…");
      try {
        const r = await fetch(API + "/api/request-access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not send the request. Try again.");
        $("#reqmsg").innerHTML = '<b style="color:var(--ok)">Thanks.</b> We have your request and will email you when your invite is ready.';
        $("#reqgo").hidden = true;
      } catch (e) { busy($("#reqgo"), false); fieldError(rq, netError(e)); }
    };
  };
  const reqBox = '<div id="reqbox" hidden><label for="rq">Your email</label><input type="email" id="rq" placeholder="you@company.com" autocomplete="email"><button type="button" class="wide" id="reqgo">Send request</button><p class="small sub" id="reqmsg" style="margin:12px 0 0"></p></div>';
  const isInvited = async (v) => (await fetch(API + "/api/invited", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) }).then((x) => x.json()).catch(() => ({ ok: false }))).ok;

  // ---------- sign in ----------
  if (mode === "signin") {
    root.innerHTML = authCard(`<h1>Welcome back</h1><p class="sub">Sign in to keep making demo videos.</p>
      ${google("Continue with Google")}
      <div class="or"><span>or use your email</span></div>
      <form id="f" novalidate>
        <label for="em">Email</label><input type="email" id="em" placeholder="you@company.com" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" autofocus>
        <div class="lblrow"><label for="pw">Password</label><a href="#/forgot" class="small">Forgot password?</a></div>
        ${pwField("pw", "", "Your password", "current-password").replace("<label for=\"pw\"></label>", "")}
        <p class="lerr" id="lerr" role="alert"></p>
        <button class="primary wide" id="go" type="submit">Sign in</button>
      </form>
      <button type="button" class="alt" id="magic">Email me a sign-in link instead</button>
      <p class="small sub" id="msent" role="status" style="margin:8px 0 0"></p>
      <p class="small sub reqline">New to Demoripple? <a href="#/signup">Create an account</a></p>
      ${legalLine}${helpLine}`);
    wireGoogle(); wirePw();
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const em = $("#em"), pw = $("#pw"), btn = $("#go"), v = em.value.trim();
      $("#lerr").textContent = "";
      if (!check([[em, !v ? "Enter your email address." : EMAIL_RE.test(v) ? "" : "That does not look like an email address. Check it and try again."], [pw, pw.value ? "" : "Enter your password."]])) return;
      busy(btn, true, "Signing in…");
      try {
        const res = await authCall(sb, "POST", "/token?grant_type=password", { email: v, password: pw.value });
        if (!res.ok) throw new Error(authMessage(res));
        saveSession(res.j); enterApp();
      } catch (err) { busy(btn, false); const m = netError(err); $("#lerr").innerHTML = esc(m) + (/do not match/.test(m) ? ' <a href="#/forgot">reset your password</a>.' : ""); pw.focus(); pw.setSelectionRange(pw.value.length, pw.value.length); }
    };
    $("#magic").onclick = async () => {
      const em = $("#em"), btn = $("#magic"), v = em.value.trim();
      if (!check([[em, !v ? "Enter your email address first." : EMAIL_RE.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy(btn, true, "Sending…");
      try {
        const inv = await isInvited(v);
        const res = await authCall(sb, "POST", `/otp?redirect_to=${enc(back)}`, { email: v, create_user: !!inv || !!cfg.openSignup });
        if (!res.ok) throw new Error(/signup/i.test(res.j.msg || res.j.error_description || "") ? "This email does not have an account yet. Create one first." : authMessage(res));
        $("#msent").innerHTML = `<b style="color:var(--ok)">Check your inbox.</b> We sent a sign-in link to ${esc(v)}. It can take a minute; look in spam too.`;
        busy(btn, false); btn.textContent = "Send the link again";
      } catch (err) { busy(btn, false); fieldError(em, netError(err)); }
    };
    return;
  }

  // ---------- sign up ----------
  if (mode === "signup") {
    root.innerHTML = authCard(`<h1>Create your account</h1><p class="sub">${cfg.openSignup ? "Start with a free trial. No card needed." : "Demoripple is invite-only for now. If you were invited, create your account with the same email."}</p>
      <form id="f" novalidate>
        <label for="nm">Your name</label><input type="text" id="nm" placeholder="Priya Sharma" autocomplete="name" maxlength="80" autofocus>
        <label for="em">Email</label><input type="email" id="em" placeholder="you@company.com" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false">
        ${pwField("pw", "Password", "At least 8 characters", "new-password", 'aria-describedby="pwhelp"')}
        ${meterHtml}
        ${pwField("pw2", "Confirm password", "Type it again", "new-password")}
        ${termsBox}
        <p class="lerr" id="lerr" role="alert"></p>
        <button class="primary wide" id="go" type="submit">Create account</button>
      </form>
      <div class="or"><span>or</span></div>
      ${google("Sign up with Google")}
      <div id="notinvited" hidden class="note"><b>This email is not on the invite list yet.</b><br>Leave your email and we will send an invite when your turn comes. <button type="button" class="link" id="reqtoggle">Request access</button></div>${reqBox}
      <p class="small sub reqline">Already have an account? <a href="#/signin">Sign in</a></p>`);
    wireGoogle(); wirePw(); wireRequest(); wireMeter($("#pw"));
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const nm = $("#nm"), em = $("#em"), pw = $("#pw"), pw2 = $("#pw2"), acc = $("#accept"), btn = $("#go"), v = em.value.trim();
      $("#lerr").textContent = "";
      if (!check([
        [nm, nm.value.trim().length < 2 ? "Enter your name." : ""],
        [em, !v ? "Enter your email address." : EMAIL_RE.test(v) ? "" : "That does not look like an email address. Check it and try again."],
        [pw, !pw.value ? "Choose a password." : passwordIssue(pw.value)],
        [pw2, !pw2.value ? "Type the password again." : pw2.value !== pw.value ? "The two passwords do not match." : ""],
        [acc, acc.checked ? "" : "Tick the box to accept the Terms and Privacy Policy.", acc.closest("label")],
      ])) return;
      busy(btn, true, "Creating your account…"); $("#notinvited").hidden = true;
      try {
        if (!cfg.openSignup && !(await isInvited(v))) { busy(btn, false); $("#notinvited").hidden = false; return; }
        const res = await authCall(sb, "POST", `/signup?redirect_to=${enc(back)}`, { email: v, password: pw.value, data: { full_name: nm.value.trim() } });
        if (!res.ok) throw new Error(authMessage(res));
        if (res.j.access_token) { saveSession(res.j); return enterApp(); } // email confirmation is switched off: signed in straight away
        const shown = res.j.identities && res.j.identities.length === 0; // an account with this email already exists (Supabase hides it)
        // An account that was started earlier but never confirmed comes back looking new, but its identity is older than the confirmation mail just sent.
        const idt = res.j.identities && res.j.identities[0], t0 = Date.parse((idt && (idt.created_at || idt.last_sign_in_at)) || res.j.created_at || ""), t1 = Date.parse(res.j.confirmation_sent_at || "");
        if (!shown && t0 && t1 && t1 - t0 > 30000) { busy(btn, false); $("#lerr").innerHTML = 'This email is already registered but not confirmed yet. We sent a new confirmation link, so check your inbox and spam folder. Already confirmed? <a href="#/signin">Sign in</a>.'; return; }
        if (shown) { busy(btn, false); $("#lerr").innerHTML = 'An account with this email already exists. <a href="#/signin">Sign in</a>, or <a href="#/forgot">reset your password</a> if you forgot it.'; return; }
        sessionStorage.setItem("authCheck", JSON.stringify({ kind: "signup", email: v, exists: false }));
        location.hash = "#/check-email";
      } catch (err) { busy(btn, false); $("#lerr").textContent = netError(err); }
    };
    return;
  }

  // ---------- forgot password ----------
  if (mode === "forgot") {
    root.innerHTML = authCard(`<h1>Reset your password</h1><p class="sub">Enter your email and we will send you a link to choose a new password.</p>
      <form id="f" novalidate><label for="em">Email</label><input type="email" id="em" placeholder="you@company.com" autocomplete="email" inputmode="email" autocapitalize="off" spellcheck="false" autofocus>
      <p class="lerr" id="lerr" role="alert"></p><button class="primary wide" id="go" type="submit">Send reset link</button></form>
      <p class="small sub reqline"><a href="#/signin">Back to sign in</a></p>${helpLine}`);
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const em = $("#em"), btn = $("#go"), v = em.value.trim();
      if (!check([[em, !v ? "Enter your email address." : EMAIL_RE.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy(btn, true, "Sending…");
      try {
        const res = await authCall(sb, "POST", `/recover?redirect_to=${enc(back)}`, { email: v });
        if (!res.ok && res.status === 429) throw new Error(authMessage(res));
        // The same answer whether or not an account exists, so nobody can use this to find out who has one.
        sessionStorage.setItem("authCheck", JSON.stringify({ kind: "reset", email: v }));
        location.hash = "#/check-email";
      } catch (err) { busy(btn, false); $("#lerr").textContent = netError(err); }
    };
    return;
  }

  // ---------- join a team (arrives from the invite email) ----------
  if (mode === "join") {
    let inv;
    try {
      const r = await fetch(API + "/api/invite/" + enc(arg));
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "This invite is not valid.");
      inv = j;
    } catch (e) {
      root.innerHTML = authCard(`<h1>This invite cannot be used</h1><p class="sub">${esc(netError(e))}</p><a class="btn primary wide" href="#/signin">Go to sign in</a>${helpLine}`); landOn(); return;
    }
    root.innerHTML = authCard(`<h1>Join ${esc(inv.from)}'s team</h1><p class="sub">Create your Demoripple login to work on their projects and videos.</p>
      <form id="f" novalidate>
        <label for="em">Email</label><input type="email" id="em" value="${esc(inv.email)}" readonly>
        <label for="nm">Your name</label><input type="text" id="nm" placeholder="Priya Sharma" autocomplete="name" maxlength="80" autofocus>
        ${pwField("pw", "Password", "At least 8 characters", "new-password", 'aria-describedby="pwhelp"')}
        ${meterHtml}
        ${pwField("pw2", "Confirm password", "Type it again", "new-password")}
        ${termsBox}
        <p class="lerr" id="lerr" role="alert"></p>
        <button class="primary wide" id="go" type="submit">Create account and join</button>
      </form>
      <p class="small sub reqline">Already have an account? <a href="#/signin">Sign in</a></p>${helpLine}`);
    wirePw(); wireMeter($("#pw"));
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const nm = $("#nm"), pw = $("#pw"), pw2 = $("#pw2"), acc = $("#accept"), btn = $("#go");
      $("#lerr").textContent = "";
      if (!check([
        [nm, nm.value.trim().length < 2 ? "Enter your name." : ""],
        [pw, !pw.value ? "Choose a password." : passwordIssue(pw.value)],
        [pw2, !pw2.value ? "Type the password again." : pw2.value !== pw.value ? "The two passwords do not match." : ""],
        [acc, acc.checked ? "" : "Tick the box to accept the Terms and Privacy Policy.", acc.closest("label")],
      ])) return;
      busy(btn, true, "Creating your account…");
      try {
        const r = await fetch(API + "/api/invite/" + enc(arg) + "/accept", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: nm.value.trim(), password: pw.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || "Something went wrong. Try again.");
        if (j.exists) { busy(btn, false); $("#lerr").innerHTML = 'You already have an account with this email. <a href="#/signin">Sign in</a> to join the team.'; return; }
        if (j.ok) { // the account is created and confirmed: sign straight in
          const res = await authCall(sb, "POST", "/token?grant_type=password", { email: inv.email, password: pw.value });
          if (!res.ok) throw new Error(authMessage(res));
          saveSession(res.j); return enterApp();
        }
        // The server cannot create confirmed accounts: use normal sign-up, which sends one confirmation email.
        const res = await authCall(sb, "POST", `/signup?redirect_to=${enc(back)}`, { email: inv.email, password: pw.value, data: { full_name: nm.value.trim() } });
        if (!res.ok) throw new Error(authMessage(res));
        if (res.j.access_token) { saveSession(res.j); return enterApp(); }
        sessionStorage.setItem("authCheck", JSON.stringify({ kind: "signup", email: inv.email, exists: false }));
        location.hash = "#/check-email";
      } catch (err) { busy(btn, false); $("#lerr").textContent = netError(err); }
    };
    return;
  }

  // ---------- check your email (sign-up confirmation and password reset share one screen, so refresh and Back work) ----------
  if (mode === "check") {
    const st = JSON.parse(sessionStorage.getItem("authCheck") || "null");
    if (!st) { location.hash = "#/signin"; return; }
    const v = st.email, reset = st.kind === "reset";
    const sub = reset ? `If there is an account for <b>${esc(v)}</b>, we sent a link to reset the password.`
      : st.exists ? `There may already be an account for <b>${esc(v)}</b>. If so, sign in or reset your password. Otherwise we sent a confirmation link.`
      : `We sent a confirmation link to <b>${esc(v)}</b>. Open it to finish creating your account.`;
    root.innerHTML = authCard(`<h1>Check your email</h1><p class="sub">${sub}</p>
      <ul class="tips"><li>It can take a minute to arrive.</li><li>Look in your spam or promotions folder.</li><li>Check that the address above is spelled right.</li></ul>
      ${AUTH_DEMO ? `<a class="btn primary wide" href="${reset ? "#/reset" : "#/signin"}" id="demolink" style="margin-bottom:10px">Preview: open the ${reset ? "reset" : "confirmation"} email link</a>` : ""}
      <button class="alt" id="resend" type="button" style="margin-top:0">Send the email again</button><p class="small sub" id="rmsg" role="status" style="margin:10px 0 0"></p>
      <p class="small sub reqline"><a href="${reset ? "#/forgot" : "#/signup"}">Use a different email</a> · <a href="#/signin">Back to sign in</a></p>${helpLine}`);
    landOn();
    const dl = $("#demolink"); if (dl) dl.onclick = (e) => { if (reset) localStorage.setItem("df_token", "demo.demo.demo"); else { e.preventDefault(); saveSession({ access_token: "demo.demo.demo" }); enterApp(); } };
    const b = $("#resend"); let left = 30, timer;
    const tick = () => { b.disabled = left > 0; b.textContent = left > 0 ? `Send again in ${left}s` : "Send the email again"; if (left > 0) { left--; timer = setTimeout(tick, 1000); } };
    tick();
    b.onclick = async () => {
      busy(b, true, "Sending…");
      const r2 = await (reset ? authCall(sb, "POST", `/recover?redirect_to=${enc(back)}`, { email: v }) : authCall(sb, "POST", `/resend?redirect_to=${enc(back)}`, { type: "signup", email: v })).catch(() => ({ ok: false, status: 0, j: {} }));
      busy(b, false); $("#rmsg").textContent = r2.ok ? "Sent. It can take a minute." : authMessage(r2);
      if (r2.ok) { left = 30; tick(); }
    };
    return;
  }

  // ---------- reset password (arrives from the emailed link, which signs the person in for this one step) ----------
  if (mode === "reset") {
    const tok = getToken();
    if (!tok) { root.innerHTML = authCard('<h1>That link has expired</h1><p class="sub">Reset links work once and for a short time. Ask for a new one.</p><a class="btn primary wide" href="#/forgot">Send a new link</a>'); return; }
    let who = ""; try { who = JSON.parse(atob(tok.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).email || ""; } catch {}
    root.innerHTML = authCard(`<h1>Choose a new password</h1><p class="sub">${who ? `Setting a new password for <b>${esc(who)}</b>.` : "Choose the new password for your account."}</p>
      <form id="f" novalidate>
        ${pwField("pw", "New password", "", "new-password", 'aria-describedby="pwhelp" autofocus')}
        ${meterHtml}
        ${pwField("pw2", "Confirm new password", "", "new-password")}
        <p class="lerr" id="lerr" role="alert"></p>
        <button class="primary wide" id="go" type="submit">Save new password</button>
      </form>
      <p class="small sub reqline"><a href="#/signin">Back to sign in</a></p>${helpLine}`);
    wirePw(); wireMeter($("#pw"));
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const pw = $("#pw"), pw2 = $("#pw2"), btn = $("#go");
      $("#lerr").textContent = "";
      if (!check([[pw, !pw.value ? "Choose a password." : passwordIssue(pw.value)], [pw2, !pw2.value ? "Type the password again." : pw2.value !== pw.value ? "The two passwords do not match." : ""]])) return;
      busy(btn, true, "Saving…");
      try {
        const res = await authCall(sb, "PUT", "/user", { password: pw.value }, tok);
        if (!res.ok) throw new Error(res.status === 401 ? "That reset link has expired. Ask for a new one." : authMessage(res));
        toast("Password updated. You are signed in."); enterApp();
      } catch (err) { busy(btn, false); $("#lerr").textContent = netError(err); }
    };
  }
}

// The shared access password (the owner's own way in, and the only way in on servers without customer sign-in).
async function viewLogin(direct, pwOnly) {
  if (window.DEMO_INVITE_ONLY && !direct) return viewInvite();
  const cfg = await getAuthCfg();
  if (cfg.supabase && !pwOnly) return viewAuth("signin");
  bare(true); setCrumbs([]);
  root.innerHTML = authCard(`<h1>Sign in to Demoripple</h1><p class="sub">Pick up where you left off and keep making demo videos.</p>
      ${termsBox}
      <label for="pw">Access password</label><input type="password" id="pw" placeholder="Enter your password" autofocus autocomplete="current-password">
      <label class="chk"><input type="checkbox" id="showpw"> Show password</label>
      <button class="primary wide" id="go" data-gate>Sign in →</button><p class="small" id="lerr" role="alert" style="color:var(--bad);min-height:20px;margin:10px 0 0"></p>
      ${cfg.supabase ? '<p class="small sub reqline"><a href="#/signin">Sign in with your email instead</a></p>' : ""}`);
  const accepted = () => $("#accept").checked;
  const needAccept = () => { if (accepted()) return false; $("#accept").focus(); toast("Please accept the Terms and Privacy Policy to continue."); return true; };
  const syncAccept = () => { const el = $("#go"); el.classList.toggle("needs-accept", !accepted()); el.setAttribute("aria-disabled", String(!accepted())); };
  $("#accept").onchange = syncAccept; syncAccept();
  const go = async () => {
    if (needAccept()) return;
    const pw = $("#pw"), btn = $("#go");
    if (!check([[pw, pw.value ? "" : "Enter your password."]])) return;
    busy(btn, true, "Signing in…");
    try { const r = await post("/login", { password: pw.value }); localStorage.setItem("df_token", r.token || ""); if (/signin|access/.test(location.hash)) location.hash = "#/"; else route(); }
    catch (e) { busy(btn, false); fieldError(pw, e.message === "Wrong password" ? "That password is not correct. Check it and try again." : /fetch|network/i.test(e.message) ? "Could not reach the server. Check your connection and try again." : e.message); pw.select(); }
  };
  $("#showpw").onchange = (e) => ($("#pw").type = e.target.checked ? "text" : "password");
  $("#go").onclick = go;
  // Braces matter: returning false from an onkeydown handler cancels the keystroke.
  $("#pw").addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
}

// ---------------- projects ----------------
async function viewProjects() {
  setCrumbs([{ t: "Projects" }]); setNav(null);
  const list = await api("/projects");
  const q0 = "";
  const card = (p) => `<a class="proj" href="#/p/${enc(p.id)}/${p.recordings ? "videos" : "new"}"><div class="logo-box">${p.logo ? `<img src="${media(p.logo)}" alt="">` : `<div class="avatar">${esc((p.name || "?")[0].toUpperCase())}</div>`}<span class="chip ${p.recordings ? "ok" : ""}">${p.recordings ? "Has videos" : "New"}</span></div><div class="meta"><b>${esc(p.name)}</b><br><span class="sub tight small">${p.recordings} video${p.recordings === 1 ? "" : "s"}</span></div></a>`;
  root.innerHTML = `<div class="pagehead"><div><h1>Projects${list.length ? ` <span class="pill info">${list.length} active</span>` : ""}</h1><p class="sub">One project per product. It holds the brand kit, product knowledge and your videos.</p></div>
    <input id="psearch" type="text" placeholder="Search projects…" style="max-width:260px" ${list.length ? "" : "hidden"}></div>
    ${list.length ? "" : `<div class="card welcome"><h2>Make your first demo video</h2><p class="sub small">Three steps, about ten minutes. You approve every word before it is voiced.</p>
      <ol class="wsteps"><li><b>Name a project</b><span>One project per product.</span></li><li><b>Add a screen recording</b><span>Record here or upload a file.</span></li><li><b>Approve the script, pick a voice</b><span>Then download your video.</span></li></ol></div>`}
    <div class="card row" id="createbox"><input id="pname" type="text" placeholder="${list.length ? "New project name, for example Acme" : "Project name, for example Acme"}" style="max-width:340px"><button class="primary" id="pcreate">${list.length ? "Create project" : "Start"}</button></div>
    <div class="projects" id="plist"></div>`;
  const draw = (q) => { const l = list.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())); $("#plist").innerHTML = l.map(card).join("") || '<div class="empty" style="grid-column:1/-1">' + (list.length ? "No projects match your search." : "") + "</div>"; };
  draw(""); if (!list.length) $("#plist").hidden = true; $("#psearch").oninput = (e) => draw(e.target.value);
  const np = $("#newproj"); if (np) np.onclick = (e) => { e.preventDefault(); $("#pname").focus(); };
  $("#pcreate").onclick = async () => {
    const inp = $("#pname"), name = inp.value.trim();
    const dup = list.some((p) => p.name.toLowerCase() === name.toLowerCase());
    const msg = !name ? "Enter a project name, for example the name of your product." : name.length > 60 ? "That name is too long. Use 60 characters or fewer."
      : !/^[\w .\-()]+$/.test(name) || name.includes("..") ? "Use only letters, numbers, spaces, dots, dashes and brackets." : dup ? "A project with that name already exists. Choose another name." : "";
    if (!check([[inp, msg]])) return;
    try { await post("/projects", { name }); location.hash = "#/p/" + enc(name) + "/new"; } catch (e) { fieldError(inp, e.message); }
  };
  $("#pname").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#pcreate").click(); });
}

// ---------------- team ----------------
// ---------------- billing ----------------
const loadCheckout = () => window.Razorpay ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement("script"); s.src = "https://checkout.razorpay.com/v1/checkout.js"; s.onload = res; s.onerror = () => rej(new Error("Could not load the payment window. Check your connection and try again.")); document.head.appendChild(s); });
async function viewBilling() {
  setCrumbs([{ t: "Billing" }]); setNav(null);
  const B = await api("/billing"), me = await getMe();
  const date = (s) => new Date(s * 1000).toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });
  const plans = B.plans && B.plans.length ? B.plans : [{ id: "pro", name: "Pro", minutes: B.planMinutes, team: true, currencies: B.currencies || [], prices: B.prices }];
  const cs0 = [...new Set(plans.flatMap((p) => p.currencies))];
  const guess = cs0.length === 1 ? cs0[0] : /Calcutta|Kolkata/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "") ? "INR" : "USD";
  if (!B.enabled) { root.innerHTML = `<div class="pagehead"><div><h1>Billing</h1><p class="sub">Payments are not switched on yet.</p></div></div>`; return; }
  const t = B.trial;
  let body;
  if (B.subscribed) {
    const pct = Math.max(0, Math.min(100, Math.round((B.minutesLeft / B.planMinutes) * 100)));
    body = `<div class="card"><h2>Your plan${B.tier ? ": " + B.tier[0].toUpperCase() + B.tier.slice(1) : ""}</h2><p class="sub">${B.planMinutes} minutes of finished video each month.</p>
      <div class="usage"><div><b class="big">${B.minutesLeft}</b> <span class="sub">of ${B.planMinutes} minutes left this period</span></div>
      <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Minutes left"><i style="width:${Math.max(pct > 0 ? 3 : 0, pct)}%"></i></div></div>
      <p class="sub small">${B.cancelAtEnd ? `Your plan is cancelled and stays active until <b>${date(B.renewsAt)}</b>. It will not renew.` : `Renews on <b>${date(B.renewsAt)}</b> (${B.currency}). Unused minutes do not roll over.`}</p>
      ${B.cancelAtEnd || me.member ? "" : `<button type="button" class="ghost danger" id="cancelsub">Cancel plan</button>`}</div>`;
  } else {
    body = `<div class="card"><h2>${t.available ? "You have a free trial video" : "Subscribe to keep making videos"}</h2>
      <p class="sub">${t.available ? `Your free trial covers ${t.maxRenders} video (up to about ${Math.round(t.maxSec / 60)} minutes). Your trial runs for ${t.days} days (${t.daysLeft} left). After that you will need a plan.` : t.expired ? `Your ${t.days}-day free trial has ended.` : "Your free trial is used up."}</p>
      <div class="plans">${plans.map((p, i) => `<label class="planopt"><input type="radio" name="planpick" value="${p.id}" ${i === plans.length - 1 ? "checked" : ""}><span class="pbody"><span class="pname">${p.name}</span><span class="pprice"><b data-price="${p.id}">${p.prices[guess] || p.prices[p.currencies[0]]}</b><span class="sub"> / month</span></span><span class="sub small">${p.minutes} minutes of finished video each month · product knowledge${p.team ? " · invite teammates" : ""}. Cancel any time.</span></span></label>`).join("")}</div>
      <div class="plan">${cs0.length > 1 ? `<div><label for="cur">Pay in</label><select id="cur"><option value="INR" ${guess === "INR" ? "selected" : ""}>INR (India)</option><option value="USD" ${guess === "USD" ? "selected" : ""}>USD (international)</option></select></div>` : cs0.length === 1 ? `<input type="hidden" id="cur" value="${cs0[0]}">${cs0[0] === "INR" ? `<p class="sub small tight">Payments are in Indian rupees for now. International payments are coming soon.</p>` : ""}` : ""}</div>
      ${!cs0.length ? `<p class="sub small">Subscriptions are not available yet. Please check back soon.</p>` : me.member ? `<p class="sub small">Ask the account owner to subscribe.</p>` : `<button class="primary" id="subscribe">Subscribe</button>`}
      <p class="sub small">By subscribing you accept the <a href="/terms" target="_blank" rel="noopener">Terms</a>, including the refund rule. Payments are processed by ${B.provider === "dodo" ? "Dodo Payments" : "Razorpay"}.</p></div>`;
  }
  const waiting = B.awaitingPayment && !B.subscribed && (viewBilling.tries = (viewBilling.tries || 0) + 1) <= 6;
  root.innerHTML = `<div class="pagehead"><div><h1>Billing</h1><p class="sub">Your plan and video minutes.</p></div></div>${waiting ? `<p class="sub small" role="status">If you just paid, we are confirming it. This page updates by itself.</p>` : ""}${body}`;
  if (waiting) setTimeout(() => { if (location.hash.startsWith("#/billing")) viewBilling(); }, 4000);
  const cur = $("#cur"), picked = () => (document.querySelector("input[name=planpick]:checked") || {}).value || "pro";
  const reprice = () => plans.forEach((p) => { const e = document.querySelector(`[data-price="${p.id}"]`); if (e) e.textContent = p.prices[cur.value] || p.prices[p.currencies[0]]; });
  if (cur) cur.onchange = reprice;
  const sub = $("#subscribe");
  if (sub) sub.onclick = async () => {
    busy(sub, true, "Opening…");
    try {
      const s = await post("/billing/subscribe", { currency: cur.value, plan: picked() });
      if (s.checkoutUrl) { location.href = s.checkoutUrl; return; } // Dodo: hosted checkout, then back here
      await loadCheckout();
      new window.Razorpay({
        key: s.keyId, subscription_id: s.subscriptionId, name: "Demoripple", description: `${B.planMinutes} minutes of video per month`, prefill: { email: me.email || "" },
        handler: async (resp) => { try { await post("/billing/confirm", resp); toast("You are subscribed. Thank you!"); viewBilling(); } catch (e) { toast(e.message, true); viewBilling(); } },
        modal: { ondismiss: () => busy(sub, false) },
      }).open();
    } catch (e) { toast(e.message, true); busy(sub, false); }
  };
  const cs = $("#cancelsub");
  if (cs) cs.onclick = async () => {
    if (!(await ask({ title: "Cancel your plan?", body: "It stays active until the end of the period you paid for and will not renew. Unused minutes are not refunded.", ok: "Cancel plan", cancel: "Keep plan", danger: true }))) return;
    busy(cs, true, "Cancelling…");
    try { await post("/billing/cancel"); toast("Plan cancelled. It stays active until the period ends."); viewBilling(); } catch (e) { toast(e.message, true); busy(cs, false); }
  };
}

async function viewTeam() {
  setCrumbs([{ t: "Projects", href: "#/" }, { t: "Team" }]); setNav(null);
  const t = await api("/team");
  const list = (ms) => ms.length ? `<table class="list"><thead><tr><th>Email</th><th></th></tr></thead><tbody>${ms.map((e) => `<tr><td><b>${esc(e)}</b></td><td style="text-align:right">${t.member ? "" : `<button type="button" class="ghost" data-rs="${esc(e)}">Resend invite</button> <button type="button" class="ghost" data-rm="${esc(e)}">Remove</button>`}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">No teammates yet.</div>';
  root.innerHTML = `<div class="pagehead"><div><h1>Team</h1><p class="sub">${t.member ? "You are part of a shared account. You can see and work on every project in it." : "Add teammates to work in this account. They sign in with their own email and see all of your projects, brand kits and videos."}</p></div></div>
    ${t.locked ? `<div class="card"><h2>Teams are part of the Pro plan</h2><p class="sub">Subscribe to Pro to invite teammates. They get their own login and work on all of your projects, brand kits and videos.</p><a class="btn primary" href="#/billing">See the plan</a></div>` : ""}
    ${t.member || t.locked ? "" : `<div class="card"><h2>Invite a teammate</h2><p class="sub">Enter their work email. We email them a link to create their login and join your account. You can invite up to ${t.max} people.</p>
      <div class="row"><input type="email" id="tm" placeholder="name@company.com" autocomplete="off" style="flex:1;min-width:200px"><button type="button" class="primary" id="tmgo">Send invite</button></div><div id="invlink" class="small sub" style="margin-top:12px" hidden></div></div>`}
    <div class="card tablecard" id="tl"${t.locked ? " hidden" : ""}></div>
    ${t.member || t.locked ? "" : '<p class="sub small">Teammates can create and edit projects and videos. Only you can add or remove people.</p>'}`;
  const draw = (ms) => { $("#tl").innerHTML = list(ms);
    $$("[data-rm]", $("#tl")).forEach((b) => (b.onclick = async () => { if (!(await ask({ title: `Remove ${b.dataset.rm}?`, body: "They will lose access to this account straight away.", ok: "Remove", danger: true }))) return; try { drawAll((await api("/team?email=" + enc(b.dataset.rm), { method: "DELETE" })).members); toast("Removed."); } catch (e) { toast(e.message, true); } })); };
  const sent = (r, v) => {
    const box = $("#invlink");
    if (r.emailed) { toast(`Invite sent to ${v}.`); box.hidden = true; return; }
    toast("Added, but the email could not be sent. Copy the link below and send it yourself.", true);
    box.hidden = false; box.innerHTML = `Invite link for ${esc(v)} (works for 7 days): <input type="text" readonly value="${esc(r.link)}" style="margin-top:6px" onclick="this.select()">`;
  };
  const drawAll = (ms) => { draw(ms); $$("[data-rs]", $("#tl")).forEach((b) => (b.onclick = async () => { busy(b, true, "Sending…"); try { sent(await post("/team", { email: b.dataset.rs }), b.dataset.rs); } catch (e) { toast(e.message, true); } busy(b, false); })); };
  drawAll(t.members);
  if (!t.member && !t.locked) {
    const add = async () => {
      const i = $("#tm"), v = i.value.trim();
      if (!check([[i, !v ? "Enter an email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy($("#tmgo"), true, "Sending…");
      try { const r = await post("/team", { email: v }); drawAll(r.members); i.value = ""; sent(r, v); }
      catch (e) { fieldError(i, e.message); }
      busy($("#tmgo"), false);
    };
    $("#tmgo").onclick = add;
    $("#tm").addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  }
}

// ---------------- owner dashboard ----------------
async function viewDashboard() {
  setCrumbs([{ t: "Dashboard" }]); setNav(null); $('#nav a[href="#/"]')?.classList.remove("on");
  const D = await api("/admin/overview"), T = D.totals;
  const when = (iso) => (iso ? new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) : "—");
  const planPill = (u) => u.role === "owner" ? '<span class="pill soft">Owner</span>' : u.role === "teammate" ? `<span class="pill">Teammate of ${esc(u.teamOf)}</span>`
    : u.plan === "paid" ? `<span class="pill ok">Paid${u.cancelling ? ", cancelling" : ""}</span>` : u.plan === "lapsed" ? '<span class="pill bad">Lapsed</span>'
    : u.choice === "paid" ? '<span class="pill info">Trial, wants paid</span>' : '<span class="pill info">Trial</span>';
  const stat = (n, l) => `<div class="dstat"><b>${n}</b><span>${l}</span></div>`;
  root.innerHTML = `<div class="pagehead"><div><h1>Dashboard</h1><p class="sub">Everyone who has signed up, and what they are doing.</p></div></div>
    ${D.emailsKnown ? "" : '<div class="card note">Emails and sign-up dates are missing because <b>SUPABASE_SERVICE_KEY</b> is not set on the server. Add it in Railway and refresh.</div>'}
    <div class="dstats">${stat(T.users, "customers")}${stat(T.trial, "on trial")}${stat(T.paid, "paid")}${stat(T.lapsed, "lapsed")}${stat(T.withVideo, "made a video")}${stat(T.newThisWeek, "new in 7 days")}${stat(T.teammates, "teammates")}${stat(T.minutesRendered, "minutes rendered")}</div>
    ${D.billingOn ? "" : '<p class="sub small">Billing is not switched on yet, so nobody is paid and trial limits are not enforced.</p>'}
    <div class="row" style="margin:18px 0 12px;gap:10px;flex-wrap:wrap"><input id="dq" type="text" placeholder="Search email or name…" style="max-width:280px" aria-label="Search users">
      <div class="seg" role="group" aria-label="Filter by plan">${[["all", "All"], ["trial", "Trial"], ["paid", "Paid"], ["lapsed", "Lapsed"], ["teammate", "Teammates"]].map(([k, l]) => `<button type="button" class="ghost${k === "all" ? " on" : ""}" data-f="${k}" aria-pressed="${k === "all"}">${l}</button>`).join("")}</div></div>
    <div class="card tablecard"><div class="tscroll"><table class="list"><thead><tr><th>User</th><th>Plan</th><th>Joined</th><th>Last sign-in</th><th>Projects</th><th>Recordings</th><th>Minutes used</th></tr></thead><tbody id="dbody"></tbody></table></div></div>`;
  let f = "all", q = "";
  const draw = () => {
    const rows = D.users.filter((u) => (f === "all" ? true : f === "teammate" ? u.role === "teammate" : u.role === "user" && u.plan === f) && (!q || (u.email + " " + u.name).toLowerCase().includes(q)));
    $("#dbody").innerHTML = rows.map((u) => `<tr><td><b>${esc(u.email || u.id.slice(0, 8))}</b>${u.name ? `<br><span class="sub small tight">${esc(u.name)}</span>` : ""}${u.confirmed ? "" : '<br><span class="sub small tight">Email not confirmed</span>'}</td><td>${planPill(u)}</td><td>${when(u.created)}</td><td>${when(u.lastSeen)}</td><td>${u.projects}</td><td>${u.recordings}</td><td>${u.plan === "paid" ? u.usedMin : u.trialMin}</td></tr>`).join("") || '<tr><td colspan="7"><div class="empty">No one matches.</div></td></tr>';
  };
  $("#dq").oninput = (e) => { q = e.target.value.trim().toLowerCase(); draw(); };
  $$("[data-f]").forEach((b) => (b.onclick = () => { f = b.dataset.f; $$("[data-f]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); }); draw(); }));
  draw();
}

// ---------------- access requests (admin only) ----------------
async function viewRequests() {
  setCrumbs([{ t: "Projects", href: "#/" }, { t: "Access requests" }]); setNav(null);
  const list = await api("/access-requests");
  const when = (ms) => new Date(ms).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  root.innerHTML = `<div class="pagehead"><div><h1>Access requests</h1><p class="sub">People who asked for an invite. To let someone in, add their email to the invite list in your server settings.</p></div></div>
    ${list.length ? `<div class="card tablecard"><table class="list"><thead><tr><th>Email</th><th>Requested</th></tr></thead><tbody>${list.map((r) => `<tr><td><b>${esc(r.email)}</b></td><td>${when(r.at)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">No requests yet.</div>'}`;
}

// ---------------- project workspace ----------------
async function viewProject(id, tab) {
  const P = await api("/projects/" + enc(id));
  tab = ({ recordings: "videos" }[tab]) || tab || ((P.recordings.length || (P.drafts || []).length) ? "videos" : "videos");
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id }]); setNav(id, tab, P.brand.name);
  const tabs = [["brand", "Brand kit"], ["knowledge", "Knowledge"], ["videos", "Videos"]];
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(P.brand.name || id)}</h1><p class="sub">${esc(P.brand.tagline || "Your videos live here. Add a brand kit and product knowledge any time (both optional).")}</p></div>
    <div class="row"><button type="button" class="ghost danger" id="delproj">Remove project</button><a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? "on" : ""}" ${k === tab ? 'aria-current="page"' : ""} href="#/p/${enc(id)}/${k}">${l}</a>`).join("")}</div><div id="pane"></div>`;
  $("#delproj").onclick = async (ev) => {
    const name = P.brand.name || id, typed = await ask({ title: `Remove the project "${name}"?`, body: "This permanently removes its brand kit, knowledge, recordings, scripts and all videos, and turns off share links. This cannot be undone.", typeName: name, ok: "Remove project", danger: true });
    if (typed === null) return;
    if (typed.trim() !== id && typed.trim() !== name) { toast("The name did not match. Nothing was removed.", true); return; }
    const btn = ev.currentTarget; busy(btn, true, "Removing…");
    try { await api(`/projects/${enc(id)}`, { method: "DELETE" }); toast("Project removed."); location.hash = "#/"; }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  ({ brand: paneBrand, knowledge: paneKnowledge, videos: paneVideos }[tab] || paneBrand)(id, P, $("#pane"));
}

function paneBrand(id, P, el) {
  const b = P.brand, c = b.colors || {};
  const colorField = (k, l) => { const v = c[k] || (k === "highlight" ? c.accent : "") || "#000000"; return `<label class="swc"><span class="swl">${l}</span><span class="swbox"><input type="color" data-c="${k}" value="${v}"><code class="hex">${v.toUpperCase()}</code></span></label>`; };
  el.innerHTML = `<div class="bk"><div class="card"><h2>Identity</h2><p class="sub">Optional. Without a logo we show your brand name on the opening card.</p>
    <div class="fld"><label for="b-name">Brand name</label><input type="text" id="b-name" value="${esc(b.name)}"></div>
    <div class="fld"><label for="b-tag">Tagline</label><input type="text" id="b-tag" value="${esc(b.tagline)}"></div>
    <div class="fld"><label for="b-web">Website</label><input type="text" id="b-web" value="${esc(b.website)}" placeholder="https://"></div>
    <div class="fld"><label>Logo</label>${b.logo ? `<img class="logoprev" src="${media(`/files/${enc(id)}/${b.logo}`)}" alt="Current logo"><br>` : ""}<input type="file" id="b-logo" accept="image/*"></div></div>
    <div class="card"><h2>Colours and font</h2><p class="sub">Carried through every template.</p>
    <div class="swgrid">${colorField("primary", "Primary (text, frames)")}${colorField("secondary", "Secondary")}${colorField("background", "Card background")}${colorField("accent", "Accent (frames, bars)")}${colorField("highlight", "Highlight (pill, subtitles)")}</div>
    <div class="fld" style="margin-top:20px"><label for="b-font">Font name</label><input type="text" id="b-font" value="${esc(b.font)}" placeholder="e.g. Poppins"></div>
    <div class="fld"><label for="b-fontfile">Font file (.ttf)</label><input type="file" id="b-fontfile" accept=".ttf,.otf"><div class="sub tight small" style="margin-top:6px">${b.fontFile ? "Using: " + esc(b.fontFile) : "No font file yet. Titles and captions use a standard bold font."}</div></div></div></div>
    <div class="row bkact"><button class="primary" id="b-save">Save and continue →</button><button id="b-skip">Skip for now</button></div>`;
  $$("input[type=color]", el).forEach((i) => i.addEventListener("input", () => { i.parentElement.querySelector(".hex").textContent = i.value.toUpperCase(); }));
  $("#b-skip").onclick = () => (location.hash = `#/p/${enc(id)}/knowledge`);
  $("#b-save").onclick = async (ev) => {
    const btn = ev.currentTarget, colors = {};
    const nm = $("#b-name"), tg = $("#b-tag"), wb = $("#b-web"), fn = $("#b-font"), lg = $("#b-logo"), ff0 = $("#b-fontfile");
    if (!check([
      [nm, nm.value.trim().length > 60 ? "The brand name is too long. Use 60 characters or fewer." : ""],
      [tg, tg.value.length > 140 ? "The tagline is too long. Use 140 characters or fewer." : ""],
      [wb, wb.value.trim() && !isUrl(wb.value.trim()) ? "That is not a valid web address. Use a form like https://yourproduct.com." : ""],
      [fn, fn.value.length > 60 ? "The font name is too long." : ""],
      [lg, lg.files[0] ? fileProblem(lg.files[0], "image") : ""],
      [ff0, ff0.files[0] ? fileProblem(ff0.files[0], "font") : ""],
    ])) return;
    $$("[data-c]", el).forEach((i) => (colors[i.dataset.c] = i.value));
    const patch = { name: $("#b-name").value, tagline: $("#b-tag").value, website: $("#b-web").value, font: $("#b-font").value, colors };
    busy(btn, true, "Saving…");
    try {
      const lf = $("#b-logo").files[0];
      if (lf) { const r = await upload(`/api/projects/${enc(id)}/assets/${enc("logo" + (lf.name.match(/\.[^.]+$/) || [""])[0])}`, lf); patch.logo = r.path; }
      const ff = $("#b-fontfile").files[0];
      if (ff) { const r = await upload(`/api/projects/${enc(id)}/assets/${enc(ff.name)}`, ff); patch.fontFile = r.path; }
      await put(`/projects/${enc(id)}/brand`, patch);
      toast("Brand kit saved.");
      location.hash = `#/p/${enc(id)}/knowledge`;
    } catch (e) { toast(e.message, true); busy(btn, false); }
  };
  ["b-name", "b-tag", "b-web", "b-font"].forEach((k) => $("#" + k).addEventListener("blur", (e) => { const i = e.target; if (i.id === "b-web" && i.value.trim() && !isUrl(i.value.trim())) fieldError(i, "That is not a valid web address. Use a form like https://yourproduct.com."); }));
}

async function paneKnowledge(id, P, el) {
  const s = P.sources || {};
  // Free-trial accounts: product knowledge is part of the paid plan (the server enforces this too).
  const B = await api("/billing").catch(() => ({}));
  if (B.knowledgeLocked) {
    const kept = P.knowledge.length;
    el.innerHTML = `<div class="card locked"><h2>Product knowledge <span class="pill">🔒 Paid plan</span></h2>
      <p class="sub">Add your documents, links and notes so every script uses your real feature names and facts. It is included in the paid plan.</p>
      <ul class="auth-points kb-points"><li>Upload files, add website links and write rules for the script</li><li>Scripts use your wording instead of guessing from the screen</li><li>You still approve every word before it is voiced</li></ul>
      ${kept ? `<p class="sub small">The ${kept} file${kept === 1 ? "" : "s"} you already added ${kept === 1 ? "is" : "are"} kept, but not used until you subscribe.</p>` : ""}
      <p class="sub small">Your free trial video is written from the screen recording alone.</p>
      <div class="row" style="margin-top:18px"><a class="btn primary" href="#/billing">See the plan</a><a class="btn" href="#/p/${enc(id)}/videos">Continue to videos →</a></div></div>`;
    return;
  }
  el.innerHTML = `<div class="bk"><div class="card"><h2>Product documents</h2><p class="sub">Optional. The script may only claim what is in these sources or visible on screen. With nothing here, the script is based on the recording alone.</p>
    <div class="drop" id="kdrop"><b>Drop files here</b> or <label>choose files<input type="file" id="kfiles" multiple hidden></label><br><small>Text, Markdown, PowerPoint, Word, PDF, images</small></div>
    <div id="kup" class="kup" hidden role="status" aria-live="polite"></div>
    <div id="klist" class="klist">${P.knowledge.map((k) => `<div class="krow"><span>${esc(k.name)} <span class="pill">${Math.round(k.size / 1024)} KB</span></span><button class="ghost" data-del="${esc(k.name)}">Remove</button></div>`).join("") || '<div class="sub tight small knone">No files added yet.</div>'}</div></div>
    <div class="card"><h2>Links and notes</h2><p class="sub">Add website links and rules for the script, one per line.</p>
    <div class="fld"><label for="k-urls">Website links</label><textarea id="k-urls" rows="4" placeholder="https://yourproduct.com&#10;One link per line">${esc((s.urls || []).join("\n"))}</textarea></div>
    <div class="fld"><label for="k-notes">Notes for the script</label><textarea id="k-notes" rows="4" placeholder="Tone, words to use or avoid, rules. One per line.">${esc((s.notes || []).join("\n"))}</textarea></div></div></div>
    <div class="row bkact"><button id="k-save">Save and read sources</button><a class="btn primary" href="#/p/${enc(id)}/videos">Continue to videos →</a></div>${activity()}`;
  const send = async (files) => {
    files = [...files];
    const bad = files.map((f) => fileProblem(f, "doc")).filter(Boolean);
    if (bad.length) return fieldError($("#kdrop"), bad.join(" "));
    if (!files.length) return;
    const box = $("#kup"), say = (n, pct, name) => { box.hidden = false; box.innerHTML = `<div class="kup-t"><span class="spin" aria-hidden="true"></span><b>Uploading ${n} of ${files.length}</b> · ${esc(name)} · ${pct}%</div><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Upload progress"><i style="width:${Math.max(3, pct)}%"></i></div>`; };
    const dz = $("#kdrop"); dz.classList.add("busy");
    try { for (let i = 0; i < files.length; i++) { say(i + 1, 0, files[i].name); await upload(`/api/projects/${enc(id)}/knowledge/${enc(files[i].name)}`, files[i], (pct) => say(i + 1, pct, files[i].name)); } }
    catch (e) { dz.classList.remove("busy"); box.hidden = true; return fieldError(dz, "Could not upload: " + e.message); }
    await viewProject(id, "knowledge");
    toast(files.length === 1 ? `${files[0].name} uploaded. Press "Save and read sources" so the script can use it.` : `${files.length} files uploaded. Press "Save and read sources" so the script can use them.`);
  };
  $("#kfiles").onchange = (e) => send(e.target.files);
  const d = $("#kdrop");
  d.ondragover = (e) => { e.preventDefault(); d.classList.add("over"); };
  d.ondragleave = () => d.classList.remove("over");
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove("over"); send(e.dataTransfer.files); };
  $$("[data-del]", el).forEach((b) => (b.onclick = async () => { try { await api(`/projects/${enc(id)}/knowledge/${enc(b.dataset.del)}`, { method: "DELETE" }); } catch (e) { return toast("Could not remove the file: " + e.message, true); } viewProject(id, "knowledge"); }));
  $("#k-save").onclick = async (ev) => {
    const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean), btn = ev.currentTarget;
    const ub = $("#k-urls"), nb = $("#k-notes"), urls = lines(ub.value), notes = lines(nb.value);
    const badUrl = urls.findIndex((u) => !isUrl(u)), longNote = notes.findIndex((n) => n.length > 500);
    if (!check([
      [ub, badUrl >= 0 ? `Line ${badUrl + 1} is not a valid web address: "${urls[badUrl].slice(0, 40)}". Start with https:// and put one link on each line.` : urls.length > 10 ? "Add 10 links or fewer." : (!urls.length && !notes.length && !P.knowledge.length ? "Add at least one file, link or note first, or continue to videos without sources." : "")],
      [nb, longNote >= 0 ? `Note ${longNote + 1} is too long. Keep each note under 500 characters, one rule per line.` : ""],
    ])) return;
    busy(btn, true, "Reading…");
    try {
      await put(`/projects/${enc(id)}/sources`, { urls, notes });
      await waitJob(await post(`/projects/${enc(id)}/knowledge/compile`), $(".activity", el));
      toast("Sources saved and read.");
    } catch (e) { toast(e.message, true); }
    busy(btn, false);
  };
}

function paneVideos(id, P, el) {
  const pill = (ok, t) => `<span class="pill ${ok ? "ok" : ""}">${ok ? "✓ " : ""}${t}</span>`;
  const when = (ms) => new Date(ms).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const drafts = P.drafts || [];
  const draftRows = drafts.map((d) => `<tr><td><b>${esc(d.name)}</b><div class="sub tight small">Saved ${when(d.createdAt)}${d.total ? " · " + fmtTime(d.total) : ""}</div></td><td><span class="pill warn">Draft</span> <span class="sub small">Deleted in ${Math.max(1, Math.ceil((d.expiresAt - Date.now()) / 86400000))} day(s) unless you use it</span></td><td style="text-align:right"><a class="btn primary" href="#/p/${enc(id)}/new/${enc(d.file)}">Continue</a></td></tr>`);
  const recRows = P.recordings.map((r) => `<tr><td><b>${esc(r.label || r.name)}</b><div class="sub tight small">${when(r.createdAt)}</div></td><td>${pill(r.analyzed, "Analyzed")}${pill(r.hasScript, "Script")}${pill(r.approved, "Approved")}${pill(r.renders.length, r.renders.length ? "Rendered" : "Not rendered")}</td><td style="text-align:right"><a class="btn" href="#/p/${enc(id)}/r/${enc(r.name)}/${r.renders.length ? "render" : r.approved ? "render" : r.analyzed ? "script" : "upload"}">Open</a> <button type="button" class="ghost danger" data-delrec="${esc(r.name)}">Delete</button></td></tr>`);
  el.innerHTML = draftRows.length + recRows.length
    ? `<div class="card tablecard"><table class="list"><thead><tr><th>Video (newest first)</th><th>Progress</th><th></th></tr></thead><tbody>${[...draftRows, ...recRows].join("")}</tbody></table></div>`
    : `<div class="empty"><h2>No videos yet</h2><p class="sub">Record your screen or upload a recording to get started.</p><a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div>`;
  $$("[data-delrec]", el).forEach((b) => (b.onclick = async () => {
    const name = b.dataset.delrec;
    if (!(await ask({ title: `Remove "${name}"?`, body: "This permanently removes the recording, its script and every video made from it, and turns off any share links. This cannot be undone.", ok: "Remove video", danger: true }))) return;
    busy(b, true, "Removing…");
    try { await api(`/projects/${enc(id)}/recordings/${enc(name)}`, { method: "DELETE" }); toast("Removed."); route(); }
    catch (e) { toast(e.message, true); busy(b, false); }
  }));
}

// ---------------- the 4-step video flow ----------------
const FLOW = [["upload", "Upload", "Video and analysis"], ["script", "Review", "Script and scenes"], ["render", "Render", "Voice and final video"]];
function stepper(id, rec, step, R) {
  const avail = { upload: true, script: !!R?.analyzed, render: !!R?.approved };
  const done = { upload: !!R?.analyzed, script: !!R?.approved, render: !!R?.renders?.length };
  return `<div class="stepper">${FLOW.map(([k, t, s], i) => `<a ${k === step ? 'aria-current="step"' : ""} class="st ${k === step ? "on" : ""} ${done[k] ? "done" : ""} ${rec && avail[k] ? "" : k === "upload" && !rec ? "" : "locked"}" ${rec && avail[k] ? `href="#/p/${enc(id)}/r/${enc(rec)}/${k}"` : ""}><span class="n">${k !== step && done[k] ? "✓" : i + 1}</span><span><b>${t}</b><small>${s}</small></span></a>`).join("")}</div>`;
}

// Step 1 (new video): upload, then prepare and analyze automatically.
async function viewNew(id, draftFile) {
  const P = await api("/projects/" + enc(id));
  let blocked = "";
  try {
    if ((await getMe()).admin) videoLeft = null;
    else {
      const B = await api("/billing"); videoLeft = B.videoSecondsLeft ?? null; videoLeftPaid = !!B.subscribed; renderMeter(B);
      if (B.enabled && B.videoSecondsLeft !== null && B.videoSecondsLeft !== undefined) {
        if (!B.subscribed && B.trial && B.trial.expired) blocked = `Your ${B.trial.days}-day free trial has ended.`;
        else if (!B.subscribed && B.trial && B.trial.usedRenders >= B.trial.maxRenders) blocked = "You have used your free trial video.";
        else if (B.videoSecondsLeft < 10) blocked = B.subscribed ? "You have used all the video minutes in this billing period." : "You have used all your free trial minutes.";
      }
    }
  } catch { /* keep the last known value */ }
  if (blocked) {
    location.hash = `#/p/${enc(id)}/videos`;
    setTimeout(async () => { if (await ask({ title: "Limit reached", body: `${blocked} Upgrade to keep making videos.`, ok: "Upgrade", cancel: "Not now" })) location.hash = "#/billing"; }, 150);
    return;
  }
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id, href: `#/p/${enc(id)}/videos` }, { t: "New video" }]); setNav(id, "videos", P.brand.name);
  root.innerHTML = `<div class="pagehead"><div><h1>New video</h1><p class="sub">Upload a screen recording of your product. We prepare it and analyze it for you.</p></div></div>${stepper(id, null, "upload")}
    <div class="grid g2 twin" id="twin"><div class="card"><span class="pill info">Record</span><h2 style="margin-top:8px">Record your screen</h2><p class="sub small">Capture a browser tab or window right here. Your recording is saved as a draft the moment you stop.</p><div id="rec" class="recbox"></div></div>
    <div class="card"><span class="pill soft">Upload</span><h2 style="margin-top:8px">Upload a video</h2><p class="sub small">Already have a screen recording? Drop it here.</p><div class="drop" id="rdrop"><b>Drop a screen recording here</b> or <label>choose a file<input type="file" id="rfile" accept="video/*" hidden></label><br><small>MP4, MOV or WebM. It is converted to a steady 30 fps MP4 first.</small></div></div></div>
    <div class="card makeit" id="makeit"><div><h2>Make it yours <span class="pill">Optional</span></h2><p class="sub tight small">Add your logo and colours, and product facts so the script stays accurate. Do the knowledge before the script is written; the brand kit any time before rendering.</p></div>
      <div class="row"><a class="btn" href="#/p/${enc(id)}/brand">${P.brand.logo ? "✓ " : ""}Brand kit</a><a class="btn" href="#/p/${enc(id)}/knowledge">${P.knowledge.length ? "✓ " : ""}Knowledge${P.knowledge.length ? " (" + P.knowledge.length + ")" : ""}</a></div></div>
    <div class="card" id="rstat" hidden><div class="row spread" style="margin-top:16px"><b id="rlabel">Uploading…</b><span class="sub tight small" id="rpct"></span></div><div class="progress"><i id="rbar"></i></div>${activity()}</div>`;
  // begin(): starts the preparation job for this video (upload a file, or turn a saved draft into a video).
  const go = async (rec, begin) => {
    if (!rec) return;
    if (P.recordings.some((r) => r.name.toLowerCase() === rec.toLowerCase()) && !(await ask({ title: "Replace this video?", body: `A video named "${rec}" already exists in this project.`, ok: "Replace", danger: true }))) return;
    $("#twin").hidden = true; $("#makeit").hidden = true; $("#rstat").hidden = false;
    const label = $("#rlabel"), bar = $("#rbar"), act = $(".activity");
    let uploaded = null;
    try {
      const job = await begin((p) => { bar.style.width = p + "%"; $("#rpct").textContent = p + "%"; });
      label.textContent = "Preparing the video…"; $("#rpct").textContent = ""; bar.style.width = "40%";
      const done = await waitJob(job, act);
      const name = (done.result && done.result.rec) || rec; uploaded = name;
      label.textContent = "Analyzing the video…"; bar.style.width = "70%";
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(name)}/analyze`), act);
      bar.style.width = "100%";
      location.hash = `#/p/${enc(id)}/r/${enc(name)}/script`;
    } catch (e) {
      toast(e.message, true);
      // The video itself is saved. Only the analysis failed, so go to the video page where "Analyze video" tries again.
      if (uploaded) { toast("Your video is saved. Press Analyze video to try again.", true); location.hash = `#/p/${enc(id)}/r/${enc(uploaded)}/upload`; return; }
      $("#twin").hidden = false; $("#makeit").hidden = false; $("#rstat").hidden = true;
    }
  };
  const useDraft = (d, name, trim) => go(name, () => post(`/projects/${enc(id)}/drafts/${enc(d.file)}/use`, { name, start: trim.start, end: trim.end }));
  const upFile = async (file) => {
    if (!file) return fieldError($("#rdrop"), "Choose a video file first.");
    const p = fileProblem(file, "video"); if (p) return fieldError($("#rdrop"), p);
    if (videoLeft !== null) { // tell them now, before the upload, if the video is longer than their plan allows
      const len = await new Promise((ok) => { const v = document.createElement("video"), u = URL.createObjectURL(file); v.preload = "metadata"; v.onloadedmetadata = () => { URL.revokeObjectURL(u); ok(v.duration); }; v.onerror = () => { URL.revokeObjectURL(u); ok(0); }; v.src = u; });
      const lim = videoLimitMsg(len); if (lim) return fieldError($("#rdrop"), lim);
    }
    const nm = file.name.replace(/\.[^.]+$/, "").replace(/[^\w .\-()]+/g, " ").replace(/\s+/g, " ").trim();
    if (!nm) return fieldError($("#rdrop"), "The file name has no usable letters or numbers. Rename the file and try again.");
    return go(nm.slice(0, 60), (prog) => upload(`/api/projects/${enc(id)}/recordings/${enc(nm.slice(0, 60) + "." + (extOf(file) || "mp4"))}`, file, prog));
  };
  const saved = draftFile && P.drafts.find((x) => x.file === draftFile);
  if (saved) { draftReview($("#rec"), id, saved, useDraft); }
  else recorder($("#rec"), id, useDraft);
  $("#rfile").onchange = (e) => upFile(e.target.files[0]);
  const d = $("#rdrop");
  d.ondragover = (e) => { e.preventDefault(); d.classList.add("over"); };
  d.ondragleave = () => d.classList.remove("over");
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove("over"); upFile(e.dataTransfer.files[0]); };
}

async function viewRecording(id, rec, step) {
  const P = await api("/projects/" + enc(id));
  const R = P.recordings.find((r) => r.name === rec);
  if (!R) throw new Error("Video not found");
  if (step === "storyboard") step = "script"; // old links: the storyboard now lives in the review step
  if (!FLOW.some(([k]) => k === step)) step = "upload";
  const shown = R.label || rec;
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id, href: `#/p/${enc(id)}/videos` }, { t: shown }]); setNav(id, "videos", P.brand.name);
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(shown)}</h1><p class="sub">${esc(P.brand.name || id)}</p></div><button type="button" class="ghost" id="rename">Rename</button></div>${stepper(id, rec, step, R)}<div id="pane"></div>`;
  $("#rename").onclick = async () => {
    const v = await ask({ title: "Rename this video", body: "Only the name you see changes. Share links and files stay the same.", field: { label: "Video name", value: shown }, ok: "Save" });
    if (v == null) return;
    try { await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { label: v.trim() }); toast("Renamed."); route(); } catch (e) { toast(e.message, true); }
  };
  ({ upload: stepUpload, script: stepScript, render: stepRender }[step])(id, rec, P, R, $("#pane"));
}
const reopen = (id, rec, step) => { const h = `#/p/${enc(id)}/r/${enc(rec)}/${step}`; if (location.hash === h) route(); else location.hash = h; };

// Step 1 for an existing video: analysis status and the (advanced) crop.
async function stepUpload(id, rec, P, R, el) {
  const info = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/info`);
  const W = info.width, H = info.height, set = R.settings || {};
  const crop = set.crop || [0, 0, W, H];
  el.innerHTML = `<div class="card"><div class="row spread"><div><h2>Video and analysis</h2><p class="sub tight">${W}×${H}, ${Math.round(info.duration)} s. ${R.analyzed ? '<span class="pill ok">✓ Analyzed</span>' + (R.renders.length ? ' <span class="pill">Locked after rendering</span>' : "") : '<span class="pill warn">Not analyzed yet</span>'}</p></div>
    <div class="row">${R.analyzed ? `<button id="newv">Start a new video from this recording</button>` : `<button id="an">Analyze video</button>`}<button class="primary" id="next" ${R.analyzed ? "" : "disabled"}>Continue to script →</button></div></div>${activity()}</div>
    <details class="card"><summary style="cursor:pointer;font-weight:650">Advanced: adjust the product area (crop)</summary><p class="sub small" style="margin-top:8px">Only the highlighted area is used. Browser tabs, bookmarks, taskbars and recorder widgets should stay outside it. It is detected automatically; change it only if the result looks wrong.</p>
    <div class="grid g21"><div><div class="crop-wrap" id="cw"><img id="cimg" alt="frame"><div class="crop-box" id="cbox"></div></div>
    <div style="margin-top:8px"><label>Preview frame: <span id="tlab">5</span>s</label><input type="range" id="t" min="0" max="${Math.max(1, Math.floor(info.duration - 1))}" value="${Math.min(5, Math.floor(info.duration / 3))}" style="width:100%"></div></div>
    <div><div class="grid g2"><div><label>X</label><input type="number" id="cx" value="${crop[0]}"></div><div><label>Y</label><input type="number" id="cy" value="${crop[1]}"></div><div><label>Width</label><input type="number" id="cw2" value="${crop[2]}"></div><div><label>Height</label><input type="number" id="ch" value="${crop[3]}"></div></div>
    <p class="small sub" style="margin:10px 0">${set.crop_source === "auto" ? '<span class="pill ok">auto-detected</span>' : set.crop_source === "manual" ? '<span class="pill info">set by you</span>' : '<span class="pill warn">not detected yet</span>'}</p>
    <div class="row"><button class="primary" id="csave">Save crop</button><button id="cfull">Full frame</button></div>
    ${(set.crop_notes || []).length ? `<ul class="notes">${set.crop_notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</div></div></details>`;
  const img = $("#cimg"), box = $("#cbox");
  const draw = () => {
    const v = ["cx", "cy", "cw2", "ch"].map((k) => Number($("#" + k).value) || 0);
    box.style.left = (v[0] / W) * 100 + "%"; box.style.top = (v[1] / H) * 100 + "%";
    box.style.width = (v[2] / W) * 100 + "%"; box.style.height = (v[3] / H) * 100 + "%";
  };
  let tm;
  const loadFrame = () => { $("#tlab").textContent = $("#t").value; img.src = media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/frame?t=${$("#t").value}`); };
  $("#t").oninput = () => { clearTimeout(tm); tm = setTimeout(loadFrame, 250); $("#tlab").textContent = $("#t").value; };
  ["cx", "cy", "cw2", "ch"].forEach((k) => ($("#" + k).oninput = draw));
  img.onload = draw; loadFrame();
  $("#cfull").onclick = () => { $("#cx").value = 0; $("#cy").value = 0; $("#cw2").value = W; $("#ch").value = H; draw(); };
  $("#csave").onclick = async () => {
    const raw = ["cx", "cy", "cw2", "ch"].map((k) => $("#" + k).value.trim());
    const v = raw.map((x) => Math.round(Number(x) / 2) * 2);
    const num = (i, label) => (raw[i] === "" ? `Enter a value for ${label}.` : !Number.isFinite(Number(raw[i])) ? `${label} must be a number.` : "");
    const m = [num(0, "X"), num(1, "Y"), num(2, "Width"), num(3, "Height")];
    if (!m[0] && v[0] < 0) m[0] = "X can't be negative."; if (!m[1] && v[1] < 0) m[1] = "Y can't be negative.";
    if (!m[2] && v[2] < 100) m[2] = "Width must be at least 100."; if (!m[3] && v[3] < 100) m[3] = "Height must be at least 100.";
    if (!m[2] && !m[0] && v[0] + v[2] > W) m[2] = `Too wide: X + width can be at most ${W}.`; if (!m[3] && !m[1] && v[1] + v[3] > H) m[3] = `Too tall: Y + height can be at most ${H}.`;
    if (!check(["cx", "cy", "cw2", "ch"].map((k, i) => [$("#" + k), m[i]]))) return;
    await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { crop: v, crop_source: "manual" });
    toast("Crop saved.");
  };
  const nv = $("#newv"); if (nv) nv.onclick = () => startCopy(id, rec, nv);
  if (R.renders.length) { const cd = $("details.card", el); if (cd) cd.hidden = true; }
  const anEl = $("#an"); if (anEl) anEl.onclick = async (ev) => {
    if (R.hasScript && !(await ask({ title: "Analyze again?", body: "This starts the script over: your current script and its approval will be removed, because they were written from the old analysis. Videos you already rendered are kept.", ok: "Analyze again" }))) return;
    const btn = $("#an"); busy(btn, true, "Analyzing…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/analyze`), $(".activity", el)); reopen(id, rec, "upload"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  $("#next").onclick = () => reopen(id, rec, "script");
}

// Step 2: choose the video type, generate, review (read-only), at most two change requests, approve.
async function stepScript(id, rec, P, R, el) {
  if (!R.analyzed) { el.innerHTML = `<div class="empty">Analyze the video first.<br><br><a class="btn primary" href="#/p/${enc(id)}/r/${enc(rec)}/upload">Go to step 1</a></div>`; return; }
  let sb = null;
  try { sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`); } catch {}
  return sb ? scriptReview(id, rec, sb, el, P, R) : scriptChooser(id, rec, el, P);
}

function scriptChooser(id, rec, el, P) {
  const type = "marketing_demo"; // one script style; the customer's own instructions steer it
  el.innerHTML = `${P && !P.knowledge.length && !((P.sources || {}).urls || []).length && !((P.sources || {}).notes || []).length ? `<div class="note" style="margin-bottom:16px">Tip: a script written from your product facts is more accurate. <a href="#/p/${enc(id)}/knowledge">Add product knowledge first</a> (optional).</div>` : ""}<div class="card"><h2>Write the script</h2><p class="sub">Set the length and tone. Your instructions below decide what the video focuses on.</p>
    <div class="grid g2" style="margin-top:20px"><div><label>Target length (seconds)</label><input type="number" id="s-len" value="45" min="20" max="300"></div><div><label>Tone</label><input type="text" id="s-tone" value="confident, clear, friendly"></div></div>
    <div style="margin-top:20px"><label for="s-lang">Narration language</label><select id="s-lang"><option value="English">English</option><option value="Hinglish">English with Hindi mixed in (Hinglish)</option></select><div class="sub tight small" style="margin-top:4px">Hinglish keeps product names in English and uses Hindi words and phrases the way people really talk. The on-screen captions show the Hindi words in English letters.</div></div>
    <div style="margin-top:20px"><label for="s-brief">Your instructions for the script <span class="sub tight small">(optional)</span></label><textarea id="s-brief" rows="4" maxlength="1000" placeholder="For example: Aimed at HR managers. Focus on how fast an offer letter is created. Skip the settings screens. End by inviting viewers to book a demo."></textarea><div class="sub tight small" style="margin-top:4px">Tell us what to focus on, what to leave out and who will watch. We still only state facts from your recording and product knowledge.</div></div>
    <div class="row" style="margin-top:20px"><button class="primary" id="s-gen">Write the script</button><span class="sub tight small">You will be able to review it and request up to two changes.</span></div>
    ${activity()}</div>`;
  $("#s-gen").onclick = async (ev) => {
    const ln = $("#s-len"), tn = $("#s-tone"), n = Number(ln.value);
    const ok = check([
      [ln, ln.value.trim() === "" ? "Enter a target length in seconds." : !Number.isFinite(n) || !Number.isInteger(n) ? "Use a whole number of seconds." : n < 20 || n > 300 ? "Choose a length between 20 and 300 seconds." : ""],
      [tn, !tn.value.trim() ? "Describe the tone, for example: confident, clear, friendly." : tn.value.length > 100 ? "Keep the tone under 100 characters." : ""],
    ]);
    if (!ok) return;
    const btn = ev.currentTarget; busy(btn, true, "Writing the script…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { type, targetSeconds: n, tone: tn.value.trim(), language: $("#s-lang").value, brief: $("#s-brief").value.trim() }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
}

// Rendered videos are locked. To change the analysis or script, the customer starts a new video from the same recording.
async function startCopy(id, rec, btn) {
  if (!(await ask({ title: "Start a new video from this recording?", body: "This makes a copy you can analyze and write a script for again. It counts as a separate video, with its own minutes when you render it. The original stays as it is.", ok: "Start new video" }))) return;
  busy(btn, true, "Copying…");
  try { const r = await post(`/projects/${enc(id)}/recordings/${enc(rec)}/copy`); location.hash = `#/p/${enc(id)}/r/${enc(r.name)}/upload`; }
  catch (e) { toast(e.message, true); busy(btn, false); }
}

const sceneLabel = (s, sb) => (s.kind === "intro" ? "Opening" : s.kind === "outro" ? "Closing" : s.title || s.id);
function scriptReview(id, rec, sb, el, P, R) {
  const locked = !!(R && R.renders && R.renders.length);
  const max = sb.maxAttempts || 3, used = sb.attempts || 1, left = Math.max(0, max - used), words = sb.scenes.reduce((n, s) => n + s.narration.trim().split(/\s+/).length, 0);
  el.innerHTML = `<div class="grid g21" style="align-items:start">
    <div class="card"><div class="row spread" style="margin-bottom:12px"><div><h2 style="margin:0">Your script</h2><div class="sub tight small">About ${Math.round(words / 2.5 + sb.scenes.length * 0.35)} seconds · ${sb.scenes.length} scenes</div></div>${sb.approved ? '<span class="pill ok">✓ Approved</span>' : '<span class="pill warn">Awaiting your approval</span>'}</div>
      <div class="scenelist">${sb.scenes.map((s, i) => `<article class="srow${(sb.changed || []).includes(s.id) ? " changed" : ""}">${sceneShot(id, rec, sb, P, s, i)}<div class="sbody"><span class="tag">${esc(sceneLabel(s, sb))}</span><p>${esc(s.narration)}</p>${(sb.changed || []).includes(s.id) ? '<span class="pill warn upd">Updated</span>' : ""}</div></article>`).join("")}</div>
      <p class="sub tight small" style="margin-top:16px">The script can't be edited directly, because every line is timed to match your footage. To change something, describe it on the right and we will rewrite it.</p>
      </div>
    <div>
      ${locked ? `<div class="card"><h2>Script locked</h2><p class="sub small">This video is already rendered, so its script can't be changed. To try a different script, start a new video from this recording. It counts as a separate video.</p><div class="row"><button class="primary" id="newv">Start a new video</button><a class="btn" href="#/p/${enc(id)}/r/${enc(rec)}/render">Back to your video</a></div></div>` : `
      <div class="card oneins"><div class="row spread"><h2 style="margin:0">Change it with one instruction</h2><div class="meter" title="${left} of ${max - 1} changes left">${Array.from({ length: max - 1 }, (_, i) => `<i class="${i < left ? "" : "off"}"></i>`).join("")}</div></div>
        <p class="sub small" style="margin:8px 0 4px">Type it once and the whole script is rewritten. You never edit line by line, and nothing is voiced until you approve.</p>
        <div class="chips" role="group" aria-label="Quick instructions">${["Make it shorter", "Make it friendlier", "Focus on the key features", "End with a call to action"].map((t) => `<button type="button" class="chipb" data-ins="${esc(t)}" ${left ? "" : "disabled"}>${esc(t)}</button>`).join("")}</div>
        ${sb.lastRequest ? `<div class="quote" style="margin-bottom:12px"><b>Last request:</b> ${esc(sb.lastRequest)}</div>` : ""}
        <div class="insbox"><span class="prompt" aria-hidden="true">&gt;</span><textarea id="fb" rows="4" aria-label="Your instruction" placeholder="For example: make the opening shorter, mention certificates, and skip the filter step." ${left ? "" : "disabled"}></textarea></div>
        <button class="primary full" id="regen" ${left ? "" : "disabled"}>Rewrite the script</button>${activity()}
        <p class="sub small" style="margin:10px 0 0">${left > 0 ? `${left} of ${max - 1} change request${left === 1 ? "" : "s"} left per video.` : "You have used both change requests. Approve the script to continue."}</p></div>
      <div class="card"><h2>Happy with it?</h2><p class="sub small">Approving locks the script and the scenes. Next you choose a voice and render.</p><button class="primary" id="ok" style="width:100%;justify-content:center">${sb.approved ? "Continue to render →" : "Approve and continue →"}</button></div>`}
    </div></div>`;
  $$("[data-ins]", el).forEach((c) => (c.onclick = () => { const f = $("#fb"); f.value = c.dataset.ins; clearFieldError(f); f.focus(); $$("[data-ins]", el).forEach((x) => x.classList.toggle("on", x === c)); }));
  const nv = $("#newv"); if (nv) nv.onclick = () => startCopy(id, rec, nv);
  const rg = $("#regen"); if (rg) rg.onclick = async (ev) => {
    const fbEl = $("#fb"), feedback = fbEl.value.trim();
    if (!check([[fbEl, !feedback ? "Describe what you want changed first. For example: make the opening shorter." : feedback.length < 8 ? "Add a little more detail so we know what to change." : feedback.length > 1000 ? "Keep your request under 1000 characters." : ""]])) return;
    if (!(await ask({ title: "Rewrite the script?", body: `This uses one of your ${max - 1} change requests (${left} left).`, ok: "Rewrite" }))) return;
    const btn = $("#regen"); busy(btn, true, "Rewriting…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { feedback }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  const okb = $("#ok"); if (okb) okb.onclick = async (ev) => {
    const btn = okb; busy(btn, true, "Approving…");
    try { if (!sb.approved) await post(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard/approve`); reopen(id, rec, "render"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
}

// A thumbnail for one scene: a frame of the footage it uses, or the opening and closing card.
function sceneShot(id, rec, sb, P, s, i) {
  const b = P.brand, logo = b.logo ? media(`/files/${enc(id)}/${b.logo}`) : "";
  if (s.kind === "step" && s.source_range_ms) {
    const t = ((s.source_range_ms[0] + s.source_range_ms[1]) / 2000).toFixed(1);
    return `<div class="shot"><img loading="lazy" alt="Screenshot of ${esc(s.title || "scene")}" src="${media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/frame?t=${t}&crop=1&w=480`)}"><span class="num">${i + 1}</span></div>`;
  }
  const title = s.kind === "intro" ? sb.headline : s.title || "Book a demo";
  return `<div class="shot card"><span class="num">${i + 1}</span>${logo ? `<img src="${logo}" alt="">` : `<div class="t" style="font-size:20px">${esc(b.name || id)}</div>`}<div class="t">${esc(title)}</div></div>`;
}

// Step 4: voice, movement, render, watch and download.
async function stepRender(id, rec, P, R, el) {
  if (!R.approved) { el.innerHTML = `<div class="empty">Approve the script first.<br><br><a class="btn primary" href="#/p/${enc(id)}/r/${enc(rec)}/script">Go to script</a></div>`; return; }
  const voices = await api("/voices");
  const sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`);
  const stored = localStorage.getItem("voice") || "", saved = (voices.some((v) => v.id === stored) ? stored : (voices.find((v) => v.recommended) || voices[0] || {}).id) || "";
  const zoomSaved = (R.settings && R.settings.zoom) || "off", capSaved = (R.settings && R.settings.captions) || "on";
  const bgSaved = (R.settings && R.settings.background) || { mode: "style" };
  // Six ready-made templates (opening card, middle scenes, closing card), previewed with this recording.
  const BG = await api(`/projects/${enc(id)}/backgrounds`).catch(() => null);
  const bgSel = BG ? (bgSaved.mode === "style" && BG.styles.some((s) => s.id === bgSaved.id) ? bgSaved.id : BG.default) : "clean";
  const bgUrl = (s, q = "") => media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/background/${s.id}${q}`);
  const bgTile = (s) => `<label class="bgtile"><input type="radio" name="bgstyle" value="${s.id}" ${s.id === bgSel ? "checked" : ""}><span class="bgimg"><img alt="${esc(s.name)} template preview" loading="lazy" src="${bgUrl(s)}"><img class="bgcard" alt="${esc(s.name)} opening card" loading="lazy" src="${bgUrl(s, "?card=intro")}"></span><b>${esc(s.name)}</b><span class="sub tight small">${esc(s.blurb)}</span></label>`;
  const bgBrand = BG ? `<p class="sub small bginfo">We will use: <b>${esc(BG.brand.name)}</b>${BG.brand.tagline ? ` · “${esc(BG.brand.tagline.length > 70 ? BG.brand.tagline.slice(0, 70) + "…" : BG.brand.tagline)}”` : ""}${BG.brand.website ? ` · ${esc(BG.brand.website.replace(/^https?:\/\/(www\.)?/, ""))}` : ""}<br>${/none/i.test(BG.brand.from.logo || "") ? "No logo yet" : `Logo from ${esc(BG.brand.from.logo)}`}. ${/palette|default/i.test(BG.brand.from.colors || "") ? "Using Demoripple colours until you add a brand kit" : `Colours from ${esc(BG.brand.from.colors)}`}. <a href="#/p/${enc(id)}/brand">Edit in Brand kit</a></p>` : "";
  // The first and last screen: the customer's own words if saved, else what the script gives us.
  const introSc = sb.scenes.find((s) => s.kind === "intro"), endSc = [...sb.scenes].reverse().find((s) => s.kind === "outro" || s.kind === "end" || s.kind === "closing");
  const hostName = BG && BG.brand.website ? BG.brand.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "";
  const titleDefault = (sb.headline || "").split(/ with | - /)[0].replace(/[\s,;:]+$/, "");
  const ctaDefault = (endSc && endSc.title) || "Book a demo";
  const titleVal = (R.settings && R.settings.title) || titleDefault, ctaVal = (R.settings && R.settings.cta) || ctaDefault;
  const uniq = (a) => [...new Set(a.map((x) => (x || "").trim()).filter(Boolean))].slice(0, 3);
  const titleIdeas = uniq([titleDefault, introSc && introSc.title, BG && BG.brand.name ? `A quick tour of ${BG.brand.name}` : ""]).filter((t) => t !== titleVal);
  const ctaIdeas = uniq(["Book a demo", "Start your free trial", hostName ? `Learn more at ${hostName}` : ""]).filter((t) => t !== ctaVal);
  const vcard = (v) => `<label class="vcard ${v.recommended ? "rec" : ""}" data-g="${v.gender || ""}"><input type="radio" name="voice" value="${v.id}" ${v.id === saved ? "checked" : ""}>
    <span class="tick" aria-hidden="true"></span>
    <span class="vbody"><span class="vtop"><b>${esc(v.label)}</b>${v.recommended ? `<span class="pill star">★ Recommended</span>` : ""}${v.gender ? `<span class="pill">${v.gender === "male" ? "Male" : v.gender === "female" ? "Female" : "Neutral"}</span>` : ""}${v.tone ? `<span class="pill soft">${esc(v.tone)}</span>` : ""}</span>
    <span class="vuse">${v.useCases ? esc(v.useCases) : "Press ▶ to hear this voice."}</span></span>
    <button type="button" class="vplay" data-v="${v.id}" aria-label="Preview ${esc(v.label)}">▶</button></label>`;
  const recd = voices.filter((v) => v.recommended), others = voices.filter((v) => v.profiled && !v.recommended), more = voices.filter((v) => !v.profiled);
  const cur = voices.find((v) => v.id === saved) || recd[0] || voices[0];
  el.innerHTML = `<div class="split"><div class="split-main"><div class="card"><div class="vsum"><div><h2>Voice</h2><p class="sub tight">Narrator: <b id="vname">${esc(cur.label)}</b>${cur.recommended ? " <span class='pill star'>★ Recommended</span>" : ""}</p></div><button type="button" id="vtoggle" aria-expanded="false">Change voice</button></div>
    <div id="vpick" hidden><p class="sub" style="margin-top:16px">Pick who narrates your video. Press ▶ to hear a voice reading your first line.</p>
    <div class="vfilter" role="group" aria-label="Filter voices">${["all|All", "female|Female", "male|Male"].map((x, i) => { const [k, l] = x.split("|"); return `<button type="button" class="chipb ${i ? "" : "on"}" data-vf="${k}" aria-pressed="${i ? "false" : "true"}">${l}</button>`; }).join("")}</div>
    ${recd.length ? `<h3 class="vh">Recommended for product demos</h3><div class="vlist">${recd.map(vcard).join("")}</div>` : ""}
    ${others.length ? `<h3 class="vh">${recd.length ? "Other voices" : "Voices"}</h3><div class="vlist">${others.map(vcard).join("")}</div>` : ""}
    ${more.length ? `<details class="more"><summary>${more.length} character and special-style voice${more.length === 1 ? "" : "s"}</summary><div class="vlist">${more.map(vcard).join("")}</div></details>` : ""}</div></div>
    ${BG ? `<div class="card"><h2>Template</h2><p class="sub">Pick a look for the whole video: opening card, every scene and the closing card. The small card is the opening screen.</p>${bgBrand}
      <div class="bggrid">${BG.styles.map(bgTile).join("")}</div></div>` : ""}
    <div class="card"><h2>Opening and closing screens</h2><p class="sub">The words on the first and the last screen. The spoken script stays as you approved it.</p>
      <div class="grid g2"><div>
        <label for="vt">Video title <span class="sub small">(start screen)</span></label><input type="text" id="vt" maxlength="90" value="${esc(titleVal)}">
        <div class="sug"><span class="sug-l">Suggestions</span>${titleIdeas.map((t) => `<button type="button" class="chipb" data-fill="#vt" data-text="${esc(t)}">${esc(t)}</button>`).join("")}</div>
        <label for="cta" style="margin-top:16px">Call to action <span class="sub small">(end screen)</span></label><input type="text" id="cta" maxlength="90" value="${esc(ctaVal)}">
        <div class="sug"><span class="sug-l">Suggestions</span>${ctaIdeas.map((t) => `<button type="button" class="chipb" data-fill="#cta" data-text="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      </div><div>
        <div class="pv-l">Preview · start screen</div><img id="pv-intro" class="pv" alt="Start screen preview">
        <div class="pv-l">Preview · end screen</div><img id="pv-end" class="pv" alt="End screen preview">
      </div></div></div>
    <div class="card"><h2>Look of the video</h2><div class="grid g2">
    <div><label for="z">Screen movement</label><select id="z"><option value="off" ${zoomSaved === "off" ? "selected" : ""}>Fixed screen (no zoom)</option><option value="push" ${zoomSaved === "push" ? "selected" : ""}>Slow push-in</option><option disabled>Follow clicks (coming soon)</option></select></div>
    <div><label for="cap">Captions on the video</label><select id="cap"><option value="on" ${capSaved === "on" ? "selected" : ""}>Show captions</option><option value="large" ${capSaved === "large" ? "selected" : ""}>Show larger captions</option><option value="off" ${capSaved === "off" ? "selected" : ""}>No captions</option></select></div>
    <div><label>Narration language</label><p class="sub small tight" style="margin:6px 0 0">${esc((sb.options && sb.options.language === "Hinglish") ? "English with Hindi mixed in (set when the script was written)" : "English (set when the script was written)")}</p></div></div>
    </div></div>
    <aside class="split-side"><div id="out"></div><div class="card"><h2 id="rh">Render</h2><p class="sub small">Rendering usually takes about a minute.${R.renders && R.renders.length ? " Each new version uses video minutes again, like a separate video." : ""}</p>
    <button class="primary wide" id="go">Render video</button>${activity()}</div>
    </aside></div>`;
  const chosen = () => (el.querySelector('input[name="voice"]:checked') || {}).value || saved;
  // Live preview of the first and last screen in the chosen template (painted by the server, so it matches the render).
  const tplId = () => (el.querySelector('input[name="bgstyle"]:checked') || {}).value || "clean";
  let pvTimer = 0;
  const pvUpdate = () => {
    if (!$("#pv-intro")) return;
    const q = (kind, text) => media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/background/${tplId()}?card=${kind}&title=${encodeURIComponent(text)}`);
    $("#pv-intro").src = q("intro", $("#vt").value.trim() || titleDefault); $("#pv-end").src = q("end", $("#cta").value.trim() || ctaDefault);
  };
  const pvSoon = () => { clearTimeout(pvTimer); pvTimer = setTimeout(pvUpdate, 600); };
  if ($("#vt")) {
    $("#vt").oninput = pvSoon; $("#cta").oninput = pvSoon;
    el.querySelectorAll('input[name="bgstyle"]').forEach((i) => i.addEventListener("change", pvSoon));
    el.querySelectorAll("[data-fill]").forEach((b) => (b.onclick = () => { $(b.dataset.fill).value = b.dataset.text; pvSoon(); }));
    pvUpdate();
  }
  el.querySelectorAll(".vplay").forEach((b) => {
    b.onclick = async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      el.querySelector(`input[value="${b.dataset.v}"]`).checked = true; localStorage.setItem("voice", b.dataset.v); $("#vname").textContent = (voices.find((x) => x.id === b.dataset.v) || {}).label || $("#vname").textContent;
      b.disabled = true; const t = b.textContent; b.innerHTML = '<span class="spin"></span>';
      try {
        const first = sb.scenes.find((s) => s.narration) || { narration: "Hello." };
        const r = await api("/voice-preview", { method: "POST", body: JSON.stringify({ text: first.narration, voice: b.dataset.v }) });
        new Audio(URL.createObjectURL(await r.blob())).play();
      } catch (e) { toast(e.message, true); }
      b.disabled = false; b.textContent = t;
    };
  });
  el.querySelectorAll("[data-vf]").forEach((b) => (b.onclick = () => {
    el.querySelectorAll("[data-vf]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    el.querySelectorAll(".vcard").forEach((c) => (c.hidden = b.dataset.vf !== "all" && c.dataset.g !== b.dataset.vf));
  }));
  const syncVoice = () => { const v = voices.find((x) => x.id === chosen()); if (v) $("#vname").textContent = v.label; };
  el.querySelectorAll('input[name="voice"]').forEach((i) => (i.onchange = () => { localStorage.setItem("voice", i.value); syncVoice(); }));
  $("#vtoggle").onclick = () => { const p = $("#vpick"); p.hidden = !p.hidden; $("#vtoggle").textContent = p.hidden ? "Change voice" : "Done"; $("#vtoggle").setAttribute("aria-expanded", String(!p.hidden)); syncVoice(); };
  const showOut = (P2) => {
    const r2 = P2.recordings.find((r) => r.name === rec);
    const share = (f) => { const u = (r2.shares || {})[f]; return u
      ? `<div class="sharebox"><input type="text" readonly value="${esc(new URL(u, location.origin).href)}" aria-label="Share link"><button type="button" data-copy>Copy link</button><button type="button" class="ghost" data-stop="${esc(f)}">Stop sharing</button></div>`
      : `<button type="button" data-share="${esc(f)}">🔗 Create share link</button>`; };
    $("#out").innerHTML = r2.renders.length ? `<div class="card"><h2>Your video</h2>${r2.renders.map((f, fi) => `<div style="margin-bottom:24px"><video controls src="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}?v=${Date.now()}`)}"></video><div class="row spread" style="margin-top:12px"><span class="sub tight small" title="${esc(f)}">${r2.renders.length > 1 ? "Version " + (fi + 1) : "Your rendered video"}</span><span class="row"><a class="btn" download="${esc(id + "-" + rec + "-" + f.replace("draft_", ""))}" href="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}`)}">⬇ Download</a>${r2.shares && r2.shares[f] ? "" : share(f)}</span></div>${r2.shares && r2.shares[f] ? `<div style="margin-top:12px">${share(f)}<p class="sub tight small" style="margin-top:8px">Anyone with this link can watch the video. Stop sharing to turn it off.</p></div>` : ""}</div>`).join("")}<div class="row" style="border-top:1px solid var(--line);padding-top:16px"><button type="button" id="another">Make another version</button><span class="sub tight small">Try a different voice or background. Earlier versions are kept.</span></div></div>` : "";
    if (r2.renders.length) { $("#go").textContent = "Render a new version"; $("#go").classList.remove("primary"); }
    const refresh = async () => showOut(await api("/projects/" + enc(id)));
    $$("[data-share]", $("#out")).forEach((b) => (b.onclick = async () => { busy(b, true, "Creating…"); try { await post(`/projects/${enc(id)}/recordings/${enc(rec)}/share`, { file: b.dataset.share }); await refresh(); } catch (e) { toast(e.message, true); busy(b, false); } }));
    $$("[data-copy]", $("#out")).forEach((b) => (b.onclick = async () => { const i = b.parentElement.querySelector("input"); i.select(); try { await navigator.clipboard.writeText(i.value); toast("Link copied."); } catch { toast("Press Ctrl+C to copy the link."); } }));
    $$("[data-stop]", $("#out")).forEach((b) => (b.onclick = async () => { if (!(await ask({ title: "Stop sharing?", body: "The link will stop working for everyone who has it.", ok: "Stop sharing", danger: true }))) return; try { await api(`/projects/${enc(id)}/recordings/${enc(rec)}/share?file=${enc(b.dataset.stop)}`, { method: "DELETE" }); await refresh(); } catch (e) { toast(e.message, true); } }));
    const an = $("#another"); if (an) an.onclick = () => { $("#vpick").hidden = false; $("#vtoggle").textContent = "Done"; $("#vpick").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); };
  };
  showOut(P);
  $("#go").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Rendering…");
    try {
      const background = { mode: "style", id: (el.querySelector('input[name="bgstyle"]:checked') || {}).value || "clean" };
      await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { zoom: $("#z").value, captions: $("#cap").value, background, title: $("#vt").value.trim(), cta: $("#cta").value.trim() });
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/render`, { voice: chosen(), zoom: $("#z").value }), $(".activity", el)); meter();
      showOut(await api("/projects/" + enc(id)));
      toast("Your video is ready.");
    } catch (e) { toast(e.message, true); }
    busy(btn, false);
  };
}

// One-click sign-in link: https://<site>/#login=<token>. The token stays in the URL fragment (never sent to a server).
{
  const m = location.hash.match(/^#login=([0-9a-f]{64})$/);
  if (m) { localStorage.setItem("df_token", m[1]); history.replaceState(null, "", location.pathname); }
}
// Coming back from Google or an email link: Supabase puts the session in the URL fragment.
{
  const h = new URLSearchParams(location.hash.replace(/^#/, ""));
  if (h.get("access_token")) {
    saveSession({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_in: h.get("expires_in") });
    history.replaceState(null, "", location.pathname + (h.get("type") === "recovery" ? "#/reset" : ""));
  }
  else if (h.get("error_description")) {
    history.replaceState(null, "", location.pathname);
    const why = /expired|invalid/i.test(h.get("error_description")) ? "That sign-in link has expired or was already used. Request a new one." : "Sign-in did not finish. Please try again.";
    setTimeout(() => toast(why, true), 300);
  }
}
route();
