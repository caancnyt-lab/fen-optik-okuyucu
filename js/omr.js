// OpenCV.js optik okuma hattı: köşe işaretçisi bulma -> perspektif düzeltme -> baloncuk ölçümü.
const INNER = 0.7; // yalnızca iç daire (yarıçapın %70'i) ölçülür
// İşaretçi adayı eleme (QR kod / barkod reddi)
const MARKER_MIN_FILL = 0.78;
const MARKER_MIN_SOLIDITY = 0.85;
const MARKER_MIN_ASPECT = 1 / 2.2; // en-boy oranı 0.45–2.2

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function orderQuad(pts) {
  const s = pts.map((p) => p.x + p.y);
  const d = pts.map((p) => p.x - p.y);
  const idx = [s.indexOf(Math.min(...s)), d.indexOf(Math.max(...d)), s.indexOf(Math.max(...s)), d.indexOf(Math.min(...d))];
  if (new Set(idx).size !== 4) return null;
  return idx.map((i) => pts[i]); // sol-üst, sağ-üst, sağ-alt, sol-alt
}

function quadArea(q) {
  let a = 0;
  for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; a += p.x * n.y - n.x * p.y; }
  return Math.abs(a) / 2;
}

// Standart tuval: yatay form 1000x707, dikey form layout.canvas (724x1000)
export const canvasSize = (layout) => (layout.canvas ? [layout.canvas.w, layout.canvas.h] : [1000, 707]);

// İşaretçi merkezlerinin tuvaldeki hedef konumları (tl, tr, br, bl).
// Yatay formda mm ölçüsünden, dikey formda doğrudan tuval köşelerinden.
function dstPoints(layout) {
  const [W, H] = canvasSize(layout);
  if (layout.canvas) return [{ x: 0, y: 0 }, { x: W - 1, y: 0 }, { x: W - 1, y: H - 1 }, { x: 0, y: H - 1 }];
  const m = layout.marker_centers_mm, sx = W / layout.form_mm.width, sy = H / layout.form_mm.height;
  return [m.tl, m.tr, m.br, m.bl].map((p) => ({ x: p[0] * sx, y: p[1] * sy }));
}

// Baloncuk id -> {x, y, r} (tuval pikseli)
export function geometry(layout) {
  const [tl, tr, , bl] = dstPoints(layout);
  const sx = tr.x - tl.x, sy = bl.y - tl.y, g = {};
  for (const b of layout.bubbles) g[b.id] = { x: tl.x + b.x * sx, y: tl.y + b.y * sy, r: layout.bubble_radius_norm[0] * sx };
  return g;
}

