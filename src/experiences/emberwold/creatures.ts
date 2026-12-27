import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type BufferGeometry,
  type Scene,
} from "three";
import { Builder, everywhere } from "./build";
import type { FireShow } from "./fire";
import type { Ground } from "./ground";
import type { Land, Site } from "./land";
import { chance, choose, clamp, dice, ease, mix, smooth } from "./noise";
import { surface, type Surface, type Uniforms } from "./surfaces";

type V = [number, number, number];
// A smooth body through oval rings: centre, half width, half height.
function loft(
  b: Builder,
  rings: [V, number, number][],
  sides: number,
  bone: (x: number, y: number, z: number, i: number) => number[],
) {
  const first = b.count,
    n = rings.length;
  rings.forEach(([c, w, h], i) => {
    const p = rings[Math.max(0, i - 1)][0],
      q = rings[Math.min(n - 1, i + 1)][0];
    const l = Math.hypot(q[1] - p[1], q[2] - p[2]) || 1,
      ty = (q[1] - p[1]) / l,
      tz = (q[2] - p[2]) / l;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2,
        s = Math.sin(a) * w,
        u = Math.cos(a) * h;
      const x = c[0] + s,
        y = c[1] + u * tz,
        z = c[2] - u * ty;
      const d = bone(x, y, z, i);
      b.vertex(x, y, z, 0, 1, 0, k / sides, i / n, d[0], d[1], d[2], d[3]);
    }
  });
  const row = sides + 1;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = first + i * row + k;
      b.quad(a, a + row, a + row + 1, a + 1);
    }
  b.smoothFrom(first, sides);
  return first;
}

