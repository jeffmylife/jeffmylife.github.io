import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DataTexture,
  DoubleSide,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  type Scene,
  type Vector4,
} from "three";
import { copiesOf, grain, Poses, Skeleton, skinning, type Bodies, type Copies } from "./bodies";
import { everywhere } from "./build";
import { tintOf, type Company, type Other } from "./company";
import { strangers, type FireShow } from "./fire";
import { common } from "./glsl";
import { clamp, ease, mix, smooth } from "./noise";
import type { Fire } from "./places";
import { cloakColumns, cloakRows, indexOf, wanderer as bones, type V } from "./rig";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { bits, cloaks, flames, helms } from "./wire";

const most = 32;
const tier2Max = 1024;
const horizonMax = 256;
// About as many sparks as one walking traveller keeps alight. When more people
// are near than there are sparks for, everybody throws fewer.
const keeps = 150;
const sparkling = 48; // metres
const magic = new Color(0.36, 1, 0.72);
const pale = new Color(0.88, 0.92, 1);
const colours = flames.map((_, i) => new Color(tintOf(i)));
const echoColours = colours.map((c) => c.clone().lerp(pale, 0.52));

export const cloakTints: Record<(typeof cloaks)[number], string> = {
  ash: "#45464a",
  moss: "#424b34",
  crimson: "#662a26",
  indigo: "#2f3a54",
  ochre: "#7a5a30",
  bone: "#93886f",
};
const cloakPalette = cloaks.map((k) => new Color(cloakTints[k]));

// ---- how a wanderer moves

const b = indexOf(bones);
const sides = (["L", "R"] as const).map((s) => ({
  e: s === "L" ? -1 : 1,
  thigh: b[`thigh${s}`],
  shin: b[`shin${s}`],
  foot: b[`foot${s}`],
  toe: b[`toe${s}`],
  ankle: bones[b[`foot${s}`]].at,
}));
// The torch's flame, on the resting body. It is held in the left hand.
const torchHead = ((): V => {
  const w = bones[b.handL].at,
    f = bones[b.foreL].at,
    d = [w[0] - f[0], w[1] - f[1], w[2] - f[2]],
    l = Math.hypot(...d),
    [x, y, z] = d.map((v) => v / l),
    k = -0.1 * y - z,
    a = [-x * k, -0.1 - y * k, -1 - z * k],
    m = Math.hypot(...a),
    long = 0.435;
  return [w[0] + x * 0.07 + (a[0] / m) * long, w[1] + y * 0.07 + (a[1] / m) * long, w[2] + z * 0.07 + (a[2] / m) * long];
})();

// A cut from the right shoulder down across the body. Each row: when, how far
// the body twists and leans, the arm, the elbow, and where the blade points.
const cut = [
  [0, 0, 0, 0.1, -0.12, 0, 0.32, -0.5, -0.42, 0],
  [0.26, -0.62, 0.12, 2.35, 0.4, -0.25, 1.55, 2.25, -0.35, 0.25],
  [0.34, -0.5, 0.06, 2.4, 0.32, -0.2, 1.3, 1.9, -0.25, 0.3],
  [0.48, 0.3, -0.24, 1.25, -0.25, 0.15, 0.25, -0.1, 0.15, 0.55],
  [0.62, 0.72, -0.34, 0.6, -0.62, 0.45, 0.35, -0.72, 0.85, 0.75],
  [0.74, 0.62, -0.26, 0.45, -0.55, 0.4, 0.45, -0.75, 0.75, 0.6],
  [1, 0, 0, 0.1, -0.12, 0, 0.32, -0.5, -0.42, 0],
];
function cutting(t: number, k: number) {
  let i = 0;
  while (i < cut.length - 2 && t > cut[i + 1][0]) i++;
  const p = cut[i],
    q = cut[i + 1];
  return mix(p[k], q[k], smooth(p[0], q[0], t));
}
// How far two steps carry somebody at this speed.
const strideOf = (speed: number) => 0.78 + 0.43 * speed;

