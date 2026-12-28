import {
  Color,
  Data3DTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  RedFormat,
  RepeatWrapping,
  type Scene,
  type ShaderMaterial,
} from "three";
import { copiesOf, grain, Poses, Skeleton, skinning, type Bodies, type Copies } from "./bodies";
import type { Company } from "./company";
import type { FireShow } from "./fire";
import type { Ground } from "./ground";
import type { Land } from "./land";
import { chance, clamp, ease, mix, smooth } from "./noise";
import { indexOf, shiba as bones, shibaEye, shibaHead, shibaHeadSize, type V } from "./rig";
import { haunt } from "./shiba-haunts";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { shibaCoats } from "./wire";

export const shibaCoatTints: Record<(typeof shibaCoats)[number], string> = {
  none: "#52525b",
  red: "#cf8f4e",
  black: "#2b292c",
  cream: "#eadbbf",
  sesame: "#8a5836",
};

const maxShibas = 48;
const amber = new Color(1, 0.48, 0.12);
const shortAngle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// ---- how a shiba moves

const b = indexOf(bones);
const sitting = { x: 0, y: -0.232, z: -0.05 };
const legs = (["L", "R"] as const).flatMap((s) => {
  const e = s === "L" ? -1 : 1;
  return [
    {
      fore: true,
      e,
      upper: b[`upper${s}`],
      lower: b[`fore${s}`],
      foot: b[`paw${s}`],
      toe: -1,
      ankle: bones[b[`paw${s}`]].at,
      ground: [e * 0.065, 0, -0.163] as V,
      walk: s === "L" ? 0.25 : 0.75,
      trot: s === "L" ? 0.5 : 0,
      leap: s === "L" ? 0.42 : 0.56,
    },
    {
      fore: false,
      e,
      upper: b[`thigh${s}`],
      lower: b[`shin${s}`],
      foot: b[`hock${s}`],
      toe: b[`foot${s}`],
      ankle: bones[b[`hock${s}`]].at,
      ground: [e * 0.066, 0, 0.168] as V,
      walk: s === "L" ? 0 : 0.5,
      trot: s === "L" ? 0 : 0.5,
      leap: s === "L" ? 0.94 : 0.06,
    },
  ];
});
// How far one full stride carries a dog, and so how fast its legs must go.
const strideOf = (speed: number) => 0.5 + 0.235 * speed;

