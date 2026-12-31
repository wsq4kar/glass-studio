// Records assets/demo.webp frames and assets/cover.png: node scripts/demo.mjs <frame dir>
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { serve } from '../tests/serve.mjs';
const dir = process.argv[2]; await mkdir(dir, { recursive: true });
const s = await serve(), b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: (process.env.CHROME_ARGS || '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ') });
const p = await (await b.newContext({ viewport: { width: 1200, height: 700 } })).newPage();
await p.addInitScript(() => { let now = 0, q = [], id = 0; window.requestAnimationFrame = (f) => { q.push([++id, f]); return id; }; window.cancelAnimationFrame = (i) => { q = q.filter((x) => x[0] !== i); }; performance.now = () => now; window.advance = (ms) => { now += ms; const r = q; q = []; r.forEach(([, f]) => f(now)); }; window.auto = setInterval(() => advance(16), 16); });
await p.goto(`${s.url}/#c=slider`); await p.waitForTimeout(1400);
await p.evaluate(() => { clearInterval(window.auto); for (let i = 0; i < 400; i++) advance(16); });
const r = await p.locator('.demo glass-slider').boundingBox(), y = r.y + r.height / 2, X = (v) => r.x + r.width * v;
const path = [[0, 0.5], [8, 0.5], [26, 0.86], [34, 0.86], [56, 0.1], [66, -0.12], [78, -0.12], [98, 0.5], [104, 0.5]];
await p.mouse.move(X(0.5), y); await p.mouse.down();
for (let f = 0; f < 118; f++) {
  if (f <= 104) for (let i = 1; i < path.length; i++) if (f <= path[i][0]) { const u = (f - path[i - 1][0]) / (path[i][0] - path[i - 1][0]); await p.mouse.move(X(path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u * u * (3 - 2 * u)), y); break; }
  if (f === 104) await p.mouse.up();
  await p.evaluate(() => { advance(16.7); advance(16.7); });
  await p.screenshot({ path: `${dir}/${String(f).padStart(3, '0')}.png`, clip: { x: 60, y: 120, width: 720, height: 400 } });
  if (f === 30) await p.screenshot({ path: 'assets/cover.png' });
}
await b.close(); s.close();
