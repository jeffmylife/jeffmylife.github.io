import {
  AdditiveBlending,
  Camera,
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LessEqualCompare,
  LinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
  type Object3D,
} from "three";
import type { Artwork } from "./artwork";
import { common } from "./glsl";
import type { Hours } from "./hours";
import type { Uniforms } from "./surfaces";

const quad = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }";

const heavens = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 uUnproject;
uniform mat4 uProject;
uniform float uMist;
uniform float uCover;    // canopy over the eye
uniform float uInside;   // underground
uniform float uFlood;    // how much low mist fills the valley
uniform vec4 uTorch;
uniform vec3 uTorchCol;
uniform vec4 uFlame;
uniform vec3 uFlameCol;
varying vec2 vUv;
vec3 point(vec2 uv, float depth) {
  vec4 p = uUnproject * vec4(vec3(uv, depth) * 2. - 1., 1.);
  return p.xyz / p.w;
}
vec3 air(vec3 d) {
  float up = max(d.y, 0.);
  vec3 c = mix(uHorizon, uZenith, 1. - exp(-up * 3.6));
  float toward = max(dot(normalize(vec3(d.x, d.y * .6, d.z)), uSunDir), 0.);
  c += uGlow * (pow(toward, 5.) * .55 + pow(toward, 26.) * .7) * exp(-up * 2.2);
  c += uLightCol * uNight * pow(max(dot(d, uMoonDir), 0.), 18.) * .08;
  return c;
}
float starfield(vec3 d) {
  vec3 q = d * 210., i = floor(q);
  float s = 0.;
  vec3 f = fract(q) - .5;
  float h = fract(sin(dot(i, vec3(12.99, 78.23, 37.72))) * 43758.5453);
  if (h > .9935) s = smoothstep(.32, 0., length(f)) * (h - .9935) * 170.;
  return s;
}
vec4 clouds(vec3 d) {
  if (d.y < .015) return vec4(0.);
  vec2 p = d.xz / (d.y + .16);
  vec2 drift = uWind.xy * uTime * .0011;
  float broad = texture2D(tNoise, p * .055 + drift).r;
  float fine = texture2D(tNoise, p * .19 + drift * 1.7 + broad * .05).g;
  float wisps = texture2D(tNoise, p * .6 + drift * 2.6).b;
  float m = broad * .62 + fine * .27 + wisps * .13;
  float a = smoothstep(.47, .72, m);
  vec2 to = normalize(uLightDir.xz + 1e-3) * .05;
  float lit = texture2D(tNoise, (p + to * 5.) * .055 + drift).r * .62 + texture2D(tNoise, (p + to * 2.) * .19 + drift * 1.7 + broad * .05).g * .27;
  float edge = clamp((m - .1 * wisps - lit) * 3.4 + .5, 0., 1.);
  float toward = pow(max(dot(d, uLightDir), 0.), 7.);
  vec3 c = mix(uZenith * .8 + uHorizon * .45, uHorizon * 1.05 + uLightCol * .16 + uGlow * .5, edge);
  c += uLightCol * toward * (1. - a) * .3;
  return vec4(c, a * smoothstep(.015, .16, d.y) * .88);
}
vec3 heaven(vec3 d) {
  vec3 c = air(d);
  if (uNight > .01) {
    float band = pow(1. - abs(dot(d, normalize(vec3(.5, .42, -.75)))), 7.);
    c += vec3(.72, .82, 1.) * starfield(d) * uNight * smoothstep(.02, .3, d.y) * 1.1;
    c += vec3(.016, .02, .032) * band * (.4 + texture2D(tNoise, d.xz * 1.7).r) * uNight * smoothstep(0., .4, d.y);
    vec3 e = d - uMoonDir;
    float disc = length(e);
    if (disc < .05) {
      float seas = texture2D(tNoise, (d.xy + d.z) * 4.3).r;
      c = mix(c, vec3(.92, .94, .9) * (.72 + .5 * seas) * 1.5, smoothstep(.0245, .0225, disc) * uNight);
    }
    c += vec3(.32, .42, .55) * exp(-disc * 24.) * .16 * uNight;
  }
  float sun = dot(d, uSunDir);
  c += uLightCol * (1. - uNight) * (smoothstep(.99985, .99993, sun) * 9. + pow(max(sun, 0.), 900.) * .5);
  vec4 k = clouds(d);
  return mix(c, k.rgb, k.a);
}
// Mist thins with height and collects over water.
vec2 veil(vec3 from, vec3 d, float dist) {
  float h = 46., base = uMist * .00105;
  float k = d.y / h;
  float a = base * exp(-max(from.y, 0.) / h) * (abs(k * dist) > 1e-3 ? (1. - exp(-clamp(k * dist, -20., 40.))) / k : dist);
  float hl = 7.5, kl = d.y / hl;
  float b = uFlood * .0105 * exp(-max(from.y - .5, 0.) / hl) * (abs(kl * dist) > 1e-3 ? (1. - exp(-clamp(kl * dist, -8., 40.))) / kl : dist);
  return vec2(a, b);
}
float halo(vec3 from, vec3 d, float dist, vec3 at) {
  vec3 q = from - at;
  float b = dot(q, d), c = sqrt(max(dot(q, q) - b * b, .012));
  return (atan((dist + b) / c) - atan(b / c)) / c;
}
`;

export class Gaze {
  // The player's surroundings, eased by the game.
  mist = 1;
  flood = 0.3;
  cover = 0;
  inside = 0;
  exposure = 1;
}

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  // Fire, sparks and the player's own arms are drawn over the finished air.
  readonly over = new Scene();
  readonly camera = new PerspectiveCamera(68, 1, 0.14, 5200);
  readonly shared: Uniforms;
  readonly gaze = new Gaze();
  private readonly lens = new Camera();
  private readonly skyClear = new Color();
  private readonly canvasScene = new Scene();
  private readonly sheet: Mesh;
  private near;
  private far;
  private torch;
  private world!: WebGLRenderTarget;
  private aired!: WebGLRenderTarget;
  private shafts!: WebGLRenderTarget;
  private hush!: WebGLRenderTarget;
  private blooms: WebGLRenderTarget[] = [];
  private readonly nearCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly farCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly torchCam = new PerspectiveCamera(118, 1, 0.16, 20);
  private readonly airPass;
  private readonly shaftPass;
  private readonly hushPass;
  private readonly downPass;
  private readonly upPass;
  private readonly finish;
  private frame = 0;
  private readonly farAt = new Vector3(1e9, 0, 0);
  private readonly farDir = new Vector3();
  private readonly size = new Vector2(1, 1);
  private readonly bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  readonly emberData = new Uint8Array(32 * 32 * 4);
  readonly emberTex: DataTexture;
  readonly emberOrigin = new Vector4(0, 0, 32 * 128, 0);
  torchLit = true;
  brightness = 1;

  constructor(
    canvas: HTMLCanvasElement,
    readonly hours: Hours,
    readonly light: boolean,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: false,
      alpha: false,
      depth: false,
      powerPreference: "high-performance",
    });
    this.renderer.autoClear = false;
    this.renderer.info.autoReset = false;
    this.renderer.setClearColor(0x000000, 1);
    const map = (size: number) => {
      const t = new WebGLRenderTarget(size, size, { count: 1, depthBuffer: true, generateMipmaps: false });
      t.depthTexture = new DepthTexture(size, size, UnsignedIntType);
      t.depthTexture.compareFunction = LessEqualCompare;
      t.depthTexture.minFilter = t.depthTexture.magFilter = LinearFilter;
      return t;
    };
    this.near = map(light ? 1024 : 2048);
    this.far = map(light ? 1024 : 2048);
    this.torch = map(light ? 512 : 1024);
    const v = (value: unknown) => ({ value });
    this.shared = {
      uTime: v(0),
      uEye: v(new Vector3()),
      uLightDir: v(hours.light),
      uLightCol: v(hours.lightCol),
      uZenith: v(hours.zenith),
      uHorizon: v(hours.horizon),
      uGlow: v(hours.glow),
      uSunDir: v(hours.sun),
      uMoonDir: v(hours.moon),
      uNight: v(0),
      uWind: v(new Vector4(0.8, 0.6, 0.55, 0)),
      tNoise: v(null),
      tSkin: v(null),
      tRelief: v(null),
      tLeaf: v(null),
      tNear: v(this.near.depthTexture),
      tFar: v(this.far.depthTexture),
      tTorch: v(this.torch.depthTexture),
      mNear: v(new Matrix4()),
      mFar: v(new Matrix4()),
      mTorch: v(new Matrix4()),
      uShadowBlur: v(0.0009),
      uTorch: v(new Vector4()),
      uTorchCol: v(new Color(1, 0.46, 0.15)),
      uTorchShadow: v(1),
      uFlame: v(new Vector4()),
      uFlameCol: v(new Color(0.42, 1, 0.72)),
      uLamps: v(Array.from({ length: 6 }, () => new Vector4())),
      uLampCol: v(Array.from({ length: 6 }, () => new Color())),
      uMouth: v(Array.from({ length: 4 }, () => new Vector4())),
      uWell: v(Array.from({ length: 2 }, () => new Vector4())),
    };
    const S = this.shared;
    const air: Uniforms = {
      ...S,
      tDepth: v(null),
      uUnproject: v(new Matrix4()),
      uProject: v(new Matrix4()),
      uMist: v(1),
      uFlood: v(0),
      uCover: v(0),
      uInside: v(0),
    };
    const pass = (uniforms: Uniforms, fragmentShader: string) =>
      new ShaderMaterial({
        uniforms,
        vertexShader: quad,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    this.emberTex = new DataTexture(this.emberData, 32, 32, RGBAFormat, UnsignedByteType);
    this.emberTex.minFilter = LinearFilter;
    this.emberTex.magFilter = LinearFilter;
    this.emberTex.wrapS = ClampToEdgeWrapping;
    this.emberTex.wrapT = ClampToEdgeWrapping;
    this.emberTex.needsUpdate = true;

    this.shaftPass = pass(
      { ...air, tEmber: v(this.emberTex), uFieldOrigin: v(this.emberOrigin) },
      common +
        "precision highp sampler2DShadow; uniform sampler2DShadow tNear; uniform mat4 mNear; uniform sampler2DShadow tFar; uniform mat4 mFar; uniform vec4 uWell[2]; uniform sampler2D tEmber; uniform vec4 uFieldOrigin;" +
        heavens +
        /* glsl */ `