interface Stance {
  phase: number;
  speed: number;
  sit: number;
  excited: number;
  seed: number;
  scale: number;
  // Where it is looking, from straight ahead.
  lookX: number;
  lookY: number;
  turning: number;
}
function pose(s: Skeleton, d: Stance, time: number) {
  const speed = d.speed / d.scale,
    go = smooth(0.05, 0.7, speed) * (1 - d.sit),
    trot = smooth(1.3, 2, speed),
    leap = smooth(3.6, 4.8, speed),
    turn = Math.PI * 2,
    t = d.phase * turn,
    { sit } = d,
    up = 1 - sit;
  const hop = d.excited * Math.abs(Math.sin(time * 9 + d.seed * 6)) * 0.085 * (1 - go),
    breath = Math.sin(time * mix(2.6, 13, clamp(sit * 0.4 + d.excited)) + d.seed * 9) * 0.0016,
    bob =
      Math.cos(t * 2 + 0.5) * mix(0.004, 0.011, trot) * go * (1 - leap) +
      Math.sin(t + 0.9) * 0.034 * leap +
      0.012 * leap;
  const pitch = Math.sin(t - 0.35) * 0.17 * leap + d.excited * Math.sin(time * 9 + d.seed * 6) * 0.05 * (1 - go),
    sway = Math.sin(t) * 0.045 * go * (1 - leap),
    arch = Math.sin(t + 0.6) * 0.3 * leap,
    wagging = Math.sin(time * (7 + d.excited * 9 + go * 2) + d.seed * 17) * mix(0.14, 0.5, clamp(d.excited + sit * 0.25)),
    idle = (1 - go) * up;
  s.root(
    sitting.x + Math.sin(time * 0.5 + d.seed * 20) * 0.006 * idle,
    bob + breath + hop + sitting.y * sit - 0.006 * go,
    sitting.z * sit,
    pitch * 0.6 - arch * 0.5 + sit * 0.98,
    sway + wagging * 0.07 * (1 - leap) - d.turning * 0.12,
    -sway * 0.7 + wagging * 0.05,
  );
  s.bend(b.loin, arch * 0.7 - sit * 0.17, -sway + d.turning * 0.16, 0);
  s.bend(b.chest, arch * 0.6 - sit * 0.1, -sway + d.turning * 0.18, sway * 0.7);

  // The head stays level and looks where it likes while the body works below.
  const nod = Math.sin(t * 2 + 1.1) * 0.03 * go * (1 - leap),
    tilt = sit * Math.sin(time * 0.43 + d.seed * 31) ** 5 * 0.16,
    glance = Math.sin(time * 0.37 + d.seed * 11) * Math.sin(time * 0.83 + d.seed * 5) * 0.55 * (1 - go) * (1 - d.excited),
    lookX = clamp(d.lookX + glance * (1 - Math.min(1, Math.abs(d.lookX) * 2 + Math.abs(d.lookY) * 3)), -1.05, 1.05),
    lookY = d.lookY + Math.sin(time * 0.61 + d.seed * 3) * 0.05 * idle;
  s.bend(b.neck, sit * -0.42 - pitch * 0.35 - leap * 0.22 - trot * 0.06 + lookY * (lookY < 0 ? 0.85 : 0.25) + nod, lookX * 0.4, 0);
  s.face(b.head, lookY * 0.75 - leap * 0.06 + nod * 0.6 - 0.02, lookX * 0.95, tilt);
  const pant = clamp(sit * 0.55 + leap * 0.8 + d.excited * 0.8 + trot * 0.25) * smooth(0.25, 0.6, d.seed + sit * 0.5 + d.excited);
  s.bend(b.jaw, -pant * (0.36 + Math.sin(time * 15 + d.seed * 8) * 0.045));
  for (const [ear, e] of [
    [b.earL, -1],
    [b.earR, 1],
  ]) {
    const flick = Math.max(0, Math.sin(time * (0.9 + d.seed * 0.3) + e * 1.9 + d.seed * 40) - 0.965) * 28,
      back = leap * 0.36 + d.excited * 0.3;
    s.bend(ear, back + flick * 0.35 * Math.sin(time * 46), e * -(back * 0.6 + flick * 0.3), e * -(back * 0.25));
  }
  const lift = leap * -0.45 + sit * -0.15;
  s.bend(b.tail0, lift - sit * 0.75, wagging * 0.35, wagging * 0.9);
  s.bend(b.tail1, lift * 0.5 + Math.sin(t * 2) * 0.05 * go, 0, wagging * 0.45);
  s.bend(b.tail2, lift * 0.4, 0, wagging * 0.25);
  s.bend(b.tail3, lift * 0.3 + Math.sin(t * 2 - 0.6) * 0.07 * go, 0, wagging * 0.2);

  const duty = mix(mix(0.64, 0.5, trot), 0.3, leap),
    span = Math.min((strideOf(d.speed) * duty) / d.scale, 0.3) * 0.5;
  for (const l of legs) {
    const from = mix(mix(l.walk, l.trot, trot), l.leap, leap),
      u = (((d.phase + from) % 1) + 1) % 1,
      swing = u > duty ? (u - duty) / (1 - duty) : 0,
      stand = u / duty;
    let z: number, y: number, roll: number;
    if (u <= duty) {
      z = mix(-span, span, stand);
      y = 0;
      // The heel lifts before the toes leave the ground.
      roll = smooth(0.62, 1, stand) * 0.75;
    } else {
      const k = swing * swing * (3 - 2 * swing);
      z = mix(span, -span, k);
      y = Math.sin(swing * Math.PI) ** 0.85 * mix(mix(0.045, 0.066, trot), 0.1, leap);
      roll = mix(0.75, -0.12, smooth(0, 0.85, swing)) + Math.sin(swing * Math.PI) * (l.fore ? 0.95 : 0.35);
    }
    // A resting shiba stands square, its hind feet set well back.
    z = z * go + (l.fore ? -0.01 : 0.012) * leap + (l.fore ? -0.006 : 0.03) * (1 - go);
    y *= go;
    roll *= go;
    let foot: V = [l.ground[0] * mix(1, 0.8, trot * go), y + hop * 0.7, l.ground[2] + z];
    if (sit > 0.001)
      foot = l.fore
        ? [mix(foot[0], l.e * 0.052, sit), foot[1], mix(foot[2], -0.155, sit)]
        : [mix(foot[0], l.e * 0.098, sit), foot[1], mix(foot[2], -0.028, sit)];
    // From the toes up to the wrist or the hock.
    const lean = l.fore ? -roll : -roll * 0.85 + sit * 1.32,
      c = Math.cos(lean),
      n = Math.sin(lean),
      ry = l.ankle[1] - 0.012,
      rz = l.ankle[2] - l.ground[2];
    const flat = l.fore ? 0 : sit * 0.012;
    const ankle: V = [foot[0], foot[1] + 0.012 + flat + ry * c - rz * n, foot[2] + ry * n + rz * c];
    s.reach(l.upper, l.lower, l.ankle, ankle, l.fore ? [l.e * 0.12, 0, 1] : [l.e * (0.1 + sit * 0.35), sit * 0.6, -1]);
    s.face(l.foot, lean, l.fore ? 0 : -l.e * sit * 0.25, 0);
    if (l.toe >= 0) s.face(l.toe, mix(Math.min(0, lean * 0.55), 0, sit), -l.e * sit * 0.25, 0);
  }
}

// ---- the coat

