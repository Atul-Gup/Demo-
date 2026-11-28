/* DemoForge local UI. No framework, no build step. */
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
  for (;;) {
    const j = await api("/jobs/" + job.id);
    if (panel) { panel.hidden = false; panel.classList.toggle("err", j.status === "error"); panel.textContent = [j.title + " — " + j.status, ...j.log, j.error ? "ERROR: " + j.error : ""].filter(Boolean).join("\n"); panel.scrollTop = panel.scrollHeight; }
    if (j.status === "done") return j;
    if (j.status === "error") throw new Error(j.error);
    await sleep(1000);
  }
}
const activity = () => '<div class="activity" hidden></div>';

function toast(msg, bad) { alert((bad ? "Problem: " : "") + msg); }

const root = $("#app");
const crumbs = $("#crumbs");

// ---------------- router ----------------
window.addEventListener("hashchange", route);
async function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  try {
    if (!parts.length) return await viewProjects();
    if (parts[0] === "p" && parts[1] && parts[2] === "r" && parts[3]) return await viewRecording(parts[1], parts[3], parts[4] || "crop");
    if (parts[0] === "p" && parts[1]) return await viewProject(parts[1], parts[2] || "brand");
  } catch (e) {
    if (e.message === "LOGIN") return viewLogin();
    root.innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(e.message)}</p></div>`;
  }
}
function viewLogin() {
  setCrumbs("");
  root.innerHTML = `<div class="card" style="max-width:380px;margin:60px auto"><h2>Sign in</h2><p class="sub">Enter the access password.</p>
    <input type="password" id="pw" placeholder="Password" autofocus autocomplete="current-password">
    <label style="display:flex;gap:6px;align-items:center;margin-top:8px;font-weight:400"><input type="checkbox" id="showpw"> Show password</label><div style="margin-top:12px"><button class="btn primary" id="go">Sign in</button></div><p class="sub" id="lerr" style="color:#b00"></p></div>`;
  const go = async () => {
    try { const r = await post("/login", { password: $("#pw").value }); localStorage.setItem("df_token", r.token || ""); route(); }
    catch (e) { $("#lerr").textContent = e.message; }
  };
  $("#showpw").onchange = (e) => ($("#pw").type = e.target.checked ? "text" : "password");
  $("#go").onclick = go;
  $("#pw").onkeydown = (e) => e.key === "Enter" && go();
}
const setCrumbs = (html) => (crumbs.innerHTML = html);

// ---------------- projects ----------------
async function viewProjects() {
  setCrumbs("");
  const list = await api("/projects");
  root.innerHTML = `
    <h1>Projects</h1><p class="sub">One project per product. It holds the brand kit, knowledge and recordings.</p>
    <div class="card row"><input id="pname" type="text" placeholder="New project name, e.g. Acme" style="max-width:320px"><button class="primary" id="pcreate">Create project</button></div>
    <div class="projects">${list.map((p) => `<a class="proj" href="#/p/${enc(p.id)}${p.recordings ? "/recordings" : ""}"><div class="logo">${p.logo ? `<img src="${media(p.logo)}">` : '<span style="color:#aaa">No logo yet</span>'}</div><div class="meta"><b>${esc(p.name)}</b><br><span class="sub" style="margin:0">${p.recordings} recording${p.recordings === 1 ? "" : "s"}</span></div></a>`).join("") || '<div class="empty">No projects yet.</div>'}</div>`;
  $("#pcreate").onclick = async () => {
    const name = $("#pname").value.trim();
    if (!name) return;
    try { await post("/projects", { name }); location.hash = "#/p/" + enc(name); } catch (e) { toast(e.message, true); }
  };
}

// ---------------- project workspace ----------------
async function viewProject(id, tab) {
  setCrumbs(`<a href="#/">Projects</a> / <b>${esc(id)}</b>`);
  const P = await api("/projects/" + enc(id));
  const tabs = [["brand", "1. Brand kit"], ["knowledge", "2. Knowledge"], ["recordings", "3. Recordings"]];
  root.innerHTML = `<h1>${esc(P.brand.name || id)}</h1><p class="sub">${esc(P.brand.tagline || "Start with your brand kit and product knowledge, then add a recording. Steps 1 and 2 are optional.")}</p>
    <div class="tabs">${tabs.map(([k, l]) => `<div class="tab ${k === tab ? "on" : ""}" data-t="${k}">${l}</div>`).join("")}</div><div id="pane"></div>`;
  $$(".tab").forEach((t) => (t.onclick = () => (location.hash = `#/p/${enc(id)}/${t.dataset.t}`)));
  ({ recordings: paneRecordings, brand: paneBrand, knowledge: paneKnowledge }[tab] || paneRecordings)(id, P, $("#pane"));
}

