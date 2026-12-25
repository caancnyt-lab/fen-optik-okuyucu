import * as store from "./storage.js";
import * as sync from "./sync.js";
import { OPTS, keyCell } from "./grading.js";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const grid = $("key-grid");

  grid.innerHTML = Array.from({ length: 20 }, (_, i) => `
    <div class="krow" data-q="${i}"><b>${i + 1}</b>${OPTS.map((L) => `<button type="button" data-v="${L}">${L}</button>`).join("")}<span class="kmulti"></span></div>`).join("");

  // Değişiklikten sonra Google'a otomatik yedek (bağlantı varsa, sessizce)
  let backupTimer;
  function scheduleBackup() {
    if (!sync.configured() || !store.loadConfig().auto) return;
    const e = ctx.exam;
    clearTimeout(backupTimer);
    backupTimer = setTimeout(() => { if (e.name.trim()) sync.backupExam(e).catch(() => {}); }, 2500);
  }
  const save = () => { store.saveExam(ctx.exam); renderList(); scheduleBackup(); };
  ctx.examChanged = () => { renderList(); scheduleBackup(); };

  function renderList() {
    const list = store.listExams().reverse();
    $("exam-count").textContent = `(${list.length})`;
    $("exam-list").innerHTML = list.map((e) => `
      <div class="ex${e.id === ctx.exam.id ? " on" : ""}" data-id="${e.id}">
        <div class="ex-col">
          <button type="button" class="ex-main" data-act="open">
            <b>${esc(e.name || "Adsız sınav")}</b>
            <small>${esc(e.date)} · ${e.count} soru · ${e.form === "yatay" ? "Yatay" : "Dikey"} form · ${esc(e.classes.join(", ") || "sınıf yok")}</small>
          </button>
          <button type="button" class="ex-n" data-act="results" title="Sonuçları aç">👥 ${store.examResultCount(e)} öğrenci okundu ›</button>
        </div>
        <button type="button" class="ex-btn" data-act="dup" title="Çoğalt" aria-label="Çoğalt">⧉</button>
        <button type="button" class="ex-btn" data-act="del" title="Sil" aria-label="Sil">🗑</button>
      </div>`).join("");
    $("cloud-exam").hidden = !sync.configured();
  }

  function activate(e) {
    ctx.exam = e;
    ctx.setForm(e.form, false);
    render();
  }

  $("exam-list").onclick = (ev) => {
    const b = ev.target.closest("[data-act]"); if (!b) return;
    const id = b.closest(".ex").dataset.id, e = store.listExams().find((x) => x.id === id);
    if (!e) return;
    if (b.dataset.act === "open") activate(store.setActiveExam(id));
    else if (b.dataset.act === "results") { activate(store.setActiveExam(id)); ctx.show("results"); }
    else if (b.dataset.act === "dup") { activate(store.duplicateExam(e)); scheduleBackup(); }
    else if (confirm(`"${e.name || "Adsız sınav"}" sınavı silinsin mi?\nOkunmuş öğrenci kayıtları (Sonuçlar) silinmez.`)) {
      activate(store.deleteExam(id));
      if (sync.configured()) sync.deleteRemoteExam(id).catch(() => {});
    }
  };
  $("btn-new-exam").onclick = () => {
    activate(store.createExam({ form: ctx.form, classes: [...ctx.exam.classes], count: ctx.exam.count }));
    $("exam-name").focus();
  };
  const cloudMsg = (t) => { $("exam-cloud-msg").textContent = t; };
  $("btn-exam-restore").onclick = async () => {
    cloudMsg("Google'dan alınıyor…");
    try {
      const r = await sync.restoreExams();
      activate(store.loadExam());
      cloudMsg(`✓ Yedekte ${r.total} sınav var; ${r.added} tanesi eklendi/güncellendi.`);
    } catch (e) { cloudMsg("Geri yükleme başarısız: " + e.message); }
  };
  $("btn-exam-backup").onclick = async () => {
    const list = store.listExams().filter((e) => e.name.trim());
    cloudMsg("Yedekleniyor…");
    try {
      for (const e of list) await sync.backupExam(e);
      cloudMsg(`✓ ${list.length} sınav Google E-Tablolar'a yedeklendi (Sinavlar sekmesi).`);
    } catch (e) { cloudMsg("Yedekleme başarısız: " + e.message); }
  };

  function render() {
    const e = ctx.exam;
    $("exam-name").value = e.name;
    renderChips();
    grid.style.setProperty("--rows", e.count === 15 ? 8 : 10);
    $("exam-date").value = e.date;
    document.querySelectorAll("[data-count]").forEach((b) => b.classList.toggle("on", Number(b.dataset.count) === e.count));
    $("count-hint").textContent = e.count === 15 ? "15 soruda 16–20. sorular değerlendirme dışıdır." : "";
    grid.querySelectorAll(".krow").forEach((row) => {
      const i = Number(row.dataset.q);
      row.classList.toggle("off", i >= e.count);
      row.querySelectorAll("button").forEach((b) => b.classList.toggle("on", String(e.key[i] || "").includes(b.dataset.v)));
      const tag = row.querySelector(".kmulti"), cell = String(e.key[i] || "");
      tag.textContent = cell.length > 1 ? cell : "";
    });
    const filled = e.key.slice(0, e.count).filter(Boolean).length;
    $("key-progress").textContent = `(${filled}/${e.count} girildi)`;
    renderList();
  }

  $("exam-name").oninput = (ev) => { ctx.exam.name = ev.target.value; save(); };
  function renderChips() {
    const list = store.classList();
    const all = [...list, ...ctx.exam.classes.filter((c) => !list.includes(c))];
    $("class-chips").innerHTML = all.map((c) => `<button type="button" class="chip${ctx.exam.classes.includes(c) ? " on" : ""}" data-c="${c}" aria-pressed="${ctx.exam.classes.includes(c)}">${ctx.exam.classes.includes(c) ? "☑" : "☐"} ${c}</button>`).join("");
  }
  $("class-chips").onclick = (ev) => {
    const b = ev.target.closest("[data-c]"); if (!b) return;
    const s = new Set(ctx.exam.classes);
    s.has(b.dataset.c) ? s.delete(b.dataset.c) : s.add(b.dataset.c);
    ctx.exam.classes = [...s].sort((a, z) => a.localeCompare(z, "tr"));
    ctx.exam.className = ctx.exam.classes.join(", ");
    save(); renderChips();
  };
  $("exam-date").oninput = (ev) => { ctx.exam.date = ev.target.value; save(); };
  document.querySelectorAll("[data-count]").forEach((b) => (b.onclick = () => { ctx.exam.count = Number(b.dataset.count); save(); render(); }));
  grid.onclick = (ev) => {
    const b = ev.target.closest("button[data-v]");
    if (!b) return;
    const i = Number(b.closest(".krow").dataset.q), L = b.dataset.v;
    const cur = new Set(String(ctx.exam.key[i] || ""));
    cur.has(L) ? cur.delete(L) : cur.add(L);
    ctx.exam.key[i] = keyCell([...cur].join(""));
    save(); render();
  };
  $("btn-clear-key").onclick = () => { if (confirm("Cevap anahtarı temizlensin mi?")) { ctx.exam.key = Array(20).fill(""); save(); render(); } };
  $("btn-scan-key").onclick = () => ctx.startScan("key");

  ctx.refreshExam = render;
  render();
  return { onShow: render };
}
