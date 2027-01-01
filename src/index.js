import { GlassSlider } from './elements/slider.js';
import { GlassSwitch } from './elements/switch.js';
import { GlassButton, GlassPanel } from './elements/panel.js';
import { GlassSegmented, GlassTabbar } from './elements/tabs.js';

const elements = { 'glass-slider': GlassSlider, 'glass-switch': GlassSwitch, 'glass-segmented': GlassSegmented, 'glass-tabbar': GlassTabbar, 'glass-button': GlassButton, 'glass-panel': GlassPanel };
for (const [name, el] of Object.entries(elements)) if (!customElements.get(name)) customElements.define(name, el);

/** 0: full quality, 1 and 2: glass in motion is simplified because frames came late. Glass at rest is always drawn in full. */
export { quality } from './engine/loop.js';
export { GlassSlider, GlassSwitch, GlassSegmented, GlassTabbar, GlassButton, GlassPanel };
