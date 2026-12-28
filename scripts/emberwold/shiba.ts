import {
  add,
  beyond,
  blend,
  bound,
  carve,
  cast,
  chain,
  clamp,
  egg,
  grow,
  join,
  limb,
  mirror,
  mix,
  mix3,
  noise,
  reduce,
  smooth,
  soften,
  tube,
  unit,
  within,
  type Field,
  type Mesh,
  type V,
} from "./clay";
import { closest, only, type Piece } from "./bind";
import { shiba as rig } from "../../src/experiences/emberwold/rig";

// Materials, as the shader in shiba.ts knows them.
const fur = 0,
  eye = 0.2,
  leather = 0.4,
  mouth = 0.6,
  claw = 0.8;

// The head is sculpted around one point, then made larger and set in place.
const headSize = 1.17,
  headFrom: V = [0, 0.53, -0.265],
  headTo: V = [0, 0.494, -0.252];
const setHead = (p: V): V => p.map((v, k) => (v - headFrom[k]) * headSize + headTo[k]) as V;
const onHead = (p: V): V => p.map((v, k) => (v - headTo[k]) / headSize + headFrom[k]) as V;
const ofHead =
  (f: Field): Field =>
  (x, y, z) =>
    f(...onHead([x, y, z])) * headSize;
const seat = (m: Mesh): Mesh => ({ index: m.index, v: m.v.map((v) => ({ ...v, p: setHead(v.p) })) });
// Markings on the head are placed the same way, easing into the neck.
const marking = (p: V): V =>
  mix3(p, onHead(p), smooth(0.4, 0.46, p[1]) * smooth(-0.155, -0.2, p[2] - (p[1] - 0.46) * 0.4));

// ---- the body under the coat, a shiba 44 cm at the shoulder

const barrel = blend(
  0.05,
  egg([0, 0.335, -0.085], [0.083, 0.112, 0.15]),
  egg([0, 0.31, -0.15], [0.074, 0.098, 0.085]),
  egg([0, 0.343, 0.06], [0.07, 0.083, 0.13]),
  egg([0, 0.352, 0.165], [0.075, 0.083, 0.088]),
);
const shoulders = mirror(egg([0.05, 0.315, -0.145], [0.042, 0.088, 0.062], [0.35, 0, 0.08]));
const mane = blend(
  0.045,
  limb([0, 0.36, -0.145], [0, 0.478, -0.232], 0.1, 0.084),
  egg([0, 0.345, -0.215], [0.076, 0.096, 0.058], [-0.35, 0, 0]),
  egg([0, 0.415, -0.25], [0.07, 0.066, 0.046], [-0.2, 0, 0]),
);
const skull = blend(
  0.03,
  egg([0, 0.56, -0.292], [0.068, 0.057, 0.066]),
  // Flat brow with a shallow furrow between the eyes.
  mirror(egg([0.026, 0.5845, -0.3205], [0.031, 0.024, 0.031])),
  // Full cheeks that stand away from the neck.
  mirror(egg([0.047, 0.533, -0.288], [0.037, 0.043, 0.044], [0, 0.35, 0.25])),
  mirror(egg([0.066, 0.522, -0.262], [0.022, 0.036, 0.034], [0, 0.3, 0.35])),
);
const snout = blend(
  0.016,
  // Bridge, then the soft lips on either side of it.
  chain(
    [
      [0, 0.549, -0.335],
      [0, 0.541, -0.37],
      [0, 0.536, -0.4],
    ],
    [0.03, 0.0245, 0.0185],
    0.012,
  ),
  mirror(
    chain(
      [
        [0.021, 0.53, -0.33],
        [0.0145, 0.527, -0.37],
        [0.0085, 0.526, -0.398],
      ],
      [0.028, 0.0222, 0.0168],
      0.012,
    ),
  ),
);
const sockets = mirror(egg([0.0345, 0.5672, -0.357], [0.0124, 0.0078, 0.0135], [0, -0.5, 0.26]));
const head = carve(0.01, blend(0.026, skull, snout), sockets);

