import { Spring, clamp, reduceMotion, rubber } from '../engine/motion.js';
import { GlassPanel, PANEL_ATTRS } from './panel.js';

const PAD = 36, GAP = 8, mix = (a, b, p) => a + (b - a) * p;

/**
 * Sheet that comes up from the bottom of the window, or of its parent with `inline`. From Apple's WWDC25 session 284 (14:20):
 * at a small height it floats 8 pt away from the edges and lets the page through; on the way up the gap closes, the glass
 * turns milky and what lies behind gets darker.
 * `for` names a button that opens it. `detents` are the heights it rests at ("50% 100%", px work too), `detent` is the number of the current one.
 */
export class GlassSheet extends GlassPanel {
  static observedAttributes = [...PANEL_ATTRS, 'open', 'detent', 'detents', 'label', 'inline', 'for'];
  static look = { milk: 0.66, frost: 8, coat: 0.3, edge: 0.16, dispersion: 0.08, shade: 0.3, rimDark: 1.4 };
  constructor() {
    super(`:host{position:fixed;inset:0;z-index:1000;pointer-events:none;overflow:clip;display:block;visibility:hidden}:host([inline]){position:absolute}:host(.up){visibility:visible}
      .dim{position:absolute;inset:0;background:#000;opacity:0;pointer-events:none}
      .w{position:absolute;left:50%;top:0;width:min(100%,var(--glass-sheet-width,640px));transform:translate(-50%,100%);will-change:transform}
      .clip{position:absolute;inset:0;display:flex;flex-direction:column;pointer-events:auto;font:400 17px/24px -apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif}
      .grab{all:unset;flex:none;height:26px;display:grid;place-items:center;cursor:grab;touch-action:none}.grab::before{content:"";width:36px;height:5px;border-radius:3px;background:currentColor;opacity:.28}
      .grab:focus-visible::before{outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 60%,transparent);outline-offset:3px}
      .body{flex:1;min-height:0;overflow:hidden auto;overscroll-behavior:contain;padding:0 20px 20px;outline:none;scrollbar-width:thin;touch-action:pan-y}`,
    '<div class="clip" role="dialog" part="surface"><button class="grab" type="button" aria-label="Resize"></button><div class="body" tabindex="-1"><slot></slot></div></div>');
    this.dim = document.createElement('div'); this.dim.className = 'dim'; this.box.before(this.dim);
    this.clip = this.root.querySelector('.clip'); this.grab = this.root.querySelector('.grab'); this.body = this.root.querySelector('.body');
    this.h = new Spring(0); this.drag = null; this.room_ = 0;
    this.grab.addEventListener('click', (e) => { if (e.detail === 0 || !this.moved) this.detent = (this.detent + 1) % this.stops.length; });
    this.clip.addEventListener('pointerdown', (e) => this._down(e));
    this._mv = (e) => this._move(e); this._press = (e) => { const id = this.getAttribute('for'), el = id && this.getRootNode().getElementById?.(id); if (el && !el.disabled && !e.defaultPrevented && e.composedPath().includes(el)) this.open = !this.open; };
    // while the finger moves the sheet, the content must not scroll along
    this.body.addEventListener('touchmove', (e) => { const d = this.drag; if (d && e.cancelable && (d.on || (this.body.scrollTop <= 0 && e.touches[0].clientY > d.y))) e.preventDefault(); }, { passive: false });
    this.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.open && !e.defaultPrevented) { e.preventDefault(); this.close(); } });
    this.grab.addEventListener('keydown', (e) => { const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); this.detent = clamp(this.detent + by, 0, this.stops.length - 1); } });
  }
  connectedCallback() { super.connectedCallback(); this._io.disconnect(); this.hidden_ = false; this._label(); document.addEventListener('click', this._press); for (const t of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(t, this._mv); }
  disconnectedCallback() { super.disconnectedCallback(); document.removeEventListener('click', this._press); for (const t of ['pointermove', 'pointerup', 'pointercancel']) removeEventListener(t, this._mv); }
  attributeChangedCallback(name, old, now) { if (name === 'open' && (old == null) !== (now == null)) this._turned(now != null); if (name === 'label' && this.clip) this._label(); super.attributeChangedCallback(name); }
  _label() { this.clip.setAttribute('aria-label', this.getAttribute('label') || 'Sheet'); }
  room() { return 0; }

  get open() { return this.hasAttribute('open'); }
  set open(v) { this.toggleAttribute('open', !!v); }
  show() { this.open = true; }
  close() { this.open = false; }
  get H() { return this.offsetHeight || innerHeight; }
  /** Heights it rests at, smallest first, px. The largest leaves a strip of the page above. */
  get stops() { const H = this.H; return (this.getAttribute('detents') || '50% 100%').split(/[\s,]+/).map((d) => (d.endsWith('%') ? (parseFloat(d) / 100) * H : parseFloat(d))).filter((n) => n > 0).map((n) => Math.min(n, H - 14)).sort((a, b) => a - b); }
  get detent() { return clamp(Math.round(this.num('detent', 0)), 0, this.stops.length - 1); }
  set detent(v) { const was = this.detent; this.setAttribute('detent', v); if (this.detent !== was) this.emit('change'); }
  _turned(on) { if (on) { this.was = document.activeElement; this.classList.add('up'); } else { if (this.contains(document.activeElement) || this.root.activeElement) this.was?.focus?.({ preventScroll: true }); this.was = null; if (this.isConnected) this.emit('close'); } this._next(); }

  // ---- finger ---------------------------------------------------------------------------------------------
  _down(e) {
    if (e.button > 0 || !this.open) return;
    const control = e.composedPath().some((n) => n.matches?.('input,select,textarea,a,glass-slider,glass-switch,glass-segmented,glass-tabbar'));
    this.moved = false; this.drag = control ? null : { id: e.pointerId, y: e.clientY, x: e.clientX, h: this.h.x, on: false, grab: e.composedPath().includes(this.grab), top: this.body.scrollTop, v: 0, t: performance.now(), last: e.clientY };
  }
  _move(e) {
    const d = this.drag; if (!d || d.id !== e.pointerId) return;
    if (e.type === 'pointermove') {
      const dy = e.clientY - d.y, full = this.detent === this.stops.length - 1;
      if (!d.on) {
        if (Math.abs(dy) < 6 || Math.abs(dy) < Math.abs(e.clientX - d.x)) return;
        // content that can scroll keeps the finger, unless it is at its top and the finger goes down
        if (!d.grab && full && !(dy > 0 && this.body.scrollTop <= 0)) { this.drag = null; return; }
        d.on = true; d.y = e.clientY; d.h = this.h.x; this.moved = true;
      }
      const now = performance.now(), dt = Math.max(1, now - d.t) / 1000; d.v += ((d.last - e.clientY) / dt - d.v) * (1 - Math.exp(-dt / 0.03)); d.t = now; d.last = e.clientY;
      const s = this.stops, want = d.h - (e.clientY - d.y); this.at = want > s.at(-1) ? s.at(-1) + rubber(want - s.at(-1), 30) : want;
      this._next(); return;
    }
    this.drag = null; if (!d.on) return;
    // where would it coast to? the nearest stop there wins; far below the first one means: away
    const s = this.stops, v = performance.now() - d.t > 80 ? 0 : d.v, goal = this.at + v * 0.16; this.at = null; this.h.v = v;
    if (goal < s[0] * 0.55 && !this.hasAttribute('persistent')) this.close(); else this.detent = s.reduce((b, n, i) => (Math.abs(n - goal) < Math.abs(s[b] - goal) ? i : b), 0);
    this._next();
  }

  // ---- frame ----------------------------------------------------------------------------------------------
  step(dt) {
    const s = this.stops, to = this.open ? this.at ?? s[this.detent] : 0;
    if (this.at != null) { this.h.x = this.at; this.h.v = 0; return true; }
    const on = this.h.step(to, dt, this.open ? 0.46 : 0.36, this.open ? 0.14 : 0, 0.1);
    if (!on && !this.open) this.classList.remove('up');
    return on;
  }
  render() {
    if (!this.classList.contains('up')) return;
    const s = this.stops, top = s.at(-1), H = this.H, tall = Math.max(top + 34, 60); if (this._tall !== tall) { this._tall = tall; this.box.style.height = `${tall}px`; }
    const g = this.frame(this.box, PAD, PAD); if (!g) return;
    // q: 0 floats, 1 grown to the edges
    const h = this.h.x, low = s.length > 1 ? s[0] : top * 0.5, q = clamp((h - low) / Math.max(1, top - low), 0, 1), k = q * q * (3 - 2 * q), gap = GAP * (1 - k), R = this.num('radius', 38);
    const shape = { x: gap, y: 0, w: g.w - 2 * gap, h: Math.max(20, mix(h - gap, h + 30, k)), r: mix(R, Math.min(R, 34), k) }, look = this.constructor.look, px = (n) => `${n.toFixed(2)}px`;
    this.lighten(g, shape.w, shape.h);
    this.body.style.touchAction = this.detent === s.length - 1 ? 'pan-y' : 'none';
    this.paintSheet(this.ctx, g, { shape, look: { ...look, milk: mix(look.milk, 0.95, k) }, tint: this.coat(mix(look.coat, 0.96, k)) });
    this.box.style.transform = `translate(-50%,${px(H - h)})`;
    Object.assign(this.clip.style, { bottom: px(Math.max(0, g.h - h)), clipPath: `inset(0 ${px(gap)} ${px(gap)} ${px(gap)} round ${px(shape.r)} ${px(shape.r)} ${px(shape.r * (1 - k))} ${px(shape.r * (1 - k))})` });
    this.dim.style.opacity = (0.22 * k).toFixed(3);
  }
}
