const K = { exam: "fo.exam", results: "fo.results", thr: "fo.thr", cfg: "fo.cfg", roster: "fo.roster" };

const today = () => new Date().toISOString().slice(0, 10);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const DEFAULT_CLASSES = ["5G", "6A", "6B", "6C", "6D"];
export const defaultExam = () => ({ name: "", classes: ["6A"], className: "6A", date: today(), count: 20, key: Array(20).fill("") });

export function loadExam() {
  const e = { ...defaultExam(), ...read(K.exam, {}) };
  e.key = Array.from({ length: 20 }, (_, i) => e.key?.[i] || "");
  if (!Array.isArray(e.classes)) e.classes = String(e.className || "").split(/[,\s]+/).filter(Boolean);
  e.className = e.classes.join(", ");
  return e;
}
export const saveExam = (e) => write(K.exam, e);

export const loadThreshold = () => Number(read(K.thr, 0.4)) || 0.4;
export const loadForm = () => (read("fo.form", "dikey") === "yatay" ? "yatay" : "dikey");
export const saveForm = (f) => write("fo.form", f);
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

// Öğrenci listesi önbelleği (T.C. kimlik no asla tutulmaz)
export const loadRoster = () => read(K.roster, { classes: [], students: [], at: 0 });
export const saveRoster = (r) => write(K.roster, r);
export const classList = () => { const c = loadRoster().classes; return c.length ? c : DEFAULT_CLASSES; };
const normNo = (v) => String(v ?? "").trim().replace(/^0+(?=\d)/, "");
// Okul no ile öğrenci bul; birden çok eşleşmede seçili sınıflardakini tercih et
export function findStudent(no, preferClasses = []) {
  const hits = loadRoster().students.filter((s) => normNo(s.id) !== "" && normNo(s.id) === normNo(no));
  return hits.find((s) => preferClasses.includes(s.sinif)) || hits[0] || null;
}