import {
  add,
  beyond,
  blend,
  bound,
  carve,
  cast,
  chain,
  clamp,
  cross,
  curve,
  dot,
  egg,
  grow,
  join,
  limb,
  mirror,
  mix,
  mix3,
  noise,
  reduce,
  sheet,
  smooth,
  soften,
  sub,
  tube,
  unit,
  within,
  type Field,
  type Mesh,
  type V,
} from "./clay";
import { closest, only, type Piece } from "./bind";
import { shiba as rig, shibaEye, shibaHead, shibaHeadSize } from "../../src/experiences/emberwold/rig";

// Materials, as the shader in shiba.ts knows them.
const fur = 0,
  eye = 0.2,
  leather = 0.4,
  mouth = 0.6,
  claw = 0.8;

// The head is sculpted around the point between the eyes, facing -z.
const onHead = (p: V): V => sub(p, shibaHead).map((v) => v / shibaHeadSize) as V;
const setHead = (p: V): V => add(shibaHead, p, shibaHeadSize);
const ofHead =
  (f: Field): Field =>
  (x, y, z) =>
    f(x / shibaHeadSize, (y - shibaHead[1]) / shibaHeadSize, (z - shibaHead[2]) / shibaHeadSize) * shibaHeadSize;
const seat = (m: Mesh): Mesh => ({ index: m.index, v: m.v.map((v) => ({ ...v, p: setHead(v.p) })) });

// ---- the body under the coat, a shiba 44 cm at the shoulder and barely longer

const barrel = blend(
  0.05,
  egg([0, 0.33, -0.09], [0.08, 0.106, 0.15]),
  egg([0, 0.31, -0.165], [0.074, 0.096, 0.08]),
  egg([0, 0.337, 0.06], [0.071, 0.08, 0.13]),
  egg([0, 0.343, 0.16], [0.074, 0.078, 0.082]),
);
const shoulders = mirror(egg([0.05, 0.315, -0.145], [0.044, 0.09, 0.064], [0.35, 0, 0.08]));
// The neck is as thick as the head, so that one flows into the other.
const mane = blend(
  0.05,
  limb([0, 0.365, -0.15], [0, 0.474, -0.238], 0.098, 0.077),
  egg([0, 0.355, -0.22], [0.077, 0.1, 0.058], [-0.35, 0, 0]),
  egg([0, 0.425, -0.268], [0.073, 0.066, 0.054], [-0.2, 0, 0]),
  mirror(egg([0.028, 0.445, -0.23], [0.045, 0.07, 0.058])),
);

const skull = blend(
  0.028,
  egg([0, 0.007, 0.006], [0.065, 0.045, 0.066]),
  // A broad flat brow with a shallow furrow down the middle.
  mirror(egg([0.025, 0.016, -0.03], [0.031, 0.0235, 0.028])),
  // Full round cheeks, widest below the eyes.
  mirror(egg([0.043, -0.025, -0.004], [0.032, 0.035, 0.042], [0, 0.35, 0.1])),
  mirror(egg([0.05, -0.026, 0.024], [0.025, 0.038, 0.036], [0, 0.2, 0.12])),
);
const snout = blend(
  0.016,
  // The straight bridge, then the soft lips on either side of it.
  chain(
    [
      [0, -0.013, -0.048],
      [0, -0.022, -0.083],
      [0, -0.0285, -0.1087],
    ],
    [0.0245, 0.0188, 0.0152],
    0.012,
  ),
  mirror(
    chain(
      [
        [0.0135, -0.031, -0.048],
        [0.0112, -0.0345, -0.0811],
        [0.0086, -0.0352, -0.106],
      ],
      [0.0255, 0.0203, 0.0154],
      0.012,
    ),
  ),
);
// The lids sit in a slight hollow under the brow.
const sockets = mirror(egg(add(shibaEye.at, shibaEye.out, 0.0085), [0.012, 0.0085, 0.0085], [0, -0.65, 0.2]));
const head = carve(0.012, blend(0.022, skull, snout), sockets);