void main() {
  vec3 p = point(vUv, texture2D(tDepth, vUv).r), d = p - uEye;
  float dist = length(d), reach = min(dist, 92.);
  d /= dist;
  float lit = 0., well = 0., n = ${light ? "9." : "18."}, jitter = weave(gl_FragCoord.xy + uTime * 0.);
  for (float i = 0.; i < n; i++) {
    float t = (i + jitter) / n; t *= t;
    vec3 q = uEye + d * reach * t;
    float w = 2. * sqrt(t);
    vec3 c = (mNear * vec4(q, 1.)).xyz, e = abs(c - .5);
    float s = 1.;
    if (max(e.x, max(e.y, e.z)) < .49) s = texture(tNear, c);
    else { c = (mFar * vec4(q, 1.)).xyz; e = abs(c - .5); if (max(e.x, max(e.y, e.z)) < .49) s = texture(tFar, c); }
    float drift = .35 + 1.3 * texture2D(tNoise, q.xz * .017 + q.y * .021 - uWind.xy * uTime * .006).r;
    lit += s * w * drift;
    for (int k = 0; k < 2; k++) {
      vec4 z = uWell[k];
      if (z.w > 0. && q.y < z.y + 6.) well += w * drift * smoothstep(z.w * (1.1 + max(z.y - q.y, 0.) * .035), z.w * .5, length(q.xz - z.xz)) * step(z.y - 24., q.y);
    }
  }
  // Tier 3 volumetric crowd glow marched into the two spare channels of this pass.
  float emberGlow = 0., emberWarm = 0.;
  if (uFieldOrigin.w > .5 && dist > 130.) {
    float farReach = min(dist, 2400.);
    for (float i = 0.; i < 7.; i++) {
      float u = (i + jitter) / 7.;
      float r = mix(140., farReach, u * u);
      vec3 q = uEye + d * r;
      vec2 fuv = (q.xz - uFieldOrigin.xy) / uFieldOrigin.z;
      if (fuv.x >= 0. && fuv.x <= 1. && fuv.y >= 0. && fuv.y <= 1.) {
        vec4 ef = texture2D(tEmber, fuv);
        if (ef.a > .01) {
          float dens = ef.a * ef.a;
          float hFade = exp(-max(q.y - 22., 0.) / 120.) * smoothstep(-45., 5., q.y);
          float shimmer = .72 + .45 * texture2D(tNoise, q.xz * .0025 - vec2(0., uTime * .012)).r;
          float g = dens * hFade * shimmer * (.25 + .75 * u);
          emberGlow += g;
          emberWarm += g * ef.r;
        }
      }
    }
    emberGlow *= .55;
  }
  gl_FragColor = vec4(lit / n * reach, well / n * reach, emberGlow, clamp(emberWarm / max(emberGlow * 1.82, 1e-4), 0., 1.));
}`,
    );
    this.hushPass = pass(
      { ...air },
      common +
        heavens +
        /* glsl */ `
