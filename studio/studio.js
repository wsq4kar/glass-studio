import '../dist/glass-studio.js';
import { Spring, reduceMotion } from '../src/engine/motion.js';
import { CATALOG, GROUPS } from './catalog.js';
import { icon, solid, thin } from './icons.js';
import { Scene } from './scene.js';
import { html, paint, react, single } from './snippet.js';

const $ = (s, el = document) => el.querySelector(s), root = document.documentElement, calm = () => reduceMotion.matches;
const sheet = () => view === 'dots' || view === 'grid';
const small = matchMedia('(max-width: 860px)');

// ---- motion --------------------------------------------------------------------------------------------
/** The same spring the glass uses, sampled into a CSS linear() easing. */
function springEase(duration, bounce) {
  const s = new Spring(0), pts = [0], dt = 1 / 60;
  for (let i = 0; i < 180 && s.step(1, dt, duration, bounce, 5e-4); i++) pts.push(+s.x.toFixed(4));
  pts.push(1);
  return { easing: `linear(${pts.join(',')})`, duration: (pts.length - 1) * dt * 1000 };
}
const soft = springEase(0.5, 0.18), firm = springEase(0.38, 0.08);
if (!calm()) root.style.setProperty('--spring', soft.easing);
const play = (el, frames, o) => (calm() ? el.animate([{ opacity: frames[0].opacity ?? 1 }, { opacity: frames.at(-1).opacity ?? 1 }], { duration: 120, fill: o.fill }) : el.animate(frames, o));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- state ---------------------------------------------------------------------------------------------
const scene = new Scene($('#scene'));
scene.origin = () => { const r = $('.mount').getBoundingClientRect(), s = $('.stage').getBoundingClientRect(); return [r.left - s.left + r.width / 2, r.top - s.top + r.height / 2]; };
const keys = Object.values(GROUPS).flat();
const fresh = (k) => ({ vals: {}, opts: k === 'panel' ? { content: 'search' } : {}, tint: '' });
const state = Object.fromEntries(keys.map((k) => [k, fresh(k)]));
let current = 'slider', view = 'dots', hold = false, format = 'html', el = null, touched = false, lastAttrs = '', engine = '';

