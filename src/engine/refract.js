// Refraction of live page content. Only Chromium runs SVG filters inside backdrop-filter; other engines get the
// same material over a plain blur, or true refraction everywhere through the `backdrop` attribute.
import { OPTICS, bezelShift, foldGuard } from './renderer.js';

export const refracts = (() => {
  try { return CSS.supports('backdrop-filter', 'url(#a)') && (navigator.userAgentData?.brands || []).some((b) => /Chrom/.test(b.brand)); }
  catch { return false; }
})();

const cache = new Map();
/** Displacement picture for a rounded rectangle: R = x, G = y, 0.5 = no shift. */
export function displacementMap(w, h, radius, edge, amount) {
  const key = [w, h, radius, edge, amount].map((v) => v.toFixed(2)).join('|');
  if (cache.has(key)) return cache.get(key);
  const k = Math.min(2, 1400 / Math.max(w, h)), W = Math.max(2, Math.round(w * k)), H = Math.max(2, Math.round(h * k));
  const r = Math.min(radius, w / 2, h / 2), B = Math.max(1, Math.min(edge, Math.min(w, h) / 2)), A = foldGuard(OPTICS, 1) * amount;
  const off = new Float32Array(W * H * 2);
  let peak = 0.5;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = (x + 0.5) / k - w / 2, py = (y + 0.5) / k - h / 2, sx = Math.sign(px) || 1, sy = Math.sign(py) || 1;
    const qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
    let within, nx, ny;
    if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; within = r - l; nx = qx / l; ny = qy / l; }
    else {
      const a = r - qx, b = r - qy, d = Math.max(-1, Math.min(1, (b - a) / B));      // smooth the diagonal crease
      within = Math.min(a, b); nx = Math.max(0, d) || (a < b ? 1 : 0); ny = nx ? 1 - nx : 1;
      const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    }
    if (within <= 0) continue;
    const D = B * bezelShift(Math.min(1, within / B), ...OPTICS) * A, i = (y * W + x) * 2;
    off[i] = -nx * sx * D; off[i + 1] = -ny * sy * D;
    peak = Math.max(peak, Math.abs(off[i]), Math.abs(off[i + 1]));
  }
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'), img = ctx.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    img.data[i * 4] = Math.round(255 * (0.5 + off[i * 2] / (2 * peak)));
    img.data[i * 4 + 1] = Math.round(255 * (0.5 + off[i * 2 + 1] / (2 * peak)));
    img.data[i * 4 + 2] = 128; img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const out = { url: c.toDataURL(), scale: 2 * peak };
  if (cache.size > 40) cache.delete(cache.keys().next().value);
  cache.set(key, out);
  return out;
}
