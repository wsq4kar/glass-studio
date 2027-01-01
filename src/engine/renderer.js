// Two WebGL2 contexts for the whole page: a small one for lenses and a wide one for bars and panels. Each control asks for
// its glass and copies it into its own 2D canvas, so the number of controls is not limited by the browser's cap on
// contexts. Two, because some browsers copy the whole drawing buffer: a thumb should not pay for the size of a panel.
//
// The expensive thing, above all in Safari, is moving pixels between a 2D canvas and WebGL. So textures are kept with a
// version and sent again only when their content changed, and only the piece that is needed.
import FRAG from './glass.frag.glsl';

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

const SMALL = [720, 560], pool = {};
const UNITS = ['u_page', 'u_sheet', 'u_marks'];

function create(kind) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false });
  if (!gl) return { ok: false };
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram(), vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(prog, i).name;
    u[name] = gl.getUniformLocation(prog, name);
  }
  UNITS.forEach((n, i) => gl.uniform1i(u[n], i));
  gl.bindVertexArray(gl.createVertexArray());
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const r = { ok: true, canvas, gl, u, textures: new Map() };
  const blank = gl.createTexture(); UNITS.forEach((_, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, blank); });
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  r.blank = blank;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); r.ok = false; delete pool[kind]; sprites.clear(); dispatchEvent(new Event('glass-context')); }, { once: true });
  return r;
}
function renderer(w, h) {
  const kind = w <= SMALL[0] && h <= SMALL[1] ? 'small' : 'wide';
  if (!pool[kind]) { try { pool[kind] = create(kind); } catch (e) { console.error('[glass-studio]', e); pool[kind] = { ok: false }; } }
  return pool[kind];
}
export const supported = () => renderer(1, 1).ok;

// ---- textures ------------------------------------------------------------------------------------------
let owners = 0;
const idOf = (owner) => (owner._glassId ??= ++owners);
/** The texture `slot` of a control; `make(entry)` returns what to upload when `version` is not the one already there. */
function texture(r, unit, owner, slot, version, make) {
  const { gl, textures } = r, key = `${idOf(owner)}/${slot}`;
  let e = textures.get(key);
  gl.activeTexture(gl.TEXTURE0 + unit);
  if (e) { textures.delete(key); textures.set(key, e); gl.bindTexture(gl.TEXTURE_2D, e.tex); if (e.version === version) return e; } else {
    e = { tex: gl.createTexture(), w: 0, h: 0 }; textures.set(key, e); gl.bindTexture(gl.TEXTURE_2D, e.tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (textures.size > 28) { const [old, o] = textures.entries().next().value; gl.deleteTexture(o.tex); textures.delete(old); }
  }
  const src = make(e);
  if (!src) return e;
  if (e.w === src.width && e.h === src.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
  else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); e.w = src.width; e.h = src.height; }
  gl.generateMipmap(gl.TEXTURE_2D);
  e.version = version;
  return e;
}
/** Give back what a removed control left on the GPU. */
export function release(owner) {
  if (!owner._glassId) return;
  for (const r of Object.values(pool)) if (r.ok) for (const [k, e] of r.textures) if (k.startsWith(`${owner._glassId}/`)) { r.gl.deleteTexture(e.tex); r.textures.delete(k); }
}

// ---- scratch canvases, shared by all controls ------------------------------------------------------------
const scratches = new Map();
/** A cleared 2D canvas of at least w x h. cpu: kept in memory, cheap to send to WebGL when it is painted from shapes. */
export function scratch(w, h, cpu = false) {
  const W = Math.ceil(w / 32) * 32, H = Math.ceil(h / 32) * 32, key = `${W}x${H}${cpu}`;
  let c = scratches.get(key);
  if (c) scratches.delete(key); else {
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; c = canvas.getContext('2d', cpu ? { willReadFrequently: true } : undefined);
    if (scratches.size > 9) scratches.delete(scratches.keys().next().value);
  }
  scratches.set(key, c);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, W, H);
  return c;
}

