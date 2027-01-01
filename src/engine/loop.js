// One animation frame for all controls. It keeps an eye on the rhythm: when frames start to come late, glass in motion is
// drawn with fewer pixels and glass that merely lies over something moving is drawn less often. At rest everything is
// drawn once more in full, so a picture that stands still never looks worse.
const queue = new Set(), soft = new Set();
let raf = 0, prev = 0, chain = false, timer = 0, frame = 0;
const beat = { level: 0, refresh: 1000, late: 0, n: 0, calm: 0, hold: 8000, down: -1e9 };

export const quality = () => beat.level;
/** Pixels per CSS px for glass in motion. */
export const motionScale = (dpr) => (beat.level === 0 ? dpr : Math.min(dpr, beat.level === 1 ? Math.max(1.25, dpr * 0.66) : Math.max(1, dpr * 0.5)));
/** Frames between two pictures of glass that only follows its backdrop: 60 a second are plenty on a 120 Hz screen. */
const every = () => (beat.level === 2 ? 3 : beat.level === 1 || beat.refresh < 11 ? 2 : 1);
export const tooSoon = (el) => frame - (el._shown ?? -9) < every();
export const shown = (el) => { el._shown = frame; };
/** This picture was simplified; replace it as soon as things calm down. */
export const sharpenLater = (el) => soft.add(el);

export function request(el) { queue.add(el); raf ||= requestAnimationFrame(flush); }
export function forget(el) { queue.delete(el); soft.delete(el); }

function listen(t) {
  const gap = t - prev;
  if (!(gap > 1 && gap < 250)) return;
  beat.refresh = Math.min(gap, beat.refresh * 1.002);            // the fastest rhythm seen, forgotten slowly
  beat.n++; if (gap > beat.refresh * 1.55 && gap > 12) beat.late++;
  if (beat.n < 24) return;
  if (beat.late >= 7) {
    if (beat.level < 2) { beat.level++; if (t - beat.down < 20000) beat.hold = Math.min(beat.hold * 2, 120000); beat.down = t; }
    beat.calm = 0;
  } else if (beat.late <= 1 && ++beat.calm >= 4 && beat.level && t - beat.down > beat.hold) { beat.level--; beat.calm = 0; }
  beat.n = beat.late = 0;
}
function flush(t) {
  raf = 0; frame++;
  if (chain) listen(t);
  prev = t;
  const list = [...queue]; queue.clear();
  for (const el of list) el._tick(t);
  chain = queue.size > 0;
  clearTimeout(timer);
  if (soft.size) timer = setTimeout(sharpen, 130);
}
function sharpen() {
  if (raf) { timer = setTimeout(sharpen, 130); return; }          // still moving, only slowly
  const l = [...soft]; soft.clear();
  for (const el of l) el.sharpen();
}