// src: RGBA Mat. Dönen köşeler src koordinatlarındadır: [tl, tr, br, bl] (henüz yön doğrulanmamış).
export function detectMarkers(src, layout) {
  const cv = window.cv, trash = [];
  const T = (m) => (trash.push(m), m);
  try {
    const scale = Math.min(1, 1000 / Math.max(src.cols, src.rows));
    const small = T(new cv.Mat());
    if (scale < 1) cv.resize(src, small, new cv.Size(Math.round(src.cols * scale), Math.round(src.rows * scale)), 0, 0, cv.INTER_AREA);
    else src.copyTo(small);
    const gray = T(new cv.Mat());
    cv.cvtColor(small, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
    const bin = T(new cv.Mat());
    cv.adaptiveThreshold(gray, bin, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 61, 12);
    const contours = T(new cv.MatVector()), hier = T(new cv.Mat());
    cv.findContours(bin, contours, hier, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);

    // Delikler (child contour) RETR_CCOMP ile dış konturun çocuğu olarak gelir: [next, prev, firstChild, parent]
    const hd = hier.data32S, maxArea = small.cols * small.rows * 0.05, cands = [];
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      if (hd[i * 4 + 3] === -1) {
        const area = cv.contourArea(c);
        if (area >= 100 && area <= maxArea) {
          const rr = cv.minAreaRect(c), w = rr.size.width, h = rr.size.height;
          if (w > 0 && h > 0 && Math.min(w, h) / Math.max(w, h) >= MARKER_MIN_ASPECT) {
            let holes = 0, bigHole = false;
            for (let k = hd[i * 4 + 2]; k !== -1; k = hd[k * 4]) {
              const ch = contours.get(k), ha = cv.contourArea(ch);
              ch.delete();
              holes += ha;
              if (ha > 0.03 * area) bigHole = true;
            }
            const hull = T(new cv.Mat());
            cv.convexHull(c, hull);
            const solidity = area / (cv.contourArea(hull) || 1);
            const fill = (area - holes) / (w * h); // döndürülmüş sınırlayıcı dikdörtgende siyah doluluk
            const peri = cv.arcLength(c, true), circ = (4 * Math.PI * area) / (peri * peri || 1); // daire ~1, kare ~0.79
            if (!bigHole && solidity >= MARKER_MIN_SOLIDITY && fill >= MARKER_MIN_FILL && circ < 0.9) {
              const m = cv.moments(c);
              cands.push({ x: m.m10 / m.m00 / scale, y: m.m01 / m.m00 / scale, area: area / (scale * scale) });
            }
          }
        }
      }
      c.delete();
    }
    if (cands.length < 4) return { error: `Dört köşe işaretçisi bulunamadı (${cands.length}/4). Formun tamamı ve dört siyah kare görünmeli.` };
    cands.sort((a, b) => b.area - a.area);
    // Dikey formda kenar ortalarında da kareler var (6 kare): en büyük alanlı dörtgen dıştaki 4 köşedir.
    const top = cands.slice(0, 12), ratio = layout.marker_size_norm?.[0], [qMin, qMax] = layout.quad_aspect || [1.15, 1.9];
    let best = null;
    for (let a = 0; a < top.length; a++) for (let b = a + 1; b < top.length; b++)
      for (let c = b + 1; c < top.length; c++) for (let e = c + 1; e < top.length; e++) {
        const set = [top[a], top[b], top[c], top[e]], areas = set.map((s) => s.area);
        if (Math.max(...areas) / Math.min(...areas) > 3) continue;
        const q = orderQuad(set);
        if (!q) continue;
        const h = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, v = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2, r = h / v;
        // Form yatay ya da dikey tutulmuş olabilir: oran aralığı ve tersi kabul edilir
        if (!((r >= qMin && r <= qMax) || (r >= 1 / qMax && r <= 1 / qMin))) continue;
        if (ratio) {
          const lng = Math.max(h, v), side = Math.sqrt(areas.reduce((x, y) => x + y, 0) / 4), exp = ratio * lng;
          if (side < 0.5 * exp || side > 2 * exp) continue;
        }
        const A = quadArea(q);
        if (!best || A > best.A) best = { q, A };
      }
    if (!best) return { error: "Köşe işaretçileri form oranına uymuyor. Formu düz ve tamamen görünür tutun." };
    return { corners: best.q };
  } finally {
    trash.forEach((m) => m.delete());
  }
}

function warp(src, quad, layout, interp) {
  const cv = window.cv, dst = dstPoints(layout), [W, H] = canvasSize(layout);
  const a = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flatMap((p) => [p.x, p.y]));
  const b = cv.matFromArray(4, 1, cv.CV_32FC2, dst.flatMap((p) => [p.x, p.y]));
  const M = cv.getPerspectiveTransform(a, b), out = new cv.Mat();
  cv.warpPerspective(src, out, M, new cv.Size(W, H), interp, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
  a.delete(); b.delete(); M.delete();
  return out;
}