function paneBrand(id, P, el) {
  const b = P.brand, c = b.colors || {};
  const colorField = (k, l) => `<div><label>${l}</label><input type="color" data-c="${k}" value="${c[k] || "#000000"}"></div>`;
  el.innerHTML = `<div class="card"><h2>Brand kit</h2><p class="sub">Optional. Without a logo we show your brand name on the opening card, and without a font we use a standard one.</p>
    <div class="grid g3"><div><label>Brand name</label><input type="text" id="b-name" value="${esc(b.name)}"></div>
    <div><label>Tagline</label><input type="text" id="b-tag" value="${esc(b.tagline)}"></div>
    <div><label>Website</label><input type="text" id="b-web" value="${esc(b.website)}" placeholder="https://"></div></div>
    <h3 style="margin-top:18px">Colors</h3><div class="grid g4">${colorField("primary", "Primary (text, frames)")}${colorField("secondary", "Secondary")}${colorField("background", "Card background")}${colorField("accent", "Accent (glow, highlights)")}</div>
    <div class="grid g2" style="margin-top:18px">
      <div><h3>Logo</h3>${b.logo ? `<img src="${media(`/files/${enc(id)}/${b.logo}`)}" style="max-height:70px;background:#fff;border:1px solid var(--line);border-radius:8px;padding:8px"><br>` : ""}<input type="file" id="b-logo" accept="image/*" style="margin-top:8px"></div>
      <div><h3>Font</h3><label>Font name</label><input type="text" id="b-font" value="${esc(b.font)}" placeholder="e.g. Poppins"><label style="margin-top:8px">Font file (.ttf)</label><input type="file" id="b-fontfile" accept=".ttf,.otf"><div class="sub" style="margin:6px 0 0;font-size:13px">${b.fontFile ? "Using: " + esc(b.fontFile) : "No font file yet. Titles and captions use a standard bold font."}</div></div>
    </div>
    <div class="row" style="margin-top:18px"><button class="primary" id="b-save">Save and continue →</button><button id="b-skip">Skip for now</button><span id="b-msg" class="sub" style="margin:0"></span></div></div>`;
  $("#b-skip").onclick = () => (location.hash = `#/p/${enc(id)}/knowledge`);
  $("#b-save").onclick = async () => {
    const colors = {};
    $$("[data-c]", el).forEach((i) => (colors[i.dataset.c] = i.value));
    const patch = { name: $("#b-name").value, tagline: $("#b-tag").value, website: $("#b-web").value, font: $("#b-font").value, colors };
    try {
      const lf = $("#b-logo").files[0];
      if (lf) { const r = await upload(`/api/projects/${enc(id)}/assets/${enc("logo" + (lf.name.match(/\.[^.]+$/) || [""])[0])}`, lf); patch.logo = r.path; }
      const ff = $("#b-fontfile").files[0];
      if (ff) { const r = await upload(`/api/projects/${enc(id)}/assets/${enc(ff.name)}`, ff); patch.fontFile = r.path; }
      await put(`/projects/${enc(id)}/brand`, patch);
      $("#b-msg").textContent = "Saved.";
      location.hash = `#/p/${enc(id)}/knowledge`;
    } catch (e) { toast(e.message, true); }
  };
}

