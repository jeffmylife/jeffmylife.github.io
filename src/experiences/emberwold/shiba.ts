import {
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type BufferGeometry,
  type Scene,
} from "three";
import { Builder, everywhere } from "./build";
import type { Company } from "./company";
import type { Ground } from "./ground";
import type { Land } from "./land";
import { clamp, ease, smooth } from "./noise";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { shibaCoats } from "./wire";

type V = [number, number, number];

export const shibaCoatTints: Record<(typeof shibaCoats)[number], string> = {
  none: "#52525b",
  red: "#d67a32",
  black: "#2b292c",
  cream: "#e8dcc4",
  sesame: "#8c5c38",
};

const maxShibas = 48;
const wildTarget = 14;
const shortAngle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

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
      b.vertex(x, y, z, 0, 1, 0, k / sides, i / Math.max(1, n - 1), d[0], d[1], d[2], d[3]);
    }
  });
  const row = sides + 1;
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = first + i * row + k;
      b.quad(a, a + row, a + row + 1, a + 1);
    }
  b.smoothFrom(first, sides);
}

// Sculpt a plush, unmistakable Shiba Inu (~0.50 m tall at shoulder, facing -z).
// data.x = bone part: 0 torso, 1 neck/head/ears, 2..5 legs (FL, FR, BL, BR), 6 curled sickle tail
// data.y = limb/tail weight 0..1
// data.z = Urajiro cream fur mask (chest, belly, cheeks, paws, eyebrows, tail underside)
// data.w = dark mask (black nose, eyes, inner ear / dark tip)
function buildShiba(): BufferGeometry {
  const b = new Builder();

  // ---- Compact plush body & fluffy chest ruff
  loft(
    b,
    [
      [[0, 0.36, 0.28], 0.025, 0.025], // rump end
      [[0, 0.36, 0.24], 0.095, 0.095], // hind
      [[0, 0.35, 0.14], 0.112, 0.105], // loin
      [[0, 0.34, 0.0], 0.114, 0.108], // mid ribcage
      [[0, 0.35, -0.14], 0.122, 0.118], // deep chest
      [[0, 0.37, -0.23], 0.12, 0.116], // fluffy neck ruff
      [[0, 0.41, -0.28], 0.082, 0.082],
    ],
    14,
    (_, y, z) => {
      // Urajiro cream belly and fluffy front chest
      const belly = smooth(0.32, 0.24, y) * 0.95;
      const chest = smooth(-0.12, -0.23, z) * smooth(0.41, 0.31, y) * 0.95;
      return [0, smooth(0.18, -0.16, z), clamp(Math.max(belly, chest)), 0];
    },
  );

  // ---- Plush Shiba neck & broad cheeky head + pointed fox muzzle (part 1)
  loft(
    b,
    [
      [[0, 0.37, -0.21], 0.095, 0.098], // collar ruff
      [[0, 0.45, -0.27], 0.088, 0.09], // neck
      [[0, 0.51, -0.32], 0.112, 0.102], // back skull + wide cheeks
      [[0, 0.52, -0.38], 0.118, 0.098], // broad Shiba cheeks!
      [[0, 0.5, -0.44], 0.068, 0.064], // stop / bridge of muzzle
      [[0, 0.485, -0.5], 0.044, 0.042], // tapered snout
      [[0, 0.48, -0.545], 0.024, 0.024], // nose tip
      [[0, 0.48, -0.56], 0.01, 0.01],
    ],
    14,
    (x, y, z) => {
      const cheeks = smooth(0.51, 0.45, y) * smooth(-0.28, -0.36, z);
      const snoutUnder = smooth(0.505, 0.46, y) * smooth(-0.4, -0.49, z);
      // Cute cream eyebrow dots above each eye
      const brow = smooth(0.045, 0.015, Math.hypot(Math.abs(x) - 0.042, y - 0.56, z + 0.415)) * 0.9;
      const nose = smooth(-0.525, -0.545, z);
      return [1, smooth(-0.21, -0.31, z), clamp(Math.max(cheeks, snoutUnder, brow)), nose];
    },
  );

  // Expressive dark almond eyes & cute upright triangular Shiba ears
  for (const s of [-1, 1]) {
    // Expressive dark eye protruding cleanly on the front-side brow
    b.tube(
      [
        [s * 0.044, 0.542, -0.435],
        [s * 0.055, 0.542, -0.452],
        [s * 0.06, 0.541, -0.458],
      ],
      (t) => [0.017, 0.016, 0.005][Math.round(t * 2)],
      8,
      { data: [1, 1, 0, 1] },
    );

    // Upright triangular Shiba ear (thick, plush, slightly pitched forward)
    loft(
      b,
      [
        [[s * 0.068, 0.565, -0.335], 0.036, 0.024],
        [[s * 0.078, 0.615, -0.345], 0.03, 0.018],
        [[s * 0.084, 0.66, -0.355], 0.018, 0.012],
        [[s * 0.086, 0.692, -0.362], 0.005, 0.005],
      ],
      8,
      (_, y, z) => {
        const inner = z < -0.35 ? 0.75 : 0.0;
        const tip = smooth(0.64, 0.69, y) * 0.35;
        return [1, 1, inner, tip];
      },
    );
  }

  // ---- Thick plush curled sickle tail over the back (part 6!)
  loft(
    b,
    [
      [[0, 0.39, 0.23], 0.038, 0.038], // tail base
      [[0, 0.46, 0.29], 0.05, 0.052], // rising
      [[0, 0.55, 0.295], 0.056, 0.058], // plush arch
      [[0, 0.61, 0.235], 0.054, 0.054], // curling forward over back
      [[0, 0.605, 0.155], 0.046, 0.046], // sickle curl
      [[0, 0.555, 0.115], 0.034, 0.034], // fluffy tip
      [[0, 0.515, 0.125], 0.014, 0.014],
    ],
    10,
    (_, y, z, i) => [6, i / 6, smooth(0.56, 0.48, y) * 0.7 + smooth(0.18, 0.12, z) * 0.55, 0],
  );

  // ---- 4 Articulated Legs with neat Shiba paws (parts 2, 3 = fore, 4, 5 = hind)
  for (const [leg, x, z, hind] of [
    [2, -0.068, -0.17, 0],
    [3, 0.068, -0.17, 0],
    [4, -0.072, 0.18, 1],
    [5, 0.072, 0.18, 1],
  ]) {
    const rings: [V, number, number][] = hind
      ? [
          [[x * 0.85, 0.34, z - 0.01], 0.048, 0.066], // hip
          [[x, 0.25, z], 0.042, 0.052], // thigh
          [[x, 0.17, z + 0.045], 0.028, 0.034], // hock
          [[x, 0.08, z + 0.03], 0.023, 0.025], // ankle
          [[x, 0.025, z - 0.005], 0.026, 0.034], // paw
          [[x, 0.0, z - 0.012], 0.025, 0.034],
        ]
      : [
          [[x * 0.85, 0.33, z], 0.044, 0.052], // shoulder
          [[x, 0.23, z + 0.005], 0.034, 0.038], // elbow
          [[x, 0.14, z], 0.025, 0.028], // foreleg
          [[x, 0.06, z - 0.005], 0.023, 0.025], // wrist
          [[x, 0.022, z - 0.02], 0.026, 0.034], // paw
          [[x, 0.0, z - 0.026], 0.025, 0.034],
        ];
    loft(b, rings, 8, (_, y) => [
      leg,
      clamp((0.34 - y) / 0.34),
      smooth(0.18, 0.06, y) * 0.92, // adorable Urajiro cream socks!
      0,
    ]);
  }

  return b.geometry();
}

