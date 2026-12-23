import * as store from "./storage.js";
import * as sync from "./sync.js";
import { applyGold } from "./grading.js";
import { duplicateDialog, pickStudent, pad3 } from "./dialogs.js";

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const body = document.querySelector("#res-table tbody");
  const ICON = { sent: "✓", error: "!", skipped: "–", pending: "…", none: "•" };

  function render() {
    const rows = store.loadResults();
    $("res-count").textContent = `(${rows.length})`;
    $("res-empty").hidden = rows.length > 0;
    body.innerHTML = rows.map((r) => {
      const gd = applyGold(r.correct, r.count, r.gold), g = r.gold || 0;
      const sel = `<select class="gold-sel" data-gold="${r.id}" aria-label="Altın Kart">${[0, 1, 2].map((v) => `<option value="${v}"${v === g ? " selected" : ""}>${v ? "+" + v : "Yok"}</option>`).join("")}</select>`;
      return `<tr><td><b>${r.number}</b> <button class="pick-btn" data-pick="${r.id}" aria-label="Öğrenci Seç / Değiştir" title="Öğrenci Seç / Değiştir">👤 Öğrenci Seç / Değiştir</button>${r.studentName ? `<br><small>${esc(r.studentName)}</small>` : ""}</td><td>${esc(r.className)}</td><td>${gd.final}${gd.applied ? `<span class="badge">+${gd.applied} Altın Kart</span>` : ""}</td><td>${r.wrong}</td><td>${r.blank}</td><td><b>${gd.score}</b></td><td>${sel}</td><td class="sync-${r.sync || "none"}" title="${esc(r.syncMsg || "")}">${ICON[r.sync || "none"]}</td><td><button data-del="${r.id}" aria-label="Sil">✕</button></td></tr>`;
    }).join("");
    const q = rows.filter(sync.isQueued).length;
    $("queue-card").hidden = q === 0;
    $("queue-count").textContent = `(${q})`;
    $("queue-hint").textContent = sync.configured() ? "Google E-Tablolar'a gönderilmemiş kayıtlar var." : "Göndermek için önce Ayarlar'dan bağlantıyı tanımlayın.";
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  $("btn-flush").onclick = async () => {
    if (!sync.configured()) return ctx.toast("Önce Ayarlar'dan URL ve gizli anahtarı girin.");
    const b = $("btn-flush"); b.disabled = true;
    try {
      const o = await sync.flushQueue((i, n) => (b.textContent = `Gönderiliyor ${i}/${n}…`));
      ctx.toast(o.offline ? `İnternet yok: ${o.sent} gönderildi, kalanlar bekliyor.` : `${o.sent} gönderildi` + (o.failed ? `, ${o.failed} hata` : "") + (o.skipped ? `, ${o.skipped} atlandı` : "") + ".");
    } finally { b.disabled = false; b.textContent = "Tümünü Google'a Gönder"; render(); }
  };
  window.addEventListener("online", () => { if (!$("screen-results").hidden) render(); });

  body.onchange = async (e) => {
    const s = e.target.closest("[data-gold]");
    if (!s) return;
    const id = Number(s.dataset.gold), gold = Number(s.value);
    const r0 = store.loadResults().find((x) => x.id === id);
    if (!r0) return;
    const gd = applyGold(r0.correct, r0.count, gold);
    const r = store.updateResult(id, { gold, score: gd.score });
    render();
    if (!sync.configured()) return;
    store.updateResult(id, { sync: "pending" });
    try {
      const o = await sync.sendOne(r, { overwrite: true });
      ctx.toast(o.status === "error" ? `No ${r.number}: Google hatası – ${o.message}` : `No ${r.number}: Google'da güncellendi (${gd.final}/${r.count}).`);
    } catch (err) {
      store.updateResult(id, { sync: "error", syncMsg: err.message });
      ctx.toast(err.network ? "İnternet yok; güncelleme Bekleyenler'de." : err.message);
    }
    render();
  };

  body.onclick = async (e) => {
    const p = e.target.closest("[data-pick]");
    if (p) return reassign(Number(p.dataset.pick));
    const b = e.target.closest("[data-del]");
    if (b && confirm("Bu kayıt silinsin mi?")) { store.removeResult(Number(b.dataset.del)); render(); }
  };

  async function reassign(id) {
    const r0 = store.loadResults().find((x) => x.id === id);
    if (!r0) return;
    const exam = { id: r0.examId, name: r0.examName };
    const ex = store.listExams().find((x) => x.id === r0.examId);
    let st = await pickStudent({ classes: ex?.classes || ctx.exam.classes || [] });
    let overwriteId = null;
    while (st) {
      const no = pad3(st.id);
      const dupe = no === pad3(r0.number) ? null : store.findResult(exam, no, id);
      if (!dupe) break;
      const c = await duplicateDialog({ number: no, name: dupe.studentName || `${st.ad} ${st.soyad}`, score: dupe.score });
      if (c === "cancel") return;
      if (c === "overwrite") { overwriteId = dupe.id; break; }
      st = await pickStudent({ classes: ex?.classes || [] });
    }
    if (!st) return;
    if (overwriteId) store.removeResult(overwriteId);
    const r = store.updateResult(id, { number: pad3(st.id), studentName: `${st.ad} ${st.soyad}`, className: st.sinif });
    render();
    if (!sync.configured()) return;
    store.updateResult(id, { sync: "pending" });
    try {
      const o = await sync.sendOne(r, { overwrite: true });
      ctx.toast(o.status === "error" ? `No ${r.number}: Google hatası – ${o.message}` : `No ${r.number}: Google'da güncellendi.`);
    } catch (err) {
      store.updateResult(id, { sync: "error", syncMsg: err.message });
      ctx.toast(err.network ? "İnternet yok; güncelleme Bekleyenler'de." : err.message);
    }
    render();
  }
  $("btn-clear-res").onclick = () => { if (store.loadResults().length && confirm("Tüm sonuçlar silinsin mi?")) { store.clearResults(); render(); } };

  $("btn-csv").onclick = () => {
    const rows = store.loadResults();
    if (!rows.length) return ctx.toast("Dışa aktarılacak kayıt yok.");
    const head = ["Tarih", "Sınav", "Sınıf", "No", "Doğru", "Yanlış", "Boş", "Puan", "Altın Kart", "Cevaplar"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [head, ...rows.map((r) => [r.date, r.examName, r.className, r.number, applyGold(r.correct, r.count, r.gold).final, r.wrong, r.blank, r.score, r.gold || 0, r.answers])]
      .map((l) => l.map(q).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `sonuclar-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  return { onShow: render };
}
