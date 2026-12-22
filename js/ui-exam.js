import * as store from "./storage.js";
import { OPTS } from "./grading.js";

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const grid = $("key-grid");

  grid.innerHTML = Array.from({ length: 20 }, (_, i) => `
    <div class="krow" data-q="${i}"><b>${i + 1}</b>${OPTS.map((L) => `<button type="button" data-v="${L}">${L}</button>`).join("")}</div>`).join("");

  const save = () => { store.saveExam(ctx.exam); };

  function render() {
    const e = ctx.exam;
    $("exam-name").value = e.name;
    $("exam-class").value = e.className;
    $("exam-date").value = e.date;
    document.querySelectorAll("[data-count]").forEach((b) => b.classList.toggle("on", Number(b.dataset.count) === e.count));
    $("count-hint").textContent = e.count === 15 ? "15 soruda 16–20. sorular değerlendirme dışıdır." : "";
    grid.querySelectorAll(".krow").forEach((row) => {
      const i = Number(row.dataset.q);
      row.classList.toggle("off", i >= e.count);
      row.querySelectorAll("button").forEach((b) => b.classList.toggle("on", e.key[i] === b.dataset.v));
    });
    const filled = e.key.slice(0, e.count).filter(Boolean).length;
    $("key-progress").textContent = `(${filled}/${e.count} girildi)`;
  }

  $("exam-name").oninput = (ev) => { ctx.exam.name = ev.target.value; save(); };
  $("exam-class").oninput = (ev) => { ctx.exam.className = ev.target.value.trim(); save(); };
  $("exam-date").oninput = (ev) => { ctx.exam.date = ev.target.value; save(); };
  document.querySelectorAll("[data-count]").forEach((b) => (b.onclick = () => { ctx.exam.count = Number(b.dataset.count); save(); render(); }));
  grid.onclick = (ev) => {
    const b = ev.target.closest("button[data-v]");
    if (!b) return;
    const i = Number(b.closest(".krow").dataset.q);
    ctx.exam.key[i] = ctx.exam.key[i] === b.dataset.v ? "" : b.dataset.v;
    save(); render();
  };
  $("btn-clear-key").onclick = () => { if (confirm("Cevap anahtarı temizlensin mi?")) { ctx.exam.key = Array(20).fill(""); save(); render(); } };
  $("btn-scan-key").onclick = () => ctx.startScan("key");

  ctx.refreshExam = render;
  render();
  return { onShow: render };
}
