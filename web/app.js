/* Demoji UI. No framework, no build step. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const enc = encodeURIComponent;

// API lives on Railway when hosted (config.js sets window.DEMO_API); same origin locally.
const API = (window.DEMO_API || "").replace(/\/$/, "");
const getToken = () => localStorage.getItem("df_token") || "";
const authHeaders = () => (getToken() ? { authorization: "Bearer " + getToken() } : {});
// URL for <img>/<video>/<a>, which cannot send headers: prefix the API and pass the token in the query.
const media = (u) => API + u + (getToken() ? (u.includes("?") ? "&" : "?") + "token=" + getToken() : "");

async function api(path, opts = {}) {
  const r = await fetch(API + "/api" + path, { ...opts, headers: { ...authHeaders(), ...(opts.body && typeof opts.body === "string" ? { "content-type": "application/json" } : {}) } });
  if (r.status === 401 && path !== "/login") { localStorage.removeItem("df_token"); throw new Error("LOGIN"); }
  if (!r.ok) {
    let m = r.statusText;
    try { m = (await r.json()).error || m; } catch {}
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

const root = $("#app"), crumbs = $("#crumbs");
const setCrumbs = (items) => (crumbs.innerHTML = items.map((x, i) => (x.href ? `<a href="${x.href}">${esc(x.t)}</a>` : `<b>${esc(x.t)}</b>`) + (i < items.length - 1 ? '<span class="sep">/</span>' : "")).join(""));
function setNav(id, active, brandName) {
  const link = (href, icon, label, on) => `<a href="${href}" class="${on ? "on" : ""}"><span class="ico">${icon}</span>${label}</a>`;
  $("#nav").innerHTML = (id ? `<a class="newbtn" href="#/p/${enc(id)}/new">＋ New video</a>` : `<a class="newbtn" href="#/" id="newproj">＋ New project</a>`) + link("#/", "▦", "Projects", !id) + (id ? `<div class="grp">${esc(brandName || id)}</div>` +
    link(`#/p/${enc(id)}/brand`, "◐", "Brand kit", active === "brand") + link(`#/p/${enc(id)}/knowledge`, "☰", "Knowledge", active === "knowledge") + link(`#/p/${enc(id)}/videos`, "▶", "Videos", active === "videos") : "");
}
const bare = (on) => document.body.classList.toggle("bare", on);
$("#signout").onclick = () => { localStorage.removeItem("df_token"); route(); };

// ---------------- router ----------------
window.addEventListener("hashchange", route);
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  $("#signout").hidden = !getToken();
  bare(false);
  try {
    if (!parts.length) return await viewProjects();
    if (parts[0] === "p" && parts[1] && parts[2] === "new") return await viewNew(parts[1], parts[3]);
    if (parts[0] === "p" && parts[1] && parts[2] === "r" && parts[3]) return await viewRecording(parts[1], parts[3], parts[4] || "upload");
    if (parts[0] === "p" && parts[1]) return await viewProject(parts[1], parts[2]);
  } catch (e) {
    if (e.message === "LOGIN") return viewLogin();
    root.innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="sub tight">${esc(e.message)}</p></div>`;
  }
}

function viewLogin() {
  bare(true); setCrumbs([]);
  root.innerHTML = `<div class="auth"><div class="auth-card"><a class="logo" href="#/"><svg class="logo-mark"><use href="#logo"/></svg><span>Demoji</span></a>
      <h1>Welcome back to Demoji</h1><p class="sub">Turn a screen recording into a studio-narrated product demo.</p>
      <label for="pw">Access password</label><input type="password" id="pw" placeholder="Enter your password" autofocus autocomplete="current-password">
      <label class="chk"><input type="checkbox" id="showpw"> Show password</label>
      <button class="primary wide" id="go">Sign in →</button><p class="small" id="lerr" style="color:var(--bad);min-height:20px;margin:10px 0 0"></p></div>
    <ul class="auth-points"><li>Script written from your recording and product knowledge</li><li>You approve every word before it is voiced</li><li>Your logo, colours and fonts on every video</li></ul></div>`;
  const go = async () => {
    try { const r = await post("/login", { password: $("#pw").value }); localStorage.setItem("df_token", r.token || ""); route(); }
    catch (e) { $("#lerr").textContent = e.message; }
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
  const card = (p) => `<a class="proj" href="#/p/${enc(p.id)}/${p.recordings ? "videos" : "brand"}"><div class="logo-box">${p.logo ? `<img src="${media(p.logo)}" alt="">` : `<div class="avatar">${esc((p.name || "?")[0].toUpperCase())}</div>`}<span class="chip ${p.recordings ? "ok" : ""}">${p.recordings ? "Has videos" : "New"}</span></div><div class="meta"><b>${esc(p.name)}</b><br><span class="sub tight small">${p.recordings} video${p.recordings === 1 ? "" : "s"}</span></div></a>`;
  root.innerHTML = `<div class="pagehead"><div><h1>Projects <span class="pill info">${list.length} active</span></h1><p class="sub">One project per product. It holds the brand kit, product knowledge and your videos.</p></div>
    <input id="psearch" type="text" placeholder="Search projects…" style="max-width:260px"></div>
    <div class="card row" id="createbox"><input id="pname" type="text" placeholder="New project name, for example Acme" style="max-width:340px"><button class="primary" id="pcreate">Create project</button></div>
    <div class="projects" id="plist"></div>`;
  const draw = (q) => { const l = list.filter((p) => p.name.toLowerCase().includes(q.toLowerCase())); $("#plist").innerHTML = l.map(card).join("") || '<div class="empty" style="grid-column:1/-1">' + (list.length ? "No projects match your search." : "No projects yet. Create your first one above.") + "</div>"; };
  draw(""); $("#psearch").oninput = (e) => draw(e.target.value);
  const np = $("#newproj"); if (np) np.onclick = (e) => { e.preventDefault(); $("#pname").focus(); };
  $("#pcreate").onclick = async () => {
    const name = $("#pname").value.trim();
    if (!name) return;
    try { await post("/projects", { name }); location.hash = "#/p/" + enc(name) + "/brand"; } catch (e) { toast(e.message, true); }
  };
  $("#pname").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#pcreate").click(); });
}

// ---------------- project workspace ----------------
async function viewProject(id, tab) {
  const P = await api("/projects/" + enc(id));
  tab = ({ recordings: "videos" }[tab]) || tab || ((P.recordings.length || (P.drafts || []).length) ? "videos" : "brand");
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id }]); setNav(id, tab, P.brand.name);
  const tabs = [["brand", "Brand kit"], ["knowledge", "Knowledge"], ["videos", "Videos"]];
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(P.brand.name || id)}</h1><p class="sub">${esc(P.brand.tagline || "Set up your brand kit and product knowledge (both optional), then create a video.")}</p></div>
    <a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div>
    <div class="tabs">${tabs.map(([k, l]) => `<div class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</div>`).join("")}</div><div id="pane"></div>`;
  $$(".tab").forEach((t) => (t.onclick = () => (location.hash = `#/p/${enc(id)}/${t.dataset.t}`)));
  ({ brand: paneBrand, knowledge: paneKnowledge, videos: paneVideos }[tab] || paneBrand)(id, P, $("#pane"));
}

function paneBrand(id, P, el) {
  const b = P.brand, c = b.colors || {};
  const colorField = (k, l) => `<div><label>${l}</label><input type="color" data-c="${k}" value="${c[k] || "#000000"}"></div>`;
  el.innerHTML = `<div class="card"><h2>Brand kit</h2><p class="sub">Optional. Without a logo we show your brand name on the opening card, and without a font we use a standard one.</p>
    <div class="grid g3"><div><label>Brand name</label><input type="text" id="b-name" value="${esc(b.name)}"></div>
    <div><label>Tagline</label><input type="text" id="b-tag" value="${esc(b.tagline)}"></div>
    <div><label>Website</label><input type="text" id="b-web" value="${esc(b.website)}" placeholder="https://"></div></div>
    <h3 style="margin-top:20px">Colors</h3><div class="grid g4">${colorField("primary", "Primary (text, frames)")}${colorField("secondary", "Secondary")}${colorField("background", "Card background")}${colorField("accent", "Accent (glow, highlights)")}</div>
    <div class="grid g2" style="margin-top:20px">
      <div><h3>Logo</h3>${b.logo ? `<img src="${media(`/files/${enc(id)}/${b.logo}`)}" alt="Current logo" style="max-height:70px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px"><br>` : ""}<input type="file" id="b-logo" accept="image/*" style="margin-top:8px"></div>
      <div><h3>Font</h3><label>Font name</label><input type="text" id="b-font" value="${esc(b.font)}" placeholder="e.g. Poppins"><label style="margin-top:10px">Font file (.ttf)</label><input type="file" id="b-fontfile" accept=".ttf,.otf"><div class="sub tight small" style="margin-top:6px">${b.fontFile ? "Using: " + esc(b.fontFile) : "No font file yet. Titles and captions use a standard bold font."}</div></div>
    </div>
    <div class="row" style="margin-top:22px"><button class="primary" id="b-save">Save and continue →</button><button id="b-skip">Skip for now</button></div></div>`;
  $("#b-skip").onclick = () => (location.hash = `#/p/${enc(id)}/knowledge`);
  $("#b-save").onclick = async (ev) => {
    const btn = ev.currentTarget, colors = {};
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
}

function paneKnowledge(id, P, el) {
  const s = P.sources || {};
  el.innerHTML = `<div class="card"><h2>Product knowledge</h2><p class="sub">Optional. The script may only claim what is in these sources or visible on screen. Add any mix of files, links and notes. With nothing here, the script is based on the recording alone.</p>
    <div class="drop" id="kdrop"><b>Drop files here</b> or <label>choose files<input type="file" id="kfiles" multiple hidden></label><br><small>Text, Markdown, PowerPoint, Word, PDF, images</small></div>
    <div id="klist" style="margin-top:12px">${P.knowledge.map((k) => `<div class="row spread" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>${esc(k.name)} <span class="pill">${Math.round(k.size / 1024)} KB</span></span><button class="ghost" data-del="${esc(k.name)}">Remove</button></div>`).join("") || '<div class="sub tight small" style="padding-top:8px">No files yet.</div>'}</div>
    <div class="grid g2" style="margin-top:20px"><div><label>Website links (one per line)</label><textarea id="k-urls" rows="4" placeholder="https://yourproduct.com">${esc((s.urls || []).join("\n"))}</textarea></div>
    <div><label>Notes: tone, words to use or avoid, rules (one per line)</label><textarea id="k-notes" rows="4">${esc((s.notes || []).join("\n"))}</textarea></div></div>
    <div class="row" style="margin-top:18px"><button id="k-save">Save and read sources</button><a class="btn primary" href="#/p/${enc(id)}/videos">Continue to videos →</a></div>${activity()}</div>`;
  const send = async (files) => {
    for (const f of files) await upload(`/api/projects/${enc(id)}/knowledge/${enc(f.name)}`, f);
    viewProject(id, "knowledge");
  };
  $("#kfiles").onchange = (e) => send(e.target.files);
  const d = $("#kdrop");
  d.ondragover = (e) => { e.preventDefault(); d.classList.add("over"); };
  d.ondragleave = () => d.classList.remove("over");
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove("over"); send(e.dataTransfer.files); };
  $$("[data-del]", el).forEach((b) => (b.onclick = async () => { await api(`/projects/${enc(id)}/knowledge/${enc(b.dataset.del)}`, { method: "DELETE" }); viewProject(id, "knowledge"); }));
  $("#k-save").onclick = async (ev) => {
    const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean), btn = ev.currentTarget;
    busy(btn, true, "Reading…");
    try {
      await put(`/projects/${enc(id)}/sources`, { urls: lines($("#k-urls").value), notes: lines($("#k-notes").value) });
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
  const recRows = P.recordings.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="sub tight small">${when(r.createdAt)}</div></td><td>${pill(r.analyzed, "Analyzed")}${pill(r.hasScript, "Script")}${pill(r.approved, "Approved")}${pill(r.renders.length, r.renders.length ? "Rendered" : "Not rendered")}</td><td style="text-align:right"><a class="btn" href="#/p/${enc(id)}/r/${enc(r.name)}/${r.renders.length ? "render" : r.approved ? "storyboard" : r.analyzed ? "script" : "upload"}">Open</a></td></tr>`);
  el.innerHTML = draftRows.length + recRows.length
    ? `<div class="card tablecard"><table class="list"><thead><tr><th>Video (newest first)</th><th>Progress</th><th></th></tr></thead><tbody>${[...draftRows, ...recRows].join("")}</tbody></table></div>`
    : `<div class="empty"><h2>No videos yet</h2><p class="sub">Record your screen or upload a recording to get started.</p><a class="btn primary" href="#/p/${enc(id)}/new">＋ New video</a></div>`;
}

// ---------------- the 4-step video flow ----------------
const FLOW = [["upload", "Upload", "Video and analysis"], ["script", "Script", "Choose type, review"], ["storyboard", "Storyboard", "Scenes and screenshots"], ["render", "Render", "Voice and final video"]];
function stepper(id, rec, step, R) {
  const avail = { upload: true, script: !!R?.analyzed, storyboard: !!R?.approved, render: !!R?.approved };
  const done = { upload: !!R?.analyzed, script: !!R?.approved, storyboard: !!R?.approved, render: !!R?.renders?.length };
  return `<div class="stepper">${FLOW.map(([k, t, s], i) => `<a class="st ${k === step ? "on" : ""} ${done[k] ? "done" : ""} ${rec && avail[k] ? "" : k === "upload" && !rec ? "" : "locked"}" ${rec && avail[k] ? `href="#/p/${enc(id)}/r/${enc(rec)}/${k}"` : ""}><span class="n">${done[k] ? "✓" : i + 1}</span><span><b>${t}</b><small>${s}</small></span></a>`).join("")}</div>`;
}

// Step 1 (new video): upload, then prepare and analyze automatically.
async function viewNew(id, draftFile) {
  const P = await api("/projects/" + enc(id));
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id, href: `#/p/${enc(id)}/videos` }, { t: "New video" }]); setNav(id, "videos", P.brand.name);
  root.innerHTML = `<div class="pagehead"><div><h1>New video</h1><p class="sub">Upload a screen recording of your product. We prepare it and analyze it for you.</p></div></div>${stepper(id, null, "upload")}
    <div class="grid g2 twin" id="twin"><div class="card"><span class="pill info">Record</span><h2 style="margin-top:8px">Record your screen</h2><p class="sub small">Capture a browser tab or window right here. Your recording is saved as a draft the moment you stop.</p><div id="rec" class="recbox"></div></div>
    <div class="card"><span class="pill soft">Upload</span><h2 style="margin-top:8px">Upload a video</h2><p class="sub small">Already have a screen recording? Drop it here.</p><div class="drop" id="rdrop"><b>Drop a screen recording here</b> or <label>choose a file<input type="file" id="rfile" accept="video/*" hidden></label><br><small>MP4, MOV or WebM. It is converted to a steady 30 fps MP4 first.</small></div></div></div>
    <div class="card" id="rstat" hidden><div class="row spread" style="margin-top:16px"><b id="rlabel">Uploading…</b><span class="sub tight small" id="rpct"></span></div><div class="progress"><i id="rbar"></i></div>${activity()}</div>`;
  // begin(): starts the preparation job for this video (upload a file, or turn a saved draft into a video).
  const go = async (rec, begin) => {
    if (!rec) return;
    if (P.recordings.some((r) => r.name.toLowerCase() === rec.toLowerCase()) && !confirm(`A video named "${rec}" already exists in this project. Replace it?`)) return;
    $("#twin").hidden = true; $("#rstat").hidden = false;
    const label = $("#rlabel"), bar = $("#rbar"), act = $(".activity");
    try {
      const job = await begin((p) => { bar.style.width = p + "%"; $("#rpct").textContent = p + "%"; });
      label.textContent = "Preparing the video…"; $("#rpct").textContent = ""; bar.style.width = "40%";
      const done = await waitJob(job, act);
      const name = (done.result && done.result.rec) || rec;
      label.textContent = "Analyzing the video…"; bar.style.width = "70%";
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(name)}/analyze`), act);
      bar.style.width = "100%";
      location.hash = `#/p/${enc(id)}/r/${enc(name)}/script`;
    } catch (e) { toast(e.message, true); $("#twin").hidden = false; $("#rstat").hidden = true; }
  };
  const useDraft = (d, name, trim) => go(name, () => post(`/projects/${enc(id)}/drafts/${enc(d.file)}/use`, { name, start: trim.start, end: trim.end }));
  const upFile = (file) => file && go(file.name.replace(/\.[^.]+$/, ""), (prog) => upload(`/api/projects/${enc(id)}/recordings/${enc(file.name)}`, file, prog));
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
  if (!FLOW.some(([k]) => k === step)) step = "upload";
  setCrumbs([{ t: "Projects", href: "#/" }, { t: P.brand.name || id, href: `#/p/${enc(id)}/videos` }, { t: rec }]); setNav(id, "videos", P.brand.name);
  root.innerHTML = `<div class="pagehead"><div><h1>${esc(rec)}</h1><p class="sub">${esc(P.brand.name || id)}</p></div></div>${stepper(id, rec, step, R)}<div id="pane"></div>`;
  ({ upload: stepUpload, script: stepScript, storyboard: stepStoryboard, render: stepRender }[step])(id, rec, P, R, $("#pane"));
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
    const v = ["cx", "cy", "cw2", "ch"].map((k) => Math.round(Number($("#" + k).value) / 2) * 2);
    if (v[0] < 0 || v[1] < 0 || v[2] < 100 || v[3] < 100 || v[0] + v[2] > W || v[1] + v[3] > H) return toast("The crop must be inside the video.", true);
    await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { crop: v, crop_source: "manual" });
    toast("Crop saved.");
  };
  $("#an").onclick = async (ev) => {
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
  return sb ? scriptReview(id, rec, sb, el) : scriptChooser(id, rec, el);
}

function scriptChooser(id, rec, el) {
  const types = { marketing_demo: ["Marketing demo", "Lead with the outcome. 3 to 5 key moments, ends with a call to action. About 30 to 90 seconds.", 45], tutorial: ["Tutorial", "Walk through the steps in order so a new user can follow along. About 2 to 5 minutes.", 150] };
  let type = "";
  el.innerHTML = `<div class="card"><h2>What kind of video is this?</h2><p class="sub">This decides how the script is written. You can't change it later without starting a new video.</p>
    <div class="choices">${Object.entries(types).map(([k, [t, d]]) => `<label class="choice" data-k="${k}"><input type="radio" name="vt" value="${k}"><b>${t}</b><span>${d}</span></label>`).join("")}</div>
    <div class="grid g2" style="margin-top:20px"><div><label>Target length (seconds)</label><input type="number" id="s-len" value="45" min="20" max="300"></div><div><label>Tone</label><input type="text" id="s-tone" value="confident, clear, friendly"></div></div>
    <div class="row" style="margin-top:20px"><button class="primary" id="s-gen" disabled>Write the script</button><span class="sub tight small">You will be able to review it and request up to two changes.</span></div>${activity()}</div>`;
  $$(".choice", el).forEach((c) => (c.onclick = () => {
    type = c.dataset.k; $$(".choice", el).forEach((x) => x.classList.toggle("on", x === c)); $("#s-len").value = types[type][2]; $("#s-gen").disabled = false;
  }));
  $("#s-gen").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Writing the script…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { type, targetSeconds: Number($("#s-len").value), tone: $("#s-tone").value }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
}

const sceneLabel = (s, sb) => (s.kind === "intro" ? "Opening" : s.kind === "outro" ? "Closing" : s.title || s.id);
function scriptReview(id, rec, sb, el) {
  const max = sb.maxAttempts || 3, used = sb.attempts || 1, left = Math.max(0, max - used), words = sb.scenes.reduce((n, s) => n + s.narration.trim().split(/\s+/).length, 0);
  const typeName = (sb.options && sb.options.type) === "tutorial" ? "Tutorial" : "Marketing demo";
  el.innerHTML = `<div class="grid g21" style="align-items:start">
    <div class="card"><div class="row spread" style="margin-bottom:12px"><div><h2 style="margin:0">Your script</h2><div class="sub tight small">${typeName} · about ${Math.round(words / 2.5 + sb.scenes.length * 0.35)} seconds · ${sb.scenes.length} scenes</div></div>${sb.approved ? '<span class="pill ok">✓ Approved</span>' : '<span class="pill warn">Awaiting your approval</span>'}</div>
      <div class="scriptbox" tabindex="0" aria-label="Script (read only)">${sb.scenes.map((s) => `<span class="tag">${esc(sceneLabel(s, sb))}</span><p>${esc(s.narration)}</p>`).join("")}</div>
      <p class="sub tight small" style="margin-top:10px">The script can't be edited directly, because every line is timed to match your footage. To change something, describe it on the right and we will rewrite it.</p>
      ${(sb.flags || []).length ? `<div class="note warn" style="margin-top:14px"><b>Please check</b><ul class="notes" style="margin:6px 0 0">${sb.flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>` : ""}</div>
    <div>
      <div class="card"><div class="row spread"><h2 style="margin:0">Request changes</h2><div class="meter" title="${left} of ${max - 1} changes left">${Array.from({ length: max - 1 }, (_, i) => `<i class="${i < left ? "" : "off"}"></i>`).join("")}</div></div>
        <p class="sub small" style="margin:6px 0 12px">${left > 0 ? `You have <b>${left}</b> of ${max - 1} change request${left === 1 ? "" : "s"} left.` : "You have used both change requests. Approve the script to continue."}</p>
        ${sb.lastRequest ? `<div class="quote" style="margin-bottom:12px"><b>Last request:</b> ${esc(sb.lastRequest)}</div>` : ""}
        <textarea id="fb" rows="6" placeholder="For example: Make the opening shorter, mention certificates, and skip the filter step." ${left ? "" : "disabled"}></textarea>
        <div style="margin-top:12px"><button id="regen" ${left ? "" : "disabled"}>Rewrite the script</button></div>${activity()}</div>
      <div class="card"><h2>Happy with it?</h2><p class="sub small">Approving locks the script. Next you will see every scene with a screenshot.</p><button class="primary" id="ok" style="width:100%;justify-content:center">${sb.approved ? "Continue to storyboard →" : "Approve script →"}</button></div>
    </div></div>`;
  $("#regen").onclick = async (ev) => {
    const feedback = $("#fb").value.trim();
    if (!feedback) return toast("Describe what you want changed first.", true);
    if (!confirm(`This uses one of your ${max - 1} change requests (${left} left). Rewrite the script?`)) return;
    const btn = ev.currentTarget; busy(btn, true, "Rewriting…");
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { feedback }), $(".activity", el)); reopen(id, rec, "script"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
  $("#ok").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Approving…");
    try { if (!sb.approved) await post(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard/approve`); reopen(id, rec, "storyboard"); }
    catch (e) { toast(e.message, true); busy(btn, false); }
  };
}

// Step 3: every scene, topic by topic, with a screenshot of the footage it uses.
async function stepStoryboard(id, rec, P, R, el) {
  if (!R.approved) { el.innerHTML = `<div class="empty">Approve the script first.<br><br><a class="btn primary" href="#/p/${enc(id)}/r/${enc(rec)}/script">Go to script</a></div>`; return; }
  const sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`);
  const b = P.brand, logo = b.logo ? media(`/files/${enc(id)}/${b.logo}`) : "";
  const fmt = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const shot = (s, i) => {
    if (s.kind === "step" && s.source_range_ms) {
      const t = ((s.source_range_ms[0] + s.source_range_ms[1]) / 2000).toFixed(1);
      return `<div class="shot"><img loading="lazy" alt="Screenshot of ${esc(s.title || "scene")}" src="${media(`/api/projects/${enc(id)}/recordings/${enc(rec)}/frame?t=${t}&crop=1&w=720`)}"><span class="num">${i + 1}</span></div>`;
    }
    const title = s.kind === "intro" ? sb.headline : s.title || "Book a demo";
    return `<div class="shot card"><span class="num">${i + 1}</span>${logo ? `<img src="${logo}" alt="">` : `<div class="t" style="font-size:26px">${esc(b.name || id)}</div>`}<div class="t">${esc(title)}</div></div>`;
  };
  el.innerHTML = `<div class="card row spread"><div><h2 style="margin:0">Storyboard</h2><p class="sub tight small">${sb.scenes.length} scenes in order. Each shows the part of your recording it uses and what is said over it.</p></div><div class="row"><a class="btn" href="#/p/${enc(id)}/r/${enc(rec)}/script">← Back to script</a><button class="primary" id="next">Continue to render →</button></div></div>
    <div class="scenes">${sb.scenes.map((s, i) => `<article class="scene">${shot(s, i)}<div class="body"><div class="meta"><span class="badge ${s.kind}">${s.kind === "step" ? "Scene" : s.kind === "intro" ? "Opening" : "Closing"}</span>${s.source_range_ms ? `<span class="pill">${fmt(s.source_range_ms[0])}–${fmt(s.source_range_ms[1])} of footage</span>` : ""}${s.grounded ? "" : '<span class="pill warn">Check this line</span>'}</div><h3>${esc(sceneLabel(s, sb))}</h3><p class="say">${esc(s.narration)}</p></div></article>`).join("")}</div>`;
  $("#next").onclick = () => reopen(id, rec, "render");
}

// Step 4: voice, movement, render, watch and download.
async function stepRender(id, rec, P, R, el) {
  if (!R.approved) { el.innerHTML = `<div class="empty">Approve the script first.<br><br><a class="btn primary" href="#/p/${enc(id)}/r/${enc(rec)}/script">Go to script</a></div>`; return; }
  const voices = await api("/voices");
  const sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`);
  const saved = (localStorage.getItem("voice") || "voice:shubh").replace(/^sarvam:/, "voice:");
  const zoomSaved = (R.settings && R.settings.zoom) || "off";
  const bgSaved = (R.settings && R.settings.background) || { mode: "brand" };
  const vcard = (v) => `<label class="vcard ${v.recommended ? "rec" : ""}"><input type="radio" name="voice" value="${v.id}" ${v.id === saved ? "checked" : ""}>
    <span class="tick" aria-hidden="true"></span>
    <span class="vbody"><span class="vtop"><b>${esc(v.label)}</b>${v.recommended ? `<span class="pill star">★ Recommended</span>` : ""}${v.gender ? `<span class="pill">${v.gender === "male" ? "Male" : "Female"}</span>` : ""}${v.tone ? `<span class="pill soft">${esc(v.tone)}</span>` : ""}</span>
    <span class="vuse">${v.useCases ? esc(v.useCases) : "Press ▶ to hear this voice."}</span></span>
    <button type="button" class="vplay" data-v="${v.id}" aria-label="Preview ${esc(v.label)}">▶</button></label>`;
  const recd = voices.filter((v) => v.recommended), others = voices.filter((v) => v.profiled && !v.recommended), more = voices.filter((v) => !v.profiled);
  el.innerHTML = `<div class="split"><div class="split-main"><div class="card"><h2>Voice</h2><p class="sub">Pick who narrates your video. Press ▶ to hear a voice reading your first line.</p>
    <h3 class="vh">Recommended for product demos</h3><div class="vlist">${recd.map(vcard).join("")}</div>
    <h3 class="vh">Other voices</h3><div class="vlist">${others.map(vcard).join("")}</div>
    <details class="more"><summary>${more.length} more voices</summary><div class="vlist">${more.map(vcard).join("")}</div></details></div>
    <div class="card"><h2>Look of the video</h2><div class="grid g3">
    <div><label>Background</label><select id="bgm"><option value="brand">Brand gradient (default)</option><option value="solid">Solid colour</option><option value="image">My own image</option></select>
      <div id="bgx" style="margin-top:10px"></div></div>
    <div><label>Screen movement</label><select id="z"><option value="off" ${zoomSaved === "off" ? "selected" : ""}>Fixed screen (no zoom)</option><option value="push" ${zoomSaved === "push" ? "selected" : ""}>Slow push-in</option><option disabled>Follow clicks (coming soon)</option></select></div>
    <div><label>Language</label><select disabled><option>English (India)</option></select></div></div>
    <p class="sub small" style="margin-top:12px">The default background uses your brand colours. Without a brand kit it uses the Demoji palette.</p>
    </div></div>
    <aside class="split-side"><div class="card"><h2>Render</h2><p class="sub small">Rendering usually takes about a minute.</p>
    <button class="primary wide" id="go">Render video</button>${activity()}</div>
    <div id="out"></div></aside></div>`;
  const chosen = () => (el.querySelector('input[name="voice"]:checked') || {}).value || saved;
  el.querySelectorAll(".vplay").forEach((b) => {
    b.onclick = async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      el.querySelector(`input[value="${b.dataset.v}"]`).checked = true; localStorage.setItem("voice", b.dataset.v);
      b.disabled = true; const t = b.textContent; b.innerHTML = '<span class="spin"></span>';
      try {
        const first = sb.scenes.find((s) => s.narration) || { narration: "Hello." };
        const r = await api("/voice-preview", { method: "POST", body: JSON.stringify({ text: first.narration, voice: b.dataset.v }) });
        new Audio(URL.createObjectURL(await r.blob())).play();
      } catch (e) { toast(e.message, true); }
      b.disabled = false; b.textContent = t;
    };
  });
  el.querySelectorAll('input[name="voice"]').forEach((i) => (i.onchange = () => localStorage.setItem("voice", i.value)));
  // Background choice: brand gradient, solid colour or the customer's own image.
  let bgImage = bgSaved.image || "";
  $("#bgm").value = bgSaved.mode;
  const bgDraw = () => {
    const m = $("#bgm").value;
    $("#bgx").innerHTML = m === "solid" ? `<input type="color" id="bgc" value="${esc(bgSaved.color || "#0B1228")}" style="height:40px;width:100%">`
      : m === "image" ? `<input type="file" id="bgf" accept="image/*"><div class="sub small tight" id="bgn">${bgImage ? "Image saved." : "Choose a 16:9 image for best results."}</div>` : "";
  };
  $("#bgm").onchange = bgDraw; bgDraw();
  const showOut = (P2) => {
    const r2 = P2.recordings.find((r) => r.name === rec);
    $("#out").innerHTML = r2.renders.length ? `<div class="card"><h2>Your video</h2>${r2.renders.map((f) => `<div style="margin-bottom:18px"><video controls src="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}?v=${Date.now()}`)}"></video><div class="row spread" style="margin-top:10px"><span class="sub tight small">${esc(f)}</span><a class="btn" download="${esc(id + "-" + rec + "-" + f.replace("draft_", ""))}" href="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}`)}">⬇ Download</a></div></div>`).join("")}</div>` : "";
  };
  showOut(P);
  $("#go").onclick = async (ev) => {
    const btn = ev.currentTarget; busy(btn, true, "Rendering…");
    try {
      const mode = $("#bgm").value, background = { mode };
      if (mode === "solid") background.color = $("#bgc").value;
      if (mode === "image") {
        const f = $("#bgf") && $("#bgf").files[0];
        if (f) bgImage = (await upload(`/api/projects/${enc(id)}/assets/${enc("bg-" + rec + (f.name.match(/\.[^.]+$/) || [".png"])[0])}`, f)).path;
        if (!bgImage) throw new Error("Choose a background image, or pick another background.");
        background.image = bgImage;
      }
      await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { zoom: $("#z").value, background });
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
route();