// Thick, small, round-tipped ears, set wide and tipped forward. Each is a
// rounded triangle, bent into a cup that opens to the front.
const earOut = unit([0.36, 0.17, -0.92]),
  earUp = unit(add([0.2, 0.96, -0.16], earOut, -dot([0.2, 0.96, -0.16], earOut))),
  earAcross = unit(cross(earOut, earUp).map((v, _, a) => (a[0] < 0 ? -v : v)) as V),
  earAt: V = [0.0525, 0.038, 0.004];
const earShape: [number, number][] = [
  [-0.0225, 0.002],
  [0.0215, -0.026],
  [0.0055, 0.044],
];
function onEar([x, y, z]: V) {
  const d = sub([Math.abs(x), y, z], earAt);
  return { u: dot(d, earAcross), v: dot(d, earUp), w: dot(d, earOut) };
}
function triangle(u: number, v: number) {
  let far = 1e9,
    side = -1e9;
  earShape.forEach(([ax, ay], i) => {
    const [bx, by] = earShape[(i + 1) % 3],
      ex = bx - ax,
      ey = by - ay,
      px = u - ax,
      py = v - ay,
      t = clamp((px * ex + py * ey) / (ex * ex + ey * ey));
    far = Math.min(far, Math.hypot(px - ex * t, py - ey * t));
    side = Math.max(side, (px * ey - py * ex) / Math.hypot(ex, ey));
  });
  return side > 0 ? far : -far;
}
const cup = (u: number, v: number) => {
  const deep = mix(0.017, 0.004, clamp((v + 0.02) / 0.085)),
    wide = mix(0.027, 0.0115, clamp((v + 0.015) / 0.08)),
    k = (u - mix(0, 0.0085, clamp(v / 0.05))) / wide;
  return -deep * Math.max(0, 1 - k * k);
};
function ear(x: number, y: number, z: number) {
  const { u, v, w } = onEar([x, y, z]),
    rim = triangle(u, v) - 0.0106,
    thick = mix(0.0062, 0.0038, clamp(v / 0.05)),
    a = rim + thick,
    b = Math.abs(w - cup(u, v)) * 0.86;
  return (a > 0 ? Math.hypot(a, b) : b) - thick;
}

const foreleg = (s: number) =>
  blend(
    0.022,
    chain(
      [
        [s * 0.052, 0.31, -0.155],
        [s * 0.063, 0.205, -0.12],
        [s * 0.063, 0.135, -0.126],
        [s * 0.063, 0.07, -0.132],
        [s * 0.064, 0.036, -0.14],
      ],
      [0.047, 0.0335, 0.0245, 0.0218, 0.0208],
      0.02,
    ),
    paw(s * 0.065, -0.156, 0.029),
  );
// Round and compact, with arched toes held close together like a cat's.
function paw(x: number, z: number, wide: number): Field {
  const toes = [-1.5, -0.5, 0.5, 1.5].map((k) =>
    egg(
      [x + k * wide * 0.44, 0.0175, z - 0.01 - (Math.abs(k) < 1 ? 0.0075 : 0)],
      [wide * 0.32, 0.0175, 0.0185],
    ),
  );
  return blend(0.0065, egg([x, 0.024, z + 0.006], [wide * 0.92, 0.0235, 0.029]), ...toes);
}
const hindleg = (s: number) =>
  blend(
    0.028,
    egg([s * 0.047, 0.308, 0.155], [0.044, 0.1, 0.08], [-0.28, 0, s * 0.06]),
    // The breeches, full behind the thigh.
    egg([s * 0.045, 0.285, 0.198], [0.036, 0.068, 0.04], [0.25, 0, 0]),
    chain(
      [
        [s * 0.058, 0.265, 0.135],
        [s * 0.07, 0.212, 0.124],
        [s * 0.068, 0.158, 0.172],
        [s * 0.066, 0.115, 0.208],
        [s * 0.066, 0.07, 0.203],
        [s * 0.066, 0.036, 0.19],
      ],
      [0.054, 0.042, 0.031, 0.0222, 0.0195, 0.0198],
      0.02,
    ),
    // The point of the hock.
    egg([s * 0.066, 0.122, 0.222], [0.0128, 0.0205, 0.013]),
    paw(s * 0.066, 0.174, 0.0275),
  );

