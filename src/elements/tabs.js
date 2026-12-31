import { drawGlass } from '../engine/renderer.js';
import { Thumb, clamp, rubber } from '../engine/motion.js';
import { LENS_ATTRS, glow, lensOptions, pill } from './base.js';
import { GlassPanel, PANEL_ATTRS } from './panel.js';

// Light DOM buttons stay real, focusable buttons; their picture is painted on the canvas so the lens can bend it.
const icons = new Map();
function icon(svg, colour, w, h, done) {
  const key = `${svg.outerHTML}|${colour}|${w}|${h}`;
  let img = icons.get(key);
  if (!img) {
    const n = svg.cloneNode(true);
    n.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); n.setAttribute('width', w * 3); n.setAttribute('height', h * 3); n.style.color = colour;
    img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(n.outerHTML)}`;
    icons.set(key, img);
  }
  if (!img.complete) img.addEventListener('load', done, { once: true });
  return img;
}

class GlassPicker extends GlassPanel {
  static capsule = true;
  static look = { milk: 1, frost: 3, edge: 0.21, dispersion: 0.03 };
  constructor(css, content) {
    super(`:host{outline:none;touch-action:pan-y;cursor:default}:host([disabled]){opacity:.4;pointer-events:none}
      .c{display:flex}.over{position:absolute;inset:0}.over canvas{z-index:1}
      ::slotted(button){all:unset;box-sizing:border-box;flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;opacity:0;cursor:default;text-align:center}${css}`, content);
    this.sheet = this.canvas;                                   // the panel's own canvas; the lens gets another
    this.over = this.root.querySelector('.over'); this.lens = this.over.querySelector('canvas'); this.lensSrc = document.createElement('canvas');
    this.sheetSrc = this.src; this.thumb = new Thumb(); this.at = null;
    this.root.querySelector('slot').addEventListener('slotchange', () => { this._sync(); this.invalidate(); });
    this.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || this.disabled || !this.items.length) return;
      e.preventDefault(); this.setPointerCapture(e.pointerId);
      const x = this._x(e), c = this._centre();
      this.pointer = e.pointerId; this.thumb.held = true; this.grab = Math.abs(x - c) < this._cell().w / 2 ? x - c : 0;
      this._goto(x - this.grab);
    });
    this.addEventListener('pointermove', (e) => { if (this.pointer === e.pointerId) this._goto(this._x(e) - this.grab, true); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.addEventListener(t, (e) => {
      if (this.pointer !== e.pointerId) return;
      this.pointer = null;
      const list = this.items, i = this._nearest(this.at ?? this._centre()), from = this.at;
      this.at = null;
      if (from != null) this.thumb.jump(this._centre() - from);
      if (t === 'pointerup' && list[i]) this._pick(list[i].value);
      setTimeout(() => { if (this.pointer == null) { this.thumb.held = false; this.invalidate(); } }, 120);
      this.invalidate();
    });
    this.addEventListener('keydown', (e) => {
      const l = this.items, i = l.findIndex((b) => b.value === this.value), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      const n = e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : by ? clamp(i + by, 0, l.length - 1) : -1;
      if (n >= 0) { e.preventDefault(); l[n].focus(); this._pick(l[n].value); }
    });
    for (const t of ['focusin', 'focusout']) this.addEventListener(t, () => this.invalidate());
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && e.detail === 0) this._pick(b.value); });     // keyboard and screen reader
  }
  connectedCallback() { super.connectedCallback(); this._sync(); document.fonts?.ready.then(() => this.invalidate()); }
  attributeChangedCallback(name) { if (name === 'value') { this._move(); this._sync(); } this.invalidate(); }
  get items() { return [...this.children].filter((n) => n.tagName === 'BUTTON'); }
  get value() { const v = this.getAttribute('value'); return this.items.some((b) => b.value === v) ? v : this.items[0]?.value ?? ''; }
  set value(v) { this.setAttribute('value', v); }
  _pick(v) { if (v !== this.value) { this.value = v; this.emit('input'); this.emit('change'); } }
  _move() { const c = this._centre(); if (this.at == null && this.last != null && this.thumb.x != null) this.thumb.jump(c - this.last); this.last = c; }
  _sync() {
    const [host, item, state] = this.constructor.roles;
    this.internals.role = host; this.internals.ariaLabel = this.getAttribute('label'); this.internals.setFormValue(this.value);
    for (const b of this.items) { const on = b.value === this.value; b.type = 'button'; b.setAttribute('role', item); b.setAttribute(state, String(on)); b.tabIndex = on ? 0 : -1; }
  }
  _x(e) { return this.local(e, this.box)[0]; }
  _cell(i = this.items.findIndex((b) => b.value === this.value)) { const b = this.items[Math.max(0, i)]; return b ? { x: b.offsetLeft + b.offsetWidth / 2, w: b.offsetWidth, h: b.offsetHeight } : { x: 0, w: 0, h: 0 }; }
  _centre() { return this._cell().x; }
  _nearest(x) { let k = 0, d = 1e9; this.items.forEach((_, i) => { const e = Math.abs(this._cell(i).x - x); if (e < d) { d = e; k = i; } }); return k; }
  _goto(x, drag) {
    const n = this.items.length, a = this._cell(0).x, b = this._cell(n - 1).x, was = this.at ?? this._centre();
    this.at = x < a ? a + rubber(x - a, 14) : x > b ? b + rubber(x - b, 14) : x;
    if (!drag) this.thumb.jump(this.at - was);
    this.invalidate();
  }
  step(dt) {
    const held = this.thumb.held; if (this.hasAttribute('pressed')) this.thumb.held = true;
    const c = this._centre(); if (this.last == null || !this.last) this.last = c;
    if (this.last !== c && this.pointer == null && this._w !== this.box.offsetWidth) this.last = c;      // relayout, not a move
    this._w = this.box.offsetWidth;
    const on = this.thumb.step(dt, this.at ?? c, this.num('stretch', 1));
    this.thumb.held = held; return on;
  }
  _paint(ctx, colour, active) {
    const o = this.box.getBoundingClientRect(), k = (this.box.offsetWidth / o.width) || 1;
    for (const b of this.items) {
      const cs = getComputedStyle(b), c = typeof colour === 'function' ? colour(b) : colour;
      const walk = (n) => {
        if (n.nodeType === 3 && n.data.trim()) {
          const range = document.createRange(); range.selectNodeContents(n);
          const r = range.getBoundingClientRect(), s = n.parentElement === b ? cs : getComputedStyle(n.parentElement);
          ctx.font = `${s.fontStyle} ${active?.(b) ? Math.max(600, +s.fontWeight) : s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
          if ('letterSpacing' in ctx) ctx.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing;
          const m = ctx.measureText(n.data.trim()), asc = m.fontBoundingBoxAscent, h = asc + m.fontBoundingBoxDescent;
          ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
          ctx.fillText(n.data.trim(), (r.left + r.width / 2 - o.left) * k, (r.top - o.top) * k + (r.height * k - h) / 2 + asc);
        } else if (n.nodeName.toLowerCase() === 'svg') {
          const r = n.getBoundingClientRect(), img = icon(n, c, Math.round(r.width * k), Math.round(r.height * k), () => this.invalidate());
          if (img.complete && img.naturalWidth) ctx.drawImage(img, (r.left - o.left) * k, (r.top - o.top) * k, r.width * k, r.height * k);
        } else n.childNodes?.forEach(walk);
      };
      b.childNodes.forEach(walk);
    }
  }
  _swap(canvas, src) { this.canvas = canvas; this.ctx = canvas.getContext('2d'); this.src = src; }
  render() {
    this._swap(this.sheet, this.sheetSrc); this.renderSheet(); this._swap(this.lens, this.lensSrc);
    const g = this.frame(this.box, 40, 30);
    if (!g || !this.items.length) return;
    const { ctx } = this, sctx = this.src.getContext('2d'), t = this.thumb, p = clamp(t.press.x, 0, 1), cell = this._cell(), S = this.constructor.spec, cy = g.h / 2;
    const [w, h] = t.size(cell.w, cell.h, this.plain ? 1 : this.num('lift', S.lift)), cx = t.x, ink = this.dark ? '#fff' : '#000';
    // small labels need a stronger blue than a track does
    const accent = this.getAttribute('tint') || (this.solid ? this.accent : this.dark ? '#5cb8ff' : '#0066d6');
    const on = (b) => b.value === (this.at != null ? this.items[this._nearest(this.at)]?.value : this.value);
    const colour = (b) => (S.accent && on(b) ? accent : ink);
    const q = this.plain ? 0 : p;
    if (q < 0.999) {
      ctx.save(); ctx.globalAlpha = 1 - q;
      if (S.shadow) { ctx.shadowColor = 'rgba(0,0,0,.14)'; ctx.shadowBlur = 6 * g.dpr; ctx.shadowOffsetY = 1.5 * g.dpr; }
      pill(ctx, cx - w / 2, cy - h / 2, w, h, this.dark ? S.dark : S.light); ctx.restore();
    }
    this._paint(ctx, colour, S.bold ? on : null);
    if (q > 0.001) {
      if (S.accent) glow(ctx, cx, cy, w, h, accent, 0.1 * q * this.num('glow', 1));
      const known = this.paintBackdrop(sctx, g);
      // the lens lies on the bar, so it bends the finished bar, not the bare picture
      if (known) this.seat(sctx, g);
      this._paint(sctx, S.accent ? accent : ink, S.bold ? on : null);
      drawGlass(ctx, g.W, g.H, g.dpr, {
        ...lensOptions(this, h, 0.13), magnify: this.num('magnify', 1.08), cx: cx + g.px, cy: cy + g.py, w, h, clear: 1, dark: this.dark, backdrop: this.src, opacity: q, punch: true,
        shadow: { y: 4, blur: 7, alpha: this.dark ? 0.28 : 0.1, line: this.dark ? 0.5 : 0.2 },
      });
    }
    const f = this.items.find((b) => b.matches(':focus-visible'));
    if (f) { ctx.strokeStyle = 'rgba(0,136,255,.6)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(cx - cell.w / 2 - 1, cy - cell.h / 2 - 1, cell.w + 2, cell.h + 2, cell.h / 2); ctx.stroke(); }
  }
  renderSheet() { super.render(); }
  seat(ctx, g) { const s = this.sheet, k = parseFloat(s.style.width) / s.width; ctx.drawImage(s, parseFloat(s.style.left), parseFloat(s.style.top), s.width * k, s.height * k); }
}