void main() {
  vec2 px = 1. / vec2(textureSize(tDepth, 0)), mid = (floor(vUv / px + .25) + .5) * px;
  float z = texture2D(tDepth, mid).r;
  if (z > .99999) { gl_FragColor = vec4(1.); return; }
  vec3 p = point(mid, z);
  vec3 a = point(mid + vec2(px.x, 0.), texture2D(tDepth, mid + vec2(px.x, 0.)).r) - p, a2 = p - point(mid - vec2(px.x, 0.), texture2D(tDepth, mid - vec2(px.x, 0.)).r);
  vec3 b = point(mid + vec2(0., px.y), texture2D(tDepth, mid + vec2(0., px.y)).r) - p, b2 = p - point(mid - vec2(0., px.y), texture2D(tDepth, mid - vec2(0., px.y)).r);
  vec3 n = normalize(cross(dot(a, a) < dot(a2, a2) ? a : a2, dot(b, b) < dot(b2, b2) ? b : b2));
  float dist = distance(p, uEye), r = clamp(.62 / dist, .006, .16), turn = weave(gl_FragCoord.xy) * 6.283, sum = 0.;
  for (float i = 0.; i < 8.; i++) {
    float t = (i + .6) / 8., g = turn + i * 2.4;
    vec2 at = mid + vec2(cos(g), sin(g) * 1.6) * r * t;
    vec3 q = point(at, texture2D(tDepth, at).r) - p;
    float l = length(q);
    sum += max(dot(n, q / (l + 1e-4)) - .1, 0.) * smoothstep(1.7, .3, l);
  }
  gl_FragColor = vec4(clamp(1. - sum * .27, 0., 1.));
}`,
    );
    this.airPass = pass(
      { ...air, tWorld: v(null), tShafts: v(null), tHush: v(null), uTexel: v(new Vector2()) },
      common +
        heavens +
        /* glsl */ `