function ear(x: number, y: number, z: number) {
  // Thick, small, triangular and tipped forward, hollow in front.
  const side = Math.abs(x),
    root: V = [0.046, 0.592, -0.283],
    tip: V = [0.06, 0.664, -0.314];
  const t = (y - root[1]) / (tip[1] - root[1]),
    c = mix3(root, tip, t),
    wide = mix(0.035, 0.0035, clamp(t)) * (1 + 0.24 * Math.sin(clamp(t) * Math.PI)),
    deep = mix(0.021, 0.0042, clamp(t));
  const px = side - c[0],
    pz = z - c[2],
    turn = 0.38,
    u = px * Math.cos(turn) - pz * Math.sin(turn),
    w = px * Math.sin(turn) + pz * Math.cos(turn);
  const k = Math.hypot(u / wide, w / deep);
  let d = (k - 1) * Math.min(wide, deep) * 0.9;
  d = Math.max(d, (t - 1.02) * 0.09, (-0.3 - t) * 0.09);
  // The hollow opens forward.
  const wu = u / (wide * 0.74),
    ww = (w + deep * 1.08) / (deep * 1.3),
    h = (Math.hypot(wu, ww) - 1) * Math.min(wide, deep) * 0.75,
    end = (Math.abs(t - 0.45) - 0.53) * 0.07;
  return -soften(-d, Math.max(h, end), 0.003);
}

const foreleg = (s: number) =>
  blend(
    0.022,
    chain(
      [
        [s * 0.052, 0.31, -0.155],
        [s * 0.064, 0.205, -0.118],
        [s * 0.063, 0.135, -0.126],
        [s * 0.063, 0.07, -0.132],
        [s * 0.064, 0.036, -0.143],
      ],
      [0.045, 0.031, 0.0215, 0.0185, 0.0185],
      0.02,
    ),
    paw(s * 0.065, -0.158, 0.0275),
  );
function paw(x: number, z: number, wide: number): Field {
  const toes = [-1.5, -0.5, 0.5, 1.5].map((k) =>
    egg(
      [x + k * wide * 0.46, 0.0145, z - 0.012 - (Math.abs(k) < 1 ? 0.009 : 0)],
      [wide * 0.31, 0.0145, 0.0195],
    ),
  );
  return blend(0.0065, egg([x, 0.021, z + 0.006], [wide * 0.86, 0.0195, 0.029]), ...toes);
}
const hindleg = (s: number) =>
  blend(
    0.025,
    egg([s * 0.049, 0.31, 0.155], [0.041, 0.098, 0.077], [-0.28, 0, s * 0.06]),
    chain(
      [
        [s * 0.058, 0.265, 0.135],
        [s * 0.07, 0.212, 0.122],
        [s * 0.068, 0.158, 0.172],
        [s * 0.066, 0.115, 0.21],
        [s * 0.066, 0.07, 0.203],
        [s * 0.066, 0.036, 0.19],
      ],
      [0.052, 0.04, 0.0275, 0.0185, 0.0165, 0.0175],
      0.02,
    ),
    // The point of the hock.
    egg([s * 0.066, 0.122, 0.224], [0.0125, 0.02, 0.013]),
    paw(s * 0.066, 0.172, 0.0265),
  );

const tailPath: V[] = [
  [0, 0.395, 0.2],
  [0, 0.448, 0.24],
  [0.002, 0.499, 0.244],
  [0.008, 0.535, 0.21],
  [0.018, 0.532, 0.163],
  [0.028, 0.497, 0.138],
  [0.034, 0.462, 0.148],
];
const tail = chain(tailPath, [0.032, 0.039, 0.044, 0.045, 0.04, 0.031, 0.012], 0.03);

