// What a frame really costs, without the 60 Hz limit: node scripts/bench.mjs <weak-phone|weak-pc|gpu|webkit|firefox> [folder of another version]
//   weak-*   Chromium on a software GPU: the time grows with the number of pixels touched, like on a weak video chip
//   gpu      Chromium on this machine's GPU (CHROME_ARGS), CPU slowed 6 times: the cost of our own code
//   webkit   WebKitGTK, the engine family of Safari (scripts/webkit.py)
//   firefox  the installed Firefox, headless, throwaway profile
// Prints the median / 95th percentile of the time between frames in ms, [our own code per frame in ms], {millions of pixels sent
// between 2D canvases and WebGL per frame: what hurts most in Safari}. Compare versions, not machines.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
const [mode = 'weak-phone', root = process.cwd()] = process.argv.slice(2);
const meter = `<script>
{ const M = window.meter = { js: 0, px: 0 }, raf = window.requestAnimationFrame.bind(window), size = (s) => (s?.width || 0) * (s?.height || 0), G = WebGL2RenderingContext.prototype, C = CanvasRenderingContext2D.prototype, draw = C.drawImage, get = HTMLCanvasElement.prototype.getContext, gls = new WeakSet();
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); M.js += performance.now() - a; });
  HTMLCanvasElement.prototype.getContext = function (k, ...a) { if (/webgl/.test(k)) gls.add(this); return get.call(this, k, ...a); };
  for (const k of ['texImage2D', 'texSubImage2D']) { const o = G[k]; G[k] = function (...a) { const s = a.at(-1); if (s instanceof HTMLCanvasElement) M.px += size(s); return o.apply(this, a); }; }
  C.drawImage = function (s, ...a) { if (gls.has(s)) M.px += size(s); return draw.call(this, s, ...a); }; }
</script>`;
const probe = `<script type="module">
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, $ = (s) => document.querySelector(s), MS = 700;
const q = (a, u) => { a = [...a].sort((x, y) => x - y); return +(a[Math.floor((a.length - 1) * u)] ?? 0).toFixed(1); };
const c = document.createElement('canvas').getContext('webgl2'), x = c?.getExtension('WEBGL_debug_renderer_info'); out.gpu = c ? c.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : c.RENDERER) : 'no webgl'; c?.getExtension('WEBGL_lose_context')?.loseContext();
const run = async (name, each) => { const iv = []; let last = 0; meter.js = meter.px = 0; await new Promise((done) => { const t0 = performance.now(), f = (t) => { const n = performance.now(); if (last) iv.push(n - last); last = n; each(n - t0); n - t0 < MS ? requestAnimationFrame(f) : done(); }; requestAnimationFrame(f); }); out[name] = q(iv, .5) + ' / ' + q(iv, .95) + ' [' + (meter.js / iv.length).toFixed(1) + '] {' + (meter.px / 1e6 / iv.length).toFixed(2) + '}'; };
const drag = async (name, el) => { el.setPointerCapture = () => {}; const r = el.getBoundingClientRect(), y = r.top + r.height / 2, fire = (type, x) => el.dispatchEvent(new PointerEvent(type, { pointerId: 1, bubbles: true, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true })); fire('pointerdown', r.left + r.width / 2); await run(name, (s) => fire('pointermove', r.left + r.width * (.5 + .42 * Math.sin(s / 200)))); fire('pointerup', r.left + r.width / 2); await wait(700); };
const go = async (v) => { const t = $('#everything') || $('.dock glass-tabbar'); t.value = v; t.emit('change'); await wait(1300); };
await wait(5200);
await drag('slider', $('.demo:last-child').lastElementChild);
await drag('setting', $('#params glass-slider'));
await go('tabs'); await drag('tabs', $('.demo:last-child').lastElementChild);
await go('button'); await run('mouse', (s) => $('.stage').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: innerWidth * (.5 + .4 * Math.sin(s / 240)), clientY: 300 }))); await wait(900);
$('.stage').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 80, clientY: 130 })); await run('wave', () => {}); await wait(1300);
if ($('#everything')) {
  const m = $('#everything'); await run('menu', (s) => { if (s < 350) m.show(); else m.close(); }); await wait(600);
  await go('sheet'); const e = $('.demo:last-child').lastElementChild, H = e.H; await run('sheet', (s) => { e.at = H * (.6 + .3 * Math.sin(s / 160)); e._next(); }); e.at = null; e._next(); await wait(700);
}
if (document.documentElement.scrollHeight > innerHeight + 100) { await run('scroll', (s) => scrollTo(0, 250 + 240 * Math.sin(s / 200))); }
await fetch('/report', { method: 'POST', body: JSON.stringify(out) });
</script>`;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const [w, h, d] = { 'weak-phone': [390, 844, 3], 'weak-pc': [1440, 900, 1], gpu: [390, 844, 3], firefox: [3404, 1300, 1], webkit: [390, 844, 1] }[mode];
let done; const report = new Promise((r) => { done = r; });
const s = createServer(async (q, r) => {
  if (q.url === '/report') { let b = ''; for await (const c of q) b += c; r.end(); done(JSON.parse(b)); return; }
  if (q.url === '/frame') { r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><body style="margin:0"><iframe src="/" style="border:0;width:${w}px;height:${h}px"></iframe>`); return; }
  let f = normalize(new URL(q.url, 'http://x').pathname); if (f === '/') f = '/index.html';
  try { let b = await readFile(join(root, f)); if (f === '/index.html') b = String(b).replace('<head>', `<head>${meter}`).replace('</body>', `${probe}</body>`); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${s.address().port}`; let stop;
if (mode === 'webkit') {
  const k = await (await import('./webkit.mjs')).webkit(`${url}/`, { w, h, log: process.env.VERBOSE && console.log }); stop = k.stop;
} else if (mode === 'firefox') {
  const profile = await mkdtemp(join(tmpdir(), 'glass-ff-')); await writeFile(join(profile, 'user.js'), "user_pref('layout.frame_rate', 0);\n");
  const ff = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `${url}/frame`], { stdio: 'ignore' }); stop = async () => { ff.kill(); await new Promise((r) => setTimeout(r, 400)); await rm(profile, { recursive: true, force: true }).catch(() => {}); };
} else {
  const { chromium } = await import('playwright'), free = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: [...free, ...(mode === 'gpu' && process.env.CHROME_ARGS ? process.env.CHROME_ARGS : '--use-angle=swiftshader --enable-unsafe-swiftshader').split(' ')] });
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: d })).newPage(); p.on('pageerror', (e) => console.log(String(e)));
  if (mode === 'gpu') await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await p.goto(url); stop = () => b.close();
}
const res = await Promise.race([report, new Promise((r) => setTimeout(() => r(null), 50000))]); await stop(); s.close();
if (!res) { console.log(`${mode}: no answer`); process.exit(1); }
const { gpu, ...rest } = res; console.log(`${mode}  ${w}x${h} @${d}  ${gpu.slice(0, 70)}`); console.log('  ' + Object.entries(rest).map(([k, v]) => `${k} ${v}`).join('   |   ')); process.exit(0);