function paneKnowledge(id, P, el) {
  const s = P.sources || {};
  el.innerHTML = `<div class="card"><h2>Product knowledge</h2><p class="sub">Optional. The script may only claim what is in these sources or visible on screen. Add any mix of files, links and notes. With nothing here, the script is based on the recording alone.</p>
    <div class="drop" id="kdrop">Drop files here or <label style="display:inline;color:var(--accent);cursor:pointer">choose files<input type="file" id="kfiles" multiple hidden></label><br><small>Text, Markdown, PowerPoint, Word, PDF, images</small></div>
    <div id="klist" style="margin-top:12px">${P.knowledge.map((k) => `<div class="row spread" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(k.name)} <span class="chip">${Math.round(k.size / 1024)} KB</span></span><button data-del="${esc(k.name)}">Remove</button></div>`).join("") || '<div class="sub">No files yet.</div>'}</div>
    <div class="grid g2" style="margin-top:18px"><div><label>Website links (one per line)</label><textarea id="k-urls" rows="4" placeholder="https://yourproduct.com">${esc((s.urls || []).join("\n"))}</textarea></div>
    <div><label>Notes: tone, words to use or avoid, rules (one per line)</label><textarea id="k-notes" rows="4">${esc((s.notes || []).join("\n"))}</textarea></div></div>
    <div class="row" style="margin-top:14px"><button id="k-save">Save and read sources</button><a class="btn primary" href="#/p/${enc(id)}/recordings">Continue to recordings →</a></div>${activity()}</div>`;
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
  $("#k-save").onclick = async () => {
    const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean);
    try {
      await put(`/projects/${enc(id)}/sources`, { urls: lines($("#k-urls").value), notes: lines($("#k-notes").value) });
      await waitJob(await post(`/projects/${enc(id)}/knowledge/compile`), $(".activity", el));
    } catch (e) { toast(e.message, true); }
  };
}

function paneRecordings(id, P, el) {
  const chip = (ok, t) => `<span class="chip ${ok ? "ok" : ""}">${t}</span>`;
  el.innerHTML = `<div class="card"><h2>Add a recording</h2><div class="drop" id="rdrop">Drop a screen recording here or <label style="display:inline;color:var(--accent);cursor:pointer">choose a file<input type="file" id="rfile" accept="video/*" hidden></label><br><small>MP4, MOV or WebM. It is converted to a steady 30 fps MP4 first.</small></div><div id="rprog" class="sub"></div>${activity()}</div>
    <h2>Recordings</h2>${P.recordings.map((r) => `<div class="card row spread"><div><b>${esc(r.name)}</b><br>${chip(r.analyzed, "Analyzed")}${chip(r.hasScript, "Script")}${chip(r.approved, "Approved")}${chip(r.renders.length, r.renders.length ? "Rendered" : "Not rendered")}</div><a class="btn primary" href="#/p/${enc(id)}/r/${enc(r.name)}">Open</a></div>`).join("") || '<div class="empty">No recordings yet.</div>'}`;
  const go = async (file) => {
    if (!file) return;
    const prog = $("#rprog");
    try {
      const job = await upload(`/api/projects/${enc(id)}/recordings/${enc(file.name)}`, file, (p) => (prog.textContent = `Uploading ${p}%`));
      prog.textContent = "Preparing the video…";
      await waitJob(job, $(".activity", el));
      viewProject(id, "recordings");
    } catch (e) { toast(e.message, true); }
  };
  $("#rfile").onchange = (e) => go(e.target.files[0]);
  const d = $("#rdrop");
  d.ondragover = (e) => { e.preventDefault(); d.classList.add("over"); };
  d.ondragleave = () => d.classList.remove("over");
  d.ondrop = (e) => { e.preventDefault(); d.classList.remove("over"); go(e.dataTransfer.files[0]); };
}

