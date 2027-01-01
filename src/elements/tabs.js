import { LENS_ATTRS, pill } from './base.js';
import { PANEL_ATTRS } from './panel.js';
import { GlassPicker } from './picker.js';

const ATTRS = [...new Set([...PANEL_ATTRS, ...LENS_ATTRS, 'value', 'label'])];
const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';

/**
 * Tab bar. Proportions from a native iOS 27 capture (4.275 px per pt): bar 61 pt high, mark inset 4 pt and 16 pt wider
 * than its item, held lens 1.28 x higher, the bar inside the lens at 0.87 of its size, labels at full size.
 */
export class GlassTabbar extends GlassPicker {
  static observedAttributes = ATTRS;
  static roles = ['tablist', 'tab', 'aria-selected'];
  static look = { milk: 0.6, frost: 1.5, edge: 0.24, dispersion: 0.02, shade: 0.2, rimDark: 1.25 };
  static spec = { bleed: 8, lift: 1.28, inside: 0.87, magnify: 1.04, edge: 0.1, split: 0.1, veil: 0.2, shade: 0.3, light: 'rgba(20,40,70,.075)', dark: 'rgba(255,255,255,.13)', accent: true, heavy: 0 };
  constructor() {
    super(`:host{height:62px;max-width:420px;font:600 10px/12px ${FONT};letter-spacing:.01em}.c{padding:4px 12px}::slotted(button){flex-direction:column;gap:1px}`);
  }
  /** Small labels need a stronger blue than a track does. */
  get chosen() { return this.getAttribute('tint') || (this.dark ? '#5cb8ff' : '#0066d6'); }
}

/** Segmented control: the same lens on a plain rail. */
export class GlassSegmented extends GlassPicker {
  static observedAttributes = ATTRS;
  static roles = ['radiogroup', 'radio', 'aria-checked'];
  static spec = { bleed: 0, lift: 1.36, inside: 0.86, magnify: 1.05, edge: 0.13, split: 0.13, veil: 0.6, shade: 0.7, light: '#fff', dark: 'rgba(255,255,255,.34)', shadow: true, heavy: 600 };
  constructor() { super(`:host{height:36px;font:500 14px/1 ${FONT}}.bd{display:none}.c{padding:2px}`); }
  get chosen() { return this.dark ? '#fff' : '#000'; }
  paintSheet(ctx, g) {
    const bright = this.brightBehind(g);
    pill(ctx, 0, 0, g.w, g.h, bright === false ? (this.dark ? 'rgba(40,40,44,.62)' : 'rgba(238,238,242,.72)') : this.dark ? 'rgba(120,120,128,.28)' : 'rgba(120,120,128,.16)');
  }
}
