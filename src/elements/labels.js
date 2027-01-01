// Turns the buttons inside a bar into pictures, so a lens can bend and colour them. The buttons themselves stay in the
// page, invisible but real: focusable, readable by screen readers, clickable.
// Layout is read once and kept; a moving lens only copies finished pictures.

const icons = new Map();
export function icon(svg, colour, w, h, ready) {
  const key = `${colour}|${w}x${h}|${svg.outerHTML}`;
  let img = icons.get(key);
  if (!img) {
    const n = svg.cloneNode(true);
    n.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); n.setAttribute('width', w); n.setAttribute('height', h); n.style.cssText = `color:${colour}`;
    img = new Image(); img.src = `data:image/svg+xml,${encodeURIComponent(n.outerHTML)}`;
    icons.set(key, img);
  }
  if (!img.complete) img.addEventListener('load', ready, { once: true });
  return img;
}

export class Labels {
  constructor(host, changed) {
    this.host = host; this.changed = changed; this.pictures = new Map(); this.items = null; this.version = 0;
    this.watch = new MutationObserver(() => this.reset());
    document.fonts?.addEventListener('loadingdone', () => this.reset());
  }
  connect() { this.watch.observe(this.host, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'd', 'data-badge', 'width', 'height'] }); }
  disconnect() { this.watch.disconnect(); }
  reset() { this.items = null; this.drop(); }
  drop() { this.version++; this.pictures.clear(); this.changed(); }

  /** Where every word and icon sits, in the bar's own px whatever transform it wears. */
  measure(box) {
    const o = box.getBoundingClientRect(), kx = o.width / box.offsetWidth || 1, ky = o.height / box.offsetHeight || 1;
    const at = (r) => ({ x: (r.left - o.left) / kx, y: (r.top - o.top) / ky, w: r.width / kx, h: r.height / ky });
    this.items = [...this.host.children].filter((n) => n.tagName === 'BUTTON').map((b) => {
      const parts = [], walk = (n) => {
        if (n.nodeType === 3 && n.data.trim()) {
          const range = document.createRange(); range.selectNodeContents(n);
          const s = getComputedStyle(n.parentElement);
          parts.push({ text: n.data.trim(), ...at(range.getBoundingClientRect()), style: s.fontStyle, weight: +s.fontWeight, size: s.fontSize, family: s.fontFamily, spacing: s.letterSpacing === 'normal' ? '0px' : s.letterSpacing });
        } else if (n.nodeName.toLowerCase() === 'svg') parts.push({ svg: n, ...at(n.getBoundingClientRect()) });
        else n.childNodes?.forEach(walk);
      };
      b.childNodes.forEach(walk);
      return { ...at(b.getBoundingClientRect()), value: b.value, badge: b.dataset.badge, parts };
    });
    return this.items;
  }

  /** All labels in one colour as a canvas the size of the control's own. `heavy`: weight of the chosen label. */
  picture(g, colour, heavy = 0) {
    const key = `${colour}|${heavy}|${g.W}x${g.H}|${g.dpr}`;
    let c = this.pictures.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = g.W; c.height = g.H;
    const ctx = c.getContext('2d'); ctx.setTransform(g.dpr, 0, 0, g.dpr, g.px * g.dpr, g.py * g.dpr);
    let whole = true;
    for (const it of this.items) {
      for (const p of it.parts) {
        if (p.svg) {
          const img = icon(p.svg, colour, Math.ceil(p.w * g.dpr), Math.ceil(p.h * g.dpr), () => this.drop());
          if (img.complete && img.naturalWidth) ctx.drawImage(img, p.x, p.y, p.w, p.h); else whole = false;
        } else {
          ctx.font = `${p.style} ${Math.max(heavy, p.weight)} ${p.size} ${p.family}`;
          if ('letterSpacing' in ctx) ctx.letterSpacing = p.spacing;
          const m = ctx.measureText(p.text), a = m.fontBoundingBoxAscent;
          ctx.fillStyle = colour; ctx.textAlign = 'center';
          ctx.fillText(p.text, p.x + p.w / 2, p.y + (p.h - a - m.fontBoundingBoxDescent) / 2 + a);
        }
      }
      if (it.badge != null) this.badge(ctx, it);
    }
    if (whole) { if (this.pictures.size > 3) this.pictures.delete(this.pictures.keys().next().value); this.pictures.set(key, c); }
    return c;
  }
  /** data-badge="3" is a counter, data-badge="" a dot. */
  badge(ctx, it) {
    const i = it.parts.find((p) => p.svg) || it.parts[0]; if (!i) return;
    ctx.font = '600 11px -apple-system,BlinkMacSystemFont,"SF Pro Text",Roboto,"Helvetica Neue",Arial,sans-serif';
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const w = it.badge ? Math.max(17, ctx.measureText(it.badge).width + 9) : 9, h = it.badge ? 17 : 9, x = i.x + i.w - (it.badge ? 8 : 4), y = i.y - (it.badge ? 5 : 1);
    ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.roundRect(x, y, w, h, h / 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; if (it.badge) ctx.fillText(it.badge, x + w / 2, y + 12.6);
  }
}