const legs = [-1, 1].flatMap((s) => [
  bound([s * 0.06, 0.17, -0.14], 0.2, foreleg(s)),
  bound([s * 0.06, 0.2, 0.16], 0.24, hindleg(s)),
]);
const curl = bound([0, 0.48, 0.19], 0.15, tail),
  face = bound([0, 0.515, -0.31], 0.175, ofHead(head)),
  ears = bound([0, 0.6, -0.285], 0.12, ofHead(ear));
const trunk = blend(0.045, barrel, shoulders, mane);
const whole: Field = (x, y, z) => {
  let d = trunk(x, y, z);
  for (const l of legs) d = soften(d, l(x, y, z), 0.032);
  d = soften(d, face(x, y, z), 0.03);
  d = soften(d, ears(x, y, z), 0.011);
  return soften(d, curl(x, y, z), 0.02);
};
// Clumps of fur, broad where the coat is long.
const shaggy: Field = (x, y, z) => {
  const long = length([x, y, z]),
    n = noise(x * 46, y * 24, z * 30) * 0.6 + noise(x * 90, y * 48, z * 60) * 0.4;
  return n * 0.0055 * smooth(0.25, 0.9, long);
};

// How long the coat is, from the smooth face to the thick ruff and tail.
function length(p: V) {
  const [x, y, z] = marking(p);
  const ruff = smooth(0.13, 0.05, Math.hypot(x * 0.8, y - 0.41, z + 0.215)),
    tail = smooth(0.4, 0.46, y) * smooth(0.06, 0.12, z),
    breech = smooth(0.17, 0.27, y) * smooth(0.14, 0.23, z),
    face = smooth(-0.29, -0.34, z) * smooth(0.45, 0.5, y),
    ears = smooth(0.6, 0.625, y) * smooth(0, -0.1, z),
    cheek = smooth(0.045, 0.075, Math.abs(x)) * smooth(0.6, 0.56, y) * smooth(0.46, 0.5, y) * smooth(-0.33, -0.29, z),
    low = smooth(0.2, 0.1, y);
  let l = 0.5 + ruff * 0.42 + breech * 0.32 + cheek * 0.25;
  l = mix(l, 1, tail);
  l = mix(l, 0.14, Math.max(face * (1 - cheek * 0.7), low * 0.85));
  l = mix(l, 0.02, ears);
  if (y < 0.06) l = Math.min(l, 0.12);
  return clamp(l);
}

// Which way the hair lies.
function lie(p: V, n: V): V {
  const [x, y, z] = marking(p);
  let d: V = [x * 1.2, -0.42, 1];
  if (z > 0.1 && y > 0.4) {
    // Along the tail and out from it.
    let best = 9;
    tailPath.slice(1).forEach((q, i) => {
      const a = tailPath[i],
        m = mix3(a, q, 0.5),
        l = Math.hypot(p[0] - m[0], p[1] - m[1], p[2] - m[2]);
      if (l < best) {
        best = l;
        d = add(unit([q[0] - a[0], q[1] - a[1], q[2] - a[2]]), n, 0.35);
      }
    });
  } else if (y < 0.27) d = mix3(d, [0, -1, 0.25], smooth(0.27, 0.2, y));
  else if (y > 0.47 && z < -0.2) {
    const back = unit([x * 4, y - 0.535, z + 0.44]);
    d = y > 0.6 && Math.abs(x) > 0.02 ? [Math.sign(x) * 0.25, 1, 0.1] : back;
  } else if (z < -0.15) d = [x * 2.2, -0.95, 0.42 + (y - 0.35) * 2];
  const k = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
  return unit(add(d, n, -k));
}