// One tight turn that rests over the back.
const tailMiddle: V = [0, 0.476, 0.163],
  tailEnd: V = [0.031, 0.463, 0.14];
const tailPath = curve(
  [
    [0, 0.365, 0.166],
    [0, 0.424, 0.212],
    [0, 0.473, 0.22],
    [0.004, 0.52, 0.187],
    [0.01, 0.528, 0.148],
    [0.018, 0.502, 0.114],
    [0.026, 0.471, 0.119],
    tailEnd,
  ],
  18,
);
const tail = chain(
  tailPath,
  tailPath.map((_, i) => {
    const t = i / (tailPath.length - 1);
    return mix(0.034, 0.038, smooth(0, 0.35, t)) * mix(1, 0.48, smooth(0.55, 1, t));
  }),
  0.012,
);

const legs = [-1, 1].flatMap((s) => [
  bound([s * 0.06, 0.17, -0.14], 0.2, foreleg(s)),
  bound([s * 0.06, 0.2, 0.16], 0.24, hindleg(s)),
]);
const curl = bound([0, 0.455, 0.17], 0.16, tail),
  face = bound(add(shibaHead, [0, -0.01, -0.03]), 0.15, ofHead(head)),
  ears = bound(add(shibaHead, [0, 0.055, 0]), 0.125, ofHead(ear));
const trunk = blend(0.045, barrel, shoulders, mane);
const torso: Field = (x, y, z) => {
  let d = trunk(x, y, z);
  for (const l of legs) d = soften(d, l(x, y, z), 0.032);
  d = soften(d, face(x, y, z), 0.034);
  return soften(d, ears(x, y, z), 0.012);
};
// The tail joins the rump, and nothing else that it passes over.
const whole: Field = (x, y, z) =>
  soften(torso(x, y, z), curl(x, y, z), mix(0.003, 0.03, smooth(0.165, 0.2, z) * smooth(0.48, 0.44, y)));
// Soft clumps, broad where the coat is long.
const shaggy: Field = (x, y, z) => {
  const long = length([x, y, z]),
    n = noise(x * 40, y * 26, z * 30) * 0.7 + noise(x * 84, y * 50, z * 60) * 0.3;
  return n * 0.0032 * smooth(0.3, 0.9, long);
};

// How long the coat is, from the velvet of the face to the plume of the tail.
function length(p: V) {
  const [x, y, z] = p,
    [, hy, hz] = onHead(p),
    ax = Math.abs(x);
  const inHead = smooth(-0.095, -0.06, hy) * smooth(0.075, 0.03, hz),
    ruff = smooth(0.15, 0.06, Math.hypot(x * 0.7, y - 0.42, z + 0.215)),
    breech = smooth(0.17, 0.26, y) * smooth(0.15, 0.22, z),
    low = smooth(0.23, 0.12, y);
  let l = 0.52 + ruff * 0.3 + breech * 0.36;
  l = mix(l, 0.17, low);
  if (y < 0.06) l = Math.min(l, 0.12);
  // Short on the brow and muzzle, and deep on the cheeks.
  const cheek = smooth(0.036, 0.074, ax) * smooth(0.012, -0.02, hy) * smooth(-0.05, -0.004, hz),
    crown = smooth(-0.045, 0.03, hz) * 0.16;
  l = mix(l, mix(0.13 + crown, 0.6, cheek), inHead);
  l = mix(l, 0.09, onlyEar(p));
  return clamp(mix(l * 0.74, 1, onTail(p)));
}
const onlyEar = (p: V) => {
  const h = onHead(p);
  if (h[1] < 0.02 || h[2] > 0.05) return 0;
  return smooth(0.004, 0.018, onEar(h).v - 0.4 * Math.max(0, -onEar(h).u)) * smooth(0.012, 0.004, ear(...h));
};
const onTail = (p: V) => (p[2] > 0.08 && p[1] > 0.38 ? smooth(0.016, -0.006, tail(...p) - torso(...p)) : 0);