uniform sampler2D tWorld; uniform sampler2D tShafts; uniform sampler2D tHush; uniform vec2 uTexel;
vec3 fogged(vec3 c, vec3 from, vec3 d, float dist, float shaft) {
  vec2 t = veil(from, d, dist);
  vec3 tint = air(normalize(vec3(d.x, max(d.y, 0.) * .35 + .03, d.z)));
  float shade = uCover * exp(-dist / 75.);
  vec3 low = mix(uHorizon * .62 + uZenith * .75, tint, .45);
  float hold = exp(-(t.x + t.y) * (1. - uInside));
  vec3 veilCol = (tint * t.x + low * t.y) / max(t.x + t.y, 1e-5) * (1. - shade * .8);
  c = mix(veilCol, c, hold);
  float phase = .35 + 1.9 * pow(max(dot(d, uLightDir), 0.), 6.);
  float thick = (.00035 + .0021 * uCover + .0014 * uFlood) * (.4 + .6 * uMist);
  c += uLightCol * phase * shaft * thick * (1. - uInside);
  return c;
}
vec3 reflected(vec3 p, vec3 r) {
  // Follow the reflection across the picture until it meets something.
  vec3 sky = heaven(normalize(vec3(r.x, abs(r.y), r.z)));
  float stepLen = .6, t = .3 + weave(gl_FragCoord.xy) * .7, last = 0.;
  for (int i = 0; i < 26; i++) {
    vec3 q = p + r * t;
    vec4 c = uProject * vec4(q, 1.);
    if (c.w <= 0.) break;
    vec2 uv = c.xy / c.w * .5 + .5;
    if (uv.x < 0. || uv.x > 1. || uv.y > 1. || uv.y < 0.) break;
    float z = texture2D(tDepth, uv).r;
    if (z < 1.) {
      vec3 s = point(uv, z);
      float ahead = distance(q, uEye) - distance(s, uEye);
      if (ahead > 0. && ahead < stepLen * 2.6 + t * .1 && s.y > .02) {
        float a = last, b = t;
        for (int k = 0; k < 4; k++) {
          float m = (a + b) * .5;
          vec4 w = uProject * vec4(p + r * m, 1.);
          vec2 u = w.xy / w.w * .5 + .5;
          if (distance(p + r * m, uEye) > distance(point(u, texture2D(tDepth, u).r), uEye)) { b = m; uv = u; } else a = m;
        }
        vec2 e = smoothstep(vec2(0.), vec2(.09), uv) * smoothstep(vec2(1.), vec2(.93), uv);
        vec3 hit = texture2D(tWorld, uv).rgb;
        vec3 sp = point(uv, texture2D(tDepth, uv).r);
        hit = fogged(hit, uEye, normalize(sp - uEye), distance(sp, uEye), 0.);
        return mix(sky, hit, e.x * e.y);
      }
    }
    last = t;
    t += stepLen;
    stepLen *= 1.24;
  }
  return sky;
}
vec2 ripple(vec2 p, float d) {
  float t = uTime * .02;
  vec2 a = texture2D(tNoise, p * .06 + vec2(t, t * .6)).rg - .5;
  vec2 b = texture2D(tNoise, p * .21 - vec2(t * 1.3, -t)).gb - .5;
  vec2 c = texture2D(tNoise, p * .02 - t * .1).rb - .5;
  return (a * .05 + b * .042 * exp(-d * .03) + c * .02) * (.55 + uWind.z * .7);
}
void main() {
  float z = texture2D(tDepth, vUv).r;
  vec3 p = point(vUv, z), d = p - uEye;
  float dist = length(d);
  d /= dist;
  vec3 c;
  vec4 raw = texture2D(tWorld, vUv);
  // Soften the shafts with their neighbours at the same depth.
  vec4 shaft = vec4(0.); float weight = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 o = (vec2(float(i & 1), float(i >> 1)) - .5) * uTexel * 5.;
    float w = 1. / (1. + abs(distance(point(vUv + o, texture2D(tDepth, vUv + o).r), uEye) - dist) * .4);
    shaft += texture2D(tShafts, vUv + o) * w; weight += w;
  }
  shaft /= weight;
  bool sky = z > .99999;
  if (sky) { c = heaven(d) * (1. - uInside * .3); dist = 5000.; }
  else {
    float hush = 0.;
    for (int i = 0; i < 4; i++) hush += texture2D(tHush, vUv + (vec2(float(i & 1), float(i >> 1)) - .5) * uTexel * 3.4).r * .25;
    c = raw.rgb * mix(1., hush, exp(-dist * .012));
  }
  float s = (0. - uEye.y) / d.y;
  if (s > 0. && s < dist && uInside < .5 && s < 4200.) {
    vec3 w = uEye + d * s;
    vec2 e = ripple(w.xz, s);
    vec3 n = normalize(vec3(e.x, 1., e.y));
    float depth = sky ? 60. : (dist - s) * -d.y;
    vec2 uv = vUv + e * .55 * min(depth, 1.) / (1. + s * .06);
    vec3 under = point(uv, texture2D(tDepth, uv).r);
    if (under.y > .02) { uv = vUv; under = p; }
    float thick = max(0., distance(under, uEye) - s);
    vec3 bed = sky ? vec3(0.) : texture2D(tWorld, uv).rgb;
    vec3 soak = exp(-thick * vec3(.62, .3, .27));
    vec3 body = (uHorizon * .3 + uZenith * .3 + uLightCol * .045 * max(uLightDir.y, 0.)) * vec3(.13, .28, .25);
    vec3 water = mix(body, bed, soak);
    vec3 r = reflect(d, n);
    r.y = abs(r.y) + .004;
    float f = .025 + .975 * pow(1. - max(dot(-d, n), 0.), 5.);
    vec3 shine = reflected(w, normalize(r));
    vec3 half_ = normalize(uLightDir - d);
    shine += uLightCol * pow(max(dot(n, half_), 0.), 620.) * 26. * (1. - uCover * .7);
    water = mix(water, shine, clamp(f * 1.12, 0., 1.));
    // The torch glitters along the ripples between you and it.
    vec3 tl = uTorch.xyz - w, fl = uFlame.xyz - w;
    water += uTorchCol * uTorch.w * pow(max(dot(n, normalize(normalize(tl) - d)), 0.), 260.) * 5. / (1. + dot(tl, tl) * .1);
    water += uFlameCol * uFlame.w * pow(max(dot(n, normalize(normalize(fl) - d)), 0.), 200.) * 5. / (1. + dot(fl, fl) * .06);
    float shore = smoothstep(.0, .22, depth);
    c = mix(c, water, shore);
    dist = s;
  }
  c = sky && dist > 4500. ? c + uLightCol * shaft.x * .0005 * (.35 + 1.9 * pow(max(dot(d, uLightDir), 0.), 6.)) * (.5 + uCover) : fogged(c, uEye, d, dist, shaft.x);
  c += (uZenith * 2.4 + uHorizon * 1.5 + uLightCol * .2) * shaft.y * .009;
  if (shaft.z > 1e-4) {
    vec3 eCol = mix(vec3(.55, .72, 1.), vec3(1., .46, .14), clamp(shaft.w, .22, 1.));
    c += eCol * shaft.z * (.38 + 1.65 * uNight) * (1. - uInside);
  }
  float damp = (.004 + .009 * uFlood + .008 * uCover + .008 * uInside) * (.6 + .4 * uMist);
  if (uTorch.w > .01) c += uTorchCol * uTorch.w * halo(uEye, d, dist, uTorch.xyz) * damp * .03;
  if (uFlame.w > .01) c += uFlameCol * uFlame.w * halo(uEye, d, dist, uFlame.xyz) * damp * .16;
  // One bad pixel must never spread through the glow.
  if (!(c.r + c.g + c.b < 1e5)) c = vec3(0.);
  gl_FragColor = vec4(max(c, 0.), 1.);
}`,
    );
    const filter = "uniform sampler2D tFrom; uniform vec2 uTexel; varying vec2 vUv;\n";
    this.downPass = pass(
      { tFrom: v(null), uTexel: v(new Vector2()), uFirst: v(0) },
      filter +
        /* glsl */ `uniform float uFirst;
