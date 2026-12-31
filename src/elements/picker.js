import { drawGlass, stamp } from '../engine/renderer.js';
import { Spring, Thumb, clamp, reduceMotion, rubber } from '../engine/motion.js';
import { glow, lensOptions, pill } from './base.js';
import { Labels } from './labels.js';
import { GlassPanel } from './panel.js';

const PAD = 40, PULL = 30;

/**
 * One choice out of several with a lens that travels between them. Layers, bottom to top, all on one canvas:
 *   sheet   what the control lies on (glass bar or plain rail); redrawn only when something around it changed
 *   labels  every label in the plain colour
 *   seat    the resting mark with the labels in the chosen colour, cut to the shape of the lens
 *   lens    while held: glass that bends the sheet, the seat's labels and the page
 * Seat and lens share one silhouette, so a label changes colour exactly along the edge of the glass.
 */
export class GlassPicker extends GlassPanel {
  static capsule = true;
  constructor(css) {
    super(`:host{display:inline-block;width:100%;outline:none;touch-action:pan-y;cursor:default}:host([disabled]){opacity:.4;pointer-events:none}
      .w{will-change:transform}.c{display:flex}
      ::slotted(button){all:unset;box-sizing:border-box;flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;opacity:0;cursor:default;text-align:center;white-space:nowrap}${css}`,
    '<div class="c"><slot></slot></div>');
    this.thumb = new Thumb(0.28); this.pull = new Spring(); this.swell = new Spring(); this.shine = new Spring();
    this.at = null; this.over = 0; this.lit = 0;
    this.sheet = document.createElement('canvas'); this.seat = document.createElement('canvas'); this.under = document.createElement('canvas');
    this.labels = new Labels(this, () => this.invalidate());
    this.root.querySelector('slot').addEventListener('slotchange', () => { this._sync(); this.labels.reset(); });
    this._listen();
  }
  connectedCallback() { super.connectedCallback(); this.labels.connect(); this._sync(); }
  disconnectedCallback() { super.disconnectedCallback(); this.labels.disconnect(); }
  attributeChangedCallback(name) { if (name === 'value') { this._move(); this._sync(); } this.invalidate(); }

  // ---- value -------------------------------------------------------------------------------------------
  get items() { return [...this.children].filter((n) => n.tagName === 'BUTTON'); }
  get value() { const v = this.getAttribute('value'), l = this.items; return l.some((b) => b.value === v) ? v : l[0]?.value ?? ''; }
  set value(v) { this.setAttribute('value', v); }
  _pick(v) { if (v !== this.value) { this.value = v; this.emit('input'); this.emit('change'); } }
  _sync() {
    const [host, item, state] = this.constructor.roles, now = this.value;
    this.internals.role = host; this.internals.ariaLabel = this.getAttribute('label') || this.getAttribute('aria-label'); this.internals.setFormValue(now);
    for (const b of this.items) {
      const on = b.value === now;
      b.type = 'button'; b.setAttribute('role', item); b.setAttribute(state, String(on)); b.tabIndex = on ? 0 : -1;
      for (const s of b.querySelectorAll('svg:not([width])')) { s.setAttribute('width', 28); s.setAttribute('height', 28); }
    }
  }

  // ---- geometry ----------------------------------------------------------------------------------------
  /** Middle and size of the mark over item i. The mark is wider than its item, as in the native bar. */
  _cell(i = this.items.findIndex((b) => b.value === this.value)) {
    const b = this.items[Math.max(0, i)], { bleed } = this.constructor.spec;
    return b ? { x: b.offsetLeft + b.offsetWidth / 2, w: b.offsetWidth + 2 * bleed, h: b.offsetHeight } : { x: 0, w: 0, h: 0 };
  }
  _nearest(x) { let k = 0, d = 1e9; this.items.forEach((_, i) => { const e = Math.abs(this._cell(i).x - x); if (e < d) { d = e; k = i; } }); return k; }
  /** The value changed from outside: the mark travels there from where it stands. */
  _move() { const c = this._cell().x; if (this.at == null && this.last && this.thumb.x != null) this.thumb.jump(c - this.last); this.last = c; }

