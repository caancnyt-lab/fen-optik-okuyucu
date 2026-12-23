import * as store from "./storage.js";
import { loadOpenCV } from "./cv-loader.js";
import * as exam from "./ui-exam.js";
import * as scan from "./ui-scan.js";
import * as review from "./ui-review.js";
import * as results from "./ui-results.js";
import * as analysis from "./ui-analysis.js";
import * as student from "./ui-student.js";
import * as settings from "./ui-settings.js";
import * as profile from "./ui-profile.js";

const $ = (id) => document.getElementById(id);
const pill = $("cv-status");
const setPill = (text, cls) => { pill.textContent = text; pill.className = "pill " + cls; };

async function main() {
  const ctx = { layout: null, exam: store.loadExam(), cvReady: false, purpose: "student" };
  let toastTimer;
  ctx.toast = (msg) => {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    const long = /hata|yok|başarısız|gerekli|dolu/i.test(msg) || msg.length > 40;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), long ? 4000 : 1800);
  };

  try {
    const [yatay, dikey] = await Promise.all(["layout.json", "layout-dikey.json"].map(async (f) => {
      const r = await fetch(f);
      if (!r.ok) throw new Error(f);
      return r.json();
    }));
    ctx.form = ctx.exam.form;
    ctx.layouts = { yatay, dikey };
    ctx.layout = ctx.layouts[ctx.form];
  } catch {
    setPill("layout dosyası okunamadı", "pill-err");
    document.querySelector("main").insertAdjacentHTML("afterbegin",
      '<div class="card warn">layout.json / layout-dikey.json yüklenemedi. Uygulamayı dosyaya çift tıklayarak değil, yerel sunucu (ör. python -m http.server) ile açın.</div>');
    return;
  }

  const syncFormButtons = () => document.querySelectorAll("[data-form]").forEach((b) => {
    const on = b.dataset.form === ctx.form;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
  ctx.setForm = (f, persist = true) => {
    if (!ctx.layouts[f]) f = "dikey";
    ctx.form = f; ctx.layout = ctx.layouts[f]; store.saveForm(f); syncFormButtons();
    if (persist && ctx.exam.form !== f) { ctx.exam.form = f; store.saveExam(ctx.exam); ctx.examChanged?.(); }
  };
  document.querySelectorAll("[data-form]").forEach((b) => b.addEventListener("click", () => ctx.setForm(b.dataset.form)));
  ctx.setForm(ctx.form === "yatay" ? "yatay" : "dikey", false);

  const screens = {};
  const hooks = {};
  let current = "exam";
  ctx.show = (name) => {
    hooks[current]?.onHide?.();
    current = name;
    document.body.dataset.screen = name;
    document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== "screen-" + name));
    document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("on", b.dataset.screen === name));
    hooks[name]?.onShow?.();
  };
  ctx.startScan = (purpose) => { ctx.purpose = purpose; ctx.show("scan"); };

  hooks.exam = exam.init(ctx);
  hooks.scan = scan.init(ctx);
  hooks.review = review.init(ctx);
  hooks.results = results.init(ctx);
  hooks.analysis = analysis.init(ctx);
  hooks.student = student.init(ctx);
  hooks.settings = settings.init(ctx);
  profile.init(ctx);

  document.querySelectorAll("#nav button").forEach((b) => (b.onclick = () => {
    if (b.dataset.screen === "scan") ctx.purpose = "student";
    ctx.show(b.dataset.screen);
  }));
  ctx.show("exam");

  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});

  setPill("OpenCV yükleniyor…", "pill-wait");
  try {
    await loadOpenCV((t) => setPill(t, "pill-wait"));
    ctx.cvReady = true;
    setPill("OpenCV hazır", "pill-ok");
  } catch (e) {
    setPill("OpenCV yüklenemedi", "pill-err");
    ctx.toast(e.message);
  }
}

main();
