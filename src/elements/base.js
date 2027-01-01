import { forget, motionScale, request, sharpenLater, shown, tooSoon } from '../engine/loop.js';
import { Page } from '../engine/page.js';
import { release, supported } from '../engine/renderer.js';

const dark = matchMedia('(prefers-color-scheme: dark)');
const lessGlass = matchMedia('(prefers-reduced-transparency: reduce)');
const forced = matchMedia('(forced-colors: active)');
const all = new Set();
const refresh = () => all.forEach((el) => el.invalidate());
for (const m of [dark, lessGlass, forced]) m.addEventListener('change', refresh);
addEventListener('resize', refresh);
document.fonts?.addEventListener('loadingdone', refresh);       // labels painted on canvas follow a web font that arrives late
addEventListener('glass-context', () => setTimeout(refresh, 50));
// Scrolling only matters when a control and its backdrop do not move together
let scrolled = 0;
addEventListener('scroll', () => { scrolled ||= requestAnimationFrame(() => { scrolled = 0; all.forEach((el) => !el.hidden_ && el.hasAttribute('backdrop') && el.page.moved(el.stageBox) && el.shift()); }); }, { capture: true, passive: true });
new MutationObserver(refresh).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-theme'] });

const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const colours = new Map();
/** Any CSS colour -> [r, g, b, a], 0..1 */
export function rgba(css) {
  if (!colours.has(css)) {
    probe.canvas.width = probe.canvas.height = 1;
    probe.fillStyle = '#000'; probe.fillStyle = css; probe.fillRect(0, 0, 1, 1);
    colours.set(css, [...probe.getImageData(0, 0, 1, 1).data].map((v) => v / 255));
  }
  return colours.get(css);
}

export class GlassElement extends HTMLElement {
  static formAssociated = true;
  constructor(css, html) {
    super();
    this.internals = this.attachInternals();
    this.root = this.attachShadow({ mode: 'open', delegatesFocus: this.constructor.delegatesFocus || false });
    this.root.innerHTML = `<style>:host{display:inline-block;position:relative;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}:host([hidden]){display:none}canvas{position:absolute;pointer-events:none;display:block}${css}</style>${html}`;
    this.canvas = this.root.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.page = new Page(this); this.stageBox = this;
    this._ro = new ResizeObserver(() => this.redraw());
    // out of sight nothing is drawn. The room left for the shadow is measured on screen: look again when it changes
    this._io = new IntersectionObserver((l) => {
      const e = l.at(-1); this.hidden_ = !e.isIntersecting;
      if (!this.hidden_ && (this.dirty || this._room !== this.room(e.boundingClientRect))) this.redraw();
    }, { rootMargin: '120px', scrollMargin: '120px', threshold: [0, 0.5, 1] });
  }
  connectedCallback() {
    for (const k of ['value', 'checked', 'min', 'max', 'disabled']) if (Object.hasOwn(this, k)) { const v = this[k]; delete this[k]; this[k] = v; }
    all.add(this); this._ro.observe(this); this._io.observe(this); this.invalidate();
  }
  disconnectedCallback() { all.delete(this); this._ro.disconnect(); this._io.disconnect(); forget(this); release(this); this.page.meta = null; this._raf = 0; this._last = 0; }
  attributeChangedCallback(name) { if (name === 'backdrop') { this._lumaAt = 0; this.page.changed(); } this.redraw(); }

  num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  /** Answers that cannot change within one frame are worked out once. */
  once(name, f) { const m = this._memo; return m ? (name in m ? m[name] : (m[name] = f())) : f(); }
  get dark() {
    return this.once('dark', () => {
      const own = this.getAttribute('scheme');
      if (own === 'dark' || own === 'light') return own === 'dark';
      const near = this.closest('[data-theme]')?.dataset.theme;
      return near === 'dark' || near === 'light' ? near === 'dark' : dark.matches;
    });
  }
  get rtl() { return this.once('rtl', () => getComputedStyle(this).direction === 'rtl'); }
  get accent() { return forced.matches ? 'Highlight' : this.getAttribute('tint') || (this.dark ? '#0091ff' : '#0088ff'); }
  get plain() { return lessGlass.matches || forced.matches || !supported(); }
  get solid() { return lessGlass.matches || forced.matches; }