// The cream markings every shiba wears, called urajiro.
function cream(p: V, n: V) {
  const [x, y, z] = marking(p),
    ax = Math.abs(x),
    wisp = noise(x * 60, y * 60, z * 60) * 0.02,
    q = y + wisp;
  const belly = smooth(0.3, 0.245, q) * smooth(0.1, -0.55, n[1]) * smooth(0.19, 0.22, y),
    chest = smooth(-0.185, -0.235, z + wisp) * smooth(0.455, 0.4, q) * smooth(0.085, 0.045, ax + wisp),
    throat = smooth(-0.2, -0.25, z) * smooth(0.5, 0.475, q) * smooth(0.37, 0.42, y) * smooth(0.075, 0.05, ax);
  const cheeks =
      smooth(0.548, 0.53, q - ax * 0.12) *
      smooth(-0.245, -0.275, z) *
      smooth(0.46, 0.48, y) *
      smooth(0.018, 0.034, ax + smooth(-0.36, -0.34, z) * 0.02),
    lips = smooth(0.541, 0.529, q) * smooth(-0.325, -0.35, z) * smooth(0.47, 0.49, y),
    jaw = smooth(0.515, 0.505, q) * smooth(-0.27, -0.29, z) * smooth(0.45, 0.47, y);
  const inner = smooth(0.0, 0.6, -Math.sign(x) * n[0]) * smooth(0.27, 0.2, y),
    socks = smooth(0.1, 0.045, q) * 0.85,
    shank = smooth(0.26, 0.2, y) * smooth(0.15, 0.6, z > 0 ? -n[2] * 0.6 + 0.1 : n[2]) * 0.5,
    breech = smooth(0.17, 0.235, z) * smooth(0.4, 0.34, q) * smooth(0.13, 0.2, y) * smooth(0.2, 0.75, n[2]) * 0.9,
    under =
      y > 0.435 && z > 0.09
        ? smooth(-0.1, 0.7, tailInside([x, y, z], n)) * smooth(0.435, 0.47, y) * 0.95 +
          smooth(0.51, 0.48, y) * smooth(0.18, 0.155, z)
        : 0;
  return clamp(Math.max(belly, chest, throat, cheeks, lips, jaw, inner, socks, shank, breech, under));
}
// The tail's outer face is pale once it curls over the back.
function tailInside([, y, z]: V, n: V) {
  const c: V = [0, 0.475, 0.19],
    o = unit([0, y - c[1], z - c[2]]);
  return -(n[1] * o[1] + n[2] * o[2]);
}
// Eyebrow dots, and what stays tan on a black shiba.
const brows = (p: V) => {
  const [x, y, z] = marking(p);
  return smooth(0.0125, 0.0065, Math.hypot(Math.abs(x) - 0.0245, (y - 0.589) * 1.25, (z + 0.349) * 0.6));
};
// Dark rims round the eyes and along the lips.
function ink(p: V) {
  const [x, y, z] = marking(p),
    ax = Math.abs(x),
    lid = smooth(0.0042, 0.001, sockets(x, y, z)) * smooth(-0.32, -0.335, z),
    tear = smooth(0.006, 0.002, Math.hypot(ax - 0.0215, y - 0.5605, z + 0.362) - 0.0015),
    lip = smooth(0.0045, 0.001, Math.abs(y - lipLine(z)) - 0.001) * smooth(-0.318, -0.33, z) * smooth(0.5, 0.512, y);
  return clamp(Math.max(lid, tear * 0.8, lip * 0.8));
}
const lipLine = (z: number) => 0.5145 + smooth(-0.352, -0.318, z) * 0.0085;

