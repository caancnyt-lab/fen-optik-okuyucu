// Ortak pencereler: öğrenci seçme ve çift kayıt uyarısı (3 seçenek).
import * as store from "./storage.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const fold = (s) => String(s ?? "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
export const pad3 = (id) => String(id ?? "").trim().replace(/\D/g, "").padStart(3, "0").slice(-3);

function overlay(html) {
  const o = document.createElement("div");
  o.className = "modal";
  o.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(o);
  return o;
}

// Öğrenci arama/seçme: ad, soyad veya okul no ile filtreler; seçili sınıflar üstte.
// Dönüş: seçilen öğrenci ya da vazgeçilirse null.
export function pickStudent({ classes = [], title = "Öğrenci Seç" } = {}) {
  return new Promise((resolve) => {
    const all = store.loadRoster().students;
    const o = overlay(`
      <div class="modal-head"><b>${esc(title)}</b><button type="button" class="modal-x" aria-label="Kapat">✕</button></div>
      <input type="search" class="pick-q" placeholder="Ad, soyad veya okul no ara…" autocomplete="off" autocapitalize="off">
      <div class="pick-list"></div>`);
    const q = o.querySelector(".pick-q"), list = o.querySelector(".pick-list");
    const done = (v) => { o.remove(); resolve(v); };
    const rank = (s) => (classes.includes(s.sinif) ? 0 : 1);

    function render() {
      const t = fold(q.value.trim());
      const hits = all.filter((s) => !t || fold(`${s.ad} ${s.soyad}`).includes(t) || fold(`${s.soyad} ${s.ad}`).includes(t) || String(s.id).includes(t))
        .sort((a, b) => rank(a) - rank(b) || String(a.sinif).localeCompare(String(b.sinif), "tr") || String(a.ad).localeCompare(String(b.ad), "tr"));
      if (!all.length) { list.innerHTML = '<p class="hint">Öğrenci listesi yok. Ayarlar → "Sınıf Listesini Yenile".</p>'; return; }
      if (!hits.length) { list.innerHTML = '<p class="hint">Eşleşen öğrenci yok.</p>'; return; }
      list.innerHTML = hits.slice(0, 80).map((s) => {
        const idx = all.indexOf(s);
        return `<button type="button" class="pick-row${classes.includes(s.sinif) ? " sel" : ""}" data-i="${idx}">
          <b>${esc(pad3(s.id))}</b><span>${esc(s.ad)} ${esc(s.soyad)}</span><small>${esc(s.sinif)}</small></button>`;
      }).join("") + (hits.length > 80 ? `<p class="hint">${hits.length - 80} sonuç daha… aramayı daraltın.</p>` : "");
    }
    q.oninput = render;
    list.onclick = (e) => { const b = e.target.closest("[data-i]"); if (b) done(all[Number(b.dataset.i)]); };
    o.querySelector(".modal-x").onclick = () => done(null);
    o.onclick = (e) => { if (e.target === o) done(null); };
    render();
    q.focus();
  });
}

// Aynı sınavda zaten kayıtlı öğrenci: "reassign" | "overwrite" | "cancel"
export function duplicateDialog({ number, name, score }) {
  return new Promise((resolve) => {
    const who = [number, name].filter(Boolean).join(" · ");
    const o = overlay(`
      <div class="modal-head"><b>Çift kayıt</b></div>
      <p>Bu öğrenci (${esc(who)}) bu sınavda zaten kayıtlı (Mevcut puan: ${esc(score ?? "—")}). Ne yapmak istersiniz?</p>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" data-r="reassign">Başka Öğrenci Ata</button>
        <button type="button" class="btn btn-primary" data-r="overwrite">Üzerine Yaz (Güncelle)</button>
        <button type="button" class="btn btn-link" data-r="cancel">Vazgeç</button>
      </div>`);
    o.onclick = (e) => { const b = e.target.closest("[data-r]"); if (b) { o.remove(); resolve(b.dataset.r); } };
  });
}