// ---------------- recording workspace ----------------
async function viewRecording(id, rec, step) {
  setCrumbs(`<a href="#/">Projects</a> / <a href="#/p/${enc(id)}/recordings">${esc(id)}</a> / <b>${esc(rec)}</b>`);
  const P = await api("/projects/" + enc(id));
  const R = P.recordings.find((r) => r.name === rec);
  if (!R) throw new Error("Recording not found");
  const steps = [["crop", "1. Prepare", "Crop to the product", R.analyzed], ["script", "2. Script", "Write and review", R.approved], ["render", "3. Voice and video", "Pick voice, render", R.renders.length > 0]];
  root.innerHTML = `<h1>${esc(rec)}</h1><p class="sub">Brand: ${esc(P.brand.name || id)}</p>
    <div class="steps">${steps.map(([k, t, s, done]) => `<div class="step ${k === step ? "on" : ""} ${done ? "done" : ""}" data-s="${k}"><b>${t}</b><small>${s}</small></div>`).join("")}</div><div id="pane"></div>`;
  $$(".step").forEach((s) => (s.onclick = () => (location.hash = `#/p/${enc(id)}/r/${enc(rec)}/${s.dataset.s}`)));
  ({ crop: stepCrop, script: stepScript, render: stepRender }[step] || stepCrop)(id, rec, P, R, $("#pane"));
}
const reopen = (id, rec, step) => { if (location.hash === `#/p/${enc(id)}/r/${enc(rec)}/${step}`) route(); else location.hash = `#/p/${enc(id)}/r/${enc(rec)}/${step}`; };

