export const VERSION = '0.4.1';
export const CDN = `https://cdn.jsdelivr.net/gh/wsq4kar/glass-studio@${VERSION}/dist/glass-studio.js`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const attrs = (list) => list.map(([k, v]) => (v === '' ? ` ${k}` : ` ${k}="${esc(v)}"`)).join('');
const camel = (s) => s.replace(/(stroke)-(\w)(\w+)/g, (_, a, b, c) => a + b.toUpperCase() + c);

function tag(item, list, inner) { return `${item.before ? `${item.before}\n\n` : ''}<${item.tag}${attrs(list)}>${inner}</${item.tag}>`; }

/** Each format returns text that works when pasted as is. `list` holds only the settings that differ from the defaults. */
export function html(item, list, inner, css) {
  const js = item.event ? `\n\n<script type="module">\n  const el = document.querySelector('${item.tag}');\n  el.addEventListener('${item.event}', () => console.log(${item.read || "'pressed'"}));\n</script>` : '';
  return `<script type="module" src="${CDN}"></script>\n${css ? `\n<style>\n${css}\n</style>\n` : ''}\n${tag(item, list, inner)}${js}`;
}
export function react(item, list, inner, css) {
  const name = item.tag.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  const jsx = camel(inner).replace(/<input([^>]*?)>/g, '<input$1 />').replace(/class="/g, 'className="');
  const kids = jsx.trim() ? (jsx.includes('\n') ? `\n${jsx.trim().split('\n').map((l) => `      ${l.replace(/^ {2}/, '')}`).join('\n')}\n    ` : jsx) : '';
  const hook = item.event ? `\n  const ref = useRef(null);\n\n  useEffect(() => {\n    import('glass-studio');\n    const el = ref.current;\n    const send = () => ${item.read ? `onChange?.(${item.read})` : 'onPress?.()'};\n    el.addEventListener('${item.event}', send);\n    return () => el.removeEventListener('${item.event}', send);\n  }, [${item.read ? 'onChange' : 'onPress'}]);\n` : `\n  useEffect(() => { import('glass-studio'); }, []);\n`;
  const one = `<${item.tag}${item.event ? ' ref={ref}' : ''}${attrs(list)}>${kids}</${item.tag}>`;
  const body = item.before ? `<>\n      ${camel(item.before)}\n      ${one.replace(/\n/g, '\n  ')}\n    </>` : one;
  return `// npm install github:wsq4kar/glass-studio\nimport { useEffect${item.event ? ', useRef' : ''} } from 'react';\n\nexport function ${name}(${item.event ? `{ ${item.read ? 'onChange' : 'onPress'} }` : ''}) {${hook}\n  return (\n    ${body}\n  );\n}${css ? `\n\n/* CSS\n${css}\n*/` : ''}`;
}
export function single(item, list, inner, css, engine) {
  return html(item, list, inner, css).replace(`<script type="module" src="${CDN}"></script>`, () => `<script type="module">\n${engine.replace(/<\/script/gi, '<\\/script')}</script>`);
}

/** Small highlighter for the three formats. Attributes carry their name so a changed one can light up. */
export function paint(code) {
  const h = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return code.split('\n').map((line) => {
    let out = '', rest = line, m;
    const rules = [[/^\s+/, null], [/^(\/\/.*|\/\*.*|\*\/)$/, 'c'], [/^<\/?[\w-]*|^\/?>/, 't'], [/^([\w-]+)=("[^"]*"|\{[^}]*\})/, 'a'], [/^'[^']*'|^"[^"]*"/, 's'], [/^(import|from|export|function|return|const)\b/, 'k'], [/^[\w-]+/, null], [/^./, null]];
    while (rest) for (const [re, cls] of rules) if ((m = re.exec(rest)) && m.index === 0) {
      out += cls === 'a' ? `<span class="a" data-a="${m[1]}">${m[1]}=<span class="s">${h(m[2])}</span></span>` : cls ? `<span class="${cls}">${h(m[0])}</span>` : h(m[0]);
      rest = rest.slice(m[0].length); break;
    }
    return `<span class="l">${out || ' '}</span>`;
  }).join('');
}
