// In-browser screen recorder. The browser shows its own picker and "sharing" bar;
// nothing is uploaded until the customer approves the take.
// Uses helpers from app.js ($, esc, toast), which loads first.
function recorder(box, onUse) {
  const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const supported = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia && window.MediaRecorder);

  const idle = (note) => {
    box.innerHTML = `<div class="recidle"><button class="primary" id="rstart" ${supported ? "" : "disabled"}><span class="dot"></span> Record your screen</button>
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
      const t = fmt(now()); document.title = "● Rec " + t;
      const el = $("#rtime", box); if (el) el.textContent = t;
    }, 500);

    rec.onstop = () => {
      clearInterval(tick); document.removeEventListener("visibilitychange", vis); document.title = oldTitle;
      stream.getTracks().forEach((t) => t.stop());
      const total = now();
      const s0 = hiddenAt !== null ? Math.min(total - 1, hiddenAt + 1) : 0;
      const e0 = backAt !== null ? Math.max(s0 + 1, backAt - 0.5) : total;
      review(new Blob(chunks, { type: mime }), Math.round(s0 * 10) / 10, Math.round(e0 * 10) / 10, total);
    };
    stream.getVideoTracks()[0].onended = () => { if (rec.state !== "inactive") rec.stop(); };
    rec.start(1000);

    box.innerHTML = `<div class="reclive"><span class="dot live"></span><b>Recording</b> <span id="rtime" class="mono">0:00</span>
      <p class="sub small tight">Switch to the tab or window you are showing and walk through your product at a normal pace. Come back here and press Stop when you are done, or use the browser's "Stop sharing" button.</p>
      <button id="rstop" class="primary">Stop recording</button></div>`;
    $("#rstop", box).onclick = () => { if (rec.state !== "inactive") rec.stop(); };
  }

  function review(blob, s0, e0, total) {
    const url = URL.createObjectURL(blob);
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    const name = `Recording ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
    box.innerHTML = `<div class="recreview"><video controls src="${url}"></video>
      <div class="grid g3" style="margin-top:12px"><div><label>Video name</label><input type="text" id="rname" value="${esc(name)}"></div>
      <div><label>Start at (seconds)</label><input type="number" id="rs" min="0" step="0.1" value="${s0}"></div>
      <div><label>End at (seconds)</label><input type="number" id="re" min="1" step="0.1" value="${e0}"></div></div>
      <p class="sub small tight">Total length ${fmt(total)}. Start and end are pre-filled to skip the time spent on this page. Change them if needed.</p>
      <div class="row" style="margin-top:12px"><button class="primary" id="ruse">Use this recording</button><button id="rredo">Record again</button></div></div>`;
    $("#rredo", box).onclick = () => { URL.revokeObjectURL(url); idle(); };
    $("#ruse", box).onclick = () => {
      const n = $("#rname", box).value.trim().replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ") || name;
      const a = Number($("#rs", box).value) || 0, b = Number($("#re", box).value) || total;
      if (b <= a) return toast("End time must be after the start time.", true);
      onUse(new File([blob], n + ".webm", { type: blob.type }), { start: a, end: b });
    };
  }

  idle();
}
