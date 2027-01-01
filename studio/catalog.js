// What the studio can show: markup, the settings that make sense for each control, and what it does to the scene.
import { icon, solid, thin } from './icons.js';

const P = {
  refraction: ['Refraction', 0, 1.8, 1, 0.01], edge: ['Edge width', 0.05, 0.5, 0.21, 0.01], dispersion: ['Colour split', 0, 1, 0.12, 0.01],
  magnify: ['Magnification', 0.8, 1.5, 1, 0.01], frost: ['Frost', 0, 12, 0, 0.1], milk: ['Milk', 0, 1, 0.3, 0.01], highlight: ['Rim light', 0, 2, 1, 0.01], shade: ['Inner shade', 0, 2.5, 1, 0.01],
  glow: ['Colour glow', 0, 3, 1, 0.05], lift: ['Press size', 1, 2.2, 1.55, 0.01], stretch: ['Stretch', 0, 2, 1, 0.01], shadow: ['Shadow', 0, 3, 1, 0.05], radius: ['Corner radius', 0, 60, 32, 1],
};
const use = (names, over = {}) => names.map((n) => { const [label, min, max, def, step] = P[n], d = over[n] ?? def; return { name: n, label, min, max: d >= max && n === 'frost' ? 40 : max, def: d, step }; });
const LENS = ['refraction', 'edge', 'dispersion', 'magnify', 'lift', 'stretch', 'highlight', 'shade', 'glow'];
const THICK = ['milk', 'frost', 'refraction', 'edge', 'dispersion', 'highlight', 'shadow'];
const SHEET = ['refraction', 'edge', 'dispersion', 'milk', 'frost', 'highlight', 'shade', 'shadow'];

/** The dock shows one group at a time; the menu beside it has them all. */
export const GROUPS = { Controls: ['slider', 'switch', 'segments', 'tabs', 'button'], Surfaces: ['menu', 'alert', 'sheet', 'search', 'panel'] };