  // ---- what has to be drawn again -------------------------------------------------------------------------
  /** Everything, the picture behind the control included. Call it after you redraw a canvas named in `backdrop`. */
  invalidate() { this.page.changed(); this.redraw(); }
  /** The control itself changed, the picture behind it did not. */
  redraw() { this.dirty = true; this._next(); }
  /** The picture behind the control is in motion: follow it, at a pace the machine can keep. */
  backdropChanged() { this.page.changed(); this._behind = true; this._next(); }
  /** The control moved over its backdrop. */
  shift() { this._behind = true; this._next(); }
  /** Called at rest when the last picture was a simplified one. */
  sharpen() { this.redraw(); }
  /** Draw right now instead of in the next frame. */
  paint() { this.dirty = true; this._tick(performance.now()); }

  _next() { if (!this._raf && this.isConnected) { this._raf = 1; request(this); } }
  _tick(t) {
    this._raf = 0;
    if (this.hidden_ && this.drawn) { this._last = 0; this.dirty = true; return; }
    const dt = this._last ? Math.min(0.04, (t - this._last) / 1000) : 1 / 60;
    this._memo = {};
    const moving = this.step ? this.step(dt) : false;
    this._last = moving ? t : 0;
    if (!moving && !this.dirty && this._behind && tooSoon(this)) { this._memo = null; this._next(); return; }
    // fresh: cached layers must be redrawn in this frame
    this.own = this.dirty; this.fresh = this.dirty || this._behind || this.page.video; this.moving = moving || this._behind;
    if (this.page.video) this.page.changed();
    this.dirty = this._behind = false;
    this.render(); this.drawn = true; shown(this);
    this._memo = null;
    if (moving || this.page.video) this._next();
  }