function pose(s: Skeleton, w: WalkAnim, time: number) {
  const { speed, hail, swim, seed } = w,
    run = smooth(3.4, 6.4, speed) * (1 - swim),
    go = smooth(0.08, 1.2, speed) * (1 - swim),
    still = (1 - go) * (1 - swim),
    turn = Math.PI * 2,
    t = w.phase * turn,
    slow = time + seed * 50;
  const struck = w.strikeT > 0 ? w.strikeT : 0,
    hit = struck ? smooth(0, 0.1, struck) * smooth(1, 0.86, struck) : 0;
  const breath = Math.sin(slow * 1.7) * (0.011 + 0.012 * go),
    shift = Math.sin(slow * 0.33) * still,
    // Walking is highest over the standing leg, running in the air between.
    bob = go * mix(-Math.cos(t * 2 + 0.5) * 0.02, Math.cos(t * 2 - 0.55) * 0.042, run),
    lean = -(0.035 + 0.02 * speed) * go - 0.1 * run,
    hips = -Math.cos(t) * mix(0.12, 0.2, run) * go,
    drop = Math.sin(t) * mix(0.045, 0.03, run) * go;
  s.root(
    shift * 0.022 + Math.sin(t - 0.25) * -0.018 * go * (1 - run),
    -0.022 - 0.014 * go - 0.045 * run + bob - 0.075 * hit - 0.16 * swim + Math.sin(slow * 2.1) * 0.03 * swim,
    0.015 * still,
    lean * 0.45 - 0.55 * swim,
    hips + cutting(struck, 1) * 0.35 + shift * 0.05 - w.turning * 0.08,
    drop - shift * 0.035 + w.turning * 0.05 * go,
  );
  const twist = -hips * 1.05 + cutting(struck, 1) * 0.38;
  s.bend(b.spine, lean * 0.35 + cutting(struck, 2) * 0.5 + hail * 0.05, twist * 0.7, -drop * 0.7 + shift * 0.02);
  s.bend(b.chest, lean * 0.3 + breath + cutting(struck, 2) * 0.5 + hail * 0.09 + 0.12 * swim, twist * 0.9, -drop * 0.55 + hail * -0.06);
  const glance = Math.sin(slow * 0.41) * Math.sin(slow * 0.23 + 1) * 0.42 * still;
  s.bend(b.neck, -0.03 + swim * 0.3 - lean * 0.25, glance * 0.35 - twist * 0.25);
  s.face(b.head, lean * 0.3 + hail * 0.2 + Math.sin(slow * 0.57) * 0.035 * still - 0.035 + swim * 0.05, glance + cutting(struck, 1) * 0.35, shift * 0.02);

  // ---- feet that stay where they are put down
  const duty = mix(0.61, 0.36, run),
    span = Math.min((strideOf(speed) * duty) / 2, mix(0.37, 0.44, run));
  const heel: number[] = [];
  for (const l of sides) {
    const u = (((w.phase + (l.e < 0 ? 0 : 0.5)) % 1) + 1) % 1;
    let z: number, up: number, tip: number;
    if (u < duty) {
      const k = u / duty;
      z = mix(-span, span, k);
      up = 0;
      // Down on the heel, over the flat foot, and off the toes.
      tip = mix(0.34, 0.06, run) * smooth(0.2, 0, k) - mix(0.62, 0.8, run) * smooth(0.56, 1, k);
    } else {
      const k = (u - duty) / (1 - duty);
      z = mix(span, -span, k * k * (3 - 2 * k)) + Math.sin(k * Math.PI) * 0.05;
      up = Math.sin(Math.PI * k ** 0.72) * mix(0.085, 0.33, run) * (1 - 0.25 * k);
      tip = mix(-mix(0.62, 0.8, run), mix(0.34, 0.06, run), smooth(0.05, 0.85, k)) - Math.sin(k * Math.PI) * 0.35 * run;
    }
    z *= go;
    up *= go;
    tip *= go;
    // The stance at rest: one foot a little ahead, toes turned out.
    const rest = still * (l.e < 0 ? -0.075 : 0.06);
    let x = l.ankle[0] * mix(1.12, mix(0.72, 0.45, run), go) + shift * 0.004;
    z += rest + hit * still * (l.e < 0 ? -0.2 : 0.13);
    if (swim > 0.01) {
      const kick = Math.sin(t * 2 + (l.e < 0 ? 0 : Math.PI));
      x = mix(x, l.e * 0.13, swim);
      z = mix(z, 0.42 + kick * 0.17, swim);
      up = mix(up, 0.2 + kick * -0.07, swim);
      tip = mix(tip, -0.95, swim);
    }
    const pivotY = 0,
      pivotZ = tip < 0 ? -0.1 : 0.075,
      c = Math.cos(tip),
      n = Math.sin(tip),
      ry = l.ankle[1] - pivotY,
      rz = l.ankle[2] - pivotZ;
    const ankle: V = [x, up + ry * c - rz * n, pivotZ + z + ry * n + rz * c];
    const out = -l.e * mix(0.2, 0.06, go);
    s.reach(l.thigh, l.shin, l.ankle, ankle, [l.e * mix(0.24, 0.05, go), 0, -1]);
    s.face(l.foot, tip, out, 0);
    s.face(l.toe, up > 0.01 ? tip * 0.8 : Math.max(tip, 0) + Math.min(tip, 0) * 0.12, out, 0);
    heel.push(Math.max(s.at[l.foot * 3 + 2] + 0.09, s.at[l.shin * 3 + 2] + 0.06), s.at[l.foot * 3 + 1]);
  }

  // ---- arms: the torch is carried high and steady, the sword low and ready
  const swing = Math.cos(t) * go,
    wave = Math.sin(time * 5.2) * 0.13 * hail;
  s.bend(b.clavL, 0, 0, -0.1 * hail - breath * 0.6);
  s.bend(
    b.armL,
    mix(0.34 - swing * mix(0.12, 0.2, run) + breath, 2.62, hail) + swim * 0.75 * (1 - hail),
    mix(0.12, 0, hail),
    mix(-0.02, 0.16 + wave, hail),
  );
  s.bend(b.foreL, mix(1.22 + run * 0.12 - swing * 0.06, 0.34, hail), 0, mix(0.1, 0, hail));
  s.face(b.handL, mix(1.4 - run * 0.1 - swing * 0.05, 1.62 + wave * 0.3, hail), mix(0.1, 0, hail) - hips * 0.2, mix(0.05, wave * 0.8, hail));
  const free = 1 - hit;
  s.bend(b.clavR, 0, 0, breath * 0.6 + 0.16 * hit * smooth(0.5, 0.2, struck));
  s.bend(
    b.armR,
    mix(0.08 + swing * mix(0.24, 0.5, run) - 0.12 * run + swim * (1.1 + Math.sin(t * 2) * 0.5), cutting(struck, 3), hit),
    mix(0, cutting(struck, 5), hit),
    mix(-0.13 + 0.05 * run, cutting(struck, 4), hit),
  );
  s.bend(b.foreR, mix(0.3 + run * 0.75 + swing * 0.1, cutting(struck, 6), hit), 0, 0);
  s.face(
    b.handR,
    mix(-0.5 + swing * 0.12 + run * 0.42 + breath + swim * 0.3, cutting(struck, 7), hit),
    mix(-0.36 - run * 0.2 + hips * 0.4, cutting(struck, 8), hit),
    cutting(struck, 9) * (1 - free),
  );

  // ---- cloth: gravity pulls it down, speed and wind stream it back, legs push it
  // Bending forward leaves the cloth hanging clear of the back.
  const bent = Math.max(0, -(lean + cutting(struck, 2) - 0.45 * swim)) * 0.8;
  const gust = 0.5 + 0.5 * Math.sin(slow * 0.7) * Math.sin(slow * 0.31 + 2);
  cloakColumns.forEach((a, i) => {
    const left = i < 2,
      outer = i === 0 || i === 3,
      [z, y] = left ? heel : heel.slice(2);
    cloakRows.forEach((_, j) => {
      const bone = b[`cloak${i}${j}`],
        flap = Math.sin(time * (2.1 + speed * 0.9) - j * 1.05 + i * 1.7 + seed * 30) * (0.018 + 0.03 * gust + 0.022 * speed) * (0.35 + j * 0.3),
        stream = w.lift * [0.42, 0.86, 1.02, 1.12][j],
        // Keep in front of whichever heel swings back into the hem.
        low = clamp((1.32 - y) / 0.9),
        push = j ? Math.max(0, Math.atan2(z - 0.2, 1.25 - y * 0.5)) * [0, 0.55, 1, 0.9][j] * low * (outer ? 0.75 : 1) : 0;
      s.face(
        bone,
        -Math.max(stream + flap + 0.02, push + flap * 0.4, bent),
        (s.turn[b.chest * 9 + 2] || 0) * [0.9, 0.7, 0.45, 0.3][j],
        w.sway * (0.4 + j * 0.25) + Math.sin(a) * (w.lift * 0.1 + 0.02) + flap * 0.35 * Math.cos(i * 2.1),
      );
    });
  });
  for (const [name, own] of [
    ["A", 0],
    ["B", 1.9],
  ] as const)
    for (let j = 0; j < 3; j++) {
      const flutter = Math.sin(time * (3.4 + speed * 1.5) - j * 1.35 + own + seed * 20) * (0.07 + 0.075 * gust + 0.03 * speed);
      s.face(
        b[`tail${name}${j}`],
        -Math.min(1.45, 0.16 + 0.2 * gust + w.lift * 1.5 + j * 0.07) - flutter * (0.5 + j * 0.4) + 0.3,
        flutter * 0.5 * j,
        w.sway * 1.3 + flutter * 0.55 + (own ? -0.08 : 0.1),
      );
    }
}