const ATTRS = [...new Set([...PANEL_ATTRS, ...LENS_ATTRS, 'value', 'label'])];
const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';

export class GlassSegmented extends GlassPicker {
  static observedAttributes = ATTRS;
  static roles = ['radiogroup', 'radio', 'aria-checked'];
  static spec = { lift: 1.32, light: '#fff', dark: 'rgba(118,118,124,.85)', shadow: true, bold: true };
  constructor() {
    super(`:host{display:inline-block;width:100%;height:36px;font:500 14px/1 ${FONT}}.w>canvas,.bd{display:none}.rail{position:absolute;inset:0;border-radius:18px}.c{padding:2px}`,
      '<div class="rail"></div><div class="c"><slot></slot></div><div class="over"><canvas></canvas></div>');
    this.rail = this.root.querySelector('.rail');
  }
  get fill() { return this._bright === false && this.hasAttribute('backdrop') ? (this.dark ? 'rgba(40,40,44,.62)' : 'rgba(238,238,242,.72)') : this.dark ? 'rgba(120,120,128,.28)' : 'rgba(120,120,128,.16)'; }
  renderSheet() { const g = this.frame(this.box, 0, 0); if (g) this.brightBehind(g); this.rail.style.background = this.fill; }
  seat(ctx, g) { pill(ctx, 0, 0, g.w, g.h, this.fill); }
}
export class GlassTabbar extends GlassPicker {
  static observedAttributes = ATTRS;
  static roles = ['tablist', 'tab', 'aria-selected'];
  static spec = { lift: 1.22, light: 'rgba(0,0,0,.075)', dark: 'rgba(255,255,255,.13)', accent: true };
  constructor() {
    super(`:host{display:inline-block;height:62px;width:100%;max-width:420px;font:600 10px/12px ${FONT}}.c{padding:4px}::slotted(button){flex-direction:column;gap:3px}`,
      '<div class="c"><slot></slot></div><div class="over"><canvas></canvas></div>');
  }
}
