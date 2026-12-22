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
      st.className = d.ok ? "hint sync-sent" : "warn";
      st.textContent = d.ok ? `✓ ${d.message}` : `✗ ${d.message || d.status}`;
    } catch (e) {
      st.className = "warn"; st.textContent = `✗ ${e.message}`;
    } finally { $("btn-test").disabled = false; }
  };

  return { onShow: load };
}