// ---- optics ----------------------------------------------------------------------------------------------
/** Amplitude that keeps the bent image from folding over itself (see bezelScale in apple-design-skill). */
const foldCache = new Map();
export function foldGuard([ior, tau, gap, pw], magnify) {
  const key = `${ior}|${tau}|${gap}|${pw}|${magnify}`;
  if (foldCache.has(key)) return foldCache.get(key);
  const f = (x) => bezelShift(x, ior, tau, gap, pw);
  let worst = 0;
  for (let i = 1; i <= 400; i++) worst = Math.max(worst, -(f(i / 400) - f((i - 1) / 400)) * 400);
  const s = Math.min(1, (1 / magnify + 0.7) / worst);
  if (foldCache.size > 200) foldCache.clear();
  foldCache.set(key, s);
  return s;
}
export function bezelShift(x, ior, tau, gap, pw) {
  if (x >= 1) return 0;
  const g = tau * pw * (1 - x) ** (pw - 1), nz = 1 / Math.sqrt(1 + g * g), nxy = g * nz, eta = 1 / ior;
  const f = eta * nz - Math.sqrt(Math.max(1 - eta * eta * (1 - nz * nz), 0));
  return (gap + tau * (1 - (1 - x) ** pw)) * (-(f * nxy) / Math.max(eta - f * nz, 1e-3));
}
export const OPTICS = [1.5, 1.2, 2.5, 4];       // ior, bezel height, air gap, profile power

/** Distance from a corner's centre to the silhouette, in radii: the JS twin of transition() in the shader (Glass HQ, MIT). */
function corner(s, psi) {
  const pa = Math.PI / 2 - (Math.PI / 4) * s, span = Math.PI / 2 + Math.atan(s) - pa;
  if (s < 1e-3 || psi <= pa) return 1;
  const u = Math.min(1, (psi - pa) / span), v = 1 - u, root = Math.sqrt(1 + s * s), s2 = s * s, bump = u * u * v * v;
  const k1 = s2 * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s))), k2 = s2 * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  return 2 * u ** 3 - 3 * u * u + 1 + (3 * u * u - 2 * u ** 3) * root + (u ** 3 - u * u) * s * root * span + k1 * bump + k2 * bump * u;
}
/** The silhouette of a shape as a Path2D, in the same units as `o`. */
export function outline({ cx, cy, w, h, radius = 1e4 }) {
  const hx = w / 2, hy = h / 2, r = Math.min(radius, hx, hy), path = new Path2D();
  if (r < 0.5) { path.rect(cx - hx, cy - hy, w, h); return path; }
  const top = Math.min(0.8125, Math.max(0, hx / r - 1)), side = Math.min(0.8125, Math.max(0, hy / r - 1)), from = -Math.atan(side), to = Math.PI / 2 + Math.atan(top), N = 18, pts = [];
  for (let i = 0; i <= N; i++) { const a = from + ((to - from) * i) / N, d = r * (a > Math.PI / 4 ? corner(top, a) : corner(side, Math.PI / 2 - a)); pts.push([hx - r + Math.cos(a) * d, hy - r + Math.sin(a) * d]); }
  let first = true;
  for (const [sx, sy, back] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 0], [1, -1, 1]]) for (let i = 0; i <= N; i++) {
    const [x, y] = pts[back ? N - i : i];
    if (first) path.moveTo(cx + sx * x, cy + sy * y); else path.lineTo(cx + sx * x, cy + sy * y);
    first = false;
  }
  path.closePath();
  return path;
}

// ---- drawing ---------------------------------------------------------------------------------------------
const sprites = new Map();                       // finished resting thumbs: all sliders on a page share one picture
const NONE = [0, 0, 0, 0], pre = ([r, g, b, a]) => [r * a, g * a, b * a, a];

