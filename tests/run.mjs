// npm test. CHROME_PATH picks a browser, CHROME_ARGS its flags (for example the ones that turn the GPU on); without it Playwright's own Chromium is used.
import { chromium } from 'playwright';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { serve } from './serve.mjs';
import { CATALOG } from '../studio/catalog.js';
import { CDN, html, react, single } from '../studio/snippet.js';

const site = await serve(), engine = await readFile('dist/glass-studio.js', 'utf8');
// Drawing in software keeps several cores busy per page: fewer workers then. With a GPU (CHROME_ARGS) all of this takes seconds
const args = (process.env.CHROME_ARGS || '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' '), workers = process.env.CHROME_ARGS ? 6 : Math.min(3, Math.max(2, availableParallelism() - 1));
const dpr = process.env.CHROME_ARGS ? 2 : 1;             // a processor has a quarter of the pixels to draw then
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args });
const ok = (v, what) => { if (!v) throw new Error(what); };
async function page(body, { ctx = {}, init, imports = '' } = {}) {
  const c = await browser.newContext({ viewport: { width: 700, height: 420 }, deviceScaleFactor: dpr, ...ctx }), p = await c.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await p.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: engine }));
  await p.route('http://blank.test/', (r) => r.fulfill({ contentType: 'text/html', body: `<!doctype html><meta charset="utf-8"><body style="margin:60px">${imports}${body}` }));
  if (init) await p.addInitScript(init);
  await p.goto('http://blank.test/', { timeout: 90000 });
  return { p, errors, close: () => c.close() };
}
const lib = `<script type="module" src="${CDN}"></script>`;
const box = (p, sel) => p.locator(sel).first().boundingBox();
const painted = (p, sel) => p.evaluate((s) => { const c = [...document.querySelector(s).shadowRoot.querySelectorAll('canvas')].at(-1); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++; return n; }, sel);
// Wait for a state, never for a guessed time: software rendering on a CI machine is many times slower than a GPU.
const until = async (p, f, what, arg) => { try { await p.waitForFunction(f, arg, { timeout: 60000, polling: 40 }); } catch { const busy = await p.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e._raf || (e.canvas && e.offsetWidth && !e.canvas.style.width)).map((e) => `${e.localName}#${e.id}${e._raf ? '' : ' (never drawn)'}`).join()).catch(() => ''); throw new Error(`never happened: ${what} ${busy}`); } };
const opener = (k) => (CATALOG[k].before ? '#' + CATALOG[k].attrs.for : null);
/** Menus, alerts and sheets show up when their button is pressed. */
const reveal = async (p, k) => { if (!opener(k)) return; await p.click(opener(k)); await until(p, (t) => { const e = document.querySelector(t), v = e.p?.x ?? (e.open ? 1 : 0); return v > 0.95 && !e._raf; }, `${k} opens`, CATALOG[k].tag); };
const settle = (p) => until(p, () => { const l = [...document.querySelectorAll('glass-slider,glass-switch,glass-segmented,glass-tabbar,glass-button,glass-panel,glass-sheet,glass-search')]; return l.length && l.every((e) => e.canvas && (!e.offsetWidth || e.canvas.style.width || e.matches('glass-sheet:not([open])')) && !e._raf); }, 'controls drawn and at rest');
const inner = (k, c) => (k === 'panel' ? CATALOG.panel.contents[c] : CATALOG[k].inner || ''), css = (k, c) => (k === 'panel' ? CATALOG.panel.css[c] : '');
const cases = [...Object.keys(CATALOG).filter((k) => k !== 'panel').map((k) => [k]), ['panel', 'search'], ['panel', 'toolbar'], ['panel', 'card']];

