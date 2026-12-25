import * as store from "./storage.js";
import * as sync from "./sync.js";
import * as omr from "./omr.js";
import * as paperStore from "./paper-store.js";
import { OPTS, readSheet, grade, answerString, applyGold, serializeKey } from "./grading.js";
import { duplicateDialog, pickStudent, pad3 } from "./dialogs.js";

const COL = { g: "#16a34a", r: "#dc2626", o: "#f59e0b", b: "#2563eb", p: "#7c3aed" };

export function init(ctx) {
  const $ = (id) => document.getElementById(id);
  const canvas = $("review-canvas"), g = canvas.getContext("2d");
  let geo = omr.geometry(ctx.layout);
  let sheet = null, purpose = "student", read = null, graded = null, gold = 0;

  const disc = (id, color) => {
    const p = geo[id]; g.globalAlpha = 0.5; g.fillStyle = color;
    g.beginPath(); g.arc(p.x, p.y, p.r * 1.05, 0, 7); g.fill();
    g.globalAlpha = 1; g.strokeStyle = color; g.lineWidth = 3; g.stroke();
  };
  const ring = (id, color, k = 1.4) => {
    const p = geo[id]; g.strokeStyle = color; g.lineWidth = 3;
    g.beginPath(); g.arc(p.x, p.y, p.r * k, 0, 7); g.stroke();
  };

  function numberText() {
    return read.digits.map((d) => d.value).join("");
  }

  function compute() {
    const thr = Number($("thr").value);
    $("thr-val").textContent = thr.toFixed(2);
    read = readSheet(sheet.fills, thr);
    graded = grade(read, ctx.exam.key, ctx.exam.count);
    draw();
    summarize();
  }

  function draw() {
    g.drawImage(sheet.canvas, 0, 0);
    const key = ctx.exam.key;
    for (let n = 1; n <= ctx.exam.count; n++) {
      const r = read.q[n], res = graded.items[n - 1], id = (L) => `q${n}${L}`;
      if (r.status === "ok") {
        if (purpose === "key") disc(id(r.value), COL.g);
        else if (res === "correct") disc(id(r.value), COL.g);
        else if (res === "wrong") { disc(id(r.value), COL.r); [...key[n - 1]].forEach((L) => ring(id(L), COL.g)); }
        else disc(id(r.value), COL.p);
      } else {
        r.marks.forEach((L) => disc(id(L), COL.o));
        OPTS.forEach((L) => ring(id(L), COL.o, 1.3));
      }
    }
    read.digits.forEach((d, i) => {
      d.marks.forEach((v) => disc(`n${i + 1}d${v}`, COL.b));
      if (d.status !== "ok") {
        const a = geo[`n${i + 1}d0`], z = geo[`n${i + 1}d9`];
        g.strokeStyle = COL.o; g.lineWidth = 3;
        g.strokeRect(a.x - a.r * 1.6, a.y - a.r * 1.6, a.r * 3.2, z.y - a.y + a.r * 3.2);
      }
    });
  }

  function summarize() {
    const warns = [];
    const bad = [];
    for (let n = 1; n <= ctx.exam.count; n++) {
      const s = read.q[n].status;
      if (s !== "ok") bad.push(`${n}${s === "double" ? " (çift)" : ""}`);
    }
    if (purpose === "key") {
      const ok = read.q.slice(1, ctx.exam.count + 1).filter((r) => r.status === "ok").length;
      $("stats").innerHTML = `<div class="score"><b>${ok}</b>Okunan</div><div><b>${ctx.exam.count - ok}</b>Okunamayan</div><div><b>${ctx.exam.count}</b>Soru</div><div></div>`;
    } else {
      const s = graded, gd = applyGold(s.correct, ctx.exam.count, gold);
      const badge = gd.applied ? `<span class="badge">+${gd.applied} Altın Kart</span>` : "";
      $("stats").innerHTML = `<div><b>${gd.final}</b>Doğru${badge}</div><div><b>${s.wrong}</b>Yanlış</div><div><b>${s.blank}</b>Boş${s.double ? ` (${s.double} çift)` : ""}</div><div class="score"><b>${gd.score}</b>Puan /100</div>`;
      const gi = $("gold-info");
      gi.hidden = !gold;
      gi.textContent = gold ? `Ham doğru ${s.correct} → ${gd.final}. Yanlış/boş toplamından ${gd.applied} düşüldü (${s.wrong + s.blank} → ${s.wrong + s.blank - gd.applied}).` : "";
      if (s.missingKey) warns.push(`Cevap anahtarında ${s.missingKey} soru eksik (yanlış sayıldı).`);
    }
    $("issues").textContent = bad.length ? `Boş/çift işaretli sorular: ${bad.join(", ")}` : "Tüm sorular net okundu.";
    if (sheet.lowConfidence) warns.push("Form hizası düşük güvenle doğrulandı; sonuçları kontrol edin.");
    const nw = $("no-warn");
    nw.hidden = !warns.length;
    nw.textContent = warns.join(" ");
  }

  let student = null, pinned = null;
  function updateNumber() {
    const v = $("student-no").value;
    $("btn-save").disabled = v.length !== 3;
    const box = $("stu-info");
    student = null;
    box.className = "stu";
    if (purpose === "key" || v.length !== 3) { box.hidden = true; return; }
    const sel = ctx.exam.classes || [];
    student = pinned && pad3(pinned.id) === v ? pinned : store.findStudent(v, sel);
    box.hidden = false;
    if (!student) {
      const has = store.loadRoster().students.length;
      box.classList.add("none");
      box.textContent = has ? `⚠ No ${v} öğrenci listesinde yok — numarayı kontrol edin.` : "Öğrenci listesi yok (Ayarlar → Sınıf Listesini Yenile).";
      return;
    }
    box.textContent = `👤 ${student.ad} ${student.soyad} · ${student.sinif}`;
    if (sel.length && !sel.includes(student.sinif)) {
      box.classList.add("alert");
      box.textContent = `⚠ ${student.ad} ${student.soyad} · Bu öğrenci ${student.sinif} sınıfında, seçili sınıflarda (${sel.join(", ")}) değil — numarayı kontrol edin.`;
    }
  }

  $("thr").oninput = (e) => { store.saveThreshold(Number(e.target.value)); const keep = $("student-no").value, auto = numberText(); compute(); if (keep === auto || keep === "") { $("student-no").value = numberText(); } updateNumber(); };
  $("student-no").oninput = (e) => { pinned = null; e.target.value = e.target.value.replace(/\D/g, "").slice(0, 3); updateNumber(); };

  $("gold-seg").onclick = (e) => {
    const b = e.target.closest("[data-gold]"); if (!b) return;
    setGold(Number(b.dataset.gold)); summarize();
  };
  function setGold(v) {
    gold = v;
    $("gold-seg").querySelectorAll("button").forEach((x) => x.classList.toggle("on", Number(x.dataset.gold) === v));
  }

  $("btn-discard").onclick = () => { sheet = null; ctx.show("scan"); };

  $("btn-save").onclick = async () => {
    const e = ctx.exam, cfg = store.loadConfig(), btn = $("btn-save");
    if (sync.configured() && !e.name.trim()) return ctx.toast("Google'a göndermek için Sınav Adı gerekli (Sınav sekmesi).");
    btn.disabled = true;
    let dupe = null, no;
    try {
      for (;;) {
        no = $("student-no").value;
        dupe = store.findResult(e, no);
        if (!dupe) break;
        const choice = await duplicateDialog({ number: no, name: dupe.studentName || (student ? `${student.ad} ${student.soyad}` : ""), score: dupe.score });
        if (choice === "cancel") return;
        if (choice === "overwrite") break;
        const st = await pickStudent({ classes: e.classes });
        if (st) assign(st);
      }
    } finally { updateNumber(); }
    const gd = applyGold(graded.correct, e.count, gold);
    const fields = {
      examId: e.id, examName: e.name, className: student?.sinif || (e.classes?.length === 1 ? e.classes[0] : ""), studentName: student ? `${student.ad} ${student.soyad}` : "", date: e.date, count: e.count, number: no,
      answers: answerString(read, e.count), key: serializeKey(e.key, e.count),
      correct: graded.correct, wrong: graded.wrong, blank: graded.blank, score: gd.score, gold,
      sync: sync.configured() && cfg.auto ? "pending" : "none", syncMsg: "",
    };
    const rec = dupe ? store.updateResult(dupe.id, fields) : store.addResult(fields);
    // İşaretli kâğıt görselini sessizce sakla (başarısızlık ana kaydı engellemez)
    try { paperStore.savePaper(e.id, no, canvas); } catch { /* sessiz */ }
    sheet = null; ctx.show("scan");
    ctx.toast("✓ Kaydedildi");
    if (rec.sync === "pending") {
      try {
        const s = await sync.sendOne(rec, dupe ? { overwrite: true } : {});
        ctx.toast(s.status === "error" ? `No ${no}: Google hatası – ${s.message}` : "✓ Kaydedildi");
      } catch (err) {
        ctx.toast(err.network ? `No ${no} kaydedildi; internet yok, Bekleyenler'de.` : `No ${no}: ${err.message}`);
        store.updateResult(rec.id, { sync: "error", syncMsg: err.message });
      }
    }
  };

  function assign(st) {
    pinned = st;
    $("student-no").value = pad3(st.id);
    updateNumber();
  }
  $("btn-pick").onclick = async () => {
    const st = await pickStudent({ classes: ctx.exam.classes });
    if (st) assign(st);
  };

  $("btn-apply-key").onclick = () => {
    const skipped = [];
    for (let n = 1; n <= ctx.exam.count; n++) {
      const r = read.q[n];
      if (r.status === "ok") ctx.exam.key[n - 1] = r.value; else skipped.push(n);
    }
    store.saveExam(ctx.exam); ctx.examChanged?.();
    ctx.purpose = "student";
    ctx.toast(skipped.length ? `Anahtar uygulandı. Okunamayan sorular: ${skipped.join(", ")}` : "Cevap anahtarı kâğıttan okundu.");
    ctx.show("exam");
  };

  ctx.showReview = (result, p) => {
    sheet = result; purpose = p; setGold(0);
    geo = omr.geometry(result.layout || ctx.layout);
    $("gold-seg").hidden = p === "key";
    canvas.width = result.canvas.width; canvas.height = result.canvas.height;
    $("thr").value = store.loadThreshold();
    $("btn-save").hidden = p === "key";
    $("btn-apply-key").hidden = p !== "key";
    pinned = null;
    $("no-row").hidden = p === "key";
    compute();
    $("student-no").value = numberText();
    updateNumber();
    ctx.show("review");
    window.scrollTo(0, 0);
  };

  return {};
}
