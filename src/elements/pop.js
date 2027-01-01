import { Spring, clamp, reduceMotion } from '../engine/motion.js';
import { rgba } from './base.js';
import { inkOf } from './ink.js';
import { GlassPanel, PANEL_ATTRS } from './panel.js';

const PAD = 56, EDGE = 8, open = new Set();
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, p) => a + (b - a) * p;

/**
 * Thick glass of menus and alerts: [lift, gain, curve, colour] on a light and on a dark theme. Fitted to pairs of frames of
 * Apple's videos, the same place without and with the menu: WWDC25 323 at 7:29 (light, over a sunset) and 284 at 13:47 (dark,
 * over leaves); error about 2 % of full scale. Brightness ends up between 0.80 and 0.98, or 0.11 and 0.25; colour stays.
 */
export const THICK = [[0.8, 0.06, 0.115, 0.76], [0.11, 0.135, 0, 0.86]];

/**
 * A surface that flows out of the button that opens it, after WWDC25 284 (13:46 menu, 14:40 action sheet) and 219 (5:05, a menu
 * filmed on a phone): the glass flashes, turns into a drop over its button and is almost full size after 0.15 s. Its content
 * starts about 1.5 times too large and blurred, so the edge of the glass bends it, and settles within 0.35 s. Back takes 0.2 s.
 * It lives in the top layer, so no parent can clip it.
 */
