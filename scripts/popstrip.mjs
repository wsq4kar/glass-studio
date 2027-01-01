// Films the menu or the alert growing out of its button, one picture every 1/30 s like the contact sheets of WWDC25 284:
// node scripts/popstrip.mjs out.png [menu|alert] [dark|page]
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
const [out = '.shots/pops.png', what = 'menu', mode = ''] = process.argv.slice(2), menu = what === 'menu';
const s = await serve(), b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: (process.env.CHROME_ARGS || '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ') });
const p = await b.newPage({ viewport: { width: 680, height: 440 }, deviceScaleFactor: 2 }); p.on('pageerror', (e) => console.log(String(e))); p.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await p.goto(`${s.url}/tests/one-pops.html?${mode}`); await p.waitForFunction(() => window.manual && document.querySelector('#m1').drawn, null, { polling: 50, timeout: 9000 });
const r = await p.locator(menu ? '#m1' : '#m2').boundingBox(), shots = [], log = [], clip = menu ? { x: 0, y: 90, width: 340, height: 350 } : { x: 310, y: 0, width: 370, height: 260 };
await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await p.mouse.down(); await p.mouse.up();
const film = async (n, tag) => { for (let f = 0; f < n; f++) { await p.evaluate(() => { for (let i = 0; i < 2; i++) window.advance(1000 / 60); }); shots.push((await p.screenshot({ clip })).toString('base64')); log.push(tag + Math.round((f + 1) * 33.3) + ' ms ' + await p.evaluate((w) => { const e = document.querySelector(w), q = e.s; return `${q.w.x.toFixed(0)}x${q.h.x.toFixed(0)} r${q.r.x.toFixed(0)} p${e.p.x.toFixed(2)}`; }, menu ? '#menu' : '#alert')); } };
await film(13, 'open '); await p.evaluate(() => { for (let i = 0; i < 30; i++) window.advance(1000 / 60); }); await p.evaluate((w) => document.querySelector(w).close(), menu ? '#menu' : '#alert'); await film(7, 'close ');
const h = menu ? 268 : 183, q = await b.newPage({ viewport: { width: 1300, height: 4 * h } });
await q.setContent(`<style>body{margin:0;display:grid;grid-template-columns:repeat(5,260px);background:#222}img{width:258px;display:block;margin-bottom:2px}</style>${shots.map((d) => `<img src="data:image/png;base64,${d}">`).join('')}`);
await q.screenshot({ path: out }); console.log(log.join(' | ')); await b.close(); s.close();
