// Renders the pictures of the README with the engine itself: node scripts/readme.mjs <frame dir> [scene ...]
// scripts/readme.py then packs the frames into docs/*.webp
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { serve } from '../tests/serve.mjs';
const dir = process.argv[2], only = process.argv.slice(3), s = await serve();
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: (process.env.CHROME_ARGS || '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ') });
const at = (path, f) => { for (let i = 1; i < path.length; i++) if (f <= path[i][0]) { const [a, ...p] = path[i - 1], [z, ...n] = path[i], u = (f - a) / (z - a || 1), k = u * u * (3 - 2 * u); return p.map((v, j) => v + (n[j] - v) * k); } return path.at(-1).slice(1); };
// path: [frame, x, y] as shares of the control; down / up: frames of press and release
const clips = {
  slider: { n: 104, path: [[0, .5, .5], [4, .5, .5], [22, .86, .5], [30, .86, .5], [50, .1, .5], [58, -.14, .5], [68, -.14, .5], [84, .5, .5]], down: [2], up: [86] },
  tabs: { n: 112, path: [[0, .13, .5], [6, .13, .5], [30, .87, .5], [38, 1.07, .5], [48, 1.07, .5], [72, .13, .5]], down: [3], up: [76] },
  switch: { n: 92, path: [[0, .3, .5], [44, .3, .5], [46, .7, .5]], down: [6, 50], up: [10, 54] },
  segments: { n: 104, path: [[0, .16, .5], [6, .16, .5], [26, .84, .5], [46, .84, .5], [66, .16, .5]], down: [3, 48], up: [30, 70] },
  button: { n: 92, path: [[0, .5, .5], [10, .5, .5], [22, 1.15, .1], [32, 1.15, .1], [44, .2, 1.3], [50, .5, .5]], down: [5], up: [52] },
  menu: { n: 96, act: { 8: "el.show()", 44: "el._mark(el.items[2])", 58: "el._choose(el.items[2])", 82: "sheet.form('flat'); el.value = 'flat'" } },
  alert: { n: 84, path: [[0, .5, .5], [40, .5, .5], [52, .5, .5]], down: [6], up: [9], act: { 58: 'el.close()' } },
  sheet: { n: 110, act: { 16: 'el.detent = 1', 50: 'el.detent = 0', 78: 'el.open = false', 92: 'el.open = true' } },
  search: { n: 100, act: { 8: 'el.expand({ focus: false })', 30: "el.value = 'b'", 34: "el.value = 'bu'", 38: "el.value = 'bul'; sheet.form('bulge')", 72: "el.value = ''; el.collapse(); sheet.form('flat')" } },
  panel: { n: 96, act: { 4: "sheet.form('bulge')", 34: "sheet.form('wave')", 64: "sheet.form('flat')" } },
};
await mkdir(dir, { recursive: true });
async function open(scene, theme, width, height, scale) {
  const p = await (await b.newContext({ viewport: { width, height }, deviceScaleFactor: scale })).newPage(); p.on('pageerror', (e) => console.log(scene, String(e)));
  await p.goto(`${s.url}/docs/scenes.html?scene=${scene}&theme=${theme}`); await p.waitForFunction(() => window.ready, null, { polling: 30 });
  await p.evaluate(() => { for (let i = 0; i < 160; i++) { window.paint?.(); advance(16.7); } }); await p.waitForTimeout(250); await p.evaluate(() => { for (let i = 0; i < 10; i++) { window.paint?.(); advance(16.7); } });
  return p;
}
const shot = (p, name, theme, f) => p.screenshot({ path: `${dir}/${name}-${theme}-${String(f).padStart(3, '0')}.png` });
const jobs = [];
for (const theme of ['light', 'dark']) {
  if (!only.length || only.includes('hero')) jobs.push(async () => {
    const p = await open('hero', theme, 1200, 380, 1), n = 150;
    for (let f = 0; f < n; f++) {
      const t = (f / n) * 2 * Math.PI;                                 // there and back, no visible seam
      await p.evaluate(([u, v]) => { for (let i = 0; i < 2; i++) { place(u, v); paint(); advance(16.7); } }, [0.5 - 0.33 * Math.cos(t), 0.5 + 0.045 * Math.sin(2 * t)]); await shot(p, 'hero', theme, f);
    }
    await p.context().close();
    if (theme === 'light') { const c = await open('hero', theme, 1200, 630, 1); await c.evaluate(() => { for (let i = 0; i < 4; i++) { place(0.665, 0.5); paint(); advance(16.7); } }); await c.screenshot({ path: 'assets/cover.png' }); await c.context().close(); }
  });
  for (const [name, c] of Object.entries(clips)) if (!only.length || only.includes(name)) jobs.push(async () => {
    const p = await open(name, theme, 600, 250, 1.4), r = await p.evaluate(() => { const q = (el.offsetWidth ? el : el.previousElementSibling).getBoundingClientRect(); return [q.left, q.top, q.width, q.height]; });
    for (let f = 0; f < c.n; f++) {
      if (c.path) { const [x, y] = at(c.path, f); await p.mouse.move(r[0] + r[2] * x, r[1] + r[3] * y); }
      if (c.down?.includes(f)) await p.mouse.down(); if (c.up?.includes(f)) await p.mouse.up();
      if (c.act?.[f]) await p.evaluate(c.act[f]);
      await p.evaluate(() => { advance(16.7); advance(16.7); }); await shot(p, name, theme, f);
    }
    await p.context().close();
  });
}
const next = async () => { for (let j; (j = jobs.shift());) await j(); };
await Promise.all([next(), next(), next(), next(), next(), next(), next()]);
await b.close(); s.close();
