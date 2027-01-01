// The stage: a pale blue sheet of dots or lines that behaves like fabric. A regular pattern makes every bend of the
// glass visible, and the controls really work on the sheet: spacing, dots or lines, angle, shape, waves.
import { Spring, reduceMotion } from '../src/engine/motion.js';

export const SHAPES = ['flat', 'wave', 'bulge', 'pinch', 'twist'];
const COLOURS = {
  light: { paper: '#f4faff', thin: '#cfe5f9', bold: '#9ccaf2', ink: '#0b2a4a' },
  dark: { paper: '#0c1826', thin: '#1b3450', bold: '#35689c', ink: '#e8f3ff' },
};

const TILE = 96, BAND = 78 * 2.3;                  // a ring bends only what is this near to it
const DRIFT = 14, EDGE = 44;                       // px the sheet may slide, and how much larger than the stage it is for that

export class Scene {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.to = { cell: 48, dots: 1, angle: 0, wave: 0, bulge: 0, pinch: 0, twist: 0, px: 0, py: 0 };
    this.at = Object.fromEntries(Object.entries(this.to).map(([k, v]) => [k, new Spring(v)]));
    this.kind = 'grid'; this.shape = 'flat'; this.busy = 0; this.waves = []; this.rings = []; this.stale = true;
    this.points = new Float32Array(0); this.count = [0, 0]; this.lines = [];
    this.origin = () => [canvas.clientWidth / 2 - EDGE, canvas.clientHeight / 2 - EDGE];
    // glass asks for the piece behind it instead of copying this large canvas (see src/engine/page.js)
    canvas.glassPaint = (ctx, x, y, w, h) => this.piece(ctx, x, y, w, h);
    new ResizeObserver(() => { this.size(); this.stale = true; this.wake(); }).observe(canvas);
  }
  size() {
    const d = Math.min(devicePixelRatio || 1, 2), c = this.canvas, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    this.tight = Math.min(40, Math.max(24, 2 * Math.sqrt((c.clientWidth * c.clientHeight) / 14000)));       // no more dots than a large screen can move
  }
  /** Slider value 0..100 <-> size of a cell; 50 is the start size on every screen. */
  spacing(v) { return v < 50 ? this.tight + ((48 - this.tight) * v) / 50 : 48 + (v - 50) * 0.48; }
  spacingOf(cell) { return cell < 48 ? (50 * (cell - this.tight)) / (48 - this.tight) : 50 + (cell - 48) / 0.48; }
  /** What lies behind the controls: 'dots', 'grid', 'plain' or 'type'. */
  show(view) { this.kind = view === 'dots' ? 'grid' : view; if (view === 'dots' || view === 'grid') this.to.dots = view === 'dots' ? 1 : 0; this.stale = true; this.wake(); }
  set(patch) { Object.assign(this.to, patch); this.wake(); }
  form(name) { this.shape = name; this.set(Object.fromEntries(SHAPES.slice(1).map((s) => [s, s === name ? 1 : 0]))); }
  /** The shape whose name begins like this; nothing typed means flat. */
  find(text) { const t = text.trim().toLowerCase(), f = SHAPES.find((s) => t && s.startsWith(t)); if (f || !t) this.form(f || 'flat'); }
  /** A ring that runs through the sheet from a point (stage px). */
  ripple(x, y, height = 14) { this.waves.push({ x: x + EDGE, y: y + EDGE, height, t: 0 }); if (this.waves.length > 3) this.waves.shift(); this.wake(); }
  /** Keep the glass in step with the page for `ms` (entrances and exits move the controls themselves). */
  follow(ms) { this.busy = Math.max(this.busy, performance.now() + ms); this.wake(); }
  wake() { this.raf ||= requestAnimationFrame((t) => this.tick(t)); }
  tick(t) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.04, (t - this.last) / 1000) : 1 / 60, { clientWidth: W, clientHeight: H } = this.canvas;
    let bent = false, slid = false;
    for (const k in this.at) {
      const slide = k === 'px' || k === 'py', was = this.at[k].x, on = this.at[k].step(this.to[k], dt, k === 'cell' ? 0.3 : slide ? 0.8 : 0.75, k === 'cell' || slide ? 0 : 0.34, k === 'cell' ? 0.02 : 4e-4);
      if (on || was !== this.at[k].x) { if (slide) slid = true; else bent = true; }
    }
    if (reduceMotion.matches) this.waves.length = 0;
    const waves = this.waves.length;
    for (const w of this.waves) w.t += dt;
    // a ring that has left the sheet is over
    this.waves = this.waves.filter((w) => w.t < 1.9 && w.t * 760 - 240 < Math.hypot(Math.max(w.x, W - w.x), Math.max(w.y, H - w.y)));
    const redraw = bent || waves > 0 || this.stale, follow = t < this.busy;
    this.last = bent || slid || this.waves.length ? t : 0;
    if (this.last || follow) this.wake();                 // before the controls ask for their frame: the sheet goes first, the glass shows the same moment
    // while nothing but rings moves, only the tiles under them are drawn, and only the glass they reach
    const rings = this.waves.map((w) => [w.x, w.y, w.t * 760 - BAND, w.t * 760 + BAND]), near = !bent && !this.stale && this.kind === 'grid' ? [...rings, ...this.rings] : null;
    this.rings = rings;
    if (redraw) this.draw(near);
    if (slid) this.canvas.style.transform = `translate3d(${(this.at.px.x * DRIFT).toFixed(2)}px,${(this.at.py.x * DRIFT).toFixed(2)}px,0)`;
    if (redraw || slid || follow) for (const e of document.querySelectorAll('[backdrop="#scene"]')) { if (redraw && (!near || this.reached(near, e))) e.backdropChanged?.(); else if (slid || follow) e.shift?.(); }
  }
  get colours() { return COLOURS[document.documentElement.dataset.theme] || COLOURS.light; }
  /** Does a ring touch this rectangle (px of the canvas)? */
  touches(rings, x0, y0, x1, y1) {
    for (const [x, y, from, to] of rings) {
      const nx = Math.max(x0 - x, 0, x - x1), ny = Math.max(y0 - y, 0, y - y1), fx = Math.max(x - x0, x1 - x), fy = Math.max(y - y0, y1 - y);
      if (nx * nx + ny * ny <= to * to && (from <= 0 || fx * fx + fy * fy >= from * from)) return true;
    }
    return false;
  }
  reached(rings, e) { const r = e.getBoundingClientRect(), c = this.canvas.getBoundingClientRect(); return this.touches(rings, r.left - c.left - 30, r.top - c.top - 30, r.right - c.left + 30, r.bottom - c.top + 30); }
  draw(rings = null) {
    const { ctx, canvas } = this, W = canvas.clientWidth, H = canvas.clientHeight, c = this.colours;
    if (!W || !H) return;
    this.stale = false;
    const d = canvas.width / W;
    ctx.save(); ctx.setTransform(d, 0, 0, d, 0, 0);
    let tiles = null;
    if (rings && Number.isInteger(TILE * d)) {
      const cols = Math.ceil(W / TILE) + 2, rows = Math.ceil(H / TILE) + 2, map = new Uint8Array(cols * rows); let any = false;
      ctx.beginPath();
      for (let j = 0; j < rows - 2; j++) for (let i = 0, run = -1; i <= cols - 2; i++) {
        const hit = i < cols - 2 && this.touches(rings, i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE);
        if (hit) { map[(j + 1) * cols + i + 1] = 1; any = true; if (run < 0) run = i; } else if (run >= 0) { ctx.rect(run * TILE, j * TILE, (i - run) * TILE, TILE); run = -1; }
      }
      if (!any) { this.lay(W, H); ctx.restore(); return; }
      ctx.clip(); tiles = { map, cols };
    }
    ctx.fillStyle = c.paper; ctx.fillRect(0, 0, W, H);
    if (this.kind === 'type') this.type(W, H, c);
    if (this.kind === 'grid') { this.lay(W, H); this.ink(ctx, c, -9, -9, W + 9, H + 9, tiles); }
    ctx.restore();
  }
  piece(ctx, x, y, w, h) {
    const c = this.colours;
    if (this.kind === 'type') { ctx.drawImage(this.canvas, 0, 0, this.canvas.clientWidth, this.canvas.clientHeight); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    ctx.fillStyle = c.paper; ctx.fillRect(x, y, w, h);
    if (this.kind === 'grid') this.ink(ctx, c, x - 4, y - 4, x + w + 4, y + h + 4);
    ctx.restore();
  }
  /** Where a point of the flat sheet lands; the result is in this.X, this.Y. */
  bend(x, y, ox, oy, R) {
    const v = this.v, dx = x - ox, dy = y - oy;
    let X = x, Y = y;
    if (v.bulge || v.pinch || v.twist) {
      const near = Math.exp(-(dx * dx + dy * dy) / (R * R));
      if (v.bulge || v.pinch) { const k = 1 + v.bulge * 0.85 * near - v.pinch * 0.62 * near; X = ox + dx * k; Y = oy + dy * k; }
      if (v.twist) { const a = v.twist * 1.15 * near, s = Math.sin(a), q = Math.cos(a), ax = X - ox, ay = Y - oy; X = ox + ax * q - ay * s; Y = oy + ax * s + ay * q; }
    }
    if (v.wave) { X += v.wave * 16 * Math.sin(y / 74); Y += v.wave * 22 * Math.sin(x / 96); }
    for (const w of this.waves) {
      const ex = x - w.x, ey = y - w.y, l = Math.sqrt(ex * ex + ey * ey) || 1e-3, f = (l - w.t * 760) / 78;
      if (f > -2.3 && f < 2.3) { const h = (w.height * Math.exp(-f * f) * (1 - w.t / 1.9) ** 1.4 * Math.min(1, l / 40)) / l; X += ex * h; Y += ey * h; }
    }
    this.X = X; this.Y = Y;
  }
  /** Work out where all dots and lines are now; `ink` then draws any part of them. */
  lay(W, H) {
    const v = (this.v = {}); for (const k in this.at) v[k] = Math.abs(this.at[k].x) < 1e-3 ? 0 : this.at[k].x;
    const o = this.origin(), ox = o[0] + EDGE, oy = o[1] + EDGE, cell = Math.max(8, v.cell), a = (v.angle * Math.PI) / 180, s = Math.sin(a), q = Math.cos(a), reach = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy)) + 40;
    const n = Math.ceil(reach / cell), R = Math.min(W - 2 * EDGE, H - 2 * EDGE) * 0.36, flat = !v.wave && !v.bulge && !v.pinch && !v.twist && !this.waves.length, far = flat ? 9 : 60 + R * 0.5;
    const put = (u, w) => { const x = ox + u * q - w * s, y = oy + u * s + w * q; if (flat) { this.X = x; this.Y = y; } else this.bend(x, y, ox, oy, R); };
    this.lines = []; this.count = [0, 0];
    if (v.dots < 0.99) {
      const step = flat ? 2 * reach : 14;
      for (let i = -n; i <= n; i++) for (const flip of [false, true]) {
        const pts = new Float32Array((Math.floor((2 * reach + 0.1) / step) + 1) * 2); let k = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (let t = -reach; t <= reach + 0.1 && k < pts.length; t += step) { if (flip) put(t, i * cell); else put(i * cell, t); const { X, Y } = this; pts[k++] = X; pts[k++] = Y; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
        if (x1 > -2 && y1 > -2 && x0 < W + 2 && y0 < H + 2) this.lines.push({ pts, k, x0, y0, x1, y1, bold: i % 4 === 0 });
      }
    }
    if (v.dots > 0.01) {
      // twice as dense as the lines: the smallest lens still holds a few dots
      const m = 2 * n, gap = cell / 2, room = Math.ceil((((W + 2 * far) * (H + 2 * far)) / (gap * gap) + 4 * m + 8) * 2);
      if (this.points.length < room) this.points = new Float32Array(Math.ceil(room * 1.2));
      const P = this.points; let k = 0;
      for (const bold of [false, true]) {
        for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) {
          if ((i % 8 === 0 && j % 8 === 0) !== bold) continue;
          const u = i * gap, w = j * gap, x = ox + u * q - w * s, y = oy + u * s + w * q;
          if (x < -far || y < -far || x > W + far || y > H + far || k + 2 > P.length) continue;
          if (flat) { P[k++] = x; P[k++] = y; } else { this.bend(x, y, ox, oy, R); if (this.X > -9 && this.Y > -9 && this.X < W + 9 && this.Y < H + 9) { P[k++] = this.X; P[k++] = this.Y; } }
        }
        this.count[bold ? 1 : 0] = k;
      }
      this.r = Math.max(0, v.dots) * Math.min(1, cell / 40);
    }
  }
  ink(ctx, c, x0, y0, x1, y1, tiles = null) {
    const map = tiles?.map, cols = tiles?.cols, tile = (x, y) => map[(Math.floor(y / TILE) + 1) * cols + Math.floor(x / TILE) + 1];
    const lines = 1 - Math.min(1, Math.max(0, this.v?.dots ?? 1));
    if (lines > 0.01) for (const bold of [false, true]) {
      ctx.beginPath();
      for (const l of this.lines) {
        if (l.bold !== bold || l.x1 < x0 || l.y1 < y0 || l.x0 > x1 || l.y0 > y1) continue;
        ctx.moveTo(l.pts[0], l.pts[1]); for (let i = 2; i < l.k; i += 2) ctx.lineTo(l.pts[i], l.pts[i + 1]);
      }
      ctx.globalAlpha = lines; ctx.lineWidth = bold ? 1.5 : 1; ctx.strokeStyle = bold ? c.bold : c.thin; ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.fillStyle = c.bold;
    const P = this.points, [thin, all] = this.count;
    for (const [from, to, r] of [[0, thin, 1.7 * this.r], [thin, all, 2.9 * this.r]]) {
      let n = 0;
      for (let i = from; i < to; i += 2) {
        const x = P[i], y = P[i + 1];
        if (x < x0 || y < y0 || x > x1 || y > y1) continue;
        if (map && !tile(x - 3, y - 3) && !tile(x + 3, y - 3) && !tile(x - 3, y + 3) && !tile(x + 3, y + 3)) continue;
        if (!n) ctx.beginPath();
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
        if (++n === 100) { ctx.fill(); n = 0; }                 // many small paths are much cheaper than one huge one (Firefox, WebKit)
      }
      if (n) ctx.fill();
    }
  }
  type(W, H, c) {
    const { ctx } = this; ctx.save(); ctx.translate(EDGE, EDGE); W -= 2 * EDGE; H -= 2 * EDGE;
    const size = Math.max(26, Math.min(44, W / 26)), line = size * 1.32;
    ctx.fillStyle = c.ink; ctx.font = `600 ${size}px -apple-system, BlinkMacSystemFont, "SF Pro Text", Roboto, "Helvetica Neue", Arial, sans-serif`; ctx.textBaseline = 'top';
    const words = 'Light slows down when it enters glass and changes direction. Near a curved edge the angle grows, so the picture behind it is squeezed into a thin bright line. In the flat middle the ray goes straight through and nothing moves. Short waves bend a little more than long ones, which is why the edge splits white into colour. '.repeat(6).split(' ');
    let y = size * 0.6, row = '';
    for (const w of words) {
      if (ctx.measureText(`${row}${w}`).width > W - size) { ctx.fillText(row, size * 0.6, y); y += line; row = ''; if (y > H) break; }
      row += `${w} `;
    }
    ctx.restore();
  }
}
