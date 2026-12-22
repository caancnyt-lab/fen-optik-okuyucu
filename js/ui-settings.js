import * as store from "./storage.js";
import * as sync from "./sync.js";

export function init(ctx) {
  const $ = (id) => document.getElementById(id);

  function load() {
    const c = store.loadConfig();
    $("cfg-url").value = c.url; $("cfg-token").value = c.token; $("cfg-auto").checked = c.auto;
  }
  const save = () => store.saveConfig({ url: $("cfg-url").value.trim(), token: $("cfg-token").value.trim(), auto: $("cfg-auto").checked });
  ["cfg-url", "cfg-token"].forEach((id) => ($(id).oninput = save));
  $("cfg-auto").onchange = save;

  $("btn-test").onclick = async () => {
    save();
    const st = $("cfg-status");
    if (!sync.configured()) { st.className = "warn"; st.textContent = "URL ve gizli anahtarı girin."; return; }
    st.className = "hint"; st.textContent = "Bağlanılıyor…";
    $("btn-test").disabled = true;
    try {
      const d = await sync.ping();
      let msg = d.message;
      if (d.ok) {
        try { const r = await sync.refreshRoster(); msg += ` ${r.message}`; } catch (e) { msg += ` (Sınıf listesi alınamadı: ${e.message})`; }
        updRoster();
      }
      st.className = d.ok ? "hint sync-sent" : "warn";
      st.textContent = d.ok ? `✓ ${msg}` : `✗ ${d.message || d.status}`;
    } catch (e) {
      st.className = "warn"; st.textContent = `✗ ${e.message}`;
    } finally { $("btn-test").disabled = false; }
  };

  function updRoster() {
    const r = store.loadRoster();
    $("roster-info").textContent = r.at ? `Önbellekte ${r.students.length} öğrenci, ${r.classes.length} sınıf (${new Date(r.at).toLocaleString("tr-TR")}).` : "Henüz liste alınmadı; varsayılan sınıflar kullanılıyor (5G, 6A, 6B, 6C, 6D).";
  }
  $("btn-roster").onclick = async () => {
    save();
    const st = $("cfg-status");
    if (!sync.configured()) { st.className = "warn"; st.textContent = "URL ve gizli anahtarı girin."; return; }
    st.className = "hint"; st.textContent = "Liste alınıyor…";
    try { const r = await sync.refreshRoster(); st.className = "hint sync-sent"; st.textContent = `✓ ${r.message}`; ctx.refreshExam?.(); }
    catch (e) { st.className = "warn"; st.textContent = `✗ ${e.message}`; }
    updRoster();
  };

  return { onShow() { load(); updRoster(); } };
}