// data: which part moves (0 body, 1 neck, 2 to 5 legs), how far along the leg,
// how pale the coat is, and a dark mask for hooves, nose and eyes.
function deer(antlers: boolean) {
  const b = new Builder();
  const coat = (y: number, z: number) =>
    smooth(0.86, 0.68, y) * 0.6 + smooth(0.52, 0.66, z) * smooth(0.8, 1, y) * 0.9;
  // Head points along -z. The body stands a little over a metre at the back.
  loft(
    b,
    [
      [[0, 1.0, 0.7], 0.01, 0.01],
      [[0, 0.99, 0.67], 0.1, 0.13],
      [[0, 0.96, 0.56], 0.165, 0.2],
      [[0, 0.94, 0.4], 0.185, 0.215],
      [[0, 0.91, 0.18], 0.175, 0.205],
      [[0, 0.89, -0.06], 0.18, 0.215],
      [[0, 0.91, -0.28], 0.185, 0.24],
      [[0, 0.95, -0.44], 0.155, 0.225],
      [[0, 1.0, -0.54], 0.11, 0.17],
      [[0, 1.03, -0.6], 0.03, 0.06],
    ],
    14,
    (_, y, z) => [0, 0, coat(y, z), 0],
  );
  loft(
    b,
    [
      [[0, 0.93, -0.4], 0.1, 0.17],
      [[0, 1.08, -0.52], 0.098, 0.15],
      [[0, 1.25, -0.62], 0.074, 0.105],
      [[0, 1.42, -0.69], 0.06, 0.082],
      [[0, 1.54, -0.73], 0.055, 0.07],
      [[0, 1.61, -0.75], 0.02, 0.03],
    ],
    12,
    (_, y, z, i) => [1, smooth(0, 2.4, i), smooth(-0.5, -0.75, z - (y - 1) * 0.1) * 0.35, 0],
  );
  loft(
    b,
    [
      [[0, 1.6, -0.62], 0.015, 0.02],
      [[0, 1.605, -0.66], 0.06, 0.066],
      [[0, 1.6, -0.75], 0.071, 0.078],
      [[0, 1.575, -0.85], 0.056, 0.064],
      [[0, 1.54, -0.96], 0.037, 0.044],
      [[0, 1.515, -1.05], 0.032, 0.035],
      [[0, 1.505, -1.085], 0.012, 0.014],
    ],
    12,
    (_, y, z) => [1, 1, smooth(1.58, 1.52, y) * 0.8, smooth(-1.03, -1.06, z)],
  );
  for (const e of [-1, 1]) {
    b.tube(
      [
        [e * 0.05, 1.615, -0.8],
        [e * 0.066, 1.615, -0.8],
        [e * 0.071, 1.615, -0.8],
      ],
      (t) => [0.016, 0.014, 0.002][Math.round(t * 2)],
      8,
      { data: [1, 1, 0, 1] },
    );
    // Ears turn outwards like small leaves.
    const ear = b.count;
    for (const [x, y, w] of [
      [0.05, 1.655, 0.012],
      [0.105, 1.7, 0.038],
      [0.155, 1.745, 0.034],
      [0.2, 1.785, 0.004],
    ])
      for (const s of [-1, 0, 1])
        b.vertex(
          e * x,
          y + s * w * 0.8,
          -0.67 + (s === 0 ? 0.016 : -0.012) + s * w * 0.2,
          0,
          0.3,
          -1,
          0,
          0,
          1,
          1,
          s === 0 ? 0.6 : 0.15,
          0,
        );
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 2; k++)
        b.quad(ear + i * 3 + k, ear + i * 3 + k + 1, ear + i * 3 + k + 4, ear + i * 3 + k + 3);
    if (!antlers) continue;
    const beam: V[] = [
      [0.035, 1.67, -0.69],
      [0.1, 1.78, -0.62],
      [0.21, 1.9, -0.56],
      [0.29, 2.05, -0.6],
      [0.29, 2.19, -0.7],
      [0.25, 2.28, -0.78],
    ].map(([x, y, z]) => [e * x, y, z]);
    b.tube(beam, (t) => 0.017 * (1 - t * 0.75), 7, { data: [1, 1, 1.4, 0] });
    for (const [i, x, y, z] of [
      [1, 0.09, 1.9, -0.82],
      [2, 0.25, 2.05, -0.75],
      [3, 0.38, 2.18, -0.52],
      [3, 0.24, 2.21, -0.5],
    ]) {
      const p = beam[i];
      b.tube(
        [p, [mix(p[0], e * x, 0.5), mix(p[1], y, 0.4), mix(p[2], z, 0.6)], [e * x, y, z]],
        (t) => 0.011 * (1 - t * 0.8),
        6,
        { data: [1, 1, 1.4, 0] },
      );
    }
  }
  // Legs: the fore pair straight, the hind pair with a bent hock.
  for (const [leg, x, z, hind] of [
    [2, -0.1, -0.38, 0],
    [3, 0.1, -0.38, 0],
    [4, -0.105, 0.44, 1],
    [5, 0.105, 0.44, 1],
  ]) {
    const rings: [V, number, number][] = hind
      ? [
          [[x * 0.8, 0.98, z - 0.02], 0.07, 0.15],
          [[x, 0.84, z], 0.066, 0.13],
          [[x, 0.68, z - 0.02], 0.048, 0.078],
          [[x, 0.55, z + 0.05], 0.03, 0.042],
          [[x, 0.47, z + 0.1], 0.026, 0.035],
          [[x, 0.3, z + 0.08], 0.018, 0.021],
          [[x, 0.13, z + 0.055], 0.017, 0.02],
          [[x, 0.07, z + 0.03], 0.02, 0.024],
          [[x, 0.045, z + 0.01], 0.021, 0.027],
          [[x, 0, z - 0.01], 0.025, 0.036],
        ]
      : [
          [[x * 0.8, 0.95, z], 0.055, 0.11],
          [[x, 0.8, z + 0.02], 0.05, 0.085],
          [[x, 0.62, z + 0.02], 0.034, 0.046],
          [[x, 0.47, z], 0.025, 0.031],
          [[x, 0.42, z], 0.026, 0.03],
          [[x, 0.26, z], 0.017, 0.019],
          [[x, 0.12, z], 0.017, 0.02],
          [[x, 0.07, z - 0.02], 0.02, 0.023],
          [[x, 0.045, z - 0.03], 0.021, 0.026],
          [[x, 0, z - 0.04], 0.025, 0.035],
        ];
    loft(b, rings, 9, (_, y) => [
      leg,
      clamp((0.95 - y) / 0.95),
      smooth(0.75, 0.3, y) * 0.22,
      smooth(0.05, 0.035, y),
    ]);
  }
  // A short tail.
  loft(
    b,
    [
      [[0, 1.05, 0.63], 0.02, 0.02],
      [[0, 1.0, 0.72], 0.032, 0.026],
      [[0, 0.9, 0.75], 0.026, 0.02],
      [[0, 0.83, 0.75], 0.004, 0.004],
    ],
    7,
    () => [0, 0, 1, 0],
  );
  return b.geometry();
}

