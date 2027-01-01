import { sharpenLater } from '../engine/loop.js';
import { drawGlass, outline, scratch } from '../engine/renderer.js';
import { Spring, Thumb, clamp, reduceMotion, rubber } from '../engine/motion.js';
import { glow, lensOptions, pill } from './base.js';
import { Labels } from './labels.js';
import { GlassPanel } from './panel.js';

const PAD = 40, PULL = 30;

/**
 * One choice out of several with a lens that travels between them. Layers, bottom to top, all on one canvas:
 *   sheet   what the control lies on (glass bar or plain rail); kept, redrawn only when something around it changed
 *   labels  every label in the plain colour; kept
 *   seat    the resting mark with the labels in the chosen colour, cut to the shape of the lens
 *   lens    while held: glass that bends the sheet, the seat's labels and the page
 * Seat and lens share one silhouette, so a label changes colour exactly along the edge of the glass. Sheet and labels also
 * live on the GPU, so a lens that travels over a resting bar only changes a few numbers there.
 */
export class GlassPicker extends GlassPanel {
  static capsule = true;
  flatLight = true;                                           // the light under the finger is a gradient on top, see _light
  constructor(css) {
    super(`:host{display:inline-block;width:100%;outline:none;touch-action:pan-y;cursor:default}:host([disabled]){opacity:.4;pointer-events:none}
      .w{will-change:transform}.c{display:flex}
      ::slotted(button){all:unset;box-sizing:border-box;flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;opacity:0;cursor:default;text-align:center;white-space:nowrap}${css}`,
    '<div class="c"><slot></slot></div>');
    this.thumb = new Thumb(0.28); this.pull = new Spring(); this.swell = new Spring(); this.shine = new Spring();
    this.at = null; this.over = 0; this.lit = 0;
    this.sheet = document.createElement('canvas'); this.sheets = 0;
    this.labels = new Labels(this, () => this.redraw());
    this.root.querySelector('slot').addEventListener('slotchange', () => { this._sync(); this.labels.reset(); });
    this._listen();
  }
  connectedCallback() { super.connectedCallback(); this.labels.connect(); this._sync(); }
  disconnectedCallback() { super.disconnectedCallback(); this.labels.disconnect(); }
  attributeChangedCallback(name) { if (name === 'value') { this._move(); this._sync(); this._next(); } else super.attributeChangedCallback(name); }

