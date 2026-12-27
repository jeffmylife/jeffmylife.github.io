import { DoubleSide, FrontSide, ShaderMaterial, type IUniform, type Side } from "three";
import { common, lighting, sampling, wind } from "./glsl";

export type Uniforms = Record<string, IUniform>;
export interface Surface {
  look: ShaderMaterial;
  // The same shape drawn into a shadow map.
  caster: ShaderMaterial;
}
export function surface(
  shared: Uniforms,
  vertex: string,
  // Must define `void cut()` for holes and `vec3 paint(out float a)`.
  fragment: string,
  {
    side = FrontSide,
    own = {},
    defines = {},
    coverage = false,
  }: { side?: Side; own?: Uniforms; defines?: Record<string, string>; coverage?: boolean } = {},
): Surface {
  const uniforms = { ...shared, ...own };
  const make = (depth: boolean) =>
    new ShaderMaterial({
      uniforms,
      defines: depth ? { ...defines, DEPTH: "" } : defines,
      side,
      alphaToCoverage: coverage && !depth,
      vertexShader: common + wind + "attribute vec4 data;\n" + vertex,
      fragmentShader:
        common +
        (depth ? "" : lighting) +
        sampling +
        fragment +
        (depth
          ? "\nvoid main() { cut(); gl_FragColor = vec4(1.); }"
          : "\nvoid main() { float a = 1.; cut(); vec3 c = paint(a); gl_FragColor = vec4(max(c, 0.), a); }"),
    });
  return { look: make(false), caster: make(true) };
}

// Openings into hills: a level tunnel mouth and a shaft of daylight above.
export const holes = /* glsl */ `
uniform vec4 uMouth[4];
uniform vec4 uWell[2];
bool hollow(vec3 p) {
  for (int i = 0; i < 2; i++) {
    vec4 a = uMouth[i * 2], b = uMouth[i * 2 + 1];
    if (a.w > 0.) {
      vec3 d = b.xyz - a.xyz, q = p - a.xyz;
      float t = clamp(dot(q, d) / dot(d, d), 0., 1.);
      // Level ground in front of the mouth stays, only the hillside opens.
      if (q.y > -1.36 && length((q - d * t) * vec3(1., .92, 1.)) < a.w) return true;
    }
    vec4 w = uWell[i];
    if (w.w > 0. && length(p.xz - w.xz) < w.w && p.y > w.y) return true;
  }
  return false;
}
`;