function hide(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
attribute vec4 aPlace;  // where it stands, and its size
attribute vec4 aPose;   // facing, stride, how fast it goes, how low the head is
attribute vec2 aCoat;   // paleness, inner light
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec3 vL; varying vec2 vCoat;
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec3 p = position, n = normal;
  float part = data.x, go = aPose.z, run = smoothstep(.45, 1., go);
  vL = p; vData = data; vCoat = aCoat;
  if (part > 1.5) {
    bool hind = part > 3.5;
    float walk = part < 2.5 ? 0. : part < 3.5 ? .5 : part < 4.5 ? .75 : .25;
    float leap = part < 2.5 ? 0. : part < 3.5 ? .1 : part < 4.5 ? .45 : .53;
    float t = (aPose.y + mix(walk, leap, run)) * 6.2832;
    float swing = sin(t) * mix(.4, .82, run) * min(go * 2.6, 1.);
    float lift = max(cos(t), 0.) * mix(.75, 1.35, run) * min(go * 2.6, 1.);
    vec2 knee = hind ? vec2(.47, .54) : vec2(.44, -.38), hip = hind ? vec2(.92, .42) : vec2(.88, -.38);
    float low = smoothstep(.06, -.06, p.y - knee.x);
    mat2 k = turn((hind ? -1. : 1.) * lift * low * (hind ? .8 : 1.));
    p.yz = k * (p.yz - knee) + knee; n.yz = k * n.yz;
    float high = smoothstep(.05, .4, data.y);
    mat2 h = turn(swing * high);
    p.yz = h * (p.yz - hip) + hip; n.yz = h * n.yz;
  } else if (part > .5) {
    float dip = aPose.w, bobbing = sin(aPose.y * 12.566) * .07 * go;
    mat2 k = turn(-(dip * 1.72 + bobbing - go * .16) * data.y);
    vec2 base = vec2(.98, -.45);
    p.yz = k * (p.yz - base) + base; n.yz = k * n.yz;
    // The head stays level while the neck reaches down.
  }
  float hop = abs(sin(aPose.y * 6.2832)) * run * .3 + abs(sin(aPose.y * 12.566)) * .02 * go;
  float pitch = sin(aPose.y * 6.2832 + .6) * .16 * run;
  if (part > 1.5) p.y += hop * .6; else { p.yz = turn(pitch) * (p.yz - vec2(.9, 0.)) + vec2(.9, 0.); p.y += hop; }
  float breathe = sin(uTime * 1.9 + aPlace.x) * .008 * (1. - go);
  if (part < .5) p.x *= 1. + breathe * 3.;
  float c = cos(aPose.x), s = sin(aPose.x);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) * aPlace.w + aPlace.xyz;
  vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  vP = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec3 vL; varying vec2 vCoat;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  if (!gl_FrontFacing) n = -n;
  // Short hair, combed along the body.
  float hair = texture2D(tNoise, vec2(vL.y * 5. + vL.x * 3., vL.z * 2.2)).a - .5;
  float patch_ = texture2D(tNoise, vL.zy * .7 + vL.x).g - .5;
  vec3 dark = vec3(.075, .04, .019), warm = vec3(.165, .086, .04), pale = vec3(.36, .28, .2);
  vec3 col = mix(warm, dark, clamp(smoothstep(.98, 1.14, vL.y) * step(vData.x, .5) + patch_ * .7, 0., 1.));
  col = mix(col, pale, clamp(vData.z + hair * .25, 0., 1.));
  if (vData.z > 1.2) col = vec3(.3, .24, .16) * (.8 + hair);
  col = mix(col, vec3(.74, .72, .67), vCoat.x);
  col *= 1. + hair * .3;
  float black = vData.w;
  col = mix(col, vec3(.012, .01, .009), black);
  n = normalize(n + vec3(hair, patch_, hair) * .1 * (1. - black));
  Skin s = Skin(col, mix(.82, .25, black), 0., .5 + .5 * smoothstep(-.7, .3, n.y), 0., 0., .22);
  vec3 lit = shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
  float rim = pow(1. - max(dot(n, v), 0.), 3.);
  lit += (uHorizon * .5 + uLightCol * .12) * rim * col * 2.;
  // The pale stag carries a little moonlight of its own.
  lit += vec3(.42, .72, .62) * vCoat.y * (rim * .55 + .07 + .1 * step(1.2, vData.z));
  return lit;
}
#endif`,
    { side: DoubleSide },
  );
}