export function shiba(): Piece[] {
  const jawField = blend(
    0.012,
    chain(
      [
        [0, 0.5105, -0.31],
        [0, 0.508, -0.352],
        [0, 0.5095, -0.3855],
      ],
      [0.0225, 0.0145, 0.0098],
      0.014,
    ),
  );
  // Leave room for the lower jaw, so that the mouth can open.
  const gape = within(0.002, grow(jawField, 0.0025), beyond([0, 0.5155, -0.35], [0, 1, 0.02]));
  const mouthRoom = ofHead(gape);
  const coat = grow((x, y, z) => {
    const d = whole(x, y, z);
    if (z > -0.27 || y > 0.54) return d;
    return -soften(-d, mouthRoom(x, y, z), 0.003);
  }, shaggy);

  const furBones = (p: V): [number, number][] => {
    const [x, y, z] = p,
      s = x < 0 ? "L" : "R",
      h = onHead(p);
    if (z > 0.08 && y > 0.4 && tail(x, y, z) < whole(x, y, z) + 0.012 && z + y > 0.585)
      return closest(rig, ["hips", "tail0", "tail1", "tail2", "tail3"], { tail3: [0.034, 0.462, 0.148] }, 6)(p);
    if (h[1] > 0.47 && h[2] < -0.17) {
      const lobe = smooth(0.603, 0.632, h[1]) * smooth(0.012, 0.026, Math.abs(x)),
        up = smooth(-0.18, -0.262, h[2] - (h[1] - 0.5) * 0.45);
      return [
        [bone("ear" + s), lobe],
        [bone("head"), (1 - lobe) * up],
        [bone("neck"), (1 - lobe) * (1 - up)],
      ];
    }
    const spine = closest(rig, ["hips", "loin", "chest", "neck"], {
      hips: [0, 0.35, 0.22],
      neck: [0, 0.48, -0.245],
      chest: [0, 0.35, -0.17],
    }, 4)(p);
    const leg =
      z < 0.02
        ? closest(rig, ["upper" + s, "fore" + s, "paw" + s], { ["paw" + s]: [x, 0.02, -0.17] }, 6)(p)
        : closest(rig, ["thigh" + s, "shin" + s, "hock" + s, "foot" + s], { ["foot" + s]: [x, 0.02, 0.15] }, 6)(p);
    const sum = (l: [number, number][]) => l.reduce((a, [, w]) => a + w, 0);
    const free =
        z < 0.02
          ? smooth(0.29, 0.215, y) * smooth(0.012, 0.04, Math.abs(x))
          : smooth(0.33, 0.235, y - smooth(0.12, 0.06, z) * 0.03) * smooth(0.012, 0.04, Math.abs(x)),
      a = sum(spine),
      b = sum(leg);
    return [
      ...spine.map(([i, w]): [number, number] => [i, (w / a) * (1 - free)]),
      ...leg.map(([i, w]): [number, number] => [i, (w / b) * free]),
    ];
  };
  const names = rig.map((b) => b.name),
    bone = (n: string) => names.indexOf(n);

  const pieces: Piece[] = [];
  const skin = reduce(cast(coat, [-0.15, -0.01, -0.47], [0.15, 0.7, 0.33], 0.0042), 11500, 0.0014, 0.25);
  pieces.push({
    mesh: skin,
    bones: furBones,
    paint: (v, open) => {
      const pinna = v.p[1] > 0.56 && v.n[2] < 0.1 ? smooth(0.001, -0.004, hollow(onHead(v.p))) : 0;
      return {
        data: [fur, open, cream(v.p, v.n), length(v.p) * (1 - pinna * 0.6)],
        flow: lie(v.p, v.n),
        extra: brows(v.p) > 0.05 ? brows(v.p) : pinna > 0.05 ? -0.5 * pinna : -ink(v.p),
      };
    },
  });

  const jaw = reduce(cast(jawField, [-0.05, 0.47, -0.43], [0.05, 0.55, -0.28], 0.003), 500, 0.0008);
  pieces.push({
    mesh: seat(jaw),
    bones: only(rig, "jaw"),
    paint: (v, open) => {
      const inside = smooth(0.2, 0.7, v.n[1]);
      return {
        data: [inside > 0.5 ? mouth : fur, open * (1 - inside * 0.4), 1, 0.12],
        flow: lie(v.p, v.n),
        extra: -smooth(0.516, 0.5205, onHead(v.p)[1]),
      };
    },
  });
  const tongue = reduce(
    cast(
      carve(
        0.004,
        blend(
          0.008,
          egg([0, 0.5175, -0.352], [0.0095, 0.0035, 0.03]),
          egg([0, 0.5155, -0.377], [0.0098, 0.0034, 0.0165], [0.14, 0, 0]),
        ),
        egg([0, 0.5225, -0.359], [0.0012, 0.0035, 0.034]),
      ),
      [-0.02, 0.5, -0.42],
      [0.02, 0.53, -0.32],
      0.0016,
    ),
    320,
    0.0004,
  );
  pieces.push({
    mesh: seat(tongue),
    bones: only(rig, "jaw"),
    paint: (_, open) => ({ data: [mouth, open, 1, 0] }),
  });

  // Dark almond eyes, set at a slant.
  for (const s of [-1, 1]) {
    const m = reduce(
      cast(egg([s * 0.0326, 0.5668, -0.3465], [0.0114, 0.0104, 0.0114]), [s * 0.0325 - 0.016, 0.55, -0.37], [s * 0.0325 + 0.016, 0.588, -0.325], 0.0024),
      260,
      0.0003,
    );
    pieces.push({
      mesh: seat(m),
      bones: only(rig, "head"),
      paint: (v) => {
        const q = onHead(v.p),
          at = unit([q[0] - s * 0.0325, q[1] - 0.5662, q[2] + 0.3462]),
          look = unit([s * 0.36, 0.02, -1]);
        return { data: [eye, 1, clamp(at[0] * look[0] + at[1] * look[1] + at[2] * look[2]), 0] };
      },
    });
  }
  // The nose, with its two commas.
  const nose = carve(
    0.0022,
    blend(
      0.006,
      egg([0, 0.5465, -0.4155], [0.0142, 0.0095, 0.0098]),
      egg([0, 0.5385, -0.4185], [0.0085, 0.0095, 0.0072]),
    ),
    mirror(egg([0.0074, 0.544, -0.4262], [0.0036, 0.0029, 0.0045], [0, 0.4, 0.5])),
    mirror(egg([0.0122, 0.5422, -0.4208], [0.0036, 0.0012, 0.005], [0, 0.5, -0.2])),
    egg([0, 0.535, -0.4262], [0.0008, 0.009, 0.003]),
  );
  pieces.push({
    mesh: seat(reduce(cast(nose, [-0.022, 0.522, -0.436], [0.022, 0.562, -0.398], 0.0013), 620, 0.0002)),
    bones: only(rig, "head"),
    paint: (v, open) => ({ data: [leather, open, clamp(0.5 + v.bulge), 0] }),
  });
  // Claws, just showing.
  const claws: Mesh[] = [];
  for (const [foot, z, wide] of [
    ["paw", -0.158, 0.0275],
    ["foot", 0.172, 0.0265],
  ] as const)
    for (const s of [-1, 1]) {
      const m = join(
        ...[-1.5, -0.5, 0.5, 1.5].map((k) => {
          const x = s * (foot === "paw" ? 0.065 : 0.066) + k * wide * 0.46,
            f = z - 0.029 - (Math.abs(k) < 1 ? 0.009 : 0);
          return tube(
            [
              [x, 0.0135, f + 0.004],
              [x, 0.0125, f - 0.003],
              [x, 0.007, f - 0.007],
            ],
            5,
            (t) => 0.0028 * (1 - t * 0.85),
          );
        }),
      );
      claws.push(m);
      pieces.push({
        mesh: m,
        bones: only(rig, foot + (s < 0 ? "L" : "R")),
        paint: (_, open) => ({ data: [claw, open, 0, 0] }),
      });
    }
  return pieces;
}
// Depth inside the hollow of an ear.
function hollow([x, y, z]: V) {
  const side = Math.abs(x),
    t = (y - 0.592) / 0.072,
    cx = mix(0.046, 0.06, t),
    cz = mix(-0.283, -0.314, t),
    u = (side - cx) * Math.cos(0.38) - (z - cz) * Math.sin(0.38),
    w = (side - cx) * Math.sin(0.38) + (z - cz) * Math.cos(0.38),
    wide = mix(0.035, 0.0035, clamp(t));
  return Math.max(Math.abs(u) - wide * 0.7, w + 0.001, Math.abs(t - 0.45) * 0.05 - 0.024);
}