const tests = {
  async 'slider: drag moves the value, one change per drag, no stuck lens'() {
    const { p, errors, close } = await page('<glass-slider value="50" label="A"></glass-slider><script>window.log=[];for(const t of ["input","change"])addEventListener(t,e=>log.push(t))</script>', { imports: lib });
    await settle(p); const b = await box(p, 'glass-slider'), y = b.y + b.height / 2;
    await p.mouse.move(b.x + b.width / 2, y); await p.mouse.down(); await p.mouse.move(b.x + b.width * 0.75, y, { steps: 6 });
    const mid = await p.evaluate(() => document.querySelector('glass-slider').value);
    ok(Math.abs(mid - 76.5) < 2.5, `value ${mid}`); await until(p, () => document.querySelector('glass-slider').thumb.press.x > 0.9, 'glass while held');
    await p.mouse.move(b.x + b.width + 90, y, { steps: 4 });
    await until(p, () => { const e = document.querySelector('glass-slider'); return e.value === 100 && e.pull.x > 8; }, 'track pulled past its end');
    await p.mouse.up(); await until(p, () => { const e = document.querySelector('glass-slider'); return e.thumb.press.x === 0 && e.pull.x === 0; }, 'lens gone and track back after release');
    const n = await p.evaluate(() => log.filter((t) => t === 'change').length); ok(n === 1, `${n} change events`); ok(!errors.length, errors[0]); await close();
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
    await until(p, () => document.querySelector('glass-tabbar').thumb.press.x === 0, 'lens gone after a tap'); await p.mouse.move(at(2), y); await p.mouse.down(); await p.mouse.move(at(4), y, { steps: 8 }); await p.mouse.up(); ok(await val() === 'twist', `drag ${await val()}`);
    await p.focus('glass-tabbar button[value=twist]'); await p.keyboard.press('ArrowLeft'); ok(await val() === 'pinch', 'arrow');
    ok(await p.evaluate(() => document.querySelector('button[value=pinch]').getAttribute('aria-selected')) === 'true', 'aria'); await close();
  },
  async 'tabs: labels change colour along the edge of the lens; the bar is dragged along past its end'() {
    const { p, errors, close } = await page(`<glass-tabbar value="flat" label="T" glow="0">${CATALOG.tabs.inner}</glass-tabbar>`, { imports: lib });
    await settle(p); const b = await box(p, 'glass-tabbar'), y = b.y + b.height / 2, cell = (b.width - 24) / 5, at = (i) => b.x + 12 + cell * (i + 0.5);
    await p.mouse.move(at(0), y); await p.mouse.down(); await p.mouse.move(at(1.5), y, { steps: 5 });
    await until(p, () => { const t = document.querySelector('glass-tabbar').thumb; return t.press.x > 0.995 && Math.abs(t.shape.x) < 0.01; }, 'lens settled between two tabs');
    const r = await p.evaluate(() => {      // blue pixels must be inside the lens, black ones outside
      const e = document.querySelector('glass-tabbar'), c = e.canvas, k = c.width / parseFloat(c.style.width), t = e.thumb, m = e._cell(), [w, h] = t.sizeWide(m.w, m.h, 1.28), X = (40 + t.x) * k, Y = (40 + e.box.offsetHeight / 2) * k, L = X - (w / 2) * k, R = X + (w / 2) * k, r = (h / 2) * k, d = c.getContext('2d').getImageData(0, 0, c.width, c.height), out = { blueIn: 0, blueOut: 0, blackIn: 0, blackOut: 0 };
      for (let i = 0; i < d.data.length; i += 4) { const x = (i / 4) % d.width, y = Math.floor(i / 4 / d.width), [q, g, bl, a] = d.data.subarray(i, i + 4); if (a < 200) continue; const inside = Math.hypot(Math.max(0, Math.abs(x - X) - ((w / 2) * k - r)), y - Y) < r - 3, outside = x < L - 1 || x > R + 1; if (bl > 170 && q < 40) out[inside ? 'blueIn' : 'blueOut'] += inside || outside; if (q + g + bl < 60) out[inside ? 'blackIn' : 'blackOut'] += inside || outside; }
      return out;
    });
    ok(r.blueIn > 300 && r.blackOut > 300 && r.blueOut < 5 && r.blackIn < 5, JSON.stringify(r));
    await p.mouse.move(b.x + b.width + 80, y, { steps: 4 }); await until(p, () => document.querySelector('glass-tabbar').box.style.transform.includes('translateX(') && document.querySelector('glass-tabbar').pull.x > 8, 'bar pulled');
    await p.mouse.up(); await until(p, () => document.querySelector('glass-tabbar').box.style.transform === '', 'bar back in place'); ok(!errors.length, errors[0]); await close();
  },
  async 'tabs: a moving lens reuses the finished bar; badges are drawn; new labels show up'() {
    const { p, errors, close } = await page('<glass-tabbar value="a" label="T"><button value="a">One</button><button value="b" data-badge="3">Two</button><button value="c">Three</button></glass-tabbar>', { imports: lib });
    await settle(p);
    const red = () => p.evaluate(() => { const c = document.querySelector('glass-tabbar').canvas, d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 230 && d[i + 1] < 90 && d[i + 2] < 80) n++; return n; });
    ok(await red() > 100, 'no badge');
    await p.evaluate(() => { const e = document.querySelector('glass-tabbar'), f = e.paintSheet; window.n = 0; e.paintSheet = function (...a) { window.n++; return f.apply(this, a); }; e.value = 'c'; });
    await settle(p); ok(await p.evaluate(() => window.n) <= 2, `bar redrawn ${await p.evaluate(() => window.n)} times`);
    await p.evaluate(() => document.querySelector('button[value=b]').removeAttribute('data-badge')); await until(p, () => !document.querySelector('glass-tabbar')._raf, 'redraw'); await settle(p); ok(await red() < 5, 'badge stays');
    ok(!errors.length, errors[0]); await close();
  },
  async 'glass bends the picture behind it'() {
    const bg = `<canvas id="bg" width="560" height="120" style="position:absolute;left:60px;top:60px"></canvas><script>{const g=bg.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,560,120);g.fillStyle='#06c';for(let y=4;y<120;y+=8)g.fillRect(0,y,560,2)}</script>`;
    const { p, errors, close } = await page(`${bg}<glass-slider pressed backdrop="#bg" value="50" label="A" glow="0"></glass-slider>`, { imports: lib, ctx: { deviceScaleFactor: 2 } });
    await settle(p);
    const read = () => p.evaluate(() => { const c = document.querySelector('glass-slider').canvas; return [...c.getContext('2d').getImageData(0, 0, c.width, c.height).data]; });
    const a = await read(); await p.evaluate(() => document.querySelector('glass-slider').setAttribute('refraction', '0')); await settle(p); const b = await read();
    let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) > 24) n++;
    ok(n > 600, `only ${n} px changed`); ok(!errors.length, errors[0]); await close();
  },
  async 'speed: dragging over a picture that stands still sends nothing to the GPU, scrolling with it redraws nothing'() {
    const count = () => { const G = WebGL2RenderingContext.prototype; window.sent = 0; window.drawn = 0; for (const k of ['texImage2D', 'texSubImage2D']) { const o = G[k]; G[k] = function (...a) { if (a.at(-1) instanceof HTMLCanvasElement) window.sent++; return o.apply(this, a); }; } const d = G.drawArrays; G.drawArrays = function (...a) { window.drawn++; return d.apply(this, a); }; };
    const tag = (t, in_ = '') => `<glass-${t} backdrop="#bg" label="X"${t === 'tabbar' ? ' value="flat"' : ''}>${in_}</glass-${t}>`;
    for (const [t, in_] of [['slider', ''], ['tabbar', CATALOG.tabs.inner]]) {
      const { p, errors, close } = await page(`<div id="stage" style="position:sticky;top:0;height:200px"><canvas id="bg" width="560" height="200" style="position:absolute;left:0;top:0"></canvas><div style="position:relative;padding:60px 20px;width:420px">${tag(t, in_)}</div></div><div style="height:2000px"></div><script>{const g=bg.getContext('2d');g.fillStyle='#def';g.fillRect(0,0,560,200)}</script>`, { imports: lib, init: count });
      await settle(p); const b = await box(p, `glass-${t}`), y = b.y + b.height / 2;
      await p.mouse.move(b.x + b.width / 2, y); await p.mouse.down(); await until(p, (s) => document.querySelector(s).thumb.press.x > 0.995, 'glass while held', `glass-${t}`);
      await p.mouse.move(b.x + b.width * 0.6, y, { steps: 4 }); await p.waitForTimeout(200); await p.evaluate(() => { window.sent = window.drawn = 0; });
      for (let i = 0; i < 12; i++) await p.mouse.move(b.x + b.width * (0.5 + 0.3 * Math.sin(i / 2)), y, { steps: 2 });
      const r = await p.evaluate(() => [window.sent, window.drawn]); ok(r[1] > 3, `${t}: lens did not move`); ok(r[0] <= 1, `${t}: ${r[0]} uploads in ${r[1]} pictures`);
      await p.mouse.up(); await settle(p); await p.waitForTimeout(250); await settle(p); await p.evaluate(() => { window.drawn = 0; });
      for (let i = 1; i < 6; i++) { await p.evaluate((v) => scrollTo(0, v), i * 60); await p.waitForTimeout(40); }
      ok(await p.evaluate(() => window.drawn) === 0, `${t}: redrawn while scrolling together with its backdrop`); ok(!errors.length, errors[0]); await close();
    }
  },
  async 'speed: late frames simplify glass in motion, and it is sharp again at rest'() {
    const clock = () => { const raf = window.requestAnimationFrame.bind(window); let t = 0, n = 0; window.slow = false; window.requestAnimationFrame = (f) => raf(() => { if (!n++) queueMicrotask(() => { n = 0; }); if (n === 1) t += window.slow ? 42 : 16.7; f(t); }); };
    const { p, errors, close } = await page(`<glass-slider pressed value="50" label="A"></glass-slider><script type="module">import { quality } from '${CDN}'; window.level = quality; const e = document.querySelector('glass-slider'); window.keep = () => { e.thumb.v = 0; e.thumb.lag.x = 20 * Math.sin(performance.now() / 90); e.redraw(); };</script>`, { init: clock, ctx: { deviceScaleFactor: 2 } });
    await settle(p); const shake = (n) => p.evaluate((n) => new Promise((d) => { const f = () => { window.keep(); --n > 0 ? setTimeout(f, 4) : d(); }; f(); }), n);
    await shake(60); ok(await p.evaluate(() => window.level()) === 0, 'simplified without a reason');
    await p.evaluate(() => { window.slow = true; window.timer = setInterval(window.keep, 4); }); await until(p, () => window.level() > 0, 'late frames are noticed'); await p.evaluate(() => clearInterval(window.timer));
    await settle(p); await p.waitForTimeout(300); await settle(p);
    const e = await p.evaluate(() => { const s = document.querySelector('glass-slider'); return [s.moving, s.canvas.width / parseFloat(s.canvas.style.width)]; }); ok(e[0] === false && Math.abs(e[1] - 2) < 0.02, `at rest: ${e}`); ok(!errors.length, errors[0]); await close();
  },
  async 'menu: press, slide to an item and let go; arrows, letters, Escape; focus returns; outside press closes'() {
    const { p, errors, close } = await page(`${CATALOG.menu.before}<glass-menu for="shape" value="flat" label="Shape">${CATALOG.menu.inner}</glass-menu><button id="other" style="position:absolute;left:600px;top:20px">x</button><script>window.log=[];document.querySelector('glass-menu').addEventListener('change',e=>log.push(e.target.value));other.onclick=()=>log.push('other')</script>`, { imports: lib });
    await settle(p); const val = () => p.evaluate(() => document.querySelector('glass-menu').value), gone = () => until(p, () => { const m = document.querySelector('glass-menu'); return !m.shown && !m._raf && !m.box.matches(':popover-open'); }, 'menu gone');
    await reveal(p, 'menu'); ok(await p.evaluate(() => [...document.querySelectorAll('glass-menu button')].map((b) => b.getAttribute('aria-checked')).join()) === 'true,false,false,false,false', 'tick');
    await p.hover('glass-menu button[value=wave]'); ok(await p.evaluate(() => { const m = document.querySelector('glass-menu'), a = m.hl.getBoundingClientRect(), b = document.querySelector('glass-menu button[value=wave]').getBoundingClientRect(); return Math.abs(a.top - b.top) < 1 && Math.abs(a.height - b.height) < 1; }), 'the mark is not on its item');
    await p.click('glass-menu button[value=wave]'); await gone(); ok(await val() === 'wave', `picked ${await val()}`); ok(await p.evaluate(() => document.querySelector('#shape').style.opacity) === '', 'button stays hidden');
    const b = await box(p, '#shape'); await p.mouse.move(b.x + 20, b.y + 20); await p.mouse.down(); await until(p, () => document.querySelector('glass-menu').p.x > 0.99, 'opens on press'); const i = await box(p, 'glass-menu button[value=pinch]'); await p.mouse.move(i.x + 40, i.y + 20, { steps: 4 }); await p.mouse.up(); await gone(); ok(await val() === 'pinch', `slid to ${await val()}`);
    await p.focus('#shape'); await p.keyboard.press('Enter'); await until(p, () => document.activeElement?.value === 'pinch', 'focus on the ticked item'); await p.keyboard.press('ArrowUp'); await p.keyboard.press('b'); ok(await p.evaluate(() => document.activeElement.value) === 'bulge', 'arrow or letter'); await p.keyboard.press('Escape'); await gone(); ok(await p.evaluate(() => document.activeElement.id) === 'shape', 'focus is lost'); ok(await val() === 'pinch', 'Escape must not pick');
    await reveal(p, 'menu'); await p.click('#other'); await gone(); ok((await p.evaluate(() => log.join())) === 'wave,pinch', 'the press that closes went through'); await p.click('#other'); ok((await p.evaluate(() => log.join())) === 'wave,pinch,other', 'the next press is swallowed'); ok(!errors.length, errors[0]); await close();
  },
  async 'touch: a tap opens the menu and leaves it open, a second tap picks; alert, search and sheet answer taps'() {
    const C = CATALOG, { p, errors, close } = await page(`<div style="height:230px"></div>${C.menu.before}<glass-menu for="shape" value="flat">${C.menu.inner}</glass-menu> ${C.alert.before}<glass-alert for="reset-all" heading="Sure?">${C.alert.inner}</glass-alert><glass-search id="q" side="start"></glass-search><button id="details">s</button><glass-sheet for="details"><p>Words</p></glass-sheet>`, { imports: lib, ctx: { hasTouch: true, isMobile: true, viewport: { width: 390, height: 560 } } });
    await settle(p); await p.tap('#shape'); await until(p, () => document.querySelector('glass-menu').p.x > 0.99, 'menu opens'); await p.waitForTimeout(350); ok(await p.evaluate(() => document.querySelector('glass-menu').shown), 'the tap that opens the menu closes it'); await p.tap('glass-menu button[value=bulge]'); await until(p, () => !document.querySelector('glass-menu')._raf && !document.querySelector('glass-menu').shown, 'menu closes'); ok(await p.evaluate(() => document.querySelector('glass-menu').value) === 'bulge', 'second tap picks');
    await p.tap('#reset-all'); await until(p, () => document.querySelector('glass-alert').p.x > 0.99, 'alert opens'); await p.waitForTimeout(250); ok(await p.evaluate(() => document.querySelector('glass-alert').shown), 'alert closes at once'); await p.tap('glass-alert button[value=yes]'); await until(p, () => !document.querySelector('glass-alert').box.open, 'alert closes'); ok(await p.evaluate(() => document.querySelector('glass-alert').value) === 'yes', 'answer');
    await p.tap('#q button.b'); await until(p, () => q.p.x === 1, 'search opens'); await p.tap('#details'); await until(p, () => { const s = document.querySelector('glass-sheet'); return s.open && !s._raf; }, 'sheet opens'); ok(!errors.length, errors[0]); await close();
  },
  async 'menu: on a slow device the click of the opening tap comes late and still picks nothing'() {
    const { p, errors, close } = await page(`${CATALOG.menu.before}<glass-menu for="shape" value="flat">${CATALOG.menu.inner}</glass-menu>`, { imports: lib });
    await settle(p); const fire = (sel, type, init = {}) => p.evaluate(([s, t, i]) => { const e = document.querySelector(s), r = e.getBoundingClientRect(); e.dispatchEvent(new (t === 'click' ? MouseEvent : PointerEvent)(t, { bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: r.left + 20, clientY: r.top + 20, ...i })); }, [sel, type, init]);
    await fire('#shape', 'pointerdown'); await fire('#shape', 'pointerup'); await until(p, () => document.querySelector('glass-menu').p.x > 0.99, 'opens'); await p.waitForTimeout(600);
    await fire('glass-menu button[value=pinch]', 'click', { detail: 1 }); ok(await p.evaluate(() => document.querySelector('glass-menu').shown && document.querySelector('glass-menu').value === 'flat'), 'the late click picked an item');
    await fire('glass-menu button[value=pinch]', 'pointerdown'); await fire('glass-menu button[value=pinch]', 'pointerup'); await fire('glass-menu button[value=pinch]', 'click', { detail: 1 }); ok(await p.evaluate(() => document.querySelector('glass-menu').value) === 'pinch', 'a real tap must pick'); ok(!errors.length, errors[0]); await close();
  },
  async 'thick glass: takes the colour of the page, keeps its brightness in the band that suits the text'() {
    const at = async (scheme, colour) => { const { p, errors, close } = await page(`<canvas id="bg" width="700" height="420" style="position:fixed;left:0;top:0"></canvas><script>{const g=bg.getContext('2d');g.fillStyle='${colour}';g.fillRect(0,0,700,420)}</script><glass-button id="m" backdrop="#bg">M</glass-button><glass-menu for="m" backdrop="#bg" scheme="${scheme}"><button value="a">A</button><button value="b">B</button></glass-menu>`, { imports: lib });
      await settle(p); await p.evaluate(() => document.querySelector('glass-menu').show()); await until(p, () => { const m = document.querySelector('glass-menu'); return m.p.x > 0.99 && !m._raf; }, 'menu stands');
      const c = await p.evaluate(() => { const m = document.querySelector('glass-menu'), c = m.canvas, k = c.width / parseFloat(c.style.width), d = c.getContext('2d').getImageData(Math.round((56 + m.dst.x + m.dst.w - 24) * k), Math.round((56 + m.dst.y + m.dst.h / 2) * k), 1, 1).data; return [...d]; }); ok(!errors.length, errors[0]); await close(); return c; };
    const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255, lw = await at('light', '#fff'), lo = await at('light', '#e08040'), dw = await at('dark', '#fff'), dg = await at('dark', '#1d5a20'), dk = await at('dark', '#000');
    ok(lum(lw) > 0.94 && lum(lo) > 0.78, `light: ${lw} | ${lo}`); ok(lo[0] - lo[2] > 50, `a warm page leaves the light menu grey: ${lo}`); ok(lum(dw) < 0.3 && lum(dk) < 0.16, `dark: ${dw} | ${dk}`); ok(dg[1] - dg[0] > 20, `a green page leaves the dark menu grey: ${dg}`);
  },
  async 'alert: out of its button the answers are stacked, in the middle they stand side by side'() {
    const { p, errors, close } = await page(`<glass-button id="x">ask</glass-button><glass-alert for="x" heading="Sure?" message="Really.">${CATALOG.alert.inner.replace('Start over', 'Erase')}</glass-alert>`, { imports: lib }), where = () => p.evaluate(() => { const [y, n] = ['yes', 'no'].map((v) => document.querySelector(`glass-alert button[value=${v}]`).getBoundingClientRect()); return { w: document.querySelector('glass-alert').c.offsetWidth, row: Math.abs(y.top - n.top) < 1, cancelFirst: n.left < y.left, cancelLast: n.top > y.top, mid: (y.left + n.right + n.left + y.right) / 4 - innerWidth / 2 }; }), shut = async () => { await p.evaluate(() => document.querySelector('glass-alert').close()); await until(p, () => !document.querySelector('glass-alert').box.open, 'closes'); };
    await settle(p); await p.click('#x'); await until(p, () => document.querySelector('glass-alert').p.x > 0.99, 'opens'); let r = await where(); ok(r.w === 238 && !r.row && r.cancelLast, JSON.stringify(r)); await shut();
    await p.evaluate(() => document.querySelector('glass-alert').setAttribute('placement', 'center')); await p.click('#x'); await until(p, () => document.querySelector('glass-alert').p.x > 0.99, 'opens in the middle'); r = await where(); ok(r.w === 300 && r.row && r.cancelFirst && Math.abs(r.mid) < 1, JSON.stringify(r)); await shut(); ok(await p.evaluate(() => document.activeElement.id) === 'x', 'focus returns'); ok(!errors.length, errors[0]); await close();
  },
  async 'alert: modal, harmless answer has the focus, Escape says nothing, answer arrives'() {
    const { p, errors, close } = await page(`${CATALOG.alert.before}<glass-alert for="reset-all" heading="Sure?" message="No way back.">${CATALOG.alert.inner}</glass-alert><input id="out"><script>window.log=[];const a=document.querySelector('glass-alert');for(const t of ['change','close'])a.addEventListener(t,()=>log.push(t+':'+a.value))</script>`, { imports: lib });
    await settle(p); await reveal(p, 'alert'); ok(await p.evaluate(() => document.activeElement.value) === 'no', 'focus'); ok(await p.evaluate(() => document.querySelector('glass-alert').box.matches(':modal')), 'not modal');
    for (let i = 0; i < 4; i++) await p.keyboard.press('Tab'); ok(await p.evaluate(() => document.activeElement.id) !== 'out', 'focus leaves the alert');
    await p.keyboard.press('Escape'); await until(p, () => !document.querySelector('glass-alert').box.open, 'closes'); ok(await p.evaluate(() => log.join()) === 'close:', await p.evaluate(() => log.join())); ok(await p.evaluate(() => document.activeElement.id) === 'reset-all', 'focus returns');
    await reveal(p, 'alert'); await p.click('glass-alert button[value=yes]'); await until(p, () => !document.querySelector('glass-alert').box.open, 'closes'); ok(await p.evaluate(() => log.join()) === 'close:,change:yes,close:yes', await p.evaluate(() => log.join())); ok(!errors.length, errors[0]); await close();
  },
  async 'sheet: drag between heights, fling away, arrow keys, content scrolls only at full height'() {
    const { p, errors, close } = await page(`<button id="details">open</button><glass-sheet for="details" label="S"><p>${'Words that fill a few lines. '.repeat(90)}</p></glass-sheet>`, { imports: lib });
    await settle(p); const q = () => p.evaluate(() => { const s = document.querySelector('glass-sheet'); return [s.open, s.detent, Math.round(s.h.x), Math.round(s.H)]; }), rest = () => until(p, () => { const s = document.querySelector('glass-sheet'); return !s._raf; }, 'sheet at rest');
    await reveal(p, 'sheet'); let [, , h, H] = await q(); ok(Math.abs(h - H / 2) < 2, `half is ${h} of ${H}`);
    const drag = async (from, to) => { await p.mouse.move(350, from); await p.mouse.down(); await p.mouse.move(350, to, { steps: 6 }); await p.mouse.up(); await rest(); };
    await drag(H - h + 12, 60); [, , h] = await q(); ok((await q())[1] === 1 && Math.abs(h - (H - 14)) < 2, `up: ${await q()}`);
    await p.mouse.move(350, 250); await p.mouse.wheel(0, 200); await until(p, () => document.querySelector('glass-sheet').body.scrollTop > 50, 'content scrolls');
    await p.evaluate(() => { const s = document.querySelector('glass-sheet'); s.body.scrollTop = 0; s.grab.focus(); }); await p.keyboard.press('ArrowDown'); await rest(); ok((await q())[1] === 0, 'arrow'); await drag(H / 2 + 12, H - 2); ok((await q())[0] === false, 'fling away'); ok(!errors.length, errors[0]); await close();
  },
  async 'search: pulls out, types, clears, folds; forms receive it'() {
    const { p, errors, close } = await page('<form id="f"><glass-search name="q" id="q" label="Find"></glass-search></form><script>f.onsubmit=(e)=>{e.preventDefault();window.sent=Object.fromEntries(new FormData(f))}</script>', { imports: lib });
    await settle(p); await p.click('#q button.b'); await p.keyboard.type('wave'); await settle(p); ok(await p.evaluate(() => q.value === 'wave' && q.p.x === 1), 'not out'); await p.keyboard.press('Enter'); ok((await p.evaluate(() => window.sent?.q)) === 'wave', 'form');
    await p.click('#q button.x'); ok(await p.evaluate(() => q.value) === '', 'clear'); await p.keyboard.press('Escape'); await until(p, () => q.p.x === 0 && !q._raf, 'folds'); ok(await p.evaluate(() => q.root.activeElement?.className) === 'b', 'focus'); ok(!errors.length, errors[0]); await close();
  },
  async 'rest costs nothing: no frames are drawn while idle'() {
    const { p, close } = await page(cases.map(([k, c]) => `<${CATALOG[k].tag}>${inner(k, c)}</${CATALOG[k].tag}>`).join(''), { imports: lib, init: () => { const r = requestAnimationFrame; window.frames_ = 0; window.requestAnimationFrame = (f) => { window.frames_++; return r(f); }; } });
    await settle(p); await p.waitForTimeout(300); await settle(p); const a = await p.evaluate(() => window.frames_); await p.waitForTimeout(700); ok(await p.evaluate(() => window.frames_) === a, 'still drawing at rest'); await close();
  },
  async 'works without WebGL, with Reduce Motion, Reduce Transparency and forced colours'() {
    const body = cases.map(([k, c]) => `<${CATALOG[k].tag}>${inner(k, c)}</${CATALOG[k].tag}>`).join('');
    const runs = [{ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { return /webgl/.test(t) ? null : g.call(this, t, ...a); }; } }, { ctx: { reducedMotion: 'reduce' } }, { ctx: { forcedColors: 'active' } }, { ctx: { colorScheme: 'dark' } }];
    await Promise.all(runs.map(async (o, i) => {
      const { p, errors, close } = await page(body, { ...o, imports: lib });
      if (i === 1) { const c = await p.context().newCDPSession(p); await c.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-reduced-motion', value: 'reduce' }] }); }
      await settle(p); const b = await box(p, 'glass-slider'); await p.mouse.click(b.x + b.width * 0.8, b.y + b.height / 2); await settle(p);
      ok(await p.evaluate(() => document.querySelector('glass-slider').value) > 70, `run ${i}: value`); ok(await painted(p, 'glass-slider') > 500, `run ${i}: empty`); ok(!errors.length, `run ${i}: ${errors[0]}`); await close();
    }));
  },
  async 'a cross-origin picture without CORS does not break the control'() {
    const c = await page('<img id="x" src="http://other.test/a.png" width="560" height="100"><glass-slider backdrop="#x" pressed label="A"></glass-slider>', { imports: lib });
    await c.p.route('http://other.test/**', async (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="10"><rect width="50" height="10" fill="red"/></svg>' }));
    await c.p.reload(); await settle(c.p); ok(await painted(c.p, 'glass-slider') > 500, 'empty');
    await c.p.evaluate(() => { const k = Object.assign(document.createElement('canvas'), { id: 'fine', width: 560, height: 100 }); k.getContext('2d').fillRect(0, 0, 560, 100); document.body.append(k); document.querySelector('glass-slider').setAttribute('backdrop', '#fine'); });
    await settle(c.p); ok(await c.p.evaluate(() => !document.querySelector('glass-slider').page.tainted), 'a readable picture is refused after an unreadable one'); await c.close();
  },
};
for (const [k, content] of cases) {
  const item = CATALOG[k], list = [...Object.entries(item.attrs), ['refraction', '1.2']], name = content ? `${k}/${content}` : k, args = [item, list, inner(k, content), css(k, content)];
  tests[`copied code runs: ${name}, HTML and one file`] = async () => {
    for (const code of [html(...args), single(...args, engine)]) {
      const { p, errors, close } = await page(code); await settle(p);
      ok(await p.evaluate((t) => !!customElements.get(t), item.tag), 'not defined'); await reveal(p, k); ok(await painted(p, item.tag) > 300, 'nothing painted'); ok(!errors.length, errors[0]); await close();
    }
  };
  tests[`copied code runs: ${name}, React`] = async () => {
    const src = react(...args), comp = /function (\w+)/.exec(src)[1];
    const out = await build({ stdin: { contents: `${src}\nimport { createRoot } from 'react-dom/client';\nwindow.got = [];\ncreateRoot(document.getElementById('app')).render(<${comp} onChange={(v) => window.got.push(v)} onPress={() => window.got.push('press')} />);`, loader: 'jsx', resolveDir: process.cwd() }, bundle: true, write: false, jsx: 'automatic', format: 'iife', define: { 'process.env.NODE_ENV': '"development"' }, alias: { 'glass-studio': './dist/glass-studio.js' } });
    const { p, errors, close } = await page('<div id="app"></div>'); await p.addScriptTag({ content: out.outputFiles[0].text }); await settle(p);
    await reveal(p, k); ok(await painted(p, item.tag) > 300, 'nothing painted'); ok(!errors.length, errors[0]);
    if (item.event) { if (opener(k)) await p.click(`${item.tag} > button:nth-of-type(2)`); else if (k === 'search') { await p.click('glass-search button.b'); await p.keyboard.type('wa'); } else { const b = await box(p, item.tag); await p.mouse.click(b.x + b.width * 0.85, b.y + b.height / 2); } await until(p, () => window.got.length > 0, 'event reaches React'); }
    await close();
  };
}
Object.assign(tests, {
  async 'studio: every control, settings reach the code, reset, copy, link restores the state'() {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] }), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`${site.url}/#c=slider&refraction=1.3`); await until(p, () => document.querySelector('pre').textContent.includes('refraction="1.3"'), 'link state in the code');
    await p.click('#get'); await p.waitForTimeout(800); await p.click('#copy'); await until(p, async () => (await navigator.clipboard.readText()).includes('<glass-slider'), 'copy');
    await p.click('#format button[value=single]', { force: true }).catch(() => {}); await p.evaluate(() => { const f = document.querySelector('#format'); f.value = 'single'; f.emit('change'); });
    await p.click('#copy'); await until(p, async () => (await navigator.clipboard.readText()).length > 40000, 'one file with the engine copied');
    await p.click('#reset'); await until(p, () => !document.querySelector('pre').textContent.includes('refraction'), 'reset');
    for (const k of Object.keys(CATALOG)) { await p.evaluate((v) => { const t = document.querySelector('#everything'); t.value = v; t.emit('change'); }, k); await until(p, (t) => document.querySelector('h2').textContent === t, k, CATALOG[k].title); }
    const behind = () => p.evaluate(() => [document.querySelector('#behind glass-segmented').value, document.querySelector('.stage').dataset.view].join());
    ok(await behind() === 'dots,dots', `starts with ${await behind()}`);
    await p.evaluate(() => { const t = document.querySelector('#everything'); t.value = 'switch'; t.emit('change'); }); await until(p, () => document.querySelector('.demo:last-child glass-switch'), 'switch on stage');
    await p.evaluate(() => document.querySelector('.demo:last-child glass-switch')._toggle(true)); ok(await behind() === 'grid,grid', `switch gives ${await behind()}`);
    ok(!errors.length, errors[0]); await c.close();
  },
});