export const CATALOG = {
  slider: {
    title: 'Slider', icon: 'slider', tag: 'glass-slider', caption: 'Spacing', params: use(LENS), press: true, tint: '#0088ff',
    options: [
      { name: 'ticks', label: 'Marks', choices: [['', 'None'], ['3', '3'], ['5', '5'], ['9', '9']] },
      { name: 'neutral', label: 'Fill from the middle', on: '50' }, { name: 'thumbless', label: 'No thumb', on: '' },
    ],
    attrs: { min: '0', max: '100', value: '50', label: 'Spacing' }, event: 'input', read: 'el.value',
    act: (el, s) => s.set({ cell: s.spacing(el.value) }), readout: (el) => Math.round(el.value),
  },
  switch: {
    title: 'Switch', icon: 'switch', tag: 'glass-switch', caption: 'Grid lines', params: use(LENS, { edge: 0.17, dispersion: 0.04, lift: 1.5 }), press: true, tint: '#34c759', scale: 1.5, options: [],
    attrs: { label: 'Grid lines' }, event: 'change', read: 'el.checked', act: (el, s, setView) => setView(el.checked ? 'grid' : 'dots'),
  },
  segments: {
    title: 'Segments', icon: 'segments', tag: 'glass-segmented', caption: 'Angle', params: use(LENS.filter((n) => n !== 'glow'), { edge: 0.13, dispersion: 0.13, magnify: 1.05, lift: 1.36 }), press: true, options: [],
    attrs: { value: '0', label: 'Angle' }, event: 'change', read: 'el.value',
    inner: '\n  <button value="0">0°</button>\n  <button value="30">30°</button>\n  <button value="45">45°</button>\n',
    act: (el, s) => s.set({ angle: +el.value }),
  },
  tabs: {
    title: 'Tab bar', icon: 'tabs', tag: 'glass-tabbar', caption: 'Shape', params: use([...LENS, 'milk', 'frost'], { edge: 0.1, dispersion: 0.1, magnify: 1.04, lift: 1.28, milk: 0.6, frost: 1.5 }), press: true, tint: '#0088ff', options: [],
    attrs: { value: 'flat', label: 'Shape' }, event: 'change', read: 'el.value',
    inner: [['flat', 'Flat'], ['wave', 'Wave'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist']].map(([v, l]) => `\n  <button value="${v}">${solid(v)}${l}</button>`).join('') + '\n',
    act: (el, s) => s.form(el.value),
  },
  button: {
    title: 'Button', icon: 'button', tag: 'glass-button', caption: 'Press it, then pull', params: use([...SHEET, 'stretch', 'radius'], { radius: 24, milk: 0.2, frost: 0.8, edge: 0.36, dispersion: 0.2 }).map((p) => (p.name === 'radius' ? { ...p, max: 24 } : p)), press: true, tint: '',
    options: [], attrs: {}, event: 'click', inner: 'Make a wave',
    act: (el, s) => { const r = el.getBoundingClientRect(); s.ripple(r.left + r.width / 2, r.top + r.height / 2, 30); },
  },
  menu: {
    title: 'Menu', icon: 'menu', tag: 'glass-menu', scale: 1, caption: 'Shape', params: use([...THICK, 'radius'], { milk: 1, frost: 18, edge: 0.13, dispersion: 0.05, radius: 34 }), press: 'open', options: [],
    before: `<glass-button id="shape">${thin('wave').replace('<svg', '<svg width="22"')}Shape</glass-button>`,
    attrs: { for: 'shape', value: 'flat', label: 'Shape' }, event: 'change', read: 'el.value',
    inner: [['flat', 'Flat'], ['wave', 'Wave'], ['bulge', 'Bulge'], ['pinch', 'Pinch'], ['twist', 'Twist']].map(([v, l]) => `\n  <button value="${v}">${thin(v)}${l}</button>`).join('') + '\n',
    act: (el, s) => s.form(el.value),
  },
  alert: {
    title: 'Alert', icon: 'alert', tag: 'glass-alert', scale: 1, caption: 'Press the button', params: use([...THICK, 'radius'], { milk: 1, frost: 18, edge: 0.13, dispersion: 0.05, radius: 38 }), press: 'open',
    options: [{ name: 'placement', label: 'Opens', choices: [['', 'From its button'], ['center', 'In the middle']] }],
    before: '<glass-button id="reset-all">Start over</glass-button>',
    attrs: { for: 'reset-all', heading: 'Start over?', message: 'The pattern becomes flat again.' }, event: 'change', read: 'el.value',
    inner: '\n  <button value="yes" data-role="destructive">Start over</button>\n  <button value="no" data-role="cancel">Cancel</button>\n',
    act: (el, s, setView) => { if (el.value === 'yes') { s.form('flat'); s.set({ angle: 0, cell: 48 }); setView('dots'); } },
  },
  sheet: {
    title: 'Sheet', icon: 'sheet', tag: 'glass-sheet', caption: '', params: use([...SHEET, 'radius'], { milk: 0.66, frost: 8, edge: 0.16, dispersion: 0.08, radius: 38 }), frame: true, scale: 1,
    options: [{ name: 'detents', label: 'Stops at', choices: [['', 'Half, full'], ['30% 60% 100%', 'Three'], ['50%', 'Half']] }],
    before: '<glass-button id="details">Pattern</glass-button>',
    attrs: { for: 'details', label: 'Pattern' }, local: { inline: '', open: '' }, event: null,
    inner: '\n  <h3>Pattern</h3>\n  <p>Pull the handle up. The gap to the edges closes and the glass turns milky.</p>\n  <glass-slider label="Spacing" value="50"></glass-slider>\n  <p>Fling it down to put it away.</p>\n',
    css: 'glass-sheet h3, glass-sheet p { margin: 0 0 12px; }',
  },
  search: {
    title: 'Search', icon: 'search', tag: 'glass-search', caption: 'Shape', params: use([...SHEET], { milk: 0.5, frost: 1.6, edge: 0.3, dispersion: 0.14 }), tint: '',
    options: [{ name: 'side', label: 'Button on the', choices: [['start', 'Left'], ['', 'Right']] }, { name: 'open', label: 'Always open', on: '' }],
    attrs: { label: 'Search shapes', placeholder: 'Wave, bulge, pinch, twist' }, event: 'input', read: 'el.value',
    act: (el, s) => s.find(el.value),
  },
  panel: {
    title: 'Panel', icon: 'panel', tag: 'glass-panel', caption: '', params: use([...SHEET, 'radius'], { milk: 0.38, frost: 1.6, edge: 0.28, dispersion: 0.18 }), tint: '',
    options: [{ name: 'content', label: 'Content', choices: [['search', 'Search'], ['toolbar', 'Tools'], ['card', 'Card']], local: true }],
    attrs: {}, event: null,
    contents: {
      search: `\n  <label class="search">${icon('search')}<input type="search" placeholder="Wave, bulge, pinch, twist" aria-label="Search shapes"></label>\n`,
      toolbar: `\n  <div class="tools">\n    <button aria-label="Wider">${icon('plus')}</button>\n    <button aria-label="Tighter">${icon('minus')}</button>\n    <button aria-label="Start spacing">${icon('maximize')}</button>\n  </div>\n`,
      card: '\n  <div class="card">\n    <strong>Refraction</strong>\n    <p>The pattern bends where the glass curves, and stays even where it is flat.</p>\n  </div>\n',
    },
    css: {
      search: `.search { display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 18px; }\n.search svg { width: 20px; height: 20px; }\n.search input { flex: 1; width: 100%; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }`,
      toolbar: `.tools { display: flex; padding: 4px; }\n.tools button { display: grid; place-items: center; width: 52px; height: 48px; border: 0; background: none; color: inherit; }\n.tools svg { width: 22px; height: 22px; }`,
      card: `.card { padding: 20px 24px; }\n.card p { margin: 4px 0 0; line-height: 1.4; }`,
    },
  },
};
