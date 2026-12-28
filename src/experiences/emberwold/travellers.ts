import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  type BufferGeometry,
  type Scene,
  type Vector4,
} from "three";
import { Builder, everywhere } from "./build";
import { tintOf, type Company, type Other } from "./company";
import { strangers, type FireShow } from "./fire";
import { common } from "./glsl";
import { clamp, ease, smooth } from "./noise";
import type { Fire } from "./places";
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
  ash: "#2d2f36",
  moss: "#283b2c",
  crimson: "#5c1d20",
  indigo: "#222c4d",
  ochre: "#694a22",
  bone: "#70685a",
};
const cloakPalette = cloaks.map((k) => new Color(cloakTints[k]));

type V = [number, number, number];

// Smooth oval-ring loft helper (matching creatures.ts) for organic limbs, torso, and cloak.
function loft(
  b: Builder,
  rings: [V, number, number][],
  sides: number,
  bone: (x: number, y: number, z: number, i: number, a: number) => number[],
) {
  const first = b.count,
    n = rings.length;
  rings.forEach(([c, w, h], i) => {
    const p = rings[Math.max(0, i - 1)][0],
      q = rings[Math.min(n - 1, i + 1)][0];
    const dy = q[1] - p[1],
      dz = q[2] - p[2],
      l = Math.hypot(dy, dz) || 1,
      ny = -dz / l,
      nz = dy / l;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2,
        sx = Math.sin(a) * w,
        cz = Math.cos(a) * h;
      const x = c[0] + sx,
        y = c[1] + cz * ny,
        z = c[2] + cz * nz;
      const d = bone(x, y, z, i, a);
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

// Build a dark-fantasy articulated wanderer (~1.82 m tall, facing -z).
// data.x = bone part (0 torso, 1 head/helm, 2 cloak, 3 L leg, 4 R leg, 5 L arm + torch, 6 R arm + broadsword)
// data.y = joint weight 0..1
// data.z = material (0 cloak cloth, 0.25 dark leather, 0.50 steel, 0.75 torch wood, 1.0 bone/skin)
// data.w = detail/glow accent
function buildWanderer(helmKind: number): BufferGeometry {
  const b = new Builder();

  // ---- Torso: layered medieval surcoat, dark iron cuirass, cinched leather belt, draped mantle
  loft(
    b,
    [
      [[0, 0.56, 0.015], 0.245, 0.175], // flared surcoat hem
      [[0, 0.72, 0.01], 0.21, 0.155],
      [[0, 0.88, 0.0], 0.17, 0.132], // cinched leather belt
      [[0, 1.05, -0.01], 0.19, 0.142],
      [[0, 1.24, -0.015], 0.23, 0.16], // chest cuirass
      [[0, 1.38, -0.008], 0.255, 0.165], // broad draped shoulder mantle
      [[0, 1.47, 0.0], 0.135, 0.115], // high collar
      [[0, 1.54, 0.0], 0.078, 0.078], // neck
    ],
    14,
    (_, y, z) => {
      const belt = smooth(0.83, 0.87, y) * smooth(0.95, 0.91, y);
      const mantle = smooth(1.3, 1.37, y);
      const chestPlate = smooth(1.02, 1.14, y) * smooth(1.34, 1.27, y) * smooth(0.05, -0.06, z);
      const mat = mantle > 0.45 ? 0.0 : belt > 0.4 ? 0.25 : chestPlate > 0.45 ? 0.5 : y < 0.88 ? 0.0 : 0.25;
      const shadeAcc = clamp((1 - smooth(0.56, 1.38, y)) * 0.35 + belt * 0.45);
      return [0, clamp((y - 0.85) / 0.65), mat, shadeAcc];
    },
  );

  // Layered medieval shoulder pauldrons & cloak clasp
  for (const s of [-1, 1]) {
    loft(
      b,
      [
        [[s * 0.19, 1.45, -0.005], 0.06, 0.06],
        [[s * 0.26, 1.42, -0.01], 0.115, 0.125],
        [[s * 0.31, 1.33, -0.005], 0.105, 0.112],
        [[s * 0.3, 1.24, 0.0], 0.065, 0.07],
      ],
      10,
      (_, y) => [0, 0.9, y > 1.35 ? 0.0 : 0.5, y > 1.35 ? 0.25 : 0.18],
    );
  }

  // ---- Flowing rear cloak / mantle (part 2, hangs from shoulders down back to calves)
  const cloakRows = 10,
    cloakCols = 10,
    cloakStart = b.count;
  for (let i = 0; i <= cloakRows; i++) {
    const t = i / cloakRows; // 0 at shoulders, 1 at hem
    const y = 1.45 - t * 1.24;
    const zBack = 0.095 + t * 0.2 + Math.sin(t * Math.PI) * 0.045;
    const halfSpan = 0.27 + t * 0.22;
    const wrap = 0.12 + t * 0.06;
    for (let k = 0; k <= cloakCols; k++) {
      const u = k / cloakCols,
        ang = (u - 0.5) * Math.PI * 1.22;
      const x = Math.sin(ang) * halfSpan;
      const z = zBack - (1 - Math.cos(ang)) * wrap + Math.sin(u * Math.PI * 5) * 0.02 * t;
      const fold = 0.5 + 0.5 * Math.sin(u * Math.PI * 6);
      b.vertex(x, y, z, Math.sin(ang) * 0.4, 0.1, 0.9, u, t, 2, t, 0.0, fold * 0.4 + t * 0.2);
    }
  }
  const cRow = cloakCols + 1;
  for (let i = 0; i < cloakRows; i++)
    for (let k = 0; k < cloakCols; k++) {
      const a = cloakStart + i * cRow + k;
      b.quad(a, a + cRow, a + cRow + 1, a + 1);
    }
  b.smoothFrom(cloakStart, cloakCols);

  // ---- Head & chosen headgear (part 1) — deeply shadowed face / dark iron mask
  loft(
    b,
    [
      [[0, 1.53, -0.01], 0.068, 0.07],
      [[0, 1.6, -0.025], 0.092, 0.104],
      [[0, 1.69, -0.02], 0.098, 0.112],
      [[0, 1.77, -0.01], 0.082, 0.095],
      [[0, 1.81, 0.0], 0.032, 0.036],
    ],
    12,
    (_, y, z) => {
      // Dark shadowed cowl interior / iron face mask (no bright white egg heads!)
      const mask = helmKind === 1 ? 0.5 : 0.25;
      const eyeSlit = z < -0.08 && y > 1.62 && y < 1.71 ? 0.95 : 0.55;
      return [1, 1, mask, eyeSlit];
    },
  );

  if (helmKind === 0) {
    // Deep pointed wanderer hood draped over head & shoulders
    loft(
      b,
      [
        [[0, 1.44, 0.01], 0.2, 0.175],
        [[0, 1.56, 0.015], 0.165, 0.155],
        [[0, 1.68, 0.005], 0.148, 0.158],
        [[0, 1.79, 0.035], 0.12, 0.138],
        [[0, 1.87, 0.1], 0.065, 0.072],
        [[0, 1.89, 0.17], 0.016, 0.018],
      ],
      12,
      (_, y, z) => [1, smooth(1.44, 1.64, y), 0.0, z < -0.05 ? 0.65 : 0.15],
    );
  } else if (helmKind === 1) {
    // Gothic dark-iron sallet helm with sweeping neck tail & visor crest
    loft(
      b,
      [
        [[0, 1.54, 0.08], 0.135, 0.165],
        [[0, 1.65, 0.02], 0.126, 0.152],
        [[0, 1.74, -0.02], 0.118, 0.142],
        [[0, 1.82, -0.01], 0.09, 0.11],
        [[0, 1.88, 0.01], 0.026, 0.032],
      ],
      12,
      () => [1, 1, 0.5, 0.2],
    );
    b.tube(
      [
        [0, 1.67, -0.158],
        [0, 1.76, -0.128],
        [0, 1.87, -0.02],
        [0, 1.83, 0.095],
      ],
      (t) => 0.024 * (1 - Math.abs(t - 0.45) * 0.6),
      6,
      { data: [1, 1, 0.5, 0.45] },
    );
  } else if (helmKind === 2) {
    // Dark iron helm & hood crowned with weathered dark stag antlers
    loft(
      b,
      [
        [[0, 1.54, 0.0], 0.112, 0.12],
        [[0, 1.68, -0.015], 0.114, 0.128],
        [[0, 1.79, 0.0], 0.092, 0.102],
        [[0, 1.84, 0.01], 0.03, 0.032],
      ],
      12,
      () => [1, 1, 0.5, 0.22],
    );
    for (const s of [-1, 1]) {
      const beam: V[] = [
        [s * 0.055, 1.77, -0.01],
        [s * 0.14, 1.88, 0.01],
        [s * 0.25, 1.99, 0.04],
        [s * 0.32, 2.11, -0.01],
        [s * 0.28, 2.21, -0.07],
      ];
      b.tube(beam, (t) => 0.02 * (1 - t * 0.65), 6, { data: [1, 1, 1.0, 0.15] });
      b.tube(
        [beam[1], [s * 0.16, 1.98, -0.12], [s * 0.15, 2.07, -0.17]],
        (t) => 0.013 * (1 - t * 0.7),
        5,
        { data: [1, 1, 1.0, 0.2] },
      );
      b.tube(
        [beam[2], [s * 0.34, 2.09, 0.09], [s * 0.39, 2.18, 0.11]],
        (t) => 0.012 * (1 - t * 0.72),
        5,
        { data: [1, 1, 1.0, 0.2] },
      );
    }
  } else {
    // High wind-swept traveler cowl-scarf wrapping chin & collar with trailing tail
    loft(
      b,
      [
        [[0, 1.44, 0.0], 0.195, 0.175],
        [[0, 1.54, -0.01], 0.155, 0.145],
        [[0, 1.63, -0.02], 0.128, 0.128],
        [[0, 1.69, -0.02], 0.106, 0.112],
      ],
      12,
      () => [1, 0.75, 0.0, 0.2],
    );
    // Dark windswept cap/hair crown
    loft(
      b,
      [
        [[0, 1.69, -0.01], 0.102, 0.115],
        [[0, 1.78, 0.0], 0.094, 0.106],
        [[0, 1.83, 0.01], 0.036, 0.04],
      ],
      10,
      () => [1, 1, 0.25, 0.65],
    );
    b.tube(
      [
        [0.09, 1.52, 0.07],
        [0.14, 1.38, 0.21],
        [0.17, 1.2, 0.34],
        [0.19, 1.02, 0.45],
      ],
      (t) => 0.056 * (1 - t * 0.35),
      6,
      { data: [2, 0.85, 0.0, 0.2] },
    );
  }

  // ---- Articulated Legs & Boots (part 3 = left, part 4 = right)
  for (const [part, sx] of [
    [3, -0.11],
    [4, 0.11],
  ]) {
    loft(
      b,
      [
        [[sx * 0.9, 0.92, 0.0], 0.096, 0.098], // hip
        [[sx, 0.72, -0.01], 0.084, 0.088], // thigh
        [[sx, 0.49, -0.02], 0.068, 0.072], // knee
        [[sx, 0.3, 0.005], 0.06, 0.066], // calf
        [[sx, 0.12, 0.0], 0.054, 0.06], // ankle
        [[sx, 0.04, -0.045], 0.058, 0.09], // boot
        [[sx, 0.0, -0.055], 0.058, 0.096], // sole
      ],
      10,
      (_, y) => [part, clamp((0.92 - y) / 0.92), 0.25, y < 0.42 ? 0.55 : 0.25],
    );
  }

  // ---- Left Arm + Burning Torch (part 5)
  b.tube(
    [
      [-0.24, 1.38, -0.01],
      [-0.3, 1.19, -0.12],
      [-0.33, 1.11, -0.26],
      [-0.34, 1.12, -0.36],
    ],
    (t) => 0.072 - t * 0.022,
    8,
    { data: [5, 0.55, 0.25, 0.35] },
  );
  // Wooden torch handle held in left hand, rising to (-0.34, 1.50, -0.40)
  b.tube(
    [
      [-0.34, 0.92, -0.34],
      [-0.34, 1.16, -0.37],
      [-0.34, 1.44, -0.4],
    ],
    (t) => 0.02 + t * 0.013,
    8,
    { data: [5, 1.0, 0.75, 0.0] },
  );
  // Charred ember head at torch tip
  b.tube(
    [
      [-0.34, 1.4, -0.396],
      [-0.34, 1.47, -0.402],
      [-0.34, 1.54, -0.408],
      [-0.34, 1.57, -0.41],
    ],
    (t) => (t > 0.85 ? 0.012 : 0.036 + Math.sin(t * Math.PI) * 0.022),
    10,
    { data: [5, 1.0, 0.75, 1.0] },
  );

  // ---- Right Arm + Heavy Dark-Fantasy Broadsword (part 6)
  b.tube(
    [
      [0.24, 1.38, -0.01],
      [0.3, 1.17, -0.07],
      [0.32, 1.0, -0.18],
      [0.33, 0.98, -0.27],
    ],
    (t) => 0.072 - t * 0.022,
    8,
    { data: [6, 0.55, 0.25, 0.35] },
  );
  // Pommel & leather grip
  b.tube(
    [
      [0.33, 0.92, -0.14],
      [0.33, 0.98, -0.28],
      [0.33, 1.03, -0.38],
    ],
    (t) => (t < 0.15 ? 0.03 : 0.018),
    6,
    { data: [6, 1.0, 0.25, 0.2] },
  );
  // Iron crossguard
  b.tube(
    [
      [0.2, 1.02, -0.39],
      [0.33, 1.03, -0.38],
      [0.46, 1.04, -0.39],
    ],
    (t) => 0.014 + (1 - Math.abs(t - 0.5) * 2) * 0.012,
    6,
    { data: [6, 1.0, 0.5, 0.35] },
  );
  // Heavy broadsword blade (wide fuller steel tapering to point)
  loft(
    b,
    [
      [[0.33, 1.03, -0.39], 0.044, 0.012],
      [[0.335, 1.16, -0.64], 0.048, 0.011],
      [[0.34, 1.3, -0.92], 0.042, 0.01],
      [[0.345, 1.42, -1.16], 0.028, 0.008],
      [[0.35, 1.49, -1.3], 0.004, 0.003],
    ],
    6,
    () => [6, 1.0, 0.5, 0.65],
  );

  return b.geometry();
}

// Where somebody's torch burns, from where they stand and look (matching left hand + hail raise).
export function torchOf(o: { x: number; y: number; z: number; yaw: number }, low = false, hail = 0) {
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  return [
    o.x - s * 0.4 - c * 0.34,
    o.y + (low ? 0.68 : 1.54) + hail * 0.34,
    o.z - c * 0.4 + s * 0.34,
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

interface Bucket {
  mesh: Mesh<InstancedBufferGeometry>;
  place: InstancedBufferAttribute;
  pose: InstancedBufferAttribute;
  style: InstancedBufferAttribute;
  count: number;
}

interface WalkAnim {
  far: number;
  side: number;
  struck: boolean;
  phase: number;
  speed: number;
  strikeT: number;
  hail: number;
  swim: number;
}

// 3-Tier GPU Crowd LOD renderer:
//   Tier 1 (nearest 32, <130 m): articulated 3D animated wanderers (4 headgear variants, 6 cloak dyes,
//     walk/run/swim/strike/hail GPU skeletal shader, flowing cloaks, shadow casting, torches & footprints).
//   Tier 2 (up to 1,024, 110–1,350 m): 1 GPU instanced draw evaluating Wire v2 arc knots in the vertex shader.
//   Tier 3 (10,000+ horizon): 256 GPU-synthesized rising embers sampled from the 32x32 ember field.
export class Travellers {
  private readonly look: Surface;
  private readonly buckets: Bucket[] = [];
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
  ) {
    // ---- Tier 1: articulated 3D wanderer material shared across all 4 headgear meshes
    this.look = surface(
      shared,
      /* glsl */ `
attribute vec4 aPlace; // x, y, z, yaw
attribute vec4 aPose;  // stridePhase, speedNorm (0..1), strikeT (0..1), hailRaise (0..1)
attribute vec4 aStyle; // cloakIdx, swimAmt (0..1), echoAmt (0..1), seed
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vStyle;
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec3 p = position, n = normal;
  float part = data.x;
  float phase = aPose.x * 6.2832;
  float spd = aPose.y;
  float run = smoothstep(.42, .95, spd);
  float walkAmt = clamp(spd * 3.4, 0., 1.);
  float strike = aPose.z;
  float hail = aPose.w;
  float swim = aStyle.y;
  float seed = aStyle.w;

  // Natural stride bob, lean, and subtle idle breathing
  float bob = abs(sin(phase)) * mix(.032, .078, run) * walkAmt * (1. - swim);
  float lean = mix(.04, .21, run) * walkAmt + swim * .45;
  float twist = sin(phase) * mix(.055, .13, run) * walkAmt;
  float breathe = sin(uTime * 1.85 + seed * 6.28) * .009 * (1. - walkAmt * .6);

  if (part > 2.5 && part < 4.5) {
    // Articulated legs: hip swing + natural knee bend on lift
    bool rightLeg = part > 3.5;
    float t = phase + (rightLeg ? 3.14159 : 0.);
    float swing = sin(t) * mix(.44, .88, run) * walkAmt + swim * sin(t) * .45;
    float lift = max(cos(t), 0.) * mix(.55, 1.15, run) * walkAmt + swim * max(cos(t), 0.) * .5;
    vec2 hip = vec2(.91, 0.);
    vec2 knee = vec2(.49, -.02);
    float belowKnee = smoothstep(.05, -.05, p.y - knee.x);
    mat2 rk = rot(-lift * belowKnee);
    p.yz = rk * (p.yz - knee) + knee;
    n.yz = rk * n.yz;
    float legW = smoothstep(.04, .28, data.y);
    mat2 rh = rot(swing * legW);
    p.yz = rh * (p.yz - hip) + hip;
    n.yz = rh * n.yz;
    p.y += bob * .35;
  } else if (part > 4.5 && part < 5.5) {
    // Left arm + torch: steady counter-sway + dramatic overhead hail lift
    vec2 sh = vec2(1.38, -.01);
    float armSwing = -sin(phase) * mix(.09, .18, run) * walkAmt;
    float raise = hail * .72 - swim * .42;
    mat2 ra = rot((armSwing + raise) * smoothstep(.1, .7, data.y));
    p.yz = ra * (p.yz - sh) + sh;
    n.yz = ra * n.yz;
    p.y += bob + breathe + hail * .06;
  } else if (part > 5.5) {
    // Right arm + broadsword: stride counter-swing + heavy sweeping slash
    vec2 sh = vec2(1.38, -.01);
    float armSwing = sin(phase) * mix(.26, .52, run) * walkAmt;
    // Strike curve: quick windup back, powerful cleave forward-down, recover
    float sPitch = strike > .001
      ? (strike < .28 ? mix(0., 1.25, strike / .28) : mix(1.25, -1.05, smoothstep(.28, .72, strike)) * (1. - smoothstep(.78, 1., strike)))
      : 0.;
    float sYaw = strike > .001 ? sin(strike * 3.14159) * .58 : 0.;
    float w = smoothstep(.08, .65, data.y);
    mat2 rp = rot((armSwing + sPitch - swim * .35) * w);
    p.yz = rp * (p.yz - sh) + sh;
    n.yz = rp * n.yz;
    if (abs(sYaw) > .001) {
      mat2 ry = rot(sYaw * w);
      p.xz = ry * (p.xz - vec2(.24, -.01)) + vec2(.24, -.01);
      n.xz = ry * n.xz;
    }
    p.y += bob + breathe;
  } else if (part > 1.5 && part < 2.5) {
    // Flowing cloak: streams behind with movement + wind gusts + stride wave
    float w = data.y;
    float gust = sin(uTime * (2.6 + spd * 3.8) - w * 4.2 + p.x * 5. + seed * 11.) * (.03 + .065 * spd);
    float billow = w * w * (.1 + .42 * spd + .18 * run);
    p.z += billow + gust * w;
    p.x += sin(uTime * 2.1 + w * 3.5 + seed * 7.) * .035 * w + twist * .12 * w;
    p.y += w * w * (.05 + .18 * spd) + bob * (1. - w * .5);
  } else {
    // Torso (0) & Head/Headgear (1): breathing, torso twist, gentle forward lean
    if (part < .5) p.xz *= 1. + breathe * 1.4;
    vec2 waist = vec2(.92, 0.);
    mat2 rl = rot(-lean * (part > .5 ? .55 : 1.));
    p.yz = rl * (p.yz - waist) + waist;
    n.yz = rl * n.yz;
    mat2 rt = rot(twist * (part > .5 ? .35 : 1.));
    p.xz = rt * p.xz;
    n.xz = rt * n.xz;
    p.y += bob + breathe;
  }

  // Lower body slightly when treading water
  p.y -= swim * .55;

  float c = cos(aPlace.w), s = sin(aPlace.w);
  vec3 wp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c) + aPlace.xyz;
  vN = vec3(n.x * c + n.z * s, n.y, -n.x * s + n.z * c);
  vP = wp;
  vUv = uv;
  vData = data;
  vStyle = aStyle;
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
}`,
      cloakPaletteGlsl +
        /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vStyle;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  if (!gl_FrontFacing) n = -n;
  float weave = texture2D(tNoise, vUv * 7.5 + vP.xz * .3).a - .5;
  int cloakIdx = int(vStyle.x + .5);
  float echoAmt = vStyle.z;
  float mat = vData.z;
  float acc = vData.w;

  vec3 col;
  float rough = .88;
  float metal = 0.;
  vec3 emissive = vec3(0.);

  if (mat < .15) {
    // Rich weathered medieval woven cloth (linear HDR scale matching Emberwold)
    float grain = texture2D(tNoise, vUv * 22. + vP.xz * 1.4).r - .5;
    col = cloakPalette(cloakIdx) * (.72 + weave * .24 + grain * .18 - acc * .32);
    rough = .94;
  } else if (mat < .38) {
    // Dark oiled leather / shadowed hood interior / boots / gauntlets
    col = vec3(.065, .05, .042) * (.85 + weave * .28 - acc * .42);
    rough = .82;
  } else if (mat < .62) {
    // Forged weathered dark iron & broadsword steel
    col = mix(vec3(.095, .10, .115), vec3(.24, .25, .28), acc) * (.88 + weave * .22);
    rough = mix(.54, .34, acc);
    metal = .72;
  } else if (mat < .88) {
    // Wooden torch handle & glowing charred head
    vec3 wood = skin(vUv, BARK).rgb;
    col = mix(wood * vec3(.75, .6, .48), wood * vec3(.38, .3, .24) + vec3(.01, .006, .004), acc);
    rough = .86;
    emissive = vec3(1., .48, .18) * acc * acc * 2.2;
  } else {
    // Weathered organic bone / stag antlers (matching deer antlers in creatures.ts)
    col = vec3(.28, .22, .15) * (.85 + weave * .24 - acc * .25);
    rough = .86;
  }

  // Quiet-land echoes appear as pale silvery-blue phantom wanderers
  if (echoAmt > .5) {
    float rim = pow(1. - max(dot(n, v), 0.), 2.2);
    col = mix(col, vec3(.68, .76, .92), .72);
    emissive += vec3(.32, .44, .68) * (.35 + rim * 1.4);
  }

  Skin s = Skin(col, rough, metal, 1., 0., 0., .06);
  vec3 lit = shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
  return lit + emissive;
}
#endif`,
      { side: DoubleSide },
    );

    for (let h = 0; h < helms.length; h++) {
      const flat = buildWanderer(h),
        g = new InstancedBufferGeometry();
      for (const [name, attribute] of Object.entries(flat.attributes)) g.setAttribute(name, attribute);
      g.setIndex(flat.index);
      const place = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
      const pose = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
      const style = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
      g.setAttribute("aPlace", place);
      g.setAttribute("aPose", pose);
      g.setAttribute("aStyle", style);
      g.boundingSphere = everywhere;
      g.instanceCount = 0;
      const mesh = new Mesh(g, this.look.look);
      mesh.userData.caster = this.look.caster;
      mesh.layers.enable(1);
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
      this.buckets.push({ mesh, place, pose, style, count: 0 });
    }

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
    for (const bucket of this.buckets) bucket.count = 0;
    let totalBody = 0;

    for (const { o, d } of near) {
      const w = this.stepAnim(o, dt, nowMs);
      const tint = o.echo ? echoColours[o.flame % echoColours.length] : colours[o.flame % colours.length],
        out = !o.echo && !!(o.state & bits.out),
        low = !!(o.state & bits.swim),
        [x, y, z] = torchOf(o, low, w.hail),
        flicker = 0.88 + 0.12 * Math.sin(time * 11 + o.id * 2.7) * Math.sin(time * 7.3 + o.id),
        tier1Fade = o.echo ? 1 - smooth(80, 102, d) : 1 - smooth(110, 130, d),
        level = o.lit * (out ? 0.16 : 1) * flicker * (o.echo ? 0.55 : 1) * tier1Fade,
        bob = Math.abs(Math.sin(w.phase * Math.PI * 2)) * 0.04 * clamp(w.speed / 4) * (1 - w.swim);

      if (d < (o.echo ? 100 : 130) && totalBody < most && o.lit > 0.35 && tier1Fade > 0.12) {
        const helmIdx = (o.look?.helm ?? 0) % helms.length;
        const cloakIdx = (o.look?.cloak ?? 0) % cloaks.length;
        const bucket = this.buckets[helmIdx];
        if (bucket.count < most) {
          const i = bucket.count++;
          totalBody++;
          bucket.place.setXYZW(i, o.x - ox, o.y, o.z - oz, o.yaw);
          bucket.pose.setXYZW(i, w.phase, clamp(w.speed / 7.5), w.strikeT, w.hail);
          bucket.style.setXYZW(i, cloakIdx, w.swim, o.echo ? 1 : 0, (o.id * 0.6180339887) % 1);
        }
      }
      if (d < 130 && !o.echo) {
        fires.push({
          x,
          y: y + bob,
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
          y: y + 0.12 + bob,
          z,
          size: o.echo ? 0.28 : 0.34,
          colour: tint,
          level: level * (0.32 + 0.68 * night) * (0.35 + 0.65 * smooth(6, 60, d)) * 1.15,
        });
      }
      if (dt && !o.echo) this.trace(o, w, d, dt, tint, out, show, thin);
    }

    for (const id of this.walked.keys()) if (!company?.others.has(id)) this.walked.delete(id);
    for (const bucket of this.buckets) {
      bucket.mesh.geometry.instanceCount = bucket.count;
      bucket.mesh.visible = bucket.count > 0;
      if (bucket.count > 0) {
        bucket.place.needsUpdate = true;
        bucket.pose.needsUpdate = true;
        bucket.style.needsUpdate = true;
      }
    }
  }

  private stepAnim(o: Other, dt: number, nowMs: number): WalkAnim {
    let w = this.walked.get(o.id);
    if (!w) {
      w = { far: 0, side: 1, struck: false, phase: (o.id * 0.37) % 1, speed: o.speed, strikeT: 0, hail: 0, swim: 0 };
      this.walked.set(o.id, w);
    }
    if (dt > 0) {
      w.speed = ease(w.speed, o.speed, 10, dt);
      const swimming = !!(o.state & bits.swim);
      w.swim = ease(w.swim, swimming ? 1 : 0, 8, dt);
      if (swimming) w.phase += (0.85 + w.speed * 0.28) * dt;
      else if (w.speed > 0.08) w.phase += (w.speed / (1.42 + 0.12 * w.speed)) * dt;
      const struck = !!(o.state & bits.strike);
      if (struck && !w.struck && w.strikeT <= 0.01) w.strikeT = 0.01;
      if (w.strikeT > 0) {
        w.strikeT += dt / 0.48;
        if (w.strikeT >= 1) w.strikeT = 0;
      }
      const hailing = nowMs - (o.hailAt ?? -9e9) < 1600;
      w.hail = ease(w.hail, hailing ? 1 : 0, 7, dt);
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
    for (const bucket of this.buckets) {
      this.scene.remove(bucket.mesh);
      bucket.mesh.geometry.dispose();
    }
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