// Where somebody's torch burns, from where they stand and look.
export function torchOf(o: { x: number; y: number; z: number; yaw: number }, low = false, hail = 0) {
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw),
    ahead = mix(0.44, 0.25, hail);
  return [
    o.x - s * ahead - c * 0.32,
    o.y + (low ? 1.4 : 1.58) + hail * 0.72,
    o.z - c * ahead + s * 0.32,
  ] as const;
}

const paletteGlsl = `
vec3 flamePalette(int idx) {
${colours.map((c, i) => `  if (idx == ${i}) return vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)});`).join("\n")}
  return vec3(1., .62, .22);
}
`;

const cloakPaletteGlsl = `
vec3 cloakPalette(int idx) {
${cloakPalette.map((c, i) => `  if (idx == ${i}) return vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)});`).join("\n")}
  return vec3(.31, .31, .35);
}
`;

const depthGlsl = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uPixels;
float visible(float depth, float soft) {
  float z = texture2D(tDepth, gl_FragCoord.xy / uPixels).r;
  float n = .14, f = 5200.;
  float there = n * f / (f - z * (f - n));
  return clamp((there - depth) / soft, 0., 1.);
}
`;

interface WalkAnim {
  far: number;
  side: number;
  struck: boolean;
  phase: number;
  speed: number;
  strikeT: number;
  hail: number;
  swim: number;
  seed: number;
  // How far the cloak streams back, how it sways, and how fast they turn.
  lift: number;
  sway: number;
  turning: number;
  yaw: number;
}

// ---- what they are made of

const armFrom = bones[b.armR].at,
  armTo = bones[b.foreR].at;
const vec = (v: readonly number[]) => `vec3(${v.map((x) => x.toFixed(4)).join(", ")})`;
const garb = (shared: Uniforms, own: Uniforms) =>
  surface(
    shared,
    /* glsl */ `
