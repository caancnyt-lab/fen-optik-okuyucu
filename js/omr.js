// OpenCV.js optik okuma hattı: köşe işaretçisi bulma -> perspektif düzeltme -> baloncuk ölçümü.
import { detectMarkers, dist } from "./markers.js";
export { detectMarkers };

const INNER = 0.7; // yalnızca iç daire (yarıçapın %70'i) ölçülür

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
export function process(src, layout, opts = {}) {
  const cv = window.cv, det = detectMarkers(src, layout, opts);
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
