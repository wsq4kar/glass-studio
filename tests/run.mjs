// npm test. CHROME_PATH picks a browser; without it Playwright's own Chromium is used.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { serve } from './serve.mjs';
import { CATALOG } from '../studio/catalog.js';
import { CDN, html, react, single } from '../studio/snippet.js';

const site = await serve(), engine = await readFile('dist/glass-studio.js', 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ok = (v, what) => { if (!v) throw new Error(what); };
async function page(body, { ctx = {}, init, imports = '' } = {}) {
  const c = await browser.newContext({ viewport: { width: 700, height: 420 }, deviceScaleFactor: 2, ...ctx }), p = await c.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: engine }));
  await p.route('http://blank.test/', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body style="margin:60px">${imports}${body}` }));
  if (init) await p.addInitScript(init);
  await p.goto('http://blank.test/');
  return { p, errors, close: () => c.close() };
}
const lib = `<script type="module" src="${CDN}"></script>`;
const box = (p, sel) => p.locator(sel).boundingBox();
const painted = (p, sel) => p.evaluate((s) => { const c = [...document.querySelector(s).shadowRoot.querySelectorAll('canvas')].at(-1); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; }, sel);
const settle = (p) => p.waitForTimeout(700);
const inner = (k, c) => (k === 'panel' ? CATALOG.panel.contents[c] : CATALOG[k].inner || ''), css = (k, c) => (k === 'panel' ? CATALOG.panel.css[c] : '');
const cases = [...Object.keys(CATALOG).filter((k) => k !== 'panel').map((k) => [k]), ['panel', 'search'], ['panel', 'toolbar'], ['panel', 'card']];

const tests = {
  async 'slider: drag moves the value, one change per drag, no stuck lens'() {
    const { p, errors, close } = await page('<glass-slider value="50" label="A"></glass-slider><script>window.log=[];for(const t of ["input","change"])addEventListener(t,e=>log.push(t))</script>', { imports: lib });
    await settle(p); const b = await box(p, 'glass-slider'), y = b.y + b.height / 2;
    await p.mouse.move(b.x + b.width / 2, y); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.75, y, { steps: 6 });
    await p.waitForTimeout(300);
    const mid = await p.evaluate(() => { const e = document.querySelector('glass-slider'); return [e.value, e.thumb.press.x]; });
    ok(Math.abs(mid[0] - 76.5) < 2.5, `value ${mid[0]}`); ok(mid[1] > 0.9, `not glass while held: ${mid[1]}`);
    await p.mouse.move(b.x + b.width + 90, y, { steps: 4 }); await p.waitForTimeout(500);
    const end = await p.evaluate(() => { const e = document.querySelector('glass-slider'); return [e.value, e.pull.x]; });
    ok(end[0] === 100 && end[1] > 8, `past the end: ${end}`);
    await p.mouse.up(); await p.waitForTimeout(1400);
    const s = await p.evaluate(() => { const e = document.querySelector('glass-slider'); return [e.thumb.press.x, e.pull.x, log.filter((t) => t === 'change').length]; });
    ok(s[0] === 0 && s[1] === 0 && s[2] === 1, `after release: ${s}`); ok(!errors.length, errors[0]); await close();
  },
  async 'slider: keyboard, marks, reverse direction, value set before the script loads'() {
    const { p, close } = await page(`<glass-slider id="a" value="50" ticks="5" label="A"></glass-slider><div dir="rtl"><glass-slider id="b" value="20" label="B"></glass-slider></div><script>a.value=75</script>${lib}`);
    await settle(p);
    ok(await p.evaluate(() => a.value) === 75, 'early value lost');
    await p.focus('#a'); await p.keyboard.press('ArrowRight'); ok(await p.evaluate(() => a.value) === 100, 'arrow steps by a mark');
    await p.keyboard.press('Home'); ok(await p.evaluate(() => a.value) === 0, 'Home');
    const b = await box(p, '#b'); await p.mouse.click(b.x + b.width * 0.25, b.y + b.height / 2); await p.waitForTimeout(100);
    const v = await p.evaluate(() => document.querySelector('#b').value); ok(Math.abs(v - 76.5) < 3, `rtl ${v}`); await close();
  },
  async 'switch: tap, drag, keyboard; forms receive every value'() {
    const { p, close } = await page('<form id="f"><glass-switch name="s" id="s" label="S"></glass-switch><glass-slider name="v" value="30" label="V"></glass-slider><glass-segmented name="g" value="b" label="G"><button value="a">A</button><button value="b">B</button></glass-segmented><glass-button type="submit" id="go">Send</glass-button></form><script>f.onsubmit=(e)=>{e.preventDefault();window.sent=Object.fromEntries(new FormData(f))}</script>', { imports: lib });
    await settle(p); await p.click('#s'); ok(await p.evaluate(() => s.checked), 'tap');
    const b = await box(p, '#s'); await p.mouse.move(b.x + 45, b.y + 14); await p.mouse.down(); await p.mouse.move(b.x + 10, b.y + 14, { steps: 5 }); await p.mouse.up(); ok(!(await p.evaluate(() => s.checked)), 'drag back');
    await p.focus('#s'); await p.keyboard.press('Space'); ok(await p.evaluate(() => s.checked), 'space');
    await p.click('#go'); const d = await p.evaluate(() => window.sent); ok(d?.s === 'on' && d.v === '30' && d.g === 'b', JSON.stringify(d)); await close();
  },
  async 'tabs: tap, drag across, arrow keys, roles'() {
    const { p, close } = await page(CATALOG.tabs.inner ? `<glass-tabbar value="flat" label="T">${CATALOG.tabs.inner}</glass-tabbar>` : '', { imports: lib });
    await settle(p); const b = await box(p, 'glass-tabbar'), at = (i) => b.x + (b.width / 5) * (i + 0.5), y = b.y + b.height / 2, val = () => p.evaluate(() => document.querySelector('glass-tabbar').value);
    await p.mouse.click(at(2), y); ok(await val() === 'bulge', `tap ${await val()}`);
    await p.waitForTimeout(500); await p.mouse.move(at(2), y); await p.mouse.down(); await p.mouse.move(at(4), y, { steps: 8 }); await p.mouse.up(); ok(await val() === 'twist', `drag ${await val()}`);
    await p.focus('glass-tabbar button[value=twist]'); await p.keyboard.press('ArrowLeft'); ok(await val() === 'pinch', 'arrow');
    ok(await p.evaluate(() => document.querySelector('button[value=pinch]').getAttribute('aria-selected')) === 'true', 'aria'); await close();
  },
  async 'glass bends the picture behind it'() {
    const bg = `<canvas id="bg" width="560" height="120" style="position:absolute;left:60px;top:60px"></canvas><script>{const g=bg.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,560,120);g.fillStyle='#06c';for(let y=4;y<120;y+=8)g.fillRect(0,y,560,2)}</script>`;
    const { p, errors, close } = await page(`${bg}<glass-slider pressed backdrop="#bg" value="50" label="A" glow="0"></glass-slider>`, { imports: lib });
    await p.waitForTimeout(1100);
    const read = () => p.evaluate(() => { const c = document.querySelector('glass-slider').canvas; return [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data]; });
    const a = await read(); await p.evaluate(() => document.querySelector('glass-slider').setAttribute('refraction', '0')); await p.waitForTimeout(250); const b = await read();
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 24) n++;
    ok(n > 600, `only ${n} px changed`); ok(!errors.length, errors[0]); await close();
  },
  async 'rest costs nothing: no frames are drawn while idle'() {
    const { p, close } = await page(cases.map(([k, c]) => `<${CATALOG[k].tag}>${inner(k, c)}</${CATALOG[k].tag}>`).join(''), { imports: lib, init: () => { const r = requestAnimationFrame; window.frames_ = 0; window.requestAnimationFrame = (f) => { window.frames_++; return r(f); }; } });
    await p.waitForTimeout(1500); const a = await p.evaluate(() => window.frames_); await p.waitForTimeout(700); ok(await p.evaluate(() => window.frames_) === a, 'still drawing at rest'); await close();
  },
  async 'works without WebGL, with Reduce Motion, Reduce Transparency and forced colours'() {
    const body = cases.map(([k, c]) => `<${CATALOG[k].tag}>${inner(k, c)}</${CATALOG[k].tag}>`).join('');
    const runs = [{ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } }, { ctx: { reducedMotion: 'reduce' } }, { ctx: { forcedColors: 'active' } }, { ctx: { colorScheme: 'dark' } }];
    await Promise.all(runs.map(async (o, i) => {
      const { p, errors, close } = await page(body, { ...o, imports: lib });
      if (i === 1) { const c = await p.context().newCDPSession(p); await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-reduced-motion', value: 'reduce' }] }); }
      await settle(p); const b = await box(p, 'glass-slider'); await p.mouse.click(b.x + b.width * 0.8, b.y + b.height / 2); await p.waitForTimeout(300);
      ok(await p.evaluate(() => document.querySelector('glass-slider').value) > 70, `run ${i}: value`); ok(await painted(p, 'glass-slider') > 500, `run ${i}: empty`); ok(!errors.length, `run ${i}: ${errors[0]}`); await close();
    }));
  },
  async 'a cross-origin picture without CORS does not break the control'() {
    const c = await page('<img id="x" src="http://other.test/a.png" width="560" height="100"><glass-slider backdrop="#x" pressed label="A"></glass-slider>', { imports: lib });
    await c.p.route('http://other.test/**', async (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="10"><rect width="50" height="10" fill="red"/></svg>' }));
    await c.p.reload(); await settle(c.p); ok(await painted(c.p, 'glass-slider') > 500, 'empty'); await c.close();
  },
};
for (const [k, content] of cases) {
  const item = CATALOG[k], list = [...Object.entries(item.attrs), ['refraction', '1.2']], name = content ? `${k}/${content}` : k, args = [item, list, inner(k, content), css(k, content)];
  tests[`copied code runs: ${name}, HTML and one file`] = async () => {
    for (const code of [html(...args), single(...args, engine)]) {
      const { p, errors, close } = await page(code); await settle(p);
      ok(await p.evaluate((t) => !!customElements.get(t), item.tag), 'not defined'); ok(await painted(p, item.tag) > 300, 'nothing painted'); ok(!errors.length, errors[0]); await close();
    }
  };
  tests[`copied code runs: ${name}, React`] = async () => {
    const src = react(...args), comp = /function (\w+)/.exec(src)[1];
    const out = await build({ stdin: { contents: `${src}\nimport { createRoot } from 'react-dom/client';\nwindow.got = [];\ncreateRoot(document.getElementById('app')).render(<${comp} onChange={(v) => window.got.push(v)} onPress={() => window.got.push('press')} />);`, loader: 'jsx', resolveDir: process.cwd() }, bundle: true, write: false, jsx: 'automatic', format: 'iife', define: { 'process.env.NODE_ENV': '"development"' }, alias: { 'glass-studio': './dist/glass-studio.js' } });
    const { p, errors, close } = await page('<div id="app"></div>'); await p.addScriptTag({ content: out.outputFiles[0].text }); await settle(p);
    ok(await painted(p, item.tag) > 300, 'nothing painted'); ok(!errors.length, errors[0]);
    if (item.event) { const b = await box(p, item.tag); await p.mouse.click(b.x + b.width * 0.85, b.y + b.height / 2); await p.waitForTimeout(150); ok((await p.evaluate(() => window.got.length)) > 0, 'no event reached React'); }
    await close();
  };
}
Object.assign(tests, {
  async 'studio: every control, settings reach the code, reset, copy, link restores the state'() {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${site.url}/#c=slider&refraction=1.3`); await p.waitForTimeout(900);
    ok((await p.textContent('pre')).includes('refraction="1.3"'), 'link state missing');
    await p.click('#get'); await p.waitForTimeout(800); await p.click('#copy'); await p.waitForTimeout(200);
    ok((await p.evaluate(() => navigator.clipboard.readText())).includes('<glass-slider'), 'copy');
    await p.click('#format button[value=single]', { force: true }).catch(() => {}); await p.evaluate(() => { const f = document.querySelector('#format'); f.value = 'single'; f.emit('change'); });
    await p.click('#copy'); await p.waitForTimeout(500); ok((await p.evaluate(() => navigator.clipboard.readText())).length > 40000, 'one file has no engine');
    await p.click('#reset'); await p.waitForTimeout(900); ok(!(await p.textContent('pre')).includes('refraction'), 'reset');
    for (const k of Object.keys(CATALOG)) { await p.evaluate((v) => { const t = document.querySelector('.dock glass-tabbar'); t.value = v; t.emit('change'); }, k); await p.waitForTimeout(450); ok(await p.textContent('h2') === CATALOG[k].title, k); }
    ok(!errors.length, errors[0]); await c.close();
  },
});

const only = process.argv[2], list = Object.entries(tests).filter(([n]) => !only || n.includes(only)); let bad = 0;
const next = async () => { for (let t; (t = list.shift());) { const [n, f] = t, a = Date.now(); try { await f(); console.log(`ok    ${n} (${Date.now() - a} ms)`); } catch (e) { bad++; console.log(`FAIL  ${n}\n      ${e.message.split('\n')[0]}`); } } };
await Promise.all([next(), next(), next(), next(), next()]);
await browser.close(); site.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