// Which way the hair lies.
function lie(p: V, n: V): V {
  const [x, y, z] = p,
    h = onHead(p);
  let d: V = [x * 1.2, -0.42, 1];
  if (onTail(p) > 0.4) {
    // Along the tail and out from it.
    let best = 9;
    tailPath.slice(1).forEach((q, i) => {
      const a = tailPath[i],
        l = Math.hypot(...sub(p, mix3(a, q, 0.5)));
      if (l < best) {
        best = l;
        d = add(unit(sub(q, a)), unit([0, p[1] - tailMiddle[1], p[2] - tailMiddle[2]]), 0.9);
      }
    });
  } else {
    if (z < -0.13) d = mix3(d, [x * 2.2, -0.95, 0.42 + (y - 0.35) * 2], smooth(-0.13, -0.18, z));
    d = mix3(d, [0, -1, 0.25], smooth(0.27, 0.2, y));
    // Back from the nose over the brow, and out over the cheeks.
    const over: V = onlyEar(p) > 0.5 ? earUp.map((v, k) => (k ? v : v * Math.sign(x))) as V : unit([x * 4.2, h[1] * 0.9 + 0.012, h[2] + 0.16]);
    d = mix3(d, over, smooth(-0.1, -0.05, h[1]) * smooth(0.09, 0.03, h[2]));
  }
  return unit(add(d, n, -dot(d, n)));
}