/**
 * Draw one glass shape on a control's canvas. `g` is the control's frame (see GlassElement.frame), lengths in `o` are CSS px
 * from the control's top left corner. What the glass shows: `page` (see Page), `sheet` and `marks` ({ owner, slot, version,
 * canvas, scale }), `track` ({ rail, railColour, fill, fillColour, ticks, tickColour }).
 * `o.punch` first erases what the canvas already holds under the shape. Returns null when the page may not be read.
 */
export function drawGlass(ctx, g, o) {
  const dpr = g.dpr, still = o.white >= 0.999, S = Math.min(o.w, o.h), sh = o.shadow ?? { y: 1, blur: 3, alpha: 0.08, line: 0.2 };
  let { cx, cy } = o;
  if (still) { cx = Math.round((cx + g.px) * dpr * 4) / 4 / dpr - g.px; cy = Math.round((cy + g.py) * dpr * 4) / 4 / dpr - g.py; }
  const reach = sh.blur * 4 + Math.abs(sh.y) + 3, X0 = Math.max(0, Math.floor((cx - o.w / 2 - reach + g.px) * dpr)), Y0 = Math.max(0, Math.floor((cy - o.h / 2 - reach + g.py) * dpr));
  const X1 = Math.min(g.W, Math.ceil((cx + o.w / 2 + reach + g.px) * dpr)), Y1 = Math.min(g.H, Math.ceil((cy + o.h / 2 + reach + g.py) * dpr));
  if (X1 <= X0 || Y1 <= Y0) return true;
  const k = still ? dpr : Math.min(g.scale ?? dpr, dpr), W = Math.ceil(((X1 - X0) * k) / dpr), H = Math.ceil(((Y1 - Y0) * k) / dpr), ox = X0 / dpr - g.px, oy = Y0 / dpr - g.py;
  const put = (src, sx, sy) => {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = o.opacity ?? 1;
    ctx.drawImage(src, sx, sy, W, H, X0, Y0, (W * dpr) / k, (H * dpr) / k); ctx.restore();
  };
  const key = still && `${W}|${H}|${o.w.toFixed(1)}|${o.h.toFixed(1)}|${((cx - ox) * dpr).toFixed(2)}|${((cy - oy) * dpr).toFixed(2)}|${dpr}|${sh.y}|${sh.blur}|${sh.alpha}|${sh.line}`;
  if (still && sprites.has(key)) { put(sprites.get(key), 0, 0); return true; }
  const r = renderer(W, H);
  if (!r.ok) return false;
  const { gl, u, canvas } = r, m = o.magnify ?? 1, edge = o.edge ?? 1, bezel = Math.max(1, Math.min(edge, S / 2) * k);

  // what is behind: textures first, they may fail
  const use = [0, 0, 0], texel = [1, 1, 1], uv = [NONE, NONE, NONE];
  const unused = (i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, r.blank); };
  if (o.page && !still) {
    let t;
    try { t = o.page.bind((slot, version, make) => texture(r, 0, o.page.owner, slot, version, make), { x: ox, y: oy, w: W / k, h: H / k }, k, o.frost ?? 0); }
    catch { scratches.clear(); return null; }    // cross-origin picture without CORS: the caller falls back
    if (t) { use[0] = 1; texel[0] = t.texel; uv[0] = [t.ax / k, t.ay / k, t.ax * ox + t.bx, t.ay * oy + t.by]; }
  }
  if (!use[0]) unused(0);
  for (const [i, l] of [[1, o.sheet], [2, o.marks]]) {
    if (!l || still) { unused(i); continue; }
    const e = texture(r, i, l.owner, l.slot, l.version, () => l.canvas());
    // the layer starts at `from` (default: where the control's own canvas starts) and is shown `scale` times as large around `about`
    // (default: the middle of the lens)
    const s = l.scale ?? 1, ld = l.dpr ?? dpr, ax = ld / e.w / s, ay = ld / e.h / s, [mx, my] = l.about ?? [cx, cy], [fx, fy] = l.from ?? [-g.px, -g.py];
    use[i] = 1; texel[i] = ld / s; uv[i] = [ax / k, ay / k, ax * (ox - mx) + ((mx - fx) * ld) / e.w, ay * (oy - my) + ((my - fy) * ld) / e.h];
  }

  if (canvas.width < W || canvas.height < H) { canvas.width = Math.max(canvas.width, Math.ceil(W / 32) * 32); canvas.height = Math.max(canvas.height, Math.ceil(H / 32) * 32); }
  const X = (v) => (v - ox) * k, Y = (v) => (v - oy) * k;
  gl.uniform3f(u.u_use, ...use); gl.uniform3f(u.u_texel, ...texel);
  gl.uniform4f(u.u_pageUv, ...uv[0]); gl.uniform4f(u.u_sheetUv, ...uv[1]); gl.uniform4f(u.u_marksUv, ...uv[2]);
  const t = still ? null : o.track;
  if (t) {
    const [x, y, w, h] = t.rail;
    gl.uniform4f(u.u_rail, X(x + w / 2), Y(y + h / 2), (w / 2) * k, (h / 2) * k); gl.uniform4f(u.u_railColour, ...pre(t.railColour));
    gl.uniform2f(u.u_fill, t.fill ? X(t.fill[0]) : 0, t.fill ? X(t.fill[1]) : 0); gl.uniform4f(u.u_fillColour, ...pre(t.fillColour ?? NONE));
    gl.uniform4f(u.u_ticks, ...(t.ticks ? [X(t.ticks[0]), t.ticks[1] * k, t.ticks[2], Y(t.ticks[3])] : NONE)); gl.uniform4f(u.u_tickColour, ...pre(t.tickColour ?? NONE));
  } else gl.uniform4f(u.u_rail, 0, 0, 0, 0);
  gl.uniform4f(u.u_mat, ...(o.material ?? NONE)); gl.uniform1f(u.u_thick, o.material ? o.thick ?? 1 : 0);
  gl.uniform3f(u.u_ink, ...(use[2] && o.ink ? o.ink : [0, 0, 0]));
  gl.uniform1f(u.u_height, H);
  gl.uniform1f(u.u_dpr, k);
  gl.uniform4f(u.u_shape, X(cx), Y(cy), (o.w / 2) * k, (o.h / 2) * k);
  gl.uniform1f(u.u_radius, Math.min(o.radius ?? 1e4, S / 2) * k);
  gl.uniform1f(u.u_clear, o.clear ?? 1);
  gl.uniform1f(u.u_tone, o.dark ? 1 : 0);
  gl.uniform4f(u.u_opt, ...OPTICS);
  gl.uniform1f(u.u_bezel, bezel);
  gl.uniform1f(u.u_amount, foldGuard(OPTICS, m) * (o.refraction ?? 1));
  gl.uniform1f(u.u_magnify, m);
  gl.uniform1f(u.u_frost, o.frost ?? 0);
  gl.uniform1f(u.u_dispersion, o.dispersion ?? 0);
  gl.uniform1f(u.u_spread, o.spread ? o.spread * k : bezel * 1.15);
  gl.uniform1f(u.u_light, o.light ?? 1);
  gl.uniform1f(u.u_shade, o.shade ?? 1);
  gl.uniform4f(u.u_shadow, sh.y * k, sh.blur * k, sh.alpha, sh.line);
  gl.uniform4f(u.u_tint, ...(o.tint ?? NONE));
  gl.uniform3f(u.u_touch, X(o.touch?.[0] ?? 0), Y(o.touch?.[1] ?? 0), o.touch?.[2] ?? 0);
  gl.uniform1f(u.u_white, o.white ?? 0);
  gl.uniform1f(u.u_veil, o.veil ?? 1);
  gl.uniform1f(u.u_solid, o.solid ? 1 : 0);
  gl.viewport(0, 0, W, H);
  gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3);

  if (o.punch) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fill(outline({ ...o, cx, cy })); ctx.restore(); }
  if (still) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H);
    if (sprites.size > 40) sprites.delete(sprites.keys().next().value);
    sprites.set(key, c); put(c, 0, 0);
  } else put(canvas, 0, canvas.height - H);
  return true;
}