export function groundSurface(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = normal; vData = data;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData;
${holes}
void cut() { if (hollow(vP)) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float d = distance(uEye, vP);
  float wood = vData.x, path = vData.y, wet = vData.z;
  vec4 m = texture2D(tNoise, vP.xz / 64.), broad = texture2D(tNoise, vP.xz / 512.);
  float patchy = m.r * .65 + broad.g * .35;
  float steep = 1. - n.y;
  // Two scales blended with distance hide the repeat.
  float far = smoothstep(9., 70., d);
  vec2 u = vP.xz * .5, w = vP.xz * .125 + .37;
  float litter = smoothstep(.3, .62, wood + (patchy - .5) * .5);
  float mossy = smoothstep(.54, .72, m.g * .7 + wet * .3 + wood * .1) * (1. - path * .8);
  float rocky = smoothstep(.2, .34, steep + (m.b - .5) * .16);
  float stony = max(smoothstep(.35, .8, path + (m.a - .5) * .7) * .85, smoothstep(.75, 1., wet));
  vec4 c = mix(skin(u, GRASS), skin(w, GRASS), .3 + .5 * far);
  vec3 r = relief(u, GRASS);
  vec4 q;
  float k;
  if (litter > .01) {
    q = mix(skin(u, FLOOR), skin(w, FLOOR), .25 + .5 * far);
    k = smoothstep(.25, .75, litter + (q.a - c.a) * .7);
    c = mix(c, q, k); r = mix(r, relief(u, FLOOR), k);
  }
  if (mossy > .01) {
    q = skin(u * 1.5, MOSS);
    k = smoothstep(.3, .7, mossy + (q.a - c.a) * .6);
    c = mix(c, q, k); r = mix(r, relief(u * 1.5, MOSS), k);
  }
  if (stony > .01) {
    q = mix(skin(u, GRAVEL), skin(u, FLOOR), smoothstep(.3, .7, wood) * .55 * (1. - wet));
    k = smoothstep(.25, .75, stony + (q.a - c.a) * .8);
    c = mix(c, q, k); r = mix(r, relief(u, GRAVEL), k);
  }
  float relieved = (1. - far * .65) * 1.15;
  vec3 bump = normalize(n + (vec3(1., 0., 0.) * r.x + vec3(0., 0., 1.) * r.y) * relieved);
  float ao = mix(1., r.z, .75);
  if (rocky > .01) {
    vec3 rb; float rh;
    vec4 rc = tri(vP, n, .25, ROCK, rb, rh, 1.5);
    vec3 wide; float wh;
    vec4 rw = tri(vP + 11., n, .0625, ROCK, wide, wh, 1.9);
    rc = mix(rc, rw, .35 + .4 * far); rb = normalize(rb + wide * 1.2); rh *= mix(1., wh, .8);
    rc.rgb *= mix(vec3(.62, .6, .58), vec3(1.12, 1.08, 1.), smoothstep(.3, .7, texture2D(tNoise, vec2(vP.x + vP.z, vP.y * 5.) / 90.).r));
    rc.rgb *= mix(vec3(1.), vec3(.72, .8, .6), smoothstep(.5, .8, m.g) * n.y);
    k = smoothstep(.2, .8, rocky + (rc.a - c.a) * .5);
    c = mix(c, rc, k); bump = normalize(mix(bump, rb, k)); ao = mix(ao, rh, k * .8);
  }
  // Meadows drift between green and dry gold.
  vec3 tint = mix(vec3(.74, .8, .6), vec3(1.22, .98, .68), smoothstep(.38, .68, broad.r * .7 + m.r * .3));
  c.rgb *= mix(tint, vec3(1.), max(litter, max(rocky, stony)));
  // Distant woods are drawn as a soft canopy.
  float canopy = smoothstep(420., 640., d) * smoothstep(.3, .6, wood);
  c.rgb = mix(c.rgb, vec3(.05, .075, .028) * (.6 + m.b), canopy);
  bump = normalize(mix(bump, n + vec3(m.r - .5, 0., m.g - .5) * 1.4, canopy));
  float dampness = smoothstep(.55, 1., wet);
  c.rgb *= 1. - dampness * .5;
  c.rgb *= .8 + .42 * broad.b;
  Skin s = Skin(c.rgb, mix(.93, .42, dampness), 0., ao, 0., wood * (1. - canopy), .06);
  float cover = wood * .88 * (1. - canopy);
  return shade(vP, bump, v, s, sunShadow(vP, n, cover), 1.);
}
#endif
`,
    { side: DoubleSide },
  );
}

// Copies of plants share one vertex layout: where, how large, which way.
const placed = /* glsl */ `
attribute vec4 aPlace;   // xyz, scale
attribute vec4 aSpin;    // yaw, tint, cover, birth
uniform vec4 uRange;     // fade in from, to, fade out from, to
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec3 vTint; varying float vFade;
mat2 turnTo(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;
const fading = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec3 vTint; varying float vFade;
bool thinned() {
  float h = weave(gl_FragCoord.xy);
  return vFade > 0. ? h > vFade : h <= 1. + vFade;
}
`;
const fadeCode = /* glsl */ `
  float eyeward = distance(root.xz, uEye.xz);
  float inward = uRange.y > 0. ? smoothstep(uRange.x, uRange.y, eyeward) : 1.;
  float outward = smoothstep(uRange.z, uRange.w, eyeward);
  // Positive values dissolve in, negative values dissolve out, so two
  // levels of detail always cover for each other.
  vFade = inward < 1. ? max(inward, .001) : outward > 0. ? -max(outward, .0001) : 1.;
  if (inward <= 0. || outward >= 1.) { gl_Position = vec4(2., 2., 2., 1.); return; }
`;

export function barkSurface(shared: Uniforms, range: number[]) {
  return surface(
    shared,
    /* glsl */ `${placed}
void main() {
  vec3 root = (modelMatrix * vec4(aPlace.xyz, 1.)).xyz;
  ${fadeCode}
  mat2 turn = turnTo(aSpin.x);
  vec3 p = position * aPlace.w;
  p.xz = turn * p.xz;
  vec3 n = normal; n.xz = turn * n.xz;
  p = sway(root + p, root, data.x * aPlace.w, data.y, data.z);
  vP = p; vN = n; vUv = uv; vData = vec4(position.y, 0., aSpin.z, data.w);
  vTint = vec3(aSpin.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
    /* glsl */ `${fading}
void cut() { if (thinned()) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  vec4 c = skin(vUv, BARK);
  vec3 r = relief(vUv, BARK);
  vec3 t = normalize(cross(vec3(0., 1., 0.), n) + 1e-4), b = cross(n, t);
  vec3 bump = emboss(n, t, b, vec2(-r.x, r.y), 1.5);
  float m = texture2D(tNoise, vP.xz / 11. + vP.y / 17.).r;
  float low = exp(-max(vData.x, 0.) * .42);
  float moss = smoothstep(.34, .62, vData.w * (low * .75 + max(n.y, 0.) * .95 + .12 * max(n.x, 0.)) + (m - .5) * .8 + (c.a - .5) * .25);
  vec4 mc = skin(vUv * 1.6 + .2, MOSS);
  vec3 col = mix(c.rgb * mix(.72, 1.12, vTint.x), mc.rgb * .82, moss);
  float ao = mix(mix(1., r.z, .85), 1., moss * .5) * (.62 + .38 * smoothstep(-.1, 1.4, vData.x));
  Skin s = Skin(col, .92, 0., ao, 0., vData.z * .82, .08);
  return shade(vP, bump, v, s, sunShadow(vP, n, vData.z * .8), 1.);
}
#endif`,
    { own: { uRange: { value: range } } },
  );
}

const cutout = /* glsl */ `
uniform sampler2DArray tLeaf;
float edge(float a, vec2 uv) {
  // Leaves would thin out in the distance without a little help.
  vec2 dx = dFdx(uv * 1024.), dy = dFdy(uv * 1024.);
  float level = max(0., .5 * log2(max(dot(dx, dx), dot(dy, dy))));
  return a * (1. + level * .24);
}
`;
export function leafSurface(shared: Uniforms, range: number[], defines: Record<string, string> = {}) {
  return surface(
    shared,
    /* glsl */ `${placed}
void main() {
  vec3 root = (modelMatrix * vec4(aPlace.xyz, 1.)).xyz;
  ${fadeCode}
  mat2 turn = turnTo(aSpin.x);
  float age = aSpin.w > 0. ? clamp((uTime - aSpin.w) / 2.4, 0., 1.) : 1.;
  float born = 1. - pow(1. - age, 3.) * cos(age * 5.);
  vec3 p = position * aPlace.w * born;
  p.xz = turn * p.xz;
  vec3 n = normal; n.xz = turn * n.xz;
  p = sway(root + p, root, data.x * aPlace.w, data.y, data.z);
  #ifdef LOW
  // Grass and ferns bow away from whoever walks through them.
  vec2 off = p.xz - uEye.xz;
  float near = exp(-dot(off, off) * 1.6) * smoothstep(0., .5, position.y);
  p.xz += normalize(off + 1e-3) * near * .34; p.y -= near * .22;
  #endif
  vP = p; vN = n; vUv = uv; vData = vec4(data.w, position.y, aSpin.z, 0.);
  float h = fract(aSpin.y * 7.13);
  vTint = mix(vec3(.72, .8, .62), vec3(1.2, 1.02, .7), aSpin.y) * (.86 + .28 * h);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
    /* glsl */ `${fading}${cutout}
void cut() {
  if (thinned()) discard;
  #ifdef DEPTH
  if (texture(tLeaf, vec3(vUv, vData.x)).a < .4) discard;
  #endif
}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec4 c = texture(tLeaf, vec3(vUv, vData.x));
  float e = edge(c.a, vUv);
  a = clamp((e - .42) / max(fwidth(e), 1e-4) + .5, 0., 1.);
  if (a < .04) discard;
  a *= smoothstep(0., .04, abs(vFade));
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  #ifdef LOW
  float ao = mix(.6, 1., smoothstep(0., .4, vData.y));
  vec3 col = c.rgb;
  // Blossoms keep their own colour.
  float petal = smoothstep(.05, .22, max(c.r, c.b) - c.g * .82);
  col *= mix(vTint, vec3(1.), petal);
  Skin s = Skin(col * mix(1.05, 1.35, petal), .86, 0., ao, .75, vData.z * .8, .45);
  #else
  float depth = texture2D(tNoise, vP.xz / 23.).g;
  Skin s = Skin(c.rgb * vTint * (.8 + .4 * depth), .74, 0., .62 + .38 * depth, .9, vData.z * .3, .35);
  #endif
  return shade(vP, n, v, s, sunShadow(vP, n, vData.z * .6), 1.);
}
#endif`,
    { side: DoubleSide, own: { uRange: { value: range } }, defines, coverage: true },
  );
}

// Far trees are photographs of the near ones, taken from eight sides.
export function distantTreeSurface(shared: Uniforms, range: number[]) {
  return surface(
    shared,
    /* glsl */ `${placed}
attribute vec4 aCard;    // half width, height, row, unused
varying vec2 vUv2; varying float vBlend; varying vec2 vTurn;
void main() {
  vec3 root = (modelMatrix * vec4(aPlace.xyz, 1.)).xyz;
  ${fadeCode}
  vec2 to = normalize(uEye.xz - root.xz), side = vec2(to.y, -to.x);
  float size = aPlace.w;
  vec3 p = root + vec3(side.x, 0., side.y) * position.x * aCard.x * size;
  p.y += (position.y * (aCard.y + 1.) - 1.) * size;
  // Step towards the eye so a card never sinks into the hill behind it.
  p.xz += to * aCard.x * size * .3;
  float a = atan(to.x, to.y) - aSpin.x;
  float f = fract(a / 6.2831853) * 8., i = floor(f);
  vBlend = f - i;
  vec2 cell = vec2(position.x * .5 + .5, position.y) * .984 + .008;
  vUv = (cell + vec2(i, aCard.z)) / 8.;
  vUv2 = (cell + vec2(mod(i + 1., 8.), aCard.z)) / 8.;
  vTurn = vec2(cos(aSpin.x), sin(aSpin.x));
  vP = p; vN = vec3(to.x, .3, to.y); vData = vec4(0., position.y, aSpin.z, 0.);
  vTint = mix(vec3(.72, .8, .62), vec3(1.2, 1.02, .7), aSpin.y) * (.86 + .28 * fract(aSpin.y * 7.13));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
    /* glsl */ `${fading}
uniform sampler2D tFarColour; uniform sampler2D tFarNormal;
varying vec2 vUv2; varying float vBlend; varying vec2 vTurn;
void cut() { if (thinned()) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec2 at = weave(gl_FragCoord.yx + 7.) < vBlend ? vUv2 : vUv;
  // The two views sit far apart, so the level of detail is worked out by hand.
  vec2 dx = dFdx(vUv * 2048.), dy = dFdy(vUv * 2048.);
  float level = clamp(.5 * log2(max(dot(dx, dx), dot(dy, dy))), 0., 4.);
  vec4 c = textureLod(tFarColour, at, level);
  if (c.a < .4 - level * .035) discard;
  vec3 n = textureLod(tFarNormal, at, level).xyz * 2. - 1.;
  n.xz = mat2(vTurn.x, -vTurn.y, vTurn.y, vTurn.x) * n.xz;
  n = normalize(n);
  vec3 v = normalize(uEye - vP);
  float leafy = smoothstep(.0, .06, c.g - c.b);
  Skin s = Skin(c.rgb / max(c.a, .4) * mix(vec3(1.), vTint, leafy), .85, 0., mix(.45, .95, vData.y), .55 * leafy, vData.z * mix(.8, .15, vData.y), .3);
  return shade(vP, n, v, s, sunShadow(vP, n, vData.z * mix(.85, .1, vData.y)), 1.);
}
#endif`,
    { side: DoubleSide, own: { uRange: { value: range } } },
  );
}

export function stoneSurface(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
attribute vec4 face;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vData = data; vFace = face;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  // Every block has soft, chipped edges.
  vec4 big = texture2D(tNoise, vP.xz / 13. + vP.y / 19.);
  vec4 c = skin(vUv * .8, STONE);
  vec3 r = relief(vUv * .8, STONE);
  vec3 t = normalize(abs(n.y) > .9 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), n)), b = cross(n, t);
  vec2 rim = vFace.zw - abs(vFace.xy);
  float chip = .022 + .05 * c.a * big.b;
  vec2 bevel = (1. - smoothstep(vec2(0.), vec2(chip + .03), rim)) * sign(vFace.xy);
  vec3 bump = normalize(n + (t * (bevel.x * .85 + r.x * 1.1) + b * (bevel.y * .85 + r.y * 1.1)));
  float joint = smoothstep(0., .035, min(rim.x, rim.y));
  vec3 col = c.rgb * mix(vec3(.72, .74, .78), vec3(1.1, 1.02, .9), vData.x);
  // Rain darkens the stone in streaks below every ledge.
  float streak = texture2D(tNoise, vec2((vP.x + vP.z) / 3.1, vP.y / 41.)).a;
  col *= mix(1., .55, smoothstep(.5, .75, streak) * (1. - abs(n.y)));
  float green = vData.y * (max(n.y, 0.) * 1.1 + .34) + (big.r - .5) * .9 + (.5 - joint * .5) * .5;
  float moss = smoothstep(.42, .7, green);
  vec4 mc = skin(vUv * 1.3 + .4, MOSS);
  col = mix(col, mc.rgb * .9, moss);
  bump = normalize(mix(bump, n, moss * .5));
  float ao = vData.z * mix(1., r.z, .7) * mix(.42, 1., joint);
  float damp = smoothstep(1.2, -.2, vP.y) * vData.w;
  Skin s = Skin(col * (1. - damp * .55), mix(.88, .4, damp), 0., ao, 0., 0., .04);
  return shade(vP, bump, v, s, sunShadow(vP, n, 0.), 1.);
}
#endif`,
    { side: DoubleSide },
  );
}

