// What the studio can show: markup, the settings that make sense for each control, and what it does to the scene.
import { icon } from './icons.js';

const P = {
  refraction: ['Refraction', 0, 1.8, 1, 0.01], edge: ['Edge width', 0.05, 0.5, 0.21, 0.01], dispersion: ['Colour split', 0, 0.6, 0.12, 0.01],
  magnify: ['Magnification', 0.8, 1.5, 1, 0.01], frost: ['Frost', 0, 12, 0, 0.1], milk: ['Milk', 0, 1, 0.3, 0.01], highlight: ['Rim light', 0, 2, 1, 0.01], shade: ['Inner shade', 0, 2.5, 1, 0.01],
  glow: ['Colour glow', 0, 3, 1, 0.05], lift: ['Press size', 1, 2.2, 1.55, 0.01], stretch: ['Stretch', 0, 2, 1, 0.01], shadow: ['Shadow', 0, 3, 1, 0.05], radius: ['Corner radius', 0, 60, 32, 1],
};
const use = (names, over = {}) => names.map((n) => { const [label, min, max, def, step] = P[n]; return { name: n, label, min, max, def: over[n] ?? def, step }; });
const LENS = ['refraction', 'edge', 'dispersion', 'magnify', 'lift', 'stretch', 'highlight', 'shade', 'glow'];
const SHEET = ['refraction', 'edge', 'dispersion', 'milk', 'frost', 'highlight', 'shade', 'shadow'];

export const CATALOG = {
  slider: {
    title: 'Slider', icon: 'sliders-horizontal', tag: 'glass-slider', caption: 'Spacing', params: use(LENS), press: true, tint: '#0088ff',
    options: [
      { name: 'ticks', label: 'Marks', choices: [['', 'None'], ['3', '3'], ['5', '5'], ['9', '9']] },
      { name: 'neutral', label: 'Fill from the middle', on: '50' }, { name: 'thumbless', label: 'No thumb', on: '' },
    ],
    attrs: { min: '0', max: '100', value: '50', label: 'Spacing' }, event: 'input', read: 'el.value',
    act: (el, s) => s.set({ cell: 24 + el.value * 0.48 }), readout: (el) => Math.round(el.value),
  },
  switch: {
    title: 'Switch', icon: 'toggle-right', tag: 'glass-switch', caption: 'Grid lines', params: use(LENS, { edge: 0.17, dispersion: 0.04, lift: 1.5 }), press: true, tint: '#34c759', scale: 1.5, options: [],
    attrs: { label: 'Grid lines' }, event: 'change', read: 'el.checked', act: (el, s, setView) => setView(el.checked ? 'grid' : 'dots'),
  },
  segments: {
    title: 'Segments', icon: 'columns-3', tag: 'glass-segmented', caption: 'Angle', params: use(LENS.filter((n) => n !== 'glow'), { edge: 0.13, magnify: 1.08, lift: 1.32 }), press: true, options: [],
    attrs: { value: '0', label: 'Angle' }, event: 'change', read: 'el.value',
    inner: '\n  <button value="0">0°</button>\n  <button value="30">30°</button>\n  <button value="45">45°</button>\n',
    act: (el, s) => s.set({ angle: +el.value }),
  },
  tabs: {
    title: 'Tab bar', icon: 'panel-bottom', tag: 'glass-tabbar', caption: 'Shape', params: use([...LENS, 'frost'], { edge: 0.13, magnify: 1.08, lift: 1.22, frost: 3 }), press: true, tint: '#0088ff', options: [],
    attrs: { value: 'flat', label: 'Shape' }, event: 'change', read: 'el.value',
    inner: [['flat', 'grid-3x3', 'Flat'], ['wave', 'waves', 'Wave'], ['bulge', 'aperture', 'Bulge'], ['pinch', 'shrink', 'Pinch'], ['twist', 'tornado', 'Twist']].map(([v, i, l]) => `\n  <button value="${v}">${icon(i)}${l}</button>`).join('') + '\n',
    act: (el, s) => s.form(el.value),
  },
  button: {
    title: 'Button', icon: 'rectangle-horizontal', tag: 'glass-button', caption: 'Press it, then pull', params: use([...SHEET, 'stretch', 'radius'], { radius: 24, milk: 0.2, frost: 0.8, edge: 0.36, dispersion: 0.2 }).map((p) => (p.name === 'radius' ? { ...p, max: 24 } : p)), press: true, tint: '',
    options: [], attrs: {}, event: 'click', inner: 'Make a wave',
    act: (el, s) => { const r = el.getBoundingClientRect(); s.ripple(r.left + r.width / 2, r.top + r.height / 2, 30); },
  },
  panel: {
    title: 'Panel', icon: 'credit-card', tag: 'glass-panel', caption: '', params: use([...SHEET, 'radius'], { milk: 0.38, frost: 1.6, edge: 0.28, dispersion: 0.18 }), tint: '',
    options: [{ name: 'content', label: 'Content', choices: [['search', 'Search'], ['toolbar', 'Tools'], ['card', 'Card']], local: true }],
    attrs: {}, event: null,
    contents: {
      search: `\n  <label class="search">${icon('search')}<input type="search" placeholder="Wave, bulge, pinch, twist" aria-label="Search shapes"></label>\n`,
      toolbar: `\n  <div class="tools">\n    <button aria-label="Wider">${icon('plus')}</button>\n    <button aria-label="Tighter">${icon('minus')}</button>\n    <button aria-label="Start spacing">${icon('maximize')}</button>\n  </div>\n`,
      card: '\n  <div class="card">\n    <strong>Refraction</strong>\n    <p>The pattern bends where the glass curves, and stays even where it is flat.</p>\n  </div>\n',
    },
    css: {
      search: `.search { display: flex; align-items: center; gap: 10px; height: 52px; padding: 0 18px; }\n.search svg { width: 20px; height: 20px; }\n.search input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; color: inherit; font: inherit; }`,
      toolbar: `.tools { display: flex; padding: 4px; }\n.tools button { display: grid; place-items: center; width: 52px; height: 48px; border: 0; background: none; color: inherit; }\n.tools svg { width: 22px; height: 22px; }`,
      card: `.card { padding: 20px 24px; }\n.card p { margin: 4px 0 0; line-height: 1.4; }`,
    },
  },
};
