import { GlassSlider } from './elements/slider.js';
import { GlassSwitch } from './elements/switch.js';
import { GlassButton, GlassPanel } from './elements/panel.js';
import { GlassSegmented, GlassTabbar } from './elements/tabs.js';

const elements = { 'glass-slider': GlassSlider, 'glass-switch': GlassSwitch, 'glass-segmented': GlassSegmented, 'glass-tabbar': GlassTabbar, 'glass-button': GlassButton, 'glass-panel': GlassPanel };
for (const [name, el] of Object.entries(elements)) if (!customElements.get(name)) customElements.define(name, el);

export { GlassSlider, GlassSwitch, GlassSegmented, GlassTabbar, GlassButton, GlassPanel };
