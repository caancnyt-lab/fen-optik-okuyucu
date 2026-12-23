import * as store from "./storage.js";
import { applyGold, parseKeyString } from "./grading.js";
import { duplicateDialog, pickStudent, pad3 } from "./dialogs.js";

export const configured = () => { const c = store.loadConfig(); return !!(c.url && c.token); };
// Gönderilmesi gereken kayıtlar: henüz gönderilmemiş ya da hata almış olanlar
export const isQueued = (r) => ["none", "pending", "error"].includes(r.sync || "none");

async function call(payload) {
  const c = store.loadConfig();
  let res;
  try {
    // text/plain: CORS ön kontrolü (preflight) tetiklenmez
    res = await fetch(c.url.trim(), {
      method: "POST", redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...payload, token: c.token.trim() }),
    });
  } catch {
    throw Object.assign(new Error("İnternet bağlantısı yok ya da adrese ulaşılamıyor."), { network: true });
  }
  try { return await res.json(); } catch {
    throw new Error('Sunucudan geçersiz yanıt. Web App erişimi "Herkes" olmalı ve adres /exec ile bitmelidir.');
  }
}

export const ping = () => call({ action: "ping" });

export async function studentHistory(studentId) {
  const d = await call({ action: "studentHistory", studentId });
  if (!d.ok) throw new Error(d.message || d.status);
  return d;
}

// Geçmiş sınav kaydını düzenler (ham cevaplarla ya da doğrudan puanla)
export async function updateStudentExam(p) {
  const d = await call({ action: "updateStudentExam", ...p });
  if (!d.ok) throw new Error(d.message || d.status);
  return d;
}

// Öğrenci/sınıf listesini çekip önbelleğe alır
export async function refreshRoster() {
  const d = await call({ action: "roster" });
  if (!d.ok) throw new Error(d.message || d.status);
  store.saveRoster({ classes: d.classes || [], students: d.students || [], at: Date.now() });
  return d;
}

const arr = (s) => [...(s || "")].map((ch) => (ch === "-" ? "" : ch));

// Kayıtlı sınavların Google E-Tablolar yedeği (Sinavlar sekmesi)
const examPayload = (e) => ({ id: e.id, name: e.name, date: e.date, count: e.count, form: e.form, classes: e.classes, key: e.key, updated: e.updated });
export async function backupExam(e) {
  const d = await call({ action: "saveExam", exam: examPayload(e) });
  if (!d.ok) throw new Error(d.message || d.status);
  return d;
}
export async function restoreExams() {
  const d = await call({ action: "listExams" });
  if (!d.ok) throw new Error(d.message || d.status);
  return { added: store.mergeExams(d.exams || []), total: (d.exams || []).length };
}
export async function deleteRemoteExam(id) {
  const d = await call({ action: "deleteExam", id });
  if (!d.ok) throw new Error(d.message || d.status);
  return d;
}

function toPayload(r, extra) {
  return {
    action: "saveResult", ...extra,
    quiz: { name: r.examName, className: r.className, created: r.date, count: r.count, key: parseKeyString(r.key) },
    student: { id: r.number },
    answers: arr(r.answers), correct: applyGold(r.correct, r.count, r.gold).final, rawCorrect: r.correct, wrong: r.wrong, blank: r.blank, score: applyGold(r.correct, r.count, r.gold).score, gold: r.gold || 0,
  };
}

// Tek kaydı gönderir; yinelenen / listede olmayan öğrenci için kullanıcıya sorar.
// Ağ hatasında istisna fırlatır (kayıt kuyrukta kalır).
export async function sendOne(r, base = {}) {
  const extra = { ...base };
  for (let i = 0; i < 3; i++) {
    const d = await call(toPayload(r, extra));
    if (d.ok) {
      store.updateResult(r.id, { sync: "sent", syncMsg: d.message || "", syncedAt: Date.now() });
      return { status: d.status, message: d.message };
    }
    if (d.status === "duplicate" && !extra.overwrite) {
      const choice = await duplicateDialog({ number: r.number, name: d.existing?.name || r.studentName, score: d.existing?.percent });
      if (choice === "overwrite") { extra.overwrite = true; continue; }
      if (choice === "reassign") {
        const ex = store.listExams().find((x) => x.id === r.examId);
        const st = await pickStudent({ classes: ex?.classes || [] });
        if (st) {
          const patch = { number: pad3(st.id), studentName: `${st.ad} ${st.soyad}`, className: st.sinif };
          Object.assign(r, patch); store.updateResult(r.id, patch);
          continue;
        }
      }
      store.updateResult(r.id, { sync: "skipped", syncMsg: "Çift kayıt; güncellenmedi" });
      return { status: "skipped", message: "Güncellenmedi." };
    }
    if (d.status === "not_found" && !extra.allowUnknown) {
      if (confirm(`Okul no ${r.number} öğrenci listesinde yok. Yine de eklensin mi?`)) { extra.allowUnknown = true; continue; }
      store.updateResult(r.id, { sync: "skipped", syncMsg: "Listede yok; eklenmedi" });
      return { status: "skipped", message: "Eklenmedi." };
    }
    store.updateResult(r.id, { sync: "error", syncMsg: d.message || d.status });
    return { status: "error", message: d.message || d.status };
  }
  return { status: "error", message: "Beklenmeyen durum." };
}

export async function flushQueue(onProgress) {
  const todo = store.loadResults().filter(isQueued);
  const out = { total: todo.length, sent: 0, failed: 0, skipped: 0, offline: false };
  for (const [i, r] of todo.entries()) {
    onProgress?.(i + 1, todo.length);
    try {
      const s = await sendOne(r);
      if (s.status === "error") out.failed++; else if (s.status === "skipped") out.skipped++; else out.sent++;
    } catch (e) {
      if (e.network) { out.offline = true; break; }
      store.updateResult(r.id, { sync: "error", syncMsg: e.message });
      out.failed++;
    }
  }
  return out;
}

