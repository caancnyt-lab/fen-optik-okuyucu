// OpenCV.js optik okuma hattı: köşe işaretçisi bulma -> perspektif düzeltme -> baloncuk ölçümü.
export const W = 1000;
export const H = 707;
const INNER = 0.7; // yalnızca iç daire (yarıçapın %70'i) ölçülür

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

// layout.json'daki işaretçi merkezlerinin 1000x707 tuvaldeki hedef konumları (tl, tr, br, bl)
function dstPoints(layout) {
  const m = layout.marker_centers_mm, sx = W / layout.form_mm.width, sy = H / layout.form_mm.height;
  return [m.tl, m.tr, m.br, m.bl].map((p) => ({ x: p[0] * sx, y: p[1] * sy }));
}

// Baloncuk id -> {x, y, r} (1000x707 piksel)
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
    cv.findContours(bin, contours, hier, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const maxArea = small.cols * small.rows * 0.05, cands = [];
    for (let i = 0; i < contours.size(); i++) {
      const c = contours.get(i);
      const area = cv.contourArea(c);
      if (area >= 100 && area <= maxArea) {
        const rr = cv.minAreaRect(c), w = rr.size.width, h = rr.size.height;
        if (w > 0 && h > 0 && Math.min(w, h) / Math.max(w, h) > 0.7 && area / (w * h) > 0.85) {
          const m = cv.moments(c);
          cands.push({ x: m.m10 / m.m00 / scale, y: m.m01 / m.m00 / scale, area: area / (scale * scale) });
        }
      }
      c.delete();
    }
    if (cands.length < 4) return { error: `Dört köşe işaretçisi bulunamadı (${cands.length}/4). Formun tamamı ve dört siyah kare görünmeli.` };
    cands.sort((a, b) => b.area - a.area);
    const top = cands.slice(0, 10), ratio = layout.marker_size_norm[0];
    let best = null;
    for (let a = 0; a < top.length; a++) for (let b = a + 1; b < top.length; b++)
      for (let c = b + 1; c < top.length; c++) for (let e = c + 1; e < top.length; e++) {
        const set = [top[a], top[b], top[c], top[e]], areas = set.map((s) => s.area);
        if (Math.max(...areas) / Math.min(...areas) > 3) continue;
        const q = orderQuad(set);
        if (!q) continue;
        const h = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, v = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
        const lng = Math.max(h, v), r = lng / Math.min(h, v);
        if (r < 1.15 || r > 1.9) continue;
        const side = Math.sqrt(areas.reduce((x, y) => x + y, 0) / 4), exp = ratio * lng;
        if (side < 0.5 * exp || side > 2 * exp) continue;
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
  const cv = window.cv, dst = dstPoints(layout);
  const a = cv.matFromArray(4, 1, cv.CV_32FC2, quad.flatMap((p) => [p.x, p.y]));
  const b = cv.matFromArray(4, 1, cv.CV_32FC2, dst.flatMap((p) => [p.x, p.y]));
  const M = cv.getPerspectiveTransform(a, b), out = new cv.Mat();
  cv.warpPerspective(src, out, M, new cv.Size(W, H), interp, cv.BORDER_CONSTANT, new cv.Scalar(255, 255, 255, 255));
  a.delete(); b.delete(); M.delete();
  return out;
}

// Düzleştirilmiş gri görüntüde baloncuk çemberleri (r) beyaz boşluktan (1.5r) belirgin koyu mu?
function ringContrast(gray, geo) {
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

function measure(warped, geo) {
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

// Tam hat. src: RGBA Mat. Dönüş: { error } veya { canvas, fills, corners, lowConfidence }
export function process(src, layout) {
  const cv = window.cv, det = detectMarkers(src, layout);
  if (det.error) return { error: det.error };
  const q = det.corners, geo = geometry(layout);
  const landscape = dist(q[0], q[1]) + dist(q[3], q[2]) >= dist(q[0], q[3]) + dist(q[1], q[2]);
  const rots = landscape ? [0, 2] : [1, 3]; // 180° belirsizliği baloncuk çemberleriyle çözülür
  const gray = new cv.Mat();
  cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
  let best = null;
  for (const k of rots) {
    const quad = [0, 1, 2, 3].map((i) => q[(i + k) % 4]);
    const wg = warp(gray, quad, layout, cv.INTER_LINEAR);
    const score = ringContrast(wg, geo);
    wg.delete();
    if (!best || score > best.score) best = { quad, score };
  }
  gray.delete();
  const warped = warp(src, best.quad, layout, cv.INTER_LINEAR);
  const fills = measure(warped, geo);
  const canvas = document.createElement("canvas");
  cv.imshow(canvas, warped);
  warped.delete();
  return { canvas, fills, corners: best.quad, lowConfidence: best.score < 20 };
}
