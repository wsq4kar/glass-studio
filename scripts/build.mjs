// Bundles src/ into dist/glass-studio.js (one ES module, no dependencies). --check fails when dist is stale.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const glsl = {
  name: 'glsl',
  setup(b) {
    b.onLoad({ filter: /\.glsl$/ }, async ({ path }) => {
      const src = (await readFile(path, 'utf8')).replace(/\/\/.*$/gm, '').replace(/[ \t]+/g, ' ').replace(/ ?([=+*,;(){}<>?:/-]) ?/g, '$1').split('\n').map((l) => l.trim()).filter(Boolean);
      return { contents: src.join('\n') + '\n', loader: 'text' };
    });
  },
};
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const out = await build({
  entryPoints: ['src/index.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, plugins: [glsl], charset: 'utf8',
  banner: { js: `/*! Glass Studio ${version} | MIT | github.com/wsq4kar/glass-studio | includes code from Glass HQ (MIT, (c) 2026 Glass HQ) */` },
});
const code = out.outputFiles[0].text, file = 'dist/glass-studio.js';
if (process.argv.includes('--check')) {
  if ((await readFile(file, 'utf8').catch(() => '')) !== code) { console.error('dist is stale: run npm run build'); process.exit(1); }
  console.log('dist is up to date');
} else {
  await mkdir('dist', { recursive: true }); await writeFile(file, code);
  console.log(`${file}: ${(code.length / 1024).toFixed(1)} KB, ${(gzipSync(code).length / 1024).toFixed(1)} KB gzipped`);
}
