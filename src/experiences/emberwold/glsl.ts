// Shader code shared by every surface, so that a tree, a wall and a hand all
// answer to the same sun, the same torch and the same air.
export const common = /* glsl */ `
precision highp float;
precision highp sampler2DArray;
uniform float uTime;
uniform vec3 uEye;
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGlow;
uniform vec3 uSunDir;
uniform vec3 uMoonDir;
uniform float uNight;
uniform vec4 uWind;
uniform sampler2D tNoise;
const float PI = 3.14159265;
float sq(float x) { return x * x; }
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Interleaved noise settles well across neighbouring pixels.
float weave(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

export const lighting = /* glsl */ `
precision highp sampler2DShadow;
uniform sampler2DShadow tNear;
uniform sampler2DShadow tFar;
uniform sampler2DShadow tTorch;
uniform mat4 mNear;
uniform mat4 mFar;
uniform mat4 mTorch;
uniform vec4 uTorch;     // xyz, strength
uniform vec3 uTorchCol;
uniform float uTorchShadow;
uniform vec4 uFlame;
uniform vec3 uFlameCol;
uniform vec4 uLamps[6];  // xyz, reach
uniform vec3 uLampCol[6];
uniform float uShadowBlur;

float shadowTap(sampler2DShadow map, vec3 c, float r, float turn) {
  float s = 0.;
  vec2 d = vec2(cos(turn), sin(turn)) * r, e = vec2(-d.y, d.x);
  s += texture(map, vec3(c.xy + d, c.z));
  s += texture(map, vec3(c.xy - d, c.z));
  s += texture(map, vec3(c.xy + e * .55, c.z));
  s += texture(map, vec3(c.xy - e * .55, c.z));
  return s * .25;
}
float sunShadow(vec3 p, vec3 n, float cover) {
  float turn = weave(gl_FragCoord.xy) * PI;
  float lit = 1. - cover;
  vec3 b = p + n * .3;
  vec3 f = (mFar * vec4(b + n * .5, 1.)).xyz;
  vec3 ef = abs(f - .5);
  float inFar = 1. - smoothstep(.42, .49, max(ef.x, max(ef.y, ef.z)));
  if (inFar > 0.) lit = mix(lit, shadowTap(tFar, f, .0011, turn), inFar);
  vec3 c = (mNear * vec4(p + n * .07, 1.)).xyz;
  vec3 ec = abs(c - .5);
  float inNear = 1. - smoothstep(.4, .49, max(ec.x, max(ec.y, ec.z)));
  if (inNear > 0.) lit = mix(lit, shadowTap(tNear, c, uShadowBlur, turn), inNear);
  return lit;
}
float torchShadow(vec3 p, vec3 n) {
  if (uTorchShadow < .01) return 1.;
  vec4 c = mTorch * vec4(p + n * .05, 1.);
  if (c.w < .05) return 1.;
  vec3 s = c.xyz / c.w;
  vec2 e = abs(s.xy - .5);
  float inside = 1. - smoothstep(.44, .495, max(e.x, e.y));
  if (inside <= 0. || s.z > 1.) return 1.;
  return mix(1., shadowTap(tTorch, vec3(s.xy, s.z - .0006), .0022, weave(gl_FragCoord.yx) * PI), inside * uTorchShadow);
}
float falloff(float d2, float reach) {
  float w = clamp(1. - sq(d2 / (reach * reach)), 0., 1.);
  return w * w / (1.2 + d2);
}
struct Skin {
  vec3 albedo;
  float rough;
  float metal;
  float ao;
  float thin;    // light passing through leaves
  float cover;   // how much canopy hides the sky, 0 to 1
  float wrap;
};
vec3 sheen(vec3 n, vec3 v, vec3 l, float rough, vec3 f0) {
  vec3 h = normalize(v + l);
  float a = rough * rough, nh = max(dot(n, h), 0.), nl = max(dot(n, l), 0.), nv = max(dot(n, v), .06);
  float d = a * a / (PI * sq(nh * nh * (a * a - 1.) + 1.) + 1e-4);
  float g = .25 / mix(nl * nv, 1., .5 * a + .2);
  vec3 f = f0 + (1. - f0) * pow(1. - max(dot(v, h), 0.), 5.);
  return min(d * g, 24.) * f * nl;
}
vec3 lamp(vec3 p, vec3 n, vec3 v, Skin s, vec3 f0, vec3 at, float strength, vec3 col, float reach) {
  vec3 d = at - p;
  float d2 = dot(d, d);
  if (d2 > reach * reach) return vec3(0.);
  vec3 l = d / sqrt(d2 + 1e-4);
  float nl = dot(n, l);
  float diffuse = clamp((nl + s.wrap) / (1. + s.wrap), 0., 1.) + s.thin * max(-nl, 0.) * .7;
  vec3 light = col * strength * falloff(d2, reach);
  return light * (s.albedo * (1. - s.metal) * diffuse + sheen(n, v, l, s.rough, f0) * s.ao);
}
vec3 shade(vec3 p, vec3 n, vec3 v, Skin s, float sun, float open) {
  vec3 f0 = mix(vec3(.035), s.albedo, s.metal);
  float up = n.y * .5 + .5;
  float sky = open * (1. - s.cover * .66) * s.ao;
  // Clouds and pale haze take some of the blue out of the open sky's light.
  vec3 dome = mix(uZenith, vec3(dot(uZenith, vec3(.25, .6, .15))), .42);
  vec3 ambient = mix(uHorizon * .46 + uGlow * .13, dome * 1.7 + uHorizon * .46, up) * sky;
  // Light that has bounced off the sunlit ground.
  ambient += uLightCol * max(uLightDir.y, 0.) * vec3(.05, .052, .032) * (1.4 - up) * open * (1. - s.cover * .8) * s.ao;
  vec3 c = s.albedo * (1. - s.metal * .7) * ambient;
  float fres = pow(1. - max(dot(n, v), 0.), 4.);
  c += ambient * f0 * (1. + fres * 4.) * (1. - s.rough) * 1.4;
  if (sun > .002) {
    float nl = dot(n, uLightDir);
    float d = clamp((nl + s.wrap) / (1. + s.wrap), 0., 1.);
    vec3 through = s.albedo * vec3(1.15, 1.2, .5) * s.thin * (max(-nl, 0.) * .55 + .5 * pow(max(dot(-v, uLightDir), 0.), 5.));
    c += uLightCol * sun * (s.albedo * (1. - s.metal) * d + through + sheen(n, v, uLightDir, s.rough, f0) * s.ao);
  }
  if (uTorch.w > .001) {
    float d = distance(p, uTorch.xyz);
    if (d < 34.) c += lamp(p, n, v, s, f0, uTorch.xyz, uTorch.w, uTorchCol, 34.) * torchShadow(p, n) * mix(1., s.ao, .5);
  }
  if (uFlame.w > .001) c += lamp(p, n, v, s, f0, uFlame.xyz, uFlame.w, uFlameCol, 42.);
  for (int i = 0; i < 6; i++) {
    if (uLamps[i].w > .01) c += lamp(p, n, v, s, f0, uLamps[i].xyz, 1., uLampCol[i], uLamps[i].w);
  }
  return c;
}
`;

// The scanned materials live in one array each for colour and relief.
export const skins = {
  floor: 0,
  grass: 1,
  moss: 2,
  rock: 3,
  bark: 4,
  stone: 5,
  bronze: 6,
  gravel: 7,
} as const;
export const sampling = /* glsl */ `
uniform sampler2DArray tSkin;   // colour, height
uniform sampler2DArray tRelief; // normal xy, hollow
const float FLOOR = 0., GRASS = 1., MOSS = 2., ROCK = 3., BARK = 4., STONE = 5., BRONZE = 6., GRAVEL = 7.;
vec4 skin(vec2 uv, float k) { return texture(tSkin, vec3(uv, k)); }
vec3 relief(vec2 uv, float k) {
  vec3 r = texture(tRelief, vec3(uv, k)).xyz;
  return vec3(r.xy * 2. - 1., r.z);
}
// Lay a surface's fine relief onto a broad normal along the given axes.
vec3 emboss(vec3 n, vec3 t, vec3 b, vec2 d, float amount) { return normalize(n + (t * d.x + b * d.y) * amount); }
vec4 tri(vec3 p, vec3 n, float scale, float k, inout vec3 bump, inout float hollow, float amount) {
  vec3 w = pow(abs(n), vec3(5.));
  w /= w.x + w.y + w.z;
  vec4 c = vec4(0.);
  vec3 add = vec3(0.);
  float h = 0.;
  if (w.x > .04) { vec2 u = p.zy * scale; c += skin(u, k) * w.x; vec3 r = relief(u, k); add += vec3(0., r.y, r.x) * w.x; h += r.z * w.x; }
  if (w.y > .04) { vec2 u = p.xz * scale; c += skin(u, k) * w.y; vec3 r = relief(u, k); add += vec3(r.x, 0., r.y) * w.y; h += r.z * w.y; }
  if (w.z > .04) { vec2 u = p.xy * scale; c += skin(u, k) * w.z; vec3 r = relief(u, k); add += vec3(r.xy, 0.) * w.z; h += r.z * w.z; }
  bump = normalize(n + add * amount);
  hollow = h;
  return c;
}
`;
export const wind = /* glsl */ `
vec3 sway(vec3 p, vec3 root, float bend, float flutter, float phase) {
  float gust = texture2D(tNoise, root.xz * .004 - uWind.xy * uTime * .012).r;
  float push = (gust * gust * 1.7 + .12) * uWind.z;
  vec2 lean = uWind.xy * push * bend + vec2(uWind.y, -uWind.x) * sin(uTime * 1.1 + phase + root.x * .3) * bend * .12 * uWind.z;
  p.xz += lean;
  float q = uTime * 3.1 + phase + dot(p, vec3(.9, .7, 1.1));
  p += vec3(sin(q), cos(q * 1.23) * .6, sin(q * .87 + 1.)) * flutter * (.25 + push);
  return p;
}
`;
