import * as store from "./storage.js";
import { analyze, COLS, pClass, pText, rClass } from "./analysis.js";

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  let group = "all";
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // Aynı sınav + sınıf + numara için son kayıt geçerli
  function records() {
    const m = new Map();
    store.loadResults().filter((r) => r.key).forEach((r) => m.set(`${r.examName}|${r.className}|${r.number}`, r));
    return [...m.values()];
  }

  function fillSelect(sel, values, keep) {
    sel.innerHTML = values.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("");
    if (values.some(([v]) => v === keep)) sel.value = keep;
  }

  function setup() {
    const rs = records();
    const exams = [...new Set(rs.map((r) => r.examName))];
    fillSelect($("an-exam"), exams.map((e) => [e, e || "(adsız)"]), $("an-exam").value);
    classes();
    render();
  }
  function classes() {
    const rs = records().filter((r) => r.examName === $("an-exam").value);
    const cl = [...new Set(rs.map((r) => r.className))];
    fillSelect($("an-class"), [["", "Tüm sınıflar"], ...cl.map((c) => [c, c || "(sınıfsız)"])], $("an-class").value);
  }

  function render() {
    const ex = $("an-exam").value, cl = $("an-class").value;
    const rs = records().filter((r) => r.examName === ex && (cl === "" || r.className === cl));
    const a = analyze(rs.filter((r) => r.count === (rs[0]?.count)));
    $("an-empty").hidden = !!a;
    $("an-table").hidden = !a;
    const body = $("an-table").querySelector("tbody");
    if (!a) { body.innerHTML = ""; $("an-info").textContent = ""; $("an-warn").innerHTML = ""; return; }
    $("an-info").textContent = `${a.N} kâğıt · üst/alt grup: ${a.g} kişi` + (a.N < 10 ? " · ⚠ 10'dan az kâğıtla r güvenilir değildir." : "");
    body.innerHTML = a.items.map((it) => {
      const d = it[group];
      const f = (v) => (v === null ? "–" : v.toFixed(2));
      return `<tr><td><b>${it.q}</b></td><td class="${pClass(it.p)}" title="${pText(it.p)}">${f(it.p)}</td><td class="${rClass(it.r)}">${f(it.r)}</td>` +
        COLS.map((o) => `<td class="${String(it.key).includes(o) ? "k" : ""}">${Math.round(d[o] * 100)}%</td>`).join("") + "</tr>";
    }).join("");
    const w = [];
    a.items.forEach((it) => {
      if (it.p !== null && it.p < 0.3) w.push(`Soru ${it.q}: çok zor (p=${it.p.toFixed(2)})`);
      if (it.r !== null && it.r < 0.2) w.push(`Soru ${it.q}: ayırt edicilik düşük (r=${it.r.toFixed(2)})`);
      it.notes.forEach((n) => w.push(`Soru ${it.q}: ${n}`));
    });
    $("an-warn").innerHTML = w.length ? "⚠ " + w.map(esc).join("<br>⚠ ") : "";
  }

  $("an-exam").onchange = () => { classes(); render(); };
  $("an-class").onchange = render;
  $("an-group").onclick = (e) => {
    const b = e.target.closest("[data-g]"); if (!b) return;
    group = b.dataset.g;
    $("an-group").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    render();
  };

  return { onShow: setup };
}