  // ---- touch -------------------------------------------------------------------------------------------
  _listen() {
    this.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.disabled || !this.items.length) return;
      e.preventDefault(); this.setPointerCapture(e.pointerId);
      const [x] = this.local(e, this.box), c = this._cell();
      this.pointer = e.pointerId; this.thumb.held = true; this.lit = 1;
      this.grab = Math.abs(x - c.x) < c.w / 2 ? x - c.x : 0;               // on the mark: hold it where it was touched
      this._follow(e, true);
    });
    this.addEventListener('pointermove', (e) => {
      if (this.pointer === e.pointerId) this._follow(e, false);
      else if (this.pointer == null && e.pointerType === 'mouse') { this._touch(e); this.lit = 0.3; this.invalidate(); }
    });
    this.addEventListener('pointerleave', () => { if (this.pointer == null) { this.lit = 0; this.invalidate(); } });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.addEventListener(t, (e) => {
      if (this.pointer !== e.pointerId) return;
      const from = this.at, item = this.items[this._nearest(from ?? this._cell().x)];
      this.pointer = null; this.at = null; this.over = 0; this.lit = 0;
      if (from != null) { this.thumb.jump(this._cell().x - from); this.last = this._cell().x; }
      if (t === 'pointerup' && item) this._pick(item.value);
      // a tap is shorter than the trip: stay glass until the lens has nearly arrived
      const land = () => { if (this.pointer != null) return; if (Math.abs(this.thumb.lag.x) > 14 && this.isConnected && !reduceMotion.matches) { setTimeout(land, 30); return; } this.thumb.held = false; this.invalidate(); };
      setTimeout(land, 90); this.invalidate();
    });
    this.addEventListener('keydown', (e) => {
      const l = this.items, i = l.findIndex((b) => b.value === this.value), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : by ? clamp(i + by, 0, l.length - 1) : -1;
      if (n >= 0) { e.preventDefault(); l[n].focus(); this._pick(l[n].value); }
    });
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && e.detail === 0) this._pick(b.value); });     // Enter, Space, screen readers
    for (const t of ['focusin', 'focusout']) this.addEventListener(t, () => this.invalidate());
  }
  _touch(e) { const [x, y] = this.local(e, this.box); this.touch = { x, y }; }
  _follow(e, jump) {
    this._touch(e);
    const x = this.touch.x - this.grab, a = this._cell(0).x, b = this._cell(this.items.length - 1).x, was = this.at ?? this._cell().x;
    this.over = x < a ? x - a : x > b ? x - b : 0;
    this.at = clamp(x, a, b);
    if (jump) this.thumb.jump(this.at - was);
    this.invalidate();
  }

  // ---- frame -------------------------------------------------------------------------------------------
  step(dt) {
    const t = this.thumb, held = t.held, k = Math.min(1, this.num('stretch', 1)); if (this.hasAttribute('pressed')) t.held = true;
    const w = this.box.offsetWidth, c = this._cell().x;
    if (this._w !== w) { if (this._w != null) this.labels.reset(); this._w = w; this.last = c; t.lag.x = 0; }      // a new size is not a move
    let on = t.step(dt, this.at ?? c, this.num('stretch', 1));
    on = this.swell.step(held && this.pointer != null ? 1 : 0, dt, 0.4, 0.3) || on;
    on = this.pull.step(rubber(this.over, PULL) * k, dt, this.pointer != null ? 0.18 : 0.45, this.pointer != null ? 0 : 0.3, 0.02) || on;
    if (this.shine.step(this.lit, dt, 0.26)) { on = true; this.dirty = true; }
    this.lightUp = this.shine; t.held = held;
    // the bar itself answers: swells a little under the finger and is dragged along past its ends
    const D = this.pull.x, sx = (1 + (0.65 * Math.abs(D)) / w) * (1 + (this.swell.x * k * 7) / w), still = reduceMotion.matches || (Math.abs(D) < 0.02 && Math.abs(this.swell.x) < 1e-3);
    this.box.style.transform = still ? '' : `translateX(${(0.675 * D).toFixed(2)}px) scale(${sx.toFixed(4)},${(1 + (this.swell.x * k * 1.6) / this.box.offsetHeight - Math.abs(D) * 0.0016).toFixed(4)})`;
    if (!still && this.hasAttribute('backdrop')) this.dirty = true;
    return on;
  }
  _layer(c, g) { if (c.width !== g.W || c.height !== g.H) { c.width = g.W; c.height = g.H; } const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, g.W, g.H); x.setTransform(g.dpr, 0, 0, g.dpr, g.px * g.dpr, g.py * g.dpr); return x; }
  _lay(ctx, c, g, cx = 0, cy = 0, s = 1) { ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy); ctx.drawImage(c, -g.px, -g.py, g.W / g.dpr, g.H / g.dpr); ctx.restore(); }

  /** The edge of the bar inside the lens: the thin second outline that gives the rainbow something to split. */
  _contour(x, g, cx, cy, s, p) {
    x.save(); x.translate(cx, cy); x.scale(s, s); x.translate(-cx, -cy);
    x.beginPath(); x.roundRect(0.5, 0.5, g.w - 1, g.h - 1, g.h / 2); x.globalAlpha = p;
    x.lineWidth = 1.1; x.strokeStyle = this.dark ? 'rgba(255,255,255,.2)' : 'rgba(70,80,120,.2)'; x.stroke();
    x.restore();
  }

  render() {
    const g = this.frame(this.box, PAD, PAD);
    if (!g || !this.items.length) return;
    const { ctx, thumb: t } = this, S = this.constructor.spec, cell = this._cell(), cy = g.h / 2, cx = t.x, dark = this.dark;
    if (this.fresh || this.sheet.width !== g.W || this.sheet.height !== g.H) this.paintSheet(this._layer(this.sheet, g), g);
    if (!this.labels.items) this.labels.measure(this.box);
    const ink = this.solid ? 'CanvasText' : dark ? '#fff' : '#000', chosen = this.solid && S.accent ? 'Highlight' : this.chosen;
    const plain = this.labels.picture(g, ink), marked = this.labels.picture(g, chosen, S.heavy);
    const [w, h] = this.plain ? [cell.w, cell.h] : t.sizeWide(cell.w, cell.h, this.num('lift', S.lift)), p = this.plain ? 0 : clamp(t.press.x, 0, 1);
    const shape = { cx: cx + g.px, cy: cy + g.py, w, h, edge: 1 };

    this._lay(ctx, this.sheet, g);
    this._lay(ctx, plain, g);

    const seat = this._layer(this.seat, g), fill = dark ? S.dark : S.light;
    if (this.plain) {
      seat.save(); seat.beginPath(); seat.roundRect(cx - w / 2, cy - h / 2, w, h, h / 2); seat.clip(); this._lay(seat, this.sheet, g); pill(seat, cx - w / 2, cy - h / 2, w, h, fill); this._lay(seat, marked, g); seat.restore();
    } else {
      this._lay(seat, this.sheet, g); pill(seat, cx - w / 2 - 2, cy - h / 2 - 2, w + 4, h + 4, fill, 0); this._lay(seat, marked, g);
      stamp(seat, g.W, g.H, g.dpr, shape, 'destination-in');
      stamp(ctx, g.W, g.H, g.dpr, shape, 'destination-out');
    }
    if (S.shadow && p < 1) { ctx.save(); ctx.globalAlpha = 1 - p; ctx.shadowColor = `rgba(0,0,0,${dark ? 0.35 : 0.16})`; ctx.shadowBlur = 7 * g.dpr; ctx.shadowOffsetY = 1.5 * g.dpr; this._lay(ctx, this.seat, g); ctx.restore(); }
    ctx.save(); ctx.globalAlpha = 1 - p ** 4; this._lay(ctx, this.seat, g); ctx.restore();

    if (p > 0.001) {
      if (S.accent) glow(ctx, cx, cy, w, h, this.accent, 0.07 * p * this.num('glow', 1));
      const under = this._layer(this.under, g), inside = 1 - (1 - S.inside) * p;
      this.paintBackdrop(under, g);
      this._lay(under, this.sheet, g, cx, cy, inside);                                   // the bar, seen smaller through the lens
      this._contour(under, g, cx, cy, inside, p);
      this._lay(under, marked, g, cx, cy, 1 + (this.num('magnify', S.magnify) - 1) * p);
      const o = lensOptions(this, h, S.edge, S.split);
      drawGlass(ctx, g.W, g.H, g.dpr, {
        ...o, magnify: 1, frost: 0, veil: S.veil, shade: o.shade * S.shade, spread: h * 0.24, ...shape, edge: o.edge, clear: 1, dark, backdrop: this.under, opacity: p, punch: p > 0.98,
        shadow: { y: 4, blur: 8, alpha: dark ? 0.28 : 0.09, line: dark ? 0.55 : 0.22 },
      });
    }
    const f = this.items.find((b) => b.matches(':focus-visible'));
    if (f) { ctx.strokeStyle = this.solid ? 'Highlight' : 'rgba(0,136,255,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(cx - cell.w / 2 - 1, cy - cell.h / 2 - 1, cell.w + 2, cell.h + 2, cell.h / 2); ctx.stroke(); }
  }
}
