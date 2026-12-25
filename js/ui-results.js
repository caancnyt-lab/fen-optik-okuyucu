import * as store from "./storage.js";
import * as sync from "./sync.js";
import { applyGold, OPTS, keyCell, parseKeyString, matchesKey } from "./grading.js";
import * as paperStore from "./paper-store.js";
import { duplicateDialog, pickStudent, pad3 } from "./dialogs.js";

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const body = document.querySelector("#res-table tbody");
  const ICON = { sent: "✓", error: "!", skipped: "–", pending: "…", none: "•" };
  let clsFilter = "";

  const inExam = (r, e) => (r.examId ? r.examId === e.id : !!e.name && r.examName === e.name);

  function render() {
    const all = store.loadResults();
    const ex = ctx.exam;
    const scoped = ex && all.some((r) => inExam(r, ex));
    const base = scoped ? all.filter((r) => inExam(r, ex)) : all;
    const classes = [...new Set(base.map((r) => r.className).filter(Boolean))].sort();
    if (clsFilter && !classes.includes(clsFilter)) clsFilter = "";
    const rows = clsFilter ? base.filter((r) => r.className === clsFilter) : base;
    $("res-exam").textContent = scoped ? `Sınav: ${ex.name || "Adsız sınav"}` : "";
    $("res-chips").innerHTML = classes.length ? ["", ...classes].map((c) => `<button type="button" class="chip${c === clsFilter ? " on" : ""}" data-cls="${esc(c)}">${c ? esc(c) : "Tümü"}</button>`).join("") : "";
    $("res-count").textContent = `(${rows.length} kişi)`;
    $("res-empty").hidden = rows.length > 0;
    body.innerHTML = rows.map((r) => {
      const gd = applyGold(r.correct, r.count, r.gold), g = r.gold || 0;
      const sel = `<select class="gold-sel" data-gold="${r.id}" aria-label="Altın Kart">${[0, 1, 2].map((v) => `<option value="${v}"${v === g ? " selected" : ""}>${v ? "+" + v : "Yok"}</option>`).join("")}</select>`;
      return `<tr class="res-row" data-open="${r.id}"><td><b>${r.number}</b> <button class="pick-btn" data-pick="${r.id}" aria-label="Öğrenci Seç / Değiştir" title="Öğrenci Seç / Değiştir">👤 Öğrenci Seç / Değiştir</button>${r.studentName ? `<br><small>${esc(r.studentName)}</small>` : ""}</td><td>${esc(r.className)}</td><td>${gd.final}${gd.applied ? `<span class="badge">+${gd.applied} Altın Kart</span>` : ""}</td><td>${r.wrong}</td><td>${r.blank}</td><td><b>${gd.score}</b></td><td>${sel}</td><td class="sync-${r.sync || "none"}" title="${esc(r.syncMsg || "")}">${ICON[r.sync || "none"]}</td><td><button data-del="${r.id}" aria-label="Sil">✕</button></td></tr>`;
    }).join("");
    const q = all.filter(sync.isQueued).length;
    $("queue-card").hidden = q === 0;
    $("queue-count").textContent = `(${q})`;
    $("queue-hint").textContent = sync.configured() ? "Google E-Tablolar'a gönderilmemiş kayıtlar var." : "Göndermek için önce Ayarlar'dan bağlantıyı tanımlayın.";
  }
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  $("res-chips").onclick = (e) => {
    const b = e.target.closest("[data-cls]"); if (!b) return;
    clsFilter = b.dataset.cls; render();
  };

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
    if (b) {
      if (confirm("Bu kayıt silinsin mi?")) {
        const r = store.loadResults().find((x) => x.id === Number(b.dataset.del));
        store.removeResult(Number(b.dataset.del));
        if (r?.examId) paperStore.removePaper(r.examId, r.number);
        render();
      }
      return;
    }
    if (e.target.closest("select")) return;
    const row = e.target.closest("[data-open]");
    if (row) openPaper(Number(row.dataset.open));
  };

  function openPaper(id) {
    const r0 = store.loadResults().find((x) => x.id === id);
    if (!r0) return;
    const count = r0.count || 20;
    const ex = store.listExams().find((x) => x.id === r0.examId);
    let key = parseKeyString(r0.key);
    if (!key.some(Boolean) && ex) key = ex.key.map((k) => keyCell(k));
    const ans = Array.from({ length: count }, (_, i) => { const c = (r0.answers || "")[i]; return OPTS.includes(c) ? c : ""; });
    const st = { ans, gold: r0.gold || 0 };
    const calc = () => {
      let correct = 0, wrong = 0, blank = 0;
      ans.forEach((a, i) => { if (!a) blank++; else if (matchesKey(key[i] || "", a)) correct++; else wrong++; });
      const gd = applyGold(correct, count, st.gold);
      return { correct, wrong, blank, gd };
    };
    const o = document.createElement("div");
    o.className = "modal";
    o.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">
      <div class="modal-head"><b>Öğrenci Kâğıdı &amp; Düzeltme</b><button type="button" class="modal-x" aria-label="Kapat">✕</button></div>
      <div class="ed-body">
        <div id="pp-head" class="pp-head"></div>
        <div id="pp-img" class="pp-img"></div>
        <div class="ed-rows">${ans.map((_, i) => `<div class="ed-row" data-q="${i}"><b>${i + 1}</b>${OPTS.map((L) => `<button type="button" data-l="${L}">${L}</button>`).join("")}</div>`).join("")}</div>
        <div class="seg gold-seg"><span>Altın Kart</span>${[0, 1, 2].map((g) => `<button type="button" data-g="${g}">${g ? "+" + g : "0"}</button>`).join("")}</div>
      </div>
      <div class="ed-prev" id="pp-prev"></div>
      <button type="button" class="btn btn-primary" id="pp-save">Kaydet ve Google'a Güncelle</button></div>`;
    document.body.appendChild(o);
    let url = null;
    const close = () => { if (url) URL.revokeObjectURL(url); o.remove(); };
    const who = esc(r0.studentName || "Öğrenci");
    function paint() {
      const c = calc();
      o.querySelectorAll(".ed-row").forEach((row) => {
        const i = Number(row.dataset.q), k = key[i] || "";
        row.querySelectorAll("button").forEach((b) => {
          const L = b.dataset.l;
          b.classList.toggle("sel", ans[i] === L);
          b.classList.toggle("ok", k.includes(L));
          b.classList.toggle("bad", ans[i] === L && !k.includes(L));
        });
      });
      o.querySelectorAll("[data-g]").forEach((b) => b.classList.toggle("on", Number(b.dataset.g) === st.gold));
      const pct = String(c.gd.score).replace(".", ",");
      o.querySelector("#pp-head").innerHTML = `<b>${who}</b><br><small>Okul No: ${esc(r0.number)} · Sınıf: ${esc(r0.className || "-")} · <b>${c.gd.final}/${count}</b> (%${pct})</small>`;
      o.querySelector("#pp-prev").innerHTML = `<b>${c.gd.final}/${count}</b> (%${pct})` + (c.gd.applied ? ` <em class="gold-b">+${c.gd.applied} Altın Kart</em>` : "");
    }
    paint();
    paperStore.getPaper(r0.examId, r0.number).then((blob) => {
      const box = o.querySelector("#pp-img");
      if (!box.isConnected) return;
      if (!blob) { box.innerHTML = `<p class="hint">Bu kayıt eski sürümden olduğu için kağıt fotoğrafı yok</p>`; return; }
      url = URL.createObjectURL(blob);
      box.innerHTML = `<img src="${url}" alt="Optik kâğıt" title="Büyütmek için dokunun">`;
      box.querySelector("img").onclick = () => {
        const v = document.createElement("div");
        v.className = "img-full";
        v.innerHTML = `<img src="${url}" alt="Optik kâğıt">`;
        v.onclick = () => v.remove();
        document.body.appendChild(v);
      };
    });
    o.onclick = (ev) => {
      if (ev.target === o || ev.target.closest(".modal-x")) return close();
      const lb = ev.target.closest("[data-l]");
      if (lb) { const i = Number(lb.closest(".ed-row").dataset.q); ans[i] = ans[i] === lb.dataset.l ? "" : lb.dataset.l; return paint(); }
      const gb = ev.target.closest("[data-g]");
      if (gb) { st.gold = Number(gb.dataset.g); paint(); }
    };
    o.querySelector("#pp-save").onclick = async () => {
      const c = calc();
      const r = store.updateResult(id, {
        answers: ans.map((a) => a || "-").join(""), correct: c.correct, wrong: c.wrong, blank: c.blank, gold: st.gold, score: c.gd.score,
      });
      close();
      ctx.toast("✓ Güncellendi");
      render();
      if (!r || !sync.configured()) return;
      store.updateResult(id, { sync: "pending" });
      try {
        const s = await sync.sendOne(r, { overwrite: true });
        if (s.status === "error") ctx.toast(`No ${r.number}: Google hatası – ${s.message}`);
      } catch (err) {
        store.updateResult(id, { sync: "error", syncMsg: err.message });
        ctx.toast(err.network ? "İnternet yok; güncelleme Bekleyenler'de." : err.message);
      }
      render();
    };
  }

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
    if (r0.examId) paperStore.movePaper(r0.examId, r0.number, pad3(st.id));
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