// one test per screen: together they ask too much of a machine without a GPU
for (const [width, height] of [[3404, 760], [1280, 800], [390, 844]]) tests[`studio: every control sits exactly on the centre line of the bar, ${width} px wide`] = async () => {
    const c = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' }), p = await c.newPage(); await p.goto(`${site.url}/`); await settle(p);
    for (const [k, content] of cases) {
      await p.evaluate(([k, content]) => { const t = document.querySelector('#everything'); t.value = k; t.emit('change'); if (content) { const s = document.querySelector('#options glass-segmented'); s.value = content; s.emit('change'); } }, [k, content]);
      await until(p, () => document.querySelectorAll('.demo').length === 1, 'one control on stage'); await settle(p);
      const o = await p.evaluate(() => { const m = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }, l = document.querySelector('.demo').lastElementChild, e = l.offsetWidth ? l : l.previousElementSibling; return [m(e) - m(document.querySelector('.dock')), e.getBoundingClientRect().width - document.querySelector('.spot').getBoundingClientRect().width]; });
      ok(Math.abs(o[0]) <= 1 && o[1] <= 1, `${width}px ${k} ${content || ''}: off by ${o[0]}, wider by ${o[1]}`);
    }
    await c.close();
};

Object.assign(tests, {
  async 'studio: dark theme follows the system, its button switches it, the choice survives a reload'() {
    for (const [colorScheme, first, second] of [['dark', 'dark', 'light'], ['light', 'light', 'dark']]) {
      const c = await browser.newContext({ viewport: { width: 1000, height: 700 }, colorScheme }), p = await c.newPage(), errors = []; p.on('pageerror', (e) => errors.push(String(e)));
      const theme = () => p.evaluate(() => document.documentElement.dataset.theme), paper = () => p.evaluate(() => { const x = document.querySelector('#scene').getContext('2d'); return [3, 11, 17, 25, 31].map((i) => { const d = x.getImageData(i, i + 2, 1, 1).data; return d[0] + d[1] + d[2]; }).sort((a, b) => a - b)[2]; });
      await p.goto(`${site.url}/`); await until(p, () => document.querySelector('#theme svg'), 'theme button'); ok(await theme() === first, `system ${colorScheme}: ${await theme()}`);
      await p.click('#theme'); await until(p, (t) => document.documentElement.dataset.theme === t, 'theme switched', second); await settle(p);
      const sum = await paper(); ok(second === 'dark' ? sum < 200 : sum > 600, `sheet is not ${second}: ${sum}`);
      await p.reload(); ok(await theme() === second, 'choice forgotten'); ok(!errors.length, errors[0]); await c.close();
    }
  },
});

const only = process.argv[2], list = Object.entries(tests).filter(([n]) => !only || n.includes(only)); let bad = 0;
const next = async () => { for (let t; (t = list.shift());) { const [n, f] = t, a = Date.now(); try { await f(); console.log(`ok    ${n} (${Date.now() - a} ms)`); } catch (e) { bad++; console.log(`FAIL  ${n}\n      ${e.message.split('\n')[0]}`); } } };
await Promise.all(Array.from({ length: workers }, next));
await browser.close(); site.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