  /** Free space to the right of the drawn box, up to `_px`: a wider canvas would make the page scroll sideways. `r`: where the
   *  element itself is; the box inside may swell under a finger, and that must not change the size of the canvas. */
  room(r) {
    const k = r.width / (this.offsetWidth || 1) || 1, b = this.stageBox, inner = b === this ? 0 : this.offsetWidth - b.offsetLeft - b.offsetWidth;
    return Math.round(Math.max(0, Math.min(this._px || 0, (document.documentElement.clientWidth - r.right) / k + inner)));
  }
  /** Size the canvas over `box`, `pad` CSS px larger on every side. Origin of the context = top left of box. */
  frame(box, px, py) {
    const w = box.offsetWidth, h = box.offsetHeight;
    if (!w || !h) return null;
    this.stageBox = box; this._px = px;
    const r = box.getBoundingClientRect(), own = this.getBoundingClientRect(), k = this.zoom ?? (own.width / this.offsetWidth || 1), right = (this._room = this.room(own));
    // k: scale put on the control by its ancestors (transform, entrance animation); pixels follow it
    const dpr = Math.min(Math.min(devicePixelRatio || 1, 3) * Math.max(1, Math.ceil(k * 4 - 0.4) / 4), 4), W = Math.ceil((w + px + right) * dpr), H = Math.ceil((h + 2 * py) * dpr);
    const c = this.canvas, { ctx } = this, scale = this.moving ? motionScale(dpr) : dpr, css = `${-px}|${-py}|${W}|${H}|${dpr}`;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (this._css0 !== css) { this._css0 = css; Object.assign(c.style, { left: `${-px}px`, top: `${-py}px`, width: `${W / dpr}px`, height: `${H / dpr}px` }); }
    if (scale < dpr) sharpenLater(this);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H); ctx.setTransform(dpr, 0, 0, dpr, px * dpr, py * dpr);
    return { w, h, px, py, dpr, scale, W, H, rect: r, k };
  }

  /** A large surface in motion needs no more than about a million pixels; it is drawn in full as soon as it rests. */
  lighten(g, w, h) { const s = this.moving ? Math.max(1, Math.sqrt(1.1e6 / (w * h))) : 9; if (s < g.scale) { g.scale = s; sharpenLater(this); } }

  /** Is the `backdrop` under this control bright? null when it is unknown. Looks at most three times a second. */
  brightBehind(g) {
    if (!this.hasAttribute('backdrop')) return null;
    const now = performance.now();
    if (this._lumaAt && !this.page.tainted && (!this.fresh || now - this._lumaAt < 320)) return this._bright;
    const page = this.page.locate(g);
    if (!page) return null;
    const c = (this._probe ||= Object.assign(document.createElement('canvas'), { width: 16, height: 4 }).getContext('2d', { willReadFrequently: true })), { rect: r } = g, { b } = page;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 16, 4); c.setTransform(16 / r.width, 0, 0, 4 / r.height, ((b.left - r.left) * 16) / r.width, ((b.top - r.top) * 4) / r.height);
    page.paint(c, r.left - b.left, r.top - b.top, r.width, r.height);
    this._lumaAt = now;
    try {
      const d = c.getImageData(0, 0, 16, 4).data; let y = 0;
      for (let i = 0; i < d.length; i += 4) y += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      this._bright = y / 64 / 255 > 0.62;
    } catch { page.tainted = true; return null; }
    return this._bright;
  }
  /** The renderer could not read the picture (no CORS): go on without it. */
  unreadable() { this.page.tainted = true; this.redraw(); }

  /** Pointer position inside `box`, in the control's own px whatever scale its ancestors put on it. */
  local(e, box) { const r = box.getBoundingClientRect(), k = r.width / box.offsetWidth || 1; return [(e.clientX - r.left) / k, (e.clientY - r.top) / k]; }

  emit(type) { this.dispatchEvent(new Event(type, { bubbles: true, composed: true })); }
}

export function pill(ctx, x, y, w, h, fill, r = h / 2) {
  if (w <= 0) return;
  ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); ctx.fill();
}

/** Optics shared by every lens: read from attributes, defaults fitted to the native control. */
export const LENS_ATTRS = ['refraction', 'edge', 'dispersion', 'magnify', 'frost', 'highlight', 'shade', 'glow', 'lift', 'stretch'];
export const COMMON_ATTRS = ['scheme', 'tint', 'backdrop', 'disabled', 'pressed'];
export function lensOptions(el, S, edge = 0.21, dispersion = 0.12) {
  return {
    refraction: el.num('refraction', 1), edge: el.num('edge', edge) * S, dispersion: el.num('dispersion', dispersion),
    magnify: el.num('magnify', 1), frost: el.num('frost', 0), light: el.num('highlight', 1), shade: el.num('shade', 1),
  };
}
/** Colour that spills from the lens onto the page while it is held. */
export function glow(ctx, cx, cy, w, h, colour, amount) {
  if (amount <= 0.003) return;
  const [r, g, b] = rgba(colour).map((v) => Math.round(v * 255));
  ctx.save();
  ctx.translate(cx, cy + h * 0.12); ctx.scale((w / 2 + 26) / 100, (h / 2 + 24) / 100);
  const f = ctx.createRadialGradient(0, 0, 0, 0, 0, 100);
  for (let i = 0; i <= 8; i++) { const t = i / 8; f.addColorStop(t, `rgba(${r},${g},${b},${(amount * (1 - t * t) ** 2).toFixed(4)})`); }
  ctx.fillStyle = f; ctx.fillRect(-100, -100, 200, 200);
  ctx.restore();
}