function buildShibaSurface(shared: Uniforms): Surface {
  return surface(
    shared,
    /* glsl */ `
attribute vec4 aPlace; // x, y, z, scale
attribute vec4 aPose;  // yaw, stridePhase, speedNorm (0..1), sitAmt (0..1)
attribute vec4 aCoat;  // coatIdx (1..4), wagRate, hopAmt (0..1), seed
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec3 vL; varying vec4 vCoat;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec3 p = position, n = normal;
  float part = data.x;
  float phase = aPose.y * 6.2832;
  float go = aPose.z;
  float sit = aPose.w;
  float run = smoothstep(.45, 1., go);
  float walkAmt = clamp(go * 2.8, 0., 1.) * (1. - sit);
  float wag = sin(uTime * aCoat.y + aCoat.w * 17.3);
  float hop = aCoat.z;
  vL = p; vData = data; vCoat = aCoat;

  // Sitting pose: lower rump, pitch torso back, tuck hind legs, plant forelegs
  if (sit > .001) {
    if (part > 3.5 && part < 5.5) {
      // Tuck hind legs neatly forward onto ground
      vec2 hip = vec2(.32, .18);
      mat2 rh = rot(sit * 1.15 * smoothstep(.05, .45, data.y));
      p.yz = rh * (p.yz - hip) + hip;
      n.yz = rh * n.yz;
      p.y = max(0., p.y - sit * .17);
      p.z -= sit * .04;
    } else if (part > 1.5 && part < 3.5) {
      // Forelegs stay planted forward
      p.z -= sit * .03;
    } else if (part > 5.5) {
      // Tail lowers with rump
      p.y -= sit * .2;
      p.z += sit * .05;
    } else if (part > .5 && part < 1.5) {
      // Head rises proudly & does an adorable gentle head-tilt!
      p.y += sit * .055;
      p.z += sit * .04;
      float tilt = sin(uTime * .9 + aCoat.w * 11.) * .16 * sit;
      mat2 rt = rot(tilt);
      p.xy = rt * (p.xy - vec2(0., .5)) + vec2(0., .5);
      n.xy = rt * n.xy;
    } else {
      // Torso pitches up ~32 deg around front shoulders
      vec2 sh = vec2(.35, -.16);
      mat2 rs = rot(-sit * .56);
      p.yz = rs * (p.yz - sh) + sh;
      n.yz = rs * n.yz;
    }
  }

  // Animated 4-legged Shiba trot & bounding gallop
  if (part > 1.5 && part < 5.5) {
    bool hind = part > 3.5;
    float trot = part < 2.5 ? 0. : part < 3.5 ? .5 : part < 4.5 ? .5 : 0.;
    float gallop = part < 2.5 ? 0. : part < 3.5 ? .14 : part < 4.5 ? .52 : .64;
    float t = phase + mix(trot, gallop, run) * 6.2832;
    float swing = sin(t) * mix(.48, .92, run) * walkAmt;
    float lift = max(cos(t), 0.) * mix(.55, 1.1, run) * walkAmt;
    vec2 knee = hind ? vec2(.17, .22) : vec2(.16, -.17);
    vec2 hip = hind ? vec2(.33, .18) : vec2(.32, -.17);
    float low = smoothstep(.04, -.04, p.y - knee.x);
    mat2 rk = rot((hind ? -1. : 1.) * lift * low * .85);
    p.yz = rk * (p.yz - knee) + knee;
    n.yz = rk * n.yz;
    mat2 rh = rot(swing * smoothstep(.05, .38, data.y));
    p.yz = rh * (p.yz - hip) + hip;
    n.yz = rh * n.yz;
  } else if (part > 5.5) {
    // Enthusiastic curled Shiba tail wag!
    float wagAmp = mix(.22, .52, clamp(go + hop + sit * .4, 0., 1.));
    vec2 tailBase = vec2(0., .24);
    mat2 rw = rot(wag * wagAmp * smoothstep(.05, .8, data.y));
    p.xz = rw * (p.xz - tailBase) + tailBase;
    n.xz = rw * n.xz;
  } else if (part > .5 && part < 1.5) {
    // Cheerful head bob while trotting / looking around when idle
    float bob = sin(phase * 2.) * .045 * walkAmt;
    float look = sin(uTime * .75 + aCoat.w * 9.3) * .18 * (1. - walkAmt * .7);
    mat2 ry = rot(look * data.y);
    p.xz = ry * (p.xz - vec2(0., -.24)) + vec2(0., -.24);
    n.xz = ry * n.xz;
    p.y += bob;
  }

  // Trot bounce + excited happy hop!
  float bound = abs(sin(phase)) * run * .09 * (1. - sit) + abs(sin(phase * 2.)) * .018 * walkAmt;
  float joyHop = hop * abs(sin(uTime * 11. + aCoat.w * 6.)) * .18;
  float breathe = sin(uTime * 2.4 + aCoat.w * 8.) * .006 * (1. - walkAmt * .5);
  if (part < .5) p.x *= 1. + breathe * 4.;
  p.y += bound + joyHop;

  float c = cos(aPose.x), s = sin(aPose.x);
  vec3 wp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) * aPlace.w + aPlace.xyz;
  vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  vP = wp;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying vec3 vL; varying vec4 vCoat;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  if (!gl_FrontFacing) n = -n;
  float fur = texture2D(tNoise, vec2(vL.y * 8. + vL.x * 5., vL.z * 5.5)).a - .5;
  int coat = int(vCoat.x + .5);

  vec3 mainCol, backCol, creamCol;
  if (coat == 2) {
    // Black & Tan Shiba (Kuro-shiba): sleek charcoal-black coat, warm tan cheeks/eyebrows, cream urajiro
    mainCol = vec3(.042, .04, .046);
    backCol = vec3(.024, .022, .028);
    creamCol = mix(vec3(.34, .19, .09), vec3(.48, .42, .34), smoothstep(.42, .25, vL.y));
  } else if (coat == 3) {
    // Cream Shiba (Shiro-shiba): warm toasted ivory with biscuit ears (calibrated for HDR exposure)
    mainCol = vec3(.44, .37, .28);
    backCol = vec3(.34, .27, .19);
    creamCol = vec3(.56, .51, .43);
  } else if (coat == 4) {
    // Sesame Shiba (Goma-shiba): rich toasted russet overlaid with dark-tipped guard hairs
    mainCol = vec3(.26, .14, .065);
    backCol = vec3(.08, .055, .042);
    creamCol = vec3(.48, .42, .33);
  } else {
    // Classic Red Shiba (Aka-shiba): rich ginger-fox orange with iconic crisp cream urajiro
    mainCol = vec3(.42, .18, .055);
    backCol = vec3(.3, .115, .032);
    creamCol = vec3(.54, .48, .38);
  }

  float dorsal = smoothstep(.34, .47, vL.y) * (coat == 4 ? .85 : .45);
  vec3 col = mix(mainCol, backCol, clamp(dorsal + fur * .3, 0., 1.));
  // Apply signature Shiba Urajiro cream markings
  col = mix(col, creamCol, clamp(vData.z + fur * .16, 0., 1.));
  // Glossy black nose & expressive dark eyes
  col = mix(col, vec3(.025, .02, .022), vData.w);
  float rough = mix(.88, .22, vData.w);
  Skin s = Skin(col, rough, 0., 1., 0., 0., .08);
  return shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
}
#endif`,
    { side: DoubleSide },
  );
}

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
}