const vec = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(5)).join(", ")})`;
// Fur is read from a small block of noise. Its smaller copies average out, so
// that a coat grows smoother with distance instead of sparkling.
function wool() {
  const n = 32,
    data = new Uint8Array(n * n * n);
  let s = 7;
  for (let i = 0; i < data.length; i++) data[i] = (s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 24;
  const t = new Data3DTexture(data, n, n, n);
  t.format = RedFormat;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

const colours = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec4 vFlow; varying vec3 vL; varying vec4 vOwn; varying vec3 vCombed;
uniform highp sampler3D tWool;
${grain}
// Dissolve in small tufts, including in the shadow pass.
void cut() {
  if (vOwn.y >= 0. && vOwn.y < 1. && soft3(vL * 62.) > vOwn.y) discard;
}
float wool(vec3 p, float fine) { return texture(tWool, p * fine / 32.).r - .5; }
// Hairs lie along \`lie\`, so the noise is drawn out that way.
float strands(vec3 p, vec3 lie, float fine) {
  vec3 s = lie * 1.15 / fine;
  return (wool(p - s * 1.5, fine) + wool(p - s * .5, fine) + wool(p + s * .5, fine) + wool(p + s * 1.5, fine)) * .5;
}

const vec3 HEAD = ${vec(shibaHead)}, EYE = ${vec(shibaEye.at)}, OUT = ${vec(shibaEye.out)}, ALONG = ${vec(shibaEye.along)}, UP = ${vec(shibaEye.up)}, LIDS = ${vec(shibaEye.size)};
vec3 onHead(vec3 p) { return (p - HEAD) / ${shibaHeadSize}; }
// Distance inside the opening between the lids: a rounded triangle, tallest
// just past the middle, that comes to a point at both corners.
float lids(vec2 e) {
  float u = e.x / LIDS.x;
  if (abs(u) >= .995) return -length(vec2(abs(e.x) - LIDS.x, e.y));
  float s = 1. - u * u, top = LIDS.y * pow(s, .72) * (1. + u * .22), low = -LIDS.z * pow(s, .85) * (1. - u * .12);
  return min(top - e.y, e.y - low) * .82;
}
// The black rims of the eyes and lips.
float inked(vec3 l) {
  vec3 q = vec3(abs(l.x), l.yz), h = onHead(q), d = h - EYE;
  float ink = 0.;
  if (abs(dot(d, OUT)) < .012) {
    vec2 e = vec2(dot(d, ALONG), dot(d, UP));
    ink = smoothstep(-.0022, -.0003, lids(e));
    // A short dark stroke runs on from each corner.
    float o = e.x - LIDS.x * .85, i = -e.x - LIDS.x * .8;
    ink = max(ink, smoothstep(.0016, .0004, abs(e.y - .0006 - o * .1) + max(o, 0.) * .16) * step(0., o) * smoothstep(.0085, .003, o));
    ink = max(ink, smoothstep(.0018, .0004, abs(e.y + .0004 + i * .25) + max(i, 0.) * .2) * step(0., i) * smoothstep(.007, .002, i));
  }
  // Bare skin round the nose.
  ink = max(ink, smoothstep(1.06, .9, length((h - vec3(0., -.0315, -.1176)) / vec3(.0142, .0118, .0125))));
  if (h.z < -.036 && h.y < -.034) {
    float lip = -.0492 + smoothstep(-.0866, -.0517, h.z) * .0085;
    // The upper lip is black underneath too, which shows as the mouth opens.
    float off = h.y - lip, below = vFlow.w < -.02 ? 0. : .0045;
    ink = max(ink, smoothstep(.0026, .001, max(off, -off - below)) * smoothstep(-.047, -.056, h.z));
  }
  return max(ink, smoothstep(.0011, .0003, q.x) * step(h.z, -.105) * step(-.051, h.y) * step(h.y, -.036));
}
// One hair's colour, from its root to its tip.
vec3 hairs(vec3 p, float up, float grain) {
  int coat = int(vOwn.x + .5);
  float pale = vData.z, points = max(vFlow.w, 0.), bare = max(-vFlow.w, 0.);
  vec3 h = onHead(p);
  float patchy = wool(p, 26.) + wool(p + .3, 60.) * .5;
  float back = smoothstep(.36, .45, p.y + patchy * .05) * smoothstep(-.02, .06, h.z);
  float crown = smoothstep(.0, .035, h.y) * smoothstep(-.075, -.04, h.z) * smoothstep(.1, .06, h.z);
  float deep = clamp(max(back * .75, crown * .65) + patchy * .35 + smoothstep(.014, .002, abs(h.x)) * smoothstep(-.03, -.005, h.y) * step(h.z, 0.) * .4, 0., 1.);
  vec2 spot = (vec2(abs(h.x), h.y) - vec2(.0225, .018)) * mat2(.94, -.34, .34, .94);
  // Paler hair rings each eye.
  vec3 eye = vec3(abs(h.x), h.yz) - EYE;
  float ringed = smoothstep(.021, .009, length(eye));
  float brow = (1. - smoothstep(.25, 1.52, length(spot / vec2(.0102, .0066)) + grain * .55 + patchy * .32)) * step(h.z, -.02);
  // The plume is gold at the root and pale at the tip.
  if (vData.w > .8) pale *= mix(.55, 1.2, up + grain * .5);
  float edge = smoothstep(.28, .8, pale + grain * .35 + patchy * .14), buff = smoothstep(.02, .5, pale + grain * .3 + patchy * .2);
  vec3 main_, cream = vec3(.8, .71, .57);
  if (coat == 2) {
    // Charcoal guard hairs over rust. Let the buff undercoat show through
    // well before the ivory tips, even where the fur shells end in the distance.
    main_ = mix(vec3(.011, .010, .012), vec3(.038, .030, .029), up * .65 + grain * .55);
    vec3 tan_ = mix(vec3(.22, .075, .024), vec3(.49, .235, .080), up);
    float feather = grain * .21 + patchy * .13;
    float warm = max(max(points, brow), smoothstep(.0, .55, pale));
    main_ = mix(main_, tan_, smoothstep(.08, .98, warm + feather));
    cream = vec3(.71, .573, .405);
    edge = smoothstep(.34, 1.02, pale + feather);
  } else if (coat == 3) {
    main_ = mix(vec3(.72, .59, .4), vec3(.6, .4, .21), clamp(deep * .85 + smoothstep(.035, .06, h.y) * .4, 0., 1.)); cream = vec3(.84, .78, .68);
  } else {
    // Gold at the sides, ginger along the back and crown.
    main_ = mix(vec3(.47, .222, .082), vec3(.335, .127, .041), deep);
    if (coat == 4) {
      // Sesame: red hair, each tipped with charcoal.
      float where_ = clamp(.62 + .32 * max(back, crown) - brow, 0., 1.) * smoothstep(.14, .3, p.y) * smoothstep(.45, .1, pale);
      main_ = mix(main_ * .8, vec3(.026, .02, .018), clamp(.2 + up * .72 + grain * 1.5, 0., 1.) * where_);
    }
    main_ = mix(main_, vec3(.66, .43, .22), max(buff * .8, ringed * .6));
    edge = max(edge, smoothstep(.25, 1., brow + grain * .3) * .6);
  }
  vec3 c = mix(main_, cream, edge);
  // Inside the ear, pale down thins over bare skin.
  c = mix(c, mix(vec3(.6, .5, .4), vec3(.17, .09, .075), smoothstep(.45, 1., bare + grain * .5)), smoothstep(.2, .55, bare + grain * .3));
  // Duller at the root, warmer at the tip.
  c *= mix(vec3(.66, .61, .57), vec3(1.06, 1.03, 1.), up) * (1. + grain * .42);
  return c;
}
`;