export class GlassPop extends GlassPanel {
  static observedAttributes = [...PANEL_ATTRS, 'open', 'for', 'label', 'placement'];
  static menu = false;
  constructor(css, content) {
    super(`:host{display:contents}
      .w{all:unset;position:fixed;display:none;margin:0;box-sizing:border-box;transform-origin:0 0;color:var(--glass-ink);z-index:2147483000;pointer-events:none}
      .w:modal,.w:popover-open{display:block}.w::backdrop{background:rgba(0,0,0,.22);opacity:0;transition:opacity .25s}.w.bare::backdrop{background:none}.w.on::backdrop{opacity:1}
      .ghost{position:absolute;display:flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap}
      .w.on .c{pointer-events:auto}
      .c{position:absolute;left:0;top:0;height:auto;outline:none;scrollbar-width:none}${css}`,
    `<div class="ghost" aria-hidden="true"></div><div class="c" part="surface" tabindex="-1">${content}</div>`, 'dialog popover="manual"');
    this.ghost = this.root.querySelector('.ghost'); this.c = this.root.querySelector('.c');
    this.s = { x: new Spring(), y: new Spring(), w: new Spring(), h: new Spring(), r: new Spring() }; this.p = new Spring(); this.big = new Spring(); this.inks = 0;
    this.shown = false; this.zoom = 1; this.src0 = this.dst = null;
    this._ro.observe(this.c);
    this.box.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); });
    this.box.addEventListener('click', (e) => { if (e.target === this.box && this.modal && this.source) this.close(); });
    this._away = (e) => { if (this.shown && !this.modal && !this.hasAttribute('open') && !e.composedPath().some((n) => n === this || n === this.source)) {
      this.close();
      const stop = new AbortController(), o = { capture: true, signal: stop.signal };            // the click that belongs to this press must not do anything else
      addEventListener('click', (c) => { c.preventDefault(); c.stopPropagation(); stop.abort(); }, o); setTimeout(() => addEventListener('pointerdown', () => stop.abort(), o));
    } };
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
    this.shown = true; open.add(this); this.opener = from || null; this.source = this.getAttribute('placement') === 'center' ? null : this.opener; const src = this.source;
    this.modal = !this.constructor.menu && !this.hasAttribute('open');
    const fresh = !this.box.matches(':popover-open,:modal');
    if (fresh) { this.box.classList.toggle('bare', !!src); if (this.modal) { this.box.removeAttribute('popover'); this.box.showModal(); } else { this.box.setAttribute('popover', 'manual'); this.box.showPopover(); } }
    this.was = this.was || document.activeElement;
    this._form?.(!src);
    this._ghost(); this._arrange(fresh); this._ink_();
    this.box.classList.add('on');
    if (src) { this._seen ??= src.style.opacity; src.style.opacity = '0'; }
    this.opener?.setAttribute('aria-expanded', 'true');
    if (this.modal || focus) this._focus(); else if (this.constructor.menu && !this.hasAttribute('open')) setTimeout(() => { if (this.shown && !this.contains(document.activeElement)) this.c.focus({ preventScroll: true }); });      // after the press has given the button its focus
    this.redraw();
  }
  close() {
    if (!this.shown) return;
    this._ink_(); this.shown = false; this.box.classList.remove('on'); this._arrange();
    this.opener?.setAttribute('aria-expanded', 'false');
    if (this.hasAttribute('open')) this.removeAttribute('open');
    const back = this.root.activeElement || this.contains(document.activeElement) ? this.opener || this.was : null; this.was = null;
    if (this.modal) this._back = back; else back?.focus?.({ preventScroll: true });
    this.emit('close'); this.redraw();
  }
  _focus() { this.c.focus({ preventScroll: true }); }
  _hide() {
    open.delete(this); this.shown = false; this.p.x = this.p.v = 0; this.dst = null;
    if (this.box.open) this.box.close(); else if (this.box.matches(':popover-open')) this.box.hidePopover();
    if (this.source) { this.source.style.opacity = this._seen ?? ''; this._seen = undefined; }
    this._back?.focus?.({ preventScroll: true }); this._back = null; this.source = this.opener = null; this.ghost.replaceChildren(); this.pic = null;
  }
  /** Take the picture of the content that the glass bends while it moves. */
  _ink_() {
    if (this.plain || reduceMotion.matches || !this.c.offsetWidth) { this.pic = null; return; }
    const t = this.getAttribute('tint'); this.setInk(t ? rgba(t) : null);
    const d = Math.min(Math.min(devicePixelRatio || 1, 3) * Math.max(1, Math.ceil(this.zoom * 4 - 0.4) / 4), 4);
    this.pic = inkOf(this.c, d, () => { if (this.pic) this._ink_(); this.redraw(); }); this.pic.dpr = d; this.inks++;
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
    if (jump) { this.p.x = this.p.v = 0; this.big.x = sr ? 0.65 : 0.12; this.big.v = 0; for (const n in this.s) { this.s[n].x = from[n]; this.s[n].v = 0; } }
    Object.assign(this.box.style, { left: `${B.x * k}px`, top: `${B.y * k}px`, width: `${B.w}px`, height: `${B.h}px`, transform: k === 1 ? '' : `scale(${k})` });
    Object.assign(this.ghost.style, { width: `${from.w}px`, height: `${from.h}px`, left: `${from.x}px`, top: `${from.y}px` });
    Object.assign(this.c.style, { transform: `translate(${to.x}px,${to.y}px)`, borderRadius: `${R}px` });
    this.redraw();
  }

  // ---- frame ----------------------------------------------------------------------------------------------
  step(dt) {
    if (!this.dst) return false;
    const on = this.shown, to = on ? this.dst : this.src0, free = !this.source;
    // fitted to the frames: height leads, width follows, the radius comes from the drop (see render)
    const t = on ? { x: 0.34, w: 0.34, y: 0.3, h: 0.3, r: 0.3 } : { x: 0.26, w: 0.26, y: 0.28, h: 0.28, r: 0.25 };
    let moving = this.p.step(on ? 1 : 0, dt, on ? 0.34 : 0.24, 0, 2e-3);
    for (const n in this.s) moving = this.s[n].step(to[n], dt, t[n], on && !free ? 0.13 : 0, 0.05) || moving;
    moving = this.big.step(on ? 0 : free ? 0.05 : 0.5, dt, on ? 0.46 : 0.5, 0, 1e-3) || moving;
    if (!on && this.p.x < 0.004 && Math.abs(this.s.w.x - to.w) < 0.5 && Math.abs(this.s.h.x - to.h) < 0.5) moving = false;
    if (!moving && !on) { this._hide(); return false; }
    return moving;
  }
  render() {
    if (!this.dst) return;
    const g = this.frame(this.box, PAD, PAD); if (!g) return;
    const p = clamp(this.p.x, 0, 1), s = this.s, free = !this.source, on = this.shown, calm = reduceMotion.matches, w = Math.max(8, s.w.x), h = Math.max(8, s.h.x);
    // on the way the corners are as round as they can be: a drop
    const shape = { x: s.x.x, y: s.y.x, w, h, r: free ? s.r.x : mix(Math.min(w, h) / 2, s.r.x, smooth(0.42, 1, p)) };
    const here = this.constructor.look, there = this.source?.constructor.look || here, go = smooth(0, 0.55, p), look = { ...here };
    look.milk = there.milk ?? 0.3; look.edge = mix(there.edge ?? 0.3, here.edge, smooth(0.4, 1, p)) + (calm || free ? 0 : 0.16 * smooth(0, 0.3, p) * (1 - smooth(0.55, 1, p)));
    look.frost = mix(there.frost ?? here.frost, here.frost, smooth(0, 0.3, p)); look.shade = mix(1, here.shade ?? 1, go);
    const tint = this.source?.getAttribute?.('tint'), t = tint && !this.hasAttribute('tint') ? rgba(tint) : null, dark = this.dark;
    // the picture of the content: shown until everything stands, then the elements themselves
    const moving = !!this.pic && (p < 0.985 || this.big.x > 0.004 || !on), v = smooth(0.1, 0.5, p), flash = calm || free ? 0 : (dark ? 0.34 : 0.75) * (on ? 1 : 0.45) * smooth(0, 0.07, p) * (1 - smooth(0.1, 0.6, p));
    const a = this.src0, d = this.dst, k = free ? w / d.w : 1 + this.big.x, dim = this.num('shadow', 1);
    const about = free ? [shape.x + w / 2, shape.y + h / 2] : [clamp(a.x + a.w / 2, d.x + Math.min(58, d.w / 2), d.x + d.w - Math.min(58, d.w / 2)), this.corner[1] ? d.y + d.h - 30 : d.y + 30];
    this.lighten(g, w, h);
    this.paintSheet(this.ctx, g, { shape, look, tint: t && p < 0.5 ? [t[0], t[1], t[2], t[3] * (1 - smooth(0, 0.5, p))] : undefined, more: {
      thick: go * clamp(this.num('milk', 1), 0, 1), white: flash, light: this.num('highlight', 1) * (dark ? mix(1.9, 1, go) : 1),
      shadow: { y: mix(4, 10, go), blur: mix(9, 17, go), alpha: (dark ? mix(0.28, 0.42, go) : mix(0.13, 0.2, go)) * dim, line: dark ? 0.32 : 0.12 },
      marks: moving && v > 0.01 ? { owner: this, slot: 'ink', version: this.inks, canvas: () => this.pic.canvas, scale: k, about, from: [d.x - this.pic.edge, d.y - this.pic.edge], dpr: this.pic.dpr } : null,
      ink: [v, calm ? 0 : 8 * (1 - smooth(0.2, 0.78, p)), free ? 0 : 0.42 * (1 - smooth(0.55, 0.97, p))],
    } });
    this.box.style.opacity = free && p < 1 ? p.toFixed(3) : '';
    this.c.style.opacity = this.pic ? (moving ? '0' : '') : v > 0.995 ? '' : v.toFixed(3);
    const o = free ? 0 : 1 - smooth(0, 0.25, p); Object.assign(this.ghost.style, { opacity: o.toFixed(3), filter: o > 0.995 || o < 0.01 ? '' : `blur(${(6 * (1 - o)).toFixed(1)}px)`, display: o > 0.01 ? '' : 'none' });
  }
}
