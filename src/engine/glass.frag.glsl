#version 300 es
// Glass Studio optics. Derived from the Liquid Glass shader (optics v3) of apple-design-skill:
// github.com/wsq4kar/apple-design-skill, nexus-design/shaders/liquid-glass.frag.glsl (MIT).
// Continuous corners and the face tone (`face`, light values): ported there from Glass HQ, github.com/Glass-HQ/liquid-glass (MIT, (c) 2026 Glass HQ).
//
// What differs from upstream:
//   * one shape per draw; the runtime renders each control into its own 2D canvas
//   * the backdrop may be transparent. The optics run twice, over black and over white, and the difference
//     gives the alpha, so a lens can sit on a page whose pixels a browser does not expose
//   * u_white: the resting thumb is the same body with an opaque white face, so press is a cross-fade
//   * u_mask: draws the silhouette only (used to cut the straight track out from under the lens)
// Not Apple's renderer. Apple publishes behaviour, not parameters; every constant is a fitted preset.
precision highp float;

uniform sampler2D u_backdrop;   // premultiplied, mipmapped, covers the whole canvas
uniform vec2  u_size;           // canvas, device px
uniform float u_dpr;
uniform vec4  u_shape;          // centre xy, half size xy (device px)
uniform float u_radius;
uniform float u_clear;          // 0 regular (frosted) .. 1 clear (lens)
uniform float u_tone;           // 0 light .. 1 dark
uniform vec4  u_opt;            // ior, bezel height, air gap, profile power
uniform float u_bezel;          // refraction band, device px
uniform float u_amount;         // refraction strength (fold guard included)
uniform float u_magnify;
uniform float u_frost;          // blur sigma, CSS px
uniform float u_dispersion;     // colour split, share of the bend
uniform float u_spread;         // how deep from the rim the split reaches, device px
uniform float u_light;          // rim light and sheen
uniform float u_shade;          // contour and inner shade
uniform vec4  u_shadow;         // y offset, sigma (device px), alpha, hairline
uniform vec4  u_tint;           // straight rgba
uniform vec3  u_touch;          // xy device px, strength
uniform float u_white;
uniform float u_veil;           // how much a clear lens lifts what is inside it
uniform float u_alpha;          // 1: backdrop may be transparent
uniform float u_mask;
uniform float u_solid;          // Reduce Transparency
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float HALF_PI = 1.5707963;
const float SQUIRCLE = 0.8125;
vec3 g_bg;                      // what lies under a transparent backdrop in this evaluation

vec2 transition(float s, float psi) {
  float pa = HALF_PI - 0.7853982 * s;
  float span = HALF_PI + atan(s) - pa;
  if (s < 1e-3 || psi <= pa) return vec2(1.0, 0.0);
  float u = clamp((psi - pa) / span, 0.0, 1.0);
  float root = sqrt(1.0 + s * s), m1 = s * root * span, s2 = s * s;
  float k1 = s2 * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  float k2 = s2 * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  float u2 = u * u, v = 1.0 - u;
  float hermite = (2.0 * u2 * u - 3.0 * u2 + 1.0) + (3.0 * u2 - 2.0 * u2 * u) * root + (u2 * u - u2) * m1;
  float dHermite = (6.0 * u2 - 6.0 * u) + (6.0 * u - 6.0 * u2) * root + (3.0 * u2 - 2.0 * u) * m1;
  float bump = u2 * v * v, dBump = 2.0 * u * v * v - 2.0 * u2 * v;
  return vec2(hermite + k1 * bump + k2 * bump * u, (dHermite + k1 * dBump + k2 * (dBump * u + bump)) / span);
}

