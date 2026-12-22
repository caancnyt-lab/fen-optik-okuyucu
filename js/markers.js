// Köşe işaretçisi (siyah kare) bulma ve sıkı doğrulama.
// Adaylar: 4 köşeli, dolu, kareye yakın konturlar. Seçilen 4 nokta düzgün bir dikdörtgen/perspektif olmalıdır.
const MARKER_MIN_FILL = 0.8;
const MARKER_MIN_SOLIDITY = 0.88;
const MARKER_MIN_ASPECT = 1 / 2.2;
const APPROX_EPS = 0.04;
const MAX_AREA_RATIO = 2.2;
const ANGLE_MIN = 70, ANGLE_MAX = 110;
const MAX_OPPOSITE_DEV = 0.25;

export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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

// Dört iç açı 70°–110°, karşılıklı kenarlar en çok %25 farklı olmalı.
export function isRectLike(q) {
  for (let i = 0; i < 4; i++) {
    const p = q[(i + 3) % 4], c = q[i], n = q[(i + 1) % 4];
    const ax = p.x - c.x, ay = p.y - c.y, bx = n.x - c.x, by = n.y - c.y;
    const l = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (!l) return false;
    const deg = (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / l))) * 180) / Math.PI;
    if (deg < ANGLE_MIN || deg > ANGLE_MAX) return false;
  }
  const dev = (a, b) => Math.abs(a - b) / Math.max(a, b);
  return dev(dist(q[0], q[1]), dist(q[3], q[2])) <= MAX_OPPOSITE_DEV && dev(dist(q[0], q[3]), dist(q[1], q[2])) <= MAX_OPPOSITE_DEV;
}

// Siyah kare adaylarını (src koordinatlarında) döndürür.
function collectCandidates(src) {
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

    // RETR_CCOMP: [next, prev, firstChild, parent]; delikler dış konturun çocuğudur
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
            const fill = (area - holes) / (w * h);
            if (!bigHole && solidity >= MARKER_MIN_SOLIDITY && fill >= MARKER_MIN_FILL) {
              const poly = T(new cv.Mat());
              cv.approxPolyDP(hull, poly, APPROX_EPS * cv.arcLength(hull, true), true);
              if (poly.rows === 4) {
                const m = cv.moments(c);
                cands.push({ x: m.m10 / m.m00 / scale, y: m.m01 / m.m00 / scale, area: area / (scale * scale) });
              }
            }
          }
        }
      }
      c.delete();
    }
    return cands;
  } finally {
    trash.forEach((m) => m.delete());
  }
}

// Dikey formda kenar ortalarındaki kareler doğrulama güvenini artırır (zorunlu değil).
function countMids(q, set, cands) {
  let n = 0;
  for (const [a, b] of [[q[0], q[3]], [q[1], q[2]]]) {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, tol = 0.12 * dist(a, b);
    if (cands.some((c) => !set.includes(c) && dist(c, mid) <= tol)) n++;
  }
  return n;
}

function combos(lists) {
  let out = [[]];
  for (const l of lists) out = out.flatMap((p) => l.map((x) => [...p, x]));
  return out;
}

// regions: [tl, tr, br, bl] için normalize [x0, y0, x1, y1] kutuları (canlı kamera); yoksa tüm görselde aranır.
// Dönüş: { corners } veya { error }, ayrıca { found: [{x,y}|null x4] } (yalnızca regions ile).
export function detectMarkers(src, layout, opts = {}) {
  const cands = collectCandidates(src), regions = opts.regions;
  let found, sets;
  if (regions) {
    const lists = regions.map(([x0, y0, x1, y1]) =>
      cands.filter((c) => c.x / src.cols >= x0 && c.x / src.cols <= x1 && c.y / src.rows >= y0 && c.y / src.rows <= y1)
        .sort((a, b) => b.area - a.area).slice(0, 3));
    found = lists.map((l) => l[0] || null);
    if (lists.some((l) => !l.length)) return { found, error: `Köşe işaretçileri bulunamadı (${found.filter(Boolean).length}/4).` };
    sets = combos(lists);
  } else {
    if (cands.length < 4) return { error: `Dört köşe işaretçisi bulunamadı (${cands.length}/4). Formun tamamı ve dört siyah kare görünmeli.` };
    const top = [...cands].sort((a, b) => b.area - a.area).slice(0, 12);
    sets = [];
    for (let a = 0; a < top.length; a++) for (let b = a + 1; b < top.length; b++)
      for (let c = b + 1; c < top.length; c++) for (let e = c + 1; e < top.length; e++) sets.push([top[a], top[b], top[c], top[e]]);
  }

  const ratio = layout.marker_size_norm?.[0], [qMin, qMax] = layout.quad_aspect || [1.15, 1.9];
  let best = null;
  for (const set of sets) {
    const areas = set.map((s) => s.area);
    if (Math.max(...areas) / Math.min(...areas) > MAX_AREA_RATIO) continue;
    const q = regions ? set : orderQuad(set);
    if (!q || !isRectLike(q)) continue;
    const h = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, v = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2, r = h / v;
    if (!((r >= qMin && r <= qMax) || (r >= 1 / qMax && r <= 1 / qMin))) continue;
    if (ratio) {
      const lng = Math.max(h, v), side = Math.sqrt(areas.reduce((x, y) => x + y, 0) / 4), exp = ratio * lng;
      if (side < 0.5 * exp || side > 2 * exp) continue;
    }
    const mids = layout.canvas ? countMids(q, set, cands) : 0, score = quadArea(q) * (1 + 0.1 * mids);
    if (!best || score > best.score) best = { q, score, mids };
  }
  if (!best) return { found, error: "Köşe işaretçileri düzgün bir dikdörtgen oluşturmuyor. Formu düz ve tamamen görünür tutun." };
  return { corners: best.q, mids: best.mids, found };
}