(function readHash() {
  const q = new URLSearchParams(location.hash.slice(1)), k = q.get('c');
  if (k in CATALOG) current = k;
  if (['dots', 'grid', 'plain', 'type'].includes(q.get('view'))) view = q.get('view');
  if (['light', 'dark'].includes(q.get('theme'))) root.dataset.theme = q.get('theme');
  for (const p of CATALOG[current].params) if (q.has(p.name)) { const v = parseFloat(q.get(p.name)); if (Number.isFinite(v)) state[current].vals[p.name] = Math.min(p.max, Math.max(p.min, v)); }
  for (const o of CATALOG[current].options) if (q.has(o.name)) { const v = q.get(o.name); if (o.choices ? o.choices.some(([c]) => c === v) : v === o.on) state[current].opts[o.name] = v; }
  if (/^#[0-9a-f]{6}$/i.test(q.get('tint') || '')) state[current].tint = q.get('tint');
})();
/** Not on every step of a slider: Safari allows 100 changes of the address in a few seconds and then throws. */
function writeHash() { clearTimeout(writeHash.t); writeHash.t = setTimeout(hashNow, 300); }
function hashNow() {
  const q = new URLSearchParams({ c: current }), s = state[current];
  if (view !== 'dots') q.set('view', view);
  for (const [k, v] of Object.entries(s.vals)) q.set(k, v);
  for (const [k, v] of Object.entries(s.opts)) if (v != null) q.set(k, v);
  if (s.tint) q.set('tint', s.tint);
  try { history.replaceState(null, '', `#${q}`); } catch { /* the link is a convenience */ }
}
/** Attributes that go into the code: the control's own, then everything that differs from the defaults. */
function attrList(k) {
  const item = CATALOG[k], s = state[k], list = Object.entries(item.attrs);
  for (const o of item.options) if (!o.local && s.opts[o.name] != null && !(o.choices && s.opts[o.name] === '')) list.push([o.name, s.opts[o.name]]);
  for (const p of item.params) if (p.name in s.vals) list.push([p.name, String(s.vals[p.name])]);
  if (s.tint) list.push(['tint', s.tint]);
  return list;
}
const inner = (k) => (k === 'panel' ? CATALOG.panel.contents[state.panel.opts.content] : CATALOG[k].inner || '');
const css = (k) => (k === 'panel' ? CATALOG.panel.css[state.panel.opts.content] : CATALOG[k].css || '');
/** What keeps a control in its active state: most look pressed, menus and alerts stay open. */
const holder = (k = current) => (CATALOG[k].press === 'open' ? 'open' : 'pressed');

// ---- stage ---------------------------------------------------------------------------------------------
const styleTag = document.head.appendChild(document.createElement('style'));
function build(k) {
  const item = CATALOG[k], box = document.createElement('div');
  box.className = `demo${item.frame ? ' screen' : ''}`;
  const cap = item.caption ? `<div class="caption${item.readout ? '' : ' mid'}" ${item.readout ? 'style="width:100%"' : ''}><span>${item.caption}</span>${item.readout ? '<span class="now"></span>' : ''}</div>` : '';
  box.innerHTML = `${cap}${item.before || ''}<${item.tag}></${item.tag}>`;
  const e = box.lastElementChild;
  for (const [n, v] of [...attrList(k), ...Object.entries(item.local || {})]) e.setAttribute(n, v);
  e.innerHTML = inner(k); styleTag.textContent = css(k);
  if (k === 'panel') { e.classList.toggle('fit', state.panel.opts.content === 'toolbar'); wirePanel(e); }
  if (k === 'tabs' || k === 'menu') e.setAttribute('value', scene.shape);
  if (k === 'sheet') wireSheet(e);
  if (k === 'segments') e.setAttribute('value', scene.to.angle);
  if (k === 'switch') e.checked = view === 'grid';
  if (k === 'slider') e.setAttribute('value', Math.round(scene.spacingOf(scene.to.cell)));
  if (view !== 'type') for (const n of box.querySelectorAll(':scope > :not(.caption)')) n.setAttribute('backdrop', '#scene');
  e.addEventListener('close', () => { if (hold && holder(k) === 'open') { hold = false; $('#hold glass-switch').checked = false; } });
  if (item.event) e.addEventListener(item.event, () => { item.act(e, scene, setView); now(e); });
  e.addEventListener('pointerdown', () => { touched = true; }, { once: true });
  now(e);
  return box;
  function now(x) { const n = box.querySelector('.now'); if (n) n.textContent = item.readout(x); }
}
function wirePanel(e) {
  e.querySelector('input')?.addEventListener('input', (ev) => scene.find(ev.target.value));
  const [a, b, c] = e.querySelectorAll('.tools button');
  a?.addEventListener('click', () => scene.set({ cell: Math.min(110, scene.to.cell * 1.3) }));
  b?.addEventListener('click', () => scene.set({ cell: Math.max(scene.tight, scene.to.cell / 1.3) }));
  c?.addEventListener('click', () => scene.set({ cell: 48 }));
}
function wireSheet(e) { const s = e.querySelector('glass-slider'); s.setAttribute('value', Math.round(scene.spacingOf(scene.to.cell))); s.addEventListener('input', () => scene.set({ cell: scene.spacing(s.value) })); }
let swapping = 0;
async function show(k, dir = 0) {
  const spot = $('.spot'), old = [...spot.children], turn = ++swapping, d = dir * 90;
  current = k;
  scene.set({ px: -dir * 3 }); setTimeout(() => scene.set({ px: 0 }), 260);
  for (const o of old) { o.inert = true; o.style.position = 'absolute'; o.style.width = '100%'; play(o, [{ opacity: 1 }, { opacity: 0, transform: `translateX(${-d}px) scale(.9)` }], { duration: 230, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }).finished.then(() => o.remove()); }
  const box = build(k); el = box.lastElementChild;
  spot.style.setProperty('--scale', CATALOG[k].scale || 1.4);
  if (holder() === 'pressed' ? CATALOG[k].press && (hold || !calm()) : false) el.setAttribute('pressed', '');          // arrives as glass, then settles
  spot.append(box);
  if (old.length || dir) play(box, [{ opacity: 0, transform: `translateX(${d}px) scale(.86)` }, { opacity: 1, offset: 0.35 }, { opacity: 1, transform: 'none' }], { duration: soft.duration, easing: soft.easing, delay: 70, fill: 'backwards' });
  scene.follow(1100); settings(); code();
  await wait(620);
  if (k === 'search' && turn === swapping && !calm()) { const e = el; e.expand({ focus: false }); setTimeout(() => { if (!e.value && !e.root.activeElement) e.collapse(); }, 1500); }        // shows what it does
  if (turn === swapping) el.toggleAttribute(holder(), !!CATALOG[k].press && hold);
}

// ---- inspector ----------------------------------------------------------------------------------------
const TINTS = ['#0088ff', '#34c759', '#ff9500', '#ff2d55', '#af52de', '#8e8e93'], NAMES = ['Blue', 'Green', 'Orange', 'Pink', 'Purple', 'Grey'];
const seg = (label, list, value) => `<glass-segmented label="${label}" value="${value}">${list.map(([v, l]) => `<button value="${v}">${l}</button>`).join('')}</glass-segmented>`;
function row(label, control, cls = '') { const r = document.createElement('div'); r.className = `row ${cls}`; r.innerHTML = `<span class="name">${label}</span>${control}`; return r; }

function viewRows() {
  const box = $('#view');
  const a = row('Behind it', seg('Behind it', [['dots', 'Dots'], ['grid', 'Grid'], ['plain', 'Plain'], ['type', 'Text']], view), 'wide'), c = row('Keep it pressed', '<glass-switch label="Keep it pressed"></glass-switch>');
  a.id = 'behind';
  a.lastElementChild.addEventListener('change', (e) => { setView(e.target.value); if (current === 'switch') el.checked = view === 'grid'; });
  c.lastElementChild.addEventListener('change', (e) => { hold = e.target.checked; el.toggleAttribute(holder(), hold); });
  c.id = 'hold'; box.append(a, c);
}
function setView(v) { view = v; const s = $('#behind glass-segmented'); if (s.value !== v) s.value = v; applyView(); code(); }
function applyView() {
  $('.stage').dataset.view = view; scene.show(view);
  // the text view shows what the glass does over a page it cannot read; there is no picture to point at
  for (const n of document.querySelectorAll('.demo:last-child > :not(.caption)')) if (view === 'type') n.removeAttribute('backdrop'); else n.setAttribute('backdrop', '#scene');
  scene.wake(); writeHash();
}
function settings() {
  const item = CATALOG[current], s = state[current], h = $('h2');
  if (h.textContent !== item.title) { h.textContent = item.title; play(h, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: firm.duration, easing: firm.easing }); }
  $('#hold').hidden = !item.press; $('#hold .name').textContent = item.press === 'open' ? 'Keep it open' : 'Keep it pressed';
  const opts = $('#options'), params = $('#params');
  opts.replaceChildren(); params.replaceChildren();
  if (item.tint != null) {
    const r = row('Colour', `<div class="swatches" role="radiogroup" aria-label="Colour">${item.tint === '' ? '<button class="swatch none" role="radio" data-c="" aria-label="No colour"></button>' : ''}${TINTS.map((c, i) => `<button class="swatch" role="radio" style="--c:${c}" data-c="${c}" aria-label="${NAMES[i]}"></button>`).join('')}</div>`);
    const mark = () => r.querySelectorAll('.swatch').forEach((b) => { const on = b.dataset.c === (s.tint || item.tint); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
    r.addEventListener('click', (e) => { const b = e.target.closest('.swatch'); if (!b) return; s.tint = b.dataset.c === item.tint ? '' : b.dataset.c; if (s.tint) el.setAttribute('tint', s.tint); else el.removeAttribute('tint'); mark(); changed('tint'); });
    r.addEventListener('keydown', (e) => { const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!by) return; const l = [...r.querySelectorAll('.swatch')], n = l[(l.indexOf(document.activeElement) + by + l.length) % l.length]; e.preventDefault(); n.focus(); n.click(); });
    mark(); opts.append(r);
  }
  for (const o of item.options) {
    const val = s.opts[o.name];
    const r = row(o.label, o.choices ? seg(o.label, o.choices, val ?? '') : `<glass-switch label="${o.label}" ${val != null ? 'checked' : ''}></glass-switch>`, o.choices ? 'wide' : '');
    r.lastElementChild.addEventListener('change', (e) => {
      const v = o.choices ? e.target.value : e.target.checked ? o.on : null;
      if (v == null || (v === '' && o.choices)) delete s.opts[o.name]; else s.opts[o.name] = v;
      if (o.local) { show(current, 0); return; }
      if (s.opts[o.name] == null) el.removeAttribute(o.name); else el.setAttribute(o.name, s.opts[o.name]);
      changed(o.name);
    });
    opts.append(r);
  }
  for (const p of item.params) {
    const r = document.createElement('div'), v = s.vals[p.name] ?? p.def, places = p.step >= 1 ? 0 : p.step >= 0.1 ? 1 : 2;
    r.className = `param${p.name in s.vals ? ' set' : ''}`;
    r.innerHTML = `<span>${p.label}</span><output>${v.toFixed(places)}</output><glass-slider min="${p.min}" max="${p.max}" step="${p.step}" value="${v}" label="${p.label}" stretch="0.6"></glass-slider>`;
    r.lastElementChild.addEventListener('input', (e) => {
      const x = +e.target.value.toFixed(3);
      if (Math.abs(x - p.def) < p.step / 2) { delete s.vals[p.name]; el.removeAttribute(p.name); } else { s.vals[p.name] = x; el.setAttribute(p.name, x); }
      r.classList.toggle('set', p.name in s.vals); r.children[1].textContent = x.toFixed(places);
      peek(); changed(p.name);
    });
    params.append(r);
  }
  resetState();
  if (!calm()) [...opts.children, ...params.children].forEach((r, i) => r.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: soft.duration, easing: soft.easing, delay: 40 + Math.min(i, 9) * 28, fill: 'backwards' }));
}
/** While a setting moves, hold the control pressed for a moment: most settings only show in the lens. */
let peekT = 0;
function peek() { if (hold || !CATALOG[current].press) return; el.setAttribute(holder(), ''); clearTimeout(peekT); const e = el, a = holder(); peekT = setTimeout(() => { if (!hold) e.removeAttribute(a); }, 1100); }
function resetState() { const s = state[current]; $('#reset').hidden = !Object.keys(s.vals).length && !s.tint && !Object.keys(s.opts).some((k) => k !== 'content'); }
function changed(name) { resetState(); code(name); }

