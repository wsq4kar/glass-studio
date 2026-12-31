// Motion measured frame by frame on the native slider in Apple's WWDC25 session 284 (18:09 - 18:15), scale
// 3.57 video px per pt. "Fitted" marks our curves through those numbers; Apple publishes no constants.
//   rest thumb 37 x 24 pt, track 6 pt
//   held 57 x 37 pt; speeding up 66 x 32.5; braking 51 x 40: the area stays the same, only the shape changes
//   pulled past an end: that end of the track moves up to 22 pt, the far end follows by 35 %, the track thins
//   by about 10 % and the icon next to the end moves with it
export const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Spring with SwiftUI-style parameters (duration in seconds, bounce 0..1). */
export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  step(to, dt, duration, bounce = 0, eps = 1e-3) {
    if (reduceMotion.matches) { this.x = to; this.v = 0; return false; }
    const w = (2 * Math.PI) / duration, k = w * w, c = 2 * w * (1 - bounce), n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (k * (to - this.x) - c * this.v) * h; this.x += this.v * h; }
    if (Math.abs(this.x - to) < eps && Math.abs(this.v) < eps * 10) { this.x = to; this.v = 0; return false; }
    return true;
  }
}

/** Finger distance past an end -> visible pull (UIKit rubber band curve). */
export const rubber = (d, limit) => Math.sign(d) * limit * (1 - 1 / ((Math.abs(d) * 0.55) / limit + 1));

/** A thumb that turns into a lens: press, growth, inertia. Position is `target + lag`. */
export class Thumb {
  constructor(reach = 0.18) {
    this.reach = reach;
    this.held = false;
    this.press = new Spring(); this.grow = new Spring(); this.shape = new Spring(); this.lag = new Spring();
    this.x = null; this.v = 0; this.slow = 0;
  }
  /** Keep the thumb where it is drawn when its target jumps by dx. */
  jump(dx) { this.lag.x -= dx; }
  step(dt, target, stretch = 1) {
    let on = this.press.step(this.held ? 1 : 0, dt, this.held ? 0.15 : 0.36);
    on = this.grow.step(this.held ? 1 : 0, dt, this.held ? 0.3 : 0.42, this.held ? 0.36 : 0.24) || on;
    on = this.lag.step(0, dt, 0.32, 0.16, 0.02) || on;
    const x = target + this.lag.x;
    if (dt > 0) {
      const v = this.x == null ? 0 : (x - this.x) / dt;
      this.v += (v - this.v) * (1 - Math.exp(-dt / 0.03));
      this.slow += (Math.abs(this.v) - this.slow) * (1 - Math.exp(-dt / 0.13));
      // fitted: 0 -> 420 pt/s in 0.1 s gives +16 %, the same stop gives -10 %
      const want = clamp((Math.abs(this.v) - this.slow) * 0.00085, -0.09, this.reach) * stretch * this.press.x;
      on = this.shape.step(reduceMotion.matches ? 0 : want, dt, 0.24, 0.28, 2e-4) || on;
      if (Math.abs(this.v) > 1 || this.slow > 1) on = true;
    }
    this.x = x;
    return on;
  }
  /** A wide lens (a tab) grows less in width than in height; the area rule of `size` still holds while it moves. */
  sizeWide(w, h, lift) {
    const g = this.grow.x * (lift - 1) * h, s = 1 + this.shape.x;
    return [(w + 0.62 * g) * s, (h + g) / s];
  }
  size(w, h, lift, extra = 0) {
    const k = 1 + (lift - 1) * this.grow.x, s = 1 + this.shape.x + extra;
    return [w * k * s, (h * k) / s];
  }
}
export { clamp };
