#version 300 es
// Glass Studio optics. Derived from the Liquid Glass shader (optics v3) of apple-design-skill:
// github.com/wsq4kar/apple-design-skill, nexus-design/shaders/liquid-glass.frag.glsl (MIT).
// Continuous corners and the face tone (`face`, light values): ported there from Glass HQ, github.com/Glass-HQ/liquid-glass (MIT, (c) 2026 Glass HQ).
//
// What differs from upstream:
//   * one shape per draw, rendered into a box no larger than the glass and its shadow
//   * what lies behind is put together here: a piece of the page, the bar with its labels, or a slider track drawn
//     from a formula. While a lens moves over things that stand still, nothing has to be sent to the GPU again
//   * the backdrop may be transparent. Every sample is shaded twice, over black and over white, and the difference
//     gives the alpha, so a lens can sit on a page whose pixels a browser does not expose
//   * u_white: the resting thumb is the same body with an opaque white face, so press is a cross-fade
// Not Apple's renderer. Apple publishes behaviour, not parameters; every constant is a fitted preset.
precision highp float;

uniform sampler2D u_page;       // premultiplied, mipmapped: picture behind the control
uniform sampler2D u_sheet;      // the bar the lens lies on
uniform sampler2D u_marks;      // its labels in the chosen colour
uniform vec4  u_pageUv, u_sheetUv, u_marksUv;   // px -> uv: scale xy, offset xy
uniform vec3  u_use;            // which of the three there are
uniform vec3  u_texel;          // their texels per CSS px
uniform vec4  u_rail;           // track: centre xy, half size xy (px); half size 0: no track
uniform vec4  u_railColour;     // premultiplied
uniform vec2  u_fill;           // filled part, from .. to (px)
uniform vec4  u_fillColour;
uniform vec4  u_ticks;          // first x, step, count, y
uniform vec4  u_tickColour;
uniform vec4  u_mat;            // thick material: lift, gain, curve on luma, and how much of the colour stays
uniform float u_thick;          // 0: thin glass, 1: thick material
uniform vec3  u_ink;            // u_marks as content on the glass: opacity, blur in CSS px, share of the bend. 0: marks lie behind it
uniform float u_height;         // of the drawn box, px
uniform float u_dpr;            // px per CSS px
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
uniform float u_solid;          // Reduce Transparency
out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float HALF_PI = 1.5707963;
const float SQUIRCLE = 0.8125;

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

