// The stage: a pale blue sheet of dots or lines that behaves like fabric. A regular pattern makes every bend of the
// glass visible, and the controls really work on the sheet: spacing, dots or lines, angle, shape, waves.
import { Spring } from '../src/engine/motion.js';

export const SHAPES = ['flat', 'wave', 'bulge', 'pinch', 'twist'];
const COLOURS = {
  light: { paper: '#f4faff', thin: '#cfe5f9', bold: '#9ccaf2', ink: '#0b2a4a' },
  dark: { paper: '#0c1826', thin: '#1b3450', bold: '#35689c', ink: '#e8f3ff' },
};

export class Scene {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.to = { cell: 48, dots: 1, angle: 0, wave: 0, bulge: 0, pinch: 0, twist: 0, px: 0, py: 0 };
    this.at = Object.fromEntries(Object.entries(this.to).map(([k, v]) => [k, new Spring(v)]));
    this.kind = 'grid'; this.shape = 'flat'; this.busy = 0; this.waves = [];
    this.origin = () => [canvas.clientWidth / 2, canvas.clientHeight / 2];
    new ResizeObserver(() => { this.size(); this.wake(); }).observe(canvas);
  }
  size() {
    const d = Math.min(devicePixelRatio || 1, 2), c = this.canvas, w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  }
  /** What lies behind the controls: 'dots', 'grid', 'plain' or 'type'. */
  show(view) { this.kind = view === 'dots' ? 'grid' : view; if (view === 'dots' || view === 'grid') this.to.dots = view === 'dots' ? 1 : 0; this.wake(); }
  set(patch) { Object.assign(this.to, patch); this.wake(); }
  form(name) { this.shape = name; this.set(Object.fromEntries(SHAPES.slice(1).map((s) => [s, s === name ? 1 : 0]))); }
  /** A ring that runs through the sheet from a point (stage px). */
  ripple(x, y, height = 14) { this.waves.push({ x, y, height, t: 0 }); if (this.waves.length > 5) this.waves.shift(); this.wake(); }
  /** Keep the glass in step with the page for `ms` (entrances and exits move the controls themselves). */
  follow(ms) { this.busy = Math.max(this.busy, performance.now() + ms); this.wake(); }
  wake() { this.raf ||= requestAnimationFrame((t) => this.tick(t)); }
  tick(t) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.04, (t - this.last) / 1000) : 1 / 60, still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let on = false;
    for (const k in this.at) on = this.at[k].step(this.to[k], dt, k === 'cell' ? 0.3 : k === 'px' || k === 'py' ? 0.8 : 0.75, k === 'cell' || k === 'px' || k === 'py' ? 0 : 0.34, k === 'cell' ? 0.02 : 4e-4) || on;
    if (still) this.waves.length = 0;
    for (const w of this.waves) w.t += dt;
    this.waves = this.waves.filter((w) => w.t < 1.9);
    on = on || this.waves.length > 0;
    this.last = on ? t : 0;
    this.draw();
    document.querySelectorAll('[backdrop="#scene"]').forEach((e) => e.invalidate());
    if (on || t < this.busy) this.wake();
  }
  draw() {
    const { ctx, canvas } = this, W = canvas.clientWidth, H = canvas.clientHeight, c = COLOURS[document.documentElement.dataset.theme] || COLOURS.light;
    if (!W || !H) return;
    const d = canvas.width / W;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = c.paper; ctx.fillRect(0, 0, W, H);
    if (this.kind === 'type') this.type(W, H, c); else if (this.kind === 'grid') this.grid(W, H, c);
  }
  /** Where a point of the flat sheet lands. */
  bend(x, y, ox, oy, R) {
    const v = this.v;
    let X = x, Y = y;
    const dx = x - ox, dy = y - oy, r = Math.hypot(dx, dy) || 1e-3, near = Math.exp(-((r / R) ** 2));
    if (v.bulge || v.pinch) { const k = 1 + v.bulge * 0.85 * near - v.pinch * 0.62 * near; X = ox + dx * k; Y = oy + dy * k; }
    if (v.twist) { const a = v.twist * 1.15 * near, s = Math.sin(a), q = Math.cos(a), ax = X - ox, ay = Y - oy; X = ox + ax * q - ay * s; Y = oy + ax * s + ay * q; }
    if (v.wave) { X += v.wave * 16 * Math.sin(y / 74); Y += v.wave * 22 * Math.sin(x / 96); }
    for (const w of this.waves) {
      const ex = x - w.x, ey = y - w.y, l = Math.hypot(ex, ey) || 1e-3, f = (l - w.t * 760) / 78;
      if (f > -3 && f < 3) { const h = w.height * Math.exp(-f * f) * (1 - w.t / 1.9) ** 1.4 * Math.min(1, l / 40); X += (ex / l) * h; Y += (ey / l) * h; }
    }
    return [X, Y];
  }
  grid(W, H, c) {
    const { ctx } = this, v = (this.v = Object.fromEntries(Object.entries(this.at).map(([k, s]) => [k, Math.abs(s.x) < 1e-3 ? 0 : s.x])));
    const [ox, oy] = this.origin(), cell = Math.max(8, v.cell), a = (v.angle * Math.PI) / 180, s = Math.sin(a), q = Math.cos(a), reach = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy)) + 40;
    const n = Math.ceil(reach / cell), px = v.px * 14, py = v.py * 14, R = Math.min(W, H) * 0.36;
    const flat = !v.wave && !v.bulge && !v.pinch && !v.twist && !this.waves.length;
    const put = (u, w) => { const x = ox + px + u * q - w * s, y = oy + py + u * s + w * q; return flat ? [x, y] : this.bend(x, y, ox, oy, R); };
    const lines = 1 - Math.min(1, Math.max(0, v.dots));
    if (lines > 0.01) for (const bold of [false, true]) {
      ctx.beginPath();
      for (let i = -n; i <= n; i++) {
        if ((i % 4 === 0) !== bold) continue;
        for (const flip of [false, true]) {
          const step = flat ? 2 * reach : 14;
          for (let t = -reach, first = true; t <= reach + 0.1; t += step, first = false) {
            const [x, y] = flip ? put(t, i * cell) : put(i * cell, t);
            if (first) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
        }
      }
      ctx.globalAlpha = lines; ctx.lineWidth = bold ? 1.5 : 1; ctx.strokeStyle = bold ? c.bold : c.thin; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (v.dots > 0.01) for (const bold of [false, true]) {
      // twice as dense as the lines: the smallest lens still holds a few dots
      ctx.beginPath(); ctx.fillStyle = c.bold;
      const r = (bold ? 2.9 : 1.7) * Math.max(0, v.dots) * Math.min(1, cell / 40), m = 2 * n, gap = cell / 2;
      for (let i = -m; i <= m; i++) for (let j = -m; j <= m; j++) {
        if ((i % 8 === 0 && j % 8 === 0) !== bold) continue;
        const [x, y] = put(i * gap, j * gap);
        if (x < -8 || y < -8 || x > W + 8 || y > H + 8) continue;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 7);
      }
      ctx.fill();
    }
  }
  type(W, H, c) {
    const { ctx } = this, size = Math.max(26, Math.min(44, W / 26)), line = size * 1.32;
    ctx.fillStyle = c.ink; ctx.font = `600 ${size}px -apple-system, BlinkMacSystemFont, "SF Pro Text", Roboto, "Helvetica Neue", Arial, sans-serif`; ctx.textBaseline = 'top';
    const words = 'Light slows down when it enters glass and changes direction. Near a curved edge the angle grows, so the picture behind it is squeezed into a thin bright line. In the flat middle the ray goes straight through and nothing moves. Short waves bend a little more than long ones, which is why the edge splits white into colour. '.repeat(6).split(' ');
    let y = size * 0.6, row = '';
    for (const w of words) {
      if (ctx.measureText(`${row}${w}`).width > W - size) { ctx.fillText(row, size * 0.6, y); y += line; row = ''; if (y > H) break; }
      row += `${w} `;
    }
  }
}
