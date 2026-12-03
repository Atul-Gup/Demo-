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
const getAuthCfg = () => (authCfg ??= fetch(API + "/api/auth-config").then((r) => r.json()).catch(() => ({ password: true, supabase: null })));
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
      if (r.status === 402 && j.code === "upgrade") setTimeout(() => { if (confirm(m + "\n\nOpen the Billing page to upgrade?")) location.hash = "#/billing"; }, 50);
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
    panel.innerHTML = `<div class="prog-top"><span>${esc(text)}</span><b>${err ? "" : Math.round(pct) + "%"}</b></div><div class="progress"><i style="width:${Math.max(3, pct)}%"></i></div>`;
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
const activity = () => '<div class="activity" hidden></div>';
const busy = (btn, on, label) => { btn.disabled = on; if (on) { btn.dataset.l = btn.innerHTML; btn.innerHTML = `<span class="spin"></span> ${label || "Working…"}`; } else if (btn.dataset.l) btn.innerHTML = btn.dataset.l; };

function toast(msg, bad) {
  const t = document.createElement("div");
  t.className = "toast" + (bad ? " bad" : ""); t.textContent = msg;
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), bad ? 7000 : 3500);
}

// ---------- inline validation: a message under the field, cleared as soon as the customer edits it ----------
const MB = 1048576;
function clearFieldError(i) {
  if (i._ferr) { i._ferr.remove(); i._ferr = null; }
  i.classList.remove("invalid"); i.removeAttribute("aria-invalid");
}
function fieldError(input, msg, anchor) {
  clearFieldError(input);
  input.classList.add("invalid"); input.setAttribute("aria-invalid", "true");
  const e = document.createElement("div"); e.className = "ferr"; e.setAttribute("role", "alert"); e.textContent = msg;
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
  if (first) { first.scrollIntoView({ block: "center", behavior: "smooth" }); if (first.focus) first.focus({ preventScroll: true }); }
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
function setNav(id, active, brandName) {
  const link = (href, icon, label, on) => `<a href="${href}" class="${on ? "on" : ""}"><span class="ico">${icon}</span>${label}</a>`;
  $("#nav").innerHTML = (id ? `<a class="newbtn" href="#/p/${enc(id)}/new">＋ New video</a>` : `<a class="newbtn" href="#/" id="newproj">＋ New project</a>`) + link("#/", "▦", "Projects", !id) + (id ? `<div class="grp">${esc(brandName || id)}</div>` +
    link(`#/p/${enc(id)}/brand`, "◐", "Brand kit", active === "brand") + link(`#/p/${enc(id)}/knowledge`, "☰", "Knowledge", active === "knowledge") + link(`#/p/${enc(id)}/videos`, "▶", "Videos", active === "videos") : "");
}
const bare = (on) => document.body.classList.toggle("bare", on);
let ME = null;
const getMe = async () => { const k = getToken() || "local"; if (ME && ME.k === k) return ME.v; const v = await api("/me").catch(() => ({ admin: false })); ME = { k, v }; return v; };
const adminLink = () => getMe().then((m) => {
  const nav = $("#nav"); if (!nav) return;
  const on = (h) => (location.hash === h ? "on" : "");
  if (getToken() && !$('#nav a[href="#/team"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/team" class="${on("#/team")}"><span class="ico">☺</span>Team</a>`);
  if (getToken() && !m.admin && !$('#nav a[href="#/billing"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/billing" class="${on("#/billing")}"><span class="ico">$</span>Billing</a>`);
  if (m.admin && !$('#nav a[href="#/requests"]')) nav.insertAdjacentHTML("beforeend", `<a href="#/requests" class="${on("#/requests")}"><span class="ico">✉</span>Access requests</a>`);
});
$("#menubtn").onclick = () => document.body.classList.toggle("menu-open");
window.addEventListener("hashchange", () => document.body.classList.remove("menu-open"));
$("#signout").onclick = () => { clearSession(); route(); };

// ---------------- router ----------------
window.addEventListener("hashchange", route);
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  $("#signout").hidden = !getToken();
  bare(!getToken()); // signed out: hide the app shell until we know whether to show sign-in
  const shown = async (v) => { await v; bare(false); adminLink(); };
  try {
    if (!parts.length) return await shown(viewProjects());
    if (parts[0] === "requests") return await shown(viewRequests());
    if (parts[0] === "team") return await shown(viewTeam());
    if (parts[0] === "billing") return await shown(viewBilling());
    if (parts[0] === "signin") return await viewLogin(true);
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
  <h2>A branded demo video from one screen recording.</h2>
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

async function viewLogin(direct) {
  if (window.DEMO_INVITE_ONLY && !direct) return viewInvite();
  bare(true); setCrumbs([]);
  const cfg = await getAuthCfg(), sb = cfg.supabase;
  const pwForm = `<label for="pw">Access password</label><input type="password" id="pw" placeholder="Enter your password" ${sb ? "" : "autofocus"} autocomplete="current-password">
      <label class="chk"><input type="checkbox" id="showpw"> Show password</label>
      <button class="primary wide" id="go">Sign in →</button><p class="small" id="lerr" style="color:var(--bad);min-height:20px;margin:10px 0 0"></p>`;
  root.innerHTML = `<div class="auth"><section class="auth-main"><div class="auth-card"><a class="logo" href="/" aria-label="Demoripple"><span class="wm" aria-hidden="true">dem<svg class="wm-o"><use href="#logo"/></svg>ripple</span></a>
      <h1>Sign in to Demoripple</h1><p class="sub">Pick up where you left off and keep making demo videos.</p>
      <label class="chk accept"><input type="checkbox" id="accept"> <span>I am 18 or older and I accept the <a href="/terms" target="_blank" rel="noopener">Terms</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</span></label>
      ${sb ? `<button class="sso wide" id="google" type="button">${GOOGLE_G}<span>Continue with Google</span></button>
      <div class="or"><span>or use your email</span></div>
      <label for="em">Email</label><input type="email" id="em" placeholder="you@company.com" autocomplete="email">
      <button class="primary wide" id="magic">Email me a sign-in link</button>
      <p class="small sub" id="msent" style="margin:10px 0 0">No password needed. We email you a link that signs you in.</p>
      <p class="small sub reqline">Not invited yet? <button type="button" class="link" id="reqtoggle">Request access</button></p>
      <div id="reqbox" hidden><label for="rq">Your email</label><input type="email" id="rq" placeholder="you@company.com" autocomplete="email"><button type="button" class="wide" id="reqgo">Send request</button><p class="small sub" id="reqmsg" style="margin:12px 0 0"></p></div>
      ${cfg.password ? `<details class="pwalt"><summary>Use the access password instead</summary>${pwForm}</details>` : ""}` : pwForm}</div></section>
    ${AUTH_ART}</div>`;
  // Sign-in is only allowed after the person accepts the Terms and Privacy Policy.
  const accepted = () => $("#accept").checked;
  const needAccept = () => { if (accepted()) return false; const a = $("#accept"); a.focus(); toast("Please accept the Terms and Privacy Policy to continue."); return true; };
  const syncAccept = () => { for (const id of ["google", "magic", "go"]) { const el = document.getElementById(id); if (el) el.classList.toggle("needs-accept", !accepted()); } };
  $("#accept").onchange = syncAccept; syncAccept();
  if (sb) {
    const back = location.origin + "/"; // the landing page forwards the sign-in fragment on to /app
    $("#google").onclick = () => { if (needAccept()) return; location.href = `${sb.url}/auth/v1/authorize?provider=google&redirect_to=${enc(back)}`; };
    const sendLink = async () => {
      if (needAccept()) return;
      const em = $("#em"), btn = $("#magic"), v = em.value.trim();
      if (!check([[em, !v ? "Enter your email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy(btn, true, "Sending…");
      try {
        const inv = await fetch(API + "/api/invited", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) }).then((x) => x.json()).catch(() => ({ ok: false }));
        const r = await fetch(`${sb.url}/auth/v1/otp?redirect_to=${enc(back)}`, { method: "POST", headers: { apikey: sb.key, "content-type": "application/json" }, body: JSON.stringify({ email: v, create_user: !!inv.ok }) });
        if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(r.status === 429 ? "Too many requests. Wait a minute and try again." : /signup/i.test(j.msg || j.error_description || "") ? "Demoripple is invite-only right now. This email is not on the list yet." : j.msg || j.error_description || "Could not send the link. Try again."); }
        $("#msent").innerHTML = `<b style="color:var(--ok, #16a34a)">Check your inbox.</b> We sent a sign-in link to ${esc(v)}. It can take a minute; look in spam too.`;
        busy(btn, false); btn.textContent = "Send the link again";
      } catch (e) { busy(btn, false); fieldError(em, /fetch|network/i.test(e.message) ? "Could not reach the sign-in service. Check your connection and try again." : e.message); }
    };
    $("#magic").onclick = sendLink;
    $("#em").addEventListener("keydown", (e) => { if (e.key === "Enter") sendLink(); });
    $("#reqtoggle").onclick = () => { const b = $("#reqbox"); b.hidden = !b.hidden; if (!b.hidden) { $("#rq").value = $("#em").value; $("#rq").focus(); } };
    $("#reqgo").onclick = async () => {
      const rq = $("#rq"), v = rq.value.trim();
      if (!check([[rq, !v ? "Enter your email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy($("#reqgo"), true, "Sending…");
      try {
        const r = await fetch(API + "/api/request-access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: v }) });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not send the request. Try again.");
        $("#reqmsg").innerHTML = "<b style=\"color:var(--ok)\">Thanks.</b> We have your request and will email you when your invite is ready.";
        $("#reqgo").hidden = true;
      } catch (e) { busy($("#reqgo"), false); fieldError(rq, /fetch|network/i.test(e.message) ? "Could not reach the server. Check your connection and try again." : e.message); }
    };
    if (!cfg.password) return;
  }
  const go = async () => {
    if (needAccept()) return;
    const pw = $("#pw"), btn = $("#go");
    if (!check([[pw, pw.value ? "" : "Enter your password."]])) return;
    busy(btn, true, "Signing in…");
    try { const r = await post("/login", { password: pw.value }); localStorage.setItem("df_token", r.token || ""); route(); }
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
  const cs0 = B.currencies || [];
  const guess = cs0.length === 1 ? cs0[0] : /Calcutta|Kolkata/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "") ? "INR" : "USD";
  if (!B.enabled) { root.innerHTML = `<div class="pagehead"><div><h1>Billing</h1><p class="sub">Payments are not switched on yet.</p></div></div>`; return; }
  const t = B.trial;
  let body;
  if (B.subscribed) {
    const pct = Math.max(0, Math.min(100, Math.round((B.minutesLeft / B.planMinutes) * 100)));
    body = `<div class="card"><h2>Your plan</h2><p class="sub">${B.planMinutes} minutes of finished video each month.</p>
      <div style="margin:14px 0"><b style="font-size:28px">${B.minutesLeft}</b> <span class="sub">of ${B.planMinutes} minutes left this period</span>
      <div style="height:10px;background:var(--line);border-radius:6px;margin-top:8px"><div style="height:10px;width:${pct}%;background:var(--brand,#0E7C86);border-radius:6px"></div></div></div>
      <p class="sub small">${B.cancelAtEnd ? `Your plan is cancelled and stays active until <b>${date(B.renewsAt)}</b>. It will not renew.` : `Renews on <b>${date(B.renewsAt)}</b> (${B.currency}). Unused minutes do not roll over.`}</p>
      ${B.cancelAtEnd || me.member ? "" : `<button type="button" class="ghost danger" id="cancelsub">Cancel plan</button>`}</div>`;
  } else {
    body = `<div class="card"><h2>${t.available ? "You have a free trial video" : "Subscribe to keep making videos"}</h2>
      <p class="sub">${t.available ? `Your free trial covers ${t.maxRenders} video (up to about ${Math.round(t.maxSec / 60)} minutes). After that you will need a plan.` : "Your free trial is used up."}</p>
      <div class="plan"><div><b style="font-size:26px" id="price">${B.prices[guess]}</b><span class="sub"> / month</span><p class="sub small tight">${B.planMinutes} minutes of finished video each month. Cancel any time.</p></div>
      ${cs0.length > 1 ? `<div><label for="cur">Pay in</label><select id="cur"><option value="INR" ${guess === "INR" ? "selected" : ""}>INR (India)</option><option value="USD" ${guess === "USD" ? "selected" : ""}>USD (international)</option></select></div>` : cs0.length === 1 ? `<input type="hidden" id="cur" value="${cs0[0]}">${cs0[0] === "INR" ? `<p class="sub small tight">Payments are in Indian rupees for now. International payments are coming soon.</p>` : ""}` : ""}</div>
      ${!cs0.length ? `<p class="sub small">Subscriptions are not available yet. Please check back soon.</p>` : me.member ? `<p class="sub small">Ask the account owner to subscribe.</p>` : `<button class="primary" id="subscribe">Subscribe</button>`}
      <p class="sub small">By subscribing you accept the <a href="/terms" target="_blank" rel="noopener">Terms</a>, including the refund rule. Payments are processed by Razorpay.</p></div>`;
  }
  root.innerHTML = `<div class="pagehead"><div><h1>Billing</h1><p class="sub">Your plan and video minutes.</p></div></div>${body}`;
  const cur = $("#cur"); if (cur) cur.onchange = () => ($("#price").textContent = B.prices[cur.value]);
  const sub = $("#subscribe");
  if (sub) sub.onclick = async () => {
    busy(sub, true, "Opening…");
    try {
      const s = await post("/billing/subscribe", { currency: cur.value });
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
    if (!confirm("Cancel your plan?\n\nIt stays active until the end of the period you paid for and will not renew. Unused minutes are not refunded.")) return;
    busy(cs, true, "Cancelling…");
    try { await post("/billing/cancel"); toast("Plan cancelled. It stays active until the period ends."); viewBilling(); } catch (e) { toast(e.message, true); busy(cs, false); }
  };
}

async function viewTeam() {
  setCrumbs([{ t: "Projects", href: "#/" }, { t: "Team" }]); setNav(null);
  const t = await api("/team");
  const list = (ms) => ms.length ? `<table class="list"><thead><tr><th>Email</th><th></th></tr></thead><tbody>${ms.map((e) => `<tr><td><b>${esc(e)}</b></td><td style="text-align:right">${t.member ? "" : `<button type="button" class="ghost" data-rm="${esc(e)}">Remove</button>`}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">No teammates yet.</div>';
  root.innerHTML = `<div class="pagehead"><div><h1>Team</h1><p class="sub">${t.member ? "You are part of a shared account. You can see and work on every project in it." : "Add teammates to work in this account. They sign in with their own email and see all of your projects, brand kits and videos."}</p></div></div>
    ${t.member ? "" : `<div class="card"><h2>Add a teammate</h2><p class="sub">Enter their work email. They can then sign in at demoripple.app with that email or with Google. You can add up to ${t.max} people.</p>
      <div class="row"><input type="email" id="tm" placeholder="name@company.com" autocomplete="off" style="flex:1;min-width:200px"><button type="button" class="primary" id="tmgo">Add teammate</button></div></div>`}
    <div class="card tablecard" id="tl"></div>
    ${t.member ? "" : '<p class="sub small">Teammates can create and edit projects and videos. Only you can add or remove people.</p>'}`;
  const draw = (ms) => { $("#tl").innerHTML = list(ms);
    $$("[data-rm]", $("#tl")).forEach((b) => (b.onclick = async () => { if (!confirm(`Remove ${b.dataset.rm}? They will lose access to this account straight away.`)) return; try { draw((await api("/team?email=" + enc(b.dataset.rm), { method: "DELETE" })).members); toast("Removed."); } catch (e) { toast(e.message, true); } })); };
  draw(t.members);
  if (!t.member) {
    const add = async () => {
      const i = $("#tm"), v = i.value.trim();
      if (!check([[i, !v ? "Enter an email address." : /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? "" : "That does not look like an email address. Check it and try again."]])) return;
      busy($("#tmgo"), true, "Adding…");
      try { const r = await post("/team", { email: v }); draw(r.members); i.value = ""; toast("Teammate added. Tell them to sign in with that email."); }
      catch (e) { fieldError(i, e.message); }
      busy($("#tmgo"), false);
    };
    $("#tmgo").onclick = add;
    $("#tm").addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  }
}

// ---------------- access requests (admin only) ----------------
async function viewRequests() {
  setCrumbs([{ t: "Projects", href: "#/" }, { t: "Access requests" }]); setNav(null);
  const list = await api("/access-requests");
  const when = (ms) => new Date(ms).toLocaleString([], { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  root.innerHTML = `<div class="pagehead"><div><h1>Access requests</h1><p class="sub">People who asked for an invite. To let someone in, add their email to the invite list (ALLOWED_EMAILS) on the server.</p></div></div>
    ${list.length ? `<div class="card tablecard"><table class="list"><thead><tr><th>Email</th><th>Requested</th></tr></thead><tbody>${list.map((r) => `<tr><td><b>${esc(r.email)}</b></td><td>${when(r.at)}</td></tr>`).join("")}</tbody></table></div>` : '<div class="empty">No requests yet.</div>'}`;
}

// ---------------- project workspace ----------------
async function viewProject(id, tab) {
  const P = await api("/projects/" + enc(id));
  tab = ({ recordings: "videos" }[tab]) || tab || ((P.recordings.length || (P.drafts || []).length) ? "videos" : "videos");
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id }]); setNav(id, tab, P.brand.name);
  const tabs = [["brand", "Brand kit"], ["knowledge", "Knowledge"], ["videos", "Videos"]];
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(P.brand.name || id)}</h1><p class="sub">${esc(P.brand.tagline || "Add your brand kit and product knowledge any time (both optional).")}</p></div>
    <div class="row"><button type="button" class="ghost danger" id="delproj">Remove project</button><a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div></div>
    <div class="tabs">${tabs.map(([k, l]) => `<div class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</div>`).join("")}</div><div id="pane"></div>`;
  $("#delproj").onclick = async (ev) => {
    const name = P.brand.name || id, typed = prompt(`Remove the project "${name}"?\n\nThis permanently removes its brand kit, knowledge, recordings, scripts and all videos, and turns off share links. This cannot be undone.\n\nType the project name to confirm:`);
    if (typed === null) return;
    if (typed.trim() !== id && typed.trim() !== name) { toast("The name did not match. Nothing was removed.", true); return; }
    const btn = ev.currentTarget; busy(btn, true, "Removing…");
    try { await api(`/projects/${enc(id)}`, { method: "DELETE" }); toast("Project removed."); location.hash = "#/"; }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  $$(".tab").forEach((t) => (t.onclick = () => (location.hash = `#/p/${enc(id)}/${t.dataset.t}`)));
  ({ brand: paneBrand, knowledge: paneKnowledge, videos: paneVideos }[tab] || paneBrand)(id, P, $("#pane"));
}

function paneBrand(id, P, el) {
  const b = P.brand, c = b.colors || {};
  const colorField = (k, l) => `<div><label>${l}</label><input type="color" data-c="${k}" value="${c[k] || (k === "highlight" ? c.accent : "") || "#000000"}"></div>`;
  el.innerHTML = `<div class="card"><h2>Brand kit</h2><p class="sub">Optional. Without a logo we show your brand name on the opening card, and without a font we use a standard one.</p>
    <div class="grid g3"><div><label>Brand name</label><input type="text" id="b-name" value="${esc(b.name)}"></div>
    <div><label>Tagline</label><input type="text" id="b-tag" value="${esc(b.tagline)}"></div>
    <div><label>Website</label><input type="text" id="b-web" value="${esc(b.website)}" placeholder="https://"></div></div>
    <h3 style="margin-top:20px">Colors</h3><div class="grid g5">${colorField("primary", "Primary (text, frames)")}${colorField("secondary", "Secondary")}${colorField("background", "Card background")}${colorField("accent", "Accent (frames, bars)")}${colorField("highlight", "Highlight (section pill, subtitles)")}</div>
    <div class="grid g2" style="margin-top:20px">
      <div><h3>Logo</h3>${b.logo ? `<img src="${media(`/files/${enc(id)}/${b.logo}`)}" alt="Current logo" style="max-height:70px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px"><br>` : ""}<input type="file" id="b-logo" accept="image/*" style="margin-top:8px"></div>
      <div><h3>Font</h3><label>Font name</label><input type="text" id="b-font" value="${esc(b.font)}" placeholder="e.g. Poppins"><label style="margin-top:10px">Font file (.ttf)</label><input type="file" id="b-fontfile" accept=".ttf,.otf"><div class="sub tight small" style="margin-top:6px">${b.fontFile ? "Using: " + esc(b.fontFile) : "No font file yet. Titles and captions use a standard bold font."}</div></div>
    </div>
    <div class="row" style="margin-top:22px"><button class="primary" id="b-save">Save and continue →</button><button id="b-skip">Skip for now</button></div></div>`;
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
  el.innerHTML = `<div class="card"><h2>Product knowledge</h2><p class="sub">Optional. The script may only claim what is in these sources or visible on screen. Add any mix of files, links and notes. With nothing here, the script is based on the recording alone.</p>
    <div class="drop" id="kdrop"><b>Drop files here</b> or <label>choose files<input type="file" id="kfiles" multiple hidden></label><br><small>Text, Markdown, PowerPoint, Word, PDF, images</small></div>
    <div id="klist" class="klist">${P.knowledge.map((k) => `<div class="krow"><span>${esc(k.name)} <span class="pill">${Math.round(k.size / 1024)} KB</span></span><button class="ghost" data-del="${esc(k.name)}">Remove</button></div>`).join("") || '<div class="sub tight small knone">No files added yet.</div>'}</div>
    <div class="grid g2" style="margin-top:20px"><div><label>Website links</label><textarea id="k-urls" rows="4" placeholder="https://yourproduct.com&#10;One link per line">${esc((s.urls || []).join("\n"))}</textarea></div>
    <div><label>Notes for the script</label><textarea id="k-notes" rows="4" placeholder="Tone, words to use or avoid, rules. One per line.">${esc((s.notes || []).join("\n"))}</textarea></div></div>
    <div class="row" style="margin-top:18px"><button id="k-save">Save and read sources</button><a class="btn primary" href="#/p/${enc(id)}/videos">Continue to videos →</a></div>${activity()}</div>`;
  const send = async (files) => {
    files = [...files];
    const bad = files.map((f) => fileProblem(f, "doc")).filter(Boolean);
    if (bad.length) return fieldError($("#kdrop"), bad.join(" "));
    try { for (const f of files) await upload(`/api/projects/${enc(id)}/knowledge/${enc(f.name)}`, f); }
    catch (e) { return fieldError($("#kdrop"), "Could not upload: " + e.message); }
    viewProject(id, "knowledge");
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
  const recRows = P.recordings.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="sub tight small">${when(r.createdAt)}</div></td><td>${pill(r.analyzed, "Analyzed")}${pill(r.hasScript, "Script")}${pill(r.approved, "Approved")}${pill(r.renders.length, r.renders.length ? "Rendered" : "Not rendered")}</td><td style="text-align:right"><a class="btn" href="#/p/${enc(id)}/r/${enc(r.name)}/${r.renders.length ? "render" : r.approved ? "render" : r.analyzed ? "script" : "upload"}">Open</a> <button type="button" class="ghost danger" data-delrec="${esc(r.name)}">Delete</button></td></tr>`);
  el.innerHTML = draftRows.length + recRows.length
    ? `<div class="card tablecard"><table class="list"><thead><tr><th>Video (newest first)</th><th>Progress</th><th></th></tr></thead><tbody>${[...draftRows, ...recRows].join("")}</tbody></table></div>`
    : `<div class="empty"><h2>No videos yet</h2><p class="sub">Record your screen or upload a recording to get started.</p><a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div>`;
  $$("[data-delrec]", el).forEach((b) => (b.onclick = async () => {
    const name = b.dataset.delrec;
    if (!confirm(`Remove "${name}"?\n\nThis permanently removes the recording, its script and every video made from it, and turns off any share links. This cannot be undone.`)) return;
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
  return `<div class="stepper">${FLOW.map(([k, t, s], i) => `<a class="st ${k === step ? "on" : ""} ${done[k] ? "done" : ""} ${rec && avail[k] ? "" : k === "upload" && !rec ? "" : "locked"}" ${rec && avail[k] ? `href="#/p/${enc(id)}/r/${enc(rec)}/${k}"` : ""}><span class="n">${done[k] ? "✓" : i + 1}</span><span><b>${t}</b><small>${s}</small></span></a>`).join("")}</div>`;
}

// Step 1 (new video): upload, then prepare and analyze automatically.
async function viewNew(id, draftFile) {
  const P = await api("/projects/" + enc(id));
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
    if (P.recordings.some((r) => r.name.toLowerCase() === rec.toLowerCase()) && !confirm(`A video named "${rec}" already exists in this project. Replace it?`)) return;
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
  const upFile = (file) => {
    if (!file) return fieldError($("#rdrop"), "Choose a video file first.");
    const p = fileProblem(file, "video"); if (p) return fieldError($("#rdrop"), p);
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
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id, href: `#/p/${enc(id)}/videos` }, { t: rec }]); setNav(id, "videos", P.brand.name);
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(rec)}</h1><p class="sub">${esc(P.brand.name || id)}</p></div></div>${stepper(id, rec, step, R)}<div id="pane"></div>`;
  ({ upload: stepUpload, script: stepScript, render: stepRender }[step])(id, rec, P, R, $("#pane"));
}
const reopen = (id, rec, step) => { const h = `#/p/${enc(id)}/r/${enc(rec)}/${step}`; if (location.hash === h) route(); else location.hash = h; };

// Step 1 for an existing video: analysis status and the (advanced) crop.
async function stepUpload(id, rec, P, R, el) {
  const info = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/info`);
  const W = info.width, H = info.height, set = R.settings || {};
  const crop = set.crop || [0, 0, W, H];
  el.innerHTML = `<div class="card"><div class="row spread"><div><h2>Video and analysis</h2><p class="sub tight">${W}×${H}, ${Math.round(info.duration)} s. ${R.analyzed ? '<span class="pill ok">✓ Analyzed</span>' : '<span class="pill warn">Not analyzed yet</span>'}</p></div>
    <div class="row"><button id="an">${R.analyzed ? "Analyze again" : "Analyze video"}</button><button class="primary" id="next" ${R.analyzed ? "" : "disabled"}>Continue to script →</button></div></div>${activity()}</div>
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
  $("#an").onclick = async (ev) => {
    if (R.hasScript && !confirm("Analyzing again starts the script over: your current script and its approval will be removed, because they were written from the old analysis. Videos you already rendered are kept. Continue?")) return;
    const btn = ev.currentTarget; busy(btn, true, "Analyzing…");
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
  return sb ? scriptReview(id, rec, sb, el, P) : scriptChooser(id, rec, el, P);
}

function scriptChooser(id, rec, el, P) {
  const types = { marketing_demo: ["Marketing demo", "Lead with the outcome. 3 to 5 key moments, ends with a call to action. About 30 to 90 seconds.", 45], tutorial: ["Tutorial", "Walk through the steps in order so a new user can follow along. About 2 to 5 minutes.", 150] };
  let type = "";
  el.innerHTML = `${P && !P.knowledge.length && !((P.sources || {}).urls || []).length && !((P.sources || {}).notes || []).length ? `<div class="note" style="margin-bottom:16px">Tip: a script written from your product facts is more accurate. <a href="#/p/${enc(id)}/knowledge">Add product knowledge first</a> (optional).</div>` : ""}<div class="card"><h2>What kind of video is this?</h2><p class="sub">This decides how the script is written. You can't change it later without starting a new video.</p>
    <div class="choices">${Object.entries(types).map(([k, [t, d]]) => `<label class="choice" data-k="${k}"><input type="radio" name="vt" value="${k}"><b>${t}</b><span>${d}</span></label>`).join("")}</div>
    <div class="grid g2" style="margin-top:20px"><div><label>Target length (seconds)</label><input type="number" id="s-len" value="45" min="20" max="300"></div><div><label>Tone</label><input type="text" id="s-tone" value="confident, clear, friendly"></div></div>
    <div style="margin-top:20px"><label for="s-brief">Your instructions for the script <span class="sub tight small">(optional)</span></label><textarea id="s-brief" rows="4" maxlength="1000" placeholder="For example: Aimed at HR managers. Focus on how fast an offer letter is created. Skip the settings screens. End by inviting viewers to book a demo."></textarea><div class="sub tight small" style="margin-top:4px">Tell us what to focus on, what to leave out and who will watch. We still only state facts from your recording and product knowledge.</div></div>
    <div class="row" style="margin-top:20px"><button class="primary" id="s-gen">Write the script</button><span class="sub tight small">You will be able to review it and request up to two changes.</span></div>
    <p class="sub tight small" style="margin-top:16px;border-top:1px solid var(--line);padding-top:12px">Does the script look like it misunderstood your recording? <a href="#/p/${enc(id)}/r/${enc(rec)}/upload">Analyze the video again</a>, or adjust the product area first.</p>${activity()}</div>`;
  $$(".choice", el).forEach((c) => (c.onclick = () => {
    type = c.dataset.k; $$(".choice", el).forEach((x) => x.classList.toggle("on", x === c)); $("#s-len").value = types[type][2]; $$(".ferr", el).forEach((x) => x.remove());
  }));
  $("#s-gen").onclick = async (ev) => {
    const ln = $("#s-len"), tn = $("#s-tone"), n = Number(ln.value), ch = $(".choices", el);
    ch.classList.toggle("invalid", !type); $$(".ferr.type", el).forEach((x) => x.remove());
    if (!type) { const e = document.createElement("div"); e.className = "ferr type"; e.setAttribute("role", "alert"); e.textContent = "Choose Marketing demo or Tutorial to continue."; ch.insertAdjacentElement("afterend", e); }
    const ok = check([
      [ln, ln.value.trim() === "" ? "Enter a target length in seconds." : !Number.isFinite(n) || !Number.isInteger(n) ? "Use a whole number of seconds." : n < 20 || n > 300 ? "Choose a length between 20 and 300 seconds." : ""],
      [tn, !tn.value.trim() ? "Describe the tone, for example: confident, clear, friendly." : tn.value.length > 100 ? "Keep the tone under 100 characters." : ""],
    ]);
    if (!type || !ok) { if (!type) ch.scrollIntoView({ block: "center", behavior: "smooth" }); return; }
    const btn = ev.currentTarget; busy(btn, true, "Writing the script…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { type, targetSeconds: n, tone: tn.value.trim(), brief: $("#s-brief").value.trim() }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
}

const sceneLabel = (s, sb) => (s.kind === "intro" ? "Opening" : s.kind === "outro" ? "Closing" : s.title || s.id);
function scriptReview(id, rec, sb, el, P) {
  const max = sb.maxAttempts || 3, used = sb.attempts || 1, left = Math.max(0, max - used), words = sb.scenes.reduce((n, s) => n + s.narration.trim().split(/\s+/).length, 0);
  const typeName = (sb.options && sb.options.type) === "tutorial" ? "Tutorial" : "Marketing demo";
  el.innerHTML = `<div class="grid g21" style="align-items:start">
    <div class="card"><div class="row spread" style="margin-bottom:12px"><div><h2 style="margin:0">Your script</h2><div class="sub tight small">${typeName} · about ${Math.round(words / 2.5 + sb.scenes.length * 0.35)} seconds · ${sb.scenes.length} scenes</div></div>${sb.approved ? '<span class="pill ok">✓ Approved</span>' : '<span class="pill warn">Awaiting your approval</span>'}</div>
      <div class="scenelist">${sb.scenes.map((s, i) => `<article class="srow${(sb.changed || []).includes(s.id) ? " changed" : ""}">${sceneShot(id, rec, sb, P, s, i)}<div class="sbody"><span class="tag">${esc(sceneLabel(s, sb))}</span><p>${esc(s.narration)}</p>${(sb.changed || []).includes(s.id) ? '<span class="pill warn upd">Updated</span>' : ""}</div></article>`).join("")}</div>
      <p class="sub tight small" style="margin-top:16px">The script can't be edited directly, because every line is timed to match your footage. To change something, describe it on the right and we will rewrite it.</p>
      </div>
    <div>
      <div class="card"><div class="row spread"><h2 style="margin:0">Request changes</h2><div class="meter" title="${left} of ${max - 1} changes left">${Array.from({ length: max - 1 }, (_, i) => `<i class="${i < left ? "" : "off"}"></i>`).join("")}</div></div>
        <p class="sub small" style="margin:6px 0 12px">${left > 0 ? `You have <b>${left}</b> of ${max - 1} change request${left === 1 ? "" : "s"} left.` : "You have used both change requests. Approve the script to continue."}</p>
        ${sb.lastRequest ? `<div class="quote" style="margin-bottom:12px"><b>Last request:</b> ${esc(sb.lastRequest)}</div>` : ""}
        <textarea id="fb" rows="6" placeholder="For example: Make the opening shorter, mention certificates, and skip the filter step." ${left ? "" : "disabled"}></textarea>
        <div style="margin-top:12px"><button id="regen" ${left ? "" : "disabled"}>Rewrite the script</button></div>${activity()}</div>
      <div class="card"><h2>Happy with it?</h2><p class="sub small">Approving locks the script and the scenes. Next you choose a voice and render.</p><button class="primary" id="ok" style="width:100%;justify-content:center">${sb.approved ? "Continue to render →" : "Approve and continue →"}</button></div>
    </div></div>`;
  $("#regen").onclick = async (ev) => {
    const fbEl = $("#fb"), feedback = fbEl.value.trim();
    if (!check([[fbEl, !feedback ? "Describe what you want changed first. For example: make the opening shorter." : feedback.length < 8 ? "Add a little more detail so we know what to change." : feedback.length > 1000 ? "Keep your request under 1000 characters." : ""]])) return;
    if (!confirm(`This uses one of your ${max - 1} change requests (${left} left). Rewrite the script?`)) return;
    const btn = ev.currentTarget; busy(btn, true, "Rewriting…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { feedback }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  $("#ok").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Approving…");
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
  const saved = (localStorage.getItem("voice") || "voice:shubh").replace(/^sarvam:/, "voice:");
  const zoomSaved = (R.settings && R.settings.zoom) || "off";
  const bgSaved = (R.settings && R.settings.background) || { mode: "style" };
  // Six ready-made templates (opening card, middle scenes, closing card), previewed with this recording.
  const BG = await api(`/projects/${enc(id)}/backgrounds`).catch(() => null);
  const bgSel = BG ? (bgSaved.mode === "style" && BG.styles.some((s) => s.id === bgSaved.id) ? bgSaved.id : BG.default) : "clean";
  const bgUrl = (s, q = "") => media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/background/${s.id}${q}`);
  const bgTile = (s) => `<label class="bgtile"><input type="radio" name="bgstyle" value="${s.id}" ${s.id === bgSel ? "checked" : ""}><span class="bgimg"><img alt="${esc(s.name)} template preview" loading="lazy" src="${bgUrl(s)}"><img class="bgcard" alt="${esc(s.name)} opening card" loading="lazy" src="${bgUrl(s, "?card=intro")}"></span><b>${esc(s.name)}</b><span class="sub tight small">${esc(s.blurb)}</span></label>`;
  const bgBrand = BG ? `<p class="sub small bginfo">We will use: <b>${esc(BG.brand.name)}</b>${BG.brand.tagline ? ` · “${esc(BG.brand.tagline.length > 70 ? BG.brand.tagline.slice(0, 70) + "…" : BG.brand.tagline)}”` : ""}${BG.brand.website ? ` · ${esc(BG.brand.website.replace(/^https?:\/\/(www\.)?/, ""))}` : ""}<br>Logo from ${esc(BG.brand.from.logo)}. Colours from ${esc(BG.brand.from.colors)}. <a href="#/p/${enc(id)}/brand">Edit in Brand kit</a></p>` : "";
  // The first and last screen: the customer's own words if saved, else what the script gives us.
  const introSc = sb.scenes.find((s) => s.kind === "intro"), endSc = [...sb.scenes].reverse().find((s) => s.kind === "outro" || s.kind === "end" || s.kind === "closing");
  const hostName = BG && BG.brand.website ? BG.brand.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") : "";
  const titleDefault = (sb.headline || "").split(/ with | - /)[0].replace(/[\s,;:]+$/, "");
  const ctaDefault = (endSc && endSc.title) || "Book a demo";
  const titleVal = (R.settings && R.settings.title) || titleDefault, ctaVal = (R.settings && R.settings.cta) || ctaDefault;
  const uniq = (a) => [...new Set(a.map((x) => (x || "").trim()).filter(Boolean))].slice(0, 3);
  const titleIdeas = uniq([titleDefault, introSc && introSc.title, BG && BG.brand.name ? `A quick tour of ${BG.brand.name}` : ""]).filter((t) => t !== titleVal);
  const ctaIdeas = uniq(["Book a demo", "Start your free trial", hostName ? `Learn more at ${hostName}` : ""]).filter((t) => t !== ctaVal);
  const vcard = (v) => `<label class="vcard ${v.recommended ? "rec" : ""}"><input type="radio" name="voice" value="${v.id}" ${v.id === saved ? "checked" : ""}>
    <span class="tick" aria-hidden="true"></span>
    <span class="vbody"><span class="vtop"><b>${esc(v.label)}</b>${v.recommended ? `<span class="pill star">★ Recommended</span>` : ""}${v.gender ? `<span class="pill">${v.gender === "male" ? "Male" : "Female"}</span>` : ""}${v.tone ? `<span class="pill soft">${esc(v.tone)}</span>` : ""}</span>
    <span class="vuse">${v.useCases ? esc(v.useCases) : "Press ▶ to hear this voice."}</span></span>
    <button type="button" class="vplay" data-v="${v.id}" aria-label="Preview ${esc(v.label)}">▶</button></label>`;
  const recd = voices.filter((v) => v.recommended), others = voices.filter((v) => v.profiled && !v.recommended), more = voices.filter((v) => !v.profiled);
  const cur = voices.find((v) => v.id === saved) || recd[0] || voices[0];
  el.innerHTML = `<div class="split"><div class="split-main"><div class="card"><div class="vsum"><div><h2>Voice</h2><p class="sub tight">Narrator: <b id="vname">${esc(cur.label)}</b>${cur.recommended ? " <span class='pill star'>★ Recommended</span>" : ""}</p></div><button type="button" id="vtoggle" aria-expanded="false">Change voice</button></div>
    <div id="vpick" hidden><p class="sub" style="margin-top:16px">Pick who narrates your video. Press ▶ to hear a voice reading your first line.</p>
    <h3 class="vh">Recommended for product demos</h3><div class="vlist">${recd.map(vcard).join("")}</div>
    <h3 class="vh">Other voices</h3><div class="vlist">${others.map(vcard).join("")}</div>
    <details class="more"><summary>${more.length} more voices</summary><div class="vlist">${more.map(vcard).join("")}</div></details></div></div>
    ${BG ? `<div class="card"><h2>Template</h2><p class="sub">Pick a look for the whole video: opening card, every scene and the closing card. Previews use your own recording. The small card is the opening.</p>${bgBrand}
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
    <div><label>Screen movement</label><select id="z"><option value="off" ${zoomSaved === "off" ? "selected" : ""}>Fixed screen (no zoom)</option><option value="push" ${zoomSaved === "push" ? "selected" : ""}>Slow push-in</option><option disabled>Follow clicks (coming soon)</option></select></div>
    <div><label>Language</label><select disabled><option>English (India)</option></select></div></div>
    </div></div>
    <aside class="split-side"><div class="card"><h2>Render</h2><p class="sub small">Rendering usually takes about a minute.</p>
    <button class="primary wide" id="go">Render video</button>${activity()}</div>
    <div id="out"></div><div id="cost"></div></aside></div>`;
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
  const syncVoice = () => { const v = voices.find((x) => x.id === chosen()); if (v) $("#vname").textContent = v.label; };
  el.querySelectorAll('input[name="voice"]').forEach((i) => (i.onchange = () => { localStorage.setItem("voice", i.value); syncVoice(); }));
  $("#vtoggle").onclick = () => { const p = $("#vpick"); p.hidden = !p.hidden; $("#vtoggle").textContent = p.hidden ? "Change voice" : "Done"; $("#vtoggle").setAttribute("aria-expanded", String(!p.hidden)); syncVoice(); };
  const showOut = (P2) => {
    const r2 = P2.recordings.find((r) => r.name === rec);
    const share = (f) => { const u = (r2.shares || {})[f]; return u
      ? `<div class="sharebox"><input type="text" readonly value="${esc(new URL(API + u, location.href).href)}" aria-label="Share link"><button type="button" data-copy>Copy link</button><button type="button" class="ghost" data-stop="${esc(f)}">Stop sharing</button></div>`
      : `<button type="button" data-share="${esc(f)}">🔗 Create share link</button>`; };
    $("#out").innerHTML = r2.renders.length ? `<div class="card"><h2>Your video</h2>${r2.renders.map((f) => `<div style="margin-bottom:24px"><video controls src="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}?v=${Date.now()}`)}"></video><div class="row spread" style="margin-top:12px"><span class="sub tight small">${esc(f)}</span><span class="row"><a class="btn" download="${esc(id + "-" + rec + "-" + f.replace("draft_", ""))}" href="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}`)}">⬇ Download</a>${r2.shares && r2.shares[f] ? "" : share(f)}</span></div>${r2.shares && r2.shares[f] ? `<div style="margin-top:12px">${share(f)}<p class="sub tight small" style="margin-top:8px">Anyone with this link can watch the video. Stop sharing to turn it off.</p></div>` : ""}</div>`).join("")}<div class="row" style="border-top:1px solid var(--line);padding-top:16px"><button type="button" id="another">Make another version</button><span class="sub tight small">Try a different voice or background. Earlier versions are kept.</span></div></div>` : "";
    const refresh = async () => showOut(await api("/projects/" + enc(id)));
    $$("[data-share]", $("#out")).forEach((b) => (b.onclick = async () => { busy(b, true, "Creating…"); try { await post(`/projects/${enc(id)}/recordings/${enc(rec)}/share`, { file: b.dataset.share }); await refresh(); } catch (e) { toast(e.message, true); busy(b, false); } }));
    $$("[data-copy]", $("#out")).forEach((b) => (b.onclick = async () => { const i = b.parentElement.querySelector("input"); i.select(); try { await navigator.clipboard.writeText(i.value); toast("Link copied."); } catch { toast("Press Ctrl+C to copy the link."); } }));
    $$("[data-stop]", $("#out")).forEach((b) => (b.onclick = async () => { if (!confirm("Stop sharing? The link will stop working for everyone who has it.")) return; try { await api(`/projects/${enc(id)}/recordings/${enc(rec)}/share?file=${enc(b.dataset.stop)}`, { method: "DELETE" }); await refresh(); } catch (e) { toast(e.message, true); } }));
    const an = $("#another"); if (an) an.onclick = () => { $("#vpick").hidden = false; $("#vtoggle").textContent = "Done"; $("#vpick").scrollIntoView({ behavior: "smooth", block: "start" }); };
  };
  showOut(P);
  // Owner only: what this video cost to make (Claude tokens and voice characters, priced from the published rates).
  (async () => {
    if (!(await getMe()).admin) return;
    const u = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/usage`).catch(() => null);
    if (!u || !u.calls) { $("#cost").innerHTML = '<div class="card"><h2>Cost of this video</h2><p class="sub small">Nothing recorded yet. Costs appear after you analyze, write the script and render.</p></div>'; return; }
    const n = (x) => Math.round(x).toLocaleString(), inr = (x) => "₹" + x.toFixed(2);
    const rows = Object.entries(u.steps).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.input || v.output ? `${n(v.input)} in / ${n(v.output)} out` : v.chars ? `${n(v.chars)} characters` : ""}</td><td style="text-align:right">${inr(v.inr + v.usd * u.usdInr)}</td></tr>`).join("");
    $("#cost").innerHTML = `<div class="card"><h2>Cost of this video</h2><p class="sub small tight">Only you can see this. Everything done for this video so far, including retries.</p>
      <table class="list"><thead><tr><th>Step</th><th>Usage</th><th style="text-align:right">Cost</th></tr></thead><tbody>${rows}</tbody><tfoot><tr><td colspan="2"><b>Total</b></td><td style="text-align:right"><b>${inr(u.totalInr)}</b> <span class="sub small">($${u.totalUsd.toFixed(3)})</span></td></tr></tfoot></table>
      <p class="sub small" style="margin-top:8px">Claude: $${u.usd.toFixed(4)}. Voice (Sarvam): ${inr(u.inr)}. At ₹${u.usdInr} per $1. Not included: hosting, and voice previews.</p></div>`;
  })();
  $("#go").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Rendering…");
    try {
      const background = { mode: "style", id: (el.querySelector('input[name="bgstyle"]:checked') || {}).value || "clean" };
      await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { zoom: $("#z").value, background, title: $("#vt").value.trim(), cta: $("#cta").value.trim() });
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/render`, { voice: chosen(), zoom: $("#z").value }), $(".activity", el));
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
  if (h.get("access_token")) { saveSession({ access_token: h.get("access_token"), refresh_token: h.get("refresh_token"), expires_in: h.get("expires_in") }); history.replaceState(null, "", location.pathname); }
  else if (h.get("error_description")) {
    history.replaceState(null, "", location.pathname);
    const why = /expired|invalid/i.test(h.get("error_description")) ? "That sign-in link has expired or was already used. Request a new one." : "Sign-in did not finish. Please try again.";
    setTimeout(() => toast(why, true), 300);
  }
}
route();