// signed distance (< 0 inside) and outward normal of a continuous-corner rectangle
float shapeDistance(vec2 rel, vec2 h, float rIn, out vec2 normal) {
  vec2 side = vec2(rel.x < 0.0 ? -1.0 : 1.0, rel.y < 0.0 ? -1.0 : 1.0);
  float r = min(rIn, min(h.x, h.y));
  float sTop = r > 1e-3 ? clamp(h.x / r - 1.0, 0.0, SQUIRCLE) : 0.0;
  float sSide = r > 1e-3 ? clamp(h.y / r - 1.0, 0.0, SQUIRCLE) : 0.0;
  vec2 q = rel * side - (h - r);
  float edge = max(q.x, q.y) - r, span = length(q), phi = atan(q.y, q.x);
  if (r > 1e-3 && span > 1e-4 && phi >= -atan(sSide) && phi <= HALF_PI + atan(sTop)) {
    vec2 u = q / span;
    vec2 sh = phi > 0.7853982 ? transition(sTop, phi) : transition(sSide, HALF_PI - phi) * vec2(1.0, -1.0);
    float slope = sh.y / sh.x, stretch = sqrt(1.0 + slope * slope), curved = (span - r * sh.x) / stretch;
    if (curved >= edge) { normal = (u - slope * vec2(-u.y, u.x)) / stretch * side; return curved; }
    normal = (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * side;
    return edge;
  }
  if (max(q.x, q.y) > 0.0) { normal = (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * side; return edge; }
  float u = r - q.x, v = r - q.y, m = min(u, v);
  float k = max(u_bezel, 1.0) * smoothstep(0.0, max(u_bezel, 1.0), min(m, -max(q.x, q.y)));
  float hk = k > 1e-3 ? max(k - abs(u - v), 0.0) / k : 0.0;
  float wx = k > 1e-3 ? clamp(0.5 + 0.5 * (v - u) / k, 0.0, 1.0) : (u < v ? 1.0 : 0.0);
  normal = normalize(vec2(wx, 1.0 - wx) * side);
  return -(m - hk * hk * k * 0.25);
}

vec3 bg(vec2 px, float lod) { vec4 t = textureLod(u_backdrop, px / u_size, lod); return t.rgb + g_bg * (1.0 - t.a); }
vec3 frostAt(vec2 px, float lod) {
  if (lod <= 0.05) return bg(px, 0.0);
  float r = exp2(lod) * 0.6;
  vec3 acc = bg(px, lod) * 2.0;
  for (int k = 0; k < 6; k++) { float a = float(k) * 1.0471976 + 0.5236; acc += bg(px + vec2(cos(a), sin(a)) * r, lod); }
  return acc / 8.0;
}
float gaussianEdge(float x) {
  float a = abs(x) * 0.70710678, t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  return 0.5 * (1.0 + sign(x) * (1.0 - 1.0 / (t * t * t * t)));
}
vec3 face(vec3 c, vec4 F) {                     // tone on luma: lift, gain, curve, saturation
  float l = dot(c, LUMA);
  vec3 toned = c + F.x + l * (F.y - F.z * l) - l;
  float tl = dot(toned, LUMA);
  return clamp(vec3(tl) + (toned - vec3(tl)) * F.w, 0.0, 1.0);
}
// Snell through a convex bezel h(x) = 1 - (1 - x)^pw that floats `gap` above the content; inward shift / bezel
float bezelShift(float x) {
  if (x >= 1.0) return 0.0;
  float tau = u_opt.y, pw = u_opt.w;
  float g = tau * pw * pow(1.0 - x, pw - 1.0), nz = inversesqrt(1.0 + g * g), nxy = g * nz;
  float eta = 1.0 / u_opt.x, k = 1.0 - eta * eta * (1.0 - nz * nz);
  float fr = eta * nz - sqrt(max(k, 0.0)), rxy = fr * nxy, rz = -eta + fr * nz;
  return (u_opt.z + tau * (1.0 - pow(1.0 - x, pw))) * (-rxy / max(-rz, 1e-3));
}

vec2 g_p, g_n; float g_d, g_cover, g_dark;

vec3 body() {
  float px = u_dpr, within = max(-g_d, 0.0), x = clamp(within / u_bezel, 0.0, 1.0);
  float S = 2.0 * min(u_shape.z, u_shape.w);
  float D = u_bezel * bezelShift(x) * u_amount;
  vec2 at = u_shape.xy + (g_p - u_shape.xy) / u_magnify - g_n * D;
  float thick = 1.0 - pow(1.0 - x, u_opt.w);
  float sigma = u_frost * mix(0.3, 1.0, smoothstep(0.1, 0.7, x));
  float lod = sigma <= 0.05 ? 0.0 : max(0.0, log2(sigma * u_dpr / 0.4));
  vec3 seen = frostAt(at, lod);
  float split = min(u_dispersion * (D + 0.06 * S) * (1.0 - smoothstep(u_spread * 0.45, u_spread, within)), 4.0 * px);
  if (split > 0.05 * px) {
    vec2 sp = g_n * split;
    vec3 c0 = frostAt(at - sp, lod), c1 = frostAt(at - 0.5 * sp, lod), c3 = frostAt(at + 0.5 * sp, lod), c4 = frostAt(at + sp, lod);
    seen = vec3(0.5 * (c0.r + c1.r), seen.g * 0.5 + 0.25 * (c1.g + c3.g), 0.5 * (c3.b + c4.b));
  }

  vec4 F = mix(vec4(0.592, 0.4, 0.0, 0.9), vec4(0.125, 0.97, 0.60, 0.75), u_tone);
  vec3 clearFace = seen + (1.0 - seen) * (u_veil * mix(0.06, 0.095, u_tone) * thick);
  seen = mix(face(seen, F), clearFace, u_clear);

  // clear body: a soft shade under the top rim that fades to nothing by the middle (WWDC25 284 and the iOS 27
  // capture both show it), light collected at the bottom
  float v = (g_p.y - u_shape.y) / u_shape.w;    // -1 top .. +1 bottom
  float topShade = smoothstep(-1.0, -0.72, v) * (1.0 - smoothstep(-0.62, 0.02, v)) + 0.35 * (1.0 - smoothstep(-1.0, -0.72, v));
  seen *= 1.0 - u_clear * u_shade * mix(0.072, 0.17, u_tone) * topShade;
  seen += (1.0 - seen) * u_clear * u_light * mix(0.22, 0.03, u_tone) * smoothstep(0.1, 0.95, v);

  if (u_tint.a > 0.0) {
    float l = dot(seen, LUMA);
    seen = mix(seen, clamp(u_tint.rgb * (0.86 + 0.2 * l), 0.0, 1.0), u_tint.a * mix(0.8, 1.0, smoothstep(0.0, 0.3, x)));   // coloured glass is thinner, so paler, at the rim
  }

  float up = -g_n.y;                            // 1 on the top edge, -1 on the bottom edge
  float flank = 1.0 - abs(up);
  // contour: dark line on the silhouette, strongest towards the upper left
  float corner = clamp(dot(g_n, normalize(vec2(-0.5, -0.86))), 0.0, 1.0);
  float line = 1.0 - smoothstep(0.35 * px, 1.35 * px, within);
  float contour = mix(0.10 + 0.34 * corner + 0.10 * flank, 0.30 * flank + 0.08, u_tone);
  seen *= 1.0 - clamp(u_shade * contour * line * mix(0.35, 1.0, u_clear), 0.0, 1.0);
  seen *= 1.0 - clamp(u_shade * u_clear * mix(0.07, 0.12, u_tone) * flank * (1.0 - smoothstep(1.5 * px, 9.0 * px, within)), 0.0, 1.0);

  // rim light: Fresnel reflection of what lies just outside, lit from above, weaker on the far rim
  float gx = u_opt.y * u_opt.w * pow(1.0 - x, u_opt.w - 1.0), nz = inversesqrt(1.0 + gx * gx);
  float fres = pow(1.0 - nz, 5.0) * (1.0 - smoothstep(0.0, 1.4 * px, within)) + 0.04 * (1.0 - smoothstep(0.0, 7.0 * px, within));
  if (within < 7.0 * px) {
    vec3 env = bg(g_p + g_n * (within + 3.0 * px), max(0.0, log2(3.0 * u_dpr)));
    float lit = mix(pow(max(-up, 0.0), 2.0) + 0.55 * max(g_n.x, 0.0) + 0.25 * pow(max(up, 0.0), 6.0),
                    pow(max(up, 0.0), 4.0) + 0.9 * pow(max(-up, 0.0), 4.0), u_tone);
    vec3 envLit = env + (1.0 - env) * clamp(lit, 0.0, 1.0);
    seen = mix(seen, envLit, clamp(fres * u_light * mix(0.95, 0.42, u_tone), 0.0, 1.0));
  }
  seen += (1.0 - seen) * clamp(u_light * mix(0.24, 0.07, u_tone) * (1.0 - smoothstep(0.5 * px, 2.0 * px, within)), 0.0, 1.0) * (1.0 - 0.8 * corner * (1.0 - u_tone) * u_clear);
  float pd = length(g_p - u_touch.xy) / (0.6 * S + 24.0 * px);
  seen += (1.0 - seen) * u_touch.z * 0.18 * exp(-pd * pd);

  seen = mix(seen, u_tone > 0.5 ? vec3(0.17, 0.17, 0.18) : vec3(0.965, 0.965, 0.972), u_solid);
  return mix(seen, vec3(1.0), u_white);
}

void main() {
  g_p = vec2(gl_FragCoord.x, u_size.y - gl_FragCoord.y);
  g_d = shapeDistance(g_p - u_shape.xy, u_shape.zw, u_radius, g_n);
  float l2 = dot(g_n, g_n);
  g_n = l2 > 1e-8 ? g_n * inversesqrt(l2) : vec2(0.0, -1.0);
  g_cover = clamp(0.5 - g_d / max(u_dpr, 1.0), 0.0, 1.0);
  if (u_mask > 0.5) { outColor = vec4(g_cover); return; }
  g_dark = 0.0;
  if (g_cover < 1.0) {
    vec2 nn;
    float fall = shapeDistance(g_p - u_shape.xy - vec2(0.0, u_shadow.x), u_shape.zw, u_radius, nn);
    g_dark = u_shadow.z * (1.0 - gaussianEdge(fall / max(u_shadow.y, 1.0)));
    float hair = (1.0 - g_cover) * (1.0 - smoothstep(0.2 * u_dpr, 1.0 * u_dpr, g_d));
    g_dark = 1.0 - (1.0 - g_dark) * (1.0 - u_shadow.w * mix(0.35, 1.0, 1.0 - abs(g_n.y)) * hair);
  }
  if (g_cover <= 0.0) { outColor = vec4(0.0, 0.0, 0.0, g_dark); return; }
  float under = (1.0 - g_cover) * g_dark;
  g_bg = vec3(0.0);
  vec3 k = body();
  float through = 0.0;                          // share of the page that shows through the glass
  if (u_alpha > 0.5) { g_bg = vec3(1.0); through = clamp(dot(body() - k, vec3(1.0 / 3.0)), 0.0, 1.0); }
  float a = g_cover * (1.0 - through) + under;
  outColor = vec4(min(k * g_cover, vec3(a)), a);
}