// ---- code ---------------------------------------------------------------------------------------------
const hint = { picture: 'With a picture, canvas or video behind the control add <code>backdrop="#its-id"</code>: the glass then bends it in every browser.', other: 'Works on any page. Chromium also bends the page behind panels and bars; Safari and Firefox blur it.' };
function code(name) {
  const item = CATALOG[current], args = [item, attrList(current), inner(current), css(current)];
  const text = format === 'react' ? react(...args) : format === 'single' ? single(...args, '  /* The whole engine, 92 KB, goes here when you copy. No network needed */\n') : html(...args);
  lastAttrs = text;
  // typesetting the code is not worth a frame of the animation: a few times a second is enough
  if (name) lit.add(name);
  codeT ||= setTimeout(typeset, name ? 90 : 0);
  $('.hint').innerHTML = view === 'type' ? hint.other : hint.picture;
  writeHash();
}
let codeT = 0, shownCode = ''; const lit = new Set();
function typeset() {
  codeT = 0;
  if (shownCode !== lastAttrs) {
    $('code').innerHTML = paint(lastAttrs); shownCode = lastAttrs;
    for (const name of lit) for (const a of document.querySelectorAll(`.a[data-a="${name}"]`)) a.animate([{ backgroundColor: 'color-mix(in srgb, var(--accent) 34%, transparent)' }, { backgroundColor: 'transparent' }], { duration: 900, easing: 'ease-out' });
  }
  lit.clear();
}
async function copy() {
  const item = CATALOG[current], args = [item, attrList(current), inner(current), css(current)];
  let text = lastAttrs, ok = true;
  try {
    if (format === 'single') { engine ||= await (await fetch('dist/glass-studio.js')).text(); text = single(...args, engine); }
    await navigator.clipboard.writeText(text);
  } catch {
    const t = Object.assign(document.createElement('textarea'), { value: text }); t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove();
  }
  label(ok ? 'check' : 'x', ok ? 'Copied' : 'Press Ctrl+C'); $('.sr').textContent = ok ? 'Code copied' : 'Copying failed';
  if (!ok) typeset();
  if (!ok) getSelection().selectAllChildren($('code'));
  clearTimeout(copy.t); copy.t = setTimeout(() => label('copy', 'Copy'), 1800);
}
function label(i, text) {
  const s = document.createElement('span'); s.style.cssText = 'display:flex;align-items:center;gap:7px'; s.innerHTML = icon(i) + text;
  $('#copy').replaceChildren(s); play(s, [{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: firm.duration, easing: firm.easing });
}
function drawer(open) {
  root.classList.toggle('open', open); $('#get').setAttribute('aria-expanded', open); $('#get').textContent = open ? 'Hide the code' : 'Get the code';
  scene.follow(1000);
}

// ---- theme --------------------------------------------------------------------------------------------
const PAPER = { light: '#f4faff', dark: '#0c1826' }, themeButton = $('#theme');
/** Everything on canvas in one go, without waiting for the next frame: the transition needs a finished picture. */
function paintNow() { scene.draw(); for (const e of document.querySelectorAll('glass-slider,glass-switch,glass-segmented,glass-tabbar,glass-button,glass-panel,glass-sheet,glass-search')) if (e.offsetWidth) { e.page.changed(); e.paint(); } }
function themeLook() {
  const dark = root.dataset.theme === 'dark';
  $('meta[name="theme-color"]').content = PAPER[root.dataset.theme];
  themeButton.setAttribute('label', dark ? 'Switch to the light theme' : 'Switch to the dark theme'); themeButton.innerHTML = icon(dark ? 'sun' : 'moon');
}
function setTheme(next, remember = true) {
  if (next === root.dataset.theme) return;
  if (remember) try { localStorage.setItem('glass-theme', next); } catch { /* private mode: the choice lasts until the page is closed */ }
  const apply = () => { root.dataset.theme = next; themeLook(); paintNow(); };
  if (calm() || !document.startViewTransition || document.hidden) { apply(); return; }
  const r = themeButton.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(apply).ready.then(() => {
    root.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 650, easing: 'cubic-bezier(.32,0,.15,1)', pseudoElement: '::view-transition-new(root)' });
  }).catch(() => {});
  if (sheet()) scene.ripple(x, y, 20);
}
themeButton.addEventListener('click', () => setTheme(root.dataset.theme === 'dark' ? 'light' : 'dark'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => { let own = null; try { own = localStorage.getItem('glass-theme'); } catch { /* same */ } if (!own) setTheme(e.matches ? 'dark' : 'light', false); });

// ---- start --------------------------------------------------------------------------------------------
const groupOf = (k) => Object.keys(GROUPS).find((g) => GROUPS[g].includes(k)), entry = (k, draw = solid) => `<button value="${k}">${draw(CATALOG[k].icon)}${CATALOG[k].title}</button>`;
$('.dock').innerHTML = `<glass-tabbar label="Element" value="${current}" backdrop="#scene"></glass-tabbar><glass-button id="all" label="All elements" backdrop="#scene">${solid('all')}</glass-button>
  <glass-menu id="everything" for="all" label="All elements" value="${current}" backdrop="#scene">${Object.entries(GROUPS).map(([g, l]) => `<small>${g}</small>${l.map((k) => entry(k, thin)).join('')}`).join('<hr>')}</glass-menu>`;
const dock = $('.dock glass-tabbar'), everything = $('#everything');
function fill(k) { const g = groupOf(k); if (dock.dataset.group !== g) { const again = !!dock.dataset.group; dock.dataset.group = g; dock.innerHTML = GROUPS[g].map((k) => entry(k)).join(''); if (again) play(dock, [{ transform: 'scale(.94)' }, { transform: 'none' }], { duration: soft.duration, easing: soft.easing }); } dock.value = k; everything.value = k; }
function go(k) { const a = keys.indexOf(current), b = keys.indexOf(k); if (a === b) return; fill(k); show(k, Math.sign(b - a)); }
fill(current);
dock.addEventListener('change', () => go(dock.value)); everything.addEventListener('change', () => go(everything.value));
$('#reset').innerHTML = `${icon('rotate-ccw')}Reset`; $('#close').innerHTML = icon('x');
$('#reset').addEventListener('click', () => { const c = state[current].opts.content; state[current] = fresh(current); if (c) state[current].opts.content = c; show(current); });
$('#get').addEventListener('click', () => drawer(!root.classList.contains('open')));
$('#close').addEventListener('click', () => { drawer(false); $('#get').focus(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) drawer(false); });
$('#format').addEventListener('change', (e) => { format = e.target.value; code(); play($('code'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: firm.duration, easing: firm.easing }); });
$('#copy').addEventListener('click', copy);
// the view drifts a little with the pointer, so the bend at the edge of the glass is visible without touching it
if (matchMedia('(pointer: fine)').matches) $('.stage').addEventListener('pointermove', (e) => { if (!e.buttons && !calm() && sheet()) scene.set({ px: 0.5 - e.clientX / innerWidth, py: 0.5 - e.clientY / innerHeight }); });

// touching the sheet sends a ring through it; on glass a finger sends it when it lets go, so the drag has the machine to itself
const ring = (e, height) => { if (!sheet()) return; const r = $('.stage').getBoundingClientRect(); scene.ripple(e.clientX - r.left, e.clientY - r.top, height); };
$('.stage').addEventListener('pointerdown', (e) => { if (e.target.closest('.dock, a, #theme')) return; if (!e.target.closest('.demo')) ring(e, 16); else if (e.pointerType !== 'touch') ring(e, 7); });
$('.stage').addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && e.target.closest('.demo')) ring(e, 9); });

