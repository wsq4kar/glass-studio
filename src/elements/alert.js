import { GlassPop } from './pop.js';

const FONT = '-apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';

/** Question with one to a few answers. Out of its button when `for` or show(element) names one, otherwise in the middle. */
export class GlassAlert extends GlassPop {
  static observedAttributes = [...GlassPop.observedAttributes, 'heading', 'message'];
  static round = 34;
  static look = { milk: 0.84, frost: 9, coat: 0.5, edge: 0.15, dispersion: 0.08, shade: 0.3, rimDark: 1.4 };
  constructor() {
    super(`.c{width:300px;padding:22px 16px 16px;box-sizing:border-box;overflow:auto;font:400 15px/20px ${FONT}}
      h2{margin:0 8px;font:600 17px/22px ${FONT}}p{margin:4px 8px 0;opacity:.78}h2:empty,p:empty{display:none}
      .b{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:8px;margin-top:18px}.b.tall{grid-auto-flow:row}
      ::slotted(button){all:unset;box-sizing:border-box;min-height:48px;padding:8px 14px;border-radius:24px;text-align:center;font:500 17px/22px ${FONT};background:rgba(120,120,128,.18);cursor:default;transition:background .15s,transform .2s}
      ::slotted(button:hover){background:rgba(120,120,128,.26)}::slotted(button:active){background:rgba(120,120,128,.36);transform:scale(.97)}
      ::slotted(button[data-role="destructive"]){color:var(--glass-danger,var(--glass-red))}::slotted(button[data-role="primary"]){background:#0071e3;color:#fff;font-weight:600}
      ::slotted(button:focus-visible){outline:3px solid color-mix(in srgb,var(--glass-focus,#0088ff) 60%,transparent);outline-offset:2px}`,
    `<h2 id="h"></h2><p id="m"></p><div class="b"><slot></slot></div>`);
    this.h = this.root.querySelector('h2'); this.m = this.root.querySelector('p'); this.value = '';
    this.box.setAttribute('aria-labelledby', 'h'); this.box.setAttribute('aria-describedby', 'm'); this.box.setAttribute('role', 'alertdialog');
    this.root.querySelector('slot').addEventListener('slotchange', () => { const l = this.items; for (const b of l) b.type = 'button'; this.root.querySelector('.b').classList.toggle('tall', l.length > 2 || l.some((b) => b.textContent.trim().length > 14)); if (this.shown) this._arrange(); });
    this.addEventListener('click', (e) => { const b = e.target.closest?.('button'); if (!b || b.parentElement !== this || !this.shown) return; this.value = b.value; this.emit('change'); this.close(); });
  }
  get items() { return [...this.children].filter((b) => b.tagName === 'BUTTON'); }
  attributeChangedCallback(name, old, now) { if (this.h) { this.h.textContent = this.getAttribute('heading') || ''; this.m.textContent = this.getAttribute('message') || ''; } super.attributeChangedCallback(name, old, now); }
  /** Like the system: the harmless answer has the focus. */
  _focus() { const l = this.items; (l.find((b) => b.dataset.role !== 'destructive') || this.c).focus({ preventScroll: true }); }
}
