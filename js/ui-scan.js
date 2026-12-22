import { Camera } from "./camera.js";
import * as omr from "./omr.js";

const STABLE_FRAMES = 3;

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const video = $("video"), overlay = $("overlay"), status = $("scan-status"), fileStatus = $("file-status");
  const cam = new Camera(video);
  let mode = "camera", active = false, timer = null, busy = false, stable = 0, last = null;

  const say = (t, cls = "") => { status.textContent = t; status.className = "status " + cls; };

  function setMode(m) {
    mode = m;
    document.querySelectorAll("[data-mode]").forEach((b) => b.classList.toggle("on", b.dataset.mode === m));
    $("cam-box").hidden = m !== "camera";
    $("file-box").hidden = m !== "file";
    if (m === "camera") startCamera(); else stopCamera();
  }

  async function startCamera() {
    if (!active || mode !== "camera") return;
    say("Kamera açılıyor…");
    try {
      await cam.start();
      $("cam-frame").style.aspectRatio = `${video.videoWidth || 4} / ${video.videoHeight || 3}`;
      stable = 0; last = null;
      say("Formu çerçeveye alın; dört köşe işaretçisi görünsün.");
      schedule();
    } catch (e) { say(e.message, "err"); }
  }

  function stopCamera() { clearTimeout(timer); timer = null; cam.stop(); overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height); }
  const schedule = () => { clearTimeout(timer); timer = setTimeout(tick, 160); };

  function grab(maxW) {
    const s = Math.min(1, maxW / video.videoWidth), c = document.createElement("canvas");
    c.width = Math.round(video.videoWidth * s); c.height = Math.round(video.videoHeight * s);
    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
    return c;
  }

  // Forma uygun hedef çerçevesi (video'ya göre normalize) ve 4 köşe arama kutusu [tl, tr, br, bl]
  function guideRegions() {
    const [W, H] = omr.canvasSize(ctx.layout), va = video.videoWidth / video.videoHeight, a = W / H;
    let gh = 0.88, gw = (gh * a) / va;
    if (gw > 0.9) { gw = 0.9; gh = (gw * va) / a; }
    const x0 = (1 - gw) / 2, y0 = (1 - gh) / 2, x1 = x0 + gw, y1 = y0 + gh;
    const hx = 0.18 * gw, hy = 0.18 * gh; // dar baskılar için geniş/rahat kutular
    const box = (cx, cy) => [Math.max(0, cx - hx), Math.max(0, cy - hy), Math.min(1, cx + hx), Math.min(1, cy + hy)];
    return [box(x0, y0), box(x1, y0), box(x1, y1), box(x0, y1)];
  }

  function drawTargets(regions, found, valid) {
    const w = (overlay.width = video.videoWidth), h = (overlay.height = video.videoHeight), g = overlay.getContext("2d");
    g.clearRect(0, 0, w, h);
    g.lineWidth = Math.max(3, w / 220);
    regions.forEach(([x0, y0, x1, y1], i) => {
      g.strokeStyle = found?.[i] ? "#16a34a" : valid === false && found ? "#f59e0b" : "#ffffff";
      g.setLineDash(found?.[i] ? [] : [10, 8]);
      g.strokeRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
      if (found?.[i]) { g.fillStyle = "rgba(22,163,74,.25)"; g.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h); }
    });
    g.setLineDash([]);
  }

  function tick() {
    if (!active || mode !== "camera" || busy) return;
    if (!ctx.cvReady || !cam.ready) { say(ctx.cvReady ? "Kamera hazırlanıyor…" : "OpenCV yükleniyor, lütfen bekleyin…"); return schedule(); }
    const c = grab(720), scale = c.width / video.videoWidth, src = window.cv.imread(c), regions = guideRegions();
    let det;
    try { det = omr.detectMarkers(src, ctx.layout, { regions }); } finally { src.delete(); }
    const nFound = (det.found || []).filter(Boolean).length;
    if (det.corners) {
      const thr = 0.012 * c.width;
      const moved = last ? Math.max(...det.corners.map((p, i) => Math.hypot(p.x - last[i].x, p.y - last[i].y))) : Infinity;
      stable = moved < thr ? stable + 1 : 1;
      last = det.corners;
      drawTargets(regions, det.found, true);
      if (stable >= STABLE_FRAMES) { say("Okunuyor…", "good"); return capture(regions); }
      say(`4 köşe tamam, sabit tutun… (${stable}/${STABLE_FRAMES})`, "good");
    } else {
      stable = 0; last = null;
      drawTargets(regions, det.found, false);
      say(nFound === 4 ? "Köşeler düzgün dikdörtgen oluşturmuyor; formu düz tutun." : `Köşe kareleri kutulara oturtun (${nFound}/4)`);
    }
    schedule();
  }

  function capture(regions) {
    if (!cam.ready) return;
    busy = true;
    const frame = grab(2400);
    setTimeout(() => {
      const r = runPipeline(frame, regions ? { regions } : {});
      busy = false;
      if (r.error) { say(r.error, "err"); stable = 0; schedule(); } else { finish(r); }
    }, 30);
  }

  function runPipeline(canvas, opts = {}) {
    const src = window.cv.imread(canvas);
    try { return omr.process(src, ctx.layout, opts); } catch (e) { return { error: "Okuma hatası: " + e.message }; } finally { src.delete(); }
  }

  function finish(r) {
    stopCamera();
    ctx.showReview(r, ctx.purpose);
  }

  $("btn-shoot").onclick = () => {
    if (!ctx.cvReady) return say("OpenCV henüz yüklenmedi.", "err");
    if (!cam.ready || busy) return;
    say("Okunuyor…"); capture(null);
  };

  $("file-input").onchange = (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    if (!ctx.cvReady) { fileStatus.textContent = "OpenCV henüz yüklenmedi, biraz bekleyin."; fileStatus.className = "status err"; return; }
    fileStatus.textContent = "Okunuyor…"; fileStatus.className = "status";
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => {
      const s = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      setTimeout(() => {
        const r = runPipeline(c);
        if (r.error) { fileStatus.textContent = r.error; fileStatus.className = "status err"; } else { fileStatus.textContent = ""; ctx.showReview(r, ctx.purpose); }
      }, 30);
    };
    img.onerror = () => { fileStatus.textContent = "Görsel açılamadı."; fileStatus.className = "status err"; };
    img.src = url;
  };

  document.querySelectorAll("[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
  $("btn-cancel-key").onclick = () => { ctx.purpose = "student"; ctx.show("exam"); };

  return {
    onShow() {
      active = true; busy = false;
      $("scan-banner").hidden = ctx.purpose !== "key";
      fileStatus.textContent = "";
      if (mode === "camera") startCamera();
    },
    onHide() { active = false; stopCamera(); },
  };
}
