import { Spring, clamp, reduceMotion } from '../engine/motion.js';
import { rgba } from './base.js';
import { GlassPanel, PANEL_ATTRS } from './panel.js';

const PAD = 40, EDGE = 8, open = new Set();
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, p) => a + (b - a) * p;

/**
 * A surface that flows out of the button that opens it. Followed frame by frame in Apple's WWDC25 session 284 (13:32 menu,
 * 14:33 action sheet): the label of the button is gone after 0.05 s, the glass swells over its own button from the nearest
 * corner, its content grows with it out of a blur and stands after 0.3 s; on the way back 0.2 s are enough.
 * It lives in the top layer, so no parent can clip it.
 */
export class GlassPop extends GlassPanel {
  static observedAttributes = [...PANEL_ATTRS, 'open', 'for', 'label'];
  static menu = false;
  constructor(css, content) {
    super(`:host{display:contents}
      .w{all:unset;position:fixed;display:none;margin:0;box-sizing:border-box;transform-origin:0 0;color:var(--glass-ink);z-index:2147483000;pointer-events:none}
      .w:modal,.w:popover-open{display:block}.w::backdrop{background:rgba(0,0,0,.22);opacity:0;transition:opacity .25s}.w.bare::backdrop{background:none}.w.on::backdrop{opacity:1}
      .ghost{position:absolute;display:flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}
      .clip{position:absolute;inset:0;pointer-events:none}.w.on .c{pointer-events:auto}
      .c{position:absolute;left:0;top:0;height:auto;transform-origin:0 0;outline:none}${css}`,
    `<div class="ghost" aria-hidden="true"></div><div class="clip"><div class="c" part="surface" tabindex="-1">${content}</div></div>`, 'dialog popover="manual"');
    this.ghost = this.root.querySelector('.ghost'); this.clip = this.root.querySelector('.clip'); this.c = this.root.querySelector('.c');
    this.s = { x: new Spring(), y: new Spring(), w: new Spring(), h: new Spring(), r: new Spring() }; this.p = new Spring(); this.lightUp = new Spring();
    this.shown = false; this.zoom = 1; this.src0 = this.dst = null;
    this._ro.observe(this.c);
    this.box.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    this.box.addEventListener('click', (e) => { if (e.target === this.box && this.modal && this.source) this.close(); });
    this._away = (e) => { if (this.shown && !this.modal && !this.hasAttribute('open') && !e.composedPath().some((n) => n === this || n === this.source)) { this.close(); if (e.type === 'pointerdown') addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); }, { capture: true, once: true, signal: AbortSignal.timeout(400) }); } };
    this._where = () => { if (this.shown || this.p.x > 0) this._arrange(); };
    this._press = (e) => this._fromSource(e);
  }
  connectedCallback() {
    super.connectedCallback(); this._io.disconnect(); this.hidden_ = false;
    for (const t of ['pointerdown', 'click']) document.addEventListener(t, this._press);
    addEventListener('pointerdown', this._away, true); addEventListener('scroll', this._where, { capture: true, passive: true }); addEventListener('resize', this._where);
    queueMicrotask(() => { this._trigger(); if (this.hasAttribute('open')) this.show(); });
  }
  disconnectedCallback() {
    this._hide(); super.disconnectedCallback();
    for (const t of ['pointerdown', 'click']) document.removeEventListener(t, this._press);
    removeEventListener('pointerdown', this._away, true); removeEventListener('scroll', this._where, { capture: true }); removeEventListener('resize', this._where);
  }
  attributeChangedCallback(name, old, now) {
    if (name === 'open' && this.isConnected && (old == null) !== (now == null)) { if (now == null) this.close(); else this.show(); }
    super.attributeChangedCallback(name);
  }
  room() { return this._px || 0; }

  // ---- opening and closing --------------------------------------------------------------------------------
  /** The element named in `for`: pressing it opens the surface. */
  _trigger() {
    const id = this.getAttribute('for'), el = id ? this.getRootNode().getElementById?.(id) : null;
    if (el && el.getAttribute('aria-haspopup') == null) { el.setAttribute('aria-haspopup', this.constructor.menu ? 'menu' : 'dialog'); el.setAttribute('aria-expanded', 'false'); if (this.constructor.menu) el.style.touchAction = 'none'; }      // a slide picks an item, it must not scroll the page
    return el;
  }
  _fromSource(e) {
    const el = this._trigger();
    if (!el || el.disabled || e.defaultPrevented || !e.composedPath().includes(el)) return;
    // a menu opens under the finger at once, so one can slide to an item and let go; anything else waits for the click
    if (this.constructor.menu ? e.type === 'pointerdown' && e.button > 0 : e.type !== 'click') return;
    if (e.type === 'click' && this.constructor.menu && e.detail !== 0) return;
    if (this.shown) { this.close(); return; }
    this.show(el, { focus: e.detail === 0 && e.type === 'click' });
  }
  /** Open, growing out of `from` (an element; default: the one named in `for`). Without one it comes up in the middle. */
  show(from = this._trigger(), { focus = false } = {}) {
    if (this.shown) return;
    if (!this.isConnected) return;
    for (const o of open) if (o !== this && !o.modal) o.close();
    this.shown = true; open.add(this); this.source = from || null;
    this.modal = !this.constructor.menu && !this.hasAttribute('open');
    const fresh = !this.box.matches(':popover-open,:modal');
    if (fresh) { this.box.classList.toggle('bare', !!from); if (this.modal) { this.box.removeAttribute('popover'); this.box.showModal(); } else { this.box.setAttribute('popover', 'manual'); this.box.showPopover(); } }
    this.was = this.was || document.activeElement;
    this._ghost(); this._arrange(fresh);
    this.box.classList.add('on'); if (from && !reduceMotion.matches) this.lightUp.x = 1.5;
    if (from) { this._seen ??= from.style.opacity; from.style.opacity = '0'; from.setAttribute('aria-expanded', 'true'); }
    if (this.modal || focus) this._focus(); else if (this.constructor.menu && !this.hasAttribute('open')) setTimeout(() => { if (this.shown && !this.contains(document.activeElement)) this.c.focus({ preventScroll: true }); });      // after the press has given the button its focus
    this.redraw();
  }
  close() {
    if (!this.shown) return;
    this.shown = false; this.box.classList.remove('on'); this._arrange();
    this.source?.setAttribute('aria-expanded', 'false');
    if (this.hasAttribute('open')) this.removeAttribute('open');
    const back = this.root.activeElement || this.contains(document.activeElement) ? this.source || this.was : null; this.was = null;
    if (this.modal) this._back = back; else back?.focus?.({ preventScroll: true });
    this.emit('close'); this.redraw();
  }
  _focus() { this.c.focus({ preventScroll: true }); }
  _hide() {
    open.delete(this); this.shown = false; this.p.x = this.p.v = 0; this.dst = null;
    if (this.box.open) this.box.close(); else if (this.box.matches(':popover-open')) this.box.hidePopover();
    if (this.source) { this.source.style.opacity = this._seen ?? ''; this._seen = undefined; }
    this._back?.focus?.({ preventScroll: true }); this._back = null; this.source = null; this.ghost.replaceChildren();
  }
  /** The label of the button, which melts away and comes back. */
  _ghost() {
    const el = this.source; if (!el) { this.ghost.replaceChildren(); return; }
    const s = getComputedStyle(el); this.ghost.replaceChildren(...[...el.childNodes].map((n) => n.cloneNode(true)));
    Object.assign(this.ghost.style, { font: s.font, letterSpacing: s.letterSpacing, color: el.box?.style.getPropertyValue('--glass-ink') || s.color });
    for (const svg of this.ghost.querySelectorAll('svg')) { const o = [...el.querySelectorAll('svg')][[...this.ghost.querySelectorAll('svg')].indexOf(svg)], r = o.getBoundingClientRect(), k = el.getBoundingClientRect().width / el.offsetWidth || 1; svg.setAttribute('width', r.width / k); svg.setAttribute('height', r.height / k); }
  }
  /** Work out where the glass comes from and where it goes; `jump` puts it on the button. All lengths in the control's own px. */
  _arrange(jump = false) {
    const el = this.source, sr = el?.isConnected ? el.getBoundingClientRect() : null, k = sr ? sr.width / el.offsetWidth || 1 : 1, W = document.documentElement.clientWidth / k, H = innerHeight / k;
    this.zoom = k; this.c.style.maxHeight = `${H - 2 * EDGE}px`; this.c.style.maxWidth = `${W - 2 * EDGE}px`;
    const w = this.c.offsetWidth, h = this.c.offsetHeight; if (!w) return;
    const R = this.num('radius', this.constructor.round);
    let from, to;
    if (sr) {
      const a = { x: sr.left / k, y: sr.top / k, w: sr.width / k, h: sr.height / k }, right = a.x + w > W - EDGE && a.x + a.w - w >= EDGE, up = a.y + h > H - EDGE && a.y + a.h - h >= EDGE;
      from = { ...a, r: Math.min(el.radius ?? (parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0), a.h / 2, a.w / 2) };
      to = { x: clamp(right ? a.x + a.w - w : a.x, EDGE, Math.max(EDGE, W - EDGE - w)), y: clamp(up ? a.y + a.h - h : a.y, EDGE, Math.max(EDGE, H - EDGE - h)), w, h, r: R };
      this.corner = [right ? 1 : 0, up ? 1 : 0];
    } else {
      to = { x: (W - w) / 2, y: (H - h) / 2, w, h, r: R }; const g = 0.07;
      from = { x: to.x - w * g, y: to.y - h * g, w: w * (1 + 2 * g), h: h * (1 + 2 * g), r: R * (1 + 2 * g) };
    }
    const x = Math.min(from.x, to.x), y = Math.min(from.y, to.y), B = { x, y, w: Math.max(from.x + from.w, to.x + to.w) - x, h: Math.max(from.y + from.h, to.y + to.h) - y };
    const old = this.B; this.B = B;
    for (const r of [from, to]) { r.x -= x; r.y -= y; }
    if (!jump && old) { this.s.x.x += old.x - x; this.s.y.x += old.y - y; }
    this.src0 = from; this.dst = to;
    if (jump) { this.p.x = this.p.v = 0; for (const n in this.s) { this.s[n].x = from[n]; this.s[n].v = 0; } }
    Object.assign(this.box.style, { left: `${B.x * k}px`, top: `${B.y * k}px`, width: `${B.w}px`, height: `${B.h}px`, transform: k === 1 ? '' : `scale(${k})` });
    Object.assign(this.ghost.style, { width: `${from.w}px`, height: `${from.h}px` });
    this.redraw();
  }

  // ---- frame ----------------------------------------------------------------------------------------------
  step(dt) {
    if (!this.dst) return false;
    const on = this.shown, to = on ? this.dst : this.src0, free = !this.source;
    // fitted to the frames: height leads, width follows; no visible overshoot, closing takes half the time
    const t = on ? { x: 0.44, w: 0.44, y: 0.38, h: 0.38, r: 0.3 } : { x: 0.25, w: 0.25, y: 0.27, h: 0.27, r: 0.25 };
    let moving = this.p.step(on ? 1 : 0, dt, on ? 0.34 : 0.24, 0, 2e-3);
    for (const n in this.s) moving = this.s[n].step(to[n], dt, t[n], on && !free ? 0.12 : 0, 0.05) || moving;
    moving = this.lightUp.step(0, dt, 0.42) || moving;            // the glass flashes where it was touched
    if (!moving && !on) { this._hide(); return false; }
    return moving;
  }
  render() {
    if (!this.dst) return;
    const g = this.frame(this.box, PAD, PAD); if (!g) return;
    const p = clamp(this.p.x, 0, 1), s = this.s, free = !this.source, shape = { x: s.x.x, y: s.y.x, w: Math.max(8, s.w.x), h: Math.max(8, s.h.x), r: Math.max(0, s.r.x) };
    const here = this.constructor.look, there = this.source?.constructor.look || here, look = { ...here };
    for (const n of ['milk', 'frost', 'edge', 'dispersion']) look[n] = mix(there[n] ?? here[n], here[n], smooth(0, 0.7, p));
    const tint = this.source?.getAttribute?.('tint'), t = tint && !this.hasAttribute('tint') ? rgba(tint) : null;
    this.touch = { x: this.src0.x + this.src0.w / 2, y: this.src0.y + this.src0.h / 2 }; 
    this.lighten(g, shape.w, shape.h);
    if (free) this.ctx.globalAlpha = 1;
    this.paintSheet(this.ctx, g, { shape, look, tint: t && p < 0.5 ? [t[0], t[1], t[2], t[3] * (1 - smooth(0, 0.5, p))] : this.coat(here.coat * smooth(t ? 0.5 : 0, 1, p)) });
    this.box.style.opacity = free && p < 1 ? p.toFixed(3) : '';
    const still = p > 0.999 && !this.moving, k = shape.w / this.dst.w, v = smooth(0.25, 0.85, p), px = (n) => `${n.toFixed(2)}px`;
    this.clip.style.clipPath = still ? '' : `inset(${px(shape.y)} ${px(g.w - shape.x - shape.w)} ${px(g.h - shape.y - shape.h)} ${px(shape.x)} round ${px(Math.min(shape.r, shape.w / 2, shape.h / 2))})`;
    // the content is as wide as the glass at every moment and sits in the corner the surface grows from
    const y = this.corner?.[1] && !free ? shape.y + shape.h - this.dst.h * k : shape.y;
    Object.assign(this.c.style, { transform: still ? `translate(${px(this.dst.x)},${px(this.dst.y)})` : `translate(${px(shape.x)},${px(y)}) scale(${k.toFixed(4)})`, opacity: v.toFixed(3), filter: v > 0.995 || reduceMotion.matches ? '' : `blur(${(7 * (1 - v)).toFixed(1)}px)` });
    const o = 1 - smooth(0, 0.28, p); Object.assign(this.ghost.style, { opacity: o.toFixed(3), filter: o > 0.995 ? '' : `blur(${(6 * (1 - o)).toFixed(1)}px)`, left: px(this.src0.x), top: px(this.src0.y), display: o > 0.01 && !free ? '' : 'none' });
  }
}