// The cream markings every shiba wears, called urajiro.
function cream(p: V, n: V) {
  const [x, y, z] = p,
    ax = Math.abs(x),
    [, hy, hz] = onHead(p),
    wisp = noise(x * 55, y * 55, z * 55) * 0.012 + noise(x * 120, y * 120, z * 120) * 0.006,
    q = y + wisp;
  // Keep the belly between the forelegs. Across the outer shoulders it
  // would read as a second pale band underneath the point of the bib.
  const belly =
      smooth(0.3, 0.225, q) *
      smooth(0.35, -0.5, n[1]) *
      smooth(0.19, 0.22, y) *
      mix(1, smooth(0.059, 0.012, ax + wisp), smooth(-0.065, -0.135, z)),
    // A continuous bib from the jaw down to a point between the forelegs.
    width = 0.014 + 0.046 * smooth(0.215, 0.392, q) + 0.01 * smooth(0.41, 0.48, q),
    chest =
      smooth(-0.153, -0.217, z + wisp + ax * 0.32) *
      smooth(width + 0.025, width - 0.023, ax + wisp) *
      smooth(0.195, 0.252, q) *
      smooth(0.488, 0.451, q);
  // The red runs down the bridge of the nose, and everything beside it is pale.
  const bridge = mix(0.008, 0.0225, smooth(-0.112, -0.054, hz)),
    muzzle =
      Math.max(smooth(bridge - 0.004, bridge + 0.008, ax + wisp * 0.3), smooth(-0.036, -0.042, hy)) *
      smooth(-0.044, -0.056, hz) *
      smooth(-0.004, -0.024, hy + wisp * 0.4),
    cheeks =
      smooth(-0.006, -0.034, hy - (ax - 0.04) * 0.1 + wisp * 0.6) *
      smooth(0.04, -0.004, hz + wisp) *
      smooth(-0.098, -0.066, hy + wisp) *
      smooth(0.012, 0.024, ax),
    jaw = smooth(-0.048, -0.056, hy) * smooth(0.02, -0.01, hz) * smooth(-0.1, -0.07, hy + wisp);
  const inner = smooth(0.1, 0.6, -Math.sign(x) * n[0]) * smooth(0.27, 0.2, y),
    socks = smooth(0.075, 0.025, q) * 0.9,
    shank = smooth(0.26, 0.19, y) * smooth(0.2, 0.7, z > 0 ? -n[2] * 0.6 : n[2]) * 0.4,
    breech =
      smooth(0.165, 0.24, z + wisp) * smooth(0.385, 0.33, q) * smooth(0.13, 0.19, y) * smooth(0.15, 0.7, n[2]),
    on = onTail(p),
    // Pale where the underside of the tail turns outward over the curl.
    out = unit([0, y - tailMiddle[1], z - tailMiddle[2]]),
    plume = on * smooth(-0.3, 0.95, n[1] * out[1] + n[2] * out[2] + wisp * 14) * smooth(0.41, 0.5, y) * 0.85;
  return clamp(
    Math.max((1 - on) * Math.max(belly, chest, cheeks, muzzle, jaw, inner, socks, shank, breech), plume),
  );
}
// Where a black shiba is tan: cheeks and lower legs. The shader adds the brows.
function tan(p: V, n: V) {
  const [x, y, z] = p,
    ax = Math.abs(x),
    [, hy, hz] = onHead(p),
    wisp = noise(x * 60, y * 60, z * 60) * 0.012,
    cheek =
      smooth(0.009, -0.018, hy - (ax - 0.04) * 0.3 + wisp) *
      smooth(0.061, 0.012, hz) *
      smooth(-0.13, -0.07, hy) *
      smooth(0.014, 0.036, ax),
    ruff =
      smooth(-0.146, -0.234, z + ax * 0.28 + wisp) *
      smooth(0.235, 0.39, y) *
      smooth(0.5, 0.46, y) *
      smooth(0.1, 0.069, ax + wisp),
    leg = smooth(0.256, 0.145, y + wisp * 2 + (z > 0 ? n[2] * 0.03 : -n[2] * 0.02));
  return clamp(Math.max(cheek, ruff, leg));
}
// The bare hollow of the ear, inside its furry rim.
function hollow(p: V, n: V) {
  const h = onHead(p);
  if (h[1] < 0.01 || h[2] > 0.05 || ear(...h) > 0.006) return 0;
  const { u, v } = onEar(h),
    facing = dot([Math.abs(n[0]) * Math.sign(n[0] * h[0]), n[1], n[2]], earOut);
  return smooth(0.0045, -0.0025, triangle(u, v)) * smooth(0.1, 0.45, facing) * smooth(-0.013, 0.002, v + u * 0.25);
}

// Let every bone's hold on the skin fade gently into the next.
function eased(m: Mesh, bones: (p: V) => [number, number][], times: number) {
  const near = m.v.map(() => new Set<number>());
  for (let i = 0; i < m.index.length; i += 3)
    for (let a = 0; a < 3; a++)
      for (let b = 1; b < 3; b++) near[m.index[i + a]].add(m.index[i + ((a + b) % 3)]);
  let now = m.v.map((v) => {
    const row = new Float32Array(rig.length);
    for (const [i, w] of bones(v.p)) row[i] += w;
    const sum = row.reduce((a, w) => a + w, 0);
    return row.map((w) => w / sum);
  });
  for (let k = 0; k < times; k++)
    now = now.map((row, i) => {
      const next = row.map((w) => w * 0.5);
      for (const j of near[i]) for (let b = 0; b < next.length; b++) next[b] += (now[j][b] * 0.5) / near[i].size;
      return next;
    });
  const at = new Map(m.v.map((v, i) => [v.p.join(), now[i]]));
  return (p: V) => [...at.get(p.join())!].map((w, i): [number, number] => [i, w]).filter(([, w]) => w > 0.004);
}

