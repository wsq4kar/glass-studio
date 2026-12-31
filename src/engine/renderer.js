// One WebGL2 context for the whole page. Each control asks for its glass and copies it into its own 2D canvas,
// so the number of controls is not limited by the browser's cap on WebGL contexts.
import FRAG from './glass.frag.glsl';

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;

let R = null;

function create() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: false });
  if (!gl) return { ok: false };
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(prog, i).name;
    u[name] = gl.getUniformLocation(prog, name);
  }
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const r = { ok: true, canvas, gl, u };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); r.ok = false; R = null; dispatchEvent(new Event('glass-context')); }, { once: true });
  return r;
}

function renderer() {
  if (!R) { try { R = create(); } catch (e) { console.error('[glass-studio]', e); R = { ok: false }; } }
  return R;
}

export const supported = () => renderer().ok;

/** Amplitude that keeps the bent image from folding over itself (see bezelScale in apple-design-skill). */
const foldCache = new Map();
export function foldGuard([ior, tau, gap, pw], magnify) {
  const key = `${ior}|${tau}|${gap}|${pw}|${magnify}`;
  if (foldCache.has(key)) return foldCache.get(key);
  const f = (x) => bezelShift(x, ior, tau, gap, pw);
  let worst = 0;
  for (let i = 1; i <= 400; i++) worst = Math.max(worst, -(f(i / 400) - f((i - 1) / 400)) * 400);
  const s = Math.min(1, (1 / magnify + 0.7) / worst);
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

/** Use the exact silhouette of a shape as a stamp: `op` is any 2D composite mode (cut out, clip to, fill). */
export function stamp(ctx, W, H, dpr, o, op) { return drawGlass(ctx, W, H, dpr, { ...o, stamp: op }); }

/**
 * Draw one glass shape into `ctx` (2D, device pixels, same size as `backdrop` or w x h).
 * Lengths in `o` are CSS px. `o.punch` first erases what `ctx` already holds under the shape.
 */
export function drawGlass(ctx, W, H, dpr, o) {
  const r = renderer();
  if (!r.ok) return false;
  const { gl, u, canvas } = r;
  if (canvas.width < W || canvas.height < H) { canvas.width = Math.max(canvas.width, W); canvas.height = Math.max(canvas.height, H); }
  gl.viewport(0, 0, W, H);
  if (o.backdrop) {
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, o.backdrop); }
    catch { return null; }                       // cross-origin picture without CORS: the caller falls back
  } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  gl.generateMipmap(gl.TEXTURE_2D);
  const S = Math.min(o.w, o.h), m = o.magnify ?? 1, bezel = Math.max(1, Math.min(o.edge, S / 2) * dpr);
  gl.uniform2f(u.u_size, W, H);
  gl.uniform1f(u.u_dpr, dpr);
  gl.uniform4f(u.u_shape, o.cx * dpr, o.cy * dpr, (o.w / 2) * dpr, (o.h / 2) * dpr);
  gl.uniform1f(u.u_radius, Math.min(o.radius ?? 1e4, S / 2) * dpr);
  gl.uniform1f(u.u_clear, o.clear ?? 1);
  gl.uniform1f(u.u_tone, o.dark ? 1 : 0);
  gl.uniform4f(u.u_opt, ...OPTICS);
  gl.uniform1f(u.u_bezel, bezel);
  gl.uniform1f(u.u_amount, foldGuard(OPTICS, m) * (o.refraction ?? 1));
  gl.uniform1f(u.u_magnify, m);
  gl.uniform1f(u.u_frost, o.frost ?? 0);
  gl.uniform1f(u.u_dispersion, o.dispersion ?? 0);
  gl.uniform1f(u.u_spread, o.spread ? o.spread * dpr : bezel * 1.15);
  gl.uniform1f(u.u_light, o.light ?? 1);
  gl.uniform1f(u.u_shade, o.shade ?? 1);
  const sh = o.shadow ?? { y: 1, blur: 3, alpha: 0.08, line: 0.2 };
  gl.uniform4f(u.u_shadow, sh.y * dpr, sh.blur * dpr, sh.alpha, sh.line);
  gl.uniform4f(u.u_tint, ...(o.tint ?? [0, 0, 0, 0]));
  gl.uniform3f(u.u_touch, (o.touch?.[0] ?? 0) * dpr, (o.touch?.[1] ?? 0) * dpr, o.touch?.[2] ?? 0);
  gl.uniform1f(u.u_white, o.white ?? 0);
  gl.uniform1f(u.u_veil, o.veil ?? 1);
  gl.uniform1f(u.u_alpha, o.opaque ? 0 : 1);
  gl.uniform1f(u.u_solid, o.solid ? 1 : 0);
  // shade only the glass and the reach of its shadow
  const m2 = sh.blur * 4 + Math.abs(sh.y) + 3, x0 = Math.max(0, Math.floor((o.cx - o.w / 2 - m2) * dpr)), y0 = Math.max(0, Math.floor((o.cy - o.h / 2 - m2) * dpr));
  const x1 = Math.min(W, Math.ceil((o.cx + o.w / 2 + m2) * dpr)), y1 = Math.min(H, Math.ceil((o.cy + o.h / 2 + m2) * dpr));
  if (x1 <= x0 || y1 <= y0) return true;
  const box = [x0, H - y1, x1 - x0, y1 - y0];
  const pass = (mask, op) => {
    gl.uniform1f(u.u_mask, mask);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(...box);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.SCISSOR_TEST);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = mask && o.punch ? 1 : o.opacity ?? 1;
    ctx.globalCompositeOperation = op;
    ctx.drawImage(canvas, 0, canvas.height - H, W, H, 0, 0, W, H);
    ctx.restore();
  };
  if (o.stamp) { pass(1, o.stamp); return true; }
  if (o.punch) pass(1, 'destination-out');
  pass(0, 'source-over');
  return true;
}
