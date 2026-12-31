import { drawGlass } from '../engine/renderer.js';
import { Spring, Thumb, clamp } from '../engine/motion.js';
import { COMMON_ATTRS, GlassElement, LENS_ATTRS, glow, lensOptions, pill, rgba } from './base.js';

const W = 64, H = 28, THUMB = [39, 24], GAP = 2, TRAVEL = W - 2 * GAP - THUMB[0];

export class GlassSwitch extends GlassElement {
  static observedAttributes = [...COMMON_ATTRS, ...LENS_ATTRS, 'checked', 'label'];
  constructor() {
    super(`:host{width:${W}px;height:${H}px;outline:none;touch-action:pan-y;cursor:default;vertical-align:middle;border-radius:14px}
      :host([disabled]){opacity:.4;pointer-events:none}
      :host(:focus-visible){outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 55%,transparent);outline-offset:3px}
      :host::after{content:"";position:absolute;inset:-8px -4px}.box{position:absolute;inset:0}`, '<div class="box"><canvas></canvas></div>');
    this.box = this.root.querySelector('.box');
    this.thumb = new Thumb(); this.fill = new Spring(); this.drag = null;
    this.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.disabled) return;
      this.setPointerCapture(e.pointerId); this.pointer = e.pointerId; this.x0 = this.local(e, this.box)[0]; this.moved = false;
      this.thumb.held = true; this.invalidate();
    });
    this.addEventListener('pointermove', (e) => {
      if (this.pointer !== e.pointerId) return;
      const dx = this.local(e, this.box)[0] - this.x0;
      if (Math.abs(dx) > 3) this.moved = true;
      if (this.moved) { this.drag = clamp((this.checked ? TRAVEL : 0) + dx, 0, TRAVEL); this.invalidate(); }
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.addEventListener(t, (e) => {
      if (this.pointer !== e.pointerId) return;
      this.pointer = null;
      const want = t !== 'pointerup' ? this.checked : this.moved ? this.drag > TRAVEL / 2 : !this.checked;
      const at = this.drag; this.drag = null;
      if (at != null) this.thumb.jump((this.checked ? TRAVEL : 0) - at);
      this._toggle(want);
      // a tap still shows the lens on its way across
      setTimeout(() => { if (this.pointer == null) { this.thumb.held = false; this.invalidate(); } }, this.moved ? 0 : 160);
      this.invalidate();
    });
    this.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !this.disabled) { e.preventDefault(); this._toggle(!this.checked); } });
  }
  connectedCallback() { super.connectedCallback(); if (!this.hasAttribute('tabindex')) this.tabIndex = 0; this.internals.role = 'switch'; this._sync(); }
  attributeChangedCallback(name, old, now) {
    if (name === 'checked' && (old == null) !== (now == null) && this.thumb.x != null && this.drag == null) this.thumb.jump(now == null ? -TRAVEL : TRAVEL);
    this._sync(); this.invalidate();
  }
  get checked() { return this.hasAttribute('checked'); }
  set checked(v) { this.toggleAttribute('checked', !!v); }
  _toggle(v) { if (v !== this.checked) { this.checked = v; this.emit('input'); this.emit('change'); } }
  _sync() {
    const i = this.internals;
    i.ariaChecked = String(this.checked); i.ariaLabel = this.getAttribute('label') || this.getAttribute('aria-label'); i.ariaDisabled = String(this.disabled);
    i.setFormValue(this.checked ? this.getAttribute('value') || 'on' : null);
  }
  step(dt) {
    const held = this.thumb.held; if (this.hasAttribute('pressed')) this.thumb.held = true;
    let on = this.thumb.step(dt, this.drag ?? (this.checked ? TRAVEL : 0), this.num('stretch', 1));
    this.thumb.held = held;
    return this.fill.step((this.drag != null ? this.drag > TRAVEL / 2 : this.checked) ? 1 : 0, dt, 0.28) || on;
  }
  render() {
    const g = this.frame(this.box, 40, 34);
    if (!g) return;
    const { ctx } = this, sctx = this.src.getContext('2d'), t = this.thumb, p = clamp(t.press.x, 0, 1), k = clamp(this.fill.x, 0, 1);
    const on = this.getAttribute('tint') || (this.dark ? '#30d158' : '#34c759');
    const a = rgba(this.brightBehind(g) === false ? 'rgba(235,235,245,.42)' : this.dark ? 'rgba(120,120,128,.55)' : 'rgba(120,120,128,.32)'), b = rgba(on), m = a.map((v, i) => v + (b[i] - v) * k);
    const colour = `rgba(${m.slice(0, 3).map((v) => Math.round(v * 255)).join(',')},${m[3].toFixed(3)})`;
    const cx = GAP + THUMB[0] / 2 + t.x, cy = H / 2, [w, h] = t.size(...THUMB, this.plain ? 1.04 : this.num('lift', 1.5));
    glow(ctx, cx, cy, w, h, on, 0.13 * p * k * this.num('glow', 1));
    pill(ctx, 0, 0, W, H, colour);
    if (this.plain) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.16)'; ctx.shadowBlur = 6 * g.dpr; pill(ctx, cx - w / 2, cy - h / 2, w, h, '#fff'); ctx.restore(); return; }
    let backdrop = null;
    if (p > 0.001) {
      this.paintBackdrop(sctx, g);
      // the lens floats high above the track and shows it smaller (native capture: 21 of 28 pt = 0.75)
      const s = 1 - 0.25 * p;
      sctx.save(); sctx.translate(cx, cy); sctx.scale(s, s); sctx.translate(-cx, -cy); pill(sctx, 0, 0, W, H, colour); sctx.restore();
      backdrop = this.src;
    }
    const mix = (x, y) => x + (y - x) * p;
    if (drawGlass(ctx, g.W, g.H, g.dpr, {
      ...lensOptions(this, h, 0.17, 0.04), cx: cx + g.px, cy: cy + g.py, w, h, clear: 1, dark: this.dark, backdrop, white: 1 - p, punch: true,
      shadow: { y: mix(1, 5), blur: mix(3, 7), alpha: mix(0.12, this.dark ? 0.3 : 0.1), line: mix(0.04, this.dark ? 0.5 : 0.2) },
    }) === null) { this._tainted = true; this.invalidate(); }
  }
}
