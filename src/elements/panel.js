import { drawGlass } from '../engine/renderer.js';
import { Spring, clamp, reduceMotion } from '../engine/motion.js';
import { displacementMap, refracts } from '../engine/refract.js';
import { COMMON_ATTRS, GlassElement, rgba } from './base.js';

export const PANEL_ATTRS = [...COMMON_ATTRS, 'refraction', 'edge', 'dispersion', 'frost', 'highlight', 'shade', 'shadow', 'radius', 'clear', 'milk'];
const PAD = 36;

// A browser does not show us the page behind a thick surface. The work is shared then: a CSS filter under the canvas blurs the
// page and sets its tones, the canvas puts a coat on top that lets 40 % through, and together they give the same curve.
const COAT = [0.95, 0.1], THROUGH = 0.4;
const veil = ([, , , sat], dark) => [COAT[dark ? 1 : 0] * (1 - THROUGH), THROUGH, 0, sat];
function under([lift, gain, curve, sat], dark, frost) {
  const shift = (lift - COAT[dark ? 1 : 0] * (1 - THROUGH)) / THROUGH, slope = (gain + curve) / THROUGH, bright = 2 * shift + slope;
  return `blur(${(frost * 1.5).toFixed(1)}px) contrast(${(slope / bright).toFixed(3)}) brightness(${bright.toFixed(3)}) saturate(${(sat / THROUGH / slope).toFixed(2)})`;
}