export function caveSurface(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = normal; vData = data;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData;
uniform vec4 uWell[2];
void cut() { if (vData.x > 0.) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP), b; float h;
  vec4 m = texture2D(tNoise, vP.xz / 27. + vP.y / 31.);
  vec4 c = tri(vP, n, .25, ROCK, b, h, 1.7);
  vec4 g = skin(vP.xz * .5, GRAVEL);
  float flat_ = smoothstep(.62, .85, n.y + (g.a - .5) * .3);
  c = mix(c, g, flat_);
  vec3 gr = relief(vP.xz * .5, GRAVEL);
  b = normalize(mix(b, n + vec3(gr.x, 0., gr.y), flat_));
  float daylight = vData.y;
  float moss = smoothstep(.45, .7, daylight * .9 + (m.g - .5) + max(n.y, 0.) * .15) * step(.02, daylight);
  c.rgb = mix(c.rgb * vec3(.8, .84, .9), skin(vP.xz * .7, MOSS).rgb, moss);
  float wet = smoothstep(.45, .7, m.r);
  Skin s = Skin(c.rgb * (1. - wet * .35), mix(.8, .3, wet), 0., mix(1., h, .85) * vData.z, 0., 0., .02);
  float beam = 0.;
  for (int i = 0; i < 2; i++) if (uWell[i].w > 0.) beam = max(beam, smoothstep(uWell[i].w * 1.15, uWell[i].w * .5, length(vP.xz - uWell[i].xz)));
  vec3 lit = shade(vP, b, v, s, 0., daylight * .8 + .012);
  // Daylight falls straight down the shaft and spills outward.
  vec3 sky = uZenith * 2.6 + uHorizon * 1.4 + uLightCol * .22;
  lit += s.albedo * sky * (beam * max(b.y, 0.) * 1.5 + vData.w * .3 * s.ao);
  return lit;
}
#endif`,
    { side: DoubleSide },
  );
}
