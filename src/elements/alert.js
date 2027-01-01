import { GlassPop, THICK } from './pop.js';

const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';

/**
 * Question with one to a few answers. There are two of them, as in the system:
 * out of its button (`for` or show(element)) it is a small sheet, 238 pt wide, with the answers on top of each other (WWDC25 284,
 * 14:40); without a button, or with placement="center", it is an alert in the middle, 300 pt wide, with two answers side by side
 * (Human Interface Guidelines, Alerts). Answers are capsules of 48 pt, 14 pt from the edge, so 24 + 14 = 38 is the corner.
 */
export class GlassAlert extends GlassPop {
  static observedAttributes = [...GlassPop.observedAttributes, 'heading', 'message'];
  static round = 38;
  static look = { material: THICK, milk: 1, frost: 18, edge: 0.13, dispersion: 0.05, shade: 0.5 };
  constructor() {
    super(`.c{width:238px;padding:22px 14px 14px;box-sizing:border-box;overflow:auto;font:500 16px/21px ${FONT}}
      h2{margin:0 10px;font:600 16px/21px ${FONT}}p{margin:0 10px}h2:empty,p:empty{display:none}h2:not(:empty)+p{margin-top:3px;font-weight:400;opacity:.75}
      .b{display:grid;grid-auto-columns:minmax(0,1fr);gap:8px;margin-top:17px}
      .mid{width:300px;font:400 17px/22px ${FONT}}.mid h2,.mid p{margin-left:8px;margin-right:8px}.mid h2{font:600 17px/22px ${FONT}}.mid h2:not(:empty)+p{margin-top:9px}.mid .b{margin-top:22px}.mid .b.two{grid-auto-flow:column}
      ::slotted(button){all:unset;box-sizing:border-box;min-height:48px;padding:8px 14px;border-radius:24px;display:grid;place-items:center;text-align:center;font:500 17px/22px ${FONT};background:rgba(120,120,128,.17);cursor:default;transition:background .15s}
      .night ::slotted(button){background:rgba(120,120,128,.3)}::slotted(button:hover){background:rgba(120,120,128,.25)}.night ::slotted(button:hover){background:rgba(120,120,128,.38)}::slotted(button:active),.night ::slotted(button:active){background:rgba(120,120,128,.48)}
      ::slotted(button[data-role="destructive"]){color:var(--glass-danger,var(--glass-red))}
      ::slotted(button[data-role="primary"]),.night ::slotted(button[data-role="primary"]){background:#0088ff;color:#fff;font-weight:600}.night ::slotted(button[data-role="primary"]){background:#0091ff}::slotted(button[data-role="primary"]:active){filter:brightness(.85)}
      .mid .two ::slotted(button[data-role="cancel"]){order:-1}.b:not(.two) ::slotted(button[data-role="cancel"]){order:1}
      @media (prefers-contrast:more){::slotted(button[data-role="primary"]){background:#0058b0!important}}
      ::slotted(button:focus-visible){outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 60%,transparent);outline-offset:2px}`,
    `<h2 id="h"></h2><p id="m"></p><div class="b"><slot></slot></div>`);
    this.h = this.root.querySelector('h2'); this.m = this.root.querySelector('p'); this.value = '';
    this.box.setAttribute('aria-labelledby', 'h'); this.box.setAttribute('aria-describedby', 'm'); this.box.setAttribute('role', 'alertdialog');
    this.root.querySelector('slot').addEventListener('slotchange', () => { const l = this.items; for (const b of l) b.type = 'button'; this.root.querySelector('.b').classList.toggle('two', l.length === 2 && l.every((b) => b.textContent.trim().length < 14)); if (this.shown) this._arrange(); });
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (!b || b.parentElement !== this || !this.shown) return; this.value = b.value; this.emit('change'); this.close(); });
  }
  get items() { return [...this.children].filter((b) => b.tagName === 'BUTTON'); }
  attributeChangedCallback(name, old, now) { if (this.h) { this.h.textContent = this.getAttribute('heading') || ''; this.m.textContent = this.getAttribute('message') || ''; } super.attributeChangedCallback(name, old, now); }
  _form(middle) { this.c.classList.toggle('mid', middle); this.c.classList.toggle('night', this.dark); }
  /** Like the system: the harmless answer has the focus. */
  _focus() { const l = this.items; (l.find((b) => b.dataset.role !== 'destructive') || this.c).focus({ preventScroll: true }); }
}