const moved = /* glsl */ `
${skinning}
attribute vec4 aOwn; // coat, spirit visibility (-1 for companions), shell height, how much fur is shown
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec4 vFlow; varying vec3 vL; varying vec4 vOwn; varying vec3 vCombed;
void main() {
  vec3 p = rested(), n = normal;
  vL = p; vData = data; vFlow = flow; vOwn = aOwn;
  #ifdef SHELL
  // Eyes, nose and claws have no fur. The jaw is part fur and part mouth, so
  // its bare half stays in place and is left out pixel by pixel.
  if (data.x > .1 && abs(data.x - .6) > .05) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float h = aOwn.z, l = data.w * aOwn.w * .031;
  // Longer hair droops and lies further over.
  p += (n * h * (1. - .18 * h) + flow.xyz * h * h * .62) * l + vec3(0., -.12, 0.) * h * h * l;
  n = normalize(n + flow.xyz * h * .25);
  #endif
  mat3x4 m = bones();
  vec3 w = vec4(p, 1.) * m;
  vN = normalize(vec4(n, 0.) * m);
  vCombed = vec4(flow.xyz, 0.) * m;
  vP = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

// Light in fur goes in at one hair and out at many others.
const downy = /* glsl */ `
// A dog is small beside the shadow map's texels, so its shadows are blurred
// evenly instead of with noise, which would show as a weave in the coat.
float softShadow(vec3 n) {
  vec3 c = (mNear * vec4(vP + n * .07, 1.)).xyz, e = abs(c - .5);
  if (max(e.x, max(e.y, e.z)) > .45) return sunShadow(vP, n, 0.);
  return (shadowTap(tNear, c, uShadowBlur, .4) + shadowTap(tNear, c, uShadowBlur * .6, 1.2)) * .5;
}
vec3 downy(vec3 col, vec3 n, vec3 v, float ao, float plush) {
  float sun = softShadow(normalize(vN));
  vec3 lit = shade(vP, n, v, Skin(col, .82, 0., ao, .22 * plush, 0., .5), sun, 1.);
  // Hair shines across its length, not at a point.
  vec3 t = normalize(vCombed + n * .4);
  float th = dot(t, normalize(uLightDir + v)), rim = pow(1. - max(dot(normalize(vN), v), 0.), 3.);
  lit += uLightCol * col * pow(max(1. - th * th, 0.), 18.) * .14 * ao * max(dot(n, uLightDir) + .3, 0.) * sun;
  // Grazing light catches even the dark guard hairs. A wild spirit keeps
  // the last amber light in the outer curl of its tail after sunset.
  vec3 velvet = (uHorizon * .46 + uLightCol * .13 * sun * max(dot(-v, uLightDir) + .5, 0.)) * sqrt(max(col, vec3(.06)));
  float curl = smoothstep(.77, .96, vData.w) * smoothstep(.42, .54, vL.y) * step(.08, vL.z);
  float warmth = max(vOwn.y, 0.) * uNight * (.9 + .1 * sin(uTime * 1.8));
  return lit + (velvet * rim + vec3(1., .39, .09) * warmth * (.085 * rim + .095 * curl + .018 * col)) * ao * plush;
}
`;

const hide = (shared: Uniforms, own: Uniforms) =>
  surface(
    shared,
    moved,
    /* glsl */ `${colours}
#ifndef DEPTH
${downy}
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float kind = vData.x, ao = vData.y;
  if (kind < .1) {
    vec3 lie = normalize(vFlow.xyz + 1e-4);
    float broad = strands(vL, lie, 430.), fine = strands(vL + .7, lie, 1150.), grain_ = broad * .58 + fine * .62;
    // Slopes between locks of hair, read from how the grain changes on screen.
    n = raised(vP, n, grain_ * (.0016 + .003 * vData.w), .7);
    float ink = inked(vL);
    vec3 col = mix(hairs(vL, mix(.8, .4, vOwn.w * smoothstep(.05, .3, vData.w)), grain_), vec3(.008, .006, .006), ink * .96);
    return downy(col, n, v, mix(ao, 1., .35) * (1. - ink * .4), 1. - ink);
  }
  vec3 col; float rough = .5;
  if (kind < .3) {
    vec3 q = onHead(vec3(abs(vL.x), vL.yz)) - EYE, o = n, along = normalize(vCombed);
    vec3 up = cross(o, along) * (vL.x < 0. ? -1. : 1.);
    vec2 e = vec2(dot(q, ALONG), dot(q, UP));
    float open_ = lids(e), wet = smoothstep(.0007, .0013, open_);
    // The ball is rounder than the opening it is seen through.
    vec2 b = e / .0118, c = e - vec2(.0014, .0003);
    vec3 ball = normalize(o * sqrt(max(.08, 1. - dot(b, b))) + along * b.x + up * b.y);
    // A warm brown iris fills most of the opening, brightest low down where
    // light gathers, round a soft black pupil.
    float at = length(c) / .0088, ring = wool(vec3(atan(c.y, c.x) * .012, at * .0012, .3), 1500.);
    col = mix(vec3(.34, .135, .043), vec3(.11, .038, .013), smoothstep(.55, .95, at)) * (1. + ring * .7) * mix(1.25, .5, smoothstep(-.004, .005, c.y));
    col = mix(vec3(.004), col, smoothstep(.3, .5, at));
    col = mix(col, vec3(.05, .032, .026), smoothstep(.93, 1.08, at));
    // The upper lid shades the ball below it.
    float shadow = smoothstep(.0009, .004, open_ + step(e.y, 0.) * .003);
    col = mix(vec3(.008, .006, .006), col * mix(.35, 1., shadow), wet);
    vec3 m = normalize(mix(normalize(o + (along * e.x + up * e.y) * 30.), ball, wet));
    vec3 lit = shade(vP, m, v, Skin(col, mix(.42, .09, wet), 0., 1., 0., 0., .4), softShadow(o), 1.);
    // The open sky lies across the top of the ball, with one bright glint in it.
    vec3 to = normalize(o * .72 + v * .42 + up * .38);
    float sky = smoothstep(.12, .42, b.y + b.x * .12) * smoothstep(.62, .5, length(b)), glint = smoothstep(.984, .992, dot(ball, to));
    return lit + ((uHorizon * .7 + uZenith * .5) * sky * .16 + (uHorizon + uLightCol * .25) * glint * .8) * wet * mix(.5, 1., shadow);
  }
  if (kind < .5) {
    // Pebbled leather, damp on top.
    vec3 g = vec3(wool(vL + .1, 2100.), wool(vL + .4, 2100.), wool(vL + .7, 2100.));
    n = normalize(n + g * .55);
    col = vec3(.011, .0095, .0095) * (.6 + vData.z * .8); rough = .34;
  } else if (kind < .7) { col = vData.z > .99 && vData.w < .01 ? vec3(.58, .2, .2) : vec3(.05, .018, .018); rough = .36; }
  else { col = vec3(.045, .036, .03); rough = .42; }
  return shade(vP, n, v, Skin(col, rough, 0., ao, 0., 0., .2), sunShadow(vP, n, 0.), 1.);
}
#endif`,
    { own },
  );

