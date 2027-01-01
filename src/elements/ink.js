// A picture of a small piece of the page: words, icons, filled boxes. While a surface opens, its content is this picture, so
// the glass can magnify, blur and bend it; at rest the real elements take over in the same place.
import { icon } from './labels.js';

/** The tick in front of a chosen item, 24 x 24. Also drawn here, since a mask in CSS cannot be copied. */
export const TICK = 'M5.2 12.9 9.7 17.6 18.8 6.6';
const EDGE = 3;                                             // empty px around, so the last row of the texture stays clear

export function inkOf(box, dpr, later) {
  const o = box.getBoundingClientRect(), k = o.width / box.offsetWidth || 1, w = box.offsetWidth, h = box.offsetHeight;
  const canvas = document.createElement('canvas'); canvas.width = Math.ceil((w + 2 * EDGE) * dpr); canvas.height = Math.ceil((h + 2 * EDGE) * dpr);
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, EDGE * dpr, EDGE * dpr);
  const at = (r) => ({ x: (r.left - o.left) / k, y: (r.top - o.top) / k, w: r.width / k, h: r.height / k });

  function words(node, alpha) {
    const text = node.data, s = getComputedStyle(node.parentElement), range = document.createRange(), lines = [];
    for (const m of text.matchAll(/\S+/g)) {
      range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length);
      const r = at(range.getBoundingClientRect()), l = lines.at(-1);
      if (!r.w) continue;
      if (l && Math.abs(l.y - r.y) < 2) l.text += ` ${m[0]}`; else lines.push({ ...r, text: m[0] });
    }
    ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; ctx.fillStyle = s.color; ctx.globalAlpha = alpha; ctx.textAlign = 'left';
    if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
    for (const l of lines) { const m = ctx.measureText(l.text), a = m.fontBoundingBoxAscent; ctx.fillText(l.text, l.x, l.y + (l.h - a - m.fontBoundingBoxDescent) / 2 + a); }
  }
  function walk(node, alpha) {
    if (node.nodeType === 3) { if (node.data.trim()) words(node, alpha); return; }
    if (node.nodeType !== 1 || node.localName === 'style') return;
    if (node.localName === 'slot') { for (const n of node.assignedNodes({ flatten: true })) walk(n, alpha); return; }
    const s = getComputedStyle(node);
    if (s.display === 'none' || s.visibility === 'hidden') return;
    const a = alpha * parseFloat(s.opacity), r = at(node.getBoundingClientRect());
    if (a < 0.01) return;
    ctx.globalAlpha = a;
    if (node.localName === 'svg') { const img = icon(node, s.color, Math.ceil(r.w * dpr), Math.ceil(r.h * dpr), later); if (img.complete && img.naturalWidth) ctx.drawImage(img, r.x, r.y, r.w, r.h); return; }
    if (!/^rgba\(.*, 0\)$|^transparent$/.test(s.backgroundColor)) { ctx.fillStyle = s.backgroundColor; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, Math.min(parseFloat(s.borderTopLeftRadius) || 0, r.w / 2, r.h / 2)); ctx.fill(); }
    if (node.getAttribute('aria-checked') === 'true') { ctx.save(); ctx.translate(r.x + 9, r.y + r.h / 2 - 12); ctx.strokeStyle = s.color; ctx.lineWidth = 2.1; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(new Path2D(TICK)); ctx.restore(); }
    for (const n of node.childNodes) walk(n, a);
  }
  for (const n of box.childNodes) walk(n, 1);
  return { canvas, edge: EDGE };
}
