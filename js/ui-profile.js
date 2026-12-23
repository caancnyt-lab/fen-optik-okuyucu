import * as store from "./storage.js";

// Öğretmen profili seçici (üst çubuk + Ayarlar). Profil değişince sayfa o profilin verileriyle yeniden açılır.
export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const sels = [$("prof-top"), $("prof-set")];

  function fill() {
    const cur = store.activeProfile().id;
    for (const s of sels) {
      s.innerHTML = store.listProfiles().map((p) => `<option value="${p.id}"${p.id === cur ? " selected" : ""}>${p.name.replace(/[&<>"]/g, "")} ▾</option>`).join("");
      s.value = cur;
    }
    $("btn-prof-del").disabled = ["cuneyt", "esra"].includes(cur);
  }
  const switchTo = (id) => { if (id === store.activeProfile().id) return; store.setProfile(id); location.reload(); };
  sels.forEach((s) => (s.onchange = () => switchTo(s.value)));

  $("btn-prof-rename").onclick = () => {
    const p = store.activeProfile();
    const n = prompt("Profil adı:", p.name);
    if (n && n.trim()) { store.renameProfile(p.id, n); fill(); ctx.toast("Profil adı güncellendi."); }
  };
  $("btn-prof-add").onclick = () => {
    const n = prompt("Yeni profil adı:");
    const p = n && store.addProfile(n);
    if (p) { store.setProfile(p.id); location.reload(); }
  };
  $("btn-prof-del").onclick = () => {
    const p = store.activeProfile();
    if (confirm(`"${p.name}" profili ve tüm verileri silinsin mi?`) && store.removeProfile(p.id)) location.reload();
  };
  fill();
  return {};
}
