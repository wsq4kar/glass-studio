// Films the tab bar: press, drag to the far end and past it, back, release, then a tap. node scripts/tabstrip.mjs out.png [dark]
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
const s = await serve(), b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: (process.env.CHROME_ARGS || '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ') });
const p = await b.newPage({ viewport: { width: 420, height: 110 }, deviceScaleFactor: 2 }), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
await p.goto(`${s.url}/tests/one-tabs.html${process.argv[3] ? '?dark' : ''}`); await p.waitForFunction(() => document.querySelector('glass-tabbar').thumb.x != null && window.manual, null, { polling: 50, timeout: 8000 });
const shots = [], X = (i) => 20 + 12 + ((380 - 24) / 5) * (i + 0.5), path = [[0, 0], [4, 0], [22, 4], [28, 4.9], [36, 4.9], [50, 1], [56, 1]], log = [];
await p.mouse.move(X(0), 55); await p.mouse.down();
for (let f = 0; f < 108; f++) {
  if (f <= 56) for (let i = 1; i < path.length; i++) if (f <= path[i][0]) { const u = (f - path[i - 1][0]) / (path[i][0] - path[i - 1][0]); await p.mouse.move(X(path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u * u * (3 - 2 * u)), 55); break; }
  if (f === 56) await p.mouse.up();
  if (f === 76) { await p.mouse.move(X(4), 55); await p.mouse.down(); } if (f === 79) await p.mouse.up();
  await p.evaluate(() => { window.advance(1000 / 60); window.advance(1000 / 60); });
  if (f % 3 === 0) { shots.push((await p.screenshot()).toString('base64')); log.push(await p.evaluate(() => { const e = document.querySelector('glass-tabbar'), c = e._cell(), [w, h] = e.thumb.sizeWide(c.w, c.h, 1.28); return `${e.value} x${e.thumb.x.toFixed(0)} ${w.toFixed(0)}x${h.toFixed(0)} press ${e.thumb.press.x.toFixed(2)} pull ${e.pull.x.toFixed(1)}`; })); }
}
const q = await b.newPage({ viewport: { width: 1272, height: 1338 } });
await q.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(3,422px);background:#222;gap:2px 2px}img{width:422px}</style>${shots.map((d) => `<img src="data:image/png;base64,${d}">`).join('')}`);
await q.screenshot({ path: process.argv[2] || '.shots/tabs.png' }); console.log(log.join('\n'), errors);
await b.close(); s.close();
