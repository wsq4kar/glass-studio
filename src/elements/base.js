import { supported } from '../engine/renderer.js';

const dark = matchMedia('(prefers-color-scheme: dark)');
const lessGlass = matchMedia('(prefers-reduced-transparency: reduce)');
const forced = matchMedia('(forced-colors: active)');
const all = new Set();
const refresh = () => all.forEach((el) => el.invalidate());
for (const m of [dark, lessGlass, forced]) m.addEventListener('change', refresh);
addEventListener('resize', refresh);
document.fonts?.addEventListener('loadingdone', refresh);       // labels painted on canvas follow a web font that arrives late
addEventListener('glass-context', () => setTimeout(refresh, 50));
addEventListener('scroll', () => all.forEach((el) => el.hasAttribute('backdrop') && el.invalidate()), { capture: true, passive: true });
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
    this.src = document.createElement('canvas');
    this._ro = new ResizeObserver(() => this.invalidate());
    // the room left for the shadow is measured on screen: look again when the control slides or scrolls into view
    this._io = new IntersectionObserver(() => this.invalidate(), { threshold: [0, 0.5, 1] });
  }
  connectedCallback() {
    for (const k of ['value', 'checked', 'min', 'max', 'disabled']) if (Object.hasOwn(this, k)) { const v = this[k]; delete this[k]; this[k] = v; }
    all.add(this); this._ro.observe(this); this._io.observe(this); this.invalidate();
  }
  disconnectedCallback() { all.delete(this); this._ro.disconnect(); this._io.disconnect(); cancelAnimationFrame(this._raf); this._raf = 0; this._last = 0; }
  attributeChangedCallback() { this.invalidate(); }

  num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
  get disabled() { return this.hasAttribute('disabled'); }
  set disabled(v) { this.toggleAttribute('disabled', !!v); }
  get dark() {
    const own = this.getAttribute('scheme');
    if (own === 'dark' || own === 'light') return own === 'dark';
    const near = this.closest('[data-theme]')?.dataset.theme;
    return near === 'dark' || near === 'light' ? near === 'dark' : dark.matches;
  }
  get accent() { return forced.matches ? 'Highlight' : this.getAttribute('tint') || (this.dark ? '#0091ff' : '#0088ff'); }
  get plain() { return lessGlass.matches || forced.matches || !supported(); }
  get solid() { return lessGlass.matches || forced.matches; }

  /** Something outside changed: draw again, cached layers included. */
  invalidate() { this.dirty = true; this._next(); }
  _next() { if (!this._raf && this.isConnected) this._raf = requestAnimationFrame((t) => this._tick(t)); }
  _tick(t) {
    this._raf = 0;
    const dt = this._last ? Math.min(0.04, (t - this._last) / 1000) : 1 / 60;
    const moving = this.step ? this.step(dt) : false;
    this._last = moving ? t : 0;
    this.fresh = this.dirty || this._video; this.dirty = false;                   // fresh: cached layers must be redrawn in this frame
    this.render();
    if (moving || this._video) this._next();
  }

  /** Size the canvas over `box`, `pad` CSS px larger on every side. Origin of the context = top left of box. */
  frame(box, px, py) {
    const w = box.offsetWidth, h = box.offsetHeight;
    if (!w || !h) return null;
    // a canvas that hangs over the right edge of the window would make the page scroll sideways
    const r = box.getBoundingClientRect();
    // k: scale put on the control by its ancestors (transform, entrance animation); pixels follow it
    const k = r.width / w || 1, right = Math.max(0, Math.min(px, (document.documentElement.clientWidth - r.right) / k));
    const dpr = Math.min(Math.min(devicePixelRatio || 1, 3) * Math.max(1, Math.ceil(k * 4 - 0.4) / 4), 4), W = Math.ceil((w + px + right) * dpr), H = Math.ceil((h + 2 * py) * dpr);
    const c = this.canvas;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    Object.assign(c.style, { left: `${-px}px`, top: `${-py}px`, width: `${W / dpr}px`, height: `${H / dpr}px` });
    if (this.src.width !== W || this.src.height !== H) { this.src.width = W; this.src.height = H; }
    const g = { w, h, px, py, dpr, W, H, rect: r, k };
    for (const ctx of [this.ctx, this.src.getContext('2d')]) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
      ctx.setTransform(dpr, 0, 0, dpr, px * dpr, py * dpr);
    }
    return g;
  }

  /** Paint what the `backdrop` attribute points at (img, canvas, video) in this control's coordinates. */
  paintBackdrop(ctx, g) {
    this._video = false;
    const sel = this.getAttribute('backdrop');
    if (!sel || this._tainted) return false;
    let el = null;
    try { el = document.querySelector(sel); } catch { return false; }
    if (!el) return false;
    const nw = el.videoWidth || el.naturalWidth || el.width, nh = el.videoHeight || el.naturalHeight || el.height;
    if (!nw || !nh || (el.tagName === 'IMG' && !el.complete)) {
      if (el !== this._waiting) { this._waiting = el; el.addEventListener(el.tagName === 'VIDEO' ? 'loadeddata' : 'load', () => this.invalidate(), { once: true }); }
      return false;
    }
    this._video = el.tagName === 'VIDEO' && !el.paused;
    const b = el.getBoundingClientRect(), fit = getComputedStyle(el).objectFit;
    let w = b.width, h = b.height;
    if (fit === 'cover' || fit === 'contain') { const k = Math[fit === 'cover' ? 'max' : 'min'](w / nw, h / nh); w = nw * k; h = nh * k; }
    ctx.save(); ctx.scale(1 / g.k, 1 / g.k);
    ctx.beginPath(); ctx.rect(b.left - g.rect.left, b.top - g.rect.top, b.width, b.height); ctx.clip();
    ctx.drawImage(el, b.left - g.rect.left + (b.width - w) / 2, b.top - g.rect.top + (b.height - h) / 2, w, h);
    ctx.restore();
    return true;
  }

  /** Is the `backdrop` under this control bright? null when it is unknown. Looks at most three times a second. */
  brightBehind(g) {
    if (!this.hasAttribute('backdrop') || this._tainted) return null;
    const now = performance.now();
    if (this._lumaAt && now - this._lumaAt < 320) return this._bright;
    const c = (this._probe ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
    if (!this._lumaAt) { c.canvas.width = 16; c.canvas.height = 4; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 16, 4); c.scale(16 / g.w, 4 / g.h);
    if (!this.paintBackdrop(c, g)) return null;
    this._lumaAt = now;
    try {
      const d = c.getImageData(0, 0, 16, 4).data; let y = 0;
      for (let i = 0; i < d.length; i += 4) y += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      this._bright = y / 64 / 255 > 0.62;
    } catch { this._tainted = true; return null; }
    return this._bright;
  }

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
