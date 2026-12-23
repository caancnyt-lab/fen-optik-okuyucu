// Madde güçlüğü (p), ayırt edicilik (r) ve çeldirici analizi. Apps Script'teki hesapla aynı mantık.
export const COLS = ["A", "B", "C", "D", "-"];
export const COL_LABEL = { A: "A", B: "B", C: "C", D: "D", "-": "Boş" };

const norm = (v) => (v === "A" || v === "B" || v === "C" || v === "D" ? v : "-");

import { parseKeyString, matchesKey } from "./grading.js";

// records: { answers: "BCDA-*..", key: "ABC[CD]...", count }
export function analyze(records) {
  const N = records.length;
  if (!N) return null;
  const count = records[0].count;
  const students = records.map((r) => {
    const ans = [...r.answers], key = parseKeyString(r.key);
    let score = 0;
    for (let i = 0; i < count; i++) if (matchesKey(key[i], ans[i])) score++;
    return { ans, key, score };
  }).sort((a, b) => b.score - a.score);
  const g = Math.max(1, Math.round(N * 0.27));
  const upper = students.slice(0, g), lower = students.slice(N - g);
  const tally = (grp, i) => {
    const t = { A: 0, B: 0, C: 0, D: 0, "-": 0 };
    grp.forEach((s) => t[norm(s.ans[i])]++);
    return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / grp.length]));
  };
  const sum = (t, key) => [...key].reduce((a, L) => a + t[L], 0);
  const items = [];
  for (let i = 0; i < count; i++) {
    const kc = {};
    students.forEach((s) => { const k = s.key[i]; if (k) kc[k] = (kc[k] || 0) + 1; });
    const key = Object.keys(kc).sort((a, b) => kc[b] - kc[a])[0] || "";
    const all = tally(students, i), up = tally(upper, i), lo = tally(lower, i);
    const p = key ? sum(all, key) : null, r = key ? sum(up, key) - sum(lo, key) : null;
    const notes = [];
    if (key) {
      for (const o of ["A", "B", "C", "D"]) {
        if (key.includes(o)) continue;
        if (all[o] < 0.05) notes.push(`${o} çalışmıyor`);
        if (up[o] > sum(up, key)) notes.push(`${o} üst grupta doğrudan fazla`);
      }
      if (r < 0) notes.push("r negatif");
    }
    items.push({ q: i + 1, key, p, r, all, up, lo, notes });
  }
  return { N, g, count, items };
}

export const pClass = (p) => (p === null ? "" : p < 0.3 ? "c-bad" : p < 0.5 ? "c-warn" : p < 0.85 ? "c-ok" : "c-easy");
export const pText = (p) => (p === null ? "" : p < 0.3 ? "çok zor" : p < 0.5 ? "zor" : p < 0.7 ? "orta" : p < 0.85 ? "kolay" : "çok kolay");
export const rClass = (r) => (r === null ? "" : r < 0.2 ? "c-bad" : r < 0.3 ? "c-warn" : "c-ok");