interface Animal {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  dip: number;
  size: number;
  stag: boolean;
  mood: "graze" | "walk" | "alert" | "flee";
  until: number;
  goal: number;
  herd: string;
}

// What an untroubled deer does next.
const calmMoods: [number, Animal["mood"]][] = [
  [0.62, "graze"],
  [0.88, "walk"],
  [1, "alert"],
];
const most = 26;
class Herd {
  readonly mesh: Mesh;
  readonly place;
  readonly pose;
  readonly coat;
  constructor(shape: BufferGeometry, look: Surface, scene: Scene) {
    const g = new InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
    g.setIndex(shape.index);
    const make = (n: number) =>
      new InstancedBufferAttribute(new Float32Array(most * n), n).setUsage(DynamicDrawUsage);
    g.setAttribute("aPlace", (this.place = make(4)));
    g.setAttribute("aPose", (this.pose = make(4)));
    g.setAttribute("aCoat", (this.coat = make(2)));
    g.boundingSphere = everywhere;
    g.instanceCount = 0;
    this.mesh = new Mesh(g, look.look);
    this.mesh.userData.caster = look.caster;
    this.mesh.layers.enable(1);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }
}

const flock = 22;
const pace = 7.8;
const glow = new Color(0.72, 1, 0.36);
const mote = new Color(1, 0.82, 0.5);
const silver = new Color(0.55, 0.95, 0.85);

export class Creatures {
  private readonly animals: Animal[] = [];
  private readonly tried = new Set<string>();
  private readonly herds: Herd[];
  private readonly look: Surface;
  private readonly wings: Mesh<InstancedBufferGeometry>;
  private readonly wingPlace: InstancedBufferAttribute;
  private readonly wingLook: Surface;
  private readonly birds = Array.from({ length: flock }, (_, i) => ({
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    k: i,
  }));
  private flockX = 1e9;
  private flockZ = 1e9;
  private sky = 0;
  private readonly random = dice(7741);
  private fly = 0;
  // The pale stag shows the way to a place still asleep.
  guide: { animal: Animal; to: Site; fade: number; leaving: boolean } | null = null;
  private nextGuide = 26;
  onCall: (kind: "bird" | "owl" | "stag", x: number, z: number) => void = () => {};