// Close by, every dog wears thin layers of real hair over its skin. They are
// drawn from the root outward, each blending over the last.
const layers = 16;
function plush(shared: Uniforms, own: Uniforms) {
  const s = surface(
    shared,
    moved,
    /* glsl */ `${colours}
#ifndef DEPTH
${downy}
vec3 paint(inout float a) {
  float h = vOwn.z, long_ = vData.w * vOwn.w;
  if (long_ < .03 || vData.x > .1) discard;
  vec3 lie = normalize(vFlow.xyz + 1e-4);
  float ink = inked(vL);
  vec3 e = onHead(vec3(abs(vL.x), vL.yz)) - EYE;
  if (ink > .5 || (dot(e, e) < .0004 && lids(vec2(dot(e, ALONG), dot(e, UP))) > -.0006)) discard;
  float broad = strands(vL, lie, 430.), fine = strands(vL + .7, lie, 1150.);
  // A dense undercoat, with guard hairs that end at different heights.
  float tall = .72 + broad * .34 + fine * .5 - smoothstep(.75, .95, long_) * (.1 - fine * .3);
  a = smoothstep(-.09, .09, tall - h);
  if (a < .08) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float grain_ = broad * .58 + fine * .62;
  vec3 col = mix(hairs(vL, h, grain_), vec3(.008, .006, .006), ink);
  // Dark between the hairs, and open at their tips.
  float ao = mix(vData.y, 1., .35) * mix(.5, 1., smoothstep(.2, .85, h));
  return downy(col, normalize(n + vec3(broad, fine, -broad) * .35), v, ao, 1.);
}
#endif`,
    { own, defines: { SHELL: "" } },
  );
  s.look.transparent = true;
  return s;
}

interface Walker {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
}
interface Surroundings extends Walker {
  sword: boolean;
  night: number;
  flame: { x: number; z: number } | null;
  asleep: (key: string) => boolean;
}
interface ShibaAgent extends Walker, Stance {
  coat: number;
  idleTime: number;
  lastYaw: number;
  spirit: number;
}
interface Guardian extends ShibaAgent {
  home: NonNullable<ReturnType<typeof haunt>>;
  targetX: number;
  targetZ: number;
  timer: number;
  mood: "rest" | "watch" | "lead" | "wait" | "arrived" | "flee";
}

// Metres at which each level of detail takes over, and where the fur ends.
const nearer = [9, 26];
const furry = 11;

export class Shibas {
  private readonly poses = new Poses(bones, maxShibas);
  private readonly skeleton = new Skeleton(bones);
  private readonly skin: Surface;
  private readonly hair: Surface;
  private readonly wool = wool();
  private readonly meshes: Mesh[] = [];
  private readonly levels: Copies[] = [];
  private readonly shells: Copies;
  private companion: ShibaAgent | null = null;
  private companionCoat = 1;
  private readonly remoteCompanions = new Map<number, ShibaAgent>();
  private readonly wild: Guardian[] = [];
  private readonly visited = new Set<string>();
  private lastX = Infinity;
  private lastZ = Infinity;

  constructor(
    private readonly land: Land,
    private readonly ground: Ground,
    private readonly scene: Scene,
    shared: Uniforms,
    bodies: Bodies,
  ) {
    const own = { tBones: { value: this.poses.picture }, tWool: { value: this.wool } };
    this.skin = hide(shared, own);
    this.hair = plush(shared, own);
    const add = (copies: Copies, look: ShaderMaterial, caster?: ShaderMaterial) => {
      const mesh = new Mesh(copies.shape, look);
      if (caster) {
        mesh.userData.caster = caster;
        mesh.layers.enable(1);
      }
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.meshes.push(mesh);
      return copies;
    };
    for (let i = 0; i < 3; i++)
      this.levels.push(add(copiesOf(bodies.shiba, i, maxShibas), this.skin.look, this.skin.caster));
    this.shells = add(copiesOf(bodies.shiba, 1, layers * 6), this.hair.look);
  }

