import { drawGlass } from '../engine/renderer.js';
import { Spring, Thumb, clamp, rubber } from '../engine/motion.js';
import { COMMON_ATTRS, GlassElement, LENS_ATTRS, glow, lensOptions, pill, rgba } from './base.js';

const THUMB = [37, 24], TRACK = 6, PULL = 36, PX = 64, PY = 34;

export class GlassSlider extends GlassElement {
  static observedAttributes = [...COMMON_ATTRS, ...LENS_ATTRS, 'min', 'max', 'step', 'value', 'ticks', 'neutral', 'thumbless', 'label'];
  constructor() {
    super(`:host{display:inline-flex;align-items:center;gap:14px;width:100%;min-width:120px;height:44px;outline:none;touch-action:pan-y;cursor:default}
      :host([disabled]){opacity:.4;pointer-events:none}
      .area{position:relative;flex:1;height:100%;min-width:0}
      .ring{position:absolute;inset:4px -6px;border-radius:12px;pointer-events:none}
      :host(:focus-visible) .ring{outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 55%,transparent)}
      slot{display:flex;align-items:center;color:var(--glass-icon,currentColor);will-change:transform}
      slot:not(.has){display:none}`,
    '<slot name="start"></slot><div class="area"><div class="ring"></div><canvas></canvas></div><slot name="end"></slot>');
    this.area = this.root.querySelector('.area');
    [this.startSlot, this.endSlot] = this.root.querySelectorAll('slot');
    for (const s of [this.startSlot, this.endSlot]) s.addEventListener('slotchange', () => s.classList.toggle('has', s.assignedNodes().length > 0));
    this.thumb = new Thumb(); this.pull = new Spring(); this.over = 0;
    this.addEventListener('pointerdown', (e) => this._down(e));
    this.addEventListener('pointermove', (e) => this._move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.addEventListener(t, (e) => this._up(e));
    this.addEventListener('keydown', (e) => this._key(e));
  }
  connectedCallback() {
    super.connectedCallback();
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.internals.role = 'slider';
    if (this._value == null) this._value = this._snap(this.num('value', (this.min + this.max) / 2));
    this._sync();
  }
  attributeChangedCallback(name, old, now) {
    if (name === 'value' && this._value != null) this.value = now;
    else if (this._value != null) { this._value = this._snap(this._value); this._sync(); }
    this.redraw();
  }
  formResetCallback() { this.value = this.num('value', (this.min + this.max) / 2); }

  get min() { return this.num('min', 0); } set min(v) { this.setAttribute('min', v); }
  get max() { return this.num('max', 100); } set max(v) { this.setAttribute('max', v); }
  /** With `ticks` the slider only stops on the marks, like allowsTickValuesOnly. */
  get step_() { const n = this.num('ticks', 0); return n > 1 ? (this.max - this.min) / (n - 1) : this.getAttribute('step') === 'any' ? 0 : this.num('step', 0); }
  get value() { return this._value ?? this._snap(this.num('value', (this.min + this.max) / 2)); }
  set value(v) { this._set(parseFloat(v), true); }

  _snap(v) {
    const { min, max, step_: s } = this;
    if (!Number.isFinite(v)) v = min;
    if (s > 0) v = min + Math.round((v - min) / s) * s;
    return +clamp(v, min, max).toFixed(6);
  }
  _set(v, animate) {
    v = this._snap(v);
    if (v === this._value) return false;
    const a = this._centre(); this._value = v;
    if (animate && this.thumb.x != null) this.thumb.jump(this._centre() - a);
    this._sync(); this.redraw();
    return true;
  }
  _sync() {
    const i = this.internals, v = this._value;
    i.ariaValueMin = String(this.min); i.ariaValueMax = String(this.max); i.ariaValueNow = String(v);
    i.ariaLabel = this.getAttribute('label') || this.getAttribute('aria-label'); i.ariaDisabled = String(this.disabled);
    i.setFormValue(String(v));
  }
  get frac() { const f = (this.value - this.min) / (this.max - this.min || 1); return this.rtl ? 1 - f : f; }
  /** Thumb centre for the current value on the unstretched track. */
  _centre() { const w = this.area.offsetWidth; return THUMB[0] / 2 + this.frac * (w - THUMB[0]); }

  _fromX(x) {
    const w = this.area.offsetWidth, f = (x - THUMB[0] / 2) / (w - THUMB[0]);
    this.over = f < 0 ? f * (w - THUMB[0]) : f > 1 ? (f - 1) * (w - THUMB[0]) : 0;
    const c = clamp(f, 0, 1);
    return this.min + (this.rtl ? 1 - c : c) * (this.max - this.min);
  }
  _down(e) {
    if (e.button > 0 || this.disabled) return;
    const x = this.local(e, this.area)[0], c = this._centre();
    this.setPointerCapture(e.pointerId);
    this.pointer = e.pointerId; this.before = this.value;
    this.grab = Math.abs(x - c) <= THUMB[0] / 2 + 6 ? x - c : 0;      // on the thumb: relative drag, else jump to the finger
    this.thumb.held = true;
    if (!this.grab && this._set(this._fromX(x), true)) this.emit('input');
    this.redraw();
  }
  _move(e) {
    if (this.pointer !== e.pointerId) return;
    const x = this.local(e, this.area)[0] - this.grab;
    if (this._set(this._fromX(x), this.step_ > 0)) this.emit('input');
    this.redraw();
  }
  _up(e) {
    if (this.pointer !== e.pointerId) return;
    this.pointer = null;
    // a flick keeps going for a moment ("sliders preserve momentum", WWDC25 284); the distance is our preset
    const v = this.thumb.v, w = this.area.offsetWidth - THUMB[0];
    if (e.type === 'pointerup' && !this.over && !this.step_ && Math.abs(v) > 120 && this.num('stretch', 1) > 0) {
      const d = clamp(v * 0.05, -36, 36) * (this.rtl ? -1 : 1);
      if (this._set(this.value + (d / w) * (this.max - this.min), true)) this.emit('input');
    }
    this.thumb.held = false; this.over = 0;
    if (this.value !== this.before) this.emit('change');
    this.redraw();
  }
  _key(e) {
    if (this.disabled) return;
    const unit = this.step_ || (this.max - this.min) / 100, rtl = this.rtl ? -1 : 1;
    const by = { ArrowRight: rtl, ArrowUp: 1, ArrowLeft: -rtl, ArrowDown: -1, PageUp: 10, PageDown: -10 }[e.key];
    const v = e.key === 'Home' ? this.min : e.key === 'End' ? this.max : by ? this.value + by * unit : null;
    if (v == null) return;
    e.preventDefault();
    if (this._set(v, true)) { this.emit('input'); this.emit('change'); }
  }

  step(dt) {
    const held = this.thumb.held; if (this.hasAttribute('pressed')) this.thumb.held = true;
    let on = this.thumb.step(dt, this._centre(), this.num('stretch', 1));
    this.thumb.held = held;
    on = this.pull.step(rubber(this.over, PULL) * Math.min(1, this.num('stretch', 1)), dt, this.pointer != null ? 0.18 : 0.42, this.pointer != null ? 0 : 0.26, 0.02) || on;
    return on;
  }
  render() {
    const g = this.frame(this.area, PX, PY);
    if (!g) return;
    const { ctx } = this, t = this.thumb, D = this.pull.x, cy = g.h / 2;
    const L = D < 0 ? D : 0.35 * D, Rr = g.w + (D > 0 ? D : 0.35 * D), W = Rr - L;
    const p = clamp(t.press.x, 0, 1), thumbless = this.hasAttribute('thumbless');
    const th = (TRACK + (thumbless ? 4 * t.grow.x : 0)) * (g.w / W) ** 1.7;
    const f = clamp((t.x - THUMB[0] / 2) / (g.w - THUMB[0]), 0, 1), cx = L + THUMB[0] / 2 + f * (W - THUMB[0]);
    const key = `${L.toFixed(2)}|${(Rr - g.w).toFixed(2)}`;
    if (this._ends !== key) { this._ends = key; this.startSlot.style.transform = `translateX(${L.toFixed(2)}px)`; this.endSlot.style.transform = `translateX(${(Rr - g.w).toFixed(2)}px)`; }

    const accent = this.accent, n = this.num('neutral', NaN), pic = this.brightBehind(g) === false;
    // over a picture grey fades into it: use a white veil there
    const rail = pic ? (this.dark ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.5)') : this.dark ? 'rgba(120,120,128,.36)' : 'rgba(120,120,128,.24)';
    const mark = pic ? 'rgba(255,255,255,.85)' : this.dark ? 'rgba(235,235,245,.42)' : 'rgba(60,60,67,.36)', marks = Math.min(50, this.num('ticks', 0));
    const zero = Number.isFinite(n) ? clamp((n - this.min) / (this.max - this.min || 1), 0, 1) : 0, a = L + (this.rtl ? 1 - zero : zero) * W, b = L + f * W, from = Math.min(a, b), to = Math.max(a, b);
    const step = (W - THUMB[0]) / (marks - 1), first = L + THUMB[0] / 2;
    const track = () => {
      pill(ctx, L, cy - th / 2, W, th, rail);
      if (to - from > 0.2) { ctx.save(); ctx.beginPath(); ctx.roundRect(L, cy - th / 2, W, th, th / 2); ctx.clip(); pill(ctx, from, cy - th / 2, to - from, th, accent); ctx.restore(); }
      for (let i = 0; marks > 1 && i < marks; i++) pill(ctx, first + i * step - 1.5, cy + 9, 3, 3, mark);
    };
    if (thumbless) { track(); return; }
    const [w, h] = t.size(...THUMB, this.plain ? 1.08 : this.num('lift', 1.55), 0.055 * Math.min(1, Math.abs(D) / 12));
    if (this.plain) {
      track();
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.16)'; ctx.shadowBlur = 8 * g.dpr; ctx.shadowOffsetY = 2 * g.dpr;
      pill(ctx, cx - w / 2, cy - h / 2, w, h, this.solid && matchMedia('(forced-colors: active)').matches ? 'ButtonText' : '#fff'); ctx.restore();
      return;
    }
    glow(ctx, cx, cy, w, h, accent, 0.16 * p * this.num('glow', 1));
    track();
    const mix = (x, y) => x + (y - x) * p;
    if (drawGlass(ctx, g, {
      ...lensOptions(this, h), cx, cy, w, h, clear: 1, dark: this.dark, white: 1 - p, punch: p > 0.001, page: p > 0.001 ? this.page.locate(g) : null,
      track: { rail: [L, cy - th / 2, W, th], railColour: rgba(rail), fill: to - from > 0.2 ? [from, to] : null, fillColour: rgba(accent), ticks: marks > 1 ? [first, step, marks, cy + 10.5] : null, tickColour: rgba(mark) },
      shadow: { y: mix(1.5, 5), blur: mix(4.5, 7), alpha: mix(0.16, this.dark ? 0.3 : 0.07), line: mix(0.05, this.dark ? 0.5 : 0.2) },
    }) === null) this.unreadable();
  }
}
