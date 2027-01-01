// WebKitGTK plus an invisible viewer for it: import { webkit } or  node scripts/webkit.mjs URL shot.png [seconds] [w h]
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
export async function webkit(url, { shot = '-', seconds = 50, w = 390, h = 844, log } = {}) {
  const wk = spawn('python3', ['scripts/webkit.py', url, shot, String(seconds), String(w), String(h)]); let viewer, buf = '';
  const gone = new Promise((r) => wk.on('exit', r));
  const port = await new Promise((r) => wk.stdout.on('data', (d) => { buf += d; const m = /PORT (\d+)/.exec(buf); if (m) r(m[1]); else if (log) log(String(d)); }));
  if (log) wk.stdout.on('data', (d) => log(String(d)));
  viewer = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined }); const p = await viewer.newPage({ viewport: { width: w + 60, height: h + 80 } });
  for (let i = 0; i < 20; i++) { try { await p.goto(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
  return { gone, viewer: p, async stop() { wk.kill('SIGINT'); await Promise.race([gone, new Promise((r) => setTimeout(r, 1500))]); await viewer.close(); } };
}
if (process.argv[1]?.endsWith('webkit.mjs')) { const [url, shot, seconds = 8, w = 390, h = 844] = process.argv.slice(2), k = await webkit(url, { shot, seconds: +seconds, w: +w, h: +h, log: (t) => process.stdout.write(t) }); await k.gone; await k.stop(); }
