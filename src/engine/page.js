// The picture behind a control: whatever its `backdrop` attribute names (img, canvas, video).
import { scratch } from './renderer.js';

/** A canvas may bring a method `glassPaint(ctx, x, y, w, h)` that paints just that piece of itself (CSS px from its corner). */
const paints = (el) => typeof el.glassPaint === 'function';

export class Page {
  constructor(owner) { this.owner = owner; this.version = 0; this.el = null; this.tainted = false; this.video = false; this.at = ''; }
  /** Something may have been redrawn in there. */
  changed() { this.version++; }

  /** Find the element and where it lies under the control. null: nothing usable. */
  locate(g) {
    this.video = false;
    const sel = this.owner.getAttribute('backdrop');
    if (!sel) return null;
    if (this.sel !== sel) { this.sel = sel; this.el = null; this.tainted = false; this.version++; this.owner._lumaAt = 0; this.owner._probe = null; }
    if (this.tainted) return null;
    if (!this.el?.isConnected) { try { this.el = document.querySelector(sel); } catch { this.el = null; } }
    const el = this.el;
    if (!el) return null;
    const nw = el.videoWidth || el.naturalWidth || el.width, nh = el.videoHeight || el.naturalHeight || el.height;
    if (!nw || !nh || (el.tagName === 'IMG' && !el.complete)) {
      if (el !== this.waiting) { this.waiting = el; el.addEventListener(el.tagName === 'VIDEO' ? 'loadeddata' : 'load', () => this.owner.invalidate(), { once: true }); }
      return null;
    }
    this.video = el.tagName === 'VIDEO' && !el.paused;
    const b = el.getBoundingClientRect();
    this.g = g; this.b = b; this.nw = nw; this.nh = nh;
    this.at = this.place(g.rect, b);
    return this;
  }
  /** Where the control lies over its backdrop, as a word to compare: the same word means nothing moved. */
  place(r, b) { return `${(r.left - b.left).toFixed(1)}|${(r.top - b.top).toFixed(1)}|${r.width.toFixed(1)}|${b.width.toFixed(1)}|${b.height.toFixed(1)}`; }
  moved(box) { return !!this.el?.isConnected && this.at !== '' && this.at !== this.place(box.getBoundingClientRect(), this.el.getBoundingClientRect()); }

  /** Paint the piece x, y, w, h (px from the backdrop's corner) at the same place of `ctx`. */
  paint(ctx, x, y, w, h) {
    const { el, b, nw, nh } = this;
    if (paints(el)) { const k = b.width / (el.clientWidth || b.width) || 1; ctx.save(); ctx.scale(k, k); el.glassPaint(ctx, x / k, y / k, w / k, h / k); ctx.restore(); return; }
    const fit = el.tagName === 'CANVAS' ? 'fill' : getComputedStyle(el).objectFit;
    let iw = b.width, ih = b.height;
    if (fit === 'cover' || fit === 'contain') { const k = Math[fit === 'cover' ? 'max' : 'min'](iw / nw, ih / nh); iw = nw * k; ih = nh * k; }
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, b.width, b.height); ctx.clip();
    ctx.drawImage(el, (b.width - iw) / 2, (b.height - ih) / 2, iw, ih); ctx.restore();
  }

  /**
   * For the renderer: make sure the piece under `need` (control px) is on the GPU and say where. The texture is kept in the
   * backdrop's own coordinates, so a control that moves over a picture that stands still sends nothing.
   */
  bind(texture, need, scale, frost) {
    const { g, b, el } = this, kx = g.rect.width / g.w || 1, ky = g.rect.height / g.h || 1, dx = g.rect.left - b.left, dy = g.rect.top - b.top;
    const own = el.tagName === 'CANVAS' ? el.width / (el.clientWidth || b.width) : 3;          // no finer than the source
    const fine = Math.min(scale / kx, own, frost >= 1.2 ? 1.5 : frost >= 0.6 ? 2 : 3), x0 = dx + need.x * kx, y0 = dy + need.y * ky, x1 = x0 + need.w * kx, y1 = y0 + need.h * ky;
    const fits = (m) => m && m.version === this.version && m.width === b.width && m.height === b.height && x0 >= m.x - 0.5 && y0 >= m.y - 0.5 && x1 <= m.x + m.w + 0.5 && y1 <= m.y + m.h + 0.5 && m.fine >= fine * 0.98;
    // the bar and the lens on it look at different pieces: each keeps its own
    const slot = frost > 0 && g.w * 0.9 < need.w ? 'bar' : 'lens', metas = (this.meta ||= {});
    let meta = metas[slot];
    const again = !fits(meta);
    if (again) {
      // a picture that stands still is sent once for the whole control; one that keeps changing, only where the glass is
      const still = meta && meta.version === this.version, m = still || !meta ? 24 : 6;
      let x = x0, y = y0, X = x1, Y = y1;
      if (still || !meta) { x = Math.min(x, dx - g.px * kx); y = Math.min(y, dy - g.py * ky); X = Math.max(X, dx + (g.w + g.px) * kx); Y = Math.max(Y, dy + (g.h + g.py) * ky); }
      x -= m; y -= m; X += m; Y += m;
      const s = Math.min(fine, 4096 / Math.max(X - x, Y - y));
      meta = { version: this.version, width: b.width, height: b.height, x, y, w: X - x, h: Y - y, fine: s, id: (this.n = (this.n || 0) + 1) };
    }
    const e = texture(`page-${slot}`, meta.id, () => {
      const c = scratch(meta.w * meta.fine, meta.h * meta.fine, paints(el) || el.tagName === 'IMG');
      c.setTransform(meta.fine, 0, 0, meta.fine, -meta.x * meta.fine, -meta.y * meta.fine);
      this.paint(c, meta.x, meta.y, c.canvas.width / meta.fine, c.canvas.height / meta.fine);
      return c.canvas;
    });
    metas[slot] = meta;
    const sx = meta.fine / e.w, sy = meta.fine / e.h;
    return { ax: kx * sx, bx: (dx - meta.x) * sx, ay: ky * sy, by: (dy - meta.y) * sy, texel: meta.fine * kx };
  }
}