${skinning}
attribute vec4 aOwn; // cloak colour, how much an echo, seed
varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vM; varying vec4 vData; varying vec4 vFlow; varying vec4 vOwn;
void main() {
  vL = rested(); vM = normal; vData = data; vFlow = flow; vOwn = aOwn;
  mat3x4 m = bones();
  vP = vec4(vL, 1.) * m;
  vN = normalize(vec4(normal, 0.) * m);
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
    cloakPaletteGlsl +
      grain +
      /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vM; varying vec4 vData; varying vec4 vFlow; varying vec4 vOwn;
void cut() {
  // Hems are worn to threads, and torn where they have caught on things.
  if (vFlow.w > .01) {
    vec3 p = vL + vOwn.z * 3.;
    float torn = soft3(p * vec3(31., 9., 31.)) * .62 + soft3(p * vec3(150., 26., 150.)) * .38;
    if (vFlow.w > .36 + .72 * torn) discard;
  }
  // An echo comes apart like mist before it reaches the ground.
  if (vOwn.y > .5) {
    float mist = soft3(vL * vec3(34., 11., 34.) + vec3(0., uTime * .22, 0.)) * .7 + soft3(vL * 120.) * .3;
    if (mist < smoothstep(.95, .02, vL.y) * .78 + .12) discard;
  }
}
#ifndef DEPTH
// What a polished thing sees around it.
vec3 around(vec3 r) {
  vec3 low = uHorizon * .1 + uLightCol * max(uLightDir.y, 0.) * vec3(.075, .08, .045);
  vec3 c = mix(low, uHorizon * .95, smoothstep(-.12, .1, r.y));
  c = mix(c, uZenith * 1.25 + uHorizon * .2, smoothstep(.05, .75, r.y));
  return c + uGlow * .5 * pow(max(dot(r, uSunDir), 0.), 4.);
}
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  bool inside = !gl_FrontFacing;
  if (inside) n = -n;
  int kind = int(vData.x * 15. + .5);
  float ao = vData.y, bulge = vData.z * 2. - 1., wear = vData.w, d = distance(uEye, vP);
  float near = smoothstep(13., 4., d), mid = smoothstep(45., 14., d);
  vec3 run = normalize(vFlow.xyz + 1e-4), side = normalize(cross(vM, run) + 1e-5);
  float broad = soft3(vL * 6.3 + vOwn.z * 9.), patch_ = soft3(vL * 21. + 5.), fine = soft3(vL * 90.) - .5;
  vec3 col; float rough = .9, metal = 0., wrap = .12, thin = 0.; vec3 glow = vec3(0.);
  vec3 dye = cloakPalette(int(vOwn.x + .5));

  if (kind <= 2) {
    // Heavy wool: threads both ways, felted by weather, paler where it rubs.
    float warp = combed(vL, run, 420.), weft = combed(vL + 7., side, 420.), nap = combed(vL, run, 110.);
    float weave_ = (max(warp, weft) * .8 + warp * weft * 2.) * near + nap * .5 * mid;
    float height = weave_ * .0016 + (patch_ - .5) * .0032 + (broad - .5) * .004;
    vec3 earth = vec3(.052, .037, .024);
    if (kind == 0) col = dye * mix(.72, 1.22, broad) * (1. + (patch_ - .5) * .3);
    else if (kind == 1) {
      // The coat is quilted in long channels down the chest, plain below the belt.
      col = mix(vec3(.05, .042, .035), dye * .5, .42) * mix(.75, 1.2, broad);
      float turn = atan(vL.x, -vL.z + .02) * 5.4, seam = abs(fract(turn) - .5) * 2.;
      float quilt = smoothstep(1.03, 1.06, vL.y) * mid;
      height += quilt * .009 * (1. - pow(seam, 4.));
      ao *= 1. - quilt * .45 * smoothstep(.8, 1., seam);
    } else col = mix(vec3(.062, .054, .046), vec3(.035, .031, .029), broad) * (vL.y > 1.58 && wear > .9 ? .05 : 1.);
    // Sun and rubbing take the colour out of ridges.
    float worn = smoothstep(.05, .5, bulge + (patch_ - .5) * .5) * .3 + smoothstep(.55, .85, broad) * .16;
    col = mix(col, vec3(dot(col, vec3(.35, .5, .15))) * 1.55 + .006, worn);
    col *= 1. + weave_ * .55;
    // Mud climbs from the road.
    float mud = kind == 0 && vL.y > 1.45 ? 0. : smoothstep(.62, .12, vL.y + (patch_ - .5) * .34 + (broad - .5) * .3);
    col = mix(col, earth * mix(.7, 1.35, patch_), mud * .78);
    if (kind == 0 && vL.y > 1.45) { col *= mix(1., .16, wear); ao *= mix(1., .35, wear); }
    if (inside) { col *= .55; ao *= .62; }
    n = raised(vP, n, height, .85);
    rough = .93; wrap = .22; thin = inside ? 0. : .05;
    // The nap catches light at the edges.
    glow += (uHorizon * .3 + uLightCol * .1 * max(dot(-v, uLightDir) + .5, 0.)) * pow(1. - max(dot(n, v), 0.), 4.) * col * 1.5 * ao;
  } else if (kind == 3) {
    float cells = soft3(vL * 260.) * near, creases = abs(combed(vL, side, 75.)) * mid;
    col = mix(vec3(.066, .037, .021), vec3(.03, .02, .015), broad * .75 + wear * .2);
    float rubbed = smoothstep(.12, .7, bulge + (patch_ - .5) * .7);
    col = mix(col, vec3(.17, .1, .055), rubbed * .55);
    col *= .82 + .36 * patch_ - creases * .5;
    float mud = smoothstep(.34, .02, vL.y + (patch_ - .5) * .22) * step(vL.y, .5);
    col = mix(col, vec3(.06, .044, .029) * mix(.6, 1.3, patch_), mud * .8);
    n = raised(vP, n, cells * .0007 - creases * .0016 + (patch_ - .5) * .0024, .85);
    rough = mix(.56, .72, patch_) + mud * .25 - rubbed * .08;
  } else if (kind == 4) {
    // Old steel, beaten out by hand and cleaned less often than it should be.
    float dents = soft3(vL * 62.) + .5 * soft3(vL * 130.), scratch = combed(vL * 1.3, run, 300.) * near;
    float rust = smoothstep(.52, .82, broad * .55 + patch_ * .4 + (1. - ao) * .55 - bulge * .25) * wear;
    // Only the blade is kept bright. Plates are rubbed pale here and there.
    float bright = wear < .3 ? .4 + .4 * patch_ : smoothstep(.5, 1., bulge + (patch_ - .5) * .9 + (broad - .5) * .7) * .34;
    col = mix(vec3(.15, .147, .143), vec3(.07, .07, .073), smoothstep(.25, .75, broad)) * (.7 + .6 * patch_);
    col = mix(col, vec3(.36, .35, .335), bright * .75);
    col = mix(col, vec3(.035, .029, .024), smoothstep(.8, .35, ao) * .7 * wear);
    col = mix(col, vec3(.12, .055, .024), rust * .75);
    col *= 1. + scratch * .5;
    n = raised(vP, n, dents * .0016 * wear + scratch * .0004 + rust * fine * .0012, .7);
    metal = mix(1., .3, rust); rough = clamp(mix(.4, .3, bright) + (patch_ - .5) * .22 + rust * .4 + scratch * .15, .2, .95);
  } else if (kind == 5) {
    // Rows of linked rings, each row leaning the other way.
    vec3 axis = normalize(${vec(armTo)} - ${vec(armFrom)}), q = vL - ${vec(armFrom)};
    vec3 e = normalize(cross(axis, vec3(0., 0., 1.))), f = cross(axis, e);
    vec2 u = vec2(atan(dot(q, e), dot(q, f)) * 9.55, dot(q, axis) * 128.);
    float row = floor(u.y); u.x += mod(row, 2.) * .5;
    vec2 c = fract(u) - .5; c.y += c.x * (mod(row, 2.) * 2. - 1.) * .35;
    float ring = 1. - smoothstep(.07, .16, abs(length(c * vec2(1., 1.15)) - .33));
    float shown = mix(.45, ring, near);
    col = mix(vec3(.02, .019, .019), mix(vec3(.3, .29, .28), vec3(.16, .1, .065), smoothstep(.55, .8, broad)), shown);
    n = raised(vP, n, ring * near * .0018, 1.);
    ao *= mix(.45, 1., shown); metal = .8; rough = .42;
  } else if (kind == 6) {
    vec3 bump; float hollow;
    vec4 bark = tri(vL * 2.2 + 3., normalize(vM), 1., BARK, bump, hollow, 1.);
    float line = combed(vL, run, 150.);
    col = mix(bark.rgb * vec3(1.05, .82, .62), vec3(.09, .055, .032), .4) * (1. + line * .9);
    col = mix(col, vec3(.012, .01, .009), wear);
    n = raised(vP, n, line * .0028 + bark.a * .002, .9);
    ao *= mix(.6, 1., hollow);
  } else if (kind == 7) {
    float strands = combed(vL, run, 230.);
    col = mix(vec3(.25, .185, .115), vec3(.12, .08, .046), broad) * (1. + strands * 1.1);
    col = mix(col, vec3(.011, .009, .008), smoothstep(.15, .7, wear + strands * .3));
    n = raised(vP, n, strands * .0026, .9);
    // Threads still glowing under the flame.
    float hot = smoothstep(.66, .84, soft3(vL * vec3(240., 150., 240.) + vec3(0., -uTime * .25, 0.)) * .55 + soft3(vL * 60. - uTime * .1) * .5 + wear * .12 - .1) * smoothstep(.55, 1., wear);
    glow = vec3(1., .3, .055) * hot * 1.5;
  } else if (kind == 8) {
    // Antler: dark and furrowed at the root, rubbed pale towards the points.
    float furrow = combed(vL, run, 120.);
    col = mix(vec3(.3, .225, .14), vec3(.105, .066, .038), clamp(wear * .85 + furrow * .9 + (patch_ - .5) * .5, 0., 1.));
    n = raised(vP, n, furrow * .0036 + (patch_ - .5) * .0014, .9);
    rough = .62;
  } else if (kind == 9) {
    col = mix(vec3(.23, .125, .083), vec3(.17, .085, .056), patch_) * mix(1., .12, wear) * mix(.05, 1., smoothstep(.35, .95, ao));
    n = raised(vP, n, soft3(vL * 340.) * .0004 * near, .8);
    rough = .56; wrap = .3;
  } else if (kind == 10) {
    float strands = combed(vL, run, 380.), locks = combed(vL + 2., run, 120.);
    col = mix(vec3(.028, .019, .013), vec3(.075, .048, .029), clamp(.4 + strands * .9 + locks * .7, 0., 1.));
    n = raised(vP, n, strands * .0015 + locks * .003, .9);
    float along = dot(normalize(run), normalize(uLightDir + v));
    glow = uLightCol * col * pow(max(1. - along * along, 0.), 30.) * .3 * ao * max(dot(n, uLightDir), 0.);
    rough = .55; wrap = .25;
  } else if (kind == 11) {
    col = mix(vec3(.42, .27, .11), vec3(.15, .095, .05), smoothstep(.25, .8, broad * .5 + patch_ * .4 + (1. - ao) * .5));
    metal = .88; rough = .4 + (patch_ - .5) * .25;
  } else {
    col = mix(vec3(.17, .14, .12), vec3(.04, .026, .016), smoothstep(.86, .89, wear));
    col = mix(col, vec3(.004), smoothstep(.955, .968, wear));
    col *= mix(.1, 1., smoothstep(.1, .5, ao)); ao *= .5; rough = .2;
  }

  // Quiet-land echoes are pale and cold, brightest at the edges.
  if (vOwn.y > .5) {
    float rim = pow(1. - max(dot(n, v), 0.), 2.2);
    col = mix(vec3(dot(col, vec3(.3, .5, .2))) * .8, vec3(.17, .215, .29), .6); metal *= .3;
    glow = vec3(.2, .28, .42) * (.1 + rim * 1.25);
  }
  ao = kind <= 2 ? mix(ao, 1., .34) : ao * mix(.6, 1., ao);
  Skin s = Skin(max(col, 0.), rough, metal, ao, thin, 0., wrap);
  vec3 lit = shade(vP, n, v, s, sunShadow(vP + normalize(vN) * (gl_FrontFacing ? .03 : -.03), n, 0.), 1.);
  if (metal > .3) {
    vec3 f = col + (1. - col) * pow(1. - max(dot(n, v), 0.), 5.) * .6;
    lit += around(reflect(-v, n)) * f * metal * ao * (1. - rough * .55) * .62;
  }
  return lit + glow;
}
#endif`,
    { side: DoubleSide, own },
  );

