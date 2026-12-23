import { keyCell } from "./grading.js";

// Çoklu öğretmen profili: her profilin verisi optik_{profilId}_* anahtarlarında tutulur
const PKEY = "optik_profiles", AKEY = "optik_profile", LEGACY = { exam: "fo.exam", exams: "fo.exams", examId: "fo.examId", results: "fo.results", thr: "fo.thr", cfg: "fo.cfg", roster: "fo.roster", form: "fo.form" };
const DEFAULT_PROFILES = [{ id: "cuneyt", name: "Cüneyt Can" }, { id: "esra", name: "Esra Aktaş Can" }];
const rawRead = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export function listProfiles() {
  const l = rawRead(PKEY, null);
  if (Array.isArray(l) && l.length) return l;
  localStorage.setItem(PKEY, JSON.stringify(DEFAULT_PROFILES));
  return DEFAULT_PROFILES;
}
export function activeProfile() {
  const l = listProfiles(), id = localStorage.getItem(AKEY);
  return l.find((p) => p.id === id) || l[0];
}
export function setProfile(id) { if (listProfiles().some((p) => p.id === id)) localStorage.setItem(AKEY, id); }
export function renameProfile(id, name) {
  const n = String(name || "").trim();
  if (!n) return;
  localStorage.setItem(PKEY, JSON.stringify(listProfiles().map((p) => (p.id === id ? { ...p, name: n } : p))));
}
export function addProfile(name) {
  const n = String(name || "").trim();
  if (!n) return null;
  const p = { id: "p" + Date.now().toString(36), name: n };
  localStorage.setItem(PKEY, JSON.stringify([...listProfiles(), p]));
  return p;
}
export function removeProfile(id) {
  const l = listProfiles();
  if (l.length < 2 || id === "cuneyt" || id === "esra") return false;
  localStorage.setItem(PKEY, JSON.stringify(l.filter((p) => p.id !== id)));
  Object.keys(LEGACY).forEach((n) => localStorage.removeItem(`optik_${id}_${n}`));
  if (localStorage.getItem(AKEY) === id) localStorage.setItem(AKEY, l[0].id);
  return true;
}
// Eski (fo.*) veriler bir kez Cüneyt Can profiline kopyalanır; eskiler silinmez
function migrateLegacy() {
  if (localStorage.getItem("optik_migrated")) return;
  for (const [n, old] of Object.entries(LEGACY)) {
    const v = localStorage.getItem(old);
    if (v !== null && localStorage.getItem(`optik_cuneyt_${n}`) === null) localStorage.setItem(`optik_cuneyt_${n}`, v);
  }
  localStorage.setItem("optik_migrated", "1");
}
migrateLegacy();
const K = new Proxy({}, { get: (_, n) => `optik_${activeProfile().id}_${n}` });

const today = () => new Date().toISOString().slice(0, 10);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const DEFAULT_CLASSES = ["5G", "6A", "6B", "6C", "6D"];
const newId = () => "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const defaultExam = () => ({ id: newId(), name: "", classes: ["6A"], className: "6A", date: today(), count: 20, form: "dikey", key: Array(20).fill(""), updated: Date.now() });

function normExam(x) {
  const e = { ...defaultExam(), ...x };
  e.key = Array.from({ length: 20 }, (_, i) => keyCell(e.key?.[i]));
  if (!Array.isArray(e.classes)) e.classes = String(e.className || "").split(/[,\s]+/).filter(Boolean);
  e.className = e.classes.join(", ");
  e.count = Number(e.count) === 15 ? 15 : 20;
  e.form = e.form === "yatay" ? "yatay" : "dikey";
  return e;
}

// Sınav listesi: ilk kullanımda eski tek sınav (fo.exam) listeye taşınır
export function listExams() {
  let list = read(K.exams, null);
  if (!list) {
    const old = read(K.exam, null);
    const e = normExam(old || {});
    list = [e];
    write(K.exams, list);
    localStorage.setItem(K.examId, e.id);
  }
  return list.map(normExam);
}
const saveList = (list) => write(K.exams, list);

export function loadExam() {
  const list = listExams(), id = localStorage.getItem(K.examId);
  return list.find((e) => e.id === id) || list[0];
}
export function setActiveExam(id) { localStorage.setItem(K.examId, id); return loadExam(); }
export function saveExam(e) {
  e.updated = Date.now();
  const list = listExams(), i = list.findIndex((x) => x.id === e.id);
  if (i >= 0) list[i] = normExam(e); else list.push(normExam(e));
  saveList(list);
  localStorage.setItem(K.examId, e.id);
}
export function createExam(base = {}) {
  const e = normExam({ ...defaultExam(), ...base, id: newId(), updated: Date.now() });
  saveExam(e);
  return e;
}
export const duplicateExam = (src) => createExam({ ...src, name: (src.name || "Sınav") + " (kopya)", key: [...src.key] });
export function deleteExam(id) {
  let list = listExams().filter((e) => e.id !== id);
  if (!list.length) list = [normExam({})];
  saveList(list);
  if (localStorage.getItem(K.examId) === id) localStorage.setItem(K.examId, list[0].id);
  return loadExam();
}
// Yedekten gelen sınavları birleştirir (aynı id'de daha yeni olan kazanır). Eklenen/güncellenen sayısını döndürür.
export function mergeExams(remote) {
  const list = listExams();
  let n = 0;
  for (const r of remote) {
    const i = list.findIndex((x) => x.id === r.id);
    if (i < 0) { list.push(normExam(r)); n++; }
    else if ((r.updated || 0) > (list[i].updated || 0)) { list[i] = normExam(r); n++; }
  }
  saveList(list);
  return n;
}
export function examResultCount(e) {
  return loadResults().filter((r) => (r.examId ? r.examId === e.id : !!e.name && r.examName === e.name)).length;
}
export const loadThreshold = () => Number(read(K.thr, 0.4)) || 0.4;
export const loadForm = () => (read(K.form, "dikey") === "yatay" ? "yatay" : "dikey");
export const saveForm = (f) => write(K.form, f);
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
// Aynı sınavda aynı okul no ile kaydedilmiş sonuç (exceptId hariç)
export function findResult(exam, no, exceptId) {
  const n = String(no ?? "").trim().replace(/^0+(?=\d)/, "");
  return loadResults().find((r) => r.id !== exceptId && String(r.number ?? "").trim().replace(/^0+(?=\d)/, "") === n
    && (r.examId ? r.examId === exam.id : r.examName === exam.name)) || null;
}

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