// Alignment, theme and drawing check in an installed Firefox or in WebKitGTK, the engine family of Safari (Playwright cannot
// drive them, so the page measures itself and reports back): node tests/engines.mjs [firefox|webkit]
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const probe = `<script type="module">
addEventListener('unhandledrejection', (e) => console.log('REJECTED', e.reason)); const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], mid = (r) => r.left + r.width / 2, errors = []; addEventListener('error', (e) => errors.push(e.message));
await wait(1800);
const dock = document.querySelector('.dock glass-tabbar'), bar = () => { const a = document.querySelector('.dock').getBoundingClientRect(); return a; }, stage = innerWidth > 860 ? (innerWidth - document.querySelector('.inspector').getBoundingClientRect().width - 20) / 2 : innerWidth / 2;
const look = (name) => { const last = document.querySelector('.demo:last-child').lastElementChild, e = last.offsetWidth ? last : last.previousElementSibling, r = e.getBoundingClientRect(), s = document.querySelector('.spot').getBoundingClientRect(); const c = [...e.shadowRoot.querySelectorAll('canvas')].at(-1), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let ink = 0; for (let i = 3; i < d.length; i += 16) if (d[i] > 8) ink++; out.push({ name, ink, off: +(mid(r) - stage).toFixed(1), dock: +(mid(bar()) - stage).toFixed(1), wide: +(r.width - s.width).toFixed(1) }); };
const all = document.querySelector('#everything'); for (const b of all.querySelectorAll('button')) { all.value = b.value; all.emit('change'); await wait(900);
  if (b.value !== 'panel') { look(b.value); continue; }
  for (const c of ['search', 'toolbar', 'card']) { const s = document.querySelector('#options glass-segmented'); s.value = c; s.emit('change'); await wait(900); look('panel/' + c); } }
const theme = [], paper = () => [3, 11, 17, 25, 31].map((i) => document.querySelector('#scene').getContext('2d').getImageData(i, i + 2, 1, 1).data[0]).sort((a, b) => a - b)[2], root = document.documentElement;
for (let i = 0; i < 2; i++) { const was = root.dataset.theme; document.querySelector('#theme').click(); await wait(1300); theme.push({ was, now: root.dataset.theme, paper: paper(), circle: !!document.startViewTransition }); }
await fetch('/report', { method: 'POST', body: JSON.stringify({ theme, size: innerWidth + 'x' + innerHeight, out, errors, agent: navigator.userAgent.split(' ').pop() }) });
</script>`;
const mode = process.argv[2] || 'firefox';
// WebKitGTK without a screen hangs in any view transition, even on an empty page
const noTransition = '<script>document.startViewTransition = undefined</script>';
async function run(size) {
  const profile = mode === 'firefox' && await mkdtemp(join(tmpdir(), 'glass-ff-'));
  let done; const report = new Promise((r) => { done = r; });
  const s = createServer(async (q, r) => {
    if (q.url === '/report') { let b = ''; for await (const c of q) b += c; r.end(); done(JSON.parse(b)); return; }
    // Firefox picks its own headless window size, so the page is measured inside a frame of the wanted size
    if (q.url === '/frame') { const [w, h] = size.split(','); r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><body style="margin:0"><iframe src="/" style="border:0;width:${w}px;height:${h}px"></iframe>`); return; }
    let f = normalize(new URL(q.url, 'http://x').pathname); if (f === '/') f = '/index.html';
    try { let d = await readFile(join(process.cwd(), f)); if (f === '/index.html') d = String(d).replace('<head>', `<head>${mode === 'webkit' ? noTransition : ''}`).replace('</body>', `${probe}</body>`); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const url = `http://127.0.0.1:${s.address().port}/frame`, [vw, vh] = size.split(',').map(Number), k = mode === 'webkit' && await (await import('../scripts/webkit.mjs')).webkit(url.replace('frame', ''), { w: vw, h: vh, log: process.env.VERBOSE && ((t) => process.stdout.write(t)) }), ff = !k && spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `http://127.0.0.1:${s.address().port}/frame`], { stdio: 'ignore' });
  const res = await Promise.race([report, new Promise((r) => setTimeout(() => r(null), 45000))]);
  if (k) await k.stop(); else { ff.kill(); setTimeout(() => rm(profile, { recursive: true, force: true }).catch(() => {}), 500); }
  s.close();
  return res;
}
let bad = 0;
const sizes = ['1280,900', '3404,1300', '390,844'], results = []; if (mode === 'webkit') results.push(await run('390,844')); else results.push(...await Promise.all(sizes.map(run)));
for (const r of results) {
  if (!r) { console.log('FAIL  no answer from the browser'); bad++; continue; }
  console.log(`${r.agent} ${r.size}`);
  for (const o of r.out) { const ok = Math.abs(o.off) <= 1 && Math.abs(o.dock) <= 1 && o.wide <= 1 && o.ink > 150; if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${o.name.padEnd(14)} off centre ${o.off}, bar ${o.dock}, wider than its place ${o.wide}`); }
  for (const t of r.theme) { const ok = t.was !== t.now && (t.now === 'dark' ? t.paper < 60 : t.paper > 200); if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} theme ${t.was} -> ${t.now}, sheet ${t.paper}, circular reveal ${t.circle ? 'yes' : 'no'}`); }
  if (r.errors.length) { bad++; console.log('  FAIL', r.errors[0]); }
}
process.exit(bad ? 1 : 0);