export class Shibas {
  private readonly surface: Surface;
  private readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly place: InstancedBufferAttribute;
  private readonly pose: InstancedBufferAttribute;
  private readonly coatAttr: InstancedBufferAttribute;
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
  ) {
    const flat = buildShiba(),
      g = new InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(flat.attributes)) g.setAttribute(name, attribute);
    g.setIndex(flat.index);
    this.place = new InstancedBufferAttribute(new Float32Array(maxShibas * 4), 4).setUsage(DynamicDrawUsage);
    this.pose = new InstancedBufferAttribute(new Float32Array(maxShibas * 4), 4).setUsage(DynamicDrawUsage);
    this.coatAttr = new InstancedBufferAttribute(new Float32Array(maxShibas * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute("aPlace", this.place);
    g.setAttribute("aPose", this.pose);
    g.setAttribute("aCoat", this.coatAttr);
    g.boundingSphere = everywhere;
    g.instanceCount = 0;

    this.surface = buildShibaSurface(shared);
    this.mesh = new Mesh(g, this.surface.look);
    this.mesh.userData.caster = this.surface.caster;
    this.mesh.layers.enable(1);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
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
    if (dog.speed > 0.08) dog.phase += (dog.speed / 0.92) * dt;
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
    if (dog.speed > 0.08) dog.phase += (dog.speed / 0.92) * dt;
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
    if (dt > 0) for (const w of this.wild) this.stepWild(w, player.x, player.z, dt, age);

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

    // Pack all active Shibas into one single instanced draw call!
    let count = 0;
    const write = (d: ShibaAgent) => {
      if (count >= maxShibas) return;
      const i = count++;
      this.place.setXYZW(i, d.x - ox, d.y, d.z - oz, d.scale);
      this.pose.setXYZW(i, d.yaw, d.phase, clamp(d.speed / 6.2), d.sit);
      const wagRate = 6.5 + d.excited * 9.5 + (d.curious ? 4.0 : 0) + clamp(d.speed / 6) * 3.5;
      this.coatAttr.setXYZW(i, d.coat, wagRate, d.excited, d.seed);
    };

    if (this.companion) write(this.companion);
    for (const d of this.remoteCompanions.values()) write(d);
    for (const d of this.wild) write(d);

    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    if (count > 0) {
      this.place.needsUpdate = true;
      this.pose.needsUpdate = true;
      this.coatAttr.needsUpdate = true;
    }
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.surface.look.dispose();
    this.surface.caster.dispose();
  }
}
