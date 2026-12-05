// In-browser screen recorder. The moment recording stops, the take is saved to the project as a
// draft, so it is never lost. The customer then trims it and turns it into a video (or discards it).
// Uses helpers from app.js ($, esc, toast, upload, api, media, enc), which loads first.
const fmtTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** Review a saved draft: preview, rename, trim, then use or discard. `src` overrides the server URL (used right after recording). */
function draftReview(box, id, d, onUse, src) {
  const url = src || media(`/files/${enc(id)}/drafts/${enc(d.file)}`);
  const total = d.total || 0;
  box.innerHTML = `<div class="recreview"><div class="pill ok" style="margin-bottom:10px">✓ Saved as a draft. Drafts are kept for 7 days.</div><video controls src="${url}"></video>
    <div class="grid g3" style="margin-top:12px"><div><label>Video name</label><input type="text" id="rname" value="${esc(d.name)}"></div>
    <div><label>Start at (seconds)</label><input type="number" id="rs" min="0" step="0.1" value="${d.start ?? 0}"></div>
    <div><label>End at (seconds)</label><input type="number" id="re" min="1" step="0.1" value="${d.end ?? total ?? ""}"></div></div>
    <p class="sub small tight">${total ? `Total length ${fmtTime(total)}. ` : ""}Start and end skip the time spent on this page. Change them if needed.</p>
    <div class="row" style="margin-top:12px"><button class="primary" id="ruse">Use this recording</button><a class="btn" href="#/p/${enc(id)}/videos">Keep as draft and leave</a><button id="rdel" class="link">Discard</button></div></div>`;
  $("#ruse", box).onclick = () => {
    const nEl = $("#rname", box), sEl = $("#rs", box), eEl = $("#re", box);
    const name = nEl.value.trim().replace(/[^\w .\-()]+/g, " ").replace(/\s+/g, " ").trim();
    const sv = sEl.value.trim(), ev = eEl.value.trim(), a = Number(sv), b = Number(ev);
    const sMsg = sv === "" ? "Enter a start time in seconds, or 0 to start at the beginning." : !Number.isFinite(a) ? "The start time must be a number." : a < 0 ? "The start time can't be negative." : total && a >= total ? `The start must be before the end of the recording (${fmtTime(total)}).` : "";
    const eMsg = ev === "" ? "Enter an end time in seconds." : !Number.isFinite(b) ? "The end time must be a number." : b <= 0 ? "The end time must be more than 0." : !sMsg && b <= a ? "The end time must be after the start time." : total && b > total + 0.5 ? `The end is after the recording finishes (${fmtTime(total)}). Use ${Math.floor(total)} or less.` : "";
    const nMsg = !nEl.value.trim() ? "Enter a name for this video." : !name ? "Use letters or numbers in the name." : name.length > 60 ? "That name is too long. Use 60 characters or fewer." : "";
    if (!check([[nEl, nMsg], [sEl, sMsg], [eEl, eMsg || (!sMsg ? videoLimitMsg(b - a) : "")]])) return;
    onUse(d, name, { start: a, end: b });
  };
  $("#rdel", box).onclick = async () => {
    if (!confirm("Discard this recording? It cannot be recovered.")) return;
    try { await api(`/projects/${enc(id)}/drafts/${enc(d.file)}`, { method: "DELETE" }); } catch (e) { return toast(e.message, true); }
    location.hash = `#/p/${enc(id)}/videos`; if (location.hash === `#/p/${enc(id)}/videos`) route();
  };
}

function recorder(box, id, onUse) {
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder);

  const idle = (note) => {
    box.innerHTML = `<div class="recidle"><button class="primary" id="rstart" ${supported ? "" : "disabled"}><span class="dot"></span> Record your screen</button>
      ${supported && videoLeft !== null ? `<p class="sub small tight"><b>${fmtTime(videoLeft)}</b> of video left ${videoLeftPaid ? "this billing period" : "on your free trial"}. Recording stops by itself at that point.</p>` : ""}
      <p class="sub small tight">${supported ? "Pick the browser tab you want to show, then switch to it. Your voice is not recorded: we add narration later." : "Recording needs Chrome or Edge on a computer. You can still upload a file."}</p>
      ${note ? `<p class="sub small tight" style="color:var(--bad)">${esc(note)}</p>` : ""}</div>`;
    if (supported) $("#rstart", box).onclick = start;
  };

  async function start() {
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 }, cursor: "always" },
        audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "include",
      });
    } catch (e) {
      return idle(e && e.name === "NotAllowedError" ? "Recording was cancelled or not allowed." : "Could not start recording: " + (e && e.message));
    }
    const mime = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const t0 = performance.now(), now = () => (performance.now() - t0) / 1000;

    // Remember when the customer left and came back to this page so we can trim those moments off.
    let hiddenAt = null, backAt = null;
    const vis = () => { if (document.hidden) { if (hiddenAt === null) hiddenAt = now(); } else if (hiddenAt !== null) backAt = now(); };
    document.addEventListener("visibilitychange", vis);
    const oldTitle = document.title;
    const tick = setInterval(() => {
      const t = fmtTime(now()); document.title = "● Rec " + t;
      const el = $("#rtime", box); if (el) el.textContent = t;
      if (videoLeft !== null) { // show what is left, and stop at the limit so a long take is never wasted
        const left = videoLeft - now(), lf = $("#rleft", box);
        if (lf) { lf.textContent = left > 0 ? fmtTime(left) + " left" : "limit reached"; lf.style.color = left <= 15 ? "var(--bad)" : ""; }
        if (left <= -10 && rec.state !== "inactive") rec.stop();
      }
    }, 500);

    rec.onstop = async () => {
      clearInterval(tick); document.removeEventListener("visibilitychange", vis); document.title = oldTitle;
      stream.getTracks().forEach((t) => t.stop());
      const total = Math.round(now() * 10) / 10;
      const s0 = hiddenAt !== null ? Math.min(total - 1, hiddenAt + 1) : 0;
      const e0 = backAt !== null ? Math.max(s0 + 1, backAt - 0.5) : total;
      const blob = new Blob(chunks, { type: mime });
      const d = new Date(), pad = (n) => String(n).padStart(2, "0");
      const name = `Recording ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
      const draft = { file: name + ".webm", name, total, start: Math.round(s0 * 10) / 10, end: Math.round(e0 * 10) / 10 };
      box.innerHTML = `<div class="reclive"><b>Saving your recording…</b><div class="progress"><i id="dbar"></i></div></div>`;
      try {
        await upload(`/api/projects/${enc(id)}/drafts/${enc(draft.file)}?total=${draft.total}&start=${draft.start}&end=${draft.end}`, blob, (p) => { $("#dbar", box).style.width = p + "%"; });
      } catch (e) { toast("Could not save the recording: " + e.message, true); return idle(); }
      draftReview(box, id, draft, onUse, URL.createObjectURL(blob));
    };
    stream.getVideoTracks()[0].onended = () => { if (rec.state !== "inactive") rec.stop(); };
    rec.start(1000);

    box.innerHTML = `<div class="reclive"><span class="dot live"></span><b>Recording</b> <span id="rtime" class="mono">0:00</span>${videoLeft !== null ? ' <span class="sub small">· <span id="rleft" class="mono"></span></span>' : ""}
      <p class="sub small tight">Switch to the tab or window you are showing and walk through your product at a normal pace. Come back here and press Stop when you are done, or use the browser's "Stop sharing" button.</p>
      <button id="rstop" class="primary">Stop recording</button></div>`;
    $("#rstop", box).onclick = () => { if (rec.state !== "inactive") rec.stop(); };
  }

  idle();
}
