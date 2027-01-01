import { Spring, clamp, reduceMotion } from '../engine/motion.js';
import { GlassPanel, PANEL_ATTRS } from './panel.js';

const PAD = 36, GLASS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>';
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Round search button that pulls out into a field (WWDC25 284, 16:17: 0.25 s, the glass flashes, the words fade in last).
 * It takes the width of its parent; `side="start"` puts the button on the left, `open` keeps the field out.
 */
export class GlassSearch extends GlassPanel {
  static observedAttributes = [...PANEL_ATTRS, 'open', 'side', 'placeholder', 'label', 'value', 'name'];
  static capsule = true;
  static look = { milk: 0.5, frost: 1.6, edge: 0.3, dispersion: 0.14 };
  constructor() {
    super(`:host{display:block;width:100%;height:48px;pointer-events:none;font:400 17px/22px -apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif}:host([disabled]){opacity:.4}:host([disabled]) *{pointer-events:none!important}
      .f{position:absolute;inset:0;pointer-events:auto}svg{width:21px;height:21px;display:block}
      .i{position:absolute;top:0;height:100%;width:21px;display:grid;place-items:center;pointer-events:none}
      button{all:unset;position:absolute;top:0;width:48px;height:100%;display:grid;place-items:center;cursor:default;border-radius:24px}button:focus-visible{outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 55%,transparent);outline-offset:-3px}
      .x{opacity:0;visibility:hidden}.x svg{width:13px;height:13px;padding:4px;border-radius:50%;background:rgba(120,120,128,.24)}.x.on{opacity:1;visibility:visible}
      input{all:unset;position:absolute;top:0;height:100%;box-sizing:border-box;width:100%;padding:0 46px;font:inherit;color:inherit;-webkit-user-select:text;user-select:text;cursor:text}input::placeholder{color:inherit;opacity:.55}input::-webkit-search-cancel-button{display:none}`,
    `<div class="f" role="search"><input type="search" autocomplete="off" enterkeyhint="search" tabindex="-1"><span class="i">${GLASS}</span><button class="b" type="button"></button><button class="x" type="button" aria-label="Clear" tabindex="-1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div>`);
    this.f = this.root.querySelector('.f'); this.input = this.root.querySelector('input'); this.i = this.root.querySelector('.i'); this.b = this.root.querySelector('.b'); this.x = this.root.querySelector('.x');
    this.p = new Spring(0); this.lightUp = new Spring(); this.out = false;
    this.b.addEventListener('click', () => this.expand());
    this.x.addEventListener('click', () => { this.value = ''; this.emit('input'); this.input.focus(); });
    this.input.addEventListener('input', () => this._filled()); this.input.addEventListener('change', () => this.emit('change'));
    this.input.addEventListener('blur', () => setTimeout(() => { if (!this.root.activeElement && !this.input.value) this.collapse(); }));
    this.input.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); if (this.input.value) { this.value = ''; this.emit('input'); } else { this.collapse(); if (!this.out) this.b.focus(); } } if (e.key === 'Enter') this.internals.form?.requestSubmit(); });
  }
  connectedCallback() { super.connectedCallback(); if (this.hasAttribute('open') || this.input.value) { this.out = true; this.p.x = 1; } this._sync(); }
  attributeChangedCallback(name, old, now) {
    if (name === 'value') { this.input.value = now ?? ''; this._filled(); } if (name === 'open') { if (now != null) this.out = true; else if (!this.input.value && !this.root.activeElement) this.out = false; }
    this._sync(); super.attributeChangedCallback(name);
  }
  get value() { return this.input.value; }
  set value(v) { this.input.value = v ?? ''; this._filled(); }
  _filled() { const v = this.input.value; this.x.classList.toggle('on', !!v && this.out); this.internals.setFormValue(v); if (v && !this.out) { this.out = true; this._sync(); this._next(); } }
  _sync() {
    const l = this.getAttribute('label') || 'Search'; this.input.placeholder = this.getAttribute('placeholder') ?? l; this.input.setAttribute('aria-label', l); this.b.setAttribute('aria-label', l); this.b.setAttribute('aria-expanded', String(this.out));
    this.b.style.visibility = this.out ? 'hidden' : ''; this.input.tabIndex = this.out ? 0 : -1; this.input.disabled = this.b.disabled = this.disabled;
  }
  expand({ focus = true } = {}) { if (this.disabled) return; if (!this.out) { this.out = true; if (!reduceMotion.matches) this.lightUp.x = 1.4; this._sync(); this._next(); } if (focus) this.input.focus({ preventScroll: true }); }
  collapse() { if (!this.out || this.hasAttribute('open')) return; this.out = false; this.x.classList.remove('on'); this._sync(); this._next(); }
  step(dt) { const on = this.p.step(this.out ? 1 : 0, dt, this.out ? 0.38 : 0.32, this.out ? 0.16 : 0.08, 5e-4); return this.lightUp.step(0, dt, 0.4) || on; }
  render() {
    const g = this.frame(this.box, PAD, PAD); if (!g) return;
    const p = this.p.x, v = clamp(p, 0, 1), start = this.getAttribute('side') === 'start', w = Math.min(g.w + 10, g.h + (g.w - g.h) * Math.max(-0.02, p)), x = start ? 0 : g.w - w, h = g.h, px = (n) => `${n.toFixed(2)}px`;
    this.touch = { x: start ? h / 2 : g.w - h / 2, y: h / 2 };
    this.paintSheet(this.ctx, g, { shape: { x, y: 0, w, h, r: h / 2 } });
    this.f.style.clipPath = `inset(-6px ${px(g.w - x - w)} -6px ${px(x)} round ${px(h / 2)})`;
    this.i.style.left = px(x + (h - 21) / 2 + v * (16 - (h - 21) / 2)); Object.assign(this.b.style, { left: px(start ? 0 : g.w - h) }); this.x.style.left = px(g.w - 48);
    const t = smooth(0.35, 0.95, v); Object.assign(this.input.style, { opacity: t.toFixed(3), left: px(x), width: px(Math.min(w, g.w)), filter: t > 0.99 || t < 0.01 ? '' : `blur(${(4 * (1 - t)).toFixed(1)}px)`, pointerEvents: this.out ? 'auto' : 'none' });
  }
}
