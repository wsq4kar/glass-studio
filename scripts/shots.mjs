// Screenshots of the studio: node scripts/shots.mjs  (writes .shots/*.png)
import { chromium } from 'playwright';
import { serve } from '../tests/serve.mjs';
const s = await serve(), b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const want = process.argv.slice(2);
const jobs = {
  grid: ['#c=switch&view=grid', 1440, 900, 'light', async (p) => { await p.waitForTimeout(2600); }],
  start: ['#c=slider', 1440, 900, 'light', async (p) => { await p.waitForTimeout(2600); }],
  dark: ['#c=tabs', 1440, 900, 'dark', async (p) => { await p.waitForTimeout(2500); await p.click('#hold glass-switch'); await p.waitForTimeout(900); }],
  code: ['#c=slider&refraction=1.4&ticks=5', 1440, 900, 'light', async (p) => { await p.waitForTimeout(1500); await p.click('#get'); await p.waitForTimeout(1500); }],
  button: ['#c=button', 1440, 900, 'light', async (p) => { await p.waitForTimeout(2500); }],
  panel: ['#c=panel&content=card', 1440, 900, 'dark', async (p) => { await p.waitForTimeout(2500); }],
  segments: ['#c=segments&view=plain', 1280, 720, 'light', async (p) => { await p.waitForTimeout(2500); }],
  text: ['#c=panel&content=search&view=type', 1280, 800, 'light', async (p) => { await p.waitForTimeout(2500); }],
  phone: ['#c=slider', 390, 844, 'light', async (p) => { await p.waitForTimeout(2500); }],
  phonecode: ['#c=switch', 390, 844, 'dark', async (p) => { await p.waitForTimeout(1500); await p.evaluate(() => document.querySelector('.code').scrollIntoView()); await p.waitForTimeout(1200); }],
};
await Promise.all(Object.entries(jobs).filter(([n]) => !want.length || want.includes(n)).map(async ([n, [hash, w, h, scheme, act]]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 3 : 1, colorScheme: scheme, isMobile: w < 500, hasTouch: w < 500 }), p = await c.newPage();
  p.on('console', (m) => m.type() === 'error' && console.log(n, m.text())); p.on('pageerror', (e) => console.log(n, String(e)));
  await p.goto(`${s.url}/${hash}`); await act(p); await p.screenshot({ path: `.shots/${n}.png` });
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log(n, 'sideways overflow', over);
  await c.close();
}));
await b.close(); s.close();