export function shiba(): Piece[] {
  const jawField = chain(
    [
      [0, -0.046, -0.034],
      [0, -0.0485, -0.0719],
      [0, -0.0482, -0.0972],
    ],
    [0.025, 0.0165, 0.0115],
    0.014,
  );
  // Leave room for the lower jaw, so that the mouth can open.
  const gape = ofHead(within(0.002, grow(jawField, 0.0022), beyond([0, -0.0485, -0.085], [0, 1, 0.12])));
  const coat: Field = (x, y, z) => {
    let d = whole(x, y, z);
    // Far from the surface, neither the mouth nor the clumps matter.
    if (Math.abs(d) > 0.02) return d;
    if (z < shibaHead[2] - 0.02 && y < shibaHead[1] - 0.03) d = -soften(-d, gape(x, y, z), 0.003);
    return d - shaggy(x, y, z);
  };

  const names = rig.map((b) => b.name),
    bone = (n: string) => names.indexOf(n);
  const part = (list: [number, number][], k: number) => {
    const sum = list.reduce((a, [, w]) => a + w, 0);
    return list.map(([i, w]): [number, number] => [i, (w / sum) * k]);
  };
  const furBones = (p: V): [number, number][] => {
    const [x, y, z] = p,
      s = x < 0 ? "L" : "R",
      h = onHead(p),
      curled = onTail(p),
      lobe = onlyEar(p),
      up = smooth(0.085, 0, h[2] - (h[1] + 0.02) * 0.45) * smooth(-0.1, -0.055, h[1]);
    const spine = part(
      closest(
        rig,
        ["hips", "loin", "chest", "neck"],
        { hips: [0, 0.35, 0.22], neck: [0, 0.49, -0.25], chest: [0, 0.35, -0.17] },
        4,
      )(p),
      1,
    );
    const ax = Math.abs(x),
      leg =
        z < 0.02
          ? closest(rig, ["upper" + s, "fore" + s, "paw" + s], { ["paw" + s]: [x, 0.02, -0.17] }, 6)(p)
          : closest(rig, ["thigh" + s, "shin" + s, "hock" + s, "foot" + s], { ["foot" + s]: [x, 0.02, 0.15] }, 6)(p),
      free =
        z < 0.02
          ? smooth(0.3, 0.21, y) * smooth(0.012, 0.04, ax) * smooth(-0.02, -0.07, z + (y - 0.2) * 0.3)
          : smooth(0.34, 0.235, y - smooth(0.12, 0.06, z) * 0.03) * smooth(0.012, 0.04, ax) * smooth(0.03, 0.09, z + (0.24 - y) * 0.4);
    const rest = (1 - curled) * (1 - lobe);
    return [
      ...part(closest(rig, ["hips", "tail0", "tail1", "tail2", "tail3"], { tail3: tailEnd }, 6)(p), curled),
      [bone("ear" + s), lobe],
      [bone("head"), rest * up],
      ...part(spine, rest * (1 - up) * (1 - free)),
      ...part(leg, rest * (1 - up) * free),
    ];
  };

  const pieces: Piece[] = [];
  const skin = reduce(cast(coat, [-0.15, -0.01, -0.44], [0.15, 0.68, 0.32], 0.0032), 13500, 0.0011, 0.25);
  pieces.push({
    mesh: skin,
    bones: eased(skin, furBones, 7),
    paint: (v, open) => {
      const bare = hollow(v.p, v.n);
      return {
        data: [fur, open, cream(v.p, v.n), length(v.p) * (1 - bare * 0.4)],
        flow: lie(v.p, v.n),
        extra: bare > 0.05 ? -bare : tan(v.p, v.n),
      };
    },
  });

  const jaw = reduce(cast(jawField, [-0.05, -0.1, -0.12], [0.05, -0.01, 0.01], 0.0026), 900, 0.0004);
  pieces.push({
    mesh: seat(jaw),
    bones: only(rig, "jaw"),
    paint: (v, open) => {
      // Above the line of the lips it is dark and bare, and shows as the mouth opens.
      const [, y, z] = onHead(v.p),
        lip = -0.0492 + smooth(-0.0866, -0.0517, z) * 0.0085,
        inside = Math.max(smooth(0.3, 0.75, v.n[1]), smooth(-0.0012, 0.0004, y - lip));
      return {
        data: [inside > 0.5 ? mouth : fur, open * (1 - inside * 0.4), 1, 0.12],
        flow: lie(v.p, v.n),
        // Tells the shader that this is the lower lip.
        extra: -0.03,
      };
    },
  });
  const tongue = reduce(
    cast(
      carve(
        0.004,
        blend(
          0.008,
          egg([0, -0.0375, -0.0701], [0.0125, 0.0042, 0.034]),
          egg([0, -0.0405, -0.0949], [0.0125, 0.004, 0.0165], [0.2, 0, 0]),
        ),
        egg([0, -0.033, -0.0784], [0.0012, 0.0038, 0.034]),
      ),
      [-0.02, -0.06, -0.128],
      [0.02, -0.03, -0.02],
      0.0016,
    ),
    420,
    0.0003,
  );
  pieces.push({
    mesh: seat(tongue),
    bones: only(rig, "jaw"),
    paint: (_, open) => ({ data: [mouth, open, 1, 0] }),
  });

  // Each eye is one smooth dome. The shader draws the lids, iris and light.
  for (const s of [-1, 1]) {
    const { at, out, along, up, size } = shibaEye,
      flip = (p: V): V => [p[0] * s, p[1], p[2]];
    const m = sheet(
      30,
      6,
      (u, v) => {
        const a = u * Math.PI * 2 * s,
          r = 1 - v,
          x = Math.cos(a) * size[0] * 1.12 * r,
          y = Math.sin(a) * (Math.sin(a) > 0 ? size[1] : size[2]) * 1.2 * r;
        return flip(add(add(add(at, along, x), up, y), out, 0.0016 - (x * x + y * y) * 22));
      },
      true,
    );
    if (dot(m.v[31].n, flip(out)) < 0) m.index.reverse();
    for (const v of m.v) v.n = flip(out);
    pieces.push({
      mesh: seat(m),
      bones: only(rig, "head"),
      paint: () => ({ data: [eye, 1, 0, 0], flow: flip(along) }),
    });
  }
  // The nose, broad and square, with its two commas.
  const nose = carve(
    0.0024,
    blend(
      0.007,
      egg([0, -0.0265, -0.1211], [0.0138, 0.0092, 0.0098]),
      mirror(egg([0.0072, -0.0315, -0.1208], [0.0076, 0.0088, 0.0092])),
      egg([0, -0.0365, -0.1216], [0.0088, 0.0074, 0.0076]),
    ),
    mirror(egg([0.0071, -0.0315, -0.1298], [0.003, 0.0032, 0.005], [0, 0.4, 0.3])),
    mirror(egg([0.0112, -0.0338, -0.1264], [0.0036, 0.0011, 0.0042], [0, 0.6, -0.35])),
    egg([0, -0.0395, -0.1314], [0.0008, 0.0105, 0.003]),
  );
  pieces.push({
    mesh: seat(reduce(cast(nose, [-0.024, -0.054, -0.1396], [0.024, -0.008, -0.1016], 0.0013), 900, 0.00015)),
    bones: only(rig, "head"),
    paint: (v, open) => ({ data: [leather, open, clamp(0.5 + v.bulge), 0] }),
  });
  // Claws, just showing.
  for (const [foot, z, wide] of [
    ["paw", -0.156, 0.029],
    ["foot", 0.174, 0.0275],
  ] as const)
    for (const s of [-1, 1])
      pieces.push({
        mesh: join(
          ...[-1.5, -0.5, 0.5, 1.5].map((k) => {
            const x = s * (foot === "paw" ? 0.065 : 0.066) + k * wide * 0.44,
              f = z - 0.026 - (Math.abs(k) < 1 ? 0.0075 : 0);
            return tube(
              [
                [x, 0.0125, f + 0.004],
                [x, 0.0115, f - 0.002],
                [x, 0.006, f - 0.0055],
              ],
              5,
              (t) => 0.0027 * (1 - t * 0.85),
            );
          }),
        ),
        bones: only(rig, foot + (s < 0 ? "L" : "R")),
        paint: (_, open) => ({ data: [claw, open, 0, 0] }),
      });
  return pieces;
}