// Düzleştirilmiş gri görüntüde baloncuk çemberleri (r) beyaz boşluktan (1.5r) belirgin koyu mu?
function ringContrast(gray, geo, W, H) {
  const cv = window.cv, er = new cv.Mat(), k = cv.Mat.ones(3, 3, cv.CV_8U);
  cv.erode(gray, er, k);
  k.delete();
  const px = (x, y) => er.ucharAt(Math.max(0, Math.min(H - 1, Math.round(y))), Math.max(0, Math.min(W - 1, Math.round(x))));
  let on = 0, off = 0, n = 0;
  for (const id in geo) {
    const { x, y, r } = geo[id];
    for (let k = 0; k < 8; k++) {
      const t = (k * Math.PI) / 4;
      on += px(x + r * Math.cos(t), y + r * Math.sin(t));
      off += px(x + 1.5 * r * Math.cos(t), y + 1.5 * r * Math.sin(t));
      n++;
    }
  }
  er.delete();
  return (off - on) / n;
}

function measure(warped, geo, W, H) {
  const cv = window.cv, gray = new cv.Mat(), bin = new cv.Mat();
  cv.cvtColor(warped, gray, cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray, gray, new cv.Size(3, 3), 0);
  cv.adaptiveThreshold(gray, bin, 255, cv.ADAPTIVE_THRESH_MEAN_C, cv.THRESH_BINARY_INV, 41, 12);
  const fills = {}, d = bin.data;
  for (const id in geo) {
    const { x, y, r } = geo[id], ri = r * INNER;
    let n = 0, s = 0;
    for (let yy = Math.floor(y - ri); yy <= Math.ceil(y + ri); yy++)
      for (let xx = Math.floor(x - ri); xx <= Math.ceil(x + ri); xx++) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        if ((xx - x) ** 2 + (yy - y) ** 2 <= ri * ri) { n++; if (d[yy * W + xx]) s++; }
      }
    fills[id] = n ? s / n : 0;
  }
  gray.delete(); bin.delete();
  return fills;
}

// Ad/Soyad bölgesi (üst) boş-çerçeveli, baloncuklar alt bölgede yoğundur: alt - üst koyuluk farkı
function bandScore(gray, bands, W, H) {
  const cv = window.cv, y1 = Math.round(bands.top * H), y2 = Math.round(bands.bottom * H);
  const top = gray.roi(new cv.Rect(0, 0, W, y1)), bot = gray.roi(new cv.Rect(0, y2, W, H - y2));
  const s = 255 - cv.mean(bot)[0] - (255 - cv.mean(top)[0]);
  top.delete(); bot.delete();
  return s;
}

// Tam hat. src: RGBA Mat. Dönüş: { error } veya { canvas, fills, corners, lowConfidence, layout }
export function process(src, layout) {
  const cv = window.cv, det = detectMarkers(src, layout);
  if (det.error) return { error: det.error };
  const q = det.corners, geo = geometry(layout), [W, H] = canvasSize(layout);
  const imgLandscape = dist(q[0], q[1]) + dist(q[3], q[2]) >= dist(q[0], q[3]) + dist(q[1], q[2]);
  const rots = imgLandscape === W >= H ? [0, 2] : [1, 3]; // 180° belirsizliği çemberler (ve üst/alt bölge) ile çözülür
  const gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  const tries = [];
  for (const k of rots) {
    const quad = [0, 1, 2, 3].map((i) => q[(i + k) % 4]);
    const wg = warp(gray, quad, layout, cv.INTER_LINEAR);
    tries.push({ quad, score: ringContrast(wg, geo, W, H), band: layout.orient_bands ? bandScore(wg, layout.orient_bands, W, H) : 0 });
    wg.delete();
  }
  gray.delete();
  let best = tries[0];
  const other = tries[1], close = Math.abs(best.score - other.score) < 5;
  if (close && layout.orient_bands ? other.band > best.band : other.score > best.score) best = other;
  const warped = warp(src, best.quad, layout, cv.INTER_LINEAR);
  const fills = measure(warped, geo, W, H);
  const canvas = document.createElement("canvas");
  cv.imshow(canvas, warped);
  warped.delete();
  return { canvas, fills, corners: best.quad, lowConfidence: best.score < 20, layout };
}