  setCompanionCoat(coat: number) {
    this.companionCoat = coat;
    if (coat <= 0) this.companion = null;
    else if (this.companion) this.companion.coat = coat;
  }

  // Hailing and waking are the only times a companion leaves ember dust.
  excite(x: number, z: number) {
    if (this.companion) this.companion.excited = 1;
    for (const w of this.wild) if (w.mood !== "flee" && Math.hypot(w.x - x, w.z - z) < 24) w.excited = 0.65;
  }

  private spawnAt(x: number, z: number, yaw: number, coat: number, scale: number, seed: number): ShibaAgent {
    const y = Math.max(-0.45, this.ground.floor(x, z, this.land.height(x, z) + 2));
    return {
      x,
      y,
      z,
      yaw,
      coat,
      scale,
      seed,
      speed: 0,
      phase: seed,
      sit: 0,
      idleTime: 0,
      excited: 0,
      lookX: 0,
      lookY: 0,
      turning: 0,
      lastYaw: yaw,
      spirit: -1,
    };
  }

  private settle(px: number, pz: number) {
    if (Math.hypot(px - this.lastX, pz - this.lastZ) < 18) return;
    this.lastX = px;
    this.lastZ = pz;
    // A startled spirit stays away until we leave its part of the land.
    const nearby = this.land.around(px, pz, 390);
    for (const key of this.visited) if (!nearby.some((site) => site.key === key)) this.visited.delete(key);
    for (const site of nearby) {
      if (this.wild.length >= 2) break;
      if (this.visited.has(site.key)) continue;
      const home = haunt(this.land, site);
      if (!home) {
        this.visited.add(site.key);
        continue;
      }
      const d = Math.hypot(home.x - px, home.z - pz);
      if (d > 245 || d < 55) continue;
      this.visited.add(site.key);
      const seed = chance(site.i, site.j, this.land.seed + 492),
        r = chance(site.i, site.j, this.land.seed + 493),
        coat = r < 0.48 ? 1 : r < 0.71 ? 2 : r < 0.86 ? 3 : 4;
      this.wild.push({
        ...this.spawnAt(home.x, home.z, home.yaw, coat, 1.1 + seed * 0.12, seed),
        home,
        sit: 1,
        spirit: 1,
        mood: "rest",
        timer: 8 + seed * 13,
        targetX: home.x,
        targetZ: home.z,
      });
    }
  }

  private move(dog: ShibaAgent, yaw: number, speed: number, sit: boolean, dt: number) {
    const turn = shortAngle(dog.yaw, yaw);
    dog.yaw += turn * Math.min(1, dt * (speed ? 5 : 2.4));
    dog.speed = ease(dog.speed, speed * smooth(1.65, 0.35, Math.abs(turn)), 6, dt);
    dog.sit = ease(dog.sit, sit && dog.speed < 0.16 && dog.excited < 0.25 && dog.y > -0.1 ? 1 : 0, 5, dt);
    dog.excited = Math.max(0, dog.excited - dt * 0.58);
    const beforeX = dog.x,
      beforeZ = dog.z;
    if (dog.speed > 0.04) {
      const step = dog.speed * dt * (1 - dog.sit),
        x = dog.x - Math.sin(dog.yaw) * step,
        z = dog.z - Math.cos(dog.yaw) * step;
      if (dog.spirit < 0 || this.land.height(x, z) > 0.16) {
        dog.x = x;
        dog.z = z;
      } else dog.speed = 0;
    }
    const pushed = this.ground.push(dog, dog.y, 0.26, 0.38, 0.72);
    // If a paw meets a trunk, turn along its edge instead of running in place.
    if (pushed && dog.speed > 0.4 && Math.hypot(dog.x - beforeX, dog.z - beforeZ) < dog.speed * dt * 0.4) {
      dog.yaw += (dog.seed < 0.5 ? -1 : 1) * dt * 5;
    }
    const floor = this.ground.floor(dog.x, dog.z, dog.y + 1.1);
    dog.y = ease(dog.y, Math.max(-0.42, floor), 16, dt);
    this.carryOn(dog, dt);
  }

  private stepFollower(dog: ShibaAgent, owner: Walker, dt: number, fires: FireShow) {
    // Stay just behind the right shoulder. Once settled, looking around
    // shouldn't send the dog orbiting the traveller.
    const dx = owner.x - dog.x,
      dz = owner.z - dog.z,
      d = Math.hypot(dx, dz),
      c = Math.cos(owner.yaw),
      s = Math.sin(owner.yaw),
      // Allow for the distance the traveller covers while the dog eases in.
      behind = 0.35 - Math.min(owner.speed, 7.6) * 0.25,
      tx = dx + c * 1.52 + s * behind,
      tz = dz - s * 1.52 + c * behind,
      gap = Math.hypot(tx, tz);
    if (d > 42) {
      dog.x += tx;
      dog.z += tz;
      dog.y = Math.max(-0.42, this.ground.floor(dog.x, dog.z, owner.y + 2));
      dog.speed = dog.sit = 0;
      dog.yaw = dog.lastYaw = owner.yaw;
      return;
    }
    const settled = owner.speed < 0.24 && d > 0.85 && d < 2.4;
    dog.idleTime = settled ? dog.idleTime + dt : 0;
    const speed = settled ? 0 : clamp((gap - 0.16) * 3.2, 0, Math.max(3.2, owner.speed * 1.27)),
      yaw = speed > 0.15 ? Math.atan2(-tx, -tz) : dog.yaw;
    const phase = dog.phase,
      excited = dog.excited;
    this.move(dog, yaw, speed, dog.idleTime > 2, dt);
    this.watch(dog, owner.x, owner.y + 1.55, owner.z, dt);
    const landed = excited > 0.45 && dog.excited <= 0.45;
    if (landed || (dog.excited > 0 && Math.floor(phase * 2) !== Math.floor(dog.phase * 2))) {
      const side = dog.phase < 0.5 ? 0.08 : -0.08,
        c = Math.cos(dog.yaw),
        s = Math.sin(dog.yaw);
      fires.spark(dog.x + c * side, dog.y + 0.055, dog.z - s * side, 0, 0.21, 0, 1.2, 0.015, amber, 1.3, 0.14);
    }
  }