label('copy', 'Copy'); themeLook(); viewRows(); show(current); applyView();

// First seconds: the sheet unfolds, the panels arrive, and the slider shows what it does until somebody touches it.
(async () => {
  if (calm()) return;
  const late = (sel, frames, delay) => { const e = $(sel); e?.animate(frames, { duration: soft.duration * 1.15, easing: soft.easing, delay, fill: 'backwards' }); };
  scene.at.cell.x = scene.tight || 24; scene.wake();
  setTimeout(() => { const [x, y] = scene.origin(); scene.ripple(x, y, 22); }, 420);
  late('.spot', [{ opacity: 0, transform: 'translateY(26px) scale(.9)' }, { opacity: 1, transform: 'none' }], 120);
  late('.dock > *', [{ transform: 'translateY(140px)' }, { transform: 'none' }], 260);
  if (!small.matches) late('.inspector', [{ transform: 'translateX(380px)' }, { transform: 'none' }], 340);
  scene.follow(2000);
  if (current !== 'slider' || location.hash.includes('=') && Object.keys(state.slider.vals).length) return;
  await wait(1500);
  const e = el; let last = 0;
  if (touched || !e.isConnected || current !== 'slider') return;
  e.setAttribute('pressed', '');
  const path = [[0, 50], [0.25, 50], [0.75, 84], [1.05, 84], [1.75, 22], [2, 22], [2.55, 50], [2.8, 50]], t0 = performance.now();
  const run = (t) => {
    const s = Math.max(0, (t - t0) / 1000); let v = 50;
    if (touched || current !== 'slider' || s > 2.8) { if (!hold) e.removeAttribute('pressed'); return; }
    for (let i = 1; i < path.length; i++) if (s <= path[i][0]) { const u = (s - path[i - 1][0]) / (path[i][0] - path[i - 1][0]); v = path[i - 1][1] + (path[i][1] - path[i - 1][1]) * u * u * (3 - 2 * u); break; }
    if (Math.abs(v - last) > 0.01) { last = v; e._set(v, false); e.dispatchEvent(new Event('input')); }
    requestAnimationFrame(run);
  };
  requestAnimationFrame(run);
})();
