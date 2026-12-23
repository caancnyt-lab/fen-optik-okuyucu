export const OPTS = ["A", "B", "C", "D"];
export const MAX_Q = 20;

// Doluluk oranlarından (id -> 0..1) soru ve numara okumalarını üretir.
export function readSheet(fills, thr) {
  const q = [];
  for (let n = 1; n <= MAX_Q; n++) {
    const marks = OPTS.filter((L) => fills[`q${n}${L}`] >= thr);
    q[n] = { marks, status: marks.length === 1 ? "ok" : marks.length ? "double" : "blank", value: marks.length === 1 ? marks[0] : "" };
  }
  const digits = [];
  for (let c = 1; c <= 3; c++) {
    const marks = [];
    for (let d = 0; d < 10; d++) if (fills[`n${c}d${d}`] >= thr) marks.push(d);
    digits.push({ marks, status: marks.length === 1 ? "ok" : marks.length ? "double" : "blank", value: marks.length === 1 ? String(marks[0]) : "" });
  }
  return { q, digits };
}

// Çoklu doğru şık: anahtar hücresi "CD" gibi sıralı harf dizisidir. Metin gösterimi: tek -> "C", çoklu -> "[CD]", boş -> "-"
export const keyCell = (s) => OPTS.filter((L) => String(s || "").includes(L)).join("");
export const serializeKey = (cells, count) =>
  Array.from({ length: count }, (_, i) => { const c = keyCell(cells[i]); return c.length > 1 ? `[${c}]` : c || "-"; }).join("");
export function parseKeyString(str) {
  const out = [];
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "[") { const j = s.indexOf("]", i); const end = j < 0 ? s.length : j; out.push(keyCell(s.slice(i + 1, end))); i = end; }
    else out.push(keyCell(s[i]));
  }
  return out;
}
export const matchesKey = (cell, ans) => !!cell && !!ans && cell.includes(ans);

// Sonuç: her soru için correct | wrong | blank | double | nokey
export function grade(read, key, count) {
  const items = [];
  let correct = 0, wrong = 0, blank = 0, double = 0;
  for (let n = 1; n <= count; n++) {
    const r = read.q[n];
    let res;
    if (r.status === "ok") {
      if (!key[n - 1]) res = "nokey";
      else res = matchesKey(key[n - 1], r.value) ? "correct" : "wrong";
    } else res = r.status;
    if (res === "correct") correct++;
    else if (res === "wrong" || res === "nokey") wrong++;
    else { blank++; if (res === "double") double++; }
    items.push(res);
  }
  const score = Math.round((correct / count) * 1000) / 10;
  return { items, correct, wrong, blank, double, score, missingKey: items.filter((i) => i === "nokey").length };
}

export const answerString = (read, count) =>
  Array.from({ length: count }, (_, i) => { const r = read.q[i + 1]; return r.status === "ok" ? r.value : r.status === "double" ? "*" : "-"; }).join("");

// Altın Kart: düzeltilmiş doğru = min(soru sayısı, ham doğru + kart)
export function applyGold(correct, count, gold = 0) {
  const final = Math.min(count, correct + (Number(gold) || 0));
  return { final, applied: final - correct, score: Math.round((final / count) * 1000) / 10 };
}
export const goldLabel = (g) => (g ? `Altın Kart (+${g})` : "");
