import { GlassSlider } from './elements/slider.js';
import { GlassSwitch } from './elements/switch.js';
import { GlassButton, GlassPanel } from './elements/panel.js';
import { GlassMenu } from './elements/menu.js';
import { GlassAlert } from './elements/alert.js';
import { GlassSheet } from './elements/sheet.js';
import { GlassSearch } from './elements/search.js';
import { GlassSegmented, GlassTabbar } from './elements/tabs.js';

const elements = { 'glass-slider': GlassSlider, 'glass-switch': GlassSwitch, 'glass-segmented': GlassSegmented, 'glass-tabbar': GlassTabbar, 'glass-button': GlassButton, 'glass-panel': GlassPanel, 'glass-menu': GlassMenu, 'glass-alert': GlassAlert, 'glass-sheet': GlassSheet, 'glass-search': GlassSearch };
for (const [name, el] of Object.entries(elements)) if (!customElements.get(name)) customElements.define(name, el);

/** 0: full quality, 1 and 2: glass in motion is simplified because frames came late. Glass at rest is always drawn in full. */
export { quality } from './engine/loop.js';
export { GlassSlider, GlassSwitch, GlassSegmented, GlassTabbar, GlassButton, GlassPanel, GlassMenu, GlassAlert, GlassSheet, GlassSearch };