/** Sheet of glass behind any content. Content stays normal DOM. */
export class GlassPanel extends GlassElement {
  static observedAttributes = PANEL_ATTRS;
  /** Defaults per kind of surface. milk: 0 clear glass .. 1 the milky face of a bar. */
  static look = { milk: 0.38, frost: 1.6, edge: 0.28, dispersion: 0.18 };
  constructor(css = '', content = '<div class="c"><slot></slot></div>', box = 'div') {
    super(`.w{position:relative;width:100%;height:100%;color:var(--glass-ink)}.bd{position:absolute;inset:0;pointer-events:none}
      .c{position:relative;height:100%;box-sizing:border-box}.w>svg{position:absolute;width:0;height:0}${css}`,
    `<${box} class="w"><svg aria-hidden="true"><filter id="f" filterUnits="userSpaceOnUse" x="0" y="0" color-interpolation-filters="sRGB">
      <feImage preserveAspectRatio="none" x="0" y="0" result="m"/><feGaussianBlur in="SourceGraphic" edgeMode="duplicate" result="b"/>
      <feDisplacementMap in="b" in2="m" xChannelSelector="R" yChannelSelector="G"/></filter></svg><div class="bd"></div><canvas></canvas>${content}</${box.split(' ')[0]}>`);
    this.box = this.root.querySelector('.w'); this.bd = this.root.querySelector('.bd');
    this.filter = this.root.querySelector('filter');
  }
  /** 32 px for sheets; bars and buttons are capsules. */
  get radius() { return this.num('radius', this.constructor.capsule ? 1e4 : 32); }
  render() {
    const g = this.frame(this.box, PAD, PAD);
    if (g) this.paintSheet(this.ctx, g);
  }
  /** A thin coat in the colour of the theme: keeps words readable over words. */
  coat(a) { return this.hasAttribute('tint') ? undefined : this.dark ? [0.115, 0.125, 0.145, a] : [0.985, 0.985, 0.99, a]; }
  /** Colours for what lies on the glass. Returns nothing; sets --glass-ink and --glass-red. */
  setInk(t) {
    // the theme's on plain glass, the better of black and white on a tint
    const ink = t && t[3] > 0.5 ? (0.2126 * t[0] ** 2.2 + 0.7152 * t[1] ** 2.2 + 0.0722 * t[2] ** 2.2 > 0.4 ? '#000' : '#fff') : this.dark ? '#fff' : '#000';
    if (this._ink !== ink) { this.box.style.setProperty('--glass-ink', this._ink = ink); this.box.style.setProperty('--glass-red', this.dark ? '#ff5f57' : '#dc2a22'); }
  }
  /** `shape`: where the glass is inside the box when it does not fill it ({ x, y, w, h, r }); `look`: defaults on the way from
   *  one surface to another; `tint`: [r, g, b, a] instead of the attribute; `more`: options handed on to drawGlass.
   *  A look with a `material` is thick: see GlassPop. */
  paintSheet(ctx, g, { shape = null, look = this.constructor.look, tint: over, more } = {}) {
    const q = shape || { x: 0, y: 0, w: g.w, h: g.h, r: this.radius }, S = Math.min(q.w, q.h), r = Math.min(q.r, S / 2), clear = this.hasAttribute('clear');
    const milk = clear ? 0 : Math.min(1, Math.max(0, this.num('milk', look.milk)));
    const edge = this.num('edge', look.edge) * Math.min(S, 110), frost = this.num('frost', clear ? 0 : look.frost), amount = this.num('refraction', 1);
    const tint = this.getAttribute('tint'), t = over ?? (tint ? rgba(tint) : null), page = this.plain ? null : this.page.locate(g), known = !!page;
    this.setInk(t);
    const mat = look.material?.[this.dark ? 1 : 0];
    this._backdrop(q, known, frost, edge, r, amount, !!shape, mat);
    if (this.plain) {
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.16)'; ctx.shadowBlur = 10 * g.dpr; ctx.shadowOffsetY = 2 * g.dpr;
      ctx.fillStyle = this.solid ? (tint || (this.dark ? '#2c2c2e' : '#f7f7f8')) : tint || (this.dark ? 'rgba(44,44,46,.78)' : 'rgba(247,247,248,.74)');
      ctx.beginPath(); ctx.roundRect(q.x, q.y, q.w, q.h, r); ctx.fill(); ctx.restore();
      if (matchMedia('(prefers-contrast: more)').matches) { ctx.strokeStyle = this.dark ? '#fff' : '#000'; ctx.stroke(); }
      return;
    }
    const s = this.num('shadow', 1), tp = this.flatLight ? null : this.touch;
    if (drawGlass(ctx, g, {
      cx: q.x + q.w / 2, cy: q.y + q.h / 2, w: q.w, h: q.h, radius: r, clear: 1 - milk, dark: this.dark, edge, refraction: amount,
      frost: known ? frost : 0, dispersion: known ? this.num('dispersion', look.dispersion) : 0, light: this.num('highlight', 1) * (this.dark ? look.rimDark ?? 1.9 : 1), shade: this.num('shade', 1) * (look.shade ?? 1),
      tint: t ? [t[0], t[1], t[2], t[3] * 0.92] : undefined, page, touch: tp && [tp.x, tp.y, this.lightUp?.x ?? 0],
      shadow: { y: 4, blur: 9, alpha: (this.dark ? 0.28 : 0.13) * s, line: this.dark ? 0.32 : 0.14 },
      material: mat && (known ? mat : veil(mat, this.dark)), ...more,
    }) === null) this.unreadable();
  }
  _backdrop(q, known, frost, edge, r, amount, free, mat) {
    let css = 'none';
    // a surface that changes its shape is only blurred on the way (a clip costs nothing); it bends the page again at rest
    const flow = free && this.moving, px = (v) => `${v.toFixed(1)}px`, place = known ? '' : `${flow}|${px(q.x)}|${px(q.y)}|${px(q.w)}|${px(q.h)}|${px(r)}`;
    if (this._place !== place) {
      this._place = place; const s = this.bd.style;
      if (flow) Object.assign(s, { inset: '0', width: '', height: '', borderRadius: '', clipPath: `inset(${px(q.y)} calc(100% - ${px(q.x + q.w)}) calc(100% - ${px(q.y + q.h)}) ${px(q.x)} round ${px(r)})` });
      else Object.assign(s, free ? { inset: 'auto', left: px(q.x), top: px(q.y), width: px(q.w), height: px(q.h), borderRadius: px(r), clipPath: '' } : { borderRadius: px(r) });
    }
    const g = q;
    if (!known && !this.solid) {
      css = `blur(${this.plain ? Math.max(frost * 3, 12) : frost}px)`;
      if (mat && !this.plain) css = under(mat, this.dark, frost);
      else if (refracts && !this.plain && !flow) {
        const m = displacementMap(g.w, g.h, r, edge, amount), [img, blur, disp] = this.filter.children;
        if (this._url !== m.url || this._frost !== frost) {
          for (const n of [this.filter, img]) { n.setAttribute('width', g.w); n.setAttribute('height', g.h); }
          img.setAttribute('href', m.url); blur.setAttribute('stdDeviation', frost); disp.setAttribute('scale', m.scale.toFixed(2));
          this._url = m.url; this._frost = frost;
          this._id = `f${(this._n = (this._n || 0) + 1)}`; this.filter.id = this._id;       // a new id makes Chromium rebuild the filter
        }
        css = `url(#${this._id})`;
      }
    }
    if (this._css !== css) { this._css = css; this.bd.style.webkitBackdropFilter = css; this.bd.style.backdropFilter = css; }
  }
}

