import { Mesh, type Scene, type ShaderMaterial } from "three";
import { copiesOf, grain, Poses, Skeleton, skinning, type Bodies, type Copies } from "./bodies";
import type { Company } from "./company";
import type { Ground } from "./ground";
import type { Land } from "./land";
import { clamp, ease, mix, smooth } from "./noise";
import { indexOf, shiba as bones, type V } from "./rig";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { shibaCoats } from "./wire";

export const shibaCoatTints: Record<(typeof shibaCoats)[number], string> = {
  none: "#52525b",
  red: "#c07a3e",
  black: "#2b292c",
  cream: "#e3d3b6",
  sesame: "#7d573b",
};

const maxShibas = 48;
const wildTarget = 14;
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
    tilt = sit * Math.sin(time * 0.43 + d.seed * 31) ** 3 * 0.3,
    glance = Math.sin(time * 0.37 + d.seed * 11) * Math.sin(time * 0.83 + d.seed * 5) * 0.55 * (1 - go) * (1 - d.excited),
    lookX = clamp(d.lookX + glance * (1 - Math.min(1, Math.abs(d.lookX) * 2 + d.lookY * 3)), -1.05, 1.05),
    lookY = d.lookY + Math.sin(time * 0.61 + d.seed * 3) * 0.05 * idle;
  s.bend(b.neck, sit * -0.42 - pitch * 0.35 - leap * 0.22 - trot * 0.06 + lookY * 0.25 + nod, lookX * 0.4, 0);
  s.face(b.head, lookY * 0.75 - leap * 0.06 + nod * 0.6 - 0.02, lookX * 0.95, tilt);
  const pant = clamp(sit * 0.55 + leap * 0.8 + d.excited * 0.8 + trot * 0.25) * smooth(0.25, 0.6, d.seed + sit * 0.5 + d.excited);
  s.bend(b.jaw, -pant * (0.3 + Math.sin(time * 15 + d.seed * 8) * 0.045));
  for (const [ear, e] of [
    [b.earL, -1],
    [b.earR, 1],
  ]) {
    const flick = Math.max(0, Math.sin(time * (0.9 + d.seed * 0.3) + e * 1.9 + d.seed * 40) - 0.965) * 28,
      back = leap * 0.5 + d.excited * 0.55;
    s.bend(ear, back + flick * 0.35 * Math.sin(time * 46), e * -(back * 0.7 + flick * 0.3), e * -(back * 0.4));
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
    z = z * go + (l.fore ? -0.01 : 0.012) * leap;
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

const colours = /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec4 vFlow; varying vec3 vL; varying vec4 vOwn; varying vec3 vCombed;
${grain}
// One hair colour, from its root to its tip.
vec3 hairs(vec3 p, float up, float grain) {
  int coat = int(vOwn.x + .5);
  float pale = vData.z, brow = max(vFlow.w, 0.), ink = max(-vFlow.w, 0.);
  float back = smoothstep(.3, .44, p.y + grain * .05) * smoothstep(.54, .48, p.y);
  float crown = smoothstep(.545, .58, p.y) * smoothstep(-.385, -.33, p.z);
  float edge = clamp(pale + grain * .5, 0., 1.);
  vec3 main_, over, cream = vec3(.46, .395, .3);
  if (coat == 2) {
    // Black and tan: the tan shows only between the black and the cream.
    main_ = mix(vec3(.02, .017, .016), vec3(.045, .032, .025), up * .5 + grain * .4);
    vec3 tan_ = vec3(.27, .125, .048);
    main_ = mix(main_, tan_, max(smoothstep(.12, .4, edge), smoothstep(.2, .6, brow)));
    over = main_;
    edge = smoothstep(.5, .95, edge);
  } else if (coat == 3) {
    main_ = vec3(.44, .345, .225); over = vec3(.36, .245, .13); cream = vec3(.54, .48, .39);
  } else if (coat == 4) {
    // Sesame: red hair, each tipped with black.
    float tip = smoothstep(.25, .8, up + grain * 1.1 + back * .45 + crown * .25 - .1);
    main_ = mix(vec3(.25, .115, .048), vec3(.03, .022, .02), tip * (.45 + .4 * max(back, crown)));
    over = main_;
  } else {
    main_ = vec3(.31, .158, .068); over = vec3(.205, .09, .037);
  }
  vec3 c = mix(main_, over, clamp(max(back, crown * .7) + grain * .6, 0., 1.));
  if (coat != 2) brow *= .75;
  c = mix(c, cream, smoothstep(.12, .82, max(edge, coat == 2 ? 0. : brow)));
  // Greyer underneath, warmer at the tips.
  c *= mix(vec3(.62, .6, .6), vec3(1.1, 1.06, 1.), up) * (1. + grain * .55);
  return mix(c, vec3(.02, .015, .014), ink * .92);
}
`;

const moved = /* glsl */ `
${skinning}
attribute vec4 aOwn; // coat, seed, shell height, how much fur is shown
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec4 vFlow; varying vec3 vL; varying vec4 vOwn; varying vec3 vCombed;
void main() {
  vec3 p = rested(), n = normal;
  vL = p; vData = data; vFlow = flow; vOwn = aOwn;
  #ifdef SHELL
  if (data.x > .1) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float h = aOwn.z, l = data.w * aOwn.w * .027;
  // Longer hair droops and lies further over.
  p += (n * h * .82 + flow.xyz * h * h * .75) * l + vec3(0., -.18, 0.) * h * h * l;
  n = normalize(n + flow.xyz * h * .35);
  #endif
  mat3x4 m = bones();
  vec3 w = vec4(p, 1.) * m;
  vN = normalize(vec4(n, 0.) * m);
  vCombed = vec4(flow.xyz, 0.) * m;
  vP = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

const hide = (shared: Uniforms, own: Uniforms) =>
  surface(
    shared,
    moved,
    /* glsl */ `${colours}
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float kind = vData.x, ao = vData.y, d = distance(uEye, vP);
  if (kind < .1) {
    vec3 lie = normalize(vFlow.xyz + 1e-4);
    float near = smoothstep(16., 3., d);
    float broad = combed(vL, lie, 95.), fine = near > .01 ? combed(vL + 3.1, lie, 330.) * near : 0.;
    float shade_ = broad * .75 + fine * .7;
    // Slopes between locks of hair, read from how the grain changes on screen.
    n = raised(vP, n, shade_ * (.0035 + .009 * vData.w), .8);
    vec3 col = hairs(vL, mix(.75, .28, vOwn.w * vData.w) + broad * .4, shade_);
    float bare = max(-vFlow.w, 0.);
    ao = ao * ao * (.75 + .25 * ao);
    Skin s = Skin(col, mix(.78, .5, bare), 0., ao, .18 * vData.w, 0., .3);
    vec3 lit = shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
    // Light caught in the fuzz along the outline.
    float rim = pow(1. - max(dot(n, v), 0.), 3.5) * (1. - bare);
    return lit + (uHorizon * .4 + uLightCol * .16 * max(dot(-v, uLightDir) + .6, 0.)) * rim * col * ao * 1.6;
  }
  vec3 col; float rough = .5;
  if (kind < .3) {
    // A brown iris that is nearly black, under a wet surface.
    float at = vData.z;
    col = mix(vec3(.035, .014, .006), vec3(.004), smoothstep(.86, .91, at));
    col = mix(vec3(.006, .004, .004), col, smoothstep(.5, .66, at));
    ao = .8;
    rough = .13;
    vec3 lit = shade(vP, n, v, Skin(col, rough, 0., ao, 0., 0., .1), sunShadow(vP, n, 0.), 1.);
    // The sky, small and bright, in the top of the eye.
    vec3 r = reflect(-v, n);
    float sky = smoothstep(.42, .8, r.y);
    // One bright glint, where the light of the open sky gathers.
    vec3 across = normalize(cross(vec3(0., 1., 0.), v)), up = normalize(v + vec3(0., .5, 0.) + across * .3 * sign(dot(across, uLightDir)));
    lit += (uHorizon + uLightCol * .35) * smoothstep(.972, .988, dot(n, up)) * .7;
    return lit + (uHorizon + uZenith) * sky * .07 + uHorizon * .02 * smoothstep(-.2, .4, r.y);
  }
  if (kind < .5) {
    float bump = soft3(vL * 1500.) - .5;
    n = normalize(n + (vec3(soft3(vL * 1300. + 7.), bump + .5, soft3(vL * 1300. + 19.)) - .5) * .5);
    col = vec3(.014, .012, .012) * (.8 + vData.z * .5); rough = .36;
  } else if (kind < .7) { col = vData.z > .99 && vData.w < .01 ? vec3(.33, .085, .075) : vec3(.09, .03, .03); rough = .34; }
  else { col = vec3(.03, .024, .02); rough = .42; }
  return shade(vP, n, v, Skin(col, rough, 0., ao, 0., 0., .15), sunShadow(vP, n, 0.), 1.);
}
#endif`,
    { own },
  );

// Close by, every dog wears thin layers of real hair over its skin.
const layers = 16;
const plush = (shared: Uniforms, own: Uniforms) =>
  surface(
    shared,
    moved,
    /* glsl */ `${colours}
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  float h = vOwn.z, long_ = vData.w * vOwn.w;
  if (long_ < .05 || vFlow.w < -.6) discard;
  vec3 q = vL * mix(520., 300., smoothstep(.15, .6, vData.w)), i = floor(q), f = fract(q) - .5;
  float r = speck(i);
  vec3 o = (vec3(r, speck(i + 5.3), speck(i + 9.7)) - .5) * .55;
  float clump = soft3(vL * 85.) * .6 + soft3(vL * 190.) * .4;
  float tall = (.45 + .55 * speck(i + 2.1)) * (.55 + .75 * clump);
  float wide = (1. - h / tall) * .66 + .06, there = wide - length(f - o);
  float px = max(length(fwidth(q)), .02);
  a = h > tall ? 0. : clamp(there / px + .5, 0., 1.);
  if (a < .06) discard;
  vec3 n = normalize(vN), v = normalize(uEye - vP), t = normalize(vCombed + n * .5);
  float grain = (r - .5) * .55 + (clump - .5) * .5;
  vec3 col = hairs(vL, h, grain);
  // Deep between the hairs it is dark; the tips stand in the open.
  float ao = vData.y * mix(.36, 1., smoothstep(0., .75, h));
  vec3 bent = normalize(n + (o + (clump - .5) * .5) * .9);
  Skin s = Skin(col, .72, 0., ao, .32, 0., .42);
  vec3 lit = shade(vP, bent, v, s, sunShadow(vP, n, 0.), 1.);
  // Hair shines across its length, not at a point.
  float th = dot(t, normalize(uLightDir + v));
  lit += uLightCol * col * pow(max(1. - th * th, 0.), 22.) * .22 * ao * max(dot(n, uLightDir) + .3, 0.) * sunShadow(vP, n, 0.);
  return lit;
}
#endif`,
    { own, defines: { SHELL: "" }, coverage: true },
  );

interface ShibaAgent {
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  phase: number;
  sit: number;
  coat: number;
  scale: number;
  seed: number;
  idleTime: number;
  excited: number;
  // Wild behavior fields
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  goalUntil: number;
  wantSit: boolean;
  curious: boolean;
  lookX: number;
  lookY: number;
  turning: number;
  lastYaw: number;
}

// Metres at which each level of detail takes over, and where the fur ends.
const nearer = [9, 26];
const furry = 11;

export class Shibas {
  private readonly poses = new Poses(bones, maxShibas);
  private readonly skeleton = new Skeleton(bones);
  private readonly skin: Surface;
  private readonly hair: Surface;
  private readonly meshes: Mesh[] = [];
  private readonly levels: Copies[] = [];
  private readonly shells: Copies;
  private companion: ShibaAgent | null = null;
  private companionCoat = 1;
  private readonly remoteCompanions = new Map<number, ShibaAgent>();
  private readonly wild: ShibaAgent[] = [];
  private spawned = false;

  constructor(
    private readonly land: Land,
    private readonly ground: Ground,
    private readonly scene: Scene,
    shared: Uniforms,
    bodies: Bodies,
  ) {
    const own = { tBones: { value: this.poses.picture } };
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

  // Call when player hails or wakes a shrine — nearby Shibas hop and wag happily!
  excite(x: number, z: number) {
    if (this.companion) this.companion.excited = 1;
    for (const w of this.wild) {
      if (Math.hypot(w.x - x, w.z - z) < 42) {
        w.excited = 0.9;
        w.curious = true;
        w.wantSit = false;
        w.goalUntil = 0;
      }
    }
  }

  private spawnAt(x: number, z: number, yaw: number, coat: number, scale: number, seed: number): ShibaAgent {
    const h = Math.max(-0.45, this.ground.floor(x, z, this.land.height(x, z) + 2));
    return {
      x,
      y: h,
      z,
      yaw,
      speed: 0,
      phase: seed,
      sit: 0,
      coat,
      scale,
      seed,
      idleTime: 0,
      excited: 0,
      homeX: x,
      homeZ: z,
      targetX: x,
      targetZ: z,
      goalUntil: 0,
      wantSit: false,
      curious: false,
      lookX: 0,
      lookY: 0,
      turning: 0,
      lastYaw: yaw,
    };
  }

  private populateWild(px: number, pz: number, yaw: number, initial: boolean) {
    const forwardX = -Math.sin(yaw),
      forwardZ = -Math.cos(yaw);
    let tries = 0;
    while (this.wild.length < wildTarget && tries++ < 90) {
      const idx = this.wild.length;
      const seed = Math.random();
      let wx: number, wz: number;
      if (initial && idx < 3) {
        // Place 3 friendly wild Shibas in scenic spots 12–34 m ahead of the starting view
        const dist = 12 + idx * 9 + Math.random() * 5;
        const spread = (idx - 1) * 8 + (Math.random() - 0.5) * 4;
        wx = px + forwardX * dist - forwardZ * spread;
        wz = pz + forwardZ * dist + forwardX * spread;
      } else {
        const ang = Math.random() * Math.PI * 2;
        const dist = (initial ? 28 : 58) + Math.random() * 82;
        wx = px + Math.cos(ang) * dist;
        wz = pz + Math.sin(ang) * dist;
      }
      const h = this.land.height(wx, wz);
      if (h < 0.35 || h > 95) continue;
      // Weighted authentic coat mix: mostly Red (1), plus Black & Tan (2), Cream (3), Sesame (4)
      const r = Math.random();
      const coat = r < 0.52 ? 1 : r < 0.72 ? 2 : r < 0.87 ? 3 : 4;
      const scale = 1.05 + Math.random() * 0.22;
      const shiba = this.spawnAt(wx, wz, Math.random() * Math.PI * 2, coat, scale, seed);
      shiba.wantSit = Math.random() < 0.35;
      shiba.sit = shiba.wantSit ? 1 : 0;
      shiba.goalUntil = 2 + Math.random() * 7;
      this.wild.push(shiba);
    }
  }

  private stepFollower(
    dog: ShibaAgent,
    ownerX: number,
    ownerY: number,
    ownerZ: number,
    ownerYaw: number,
    ownerSpeed: number,
    dt: number,
    sideSign: number,
  ) {
    // Companion likes to trot happily slightly ahead-right (or beside) so you actually see them!
    const fx = -Math.sin(ownerYaw),
      fz = -Math.cos(ownerYaw),
      rx = Math.cos(ownerYaw),
      rz = -Math.sin(ownerYaw);
    const lead = ownerSpeed > 0.6 ? 1.8 : 2.3;
    const tx = ownerX + fx * lead + rx * (1.35 * sideSign);
    const tz = ownerZ + fz * lead + rz * (1.35 * sideSign);

    const dx = tx - dog.x,
      dz = tz - dog.z,
      dist = Math.hypot(dx, dz),
      ownerDist = Math.hypot(ownerX - dog.x, ownerZ - dog.z);

    if (ownerDist > 42) {
      // Teleport seamlessly after flame flight or fast-travel
      dog.x = tx;
      dog.z = tz;
      dog.y = Math.max(-0.45, this.ground.floor(tx, tz, ownerY + 2));
      dog.speed = 0;
      dog.sit = 0;
      return;
    }

    let wantSpeed = 0;
    if (dist > 1.25 || ownerDist > 4.6) {
      wantSpeed = clamp((dist - 0.6) * 2.1, 1.4, Math.max(6.2, ownerSpeed * 1.25));
      const wantYaw = Math.atan2(-dx, -dz);
      dog.yaw += shortAngle(dog.yaw, wantYaw) * Math.min(1, dt * 6.5);
      dog.idleTime = 0;
    } else {
      dog.idleTime += dt;
      // Turn gently to look back at their human when settled
      const toOwner = Math.atan2(-(ownerX - dog.x), -(ownerZ - dog.z));
      dog.yaw += shortAngle(dog.yaw, toOwner) * Math.min(1, dt * 2.4);
    }

    dog.speed = ease(dog.speed, wantSpeed, 7, dt);
    if (dog.speed > 0.06) {
      dog.x -= Math.sin(dog.yaw) * dog.speed * dt;
      dog.z -= Math.cos(dog.yaw) * dog.speed * dt;
      this.ground.push(dog, dog.y, 0.32, 0.55, 0.75);
    }
    const targetY = Math.max(-0.42, this.ground.floor(dog.x, dog.z, dog.y + 1.1));
    dog.y = ease(dog.y, targetY, 14, dt);

    const shouldSit = dog.idleTime > 2.2 && dog.speed < 0.15 && dog.y > -0.1 && dog.excited < 0.25;
    dog.sit = ease(dog.sit, shouldSit ? 1 : 0, 5, dt);
    dog.excited = Math.max(0, dog.excited - dt * 0.45);
    this.watch(dog, ownerX, ownerY + 1.6, ownerZ, dt);
    this.carryOn(dog, dt);
  }

  private stepWild(dog: ShibaAgent, px: number, pz: number, dt: number, age: number) {
    const toPlayerX = px - dog.x,
      toPlayerZ = pz - dog.z,
      distP = Math.hypot(toPlayerX, toPlayerZ);

    dog.excited = Math.max(0, dog.excited - dt * 0.35);

    // Friendly wild Shibas notice you within 24 m and curiously trot closer (stopping politely ~3.5 m away)
    if (distP < 24 && distP > 3.8 && (dog.curious || dog.seed < 0.65)) {
      dog.curious = true;
      dog.wantSit = false;
      dog.targetX = px - (toPlayerX / distP) * 3.4;
      dog.targetZ = pz - (toPlayerZ / distP) * 3.4;
    } else if (distP <= 3.8) {
      // Politely sit and wag tail while looking up at the traveller!
      dog.wantSit = true;
      dog.targetX = dog.x;
      dog.targetZ = dog.z;
      const toPlayerYaw = Math.atan2(-toPlayerX, -toPlayerZ);
      dog.yaw += shortAngle(dog.yaw, toPlayerYaw) * Math.min(1, dt * 3.5);
    } else {
      dog.curious = false;
      if (age >= dog.goalUntil) {
        if (Math.random() < 0.38) {
          dog.wantSit = true;
          dog.targetX = dog.x;
          dog.targetZ = dog.z;
          dog.goalUntil = age + 4 + Math.random() * 6;
        } else {
          dog.wantSit = false;
          const a = Math.random() * Math.PI * 2,
            r = 5 + Math.random() * 16;
          const nx = dog.homeX + Math.cos(a) * r,
            nz = dog.homeZ + Math.sin(a) * r;
          if (this.land.height(nx, nz) > 0.35) {
            dog.targetX = nx;
            dog.targetZ = nz;
          }
          dog.goalUntil = age + 5 + Math.random() * 8;
        }
      }
    }

    const dx = dog.targetX - dog.x,
      dz = dog.targetZ - dog.z,
      dist = Math.hypot(dx, dz);
    let wantSpeed = 0;
    if (!dog.wantSit && dist > 0.7) {
      wantSpeed = dog.curious ? clamp(dist * 0.65, 1.6, 3.8) : 1.7;
      const wantYaw = Math.atan2(-dx, -dz);
      dog.yaw += shortAngle(dog.yaw, wantYaw) * Math.min(1, dt * 4.2);
    }
    dog.speed = ease(dog.speed, wantSpeed, 6, dt);
    if (dog.speed > 0.06) {
      dog.x -= Math.sin(dog.yaw) * dog.speed * dt;
      dog.z -= Math.cos(dog.yaw) * dog.speed * dt;
      this.ground.push(dog, dog.y, 0.32, 0.55, 0.75);
    }
    const targetY = Math.max(-0.42, this.ground.floor(dog.x, dog.z, dog.y + 1.1));
    dog.y = ease(dog.y, targetY, 12, dt);
    dog.sit = ease(dog.sit, dog.wantSit && dog.speed < 0.15 && dog.y > -0.1 ? 1 : 0, 4.5, dt);
    this.carryOn(dog, dt);
  }

  update(
    dt: number,
    age: number,
    player: { x: number; y: number; z: number; yaw: number; speed: number },
    company: Company | null,
    ox: number,
    oz: number,
  ) {
    // 1. Player's own loyal companion Shiba Inu
    if (this.companionCoat > 0) {
      if (!this.companion) {
        const fx = -Math.sin(player.yaw),
          fz = -Math.cos(player.yaw),
          rx = Math.cos(player.yaw),
          rz = -Math.sin(player.yaw);
        this.companion = this.spawnAt(
          player.x + fx * 3.1 + rx * 1.4,
          player.z + fz * 3.1 + rz * 1.4,
          player.yaw + Math.PI * 0.85,
          this.companionCoat,
          1.18,
          0.42,
        );
      }
      if (dt > 0)
        this.stepFollower(
          this.companion,
          player.x,
          player.y,
          player.z,
          player.yaw,
          player.speed,
          dt,
          1,
        );
    }

    // 2. Wild Shiba Inus roaming nature
    for (let i = this.wild.length - 1; i >= 0; i--) {
      if (Math.hypot(this.wild[i].x - player.x, this.wild[i].z - player.z) > 155) this.wild.splice(i, 1);
    }
    if (!this.spawned || this.wild.length < wildTarget) {
      this.populateWild(player.x, player.z, player.yaw, !this.spawned);
      this.spawned = true;
    }
    if (dt > 0)
      for (const w of this.wild) {
        this.stepWild(w, player.x, player.z, dt, age);
        this.watch(w, player.x, player.y + 1.6, player.z, dt);
      }

    // 3. Other multiplayer travellers' companion Shibas (zero extra network bytes!)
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
        if (dt > 0) this.stepFollower(dog, o.x, o.y, o.z, o.yaw, o.speed, dt, -1);
      }
    }
    for (const id of this.remoteCompanions.keys()) if (!seen.has(id)) this.remoteCompanions.delete(id);

    this.draw(player, age, ox, oz);
  }

  // Legs keep time with the ground, and the body follows through turns.
  private carryOn(dog: ShibaAgent, dt: number) {
    if (dog.speed > 0.04) dog.phase = (dog.phase + (dog.speed / strideOf(dog.speed)) * dt) % 1;
    dog.turning = ease(dog.turning, clamp(shortAngle(dog.lastYaw, dog.yaw) / dt / 3, -1, 1), 7, dt);
    dog.lastYaw = dog.yaw;
  }
  // Friendly dogs look up at whoever stands beside them.
  private watch(dog: ShibaAgent, x: number, y: number, z: number, dt: number) {
    const dx = x - dog.x,
      dz = z - dog.z,
      d = Math.hypot(dx, dz),
      side = shortAngle(dog.yaw, Math.atan2(-dx, -dz)),
      keen = smooth(9, 6, d) * smooth(2.1, 1.5, Math.abs(side)) * (1 - 0.7 * smooth(1.5, 4, dog.speed));
    dog.lookX = ease(dog.lookX, clamp(side, -1.05, 1.05) * keen, 4.5, dt);
    dog.lookY = ease(dog.lookY, clamp(Math.atan2(y - dog.y - 0.53 * dog.scale, d), -0.3, 0.75) * keen, 4.5, dt);
  }

  private draw(player: { x: number; y: number; z: number }, age: number, ox: number, oz: number) {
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
      c.own.setXYZW(c.count++, dog.coat, dog.seed, 0, fur);
      if (fur > 0.02 && shells.count + layers <= shells.row.count)
        for (let i = 1; i <= layers; i++) {
          shells.row.setX(shells.count, row);
          shells.own.setXYZW(shells.count++, dog.coat, dog.seed, i / layers, fur);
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
  }
}