  // ---- value -------------------------------------------------------------------------------------------
  get items() { return this.once('items', () => [...this.children].filter((n) => n.tagName === 'BUTTON')); }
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
      else if (this.pointer == null && e.pointerType === 'mouse') { this._touch(e); this.lit = 0.3; this._next(); }
    });
    this.addEventListener('pointerleave', () => { if (this.pointer == null) { this.lit = 0; this._next(); } });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.addEventListener(t, (e) => {
      if (this.pointer !== e.pointerId) return;
      const from = this.at, item = this.items[this._nearest(from ?? this._cell().x)];
      this.pointer = null; this.at = null; this.over = 0; this.lit = 0;
      if (from != null) { this.thumb.jump(this._cell().x - from); this.last = this._cell().x; }
      if (t === 'pointerup' && item) this._pick(item.value);
      // a tap is shorter than the trip: stay glass until the lens has nearly arrived
      const land = () => { if (this.pointer != null) return; if (Math.abs(this.thumb.lag.x) > 14 && this.isConnected && !reduceMotion.matches) { setTimeout(land, 30); return; } this.thumb.held = false; this._next(); };
      setTimeout(land, 90); this._next();
    });
    this.addEventListener('keydown', (e) => {
      const l = this.items, i = l.findIndex((b) => b.value === this.value), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : by ? clamp(i + by, 0, l.length - 1) : -1;
      if (n >= 0) { e.preventDefault(); l[n].focus(); this._pick(l[n].value); }
    });
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && e.detail === 0) this._pick(b.value); });     // Enter, Space, screen readers
    for (const t of ['focusin', 'focusout']) this.addEventListener(t, () => this.redraw());
  }
  _touch(e) { const [x, y] = this.local(e, this.box); this.touch = { x, y }; }
  _follow(e, jump) {
    this._touch(e);
    const x = this.touch.x - this.grab, a = this._cell(0).x, b = this._cell(this.items.length - 1).x, was = this.at ?? this._cell().x;
    this.over = x < a ? x - a : x > b ? x - b : 0;
    this.at = clamp(x, a, b);
    if (jump) this.thumb.jump(this.at - was);
    this._next();
  }

  // ---- frame -------------------------------------------------------------------------------------------
  step(dt) {
    const t = this.thumb, held = t.held, k = Math.min(1, this.num('stretch', 1)); if (this.hasAttribute('pressed')) t.held = true;
    const w = this.box.offsetWidth, c = this._cell().x;
    if (this._w !== w) { if (this._w != null) this.labels.reset(); this._w = w; this.last = c; t.lag.x = 0; }      // a new size is not a move
    let on = t.step(dt, this.at ?? c, this.num('stretch', 1));
    on = this.swell.step(held && this.pointer != null ? 1 : 0, dt, 0.4, 0.3) || on;
    on = this.pull.step(rubber(this.over, PULL) * k, dt, this.pointer != null ? 0.18 : 0.45, this.pointer != null ? 0 : 0.3, 0.02) || on;
    if (this.shine.step(this.lit, dt, 0.26)) on = true;
    this.lightUp = this.shine; t.held = held;
    // the bar itself answers: swells a little under the finger and is dragged along past its ends
    const D = this.pull.x, sx = (1 + (0.65 * Math.abs(D)) / w) * (1 + (this.swell.x * k * 7) / w), still = reduceMotion.matches || (Math.abs(D) < 0.02 && Math.abs(this.swell.x) < 1e-3);
    const css = still ? '' : `translateX(${(0.675 * D).toFixed(2)}px) scale(${sx.toFixed(4)},${(1 + (this.swell.x * k * 1.6) / this.box.offsetHeight - Math.abs(D) * 0.0016).toFixed(4)})`;
    if (this._pose !== css) { this._pose = css; this.box.style.transform = css; if (this.page.el) this._slid = true; }
    return on;
  }
  /** The bar as a layer of its own. `whole`: its look changed; otherwise it only slid a little over its backdrop, which need not be exact. */
  _paintSheet(g) {
    const c = this.sheet, whole = this.fresh || c.width !== g.W || c.height !== g.H, now = performance.now();
    if (!whole && !(this._slid && now - this._sheetAt > 28)) return;
    if (c.width !== g.W || c.height !== g.H) { c.width = g.W; c.height = g.H; }
    const x = c.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.clearRect(0, 0, g.W, g.H); x.setTransform(g.dpr, 0, 0, g.dpr, g.px * g.dpr, g.py * g.dpr);
    this.paintSheet(x, g);
    this._sheetAt = now; this._slid = false; this._coarse = g.scale < g.dpr; if (whole) { this.sheets++; this._calm = !this.own; }
  }
  /** Light gathers under the finger: the same curve as u_touch in the shader. */
  _light(ctx, g) {
    const z = this.shine.x;
    if (!this.touch || z < 0.005 || this.plain) return;
    const { x, y } = this.touch, R = 3 * (0.6 * Math.min(g.w, g.h) + 24), f = ctx.createRadialGradient(x, y, 0, x, y, R);
    for (let i = 0; i <= 10; i++) f.addColorStop(i / 10, `rgba(255,255,255,${(i < 10 ? z * 0.18 * Math.exp(-((0.3 * i) ** 2)) : 0).toFixed(4)})`);
    ctx.save(); ctx.fillStyle = f; ctx.fill(outline({ cx: g.w / 2, cy: g.h / 2, w: g.w, h: g.h })); ctx.restore();
  }
  sharpen() { if (this._coarse) this.redraw(); else this._next(); }
  _lay(ctx, c, g) { ctx.drawImage(c, -g.px, -g.py, g.W / g.dpr, g.H / g.dpr); }

  /** The edge of the bar inside the lens: the thin second outline that gives the rainbow something to split. */
  _contoured(g) {
    const x = scratch(g.W, g.H);
    x.drawImage(this.sheet, 0, 0); x.setTransform(g.dpr, 0, 0, g.dpr, g.px * g.dpr, g.py * g.dpr);
    x.beginPath(); x.roundRect(0.5, 0.5, g.w - 1, g.h - 1, g.h / 2);
    x.lineWidth = 1.1; x.strokeStyle = this.dark ? 'rgba(255,255,255,.2)' : 'rgba(70,80,120,.2)'; x.stroke();
    return x.canvas;
  }
  /** Which state of the bar the lens shows. Sending the bar to the GPU is the
   *  dear part, so while it changes the lens keeps an older one: the picture behind a frosted bar hardly shows in there. */
  _sheetVersion() {
    const now = performance.now();
    if (this._inLens !== this.sheets) { if (this.moving && this._inLens != null && now - this._inLensAt < (this._calm ? 400 : 45)) sharpenLater(this); else { this._inLens = this.sheets; this._inLensAt = now; } }
    return this._inLens;
  }

  render() {
    const g = this.frame(this.box, PAD, PAD);
    if (!g || !this.items.length) return;
    const { ctx, thumb: t } = this, S = this.constructor.spec, cell = this._cell(), cy = g.h / 2, cx = t.x, dark = this.dark;
    this._paintSheet(g);
    if (!this.labels.items) this.labels.measure(this.box);
    const ink = this.solid ? 'CanvasText' : dark ? '#fff' : '#000', chosen = this.solid && S.accent ? 'Highlight' : this.chosen;
    const plain = this.labels.picture(g, ink), marked = this.labels.picture(g, chosen, S.heavy);
    const [w, h] = this.plain ? [cell.w, cell.h] : t.sizeWide(cell.w, cell.h, this.num('lift', S.lift)), p = this.plain ? 0 : clamp(t.press.x, 0, 1);
    const shape = { cx, cy, w, h }, path = outline(shape);
    this._lay(ctx, this.sheet, g);
    this._light(ctx, g);
    this._lay(ctx, plain, g);
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000'; ctx.fill(path); ctx.globalCompositeOperation = 'source-over';

    if (S.shadow && p < 1) {                                  // only outside the mark: it may be translucent
      const around = new Path2D(); around.rect(-g.px, -g.py, g.W / g.dpr, g.H / g.dpr); around.addPath(path);
      ctx.save(); ctx.clip(around, 'evenodd'); ctx.globalAlpha = 1 - p; ctx.shadowColor = 'rgba(0,0,0,.16)'; ctx.shadowBlur = 7 * g.dpr; ctx.shadowOffsetY = 1.5 * g.dpr; ctx.fill(path); ctx.restore();
    }
    if (p < 0.998) {
      const X = Math.max(0, Math.floor((cx - w / 2 - 2 + g.px) * g.dpr)), Y = Math.max(0, Math.floor((cy - h / 2 - 2 + g.py) * g.dpr)), bw = Math.ceil((w + 5) * g.dpr), bh = Math.ceil((h + 5) * g.dpr), seat = scratch(bw, bh);
      seat.drawImage(this.sheet, -X, -Y); seat.fillStyle = dark ? S.dark : S.light; seat.fillRect(0, 0, bw, bh); seat.drawImage(marked, -X, -Y);
      seat.setTransform(g.dpr, 0, 0, g.dpr, g.px * g.dpr - X, g.py * g.dpr - Y); seat.globalCompositeOperation = 'destination-in'; seat.fillStyle = '#000'; seat.fill(path);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1 - p ** 4; ctx.drawImage(seat.canvas, 0, 0, bw, bh, X, Y, bw, bh); ctx.restore();
    }
    if (p > 0.001) {
      if (S.accent) glow(ctx, cx, cy, w, h, this.accent, 0.07 * p * this.num('glow', 1));
      const o = lensOptions(this, h, S.edge, S.split);
      if (drawGlass(ctx, g, {
        ...o, magnify: 1, frost: 0, veil: S.veil, shade: o.shade * S.shade, spread: h * 0.24, ...shape, clear: 1, dark, opacity: p, punch: p > 0.98,
        page: this.page.locate(g),
        sheet: { owner: this, slot: 'sheet', version: `${this._sheetVersion()}|${g.W}|${g.H}`, canvas: () => this._contoured(g), scale: 1 - (1 - S.inside) * p },      // the bar, seen smaller
        marks: { owner: this, slot: 'marks', version: `${this.labels.version}|${chosen}|${g.W}|${g.H}|${g.dpr}`, canvas: () => marked, scale: 1 + (this.num('magnify', S.magnify) - 1) * p },
        shadow: { y: 4, blur: 8, alpha: dark ? 0.28 : 0.09, line: dark ? 0.55 : 0.22 },
      }) === null) this.unreadable();
    }
    const f = this.items.find((b) => b.matches(':focus-visible'));
    if (f) { ctx.strokeStyle = this.solid ? 'Highlight' : 'rgba(0,136,255,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(cx - cell.w / 2 - 1, cy - cell.h / 2 - 1, cell.w + 2, cell.h + 2, cell.h / 2); ctx.stroke(); }
  }
}
