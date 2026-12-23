import * as store from "./storage.js";
import { configured, studentHistory } from "./sync.js";
import { pad3 } from "./dialogs.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fold = (s) => String(s ?? "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const f1 = (v) => (v === null || v === undefined ? "–" : (Math.round(v * 10) / 10).toString().replace(".", ","));
const sgn = (v) => (v === null || v === undefined ? "–" : (v > 0 ? "+" : "") + (Math.round(v * 10) / 10).toString().replace(".", ","));

// Sınav sırasına göre öğrenci puanı (mavi) ve sınıf ortalaması (kesikli gri) grafiği
export function chartSvg(exams) {
  const W = 340, H = 170, L = 28, R = 10, T = 10, B = 22;
  const n = exams.length;
  const x = (i) => L + (n === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (n - 1));
  const y = (v) => T + (1 - Math.max(0, Math.min(100, v)) / 100) * (H - T - B);
  const grid = [0, 25, 50, 75, 100].map((g) =>
    `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" stroke="#334155" stroke-width="1"/><text x="${L - 4}" y="${y(g) + 4}" fill="#94a3b8" font-size="10" text-anchor="end">${g}</text>`).join("");
  const line = (key, color, dash) => {
    const pts = exams.map((e, i) => (e[key] === null || e[key] === undefined ? null : [x(i), y(e[key])])).filter(Boolean);
    if (!pts.length) return "";
    return `<polyline fill="none" stroke="${color}" stroke-width="2" ${dash ? 'stroke-dasharray="5 4"' : ""} points="${pts.map((p) => p.join(",")).join(" ")}"/>` +
      (dash ? "" : pts.map((p) => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="${color}"/>`).join(""));
  };
  const labels = exams.map((_, i) => (n <= 8 || i % Math.ceil(n / 8) === 0 ? `<text x="${x(i)}" y="${H - 6}" fill="#94a3b8" font-size="10" text-anchor="middle">${i + 1}</text>` : "")).join("");
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Gelişim grafiği">${grid}${line("classAvg", "#94a3b8", true)}${line("percent", "#3b82f6", false)}${labels}</svg>` +
    '<div class="stu-legend"><span class="lg-s">● Öğrenci</span><span class="lg-c">┅ Sınıf ort.</span></div>';
}

export function parentSummary(stu, d) {
  const ex = d.exams, s = d.summary;
  const last5 = ex.slice(-5);
  const lines = [
    `${stu.name} – Sınav Özeti`,
    `Girdiği sınav sayısı: ${s.count}`,
    `Genel ortalama: %${f1(s.average)}`,
    "",
    `Son ${last5.length} sınav:`,
    ...last5.map((e) => `• ${e.quizName}${e.quizCreated ? " (" + e.quizCreated.split("-").reverse().join(".") + ")" : ""}: ${f1(e.earned)}/${f1(e.possible)} doğru, %${f1(e.percent)}${e.classAvg !== null ? " (sınıf ort. %" + f1(e.classAvg) + ")" : ""}${e.customId ? " – " + e.customId : ""}`),
  ];
  return lines.join("\n");
}

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  let cur = null, data = null, seq = 0;

  function clear() { cur = null; data = null; $("stu-detail").innerHTML = ""; }

  function renderList() {
    const t = fold($("stu-q").value.trim());
    const box = $("stu-list");
    const all = store.loadRoster().students;
    if (!all.length) { box.innerHTML = '<p class="hint">Öğrenci listesi yok. Ayarlar → "Sınıf Listesini Yenile".</p>'; return; }
    if (!t) { box.innerHTML = '<p class="hint">Okul no veya ad-soyad yazın.</p>'; return; }
    const hits = all.filter((s) => fold(`${s.ad} ${s.soyad}`).includes(t) || fold(`${s.soyad} ${s.ad}`).includes(t) || String(s.id).includes(t) || pad3(s.id).includes(t))
      .sort((a, b) => String(a.sinif).localeCompare(String(b.sinif), "tr") || String(a.ad).localeCompare(String(b.ad), "tr"));
    if (!hits.length) { box.innerHTML = '<p class="hint">Eşleşen öğrenci yok.</p>'; return; }
    box.innerHTML = hits.slice(0, 30).map((s) => `<button type="button" class="pick-row" data-i="${all.indexOf(s)}"><b>${esc(pad3(s.id))}</b><span>${esc(s.ad)} ${esc(s.soyad)}</span><small>${esc(s.sinif)}</small></button>`).join("") +
      (hits.length > 30 ? `<p class="hint">${hits.length - 30} sonuç daha… aramayı daraltın.</p>` : "");
  }

  async function select(s) {
    cur = { id: s.id, name: `${s.ad} ${s.soyad}`.trim(), cls: s.sinif };
    $("stu-list").innerHTML = "";
    const det = $("stu-detail");
    if (!configured()) { det.innerHTML = '<div class="card warn">Google bağlantısı tanımlı değil. Ayarlar sekmesinden URL ve anahtarı girin.</div>'; return; }
    det.innerHTML = '<p class="hint stu-load">Yükleniyor...</p>';
    const my = ++seq;
    try {
      data = await studentHistory(s.id);
    } catch (e) {
      if (my === seq) det.innerHTML = `<div class="card warn">${esc(e.network ? "İnternet bağlantısı yok." : e.message)}</div>`;
      return;
    }
    if (my === seq) renderDetail();
  }

  function renderDetail() {
    const ex = data.exams, s = data.summary;
    const head = `<div class="card"><h2>${esc(cur.name)}</h2><p class="hint">Okul No: <b>${esc(pad3(cur.id))}</b> · Sınıf: <b>${esc(cur.cls)}</b></p></div>`;
    if (!ex.length) { $("stu-detail").innerHTML = head + '<p class="hint">Bu öğrenciye ait kayıtlı sınav yok.</p>'; return; }
    const diffCls = s.classAvgDiff === null ? "" : s.classAvgDiff >= 0 ? "stu-up" : "stu-down";
    const boxes = `<div class="stu-stats">
      <div><b>${s.count}</b><span>Sınav Sayısı</span></div>
      <div><b>%${f1(s.average)}</b><span>Genel Ortalama</span></div>
      <div><b>%${f1(s.last)}</b><span>Son Sınav</span></div>
      <div><b class="${diffCls}">${sgn(s.classAvgDiff)}</b><span>Sınıf Ort. Farkı</span></div></div>`;
    const list = [...ex].reverse().map((e) => `<li><div class="stu-t"><b>${esc(e.quizName)}</b>${e.customId ? `<em class="gold-b">${esc(e.customId)}</em>` : ""}</div>
      <div class="stu-m"><span>${esc(e.quizCreated ? e.quizCreated.split("-").reverse().join(".") : "")}</span><span>${f1(e.earned)}/${f1(e.possible)}</span><span><b>%${f1(e.percent)}</b></span><span>Sınıf: %${f1(e.classAvg)}</span></div></li>`).join("");
    $("stu-detail").innerHTML = head + boxes +
      `<div class="card"><h2>Gelişim</h2>${chartSvg(ex)}</div>` +
      `<div class="card"><h2>Tüm Sınavlar</h2><ul class="stu-ex">${list}</ul></div>` +
      '<button id="stu-copy" class="btn btn-primary" type="button">Veli Özeti Kopyala</button>';
    $("stu-copy").onclick = copy;
  }

  async function copy() {
    const text = parentSummary(cur, data);
    try { await navigator.clipboard.writeText(text); } catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta);
      ta.select(); try { document.execCommand("copy"); } catch {} ta.remove();
    }
    ctx.toast("✓ Özet kopyalandı");
  }

  $("stu-q").oninput = () => { if (cur) { seq++; clear(); } renderList(); };
  $("stu-list").onclick = (e) => {
    const b = e.target.closest("[data-i]"); if (!b) return;
    select(store.loadRoster().students[Number(b.dataset.i)]);
  };

  return { onShow: () => { if (!cur) renderList(); } };
}