/** Button on glass: grows under the finger, leans after it, light gathers where it is touched. */
export class GlassButton extends GlassPanel {
  static observedAttributes = [...PANEL_ATTRS, 'type', 'label', 'stretch', 'aria-expanded', 'aria-haspopup'];
  static delegatesFocus = true;
  static capsule = true;
  static look = { milk: 0.2, frost: 0.8, edge: 0.36, dispersion: 0.2 };
  constructor() {
    super(`:host{height:48px;min-width:48px;font:590 17px/1 -apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif;vertical-align:middle}
      :host([disabled]){opacity:.4;pointer-events:none}.w{will-change:transform;touch-action:manipulation}
      button{all:unset;position:relative;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:100%;box-sizing:border-box;padding:0 var(--glass-pad,20px);color:inherit;cursor:default;white-space:nowrap}
      button:focus-visible{outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 55%,transparent);outline-offset:3px;border-radius:24px}`,
    '<button part="button"><slot></slot></button>');
    this.button = this.root.querySelector('button');
    this.m = { g: new Spring(), x: new Spring(), y: new Spring(), a: new Spring(), b: new Spring() };
    this.to = { g: 0, x: 0, y: 0, a: 0, b: 0 }; this.lightUp = new Spring(); this.lit = 0;
    const at = (e) => { const [x, y] = this.local(e, this); this.touch = { x, y }; };
    this.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.disabled) return;
      this.pointer = e.pointerId; this.from = [e.clientX, e.clientY]; at(e); this.lit = 1;
      this.to.g = Math.min(0.12, 12 / Math.max(this.offsetWidth, this.offsetHeight) + 0.03); this.redraw();
    });
    addEventListener('pointermove', this._lean = (e) => {
      if (this.pointer !== e.pointerId) return;
      at(e);
      const z = this.getBoundingClientRect().width / this.offsetWidth || 1, dx = (e.clientX - this.from[0]) / z, dy = (e.clientY - this.from[1]) / z, w = this.offsetWidth, h = this.offsetHeight;
      const lim = Math.min(22, 0.3 * Math.min(w, h) + 8), band = (d) => (lim * d) / (Math.abs(d) + lim * 2.2), k = this.num('stretch', 1);
      const a = Math.min(0.18, Math.abs(dx) / (w * 3 + 160)) * k, b = Math.min(0.18, Math.abs(dy) / (h * 3 + 160)) * k;
      Object.assign(this.to, { x: band(dx) * k, y: band(dy) * k, a: a - b / 2, b: b - a / 2 }); this.redraw();
    });
    this._end = (e) => { if (this.pointer !== e.pointerId) return; this.pointer = null; this.lit = 0; Object.assign(this.to, { g: 0, x: 0, y: 0, a: 0, b: 0 }); this.redraw(); };
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, this._end);
    this.addEventListener('click', () => { if (this.getAttribute('type') === 'submit') this.internals.form?.requestSubmit(); });
  }
  connectedCallback() { super.connectedCallback(); addEventListener('pointermove', this._lean); for (const t of ['pointerup', 'pointercancel']) addEventListener(t, this._end); }
  disconnectedCallback() { super.disconnectedCallback(); removeEventListener('pointermove', this._lean); for (const t of ['pointerup', 'pointercancel']) removeEventListener(t, this._end); }
  attributeChangedCallback(name) {
    const l = this.getAttribute('label') || this.getAttribute('aria-label');
    if (l) this.button.setAttribute('aria-label', l); else this.button.removeAttribute('aria-label');
    for (const k of ['aria-expanded', 'aria-haspopup']) { const v = this.getAttribute(k); if (v != null) this.button.setAttribute(k, v); else this.button.removeAttribute(k); }
    this.button.disabled = this.disabled; super.attributeChangedCallback(name);
  }
  step(dt) {
    const m = this.m, force = this.hasAttribute('pressed');
    let on = this.lightUp.step(force ? 1 : this.lit, dt, 0.25);
    if (force && !this.touch) this.touch = { x: this.offsetWidth / 2, y: this.offsetHeight / 2 };
    for (const k in m) on = m[k].step(force && k === 'g' ? 0.08 : this.to[k], dt, 0.42, 0.32, 2e-4) || on;
    const still = reduceMotion.matches || !on && !this.pointer && !force;
    this.box.style.transform = still ? '' : `translate(${m.x.x.toFixed(2)}px,${m.y.x.toFixed(2)}px) scale(${clamp(1 + m.g.x + m.a.x, 0.8, 1.4).toFixed(4)},${clamp(1 + m.g.x + m.b.x, 0.8, 1.4).toFixed(4)})`;
    return on;
  }
}