  private stepWild(dog: Guardian, s: Surroundings, dt: number, age: number, fires: FireShow) {
    const dx = s.x - dog.x,
      dz = s.z - dog.z,
      d = Math.hypot(dx, dz),
      back = Math.atan2(-dx, -dz),
      { home } = dog,
      { site } = home,
      left = Math.hypot(site.door.x - dog.x, site.door.z - dog.z),
      toward = Math.atan2(dog.x - site.door.x, dog.z - site.door.z),
      flame = s.flame,
      lure = flame && Math.hypot(flame.x - dog.x, flame.z - dog.z) < 18;
    dog.timer -= dt;
    let yaw = dog.yaw,
      speed = 0,
      sit = false,
      sniff = false;
    if (dog.mood !== "flee" && ((s.sword && d < 13) || (s.speed > 5.2 && d < 7))) {
      dog.mood = "flee";
      dog.timer = 2.1;
      dog.excited = 0;
      // Break away on the more wooded side of the path.
      let best = -Infinity;
      for (const turn of [0, 0.65, -0.65, 1.2, -1.2]) {
        const a = back + Math.PI + turn,
          x = dog.x - Math.sin(a) * 11,
          z = dog.z - Math.cos(a) * 11,
          h = this.land.height(x, z),
          score = this.land.wood(x, z, h) - Math.abs(turn) * 0.12 - (h < 0.3 ? 2 : 0);
        if (score > best) {
          best = score;
          dog.targetX = x;
          dog.targetZ = z;
        }
      }
    }
    if (dog.mood === "flee") {
      speed = 5.6;
      yaw = Math.atan2(dog.x - dog.targetX, dog.z - dog.targetZ);
      dog.spirit = smooth(0, 1.3, dog.timer);
    } else if (lure) {
      const gap = Math.hypot(flame.x - dog.x, flame.z - dog.z);
      yaw = Math.atan2(dog.x - flame.x, dog.z - flame.z);
      speed = clamp((gap - 0.86) * 2, 0, 2.45);
      sniff = gap < 1.35;
    } else {
      const leading = dog.mood === "lead" || dog.mood === "wait";
      // For drowned ruins the shore itself is the threshold. Wait for
      // the traveller before greeting them there, even on the last short leg.
      const threshold =
        left < site.pad + 4 ||
        (site.kind === "valley" && this.land.height(dog.x - Math.sin(toward), dog.z - Math.cos(toward)) < 0.3);
      if (leading && (threshold || !s.asleep(site.key) || d > 48)) {
        if (d < 7 || d > 48 || !s.asleep(site.key)) {
          dog.mood = "arrived";
          dog.timer = 10;
          if (d < 7) dog.excited = 0.58;
        } else dog.mood = "wait";
      }
      if (dog.mood === "rest" && d < 11) {
        dog.mood = "watch";
        dog.timer = 1.2;
      }
      if (
        dog.mood === "watch" &&
        d < 7 &&
        dog.timer <= 0 &&
        s.speed < 4.8 &&
        left > site.pad + 6 &&
        left < 180 &&
        s.asleep(site.key)
      )
        dog.mood = "lead";
      if (dog.mood === "lead" && d > 14) dog.mood = "wait";
      if (dog.mood === "wait" && d < 5.5) dog.mood = "lead";
      if (dog.mood === "lead") {
        yaw = toward;
        speed = Math.max(d < 7 ? 4.65 : 3.15, Math.min(s.speed + 0.75, 4.9));
      } else if (dog.mood === "wait" || dog.mood === "watch" || dog.mood === "arrived") {
        yaw = dog.mood === "wait" ? back + 0.86 : back;
        sit = dog.mood !== "watch" || dog.timer < -1;
        if (d > 18 && dog.mood !== "wait" && dog.timer < 0) {
          dog.mood = "rest";
          dog.timer = 0;
        }
      } else {
        if (dog.timer <= 0) {
          const a = home.yaw + Math.PI * 0.5,
            r = 3.8 * Math.sin(age * 0.41 + dog.seed * 19),
            x = home.x + Math.sin(a) * r,
            z = home.z + Math.cos(a) * r;
          dog.targetX = x;
          dog.targetZ = z;
          dog.timer = 18 + dog.seed * 12;
        }
        const gap = Math.hypot(dog.targetX - dog.x, dog.targetZ - dog.z);
        if (gap > 0.48) {
          yaw = Math.atan2(dog.x - dog.targetX, dog.z - dog.targetZ);
          speed = Math.min(1.8, gap);
        } else {
          yaw = home.yaw;
          sniff = dog.timer < 3.6;
          sit = !sniff;
        }
      }
    }
    this.move(dog, yaw, speed, sit, dt);
    if (sniff) {
      dog.lookY = ease(dog.lookY, -0.82 + 0.09 * Math.sin(age * 6), 4, dt);
      dog.lookX = ease(dog.lookX, Math.sin(age * 3) * 0.15, 4, dt);
    } else this.watch(dog, s.x, s.y + 1.55, s.z, dt, dog.mood === "wait" ? 22 : 12);

    // A few sparks lift out of the grass. As the spirit leaves, the last
    // ones turn up around its shoulders and linger in its place.
    const leaving = dog.mood === "flee",
      moving = dog.speed > 0.3,
      rate = leaving ? 27 : (moving ? 3.5 : 1.65) * (0.4 + s.night);
    if (d > 48) return;
    for (let n = dt * rate; n > Math.random(); n--) {
      const a = age * 4 + Math.random() * 6.28,
        r = moving && !leaving ? 0.13 : 0.23 + Math.random() * 0.31,
        c = Math.cos(a),
        u = Math.sin(a);
      fires.spark(
        dog.x + c * r,
        dog.y + 0.08 + Math.random() * (moving && !leaving ? 0.12 : 0.53),
        dog.z + u * r,
        -u * r,
        0.23 + Math.random() * 0.43,
        c * r,
        2.1 + Math.random(),
        0.012 + Math.random() * 0.008,
        amber,
        (leaving ? 1.65 : 0.48) + s.night * 2.1,
        0.21,
      );
    }
  }