async function stepCrop(id, rec, P, R, el) {
  const info = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/info`);
  const W = info.width, H = info.height, set = R.settings || {};
  const crop = set.crop || [0, 0, W, H];
  el.innerHTML = `<div class="card"><div class="row spread"><div><h2>Crop to the product</h2><p class="sub" style="margin:0">Only the highlighted area is used. Browser tabs, bookmarks, taskbars and recorder widgets should stay outside it.</p></div>
    <button class="primary" id="an">${R.analyzed ? "Analyze again" : "Analyze recording"}</button></div>${activity()}</div>
    <div class="card"><div class="grid g2" style="grid-template-columns:2fr 1fr"><div><div class="crop-wrap" id="cw"><img id="cimg" alt="frame"><div class="crop-box" id="cbox"></div></div>
    <div style="margin-top:8px"><label>Preview frame: <span id="tlab">5</span>s</label><input type="range" id="t" min="0" max="${Math.max(1, Math.floor(info.duration - 1))}" value="${Math.min(5, Math.floor(info.duration / 3))}" style="width:100%"></div></div>
    <div><div class="grid g2"><div><label>X</label><input type="number" id="cx" value="${crop[0]}"></div><div><label>Y</label><input type="number" id="cy" value="${crop[1]}"></div><div><label>Width</label><input type="number" id="cw2" value="${crop[2]}"></div><div><label>Height</label><input type="number" id="ch" value="${crop[3]}"></div></div>
    <p class="sub" style="font-size:13px;margin:8px 0">Source: ${W}×${H}. ${set.crop_source === "auto" ? '<span class="chip ok">auto-detected</span>' : set.crop_source === "manual" ? '<span class="chip">set by you</span>' : '<span class="chip warn">not detected yet</span>'}</p>
    <div class="row"><button class="primary" id="csave">Save crop</button><button id="cfull">Full frame</button></div>
    ${(set.crop_notes || []).length ? `<ul class="notes">${set.crop_notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</div></div></div>
    <div class="row spread"><span></span><button class="primary" id="next" ${R.analyzed ? "" : "disabled"}>Continue to script →</button></div>`;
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
  $("#an").onclick = async () => {
    $("#an").disabled = true;
    try { await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/analyze`), $(".activity", el)); reopen(id, rec, "crop"); }
    catch (e) { toast(e.message, true); $("#an").disabled = false; }
  };
  $("#next").onclick = () => reopen(id, rec, "script");
}

async function stepScript(id, rec, P, R, el) {
  if (!R.analyzed) { el.innerHTML = `<div class="card empty">Analyze the recording first (step 1).</div>`; return; }
  let sb = null;
  try { sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`); } catch {}
  const o = (sb && sb.options) || { targetSeconds: 45, tone: "confident, clear, friendly", type: "marketing_demo" };
  el.innerHTML = `<div class="card"><h2>Script options</h2><div class="grid g3">
    <div><label>Video type</label><select id="s-type"><option value="marketing_demo" ${o.type === "marketing_demo" ? "selected" : ""}>Marketing demo (30–90 s)</option><option value="tutorial" ${o.type === "tutorial" ? "selected" : ""}>Tutorial (2–5 min)</option></select></div>
    <div><label>Target length (seconds)</label><input type="number" id="s-len" value="${o.targetSeconds}" min="20" max="300"></div>
    <div><label>Tone</label><input type="text" id="s-tone" value="${esc(o.tone)}"></div></div>
    <div class="row" style="margin-top:14px"><button class="primary" id="s-gen">${sb ? "Write a new script" : "Write the script"}</button>${sb ? '<span class="sub" style="margin:0">This replaces the current script and your edits.</span>' : ""}</div>${activity()}</div>
    <div id="sb"></div>`;
  $("#s-gen").onclick = async () => {
    if (sb && !confirm("Replace the current script and your edits?")) return;
    $("#s-gen").disabled = true;
    try {
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/script`, { type: $("#s-type").value, targetSeconds: Number($("#s-len").value), tone: $("#s-tone").value }), $(".activity", el));
      reopen(id, rec, "script");
    } catch (e) { toast(e.message, true); $("#s-gen").disabled = false; }
  };
  if (!sb) { $("#sb").innerHTML = '<div class="card empty">No script yet.</div>'; return; }
  const sceneHtml = (s) => {
    const range = s.source_range_ms ? (s.source_range_ms[1] - s.source_range_ms[0]) / 1000 : null;
    return `<div class="scene" data-id="${s.id}"><div class="head"><span class="badge ${s.kind}">${s.kind}</span><input type="text" class="t" value="${esc(s.title || "")}" placeholder="Scene title">${range ? `<span class="chip">${(s.source_range_ms[0] / 1000).toFixed(0)}–${(s.source_range_ms[1] / 1000).toFixed(0)} s of footage</span>` : ""}${s.grounded ? "" : '<span class="chip warn">check this line</span>'}</div>
    <textarea class="n" rows="2" data-range="${range ?? ""}">${esc(s.narration)}</textarea><div class="fit"></div></div>`;
  };
  $("#sb").innerHTML = `<div class="card"><div class="row spread"><div><h2>Review the script</h2><p class="sub" style="margin:0">Change any word. Nothing is voiced until you approve. ${sb.approved ? '<span class="chip ok">Approved</span>' : '<span class="chip warn">Not approved</span>'}</p></div></div></div>
    ${sb.flags && sb.flags.length ? `<div class="card"><h3>Please check</h3><ul class="notes">${sb.flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>` : ""}
    ${sb.scenes.map(sceneHtml).join("")}
    <div class="card row spread"><div id="tot" class="sub" style="margin:0"></div><div class="row"><button id="s-save">Save edits</button><button class="primary" id="s-ok">Approve script →</button></div></div>`;
  const fit = () => {
    let total = 0;
    $$(".scene").forEach((sc) => {
      const ta = $(".n", sc), words = ta.value.trim().split(/\s+/).filter(Boolean).length, sec = words / 2.5;
      total += sec + 0.35;
      const range = Number(ta.dataset.range), f = $(".fit", sc);
      if (!range) { f.className = "fit"; f.textContent = `${words} words, about ${sec.toFixed(1)} s spoken`; return; }
      const r = sec / range;
      f.className = "fit " + (r > 1.9 ? "bad" : r > 1.3 ? "warn" : "ok");
      f.textContent = `${words} words, about ${sec.toFixed(1)} s spoken, ${range.toFixed(0)} s of footage` + (r > 1.9 ? " — too long: footage would need to be slowed or cut" : r > 1.3 ? " — footage will be extended to match" : "");
      sc.classList.toggle("cut", r > 1.9);
    });
    $("#tot").textContent = `About ${Math.round(total)} s in total (target ${o.targetSeconds} s)`;
  };
  $$(".n").forEach((t) => (t.oninput = fit)); fit();
  const collect = () => $$(".scene").map((s) => ({ id: s.dataset.id, narration: $(".n", s).value, title: $(".t", s).value }));
  $("#s-save").onclick = async () => { const r = await put(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`, { scenes: collect() }); toast(`Saved. ${r.edited.length} scene${r.edited.length === 1 ? "" : "s"} changed.`); reopen(id, rec, "script"); };
  $("#s-ok").onclick = async () => { await put(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`, { scenes: collect() }); reopen(id, rec, "render"); };
}

async function stepRender(id, rec, P, R, el) {
  if (!R.approved) { el.innerHTML = `<div class="card empty">Review and approve the script first (step 2).<br><br><a class="btn primary" href="#/p/${enc(id)}/r/${enc(rec)}/script">Go to script</a></div>`; return; }
  const voices = await api("/voices");
  const sb = await api(`/projects/${enc(id)}/recordings/${enc(rec)}/storyboard`);
  const saved = localStorage.getItem("voice") || "sarvam:shubh";
  const zoomSaved = (R.settings && R.settings.zoom) || "off";
  el.innerHTML = `<div class="card"><h2>Voice and video</h2><div class="grid g3">
    <div><label>Voice</label><select id="v">${voices.map((v) => `<option value="${v.id}" ${v.id === saved ? "selected" : ""}>${esc(v.label)}</option>`).join("")}</select><div class="row" style="margin-top:8px"><button id="vp">▶ Preview</button><span id="vmsg" class="sub" style="margin:0"></span></div></div>
    <div><label>Screen movement</label><select id="z"><option value="off" ${zoomSaved === "off" ? "selected" : ""}>Fixed screen (no zoom)</option><option value="push" ${zoomSaved === "push" ? "selected" : ""}>Slow push-in</option><option disabled>Follow clicks (coming soon)</option></select></div>
    <div><label>Language</label><select disabled><option>English (India)</option></select></div></div>
    <div class="row" style="margin-top:16px"><button class="primary" id="go">Render video</button><span class="sub" style="margin:0">Only lines you changed are voiced again.</span></div>${activity()}</div>
    <div id="out"></div>`;
  $("#vp").onclick = async () => {
    $("#vp").disabled = true; $("#vmsg").textContent = "Generating…";
    try {
      const first = sb.scenes.find((s) => s.narration) || { narration: "Hello." };
      const r = await api("/voice-preview", { method: "POST", body: JSON.stringify({ text: first.narration, voice: $("#v").value }) });
      const a = new Audio(URL.createObjectURL(await r.blob())); a.play(); $("#vmsg").textContent = "";
    } catch (e) { $("#vmsg").textContent = ""; toast(e.message, true); }
    $("#vp").disabled = false;
  };
  $("#v").onchange = () => localStorage.setItem("voice", $("#v").value);
  const showOut = (P2) => {
    const r2 = P2.recordings.find((r) => r.name === rec);
    $("#out").innerHTML = r2.renders.length ? `<div class="card"><h2>Your video</h2>${r2.renders.map((f) => `<div style="margin-bottom:16px"><video controls src="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}?v=${Date.now()}`)}"></video><div class="row spread" style="margin-top:8px"><span class="sub" style="margin:0">${esc(f)}</span><a class="btn" download="${esc(id + "-" + rec + "-" + f.replace("draft_", ""))}" href="${media(`/files/${enc(id)}/output/${enc(rec)}/${enc(f)}`)}">Download</a></div></div>`).join("")}</div>` : "";
  };
  showOut(P);
  $("#go").onclick = async () => {
    $("#go").disabled = true;
    try {
      await put(`/projects/${enc(id)}/recordings/${enc(rec)}/settings`, { zoom: $("#z").value });
      await waitJob(await post(`/projects/${enc(id)}/recordings/${enc(rec)}/render`, { voice: $("#v").value, zoom: $("#z").value }), $(".activity", el));
      showOut(await api("/projects/" + enc(id)));
    } catch (e) { toast(e.message, true); }
    $("#go").disabled = false;
  };
}

// One-click sign-in link: https://<site>/#login=<token>. The token stays in the URL fragment (never sent to a server).
{
  const m = location.hash.match(/^#login=([0-9a-f]{64})$/);
  if (m) { localStorage.setItem("df_token", m[1]); history.replaceState(null, "", location.pathname); }
}
route();
