const K = { exam: "fo.exam", results: "fo.results", thr: "fo.thr", cfg: "fo.cfg" };

const today = () => new Date().toISOString().slice(0, 10);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const defaultExam = () => ({ name: "", className: "5G", date: today(), count: 20, key: Array(20).fill("") });

export function loadExam() {
  const e = { ...defaultExam(), ...read(K.exam, {}) };
  e.key = Array.from({ length: 20 }, (_, i) => e.key?.[i] || "");
  return e;
}
export const saveExam = (e) => write(K.exam, e);

export const loadThreshold = () => Number(read(K.thr, 0.4)) || 0.4;
export const saveThreshold = (t) => write(K.thr, t);

export const loadConfig = () => ({ url: "", token: "", auto: true, ...read(K.cfg, {}) });
export const saveConfig = (c) => write(K.cfg, c);

export const loadResults = () => read(K.results, []);
export function addResult(r) {
  const all = loadResults();
  const rec = { id: Date.now() + Math.floor(Math.random() * 1000), sync: "none", ...r };
  all.push(rec);
  write(K.results, all);
  return rec;
}
export function updateResult(id, patch) {
  const all = loadResults();
  const r = all.find((x) => x.id === id);
  if (r) Object.assign(r, patch);
  write(K.results, all);
  return r;
}
export const removeResult = (id) => write(K.results, loadResults().filter((r) => r.id !== id));
export const clearResults = () => write(K.results, []);
