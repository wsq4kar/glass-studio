// Drives the slider like the clip in Apple's WWDC25 session 284 and saves a contact sheet: node scripts/filmstrip.mjs out.png
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
const s = await serve(), b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 420, height: 90 }, deviceScaleFactor: 3 });
await p.goto(`${s.url}/tests/one.html`); await p.waitForFunction(() => document.querySelector('glass-slider').thumb.x != null);
// virtual time: requestAnimationFrame is stepped by hand, so a slow machine films the same motion
const shots = [], path = [];
const x = (t) => { const k = [[0, 210], [0.1, 210], [0.45, 95], [0.6, 35], [0.95, 35], [1.4, 330], [1.6, 385], [2.0, 385], [2.4, 210], [2.6, 210]]; for (let i = 1; i < k.length; i++) if (t <= k[i][0]) { const u = (t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]); return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * (u * u * (3 - 2 * u)); } return 210; };
const cdp = await p.context().newCDPSession(p);
await p.mouse.move(210, 45); await p.mouse.down();
for (let f = 0; f < 90; f++) {
  const t = f / 30; if (t <= 2.6) await p.mouse.move(x(t), 45); if (f === 79) await p.mouse.up();
  await p.evaluate(() => { window.advance(1000 / 60); window.advance(1000 / 60); });
  path.push(await p.evaluate(() => { const e = document.querySelector('glass-slider'), [w, h] = e.thumb.size(37, 24, 1.55); return [e.value.toFixed(0), w.toFixed(1), h.toFixed(1), e.pull.x.toFixed(1)].join(' '); }));
  if (f % 3 === 0) shots.push((await p.screenshot()).toString('base64'));
}
const q = await b.newPage({ viewport: { width: 1290, height: 940 } });
await q.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(3,430px);background:#222;gap:2px 0}img{width:428px}</style>${shots.map((d) => `<img src="data:image/png;base64,${d}">`).join('')}`);
await q.screenshot({ path: process.argv[2] || '.shots/film.png' });
console.log(path.filter((_, i) => i % 3 === 0).join('\n'));
await b.close(); s.close();