// Metres at which each level of detail takes over.
const nearer = [7.5, 24];

// 3-Tier GPU Crowd LOD renderer:
//   Tier 1 (nearest 32, <130 m): sculpted wanderers at three levels of detail (4 heads, 6 cloak dyes),
//     moved by a skeleton posed here and skinned on the GPU, with shadows, torches & footprints.
//   Tier 2 (up to 1,024, 110–1,350 m): 1 GPU instanced draw evaluating Wire v2 arc knots in the vertex shader.
//   Tier 3 (10,000+ horizon): 256 GPU-synthesized rising embers sampled from the 32x32 ember field.
export class Travellers {
  private readonly look: Surface;
  private readonly poses = new Poses(bones, most);
  private readonly skeleton = new Skeleton(bones);
  private readonly meshes: Mesh[] = [];
  // One list of copies for every level of detail, of the body and of each head.
  private readonly bodies: Copies[];
  private readonly heads: Copies[][];
  private warm = false;
  private readonly crowdData = new Float32Array(tier2Max * 2 * 4);
  private readonly crowdTex: DataTexture;
  private readonly crowdMesh: Mesh<InstancedBufferGeometry>;
  private readonly crowdMat: ShaderMaterial;
  private readonly horizonMesh: Mesh<InstancedBufferGeometry>;
  private readonly horizonMat: ShaderMaterial;
  private readonly walked = new Map<number, WalkAnim>();
  private readonly slotStamp = new Int32Array(tier2Max).fill(-1);
  private readonly slotAlive = new Uint8Array(tier2Max);
  private lastOx = 1e9;
  private lastOz = 1e9;