  update(dt: number, age: number, player: Surroundings, company: Company | null, fires: FireShow) {
    if (this.companionCoat > 0) {
      this.companion ??= this.spawnAt(
        player.x + Math.cos(player.yaw) * 1.52,
        player.z - Math.sin(player.yaw) * 1.52,
        player.yaw,
        this.companionCoat,
        1.18,
        0.42,
      );
      this.stepFollower(this.companion, player, dt, fires);
    }

    for (let i = this.wild.length - 1; i >= 0; i--) {
      const dog = this.wild[i],
        d = Math.hypot(dog.x - player.x, dog.z - player.z);
      if (d > 285 || dog.spirit <= 0) {
        if (dog.spirit > 0) this.visited.delete(dog.home.site.key);
        this.wild.splice(i, 1);
      } else if (d < 95 || dog.mood === "flee") this.stepWild(dog, player, dt, age, fires);
    }
    this.settle(player.x, player.z);

    // Remote companions follow the same rules using the existing traveller pose.
    const seen = new Set<number>();
    if (company) {
      for (const o of company.others.values()) {
        if (o.echo || o.leaving || o.lit < 0.4) continue;
        const coat = o.look?.shiba ?? 0;
        if (coat <= 0) continue;
        const dist = Math.hypot(o.x - player.x, o.z - player.z);
        if (dist > 115) continue;
        seen.add(o.id);
        let dog = this.remoteCompanions.get(o.id);
        if (!dog) {
          dog = this.spawnAt(
            o.x + Math.cos(o.yaw) * 1.5,
            o.z - Math.sin(o.yaw) * 1.5,
            o.yaw,
            coat,
            1.16,
            (o.id * 0.37) % 1,
          );
          this.remoteCompanions.set(o.id, dog);
        }
        dog.coat = coat;
        if (performance.now() - (o.hailAt ?? -9e9) < 1600) dog.excited = 0.9;
        this.stepFollower(dog, o, dt, fires);
      }
    }
    for (const id of this.remoteCompanions.keys()) if (!seen.has(id)) this.remoteCompanions.delete(id);
  }

  // Legs keep time with the ground, and the body follows through turns.
  private carryOn(dog: ShibaAgent, dt: number) {
    if (dog.speed > 0.04) dog.phase = (dog.phase + (dog.speed / strideOf(dog.speed)) * dt) % 1;
    dog.turning = ease(dog.turning, clamp(shortAngle(dog.lastYaw, dog.yaw) / dt / 3, -1, 1), 7, dt);
    dog.lastYaw = dog.yaw;
  }
  // Friendly dogs look up at whoever stands beside them.
  private watch(dog: ShibaAgent, x: number, y: number, z: number, dt: number, range = 9) {
    const dx = x - dog.x,
      dz = z - dog.z,
      d = Math.hypot(dx, dz),
      side = shortAngle(dog.yaw, Math.atan2(-dx, -dz)),
      keen = smooth(range, range * 0.72, d) * smooth(2.1, 1.5, Math.abs(side)) * (1 - 0.7 * smooth(1.5, 4, dog.speed));
    dog.lookX = ease(dog.lookX, clamp(side, -1.05, 1.05) * keen, 4.5, dt);
    dog.lookY = ease(dog.lookY, clamp(Math.atan2(y - dog.y - 0.53 * dog.scale, d), -0.3, 0.75) * keen, 4.5, dt);
  }

  draw(player: { x: number; y: number; z: number }, age: number, ox: number, oz: number) {
    const { levels, shells, poses, skeleton } = this,
      all = [...(this.companion ? [this.companion] : []), ...this.remoteCompanions.values(), ...this.wild]
        .map((dog) => ({ dog, d: Math.hypot(dog.x - player.x, dog.y - player.y, dog.z - player.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, maxShibas);
    for (const c of [...levels, shells]) c.count = 0;
    all.forEach(({ dog, d }, row) => {
      pose(skeleton, dog, age);
      poses.write(row, skeleton, dog.x - ox, dog.y, dog.z - oz, dog.yaw, dog.scale);
      const c = levels[d < nearer[0] ? 0 : d < nearer[1] ? 1 : 2],
        fur = smooth(furry, furry * 0.62, d);
      c.row.setX(c.count, row);
      c.own.setXYZW(c.count++, dog.coat, dog.spirit, 0, fur);
      if (fur > 0.02 && shells.count + layers <= shells.row.count)
        for (let i = 1; i <= layers; i++) {
          shells.row.setX(shells.count, row);
          shells.own.setXYZW(shells.count++, dog.coat, dog.spirit, i / layers, fur);
        }
    });
    if (all.length) poses.picture.needsUpdate = true;
    for (const c of [...levels, shells]) {
      c.shape.instanceCount = c.count;
      if (c.count) c.row.needsUpdate = c.own.needsUpdate = true;
    }
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    for (const s of [this.skin, this.hair]) {
      s.look.dispose();
      s.caster.dispose();
    }
    this.poses.dispose();
    this.wool.dispose();
  }
}
