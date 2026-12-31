// Alignment check in the installed Firefox (Playwright cannot drive it, so the page measures itself and reports back).
// node tests/firefox.mjs   needs `firefox` in PATH; uses a throwaway profile
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const probe = `<script type="module">
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [], mid = (r) => r.left + r.width / 2, errors = []; addEventListener('error', (e) => errors.push(e.message));
await wait(1800);
const dock = document.querySelector('.dock glass-tabbar'), stage = innerWidth > 860 ? (innerWidth - document.querySelector('.inspector').getBoundingClientRect().width - 20) / 2 : innerWidth / 2;
const look = (name) => { const e = document.querySelector('.demo:last-child').lastElementChild, r = e.getBoundingClientRect(), s = document.querySelector('.spot').getBoundingClientRect(); out.push({ name, off: +(mid(r) - stage).toFixed(1), dock: +(mid(dock.getBoundingClientRect()) - stage).toFixed(1), wide: +(r.width - s.width).toFixed(1) }); };
for (const b of dock.querySelectorAll('button')) { dock.value = b.value; dock.emit('change'); await wait(900);
  if (b.value !== 'panel') { look(b.value); continue; }
  for (const c of ['search', 'toolbar', 'card']) { const s = document.querySelector('#options glass-segmented'); s.value = c; s.emit('change'); await wait(900); look('panel/' + c); } }
const theme = [], paper = () => document.querySelector('#scene').getContext('2d').getImageData(3, 3, 1, 1).data[0], root = document.documentElement;
for (let i = 0; i < 2; i++) { const was = root.dataset.theme; document.querySelector('#theme').click(); await wait(1300); theme.push({ was, now: root.dataset.theme, paper: paper(), circle: !!document.startViewTransition }); }
await fetch('/report', { method: 'POST', body: JSON.stringify({ theme, size: innerWidth + 'x' + innerHeight, out, errors, agent: navigator.userAgent.split(' ').pop() }) });
</script>`;
async function run(size) {
  const profile = await mkdtemp(join(tmpdir(), 'glass-ff-'));
  let done; const report = new Promise((r) => { done = r; });
  const s = createServer(async (q, r) => {
    if (q.url === '/report') { let b = ''; for await (const c of q) b += c; r.end(); done(JSON.parse(b)); return; }
    // Firefox picks its own headless window size, so the page is measured inside a frame of the wanted size
    if (q.url === '/frame') { const [w, h] = size.split(','); r.writeHead(200, { 'content-type': 'text/html' }); r.end(`<!doctype html><body style="margin:0"><iframe src="/" style="border:0;width:${w}px;height:${h}px"></iframe>`); return; }
    let f = normalize(new URL(q.url, 'http://x').pathname); if (f === '/') f = '/index.html';
    try { let d = await readFile(join(process.cwd(), f)); if (f === '/index.html') d = String(d).replace('</body>', `${probe}</body>`); r.writeHead(200, { 'content-type': types[extname(f)] || 'application/octet-stream' }); r.end(d); } catch { r.writeHead(404); r.end(); }
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  const ff = spawn('firefox', ['--headless', '--no-remote', '--profile', profile, `http://127.0.0.1:${s.address().port}/frame`], { stdio: 'ignore' });
  const res = await Promise.race([report, new Promise((r) => setTimeout(() => r(null), 45000))]);
  ff.kill(); s.close(); setTimeout(() => rm(profile, { recursive: true, force: true }).catch(() => {}), 500);
  return res;
}
let bad = 0;
for (const r of await Promise.all(['1280,900', '3404,1300', '390,844'].map(run))) {
  if (!r) { console.log('FAIL  no answer from Firefox'); bad++; continue; }
  console.log(`${r.agent} ${r.size}`);
  for (const o of r.out) { const ok = Math.abs(o.off) <= 1 && Math.abs(o.dock) <= 1 && o.wide <= 1; if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${o.name.padEnd(14)} off centre ${o.off}, bar ${o.dock}, wider than its place ${o.wide}`); }
  for (const t of r.theme) { const ok = t.was !== t.now && (t.now === 'dark' ? t.paper < 60 : t.paper > 200); if (!ok) bad++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} theme ${t.was} -> ${t.now}, sheet ${t.paper}, circular reveal ${t.circle ? 'yes' : 'no'}`); }
  if (r.errors.length) { bad++; console.log('  FAIL', r.errors[0]); }
}
process.exit(bad ? 1 : 0);