  constructor(
    private readonly scene: Scene,
    private readonly over: Scene,
    shared: Uniforms,
    fireUniforms: Uniforms,
    emberTex: DataTexture,
    emberOrigin: Vector4,
    sculpted: Bodies,
  ) {
    // ---- Tier 1: sculpted wanderers, all wearing the same material
    this.look = garb(shared, { tBones: { value: this.poses.picture } });
    const add = (part: string) =>
      [0, 1, 2].map((level) => {
        const copies = copiesOf(sculpted[part], level, most),
          mesh = new Mesh(copies.shape, this.look.look);
        mesh.userData.caster = this.look.caster;
        mesh.layers.enable(1);
        mesh.frustumCulled = false;
        scene.add(mesh);
        this.meshes.push(mesh);
        return copies;
      });
    this.bodies = add("body");
    this.heads = helms.map(add);

    // ---- Tier 2: 1,024 GPU-evaluated distant travellers (1 instanced draw call)
    this.crowdTex = new DataTexture(this.crowdData, tier2Max, 2, RGBAFormat, FloatType);
    this.crowdTex.minFilter = NearestFilter;
    this.crowdTex.magFilter = NearestFilter;
    this.crowdTex.needsUpdate = true;

    const cg = new InstancedBufferGeometry();
    cg.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    cg.setIndex([0, 1, 2, 0, 2, 3]);
    const slots = new Float32Array(tier2Max);
    for (let i = 0; i < tier2Max; i++) slots[i] = i;
    cg.setAttribute("aSlot", new InstancedBufferAttribute(slots, 1));
    cg.boundingSphere = everywhere;
    cg.instanceCount = 0;

    this.crowdMat = new ShaderMaterial({
      uniforms: {
        ...fireUniforms,
        tCrowd: { value: this.crowdTex },
        uCrowdNow: { value: 0 },
      },
      vertexShader:
        common +
        paletteGlsl +
        /* glsl */ `
uniform sampler2D tCrowd;
uniform float uCrowdNow;
attribute float aSlot;
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  int slot = int(aSlot + .5);
  vec4 r0 = texelFetch(tCrowd, ivec2(slot, 0), 0);
  vec4 r1 = texelFetch(tCrowd, ivec2(slot, 1), 0);
  float lit = fract(r1.w);
  int meta = int(floor(r1.w));
  bool isEcho = meta >= 8;
  int flameIdx = meta - (isEcho ? 8 : 0);
  if (lit < .015) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  // Evaluate Wire v2 arc prediction right in the vertex shader.
  float dt = clamp(uCrowdNow - r0.w, 0., 1.5);
  float w = r1.z;
  float a = w * dt;
  float along = abs(a) < 1e-4 ? dt * (1. - a * a / 6.) : sin(a) / w;
  float aside = abs(a) < 1e-4 ? dt * a * .5 : (1. - cos(a)) / w;
  float vx = -sin(r1.y) * r1.x;
  float vz = -cos(r1.y) * r1.x;
  vec3 wp = vec3(r0.x + vx * along + vz * aside, r0.y + 1.58, r0.z + vz * along - vx * aside);
  float dist = length(wp - uEye);
  // Smooth 20 m crossfade out of Tier 1 (110 -> 130 m) and out at horizon.
  float tierFade = isEcho ? smoothstep(82., 104., dist) : smoothstep(108., 130., dist);
  float farFade = 1. - smoothstep(1220., 1380., dist);
  float flick = .86 + .14 * sin(uTime * 10.5 + aSlot * 2.7) * sin(uTime * 6.9 + aSlot);
  float level = lit * tierFade * farFade * flick * (.38 + .65 * uNight) * (isEcho ? .62 : 1.15);
  if (level < .01) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  vec4 v = viewMatrix * vec4(wp, 1.);
  vD = -v.z;
  // Cap screen-space size so 1,000 overlapping glows never crush mobile fill-rate.
  float size = min(.38 * max(1., vD * .026), max(1.2, vD * .024));
  v.xy += position.xy * size;
  vUv = position.xy;
  vec3 tint = flamePalette(flameIdx);
  if (isEcho) tint = mix(tint, vec3(.88, .93, 1.), .55);
  vCol = vec4(tint, level);
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader:
        common +
        depthGlsl +
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  float r = length(vUv);
  if (r > 1. || vCol.a < .01) discard;
  float c = exp(-r * 8.5) * .52 + exp(-r * 32.) * 2.3
    + exp(-abs(vUv.x) * 56. - abs(vUv.y) * 7.) * .15
    + exp(-abs(vUv.y) * 56. - abs(vUv.x) * 9.) * .09;
  gl_FragColor = vec4(vCol.rgb * c * (1. - r) * vCol.a * visible(vD, 2.5), 1.);
}`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.crowdMesh = new Mesh(cg, this.crowdMat);
    this.crowdMesh.frustumCulled = false;
    this.crowdMesh.renderOrder = 1;
    this.crowdMesh.visible = false;
    over.add(this.crowdMesh);

    // ---- Tier 3: 256 GPU-synthesized rising embers from the 32x32 crowd field
    const hg = new InstancedBufferGeometry();
    hg.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    hg.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(horizonMax);
    for (let i = 0; i < horizonMax; i++) seeds[i] = i;
    hg.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 1));
    hg.boundingSphere = everywhere;
    hg.instanceCount = horizonMax;

    this.horizonMat = new ShaderMaterial({
      uniforms: {
        ...fireUniforms,
        tEmber: { value: emberTex },
        uFieldOrigin: { value: emberOrigin },
      },
      vertexShader:
        common +
        /* glsl */ `
uniform sampler2D tEmber;
uniform vec4 uFieldOrigin;
attribute float aSeed;
varying vec2 vUv; varying float vD; varying vec4 vCol;
float h11(float p) { return fract(sin(p * 127.1 + 311.7) * 43758.5453); }
void main() {
  if (uFieldOrigin.w < .5) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  float life = fract(uTime * (.09 + h11(aSeed + 3.) * .08) + h11(aSeed + 7.));
  float cycle = floor(uTime * (.09 + h11(aSeed + 3.) * .08) + h11(aSeed + 7.));
  float pick = aSeed * 19.37 + cycle * 7.13;
  vec2 cell = floor(vec2(h11(pick), h11(pick + 11.3)) * 32.);
  vec4 ef = texelFetch(tEmber, ivec2(cell), 0);
  if (ef.a < .04 || h11(pick + 29.1) > min(1., ef.a * 1.8)) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  float cellSize = uFieldOrigin.z / 32.;
  vec2 jitter = vec2(h11(pick + 41.7), h11(pick + 59.9));
  vec3 wp = vec3(
    uFieldOrigin.x + (cell.x + jitter.x) * cellSize + uWind.x * life * 18.,
    18. + h11(pick + 73.1) * 42. + life * (45. + ef.a * 55.),
    uFieldOrigin.y + (cell.y + jitter.y) * cellSize + uWind.y * life * 18.
  );
  float dist = length(wp - uEye);
  if (dist < 140. || dist > 2600.) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  vec4 v = viewMatrix * vec4(wp, 1.);
  vD = -v.z;
  float env = smoothstep(0., .18, life) * (1. - smoothstep(.65, 1., life));
  float size = min(max(.65, vD * .0055), 8.);
  v.xy += position.xy * size;
  vUv = position.xy;
  vCol = vec4(ef.rgb * 3.0, env * (.42 + .95 * uNight) * (.48 + .52 * ef.a));
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader:
        common +
        depthGlsl +
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1. || vCol.a < .01) discard;
  float c = exp(-r * 5.5) * (1. - r) + .6 * smoothstep(.18, 0., r);
  gl_FragColor = vec4(vCol.rgb * c * vCol.a * visible(vD, 4.), 1.);
}`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.horizonMesh = new Mesh(hg, this.horizonMat);
    this.horizonMesh.frustumCulled = false;
    this.horizonMesh.renderOrder = 1;
    this.horizonMesh.visible = false;
    over.add(this.horizonMesh);
  }

  // Add everybody's body and fire to what is about to be drawn across all 3 LOD tiers.
  update(
    dt: number,
    time: number,
    company: Company | null,
    eye: { x: number; y: number; z: number },
    night: number,
    ox: number,
    oz: number,
    show: FireShow,
    fires: (Fire & { d: number })[],
    glints: Parameters<FireShow["update"]>[5],
    emberFieldActive = false,
  ) {
    const nowMs = performance.now(),
      nowSec = nowMs / 1000;
    const originShifted = ox !== this.lastOx || oz !== this.lastOz;
    if (originShifted) {
      this.lastOx = ox;
      this.lastOz = oz;
    }

    const others = company?.others;
    const near: { o: Other; d: number }[] = [];
    let maxSlot = -1;
    let dirtyTex = false;

    this.slotAlive.fill(0);

    if (others) {
      for (const o of others.values()) {
        const d = Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z);
        if (d < 140) near.push({ o, d });
        const slot = o.id & 1023;
        this.slotAlive[slot] = 1;
        if (slot > maxSlot) maxSlot = slot;
        const stamp = o.version * 32 + Math.round(o.lit * 20) + (o.echo ? 1 : 0);
        if (originShifted || this.slotStamp[slot] !== stamp) {
          this.slotStamp[slot] = stamp;
          const last = o.knots[o.knots.length - 1];
          const k = last?.knot;
          const r0 = slot * 4;
          const r1 = (tier2Max + slot) * 4;
          const baseX = k ? k.x : o.x;
          const baseZ = k ? k.z : o.z;
          this.crowdData[r0] = baseX - ox;
          this.crowdData[r0 + 1] = o.y;
          this.crowdData[r0 + 2] = baseZ - oz;
          this.crowdData[r0 + 3] = last ? (last.when + o.delay) / 1000 : nowSec;
          this.crowdData[r1] = k ? k.speed : 0;
          this.crowdData[r1 + 1] = k ? k.heading : o.yaw;
          this.crowdData[r1 + 2] = k ? k.turn : 0;
          const meta = (o.flame % flames.length) + (o.echo ? 8 : 0);
          this.crowdData[r1 + 3] = meta + clamp(o.lit, 0, 0.99);
          dirtyTex = true;
        }
        if (!o.echo && o.state & bits.out && d < 500)
          glints.push({ x: o.fx, y: o.fy, z: o.fz, size: 0.6, colour: magic, level: 0.95 * o.lit });
      }
    }

    for (let s = 0; s < tier2Max; s++) {
      if (!this.slotAlive[s] && this.slotStamp[s] !== -1) {
        this.slotStamp[s] = -1;
        this.crowdData[(tier2Max + s) * 4 + 3] = 0;
        dirtyTex = true;
      }
    }

    if (dirtyTex) this.crowdTex.needsUpdate = true;
    this.crowdMat.uniforms.uCrowdNow.value = nowSec;
    this.crowdMesh.geometry.instanceCount = maxSlot + 1;
    this.crowdMesh.visible = maxSlot >= 0;
    this.horizonMesh.visible = emberFieldActive;

    // ---- Tier 1: nearest 32 articulated 3D wanderers, flames, sparks, footprints
    near.sort((a, b) => a.d - b.d);
    const close = near.filter(({ o, d }) => !o.echo && d < sparkling).length,
      thin = Math.min(1, strangers / keeps / Math.max(1, close));
    const all = [this.bodies, ...this.heads].flat();
    for (const c of all) c.count = 0;
    let row = 0;

    for (const { o, d } of near) {
      const w = this.stepAnim(o, dt, nowMs);
      const tint = o.echo ? echoColours[o.flame % echoColours.length] : colours[o.flame % colours.length],
        out = !o.echo && !!(o.state & bits.out),
        low = !!(o.state & bits.swim),
        flicker = 0.88 + 0.12 * Math.sin(time * 11 + o.id * 2.7) * Math.sin(time * 7.3 + o.id),
        tier1Fade = o.echo ? 1 - smooth(80, 102, d) : 1 - smooth(110, 130, d),
        level = o.lit * (out ? 0.16 : 1) * flicker * (o.echo ? 0.55 : 1) * tier1Fade;
      let [x, y, z]: readonly number[] = torchOf(o, low, w.hail);

      if (d < (o.echo ? 100 : 130) && row < most && o.lit > 0.35 && tier1Fade > 0.12) {
        pose(this.skeleton, w, time);
        this.poses.write(row, this.skeleton, o.x - ox, o.y, o.z - oz, o.yaw);
        // The flame burns wherever the hand has carried it.
        const [hx, hy, hz] = this.skeleton.carry(b.handL, torchHead),
          c = Math.cos(o.yaw),
          n = Math.sin(o.yaw);
        [x, y, z] = [o.x + hx * c + hz * n, o.y + hy, o.z + hz * c - hx * n];
        const detail = d < nearer[0] ? 0 : d < nearer[1] ? 1 : 2,
          cloak = (o.look?.cloak ?? 0) % cloaks.length;
        for (const copies of [this.bodies[detail], this.heads[(o.look?.helm ?? 0) % helms.length][detail]]) {
          copies.row.setX(copies.count, row);
          copies.own.setXYZW(copies.count++, cloak, o.echo ? 1 : 0, w.seed, 0);
        }
        row++;
      }
      if (d < 130 && !o.echo) {
        fires.push({
          x,
          y,
          z,
          size: 0.62,
          level,
          d,
          tint,
          dye: o.flame + 1,
          seed: (o.id * 0.6180339887) % 1,
        });
      }
      if (d < 128) {
        glints.push({
          x,
          y: y + 0.12,
          z,
          size: o.echo ? 0.28 : 0.34,
          colour: tint,
          level: level * (0.32 + 0.68 * night) * (0.35 + 0.65 * smooth(6, 60, d)) * 1.15,
        });
      }
      if (dt && !o.echo) this.trace(o, w, d, dt, tint, out, show, thin);
    }

    for (const id of this.walked.keys()) if (!company?.others.has(id)) this.walked.delete(id);
    for (const c of all) {
      c.shape.instanceCount = c.count;
      if (c.count) c.row.needsUpdate = c.own.needsUpdate = true;
    }
    // Draw nothing at all once, so that no shader is still being made when the
    // first stranger walks into view.
    for (const m of this.meshes) m.visible = !this.warm || (m.geometry as InstancedBufferGeometry).instanceCount > 0;
    this.warm = true;
    if (row) this.poses.picture.needsUpdate = true;
  }

  private stepAnim(o: Other, dt: number, nowMs: number): WalkAnim {
    let w = this.walked.get(o.id);
    if (!w) {
      w = {
        far: 0,
        side: 1,
        struck: false,
        phase: (o.id * 0.37) % 1,
        speed: o.speed,
        strikeT: 0,
        hail: 0,
        swim: 0,
        seed: (o.id * 0.6180339887) % 1,
        lift: 0,
        sway: 0,
        turning: 0,
        yaw: o.yaw,
      };
      this.walked.set(o.id, w);
    }
    if (dt > 0) {
      w.speed = ease(w.speed, o.speed, 10, dt);
      const swimming = !!(o.state & bits.swim);
      w.swim = ease(w.swim, swimming ? 1 : 0, 8, dt);
      if (swimming) w.phase += (0.85 + w.speed * 0.28) * dt;
      else if (w.speed > 0.05) w.phase = (w.phase + (w.speed / strideOf(w.speed)) * dt) % 1;
      const turned = Math.atan2(Math.sin(o.yaw - w.yaw), Math.cos(o.yaw - w.yaw)) / dt;
      w.yaw = o.yaw;
      w.turning = ease(w.turning, clamp(turned / 3, -1, 1), 6, dt);
      // Cloth is slow to rise and slower to settle.
      const stream = 0.045 * w.speed + 0.0145 * w.speed * w.speed;
      w.lift = ease(w.lift, mix(Math.min(1.05, stream), 0.95, w.swim), stream > w.lift ? 3.4 : 2.2, dt);
      w.sway = ease(w.sway, w.turning * 0.22, 3, dt);
      const struck = !!(o.state & bits.strike);
      if (struck && !w.struck && w.strikeT <= 0.01) w.strikeT = 0.01;
      if (w.strikeT > 0) {
        w.strikeT += dt / 0.78;
        if (w.strikeT >= 1) w.strikeT = 0;
      }
      const hailing = nowMs - (o.hailAt ?? -9e9) < 1600;
      w.hail = ease(w.hail, hailing ? 1 : 0, hailing ? 6.5 : 4, dt);
    }
    return w;
  }

  private trace(
    o: Other,
    w: WalkAnim,
    d: number,
    dt: number,
    tint: Color,
    out: boolean,
    show: FireShow,
    thin: number,
  ) {
    if (o.from) {
      show.burst(o.from[0], o.from[1] + 1.2, o.from[2], 40 * thin, 2.2, magic, 5, true);
      show.burst(o.x, o.y + 1.2, o.z, 50 * thin, 2.4, tint, 5, true);
    }
    const struck = !!(o.state & bits.strike);
    if (struck && !w.struck && d < 60) show.burst(o.x, o.y + 1.1, o.z, 16 * thin, 2.4, tint, 6, true);
    w.struck = struck;
    const some = (rate: number) => Math.random() < rate * thin * dt;
    if (out && d < 160 && some(26)) {
      const j = () => (Math.random() - 0.5) * 0.3;
      show.spark(o.fx + j(), o.fy + j(), o.fz + j(), j(), 0.2, j(), 1.4, 0.017, magic, 3.4, 1, true);
    }
    if (d > sparkling || o.state & bits.swim) return;
    if (some(34 * clamp(1.4 - d / 40))) {
      const a = Math.random() * 6.283,
        r = 0.08 + Math.random() * 0.17;
      show.spark(
        o.x + Math.cos(a) * r,
        o.y + 0.25 + Math.random() * 1.15,
        o.z + Math.sin(a) * r,
        0,
        0.05,
        0,
        1.5 + Math.random(),
        0.01 + Math.random() * 0.012,
        tint,
        3.6,
        0.3,
        true,
      );
    }
    w.far += o.speed * dt;
    if (w.far < 0.82) return;
    w.far = 0;
    w.side = -w.side;
    const c = Math.cos(o.yaw) * 0.13 * w.side,
      s = -Math.sin(o.yaw) * 0.13 * w.side;
    for (let k = 0; k < 4; k++) {
      if (Math.random() > thin) continue;
      show.spark(
        o.x + c - Math.sin(o.yaw) * (k * 0.06 - 0.1),
        o.y + 0.045,
        o.z + s - Math.cos(o.yaw) * (k * 0.06 - 0.1),
        0,
        0,
        0,
        2.6 + Math.random() * 1.4,
        0.03,
        tint,
        3,
        0,
        true,
      );
    }
  }

  dispose() {
    for (const m of this.meshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.poses.dispose();
    this.look.look.dispose();
    this.look.caster.dispose();
    this.over.remove(this.crowdMesh);
    this.crowdMesh.geometry.dispose();
    this.crowdMat.dispose();
    this.crowdTex.dispose();
    this.over.remove(this.horizonMesh);
    this.horizonMesh.geometry.dispose();
    this.horizonMat.dispose();
  }
}