  constructor(
    private readonly land: Land,
    private readonly ground: Ground,
    private readonly scene: Scene,
    shared: Uniforms,
  ) {
    this.look = hide(shared);
    this.herds = [new Herd(deer(false), this.look, scene), new Herd(deer(true), this.look, scene)];
    const b = new Builder(),
      v = (x: number, z: number, wing: number) => b.vertex(x, 0, z, 0, 1, 0, 0, 0, wing);
    const nose = v(0, -0.2, 0),
      tail = v(0, 0.2, 0),
      left = v(-0.035, 0, 0),
      right = v(0.035, 0, 0);
    b.index.push(nose, left, tail, nose, tail, right);
    for (const e of [-1, 1]) {
      const a = v(e * 0.02, -0.09, 0),
        c = v(e * 0.02, 0.07, 0),
        d = v(e * 0.2, -0.1, 0.6),
        f = v(e * 0.17, 0.05, 0.55),
        h = v(e * 0.42, 0.04, 1);
      b.index.push(a, c, f, a, f, d, d, f, h);
    }
    const g = new InstancedBufferGeometry(),
      shape = b.geometry();
    for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
    g.setIndex(shape.index);
    this.wingPlace = new InstancedBufferAttribute(new Float32Array(flock * 4), 4).setUsage(DynamicDrawUsage);
    const heading = new InstancedBufferAttribute(new Float32Array(flock * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute("aPlace", this.wingPlace);
    g.setAttribute("aHead", heading);
    g.instanceCount = 0;
    g.boundingSphere = everywhere;
    this.wingLook = surface(
      shared,
      /* glsl */ `
attribute vec4 aPlace; attribute vec4 aHead; varying vec3 vP; varying vec3 vN;
void main() {
  vec3 p = position;
  float glide = smoothstep(.2, .6, sin(uTime * .7 + aPlace.w * 2.3));
  float beat = sin(uTime * (11. + mod(aPlace.w, 3.)) + aPlace.w * 5.) * (1. - glide * .9);
  p.y += beat * data.x * data.x * .3 + data.x * .06;
  p.x *= 1. - abs(beat) * data.x * .22;
  vec3 f = normalize(aHead.xyz), r = normalize(cross(f, vec3(0., 1., 0.))), u = cross(r, f);
  r = normalize(r + u * aHead.w); u = cross(r, f);
  vec3 w = aPlace.xyz + (r * p.x + u * p.y - f * p.z) * 1.25;
  vP = w; vN = u;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`,
      /* glsl */ `
varying vec3 vP; varying vec3 vN;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 v = normalize(uEye - vP), n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
  return shade(vP, n, v, Skin(vec3(.05, .05, .055), .7, 0., 1., .3, 0., .5), 1., 1.);
}
#endif`,
      { side: DoubleSide },
    );
    this.wings = new Mesh(g, this.wingLook.look);
    this.wings.frustumCulled = false;
    scene.add(this.wings);
  }

  private clear(x: number, z: number) {
    const h = this.land.height(x, z);
    if (h < 0.35) return false;
    const site = this.land.siteAt(x, z);
    if (Math.hypot(x - site.x, z - site.z) < site.pad * 0.86) return false;
    return (
      Math.abs(this.land.height(x + 1.5, z) - h) < 1.5 && Math.abs(this.land.height(x, z + 1.5) - h) < 1.5
    );
  }
  private settle(px: number, pz: number) {
    const size = 150,
      i0 = Math.floor(px / size),
      j0 = Math.floor(pz / size),
      s = this.land.seed;
    for (let j = j0 - 1; j <= j0 + 1; j++)
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const key = i + "," + j;
        if (this.tried.has(key)) continue;
        const x = (i + 0.2 + 0.6 * chance(i, j, s + 401)) * size,
          z = (j + 0.2 + 0.6 * chance(i, j, s + 402)) * size,
          d = Math.hypot(x - px, z - pz);
        // Never let a herd appear in plain sight.
        if (d < 62 || d > 190) continue;
        this.tried.add(key);
        if (chance(i, j, s + 403) > 0.52 || !this.clear(x, z)) continue;
        const n = 2 + Math.floor(chance(i, j, s + 404) * 4);
        for (let k = 0; k < n && this.animals.length < most - 2; k++) {
          const a = this.random() * 6.283,
            r = 2 + this.random() * 9,
            ax = x + Math.cos(a) * r,
            az = z + Math.sin(a) * r;
          if (!this.clear(ax, az)) continue;
          const stag = k === 0 && chance(i, j, s + 405) < 0.7;
          this.animals.push({
            x: ax,
            y: this.land.height(ax, az),
            z: az,
            yaw: this.random() * 6.28,
            speed: 0,
            phase: this.random(),
            dip: 0,
            size: stag ? 1.16 : 0.86 + this.random() * 0.16,
            stag,
            mood: "graze",
            until: this.random() * 5,
            goal: 0,
            herd: key,
          });
        }
      }
  }

  private move(a: Animal, dt: number, wanted: number, goal: number) {
    a.speed = ease(a.speed, wanted, wanted > a.speed ? 3.2 : 2.4, dt);
    const off = Math.atan2(Math.sin(goal - a.yaw), Math.cos(goal - a.yaw));
    a.yaw += clamp(off, -1, 1) * Math.min(1, dt * (1.3 + a.speed * 0.42));
    const step = a.speed * dt;
    if (step > 1e-4) {
      let free = false;
      for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.9, -1.9]) {
        const h = a.yaw + turn,
          look = 1.2 + a.speed * 0.3,
          x = a.x - Math.sin(h) * look,
          z = a.z - Math.cos(h) * look;
        if (!this.clear(x, z)) continue;
        a.yaw = turn ? a.yaw + turn * Math.min(1, dt * 7) : a.yaw;
        const p = { x: a.x - Math.sin(h) * step, z: a.z - Math.cos(h) * step };
        this.ground.push(p, this.land.height(p.x, p.z), 0.38, 0.6);
        a.x = p.x;
        a.z = p.z;
        free = true;
        break;
      }
      if (!free) a.yaw += dt * 3;
      a.phase += step / mix(1.25, 3.6, smooth(1.5, 7, a.speed)) / a.size;
    }
    a.y = ease(a.y, this.land.height(a.x, a.z), 14, dt);
  }

  // Send the pale stag, if somewhere nearby still sleeps.
  private seek(px: number, pz: number, yaw: number, asleep: (key: string) => boolean) {
    let best: Site | null = null,
      near = 640;
    for (const site of this.land.around(px, pz, 640)) {
      const d = Math.hypot(site.door.x - px, site.door.z - pz);
      if (d > 90 && d < near && asleep(site.key)) [best, near] = [site, d];
    }
    if (!best) return;
    const to = Math.atan2(-(best.door.x - px), -(best.door.z - pz));
    for (const [turn, far] of [
      [0, 34],
      [0.35, 32],
      [-0.35, 32],
      [0.7, 30],
      [-0.7, 30],
      [0, 24],
    ]) {
      // Appear within view when that is anywhere near the right way.
      const a =
        Math.abs(Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw))) < 1.6
          ? mix(yaw, yaw + Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw)), 0.62) + turn
          : to + turn;
      const x = px - Math.sin(a) * far,
        z = pz - Math.cos(a) * far;
      if (!this.clear(x, z)) continue;
      this.guide = {
        animal: {
          x,
          y: this.land.height(x, z),
          z,
          yaw: to + Math.PI * 0.8,
          speed: 0,
          phase: 0,
          dip: 0,
          size: 1.32,
          stag: true,
          mood: "alert",
          until: 0,
          goal: 0,
          herd: "guide",
        },
        to: best,
        fade: 0,
        leaving: false,
      };
      this.onCall("stag", x, z);
      return;
    }
  }
  private lead(dt: number, px: number, pz: number, fires: FireShow) {
    const g = this.guide!,
      a = g.animal,
      d = Math.hypot(a.x - px, a.z - pz),
      left = Math.hypot(g.to.door.x - a.x, g.to.door.z - a.z);
    if (left < g.to.pad * 0.6 + 22 || d > 85) g.leaving = true;
    g.fade = clamp(g.fade + (g.leaving ? -dt / 2.2 : dt / 1.8));
    if (this.random() < dt * (g.leaving ? 60 : 9) * g.fade) {
      const s = Math.sin(a.yaw),
        c = Math.cos(a.yaw),
        u = this.random() * 1.6 - 0.9,
        w = this.random() - 0.5;
      fires.spark(
        a.x + s * u + c * w * 0.5,
        a.y + 0.6 + this.random() * 1.3,
        a.z + c * u - s * w * 0.5,
        0,
        0.25,
        0,
        2.5 + this.random() * 2.5,
        0.02,
        silver,
        g.leaving ? 3 : 1.4,
        0.4,
      );
    }
    // It waits, looks back, and goes on when you follow.
    const go = d < 13 ? 6.4 : d < 24 ? 3.2 : 0,
      on = Math.atan2(-(g.to.door.x - a.x), -(g.to.door.z - a.z)),
      back = Math.atan2(-(px - a.x), -(pz - a.z));
    this.move(
      a,
      dt,
      g.leaving ? 5 : go,
      go || g.leaving ? on : on + clamp(Math.atan2(Math.sin(back - on), Math.cos(back - on)), -1.2, 1.2),
    );
    a.dip = ease(a.dip, 0, 3, dt);
    if (g.leaving && g.fade <= 0) {
      this.guide = null;
      this.nextGuide = 95 + this.random() * 80;
    }
  }

  update(
    dt: number,
    time: number,
    s: {
      x: number;
      y: number;
      z: number;
      yaw: number;
      speed: number;
      sword: boolean;
      night: number;
      wood: number;
      inside: number;
      ox: number;
      oz: number;
      flame: { x: number; z: number } | null;
      asleep: (key: string) => boolean;
      lead: boolean;
    },
    fires: FireShow,
  ) {
    const { x: px, z: pz } = s;
    this.settle(px, pz);
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i],
        d = Math.hypot(a.x - px, a.z - pz);
      if (d > 235) {
        this.tried.delete(a.herd);
        this.animals.splice(i, 1);
        continue;
      }
      const away = Math.atan2(a.x - px, a.z - pz) + Math.PI;
      const wary = 7.5 + s.speed * 1.55 + (s.sword ? 9 : 0) - s.night * 1.5;
      a.until -= dt;
      if (d < wary * 0.72 || (a.mood === "alert" && d < wary * 0.9 && a.until < 0)) {
        if (a.mood !== "flee")
          for (const b of this.animals)
            if (b.herd === a.herd) {
              b.mood = "flee";
              b.until = 3 + this.random() * 2;
              b.goal = away + (this.random() - 0.5) * 0.9;
            }
      } else if (d < wary * 1.5 && a.mood !== "flee" && a.mood !== "alert") {
        a.mood = "alert";
        a.until = 1.6 + this.random() * 3;
      } else if (a.until < 0) {
        a.mood = choose(this.random(), calmMoods);
        a.until = a.mood === "graze" ? 5 + this.random() * 9 : 2 + this.random() * 4;
        a.goal = a.yaw + (this.random() - 0.5) * 2.4;
      }
      // Deer are curious about the flame when it hangs still.
      const lure = s.flame && Math.hypot(a.x - s.flame.x, a.z - s.flame.z) < 34;
      const eye = lure
        ? Math.atan2(-(s.flame!.x - a.x), -(s.flame!.z - a.z))
        : Math.atan2(-(px - a.x), -(pz - a.z));
      if (a.mood === "flee") this.move(a, dt, pace, a.goal);
      else if (a.mood === "walk") this.move(a, dt, 1.15, a.goal);
      else
        this.move(
          a,
          dt,
          0,
          a.mood === "alert" || lure
            ? a.yaw + clamp(Math.atan2(Math.sin(eye - a.yaw), Math.cos(eye - a.yaw)), -0.5, 0.5)
            : a.yaw,
        );
      a.dip = ease(
        a.dip,
        a.mood === "graze" && !lure
          ? 0.92 + 0.06 * Math.sin(time * 2.1 + a.size * 40)
          : a.mood === "walk"
            ? 0.2
            : 0,
        2.6,
        dt,
      );
    }
    if (this.guide) this.lead(dt, px, pz, fires);
    else if (s.lead && s.inside < 0.2 && (this.nextGuide -= dt) < 0) {
      this.nextGuide = 9;
      this.seek(px, pz, s.yaw, s.asleep);
    }

    const count = [0, 0];
    const put = (a: Animal, pale: number, light: number, size = a.size) => {
      const k = a.stag ? 1 : 0,
        h = this.herds[k],
        i = count[k]++;
      h.place.setXYZW(i, a.x - s.ox, a.y - 0.015, a.z - s.oz, size);
      h.pose.setXYZW(i, a.yaw, a.phase, clamp(a.speed / 7), a.dip);
      h.coat.setXY(i, pale, light);
    };
    for (const a of this.animals) if (count[+a.stag] < most) put(a, 0, 0);
    if (this.guide && count[1] < most)
      put(
        this.guide.animal,
        1,
        0.12 + this.guide.fade * (0.25 + s.night * 0.35),
        1.32 * smooth(0, 0.25, this.guide.fade),
      );
    this.herds.forEach((h, k) => {
      (h.mesh.geometry as InstancedBufferGeometry).instanceCount = count[k];
      h.mesh.visible = count[k] > 0;
      if (count[k]) h.place.needsUpdate = h.pose.needsUpdate = h.coat.needsUpdate = true;
    });
    this.wheel(dt, time, s);
    this.drift(dt, s, fires);
  }

  // Birds circle by day and go down into the trees at dusk.
  private wheel(
    dt: number,
    time: number,
    s: { x: number; z: number; night: number; ox: number; oz: number; inside: number; wood: number },
  ) {
    this.sky = ease(this.sky, s.night > 0.25 || s.inside > 0.5 ? 0 : 1, 0.25, dt);
    if (Math.hypot(this.flockX - s.x, this.flockZ - s.z) > 330) {
      const a = this.random() * 6.283;
      this.flockX = s.x + Math.cos(a) * 130;
      this.flockZ = s.z + Math.sin(a) * 130;
      const top = Math.max(this.land.height(this.flockX, this.flockZ), 0) + 44;
      for (const b of this.birds) {
        b.x = this.flockX + (this.random() - 0.5) * 30;
        b.z = this.flockZ + (this.random() - 0.5) * 30;
        b.y = top + this.random() * 14;
        b.vx = 7;
      }
    }
    this.flockX += Math.sin(time * 0.043) * 2.4 * dt;
    this.flockZ += Math.cos(time * 0.057) * 2.4 * dt;
    const { geometry: g } = this.wings;
    g.instanceCount = this.sky > 0.05 ? flock : 0;
    this.wings.visible = this.sky > 0.05;
    if (!this.wings.visible) return;
    const top = Math.max(this.land.height(this.flockX, this.flockZ), 0) + mix(6, 40, this.sky),
      head = g.attributes.aHead as InstancedBufferAttribute;
    for (const b of this.birds) {
      const a = time * 0.21 + b.k * 0.19 + Math.sin(time * 0.13 + b.k) * 0.6,
        r = 26 + 12 * Math.sin(time * 0.09 + b.k * 0.7);
      const tx = this.flockX + Math.cos(a) * r - b.x,
        tz = this.flockZ + Math.sin(a) * r - b.z,
        ty = top + 7 * Math.sin(time * 0.31 + b.k * 1.9) - b.y;
      const l = Math.hypot(tx, ty, tz) || 1,
        ox = b.vx,
        oz = b.vz;
      b.vx = ease(b.vx, (tx / l) * 9.5, 1.1, dt);
      b.vy = ease(b.vy, (ty / l) * 5, 1.1, dt);
      b.vz = ease(b.vz, (tz / l) * 9.5, 1.1, dt);
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      this.wingPlace.setXYZW(b.k, b.x - s.ox, b.y, b.z - s.oz, b.k);
      head.setXYZW(
        b.k,
        b.vx,
        b.vy * 0.6,
        b.vz + 1e-4,
        clamp(((ox * b.vz - oz * b.vx) / 9 / Math.max(dt, 1e-3)) * 0.02, -0.9, 0.9),
      );
    }
    this.wingPlace.needsUpdate = head.needsUpdate = true;
  }

  // Fireflies after dark, pollen in the sun.
  private drift(
    dt: number,
    s: { x: number; y: number; z: number; night: number; wood: number; inside: number },
    fires: FireShow,
  ) {
    if (s.inside > 0.5) return;
    this.fly += dt * mix(9, 17, smooth(0.3, 0.8, s.night));
    while (this.fly > 1) {
      this.fly--;
      const a = this.random() * 6.283,
        r = 2.5 + Math.sqrt(this.random()) * 23,
        x = s.x + Math.cos(a) * r,
        z = s.z + Math.sin(a) * r,
        h = Math.max(0, this.land.height(x, z)),
        up = this.random();
      if (Math.abs(h - s.y) > 14) continue;
      if (s.night > 0.4)
        fires.spark(x, h + 0.3 + up * up * 2.6, z, 0, 0, 0, 3 + this.random() * 4, 0.017, glow, 3.4, 0.42);
      else fires.spark(x, h + 0.4 + up * 3.5, z, 0.3, 0, 0.2, 5 + this.random() * 4, 0.007, mote, 0.5, 0.18);
    }
  }
  startle(x: number, z: number) {
    for (const a of this.animals)
      if (Math.hypot(a.x - x, a.z - z) < 9 && a.mood !== "flee") {
        a.mood = "alert";
        a.until = 2.5;
      }
  }
  get herdNear() {
    return this.animals;
  }
  dispose() {
    for (const m of [this.herds[0].mesh, this.herds[1].mesh, this.wings]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    for (const l of [this.look, this.wingLook]) {
      l.look.dispose();
      l.caster.dispose();
    }
  }
}
