import { GlassPop } from './pop.js';

const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';

/** Menu: children are <button value="…"> with an icon and words, <hr> between groups, <small> for a heading. */
export class GlassMenu extends GlassPop {
  static observedAttributes = [...GlassPop.observedAttributes, 'value'];
  static menu = true;
  static round = 30;
  static look = { milk: 0.8, frost: 9, coat: 0.42, edge: 0.15, dispersion: 0.08, shade: 0.35, rimDark: 1.4 };
  constructor() {
    super(`.c{min-width:220px;padding:8px;box-sizing:border-box;overflow:hidden auto;scrollbar-width:none;font:400 17px/22px ${FONT};-webkit-user-select:none;user-select:none;touch-action:none}
      .hl{position:absolute;left:8px;right:8px;top:0;height:44px;border-radius:22px;background:rgba(120,120,128,.18);opacity:0;transition:opacity .12s}
      ::slotted(button){all:unset;position:relative;box-sizing:border-box;display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:8px 18px 8px 14px;cursor:default}
      ::slotted(button[disabled]){opacity:.35}::slotted(button[data-role="destructive"]){color:var(--glass-danger,var(--glass-red))}
      ::slotted(button[aria-checked])::before{content:"";width:16px;flex:none;font-weight:600}::slotted(button[aria-checked="true"])::before{content:"\\2713"}
      ::slotted(hr){height:1px;border:0;margin:6px 14px;background:rgba(120,120,128,.28)}::slotted(small){display:block;padding:8px 14px 4px;font-size:13px;line-height:18px;opacity:.62}`,
    '<div class="hl"></div><slot></slot>');
    this.c.setAttribute('role', 'menu'); this.hl = this.root.querySelector('.hl'); this.at = null;
    this.root.querySelector('slot').addEventListener('slotchange', () => { this._sync(); if (this.shown) this._arrange(); });
    this.addEventListener('pointermove', (e) => { if (this.shown) this._mark(this._under(e)); });
    this.addEventListener('pointerleave', () => this._mark(null));
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (b && this.shown && !this._opening()) this._choose(b); });
    // the finger that opened the menu may slide on to an item and let go there
    this._slide = (e) => { if (this.pointer !== e.pointerId || !this.shown) return; const b = this._under(e); if (e.type === 'pointermove') { if (Math.hypot(e.clientX - this.from[0], e.clientY - this.from[1]) > 10) this.slid = true; if (this.slid) this._mark(b); } else { this.pointer = null; this.upAt = performance.now(); if (this.slid && b && e.type === 'pointerup') this._choose(b); } };
    this.c.addEventListener('keydown', (e) => this._key(e));
  }
  connectedCallback() { super.connectedCallback(); for (const t of ['pointermove', 'pointerup', 'pointercancel']) addEventListener(t, this._slide); this._sync(); }
  disconnectedCallback() { for (const t of ['pointermove', 'pointerup', 'pointercancel']) removeEventListener(t, this._slide); super.disconnectedCallback(); }
  attributeChangedCallback(name, old, now) { if (name === 'value') this._sync(); super.attributeChangedCallback(name, old, now); }
  _fromSource(e) {
    const was = this.shown; super._fromSource(e);
    if (!was && this.shown && e.type === 'pointerdown') { this.pointer = e.pointerId; this.from = [e.clientX, e.clientY]; this.slid = false; if (e.target.hasPointerCapture?.(e.pointerId)) e.target.releasePointerCapture(e.pointerId); }
  }
  /** The tap that opened the menu ends with a click, and on a touch screen that click lands on the item now under the finger. */
  _opening() { return this.pointer != null || performance.now() - (this.upAt ?? -1e9) < 120; }
  get items() { return [...this.children].filter((n) => n.tagName === 'BUTTON' && !n.disabled); }
  /** With a `value` attribute the menu is a choice and ticks the current item. */
  get value() { return this.getAttribute('value') ?? this._value ?? ''; }
  set value(v) { if (this.hasAttribute('value')) this.setAttribute('value', v); else this._value = String(v ?? ''); }
  _sync() {
    if (!this.c) return;
    const choice = this.hasAttribute('value'); this.c.setAttribute('aria-label', this.getAttribute('label') || 'Menu');
    for (const b of this.children) {
      if (b.tagName === 'HR') b.setAttribute('role', 'separator'); if (b.tagName !== 'BUTTON') continue;
      b.type = 'button'; b.tabIndex = -1; b.setAttribute('role', choice ? 'menuitemradio' : 'menuitem');
      if (choice) b.setAttribute('aria-checked', String(b.value === this.value)); else b.removeAttribute('aria-checked');
      for (const s of b.querySelectorAll('svg:not([width])')) { s.setAttribute('width', 22); s.setAttribute('height', 22); }
    }
  }
  _under(e) { return this.items.find((b) => { const r = b.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY < r.bottom; }) || null; }
  _mark(b) {
    if (b === this.at) return; this.at = b;
    if (b) { const r = b.getBoundingClientRect(), c = this.c.getBoundingClientRect(), k = c.width / this.c.offsetWidth || 1; Object.assign(this.hl.style, { top: `${(r.top - c.top) / k + this.c.scrollTop}px`, height: `${b.offsetHeight}px` }); }
    this.hl.style.opacity = b ? '1' : '0';
  }
  _choose(b) { if (!this.shown || b.disabled) return; this.value = b.value; this._mark(null); this.emit('change'); this.close(); }
  _focus() { const l = this.items, b = l.find((i) => i.getAttribute('aria-checked') === 'true') || l[0]; b?.focus({ preventScroll: true }); this._mark(b || null); }
  _key(e) {
    const l = this.items, i = l.indexOf(document.activeElement), go = (n) => { const b = l[(n + l.length) % l.length]; if (b) { b.focus(); this._mark(b); } };
    if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i < 0 ? -1 : i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(-1);
    else if (e.key === 'Escape') this.close(); else if (e.key === 'Tab') { this.close(); return; }
    else if (e.key.length === 1 && /\S/.test(e.key)) { const n = [...l.slice(i + 1), ...l.slice(0, i + 1)].find((b) => b.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase())); if (n) go(l.indexOf(n)); return; } else return;
    e.preventDefault(); e.stopPropagation();
  }
}
