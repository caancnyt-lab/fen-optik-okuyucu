// Okunan optik kâğıt görselleri (işaretli) için IndexedDB deposu. Hatalarda sessizce geçer.
import * as store from "./storage.js";

const DB = "optik_papers", STORE = "papers";
const MAX_W = 520, QUALITY = 0.68;

let dbp;
function open() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      try {
        const req = indexedDB.open(DB, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      } catch (e) { reject(e); }
    });
    dbp.catch(() => { dbp = null; });
  }
  return dbp;
}

const pad = (v) => String(v ?? "").trim().replace(/\D/g, "").padStart(3, "0").slice(-3);
export const paperKey = (examId, studentId, profileId = store.activeProfile().id) => `${profileId}::${examId}::${pad(studentId)}`;

function run(mode, fn) {
  return open().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode), req = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(req ? req.result : undefined);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

// Canvas'ı (üzerindeki işaretlerle) en fazla 520 px genişliğe ölçekleyip JPEG olarak kaydeder.
// Çizim senkron yapılır; çağıran canvas'ı hemen sonra değiştirse de görsel etkilenmez.
export async function savePaper(examId, studentId, canvas) {
  try {
    const w = Math.min(MAX_W, canvas.width), h = Math.round((canvas.height * w) / canvas.width);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(canvas, 0, 0, w, h);
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", QUALITY));
    if (!blob) return false;
    await run("readwrite", (s) => s.put(blob, paperKey(examId, studentId)));
    return true;
  } catch { return false; }
}

export async function getPaper(examId, studentId) {
  try { return (await run("readonly", (s) => s.get(paperKey(examId, studentId)))) || null; } catch { return null; }
}

export async function removePaper(examId, studentId) {
  try { await run("readwrite", (s) => s.delete(paperKey(examId, studentId))); } catch { /* sessiz */ }
}

// Öğrenci numarası değişince görseli yeni anahtara taşır
export async function movePaper(examId, fromId, toId) {
  if (pad(fromId) === pad(toId)) return;
  const b = await getPaper(examId, fromId);
  if (!b) return;
  try { await run("readwrite", (s) => s.put(b, paperKey(examId, toId))); await removePaper(examId, fromId); } catch { /* sessiz */ }
}