float roundBox(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float lodOf(float sigma, float texel) { return sigma <= 0.05 ? 0.0 : max(0.0, log2(sigma * texel / 0.4)); }
vec4 over(vec4 top, vec4 under) { return top + under * (1.0 - top.a); }

// what is behind the glass at `px`, blurred by about `sigma` CSS px; premultiplied
vec4 behind(vec2 px, float sigma) {
  vec4 c = vec4(0.0);
  if (u_use.x > 0.5) c = textureLod(u_page, px * u_pageUv.xy + u_pageUv.zw, lodOf(sigma, u_texel.x));
  if (u_use.y > 0.5) c = over(textureLod(u_sheet, px * u_sheetUv.xy + u_sheetUv.zw, lodOf(sigma, u_texel.y)), c);
  if (u_use.z > 0.5 && u_ink.x <= 0.0) c = over(textureLod(u_marks, px * u_marksUv.xy + u_marksUv.zw, lodOf(sigma, u_texel.z)), c);
  if (u_rail.z > 0.0) {
    float soft = 1.0 + 2.5 * sigma * u_dpr;
    float rail = clamp(0.5 - roundBox(px - u_rail.xy, u_rail.zw, min(u_rail.z, u_rail.w)) / soft, 0.0, 1.0);
    c = over(u_railColour * rail, c);
    float half_ = (u_fill.y - u_fill.x) * 0.5;
    if (half_ > 0.1) c = over(u_fillColour * min(rail, clamp(0.5 - roundBox(px - vec2(u_fill.x + half_, u_rail.y), vec2(half_, u_rail.w), min(half_, u_rail.w)) / soft, 0.0, 1.0)), c);
    if (u_ticks.z > 1.0) {
      float i = clamp(floor((px.x - u_ticks.x) / u_ticks.y + 0.5), 0.0, u_ticks.z - 1.0);
      c = over(u_tickColour * clamp(0.5 - (length(px - vec2(u_ticks.x + i * u_ticks.y, u_ticks.w)) - 1.5 * u_dpr) / soft, 0.0, 1.0), c);
    }
  }
  return c;
}
vec4 frostAt(vec2 px, float sigma) {
  if (sigma <= 0.05) return behind(px, 0.0);
  float r = max(1.5 * sigma, 0.6 / max(u_texel.x, 1.0)) * u_dpr;
  vec4 acc = behind(px, sigma) * 2.0;
  for (int k = 0; k < 6; k++) { float a = float(k) * 1.0471976 + 0.5236; acc += behind(px + vec2(cos(a), sin(a)) * r, sigma); }
  return acc / 8.0;
}
// content on the glass, bent by its edge like everything else
vec4 inkAt(vec2 px, float soft) {
  vec2 uv = px * u_marksUv.xy + u_marksUv.zw;
  if (soft <= 0.05) return textureLod(u_marks, uv, 0.0);
  float lod = lodOf(soft, u_texel.z), r = 1.5 * soft * u_dpr;
  vec4 acc = textureLod(u_marks, uv, lod) * 2.0;
  for (int k = 0; k < 6; k++) { float a = float(k) * 1.0471976; acc += textureLod(u_marks, uv + vec2(cos(a), sin(a)) * r * u_marksUv.xy, lod); }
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

// Everything that depends on the place in the glass but not on what is behind it, worked out once per pixel
struct Light { float veil, shade, bottom, tint, line, env, lit, rim, touch, lip; };
vec3 shadeOne(vec3 seen, vec3 env, Light g) {
  vec3 raw = seen;
  if (u_thick < 0.999) {
  vec4 F = mix(vec4(0.592, 0.4, 0.0, 0.9), vec4(0.125, 0.97, 0.60, 0.75), u_tone);
  vec3 clearFace = seen + (1.0 - seen) * g.veil;
  seen = u_clear > 0.999 ? clearFace : mix(face(seen, F), clearFace, u_clear);
  seen *= g.shade;
  seen += (1.0 - seen) * g.bottom;
  if (u_tint.a > 0.0) seen = mix(seen, clamp(u_tint.rgb * (0.86 + 0.2 * dot(seen, LUMA)), 0.0, 1.0), g.tint);
  seen *= g.line;
  seen = mix(seen, env + (1.0 - env) * g.lit, g.env);
  seen += (1.0 - seen) * g.rim;
  }
  if (u_thick > 0.0) {
    // brightness is squeezed into a narrow band that suits the text, colour stays: a menu over a sunset is peach, not grey
    float l = dot(raw, LUMA);
    vec3 m = clamp(vec3(u_mat.x + l * (u_mat.y + u_mat.z * l)) + (raw - vec3(l)) * u_mat.w, 0.0, 1.0);
    if (u_tint.a > 0.0) m = mix(m, u_tint.rgb, g.tint);
    seen = mix(seen, m, u_thick);
    seen += (1.0 - seen) * g.lip;
  }
  seen += (1.0 - seen) * g.touch;
  seen = mix(seen, u_tone > 0.5 ? vec3(0.17, 0.17, 0.18) : vec3(0.965, 0.965, 0.972), u_solid);
  return mix(seen, vec3(1.0), u_white);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_height - gl_FragCoord.y), n;
  float d = shapeDistance(p - u_shape.xy, u_shape.zw, u_radius, n), l2 = dot(n, n), px = u_dpr;
  n = l2 > 1e-8 ? n * inversesqrt(l2) : vec2(0.0, -1.0);
  float cover = clamp(0.5 - d / max(px, 1.0), 0.0, 1.0), dark = 0.0;
  if (cover < 1.0) {
    vec2 nn;
    float fall = shapeDistance(p - u_shape.xy - vec2(0.0, u_shadow.x), u_shape.zw, u_radius, nn);
    dark = u_shadow.z * (1.0 - gaussianEdge(fall / max(u_shadow.y, 1.0)));
    float hair = (1.0 - cover) * (1.0 - smoothstep(0.2 * px, 1.0 * px, d));
    dark = 1.0 - (1.0 - dark) * (1.0 - u_shadow.w * mix(0.35, 1.0, 1.0 - abs(n.y)) * hair);
  }
  if (cover <= 0.0) { outColor = vec4(0.0, 0.0, 0.0, dark); return; }

  // refraction: one image, blurred more where the glass is thick
  float within = max(-d, 0.0), x = clamp(within / u_bezel, 0.0, 1.0), S = 2.0 * min(u_shape.z, u_shape.w);
  float D = u_bezel * bezelShift(x) * u_amount;
  vec2 at = u_shape.xy + (p - u_shape.xy) / u_magnify - n * D;
  float thick = 1.0 - pow(1.0 - x, u_opt.w);
  vec3 K = vec3(0.0), W = vec3(1.0);            // the same picture over black and over white
  if (u_white < 0.999) {
    float sigma = u_frost * mix(0.3, 1.0, smoothstep(0.1, 0.7, x));
    vec4 c = frostAt(at, sigma);
    K = c.rgb; W = c.rgb + (1.0 - c.a);
    float split = min(u_dispersion * (D + 0.06 * S) * (1.0 - smoothstep(u_spread * 0.45, u_spread, within)), 4.0 * px);
    if (split > 0.05 * px) {
      vec2 sp = n * split;
      vec4 c0 = frostAt(at - sp, sigma), c1 = frostAt(at - 0.5 * sp, sigma), c3 = frostAt(at + 0.5 * sp, sigma), c4 = frostAt(at + sp, sigma);
      K = vec3(0.5 * (c0.r + c1.r), c.g * 0.5 + 0.25 * (c1.g + c3.g), 0.5 * (c3.b + c4.b));
      W = K + vec3(1.0 - 0.5 * (c0.a + c1.a), 1.0 - 0.5 * c.a - 0.25 * (c1.a + c3.a), 1.0 - 0.5 * (c3.a + c4.a));
    }
  }

  Light g;
  g.veil = u_veil * mix(0.06, 0.095, u_tone) * thick;
  // clear body: a soft shade under the top rim that fades to nothing by the middle (WWDC25 284 and the iOS 27
  // capture both show it), light collected at the bottom
  float v = (p.y - u_shape.y) / u_shape.w;      // -1 top .. +1 bottom
  float topShade = smoothstep(-1.0, -0.72, v) * (1.0 - smoothstep(-0.62, 0.02, v)) + 0.35 * (1.0 - smoothstep(-1.0, -0.72, v));
  g.shade = 1.0 - u_clear * u_shade * mix(0.072, 0.17, u_tone) * topShade;
  g.bottom = u_clear * u_light * mix(0.22, 0.03, u_tone) * smoothstep(0.1, 0.95, v);
  g.tint = u_tint.a * mix(0.8, 1.0, smoothstep(0.0, 0.3, x));   // coloured glass is thinner, so paler, at the rim
  float up = -n.y, flank = 1.0 - abs(up);       // up: 1 on the top edge, -1 on the bottom edge
  // contour: dark line on the silhouette, strongest towards the upper left
  float corner = clamp(dot(n, normalize(vec2(-0.5, -0.86))), 0.0, 1.0);
  float line = 1.0 - smoothstep(0.35 * px, 1.35 * px, within);
  float contour = mix(0.10 + 0.34 * corner + 0.10 * flank, 0.30 * flank + 0.08, u_tone);
  g.line = (1.0 - clamp(u_shade * contour * line * mix(0.35, 1.0, u_clear), 0.0, 1.0))
         * (1.0 - clamp(u_shade * u_clear * mix(0.07, 0.12, u_tone) * flank * (1.0 - smoothstep(1.5 * px, 9.0 * px, within)), 0.0, 1.0));
  // rim light: Fresnel reflection of what lies just outside, lit from above, weaker on the far rim
  g.env = 0.0; g.lit = 0.0;
  vec3 envK = vec3(0.0), envW = vec3(1.0);
  if (within < 7.0 * px && u_white < 0.999 && u_thick < 0.999) {
    float gx = u_opt.y * u_opt.w * pow(1.0 - x, u_opt.w - 1.0), nz = inversesqrt(1.0 + gx * gx);
    float fres = pow(1.0 - nz, 5.0) * (1.0 - smoothstep(0.0, 1.4 * px, within)) + 0.04 * (1.0 - smoothstep(0.0, 7.0 * px, within));
    vec4 e = behind(p + n * (within + 3.0 * px), 1.2);
    envK = e.rgb; envW = e.rgb + (1.0 - e.a);
    g.lit = clamp(mix(pow(max(-up, 0.0), 2.0) + 0.55 * max(n.x, 0.0) + 0.25 * pow(max(up, 0.0), 6.0),
                      pow(max(up, 0.0), 4.0) + 0.9 * pow(max(-up, 0.0), 4.0), u_tone), 0.0, 1.0);
    g.env = clamp(fres * u_light * mix(0.95, 0.42, u_tone), 0.0, 1.0);
  }
  g.rim = clamp(u_light * mix(0.24, 0.07, u_tone) * (1.0 - smoothstep(0.5 * px, 2.0 * px, within)), 0.0, 1.0) * (1.0 - 0.8 * corner * (1.0 - u_tone) * u_clear);
  float pd = length(p - u_touch.xy) / (0.6 * S + 24.0 * px);
  g.touch = u_touch.z * 0.18 * exp(-pd * pd);

  // thick material: a bright lip on the edge, widest where the edge faces up or down
  float lw = mix(0.95, 1.55, abs(up)) * px, lx = within / lw;
  g.lip = u_thick * u_light * clamp(mix(mix(0.75, 1.5, abs(up)), mix(0.15, 0.30, abs(up)), u_tone) * exp(-lx * lx) + mix(0.16, 0.035, u_tone) * exp(-within / (3.2 * px)), 0.0, 1.0);

  vec3 k = shadeOne(K, envK, g);
  float through = clamp(dot(shadeOne(W, envW, g) - k, vec3(1.0 / 3.0)), 0.0, 1.0);   // share of the page that shows through
  if (u_ink.x > 0.0) {
    // nearer to the eye than the page, so bent less, and out of focus where the glass is steep
    float steep = 1.0 - smoothstep(0.0, 0.75, x);
    vec4 ink = inkAt(mix(p, at, u_ink.z), u_ink.y + 3.5 * u_ink.z * steep) * u_ink.x;
    k = ink.rgb + k * (1.0 - ink.a); through *= 1.0 - ink.a;
  }
  float a = cover * (1.0 - through) + (1.0 - cover) * dark;
  outColor = vec4(min(k * cover, vec3(a)), a);
}
