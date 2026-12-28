import {
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type Scene,
} from "three";
import { copiesOf, grain, Poses, Skeleton, skinning, type Bodies, type Copies } from "./bodies";
import { deer, indexOf } from "./rig";
import { Builder, everywhere } from "./build";
import type { FireShow } from "./fire";
import type { Ground } from "./ground";
import type { Land, Site } from "./land";
import { chance, choose, clamp, dice, ease, mix, smooth } from "./noise";
import { surface, type Surface, type Uniforms } from "./surfaces";

function hide(shared: Uniforms, poses: Poses) {
  const varyings = /* glsl */ `
varying vec3 vP, vN, vL, vLie;
varying vec4 vData, vFlow, vOwn;
`;
  return surface(
    shared,
    /* glsl */ `
${skinning}
${varyings}
attribute vec4 aOwn; // guide light, stag, coat variation, breath
void main() {
  mat3x4 m = bones();
  vec3 p = rested();
  vL = p; vData = data; vFlow = flow; vOwn = aOwn;
  float chest = 1. - smoothstep(.05, .35, length(p.yz - vec2(.918, -.192)));
  p.x *= 1. + aOwn.w * chest * .024 + aOwn.y * max(flow.w, 0.) * .16;
  vP = vec4(p, 1.) * m;
  vN = normalize(vec4(normal, 0.) * m);
  vLie = vec4(flow.xyz, 0.) * m;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.);
}`,
    /* glsl */ `
${varyings}
void cut() {}
#ifndef DEPTH
${grain}
vec3 paint(inout float a) {
  vec3 p = vL, n = normalize(vN), v = normalize(uEye - vP);
  float guide = step(.01, vOwn.x), light = vOwn.x;
  float sun = sunShadow(vP, n, 0.), ao = .19 + .81 * vData.y;
  float rim = pow(1. - clamp(dot(n, v), 0., 1.), 3.);
  float kind = vData.x;
  if (kind < .1) {
    // Comb in rest space. Fade each scale of hair as it becomes subpixel.
    vec3 lie = normalize(vFlow.xyz + .0001);
    float pixel = max(length(dFdx(p)), length(dFdy(p)));
    float tufts = (soft3(p * 29.) - .5) * (1. - smoothstep(.012, .045, pixel));
    float hair = 0.;
    if (pixel < .013) {
      hair = combed(p, lie, 175.) * (1. - smoothstep(.003, .013, pixel));
      hair += combed(p, lie, 670.) * (1. - smoothstep(.001, .004, pixel));
    }
    float grain_ = hair + tufts * .36;
    n = raised(vP, n, hair * .0018 + tufts * .002, .64);
    float dark = clamp(vData.w + tufts * .43 + vOwn.y * max(0., vFlow.w) * .45, 0., 1.);
    vec3 col = mix(vec3(.315, .121, .041), vec3(.065, .029, .017), dark);
    col *= vec3(.89, .85, .8) + vOwn.z * vec3(.24, .27, .33);
    // Irregular constellations across the flanks, fainter on the stags.
    float field = smoothstep(.1, .17, abs(p.x)) * (1. - smoothstep(.31, .49, abs(p.z - .1)))
                * smoothstep(.8, .96, p.y) * (1. - smoothstep(1.04, 1.14, p.y));
    float flecks = smoothstep(.68, .88, soft3(p * vec3(15., 32., 28.) + vOwn.z * 17.) + hair * .28);
    float cream = max(vData.z, field * flecks * (.29 - vOwn.y * .15));
    col = mix(col, vec3(.71, .54, .35), smoothstep(.04, .97, cream + grain_ * .28));
    col = mix(col, mix(vec3(.81, .76, .63), vec3(.435, .49, .54), dark), guide);
    // Down inside the ear, a charcoal rim, and a fine line between the lips.
    float ear = -vFlow.w;
    col = mix(col, mix(vec3(.63, .47, .32), vec3(.15, .065, .049), smoothstep(.67, 1.14, ear + hair * .68)),
              smoothstep(.08, .47, ear + hair * .22));
    float lip = abs(p.y - 1.413 - (p.z + 1.057) * .33);
    col = mix(col, vec3(.018, .011, .009), (1. - smoothstep(.0035, .006, lip)) * (1. - smoothstep(-1.04, -1.008, p.z)));
    // A short tapered tear line runs forward from the inner canthus.
    vec2 corner = p.zy - vec2(-.894, 1.56);
    float tear = length(vec2(corner.x * .23, corner.y - corner.x * .7));
    col = mix(col, vec3(.033, .016, .009), (1. - smoothstep(.002, .006, tear)) * smoothstep(.05, .074, abs(p.x)));
    float leather = length((p - vec3(0., 1.448, -1.09)) / vec3(.043, .033, .028));
    col = mix(col, vec3(.006, .004, .003), 1. - smoothstep(.99, 1.15, leather));
    col *= 1. + grain_ * .55;
    vec3 lit = shade(vP, n, v, Skin(col, .81, 0., ao, .13, 0., .38), sun, 1.);
    float along = dot(normalize(vLie + n * .29), normalize(uLightDir + v));
    lit += uLightCol * col * sun * ao * .11 * pow(max(0., 1. - along * along), 14.) * max(dot(n, uLightDir), 0.);
    lit += (uHorizon * .56 + uLightCol * sun * .105) * sqrt(col) * rim * ao;
    // Blue-silver guard hairs spill into the bloom. The throat holds a
    // warmer light, pulsing gently with the stag's breath.
    return lit + light * ao * (vec3(.42, .78, 1.) * (.16 * col + rim * 1.28)
      + vec3(.97, .66, .31) * (.105 + .019 * vOwn.w) * cream);
  }
  if (kind < .3) {
    vec2 e = vData.zw * 2. - 1.;
    float r = length(e * vec2(1.4, 1.)), pupil = length(e * vec2(1.54, 3.5));
    float iris = (1. - smoothstep(.62, .8, r)) * smoothstep(.54, .68, pupil);
    vec3 col = vec3(.005, .003, .002) + vec3(.104, .042, .011) * iris * (1. - e.y);
    vec3 lit = shade(vP, n, v, Skin(col, .16, 0., ao, 0., 0., .16), sun, 1.);
    float sky = smoothstep(.08, .51, reflect(-v, n).y);
    float glint = 1. - smoothstep(.076, .173, length(e - vec2(-.21, .26)));
    return lit * .62 + uHorizon * sky * .16 + (uHorizon + .25) * glint * 2.65 + light * iris * vec3(.61, .74, .53);
  }
  if (kind < .7) {
    bool nose = kind < .5;
    float pore = soft3(p * 610.);
    vec3 col = mix(vec3(.009, .006, .005), vec3(.052, .033, .023), nose ? .06 : .71);
    n = raised(vP, n, pore, nose ? .00042 : .00018);
    return shade(vP, n, v, Skin(col, nose ? .235 : .48, 0., ao, 0., 0., .1), sun, 1.) * ao;
  }
  // Long grooves on the beam, beaded burrs, polished tips.
  float tip = vData.z, root = vData.w, worn = soft3(p * 74.);
  float ridge = .5 + combed(p, normalize(vFlow.xyz + .0001), 220.) * .89 + (worn - .5) * .38;
  n = raised(vP, n, ridge, .0034 * (1. - tip) * (1. - smoothstep(.003, .014, length(dFdx(p)))));
  vec3 bone = mix(vec3(.33, .235, .151), vec3(.093, .057, .036), root);
  bone = mix(bone, vec3(.68, .554, .37), tip) * (.68 + ridge * .66);
  bone = mix(bone, vec3(.66, .58, .43), guide * .68);
  vec3 lit = shade(vP, n, v, Skin(bone, .74 - tip * .31, 0., ao, 0., 0., .25), sun, 1.);
  return lit + light * (vec3(.39, .71, 1.) * (.19 + rim) + vec3(1., .72, .36) * tip * 1.66);
}
#endif`,
    { own: { tBones: { value: poses.picture } } },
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
  look: number;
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
const joints = indexOf(deer);
// Solve in the sagittal plane. The elbow can pass horizontal in a bound,
// so the direction of the bend must stay fixed even at full flexion.
function segment(from: number, to: number) {
  const dy = deer[from].at[1] - deer[to].at[1],
    dz = deer[from].at[2] - deer[to].at[2];
  return { length: Math.hypot(dy, dz), angle: Math.atan2(dz, dy) };
}
const legs = (["L", "R"] as const).flatMap((side) =>
  [true, false].map((fore) => {
    const bone = (front: string, back: string) => joints[(fore ? front : back) + side];
    const upper = bone("shoulder", "thigh"),
      lower = bone("elbow", "stifle"),
      cannon = bone("knee", "hock");
    return {
      fore,
      right: side === "R",
      upper,
      lower,
      cannon,
      high: segment(upper, lower),
      low: segment(lower, cannon),
      pastern: bone("wrist", "ankle"),
      hoof: bone("hoof", "foot"),
    };
  }),
);

// Metres travelled in one full stride, before scaling the animal.
const stride = (speed: number) => 1.1 + 0.75 * smooth(1.2, 3.5, speed) + 1.86 * smooth(3.5, 7.5, speed);

function pose(s: Skeleton, a: Animal, time: number, slope: number) {
  const speed = a.speed / a.size,
    go = smooth(0.02, 0.69, speed),
    trot = smooth(1.4, 2.8, speed),
    leap = smooth(3.45, 5.25, speed),
    turn = Math.PI * 2,
    t = a.phase * turn,
    beat = t - 0.81,
    quiet = 1 - go,
    breath = Math.sin(time * 1.93 + a.size * 23) * quiet,
    bob = -Math.cos(2 * beat) * mix(0.015, 0.042, trot) * go,
    pitch = -0.218 * Math.cos(beat) * leap,
    arch = 0.134 * Math.sin(beat) * leap,
    lift = mix(bob - 0.025 * go, 0.048 + 0.12 * Math.cos(beat) - 0.075 * Math.cos(2 * beat), leap),
    sway = 0.035 * Math.sin(t) * go * (1 - leap);
  s.root(0, lift + 0.005 * breath - 0.405 * slope, 0, slope + pitch - arch * 0.55, sway, -sway * 0.4);
  s.bend(joints.loin, arch * 0.66, -sway * 0.5);
  s.bend(joints.chest, arch * 0.44 + breath * 0.008, -sway, sway * 0.4);

  // The poll drops below the brisket but the muzzle only turns through
  // about 55 degrees. Keep the jaw away from the folded throat.
  const dip = a.dip * (1 - smooth(1.4, 4.5, speed)),
    nibble = smooth(0.75, 0.94, dip),
    nod = 0.046 * Math.sin(2 * beat + 0.7) * go * (1 - leap) + 0.092 * Math.sin(beat) * leap,
    reach = -0.12 * trot - 0.29 * leap,
    scan = Math.sin(time * 0.81 + a.size * 35),
    glance = a.look + scan * (0.09 + 0.12 * nibble) * quiet;
  s.face(joints.neck, slope - 1.73 * dip + nod + reach, glance * 0.25, 0);
  s.face(joints.crest, slope - 2.44 * dip + nod * 0.63 + reach * 1.32, glance * 0.52, 0);
  s.face(
    joints.head,
    slope * 0.72 - 0.94 * dip + nod * 0.47 + 0.037 * scan * quiet + 0.04 * Math.sin(time * 8) * nibble,
    glance,
    0.045 * scan * quiet,
  );
  for (const e of [-1, 1]) {
    const listen = Math.sin(time * 1.56 + e * 1.83 + a.size * 21),
      twitch = smooth(0.92, 1, listen) * Math.sin(time * 24);
    s.bend(
      e < 0 ? joints.earL : joints.earR,
      0.13 * twitch,
      e * (0.18 * listen - 0.52 * leap) + a.look * 0.26,
      e * (0.14 - 0.31 * dip - 0.34 * leap + 0.22 * twitch),
    );
  }
  const flick = smooth(0.79, 1, Math.sin(time * 1.28 + a.size * 39));
  s.bend(joints.tail, -0.98 * leap - 0.44 * flick, 0.16 * scan, 0.38 * flick * Math.sin(time * 15));

  // During stance the hoof moves backwards exactly as fast as the ground.
  // On recovery the fore cannon folds back and the hind cannon folds forward.
  const duty = mix(mix(0.61, 0.45, trot), 0.235, leap),
    span = stride(speed) * duty * 0.5;
  for (const l of legs) {
    const { fore, right, upper, lower, cannon, pastern, hoof } = l;
    const offset = (fore ? 0 : mix(0.25, 0.5, trot) + 0.09 * leap) - (right ? mix(0.5, 0.087, leap) : 0),
      u = (a.phase + offset + 1) % 1,
      swing = clamp((u - duty) / (1 - duty)),
      arc = Math.sin(swing * Math.PI) * go,
      fold = arc * (1 - smooth(0.4, 0.93, swing) * 0.76),
      step = u <= duty ? u / duty : 1 - smooth(0, 1, swing),
      extension = (fore ? -smooth(0.38, 0.79, swing) : smooth(0.57, 0.16, swing)) * arc * leap,
      travel =
        (step * 2 - 1) * span * go + extension * 0.28 + (right ? 1 : -1) * quiet * (fore ? 0.052 : -0.075),
      rise = arc * mix(mix(0.102, 0.186, trot), fore ? 0.337 : 0.283, leap),
      roll = -0.52 * go * smooth(0.69, 1, u / duty) * (1 - smooth(0, 0.62, swing)) - fold * (fore ? 1 : 0.63),
      lean = -travel * 1.19 + fold * (fore ? -0.75 : 0.47) + (fore ? -0.04 : -0.065) * leap;
    const [, y, z] = deer[hoof].at,
      joint = deer[cannon].at,
      heel = deer[pastern].at,
      ground = z + travel,
      target = { y: y + rise - ground * slope, z: ground };
    // Work upwards from the hoof, then solve the remaining two joints.
    for (const [from, to, angle] of [
      [deer[hoof].at, heel, roll],
      [heel, joint, lean],
    ] as const) {
      const dy = to[1] - from[1],
        dz = to[2] - from[2];
      target.y += dy * Math.cos(angle) - dz * Math.sin(angle);
      target.z += dy * Math.sin(angle) + dz * Math.cos(angle);
    }
    const pivot = s.carry(deer[upper].parent, deer[upper].at),
      dy = pivot[1] - target.y,
      dz = pivot[2] - target.z,
      angle = Math.atan2(dz, dy),
      { high, low } = l,
      d = clamp(
        Math.hypot(dy, dz),
        Math.abs(high.length - low.length) + 0.001,
        high.length + low.length - 0.001,
      ),
      along = (d * d + high.length ** 2 - low.length ** 2) / (2 * d),
      bend = (fore ? 1 : -1) * Math.sqrt(Math.max(0, high.length ** 2 - along ** 2));
    s.face(upper, angle - Math.atan2(bend, along) - high.angle, 0, 0);
    s.face(lower, angle + Math.atan2(bend, d - along) - low.angle, 0, 0);
    s.face(cannon, lean, 0, 0);
    s.face(pastern, roll, 0, 0);
    s.face(hoof, roll * 0.81 + slope, 0, 0);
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
  private readonly poses = new Poses(deer, most);
  private readonly skeleton = new Skeleton(deer);
  private readonly levels: { body: Copies; crown: Copies }[];
  private readonly meshes: Mesh[] = [];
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
    bodies: Bodies,
  ) {
    this.look = hide(shared, this.poses);
    const add = (c: Copies) => {
      const mesh = new Mesh(c.shape, this.look.look);
      mesh.userData.caster = this.look.caster;
      mesh.layers.enable(1);
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.meshes.push(mesh);
      return c;
    };
    this.levels = [0, 1, 2].map((i) => ({
      body: add(copiesOf(bodies.deer, i, most)),
      crown: add(copiesOf(bodies.antlers, i, most)),
    }));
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
    return Math.abs(this.land.height(x + 1.5, z) - h) < 1.5 && Math.abs(this.land.height(x, z + 1.5) - h) < 1.5;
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
            look: 0,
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
      a.phase += step / stride(a.speed / a.size) / a.size;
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
          look: 0,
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
    if (this.random() < dt * (g.leaving ? 60 : 15) * g.fade) {
      const s = Math.sin(a.yaw),
        c = Math.cos(a.yaw),
        u = this.random() * 1.6 - 0.9,
        w = this.random() - 0.5;
      fires.spark(
        a.x + s * u + c * w * 0.5,
        a.y + 0.6 + this.random() * 2.1,
        a.z + c * u - s * w * 0.5,
        0,
        0.25,
        0,
        2.5 + this.random() * 2.5,
        0.02,
        silver,
        g.leaving ? 3 : 2.3,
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
    const side = Math.atan2(Math.sin(back - a.yaw), Math.cos(back - a.yaw));
    a.look = ease(a.look, go || g.leaving ? 0 : clamp(side, -0.88, 0.88), 3, dt);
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
      const side = Math.atan2(Math.sin(eye - a.yaw), Math.cos(eye - a.yaw));
      a.look = ease(a.look, a.mood === "alert" || lure ? clamp(side, -0.85, 0.85) : 0, 4, dt);
      a.dip = ease(
        a.dip,
        a.mood === "graze" && !lure
          ? 0.92 + 0.023 * Math.sin(time * 2.1 + a.size * 40)
          : a.mood === "walk"
            ? 0.14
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

    let row = 0;
    for (const { body, crown } of this.levels) body.count = crown.count = 0;
    const put = (a: Animal, light = 0, size = a.size) => {
      const d = Math.hypot(a.x - px, a.z - pz) / a.size,
        { body, crown } = this.levels[d < 14 ? 0 : d < 43 ? 1 : 2],
        dx = 0.49 * Math.sin(a.yaw) * a.size,
        dz = 0.49 * Math.cos(a.yaw) * a.size,
        slope =
          d < 55
            ? clamp(
                (this.land.height(a.x - dx, a.z - dz) - this.land.height(a.x + dx, a.z + dz)) / (0.98 * a.size),
                -0.36,
                0.36,
              ) * smooth(55, 38, d)
            : 0;
      pose(this.skeleton, a, time, slope);
      this.poses.write(row, this.skeleton, a.x - s.ox, a.y - 0.009, a.z - s.oz, a.yaw, size);
      const show = (c: Copies) => {
        c.row.setX(c.count, row);
        c.own.setXYZW(c.count++, light, +a.stag, (a.size * 31) % 1, Math.sin(time * 1.93 + a.size * 23));
      };
      show(body);
      if (a.stag) show(crown);
      row++;
    };
    for (const a of this.animals) put(a);
    if (this.guide && this.guide.fade > 0)
      put(
        this.guide.animal,
        0.12 + this.guide.fade * (0.25 + s.night * 0.35),
        1.32 * smooth(0, 0.25, this.guide.fade),
      );
    if (row) this.poses.picture.needsUpdate = true;
    for (const { body, crown } of this.levels)
      for (const c of [body, crown]) {
        c.shape.instanceCount = c.count;
        if (c.count) c.row.needsUpdate = c.own.needsUpdate = true;
      }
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
    this.poses.dispose();
    for (const m of [...this.meshes, this.wings]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    for (const l of [this.look, this.wingLook]) {
      l.look.dispose();
      l.caster.dispose();
    }
  }
}