vec3 at(float x, float y) { vec3 c = min(texture2D(tFrom, vUv + vec2(x, y) * uTexel).rgb, 60.); return uFirst > .5 ? c / (1. + max(c.r, max(c.g, c.b)) * .12) : c; }
void main() {
  vec3 c = at(0., 0.) * .25;
  c += (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .125;
  c += (at(-2., 0.) + at(2., 0.) + at(0., 2.) + at(0., -2.)) * .0625;
  gl_FragColor = vec4(c, 1.);
}`,
    );
    this.upPass = pass(
      { tFrom: v(null), uTexel: v(new Vector2()), uGain: v(1) },
      filter +
        /* glsl */ `uniform float uGain;
vec3 at(float x, float y) { return texture2D(tFrom, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = at(0., 0.) * .25 + (at(-1., 0.) + at(1., 0.) + at(0., 1.) + at(0., -1.)) * .125 + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .0625;
  gl_FragColor = vec4(c * uGain, 1.);
}`,
    );
    // Each level is added to the sharper one above it.
    this.upPass.blending = AdditiveBlending;
    this.upPass.transparent = true;
    this.finish = pass(
      {
        tFrom: v(null),
        tBloom: v(null),
        uTexel: v(new Vector2()),
        uExposure: v(1),
        uTime: S.uTime,
        uRush: v(0),
        uVeil: v(0),
        uAspect: v(1),
        uSharp: v(0.28),
      },
      filter +
        /* glsl */ `
uniform sampler2D tBloom; uniform float uExposure, uTime, uRush, uVeil, uAspect, uSharp;
vec3 tone(vec3 x) {
  // A filmic curve that lets bright colours soften instead of clipping.
  const mat3 into = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 back = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  x = into * x;
  x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081);
  x = clamp(back * x, 0., 1.);
  float l = dot(x, vec3(.2126, .7152, .0722));
  // Shadows lean cool and lights lean warm.
  x *= mix(vec3(.93, 1., 1.09), vec3(1.03, 1., .95), smoothstep(0., .6, l));
  return pow(max(x, 0.), vec3(1. / 2.2));
}
vec3 take(vec2 uv) { return texture2D(tFrom, uv).rgb; }
float luma(vec3 c) { c = c * uExposure; return dot(c / (1. + c), vec3(.3, .59, .11)); }
void main() {
  vec2 from = vUv - .5;
  vec3 c;
  if (uRush > .004) {
    c = vec3(0.);
    // Speed streaks towards the edges and leaves the middle clear.
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), pull = uRush * .19 * smoothstep(.04, .5, length(from));
    for (float i = 0.; i < 14.; i++) c += take(.5 + from * (1. - pull * (i + jitter) / 14.)) / 14.;
  } else {
    // Fine edges are smoothed, everything else is gently sharpened.
    vec3 m = take(vUv), n = take(vUv + vec2(0., uTexel.y)), s = take(vUv - vec2(0., uTexel.y)), e = take(vUv + vec2(uTexel.x, 0.)), w = take(vUv - vec2(uTexel.x, 0.));
    float lm = luma(m), ln = luma(n), ls = luma(s), le = luma(e), lw = luma(w);
    float lo = min(lm, min(min(ln, ls), min(le, lw))), hi = max(lm, max(max(ln, ls), max(le, lw)));
    vec2 dir = vec2(ls - ln, le - lw);
    float range = hi - lo;
    if (range > max(.03, hi * .14)) {
      dir = normalize(vec2(dir.x, dir.y) + 1e-5) * uTexel;
      c = mix(m, (take(vUv + dir * .75) + take(vUv - dir * .75)) * .5, .62);
    } else c = max(m + (m * 4. - n - s - e - w) * uSharp * .25, 0.);
  }
  c = mix(c, texture2D(tBloom, vUv).rgb * .3, .16);
  float edge = dot(from * vec2(mix(1., uAspect, .5), 1.), from * vec2(mix(1., uAspect, .5), 1.));
  c *= mix(1., .62, smoothstep(.12, .72, edge));
  c = tone(c * uExposure);
  float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(.06711056, .00583715)))) - .5;
  c += g * .0085;
  c *= 1. - uVeil;
  gl_FragColor = vec4(c, 1.);
}`,
    );
    this.sheet = new Mesh(new PlaneGeometry(2, 2), this.airPass);
    this.sheet.frustumCulled = false;
    this.canvasScene.add(this.sheet);
    this.camera.layers.enable(0);
    this.nearCam.layers.set(1);
    this.farCam.layers.set(2);
    this.torchCam.layers.set(1);
    // Shadow maps must exist before anything reads them.
    for (const t of [this.near, this.far, this.torch]) {
      this.renderer.setRenderTarget(t);
      this.renderer.clear();
    }
  }

  set art(a: Artwork) {
    this.shared.tNoise.value = a.noise;
    this.shared.tSkin.value = a.skin;
    this.shared.tRelief.value = a.relief;
    this.shared.tLeaf.value = a.leaf;
  }

  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false);
    this.scale(1);
  }
  scale(amount: number) {
    const out = this.renderer.getDrawingBufferSize(new Vector2());
    const w = Math.max(2, Math.round(out.x * amount)),
      h = Math.max(2, Math.round(out.y * amount));
    if (w === this.size.x && h === this.size.y && this.world) return;
    this.size.set(w, h);
    for (const t of [this.world, this.aired, this.shafts, this.hush, ...this.blooms]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    const plain = {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
    } as const;
    this.world = new WebGLRenderTarget(w, h, { type: HalfFloatType, samples: this.light ? 2 : 4 });
    this.world.depthTexture = new DepthTexture(w, h, FloatType);
    this.world.depthTexture.minFilter = this.world.depthTexture.magFilter = NearestFilter;
    this.aired = new WebGLRenderTarget(w, h, plain);
    this.shafts = new WebGLRenderTarget(Math.ceil(w / 3), Math.ceil(h / 3), plain);
    this.hush = new WebGLRenderTarget(Math.ceil(w / 2), Math.ceil(h / 2), { depthBuffer: false });
    this.blooms = [];
    for (let i = 1; i <= 6; i++)
      this.blooms.push(new WebGLRenderTarget(Math.max(1, w >> i), Math.max(1, h >> i), plain));
    this.camera.aspect = w / h;
    // Narrow screens see a little less to the sides, but never a tunnel.
    this.camera.updateProjectionMatrix();
  }

  private draw(material: ShaderMaterial, target: WebGLRenderTarget | null) {
    this.sheet.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.canvasScene, this.lens);
  }

  // Swap every caster to its shadow material, then put the picture back.
  private cast(camera: Camera, target: WebGLRenderTarget) {
    const swapped: [Mesh, Material | Material[]][] = [];
    this.scene.traverseVisible((o: Object3D) => {
      const m = o as Mesh;
      if (m.isMesh && m.userData.caster && m.layers.test(camera.layers)) {
        swapped.push([m, m.material]);
        m.material = m.userData.caster;
      }
    });
    this.renderer.setRenderTarget(target);
    this.renderer.clear();
    this.renderer.render(this.scene, camera);
    for (const [m, material] of swapped) m.material = material;
  }
  private aim(
    cam: OrthographicCamera,
    matrix: Matrix4,
    at: Vector3,
    dir: Vector3,
    half: number,
    depth: number,
    size: number,
  ) {
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.near = 0;
    cam.far = depth * 2;
    cam.up.set(0, 0, 1);
    cam.position.copy(at).addScaledVector(dir, depth);
    cam.lookAt(at);
    cam.updateMatrixWorld();
    // Lock to whole texels so shadows do not shimmer as you walk.
    const step = (half * 2) / size,
      p = cam.position
        .clone()
        .applyMatrix4(new Matrix4().copy(cam.matrixWorld).setPosition(0, 0, 0).transpose());
    const dx = p.x - Math.round(p.x / step) * step,
      dy = p.y - Math.round(p.y / step) * step;
    cam.position.addScaledVector(new Vector3().setFromMatrixColumn(cam.matrixWorld, 0), -dx);
    cam.position.addScaledVector(new Vector3().setFromMatrixColumn(cam.matrixWorld, 1), -dy);
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    matrix
      .copy(this.bias)
      .multiply(cam.projectionMatrix)
      .multiply(cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
  }
  // Call after the world origin moves, when old shadows no longer line up.
  stale() {
    this.farAt.set(1e9, 0, 0);
  }

  render(time: number, rush: number, veil: number) {
    const { renderer: r, shared: S, camera, hours, gaze } = this;
    r.info.reset();
    camera.updateMatrixWorld();
    const eye = S.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    S.uTime.value = time;
    S.uNight.value = hours.night;
    const forward = new Vector3(0, 0, -1).transformDirection(camera.matrixWorld);
    const outdoors = gaze.inside < 0.98 && hours.lightCol.g > 0.002;
    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    if (outdoors && (this.frame % 2 === 0 || !this.light)) {
      const half = this.light ? 26 : 34;
      this.aim(
        this.nearCam,
        S.mNear.value,
        eye.clone().addScaledVector(flat, half * 0.62),
        hours.light,
        half,
        130,
        this.near.width,
      );
      this.cast(this.nearCam, this.near);
    }
    const moved =
      this.farAt.distanceToSquared(eye) > 22 ** 2 || this.farDir.distanceToSquared(hours.light) > 0.00012;
    if (outdoors && moved && this.frame % 3 === 1) {
      this.farAt.copy(eye);
      this.farDir.copy(hours.light);
      this.aim(
        this.farCam,
        S.mFar.value,
        eye.clone().addScaledVector(flat, 60),
        hours.light,
        190,
        420,
        this.far.width,
      );
      this.cast(this.farCam, this.far);
    }
    const torch = S.uTorch.value as Vector4;
    if (torch.w > 0.01 && this.torchLit) {
      this.torchCam.position.set(torch.x, torch.y, torch.z);
      this.torchCam.quaternion.setFromRotationMatrix(camera.matrixWorld);
      this.torchCam.updateMatrixWorld();
      this.torchCam.updateProjectionMatrix();
      S.mTorch.value
        .copy(this.bias)
        .multiply(this.torchCam.projectionMatrix)
        .multiply(this.torchCam.matrixWorldInverse.copy(this.torchCam.matrixWorld).invert());
      this.cast(this.torchCam, this.torch);
    }
    r.setRenderTarget(this.world);
    r.setClearColor(this.skyClear.copy(hours.horizon).lerp(hours.zenith, 0.35), 1);
    r.clear();
    r.setClearColor(0x000000, 1);
    r.render(this.scene, camera);

    for (const p of [this.shaftPass, this.hushPass, this.airPass]) {
      const u = p.uniforms;
      u.tDepth.value = this.world.depthTexture;
      u.uProject.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      u.uUnproject.value.copy(u.uProject.value).invert();
      u.uMist.value = hours.mist * gaze.mist;
      u.uFlood.value = gaze.flood;
      u.uCover.value = gaze.cover;
      u.uInside.value = gaze.inside;
    }
    this.draw(this.shaftPass, this.shafts);
    this.draw(this.hushPass, this.hush);
    const a = this.airPass.uniforms;
    a.tWorld.value = this.world.texture;
    a.tShafts.value = this.shafts.texture;
    a.tHush.value = this.hush.texture;
    a.uTexel.value.set(1 / this.size.x, 1 / this.size.y);
    this.draw(this.airPass, this.aired);
    r.render(this.over, camera);

    let from = this.aired;
    this.blooms.forEach((to, i) => {
      const u = this.downPass.uniforms;
      u.tFrom.value = from.texture;
      u.uTexel.value.set(1 / from.width, 1 / from.height);
      u.uFirst.value = i ? 0 : 1;
      this.draw(this.downPass, to);
      from = to;
    });
    let glow = this.blooms[this.blooms.length - 1];
    for (let i = this.blooms.length - 2; i >= 0; i--) {
      const u = this.upPass.uniforms;
      u.tFrom.value = glow.texture;
      u.uTexel.value.set(1 / glow.width, 1 / glow.height);
      u.uGain.value = 0.9;
      this.draw(this.upPass, this.blooms[i]);
      glow = this.blooms[i];
    }
    const f = this.finish.uniforms;
    f.tFrom.value = this.aired.texture;
    f.tBloom.value = glow.texture;
    f.uTexel.value.set(1 / this.size.x, 1 / this.size.y);
    f.uExposure.value = gaze.exposure * this.brightness;
    f.uRush.value = rush;
    f.uVeil.value = veil;
    f.uAspect.value = this.camera.aspect;
    this.draw(this.finish, null);
    this.frame++;
  }

  get depth() {
    return this.world.depthTexture;
  }
  get pixels() {
    return this.size;
  }
  // Update the Tier 3 32x32 logarithmic crowd ember texture.
  setEmberField(
    originX: number,
    originZ: number,
    ox: number,
    oz: number,
    cells: Uint8Array | null,
    palette: readonly Color[],
  ) {
    if (!cells) {
      this.emberOrigin.w = 0;
      return;
    }
    const d = this.emberData;
    let lit = 0;
    for (let i = 0; i < 1024; i++) {
      const v = cells[i],
        lvl = v & 15,
        o = i * 4;
      if (!lvl) {
        d[o] = d[o + 1] = d[o + 2] = d[o + 3] = 0;
        continue;
      }
      lit++;
      const f = (v >> 4) & 7;
      const col = f < palette.length ? palette[f] : null;
      d[o] = col ? Math.round(col.r * 255) : 255;
      d[o + 1] = col ? Math.round(col.g * 255) : 148;
      d[o + 2] = col ? Math.round(col.b * 255) : 52;
      d[o + 3] = Math.round((lvl / 15) * 255);
    }
    this.emberTex.needsUpdate = true;
    this.emberOrigin.set(originX * 128 - ox, originZ * 128 - oz, 32 * 128, lit > 0 ? 1 : 0);
  }
  shiftEmberField(originX: number, originZ: number, ox: number, oz: number) {
    if (this.emberOrigin.w > 0.5) {
      this.emberOrigin.x = originX * 128 - ox;
      this.emberOrigin.y = originZ * 128 - oz;
    }
  }
  dispose() {
    this.emberTex.dispose();
    for (const t of [
      this.near,
      this.far,
      this.torch,
      this.world,
      this.aired,
      this.shafts,
      this.hush,
      ...this.blooms,
    ]) {
      t?.depthTexture?.dispose();
      t?.dispose();
    }
    for (const m of [this.airPass, this.shaftPass, this.hushPass, this.downPass, this.upPass, this.finish])
      m.dispose();
    this.sheet.geometry.dispose();
    this.renderer.dispose();
  }
}
