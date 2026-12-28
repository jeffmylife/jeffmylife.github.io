import {
  add,
  ball,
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
  even,
  facet,
  grow,
  join,
  limb,
  mirror,
  mix,
  mix3,
  noise,
  reduce,
  sheet,
  skinOf,
  slab,
  smooth,
  sub,
  trim,
  tube,
  unit,
  type Field,
  type Mesh,
  type V,
  type Vertex,
} from "./clay";
import { closest, only, type Piece } from "./bind";
import { cloakColumns, cloakRows, wanderer as rig } from "../../src/experiences/emberwold/rig";

// Materials, as the shader in travellers.ts knows them.
const stuff = {
  dyed: 0,
  coat: 1,
  wool: 2,
  leather: 3,
  steel: 4,
  mail: 5,
  wood: 6,
  linen: 7,
  bone: 8,
  skin: 9,
  hair: 10,
  brass: 11,
  eye: 12,
} as const;
type Stuff = keyof typeof stuff;
const names = rig.map((b) => b.name);
const joint = (n: string): V => rig[names.indexOf(n)].at;
const bone = (n: string) => names.indexOf(n);

interface Look {
  // Which way the threads run, and how close a hem is: 1 is the torn edge.
  flow?: (v: Vertex) => V;
  hem?: (v: Vertex) => number;
  // Dirt, soot or shadow, as each material needs.
  wear?: (v: Vertex) => number;
}
const down: V = [0, -1, 0];
function piece(mesh: Mesh, of: Stuff, bones: Piece["bones"], look: Look = {}): Piece {
  return {
    mesh,
    bones,
    paint: (v, open) => ({
      data: [stuff[of] / 15, open, clamp(0.5 + v.bulge * 0.5), clamp(look.wear?.(v) ?? 0)],
      flow: look.flow?.(v) ?? down,
      extra: clamp(look.hem?.(v) ?? 0),
    }),
  };
}
const around = (p: V, [a, b, c]: V): [V, V] => [
  [p[0] - a, p[1] - b, p[2] - c],
  [p[0] + a, p[1] + b, p[2] + c],
];
const middle = (a: V, b: V) => mix3(a, b, 0.5);

// ---- the shape under the clothes

const torso = blend(
  0.05,
  egg([0, 1.275, 0.014], [0.166, 0.19, 0.118]),
  egg([0, 1.3, -0.03], [0.128, 0.115, 0.092]),
  mirror(limb([0.02, 1.415, 0.016], [0.158, 1.402, 0.018], 0.066, 0.064)),
  egg([0, 1.08, 0.008], [0.134, 0.16, 0.1]),
  egg([0, 0.95, 0.016], [0.152, 0.12, 0.118]),
  limb([0, 1.42, 0.022], [0, 1.53, 0.018], 0.078, 0.062),
);
const sleeve = (s: number) =>
  blend(
    0.03,
    limb([s * 0.17, 1.405, 0.018], [s * 0.306, 1.162, 0.034], 0.068, 0.05),
    limb([s * 0.306, 1.162, 0.034], [s * 0.368, 0.955, -0.025], 0.051, 0.036),
  );
const figure: Field = blend(0.03, torso, sleeve(-1), sleeve(1));

// Cloth creases, sharper on the ridge than in the hollow.
const crease = (t: number) => 1 - Math.abs(Math.sin(t)) ** 0.75 * 2;

// ---- cloth that hangs

// Fall inward from outside until the body is touched.
function rest(from: V, d: V, f: Field, gap: number) {
  let r = 0.62;
  for (let i = 0; i < 80; i++) {
    const h = f(from[0] + d[0] * r, from[1] + d[1] * r, from[2] + d[2] * r) - gap;
    if (h < 0.0008) break;
    r -= h * 0.8;
    if (r < 0.02) break;
  }
  return Math.max(r, 0.02);
}

// The short cape over the shoulders: long on the left, thrown back on the right
// so that the sword arm is free.
// How far the cloak stands from the back before it is pleated.
function cloakAt(a: number, y: number) {
  const t = clamp((1.42 - y) / 1.24),
    wide = mix(0.225, 0.33, t ** 0.8),
    deep = mix(0.14, 0.285, t ** 0.9) + 0.02 * Math.sin(t * 3.1);
  return 1 / Math.hypot(Math.sin(a) / wide, Math.cos(a) / deep);
}
function mantle(): Mesh {
  const from: V = [0, 1.31, 0.02],
    rows = 30,
    cols = 132;
  const grid: V[][] = [];
  for (let i = 0; i <= cols; i++) {
    const u = i / cols,
      open = 0.16,
      a = mix(open, Math.PI * 2 - open * 1.4, u),
      right = smooth(0.15, 0.85, Math.sin(a)) * smooth(-0.95, -0.2, -Math.cos(a) + 0.35),
      left = smooth(0, 0.9, -Math.sin(a)),
      back = smooth(-0.2, 0.9, -Math.cos(a));
    const long =
      1.36 +
      0.5 * left +
      0.6 * back -
      0.62 * right +
      0.07 * noise(a * 2.1, 3, 1) +
      0.035 * noise(a * 9, 5, 2) -
      0.1 * smooth(0.5, 0, a) -
      0.08 * smooth(5.9, 6.2, a);
    let wide = 0;
    grid.push(
      Array.from({ length: rows + 1 }, (_, j) => {
        const v = j / rows,
          b = mix(0.34, long, v),
          d: V = [Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)],
          r = rest(from, d, figure, 0.013 + 0.012 * smooth(0.5, 0.1, v));
        let h = r * Math.sin(b);
        // Past the shoulder the cloth hangs straight instead of tucking in.
        wide = Math.max(wide, h);
        h = mix(h, wide, smooth(0.9, 1.35, b));
        const down_ = from[1] + r * Math.cos(b),
          behind = Math.atan2(Math.sin(a), -Math.cos(a));
        if (Math.abs(behind) < 1.7)
          h = Math.max(h, (cloakAt(behind, down_) + 0.03) * smooth(1.47, 1.39, down_) * smooth(1.7, 1.45, Math.abs(behind)));
        const free = smooth(0.12, 0.95, v),
          swing = a * 8.5 + noise(a * 1.7, 9, v * 0.8) * 2.4,
          fold = crease(swing * 0.5) * 0.62 + crease(a * 9.7 + 1.1 + v * 0.7) * 0.38 * free,
          sag = Math.sin(b * 13 + noise(a * 2.2, 1, 4) * 3.2) * 0.0042 * smooth(0.0, 0.3, v) * smooth(0.85, 0.4, v);
        h += fold * (0.003 + 0.0125 * free) + sag + 0.004 * free;
        return [Math.sin(a) * h, from[1] + r * Math.cos(b), from[2] - Math.cos(a) * h] as V;
      }),
    );
  }
  return sheet(cols, rows, (u, v) => grid[Math.round(u * cols)][Math.round(v * rows)]);
}

// The long cloak, gathered under the mantle and falling to the calves.
function cloak(): Mesh {
  const cols = 150,
    rows = 64,
    half = 1.62;
  return sheet(cols, rows, (u, v) => {
    const a = mix(-half, half, u),
      hem =
        0.2 +
        0.055 * noise(a * 1.9, 4, 7) +
        0.04 * noise(a * 7, 2, 3) +
        0.06 * smooth(0.55, 0.95, noise(a * 4.3, 8, 1)) +
        0.1 * smooth(0.75, 1, Math.abs(u - 0.5) * 2),
      y = mix(1.42 - 0.16 * smooth(0.7, 1.35, Math.abs(a)), hem, v),
      fall = smooth(1.42, 1.12, y),
      d: V = [Math.sin(a), 0, Math.cos(a)],
      hug = rest([0, y, 0.02], d, figure, 0.012);
    const t = clamp((1.42 - y) / 1.24),
      full = cloakAt(a, y);
    let r = mix(Math.min(hug, full + 0.02), full, fall);
    // Deep pipes that open towards the ground, none quite like the next.
    const drift = noise(a * 1.3, 6, y * 1.1) * 1.5 + noise(a * 0.8, 1, 5) * 1.2,
      soft = (q: number) => crease(q) * 0.45 + Math.cos(q * 2) * 0.55,
      main = soft(a * 3.1 + drift) * (0.7 + 0.5 * noise(a * 2.3, 5, 3)),
      small = crease(a * 8.3 + drift * 1.7 + 0.8) * (0.5 + 0.7 * noise(a * 3.1, 2, y * 2)),
      open = 0.006 + 0.03 * smooth(0.02, 0.95, t);
    r += main * open + small * open * 0.32 + noise(a * 5, y * 7, 3) * 0.006;
    // Slack between the shoulders sinks into soft hollows.
    r -= 0.012 * Math.exp(-(((y - 1.2) / 0.1) ** 2)) * Math.cos(a) * (0.6 + 0.4 * Math.sin(y * 48 + a * a * 9));
    return [Math.sin(a) * r, y + 0.012 * Math.sin(a * 5 + 1) * t, 0.026 + Math.cos(a) * r];
  });
}
function cloakBones(p: V): [number, number][] {
  const a = Math.atan2(p[0], p[2] - 0.026),
    list: [number, number][] = [];
  let i = 0;
  while (i < cloakColumns.length - 2 && a > cloakColumns[i + 1]) i++;
  const across = smooth(cloakColumns[i], cloakColumns[i + 1], a);
  const top = smooth(1.36, 1.43, p[1]);
  cloakRows.forEach((y, j) => {
    const from = j ? smooth(y + 0.13, y - 0.13, p[1]) : 1,
      next = j < 3 ? smooth(cloakRows[j + 1] + 0.13, cloakRows[j + 1] - 0.13, p[1]) : 0,
      w = Math.max(0, from - next) * (1 - top);
    if (w > 0) list.push([bone(`cloak${i}${j}`), w * (1 - across)], [bone(`cloak${i + 1}${j}`), w * across]);
  });
  if (top > 0) list.push([bone("chest"), top]);
  return list;
}

// The skirts of the coat, open at the front so that the legs can stride.
function skirts(): Mesh {
  const cols = 120,
    rows = 34;
  return sheet(cols, rows, (u, v) => {
    const a = mix(0.05, Math.PI * 2 - 0.05, u),
      slit = Math.min(a, Math.PI * 2 - a),
      hem = 0.545 + 0.035 * noise(a * 2, 7, 2) + 0.02 * noise(a * 8, 3, 9) + 0.05 * smooth(0.5, 0, slit),
      y = mix(1.005, hem, v),
      t = (1.005 - y) / 0.46,
      wide = mix(0.158, 0.232, t ** 0.85),
      deep = mix(0.124, 0.215, t ** 0.7);
    let r = 1 / Math.hypot(Math.sin(a) / wide, Math.cos(a) / deep);
    const drift = noise(a * 1.2, 2, y * 2) * 1.3;
    r += (crease(a * 4.5 + drift) * 0.7 + crease(a * 9.5 + 2 + drift) * 0.3) * (0.004 + 0.02 * smooth(0.05, 1, t));
    // The two front panels lie one over the other.
    r += 0.008 * smooth(0.35, 0, a);
    const pull = 0.055 * smooth(0.4, 0, slit) * t;
    const x = Math.sin(a) * r + (a < Math.PI ? 1 : -1) * pull;
    return [x, y, 0.012 - Math.cos(a) * r];
  });
}
function skirtBones(p: V): [number, number][] {
  const t = smooth(0.97, 0.72, p[1]) * 0.95,
    right = smooth(-0.075, 0.075, p[0]);
  return [
    [bone("hips"), 1 - t],
    [bone("thighL"), t * (1 - right)],
    [bone("thighR"), t * right],
  ];
}

// ---- hands, and what they hold

function grip(s: number) {
  const e = s < 0 ? "L" : "R",
    wrist = joint("hand" + e),
    f = unit(sub(wrist, joint("fore" + e))),
    ahead: V = [0, -0.1, -1],
    a = unit(add(ahead, f, -dot(ahead, f)));
  let m = unit(cross(f, a));
  if (m[0] * s > 0) m = [-m[0], -m[1], -m[2]];
  const centre = add(wrist, f, 0.07);
  // Along the handle, towards the body, and away from the wrist.
  return (along: number, inward: number, out: number): V =>
    add(add(add(centre, a, along), m, inward), f, out);
}
function fist(s: number): Field {
  const at = grip(s),
    e = s < 0 ? "L" : "R",
    wrist = joint("hand" + e);
  const fingers = [0.0335, 0.0112, -0.0112, -0.0325].map((k, i) => {
    const r = [0.0112, 0.0118, 0.0113, 0.0101][i];
    return chain(
      [
        at(k, -0.013, 0.03),
        at(k, 0.017, 0.046 - (i === 3 ? 0.004 : 0)),
        at(k, 0.0425, 0.0235),
        at(k, 0.037, -0.0035),
        at(k, 0.018, -0.0125),
      ],
      [r * 1.12, r * 1.06, r, r * 0.94, r * 0.8],
      0.004,
    );
  });
  const palm = blend(
    0.016,
    limb(at(0.028, -0.014, 0.026), at(0.018, -0.008, -0.045), 0.0165, 0.02),
    limb(at(-0.028, -0.014, 0.026), at(-0.016, -0.007, -0.045), 0.0155, 0.02),
    limb(at(0, -0.015, 0.02), at(0, -0.007, -0.05), 0.0165, 0.022),
    limb(at(0, -0.004, -0.045), wrist, 0.0245, 0.029),
  );
  const thumb = chain(
    [at(0.022, 0.0, -0.042), at(0.044, 0.02, -0.021), at(0.0465, 0.0425, 0.0), at(0.036, 0.0515, 0.0185)],
    [0.0165, 0.0138, 0.012, 0.0095],
    0.006,
  );
  return blend(0.006, palm, blend(0.0035, ...fingers), thumb);
}

function sword(): Piece[] {
  const at = grip(1),
    hand = only(rig, "handR"),
    guard = 0.066,
    long = 1.02;
  // Half of each cross-section, edge to edge: bevel, flat, and hollow fuller.
  const rows = 34;
  const face = (side: number) =>
    sheet(8, rows, (u, v) => {
      const t = v * long,
        point = smooth(0.86, 1, v),
        w = mix(0.0275, 0.0195, v) * (1 - point ** 1.7),
        k = u * 2 - 1,
        q = Math.abs(k),
        hollow = 1 - smooth(0.6, 0.72, v),
        thick =
          q > 0.99 ? 0.0003 : q > 0.7 ? 0.0036 : q > 0.45 ? 0.0052 : q > 0.2 ? mix(0.0056, 0.0044, hollow) : mix(0.0058, 0.0026, hollow);
      const across = [-1, -0.8, -0.5, -0.3, 0, 0.3, 0.5, 0.8, 1][Math.round(u * 8)];
      return at(guard + t, side * thick * (1 - point * 0.75), across * w);
    });
  const flipped = (m: Mesh): Mesh => ({
    v: m.v,
    index: m.index.flatMap((_, i) => (i % 3 ? [] : [m.index[i], m.index[i + 2], m.index[i + 1]])),
  });
  const blade = join(facet(face(1)), facet(flipped(face(-1))));
  const c = at(0.2, 0, 0);
  for (const v of blade.v) {
    // Make sure every facet looks outward.
    const o = sub(v.p, c),
      in_ = sub(at(0.2, 1, 0), c);
    if (dot(o, in_) * dot(v.n, in_) < -1e-9) v.n = [-v.n[0], -v.n[1], -v.n[2]];
    v.bulge = v.uv && (v.uv[0] === 0 || v.uv[0] === 1) ? 1 : v.uv && Math.abs(v.uv[0] - 0.5) < 0.13 ? -0.5 : 0.1;
  }
  const cross_ = blend(
    0.007,
    chain(
      [at(guard + 0.012, 0, 0.122), at(guard + 0.004, 0, 0.09), at(guard, 0, 0), at(guard + 0.004, 0, -0.09), at(guard + 0.012, 0, -0.122)],
      [0.0118, 0.0078, 0.0092, 0.0078, 0.0118],
      0.006,
    ),
    limb(at(guard - 0.006, 0, 0), at(guard + 0.012, 0, 0), 0.0165, 0.0125),
    ball(at(guard + 0.013, 0, 0.127), 0.0125),
    ball(at(guard + 0.013, 0, -0.127), 0.0125),
  );
  const pommel = blend(
    0.006,
    limb(at(-0.236, -0.007, 0), at(-0.236, 0.007, 0), 0.0225, 0.0225),
    limb(at(-0.236, -0.013, 0), at(-0.236, 0.013, 0), 0.0135, 0.0135),
    limb(at(-0.205, 0, 0), at(-0.262, 0, 0), 0.0115, 0.0085),
  );
  const axis = unit(sub(at(1, 0, 0), at(0, 0, 0))),
    origin = at(0, 0, 0);
  const handle: Field = (x, y, z) => {
    const l = dot(sub([x, y, z], origin), axis);
    return (
      limb(at(-0.21, 0, 0), at(guard - 0.01, 0, 0), 0.0125, 0.0158)(x, y, z) -
      0.0011 * Math.abs(Math.sin(l * 260)) -
      0.0035 * Math.exp(-(((l + 0.075) / 0.008) ** 2))
    );
  };
  const box = (f: Field, a: V, b: V, step: number, n: number) => {
    const low = a.map((x, k) => Math.min(x, b[k]) - 0.04) as V,
      high = a.map((x, k) => Math.max(x, b[k]) + 0.04) as V;
    return reduce(cast(f, low, high, step), n, 0.0006);
  };
  const run = () => axis;
  return [
    piece(blade, "steel", hand, { flow: run, wear: () => 0.25 }),
    piece(box(cross_, at(guard, 0, 0.14), at(guard, 0, -0.14), 0.0036, 900), "steel", hand, { flow: run, wear: () => 0.7 }),
    piece(box(pommel, at(-0.2, 0, 0), at(-0.265, 0, 0), 0.0034, 420), "steel", hand, { flow: run, wear: () => 0.7 }),
    piece(box(handle, at(-0.21, 0, 0), at(guard, 0, 0), 0.0036, 700), "leather", hand, { flow: run, wear: () => 0.5 }),
  ];
}

export const torchTip = 0.47;
function torch(): Piece[] {
  const at = grip(-1),
    hand = only(rig, "handL"),
    axis = unit(sub(at(1, 0, 0), at(0, 0, 0))),
    side = unit(sub(at(0, 1, 0), at(0, 0, 0))),
    other = cross(axis, side),
    origin = at(0, 0, 0);
  const local = (p: V) => {
    const q = sub(p, origin);
    return { l: dot(q, axis), a: Math.atan2(dot(q, other), dot(q, side)) };
  };
  const path = curve(
    [at(-0.31, -0.004, 0.004), at(-0.15, 0.002, -0.001), at(0, 0, 0), at(0.16, 0.0015, 0.002), at(0.36, -0.002, 0)],
    26,
  );
  const shaft = tube(path, 12, (t, a) => {
    const knot = Math.exp(-(((t - 0.62) / 0.03) ** 2)) * 0.004 * (1 + Math.cos(a - 1)) + Math.exp(-(((t - 0.13) / 0.035) ** 2)) * 0.0035 * (1 + Math.cos(a + 2));
    return (t < 0.02 || t > 0.99 ? 0.004 : mix(0.0145, 0.0185, t)) + knot + 0.0016 * noise(Math.cos(a) * 2.4, Math.sin(a) * 2.4, t * 9);
  });
  // Strips of tarred linen wound round and round, loose at the edges.
  const head: Field = (x, y, z) => {
    const { l, a } = local([x, y, z]),
      body = limb(at(0.27, 0, 0), at(0.44, 0, 0), 0.0245, 0.0385)(x, y, z),
      turn = ((l * 34 + a / (Math.PI * 2) + noise(a * 1.1, l * 20, 3) * 0.16) % 1 + 1) % 1;
    return Math.max(body, l - 0.47 - 0.006 * noise(x * 90, y * 90, z * 90), 0.262 - l) - 0.0055 * turn ** 0.7 - 0.0015 * noise(x * 160, y * 160, z * 160);
  };
  const low = at(0.24, 0, 0),
    high = at(0.5, 0, 0),
    wrap = reduce(
      cast(head, low.map((x, k) => Math.min(x, high[k]) - 0.06) as V, low.map((x, k) => Math.max(x, high[k]) + 0.06) as V, 0.0042),
      1500,
      0.0008,
    );
  const run = () => axis;
  return [
    piece(shaft, "wood", hand, { flow: run, wear: (v) => smooth(0.16, 0.32, local(v.p).l) * 0.8 }),
    piece(wrap, "linen", hand, {
      flow: (v) => unit(add(cross(axis, v.n), axis, 0.18)),
      wear: (v) => smooth(0.29, 0.44, local(v.p).l + noise(v.p[0] * 60, v.p[1] * 60, v.p[2] * 60) * 0.03),
    }),
  ];
}

// ---- the body

const armBones = (s: string) => closest(rig, ["chest", "clav" + s, "arm" + s, "fore" + s, "hand" + s], { chest: [0, 1.4, 0.02] }, 6);
const legBones = (s: string) => closest(rig, ["hips", "thigh" + s, "shin" + s, "foot" + s], { hips: [0, 0.9, 0.012] }, 6);

function body(): Piece[] {
  const list: Piece[] = [];
  const trunk = closest(rig, ["hips", "spine", "chest", "neck"], { neck: [0, 1.56, 0.02], chest: [0, 1.44, 0.02], hips: [0, 0.9, 0.012] }, 4);
  const rucked: Field = (x, y, z) =>
    torso(x, y, z) -
    0.0045 * smooth(1.2, 1.04, y) * Math.sin(y * 92 + noise(x * 9, y * 5, z * 9) * 5) -
    0.0035 * noise(x * 22, y * 14, z * 22);
  list.push(
    piece(reduce(cast(rucked, [-0.27, 0.86, -0.17], [0.27, 1.57, 0.18], 0.0085), 2200, 0.002), "coat", trunk, {
      wear: () => 0,
    }),
  );
  // Belt, buckle and the strap across the chest.
  const belt: Field = (x, y, z) => {
    const dip = y - 1.008 + 0.012 * smooth(0, -0.12, z);
    return -Math.min(0.0095 - torso(x, y, z), 0.0235 - Math.abs(dip)) - 0.001;
  };
  const outer = trim(cast(belt, [-0.19, 0.96, -0.15], [0.19, 1.05, 0.17], 0.0055), (v) => torso(...v.p) > 0.0045);
  list.push(piece(reduce(outer, 700, 0.001), "leather", trunk, { flow: () => [1, 0, 0], wear: () => 0.35 }));
  const n = unit([0.62, 0.74, 0.1]),
    strapAt: V = [0.0, 1.22, 0];
  const strap: Field = (x, y, z) =>
    -Math.min(0.0085 - torso(x, y, z), 0.019 - Math.abs((x - strapAt[0]) * n[0] + (y - strapAt[1]) * n[1] + (z - strapAt[2]) * n[2])) - 0.001;
  list.push(
    piece(
      reduce(trim(cast(strap, [-0.21, 0.98, -0.17], [0.21, 1.46, 0.0], 0.0055), (v) => torso(...v.p) > 0.0045), 800, 0.001),
      "leather",
      trunk,
      { flow: () => unit([0.74, -0.62, 0]), wear: () => 0.55 },
    ),
  );
  const front = -0.1165;
  const buckle = blend(
    0.003,
    carve(
      0.002,
      slab([0.012, 1.0, front], [0.0265, 0.0275, 0.0045], 0.006, [-0.12, 0, 0]),
      slab([0.015, 1.0, front], [0.0165, 0.0185, 0.02], 0.003),
    ),
    limb([-0.004, 1.0, front - 0.003], [0.036, 1.0, front - 0.006], 0.0028, 0.0022),
  );
  list.push(
    piece(reduce(cast(buckle, [-0.03, 0.96, front - 0.02], [0.05, 1.04, front + 0.02], 0.0028), 420, 0.0004), "brass", only(rig, "hips")),
  );
  // The loose end of the belt, hanging.
  const end = curve([[-0.022, 1.004, -0.124], [-0.036, 0.985, -0.137], [-0.044, 0.93, -0.15], [-0.05, 0.86, -0.166], [-0.052, 0.8, -0.176]], 12);
  const tongue = sheet(4, 12, (u, v) => {
    const p = end[Math.round(v * 12)],
      w = 0.0175 * (v > 0.95 ? 0.4 : 1),
      k = u * 2 - 1;
    return [p[0] + k * w, p[1] - (v > 0.95 ? 0 : 0) + Math.abs(k) * 0.002, p[2] - (1 - k * k) * 0.002];
  });
  list.push(piece(tongue, "leather", skirtBones, { wear: () => 0.35 }));
  const pouch = blend(
    0.006,
    slab([0.142, 0.925, -0.052], [0.026, 0.047, 0.043], 0.018, [0, -0.35, 0.1]),
    slab([0.148, 0.945, -0.054], [0.0275, 0.03, 0.046], 0.012, [0, -0.35, 0.14]),
  );
  list.push(
    piece(reduce(cast(pouch, [0.08, 0.86, -0.13], [0.21, 1.0, 0.03], 0.0055), 520, 0.001), "leather", skirtBones, { wear: () => 0.7 }),
    piece(reduce(cast(ball([0.177, 0.935, -0.066], 0.0085), [0.15, 0.9, -0.09], [0.2, 0.96, -0.04], 0.005), 60), "brass", skirtBones),
  );

  list.push(
    piece(reduce(skirts(), 2300, 0.0022), "coat", skirtBones, {
      hem: (v) => smooth(0.72, 1, v.uv![1]),
      wear: (v) => smooth(0.45, 1, v.uv![1]),
    }),
  );

  for (const s of [-1, 1]) {
    const e = s < 0 ? "L" : "R",
      side = (x: number) => x * s;
    // Loose trousers, bagged over the boot tops.
    const hip = joint("thigh" + e),
      knee = joint("shin" + e),
      ankle = joint("foot" + e);
    const trouser: Field = (x, y, z) => {
      const d = blend(
        0.03,
        limb([side(0.082), 0.92, 0.014], [side(0.108), 0.56, 0.002], 0.088, 0.066),
        limb([side(0.108), 0.56, 0.002], [side(0.114), 0.43, 0.008], 0.066, 0.062),
        egg([side(0.112), 0.455, 0.006], [0.07, 0.035, 0.07]),
      )(x, y, z);
      return d - 0.0042 * Math.sin(y * 105 + noise(x * 12, y * 6, z * 12) * 6) * smooth(0.62, 0.46, y) - 0.004 * noise(x * 18, y * 9, z * 18);
    };
    list.push(piece(reduce(cast(trouser, ...around([hip[0], 0.69, 0], [0.12, 0.32, 0.13]), 0.0085), 700, 0.002), "wool", legBones(e), { wear: (v) => smooth(0.65, 0.42, v.p[1]) * 0.6 }));

    const boot: Field = (x, y, z) => {
      const leg = blend(
        0.03,
        limb([side(0.113), 0.415, 0.01], [side(0.117), 0.27, 0.022], 0.0655, 0.0585),
        limb([side(0.117), 0.27, 0.022], [side(0.12), 0.11, 0.03], 0.058, 0.0445),
      );
      const foot = blend(
        0.032,
        limb([side(0.12), 0.066, 0.042], [side(0.12), 0.052, 0.05], 0.05, 0.047),
        limb([side(0.121), 0.078, 0.0], [side(0.129), 0.045, -0.098], 0.05, 0.043),
        egg([side(0.131), 0.036, -0.122], [0.046, 0.034, 0.058]),
      );
      let d = blend(0.03, leg, foot)(x, y, z);
      // Creases where the ankle bends, and slack in the shaft.
      d -= 0.0038 * Math.sin(y * 150 + z * 40 + noise(x * 20, y * 8, z * 20) * 4) * smooth(0.21, 0.15, y) * smooth(0.05, 0.1, y);
      d -= 0.003 * noise(x * 26, y * 16, z * 26);
      return Math.max(d, 0.004 - y);
    };
    list.push(
      piece(
        reduce(cast(boot, ...around([ankle[0], 0.21, -0.03], [0.09, 0.23, 0.16]), 0.0068), 1500, 0.0014),
        "leather",
        closest(rig, ["shin" + e, "foot" + e, "toe" + e], { ["toe" + e]: [side(0.13), 0.03, -0.17], ["foot" + e]: [side(0.13), 0.035, -0.09] }, 5),
        { wear: (v) => smooth(0.24, 0.02, v.p[1]) },
      ),
    );
    const sole: Field = (x, y, z) =>
      Math.max(boot(x, Math.max(y, 0.02), z) - 0.006, y - 0.016, -y - 0.002, 0.012 - Math.abs(z - 0.012) - smooth(0.004, 0.009, y));
    list.push(
      piece(
        reduce(cast(sole, ...around([ankle[0], 0.012, -0.05], [0.08, 0.03, 0.16]), 0.0055), 420, 0.0012),
        "leather",
        closest(rig, ["foot" + e, "toe" + e], { ["toe" + e]: [side(0.13), 0.03, -0.17] }, 5),
        { wear: () => 1 },
      ),
    );
    // The turned-down cuff.
    const cuff: Field = (x, y, z) => {
      const c = limb([side(0.1125), 0.45, 0.008], [side(0.115), 0.34, 0.016], 0.0765, 0.0735)(x, y, z),
        lip = 0.012 * noise(Math.atan2(x - side(0.114), z) * 2.2, 3, 1);
      return Math.max(Math.abs(c + 0.004) - 0.0042, y - 0.437 - lip * 0.6, 0.352 + lip - y) - 0.0016;
    };
    list.push(
      piece(reduce(cast(cuff, ...around([side(0.114), 0.4, 0.01], [0.1, 0.07, 0.1]), 0.0052), 700, 0.0012), "leather", only(rig, "shin" + e), { wear: () => 0.6 }),
    );
    // Straps round the instep and the shaft.
    for (const [y, tilt] of [
      [0.128, 0.42],
      [0.275, 0.06],
    ]) {
      const c: V = [side(0.12), y, 0.02],
        band: Field = (x, q, z) => -Math.min(0.0065 - boot(x, q, z), 0.0105 - Math.abs(q - y - (z - c[2]) * tilt)) - 0.001;
      list.push(
        piece(
          reduce(trim(cast(band, ...around(c, [0.08, 0.06, 0.09]), 0.0052), (v) => boot(...v.p) > 0.003), 260, 0.001),
          "leather",
          closest(rig, ["shin" + e, "foot" + e], {}, 5),
          { flow: () => [1, 0, 0], wear: () => 0.45 },
        ),
        piece(
          reduce(cast(slab([side(0.172), y + 0.002, 0.012], [0.005, 0.0125, 0.0105], 0.003), ...around([side(0.172), y, 0.012], [0.02, 0.025, 0.025]), 0.004), 80),
          "brass",
          closest(rig, ["shin" + e, "foot" + e], {}, 5),
        ),
      );
    }
    // A plate over each knee.
    const k: V = [knee[0], knee[1] + 0.012, knee[2] - 0.012];
    const cap = blend(0.012, egg([k[0], k[1], k[2] - 0.026], [0.054, 0.062, 0.045]), egg([k[0] + side(0.052), k[1], k[2] + 0.012], [0.02, 0.046, 0.044]));
    const plate: Field = (x, y, z) =>
      Math.max(skinOf(cap, 0.0026)(x, y, z), z - k[2] - 0.012 - 0.02 * smooth(0, 0.06, side(x) - side(k[0]))) - 0.001 - 0.003 * Math.exp(-(((x - k[0]) / 0.006) ** 2));
    list.push(
      piece(reduce(cast(plate, ...around([k[0], k[1], k[2] - 0.02], [0.1, 0.09, 0.09]), 0.0046), 650, 0.001), "steel", closest(rig, ["thigh" + e, "shin" + e], {}, 1.5), { wear: () => 0.8 }),
    );

    // ---- arms
    const arms = armBones(e),
      cloth = sleeve(s),
      shoulder = joint("arm" + e),
      elbow = joint("fore" + e),
      wrist = joint("hand" + e);
    const wrinkled: Field = (x, y, z) => {
      const t = dot(sub([x, y, z], elbow), unit(sub(wrist, shoulder)));
      return cloth(x, y, z) - 0.0042 * Math.sin(t * 118 + noise(x * 14, y * 14, z * 14) * 4.5) * smooth(0.11, 0.02, Math.abs(t)) - 0.0035 * noise(x * 20, y * 20, z * 20);
    };
    const inBracer = (p: V) => dot(sub(p, elbow), sub(wrist, elbow)) / dot(sub(wrist, elbow), sub(wrist, elbow));
    list.push(
      piece(
        reduce(trim(cast(wrinkled, ...around(middle(shoulder, wrist), [0.18, 0.31, 0.12]), 0.0078), (v) => inBracer(v.p) < 0.4), 1000, 0.0016),
        "wool",
        arms,
        { flow: () => unit(sub(wrist, elbow)) },
      ),
    );
    const forearm = limb(mix3(elbow, wrist, 0.22), mix3(elbow, wrist, 1.0), 0.0535, 0.0395);
    const bracer: Field = (x, y, z) => {
      const t = inBracer([x, y, z]),
        lip = 0.0035 * (Math.exp(-(((t - 0.25) / 0.022) ** 2)) + Math.exp(-(((t - 0.97) / 0.022) ** 2)));
      return Math.max(Math.abs(forearm(x, y, z)) - 0.0032, (0.235 - t) * 0.24, (t - 0.985) * 0.24) - 0.0012 - lip;
    };
    list.push(
      piece(reduce(cast(bracer, ...around(mix3(elbow, wrist, 0.62), [0.1, 0.15, 0.1]), 0.0048), 1000, 0.0009), "leather", closest(rig, ["fore" + e, "hand" + e], {}, 7), {
        flow: () => unit(sub(wrist, elbow)),
        wear: () => 0.4,
      }),
    );
    for (const t0 of [0.42, 0.78]) {
      const c = mix3(elbow, wrist, t0),
        ring: Field = (x, y, z) => Math.max(Math.abs(forearm(x, y, z) - 0.0052) - 0.0026, Math.abs(inBracer([x, y, z]) - t0) * 0.24 - 0.0088) - 0.0008,
        out = unit(add([side(1), 0, -0.55], unit(sub(wrist, elbow)), -dot([side(1), 0, -0.55], unit(sub(wrist, elbow))))),
        r = mix(0.0535, 0.0395, (t0 - 0.22) / 0.78) + 0.0065,
        b = add(c, out, r);
      const across = cross(out, unit(sub(wrist, elbow))),
        long = unit(sub(wrist, elbow));
      const frame = join(
        ...[
          [1, 1, 1, -1],
          [1, -1, -1, -1],
          [-1, -1, -1, 1],
          [-1, 1, 1, 1],
        ].map(([p, q, u, w]) =>
          tube(
            [add(add(b, across, p * 0.0115), long, q * 0.0125), add(add(b, across, u * 0.0115), long, w * 0.0125)],
            6,
            () => 0.0024,
          ),
        ),
      );
      list.push(
        piece(reduce(cast(ring, ...around(c, [0.075, 0.06, 0.075]), 0.0045), 420, 0.0008), "leather", only(rig, "fore" + e), { wear: () => 0.75 }),
        piece(frame, "brass", only(rig, "fore" + e)),
      );
    }
    const hand = fist(s);
    list.push(
      piece(reduce(cast(hand, ...around(add(wrist, unit(sub(wrist, elbow)), 0.055), [0.1, 0.1, 0.1]), 0.0036), 1500, 0.0009), "leather", closest(rig, ["fore" + e, "hand" + e], { ["hand" + e]: add(wrist, unit(sub(wrist, elbow)), 0.1) }, 8), {
        flow: () => unit(sub(wrist, elbow)),
        wear: () => 0.2,
      }),
    );
  }

  // The sword arm wears mail under three steel plates.
  {
    const shoulder = joint("armR"),
      elbow = joint("foreR"),
      along = unit(sub(elbow, shoulder)),
      arm = sleeve(1),
      reachOf = (p: V) => dot(sub(p, shoulder), along);
    const mail: Field = (x, y, z) => {
      const t = reachOf([x, y, z]),
        w = Math.atan2(z - 0.02, x - 0.25);
      return Math.max(arm(x, y, z) - 0.0105 - 0.0022 * noise(x * 26, y * 26, z * 26) - 0.006 * smooth(0.1, 0.19, t), t - 0.2 - 0.008 * Math.sin(w * 7), -0.03 - t) - 0.001;
    };
    list.push(
      piece(reduce(trim(cast(mail, ...around(mix3(shoulder, elbow, 0.45), [0.15, 0.2, 0.12]), 0.0062), (v) => arm(...v.p) > 0.004), 900, 0.0012), "mail", armBones("R"), {
        flow: () => along,
      }),
    );
    [
      [0.0, 0.112, 0.1, "clavR"],
      [0.068, 0.099, 0.052, "armR"],
      [0.112, 0.09, 0.044, "armR"],
    ].forEach(([t0, r, tall, on], i) => {
      const c = add(add(shoulder, along, t0 as number), [0.006, i ? 0.0 : 0.004, 0]),
        dome = i
          ? limb(add(c, along, -0.05), add(c, along, 0.05), (r as number) - 0.006, (r as number) + 0.0015)
          : egg(add(c, along, 0.024), [r as number, 0.098, 0.1], [0, 0, 0.42]);
      const lame: Field = (x, y, z) => {
        const t = reachOf([x, y, z]) - (t0 as number),
          inner = x * 0.9 + y * 0.42;
        const edge = 0.0036 * Math.exp(-(((t - (tall as number) * 0.52) / 0.0055) ** 2));
        return (
          Math.max(
            Math.abs(dome(x, y, z)) - 0.0022,
            t - (tall as number) * 0.55 + 0.012 * smooth(0.02, 0.09, Math.abs(z - 0.018)),
            -(tall as number) * (i ? 0.45 : 1.2) - t,
            i ? 0.105 + 0.62 - inner - 0.01 : 0.725 - inner,
          ) - 0.0012 - edge
        );
      };
      list.push(
        piece(reduce(cast(lame, ...around(add(c, along, 0.01), [0.15, 0.14, 0.135]), 0.0048), i ? 800 : 1100, 0.0009), "steel", only(rig, on as string), { flow: () => along, wear: () => 0.75 }),
      );
    });
    const rivets = [-0.05, 0.018, 0.08].map((z): Mesh => {
      const d: V = unit([0.75, 0.45, (z - 0.018) * 9]),
        r = rest(shoulder, d, egg(add(add(shoulder, [0.006, 0.004, 0]), along, 0.024), [0.112, 0.098, 0.1], [0, 0, 0.42]), 0.003);
      return cast(ball(add(shoulder, d, r), 0.0052), ...around(add(shoulder, d, r), [0.009, 0.009, 0.009]), 0.003);
    });
    list.push(piece(reduce(join(...rivets), 120), "brass", only(rig, "clavR")));
  }

  // Cape and cloak, the first things seen from any side.
  list.push(
    piece(reduce(mantle(), 3000, 0.0016), "dyed", closest(rig, ["chest", "clavL", "clavR", "armL", "armR"], { chest: [0, 1.3, 0.02], armL: [-0.25, 1.28, 0.02], armR: [0.25, 1.28, 0.02] }, 3), {
      hem: (v) => smooth(0.8, 1, v.uv![1]),
      wear: (v) => smooth(0.7, 1, v.uv![1]) * 0.4,
    }),
    piece(reduce(cloak(), 4300, 0.0022), "dyed", cloakBones, {
      hem: (v) => Math.max(smooth(0.8, 1, v.uv![1]), smooth(0.05, 0, Math.min(v.uv![0], 1 - v.uv![0])) * 0.7),
      wear: (v) => smooth(0.5, 1, v.uv![1]),
    }),
  );
  // A round clasp holds it closed.
  const at: V = [0.0, 1.425, -0.112];
  const clasp = blend(0.003, carve(0.002, egg(at, [0.021, 0.021, 0.007], [-0.45, 0, 0]), egg(add(at, [0, 0.002, -0.006]), [0.0135, 0.0135, 0.0045], [-0.45, 0, 0])), egg(add(at, [0, 0.001, -0.003]), [0.0075, 0.0075, 0.006], [-0.45, 0, 0]));
  list.push(piece(reduce(cast(clasp, ...around(at, [0.03, 0.03, 0.02]), 0.0028), 360, 0.0004), "brass", only(rig, "chest")));

  list.push(...sword(), ...torch());
  return list;
}

// ---- heads

const skull = blend(
  0.03,
  egg([0, 1.683, 0.004], [0.075, 0.094, 0.095]),
  egg([0, 1.612, -0.032], [0.051, 0.055, 0.057]),
  limb([0, 1.47, 0.03], [0, 1.6, 0.014], 0.059, 0.055),
);
const face = carve(
  0.008,
  blend(
    0.012,
    skull,
    mirror(limb([0.012, 1.6865, -0.0885], [0.044, 1.687, -0.073], 0.0105, 0.0095)),
    mirror(egg([0.043, 1.645, -0.066], [0.022, 0.016, 0.022])),
    chain([[0, 1.684, -0.0905], [0, 1.66, -0.1015], [0, 1.6415, -0.11]], [0.0085, 0.009, 0.0118], 0.006),
    mirror(egg([0.0098, 1.6395, -0.1005], [0.0068, 0.0062, 0.009])),
  ),
  mirror(egg([0.0305, 1.6655, -0.095], [0.0185, 0.0088, 0.0205], [0, -0.3, 0])),
);
const headBones = closest(rig, ["chest", "neck", "head"], { chest: [0, 1.44, 0.02], head: [0, 1.76, 0] }, 5);

function person(top: number): Piece[] {
  const list: Piece[] = [
    piece(
      reduce(trim(cast(face, [-0.1, 1.58, -0.14], [0.1, 1.8, 0.12], 0.0038), (v) => v.p[1] < top && v.p[2] < 0.01 && v.p[1] > 1.62), 1500, 0.0006),
      "skin",
      only(rig, "head"),
      { wear: (v) => smooth(0.02, 0.008, Math.hypot(Math.abs(v.p[0]) - 0.0305, (v.p[1] - 1.667) * 1.5, (v.p[2] + 0.082) * 0.7)) },
    ),
  ];
  for (const s of [-1, 1]) {
    const c: V = [s * 0.0305, 1.6645, -0.0665];
    list.push(
      piece(reduce(cast(ball(c, 0.0118), ...around(c, [0.016, 0.016, 0.016]), 0.003), 160), "eye", only(rig, "head"), {
        wear: (v) => dot(unit(sub(v.p, c)), unit([s * 0.05, -0.04, -1])),
      }),
    );
  }
  return list;
}
// Cloth pulled up over the nose.
function veil(top = 1.652): Piece {
  const f: Field = (x, y, z) => {
    const pulled = blend(0.022, skull, chain([[0, 1.66, -0.1], [0, 1.638, -0.112], [0, 1.6, -0.092]], [0.0075, 0.0125, 0.012], 0.01)),
      line = top - 0.02 * smooth(0, 0.075, Math.abs(x)) + 0.004 * noise(x * 50, 2, 1);
    const d = pulled(x, y, z) - 0.0065 - 0.0032 * crease(y * 62 + Math.abs(x) * 38 + noise(x * 18, y * 10, 2) * 2.4) * smooth(1.66, 1.62, y);
    return Math.max(d, y - line);
  };
  return piece(
    reduce(trim(cast(f, [-0.1, 1.5, -0.14], [0.1, 1.68, 0.06], 0.0046), (v) => v.p[2] < 0.04), 900, 0.001),
    "wool",
    headBones,
    { wear: () => 0.3 },
  );
}

// Loops of heavy cloth lying round the neck, each sagging in its own way.
function coils(loops: [y: number, wide: number, deep: number, r: number, tilt: number, seed: number][], shift = 0.02): Field {
  const parts = loops.map(([y, wide, deep, r, tilt, seed]): Field => {
    return (x, q, z) => {
      const a = Math.atan2(x, -(z - shift)),
        w = 1 / Math.hypot(Math.sin(a) / wide, Math.cos(a) / deep),
        l = Math.hypot(x, z - shift),
        h = y + tilt * Math.cos(a) + 0.013 * noise(Math.sin(a) * 1.7, Math.cos(a) * 1.7, seed) + 0.006 * Math.sin(a * 3 + seed),
        thick = r * (1 + 0.28 * noise(Math.sin(a) * 2.2 + 5, Math.cos(a) * 2.2, seed * 2)),
        // Folds run along the loop and drift across it.
        turn = Math.atan2(q - h, l - w);
      return (
        Math.hypot((l - w) * 1.12, (q - h) * 0.86) -
        thick -
        0.0052 * crease(turn * 2 + a * 1.6 + noise(Math.sin(a) * 2, Math.cos(a) * 2, seed + 7) * 3)
      );
    };
  });
  // The neck itself is wrapped too, so nothing shows between the loops.
  const top = loops[0],
    low = loops[loops.length - 1];
  return blend(0.011, ...parts, limb([0, top[0] - 0.004, shift], [0, low[0], shift], top[1] - top[3] * 0.35, low[2] - low[3] * 0.4));
}
const bandFlow = (v: Vertex): V => unit(add([v.p[2] - 0.02, 0, -v.p[0]], v.n, 0));

const cowlOf = (deep: number, high: number) =>
  blend(
    0.055,
    egg([0, 1.69, 0.018], [0.108, 0.12 + high, 0.122]),
    egg([0, 1.7, -0.05 - deep * 0.5], [0.1, 0.112 + high * 0.6, 0.085 + deep * 0.5]),
    // Slack at the back, sinking towards the shoulders.
    limb([0, 1.735 + high, 0.07], [0, 1.6, 0.105], 0.078, 0.07),
    limb([0, 1.61, 0.03], [0, 1.52, 0.034], 0.1, 0.118),
  );
function hood(deep: number, high: number): Mesh {
  // One generous bag of cloth, and a face-shaped opening.
  const bag = cowlOf(deep, high);
  const folds: Field = (x, y, z) => {
    const a = Math.atan2(y - 1.67, z + 0.11 + deep),
      s = Math.abs(x);
    const sweep = crease(a * 5.4 + s * 16 + noise(x * 9, y * 9, z * 9) * 1.5) * 0.0052 * smooth(-0.14, -0.02, z),
      neck = crease(y * 44 + a * 1.4 + noise(x * 11, y * 5, z * 11) * 2) * 0.006 * smooth(1.63, 1.57, y),
      slack = crease(y * 27 - s * 20 + noise(x * 8, y * 8, 4) * 2.2) * 0.0055 * smooth(0.04, 0.1, z) * smooth(1.79, 1.72, y),
      seam = -0.0028 * Math.exp(-((x / 0.0045) ** 2)) * smooth(1.68, 1.74, y);
    return sweep + neck + slack + seam + 0.003 * noise(x * 24, y * 24, z * 24);
  };
  const shape = grow(bag, folds),
    opening = blend(
      0.03,
      egg([0, 1.664, -0.165 - deep], [0.079, 0.1, 0.15]),
      egg([0, 1.6, -0.17 - deep * 0.5], [0.055, 0.075, 0.12]),
    );
  const f: Field = (x, y, z) => {
    const d = shape(x, y, z),
      o = opening(x, y, z),
      rim = 0.0045 * Math.exp(-((o / 0.009) ** 2));
    return Math.max(Math.abs(d + 0.007) - 0.0062, 0.0015 - o, 1.505 + 0.014 * noise(x * 14, 1, z * 14) - y) - 0.0012 - rim;
  };
  return reduce(cast(bound([0, 1.68, 0], 0.34, f), [-0.15, 1.48, -0.2 - deep], [0.15, 1.9 + high, 0.24], 0.0056), 4600, 0.0013);
}
const lining = (v: Vertex) => {
  // Everything that faces the wearer sinks into shadow.
  const c: V = [0, clamp(v.p[1], 1.6, 1.7), 0.01],
    o = sub(v.p, c);
  return smooth(0.05, -0.3, dot(unit(o), v.n));
};

const collar = (loops: Parameters<typeof coils>[0], triangles: number, high: V): Mesh =>
  reduce(cast(coils(loops), [-high[0], high[1], -high[0]], [high[0], high[2], high[0] + 0.03], 0.0056), triangles, 0.0012);

function antlers(): Piece[] {
  const list: Mesh[] = [];
  for (const s of [-1, 1]) {
    const flipped = (p: V): V => [p[0] * s, p[1], p[2]];
    const beam = curve(
      ([
        [0.066, 1.772, -0.012],
        [0.108, 1.83, 0.022],
        [0.182, 1.892, 0.06],
        [0.252, 1.972, 0.062],
        [0.285, 2.068, 0.018],
        [0.268, 2.156, -0.048],
        [0.236, 2.212, -0.09],
      ] as V[]).map(flipped),
      34,
    );
    const rough = (t: number, a: number, k: number) =>
      1 + 0.1 * Math.cos(a * 3 + t * 5 + k) + 0.13 * noise(Math.cos(a) * 1.8 + k, Math.sin(a) * 1.8, t * 13);
    list.push(
      tube(beam, 10, (t, a) => (0.0172 * (1 - t) ** 0.62 + 0.0022) * rough(t, a, 0) + 0.0075 * Math.exp(-(((t - 0.045) / 0.022) ** 2)) * (1 + 0.3 * Math.cos(a * 7))),
    );
    // Brow tine first, then the ones that sweep forward and the crown.
    const tines: [number, V, V, number][] = [
      [3, [0.098, 1.85, -0.082], [0.094, 1.925, -0.142], 0.0112],
      [12, [0.204, 1.985, -0.004], [0.19, 2.058, -0.052], 0.0102],
      [21, [0.318, 2.07, 0.098], [0.352, 2.152, 0.108], 0.0096],
      [27, [0.33, 2.158, 0.028], [0.368, 2.238, 0.006], 0.0082],
      [30, [0.25, 2.21, -0.012], [0.226, 2.282, -0.006], 0.0068],
    ];
    for (const [i, a, b, r] of tines)
      list.push(tube(curve([beam[i], flipped(a), flipped(b)], 10), 7, (t, q) => (r * (1 - t) ** 0.7 + 0.0012) * rough(t, q, i)));
  }
  const all = join(...list);
  return [
    piece(all, "bone", only(rig, "head"), {
      wear: (v) => smooth(1.95, 1.78, v.p[1]),
      flow: (v) => unit(add([v.p[0], 1, 0], v.n, -dot([v.p[0], 1, 0], v.n))),
    }),
  ];
}

function sallet(): Piece[] {
  const list: Piece[] = [];
  // Everything about the helm comes to a soft ridge along the middle.
  const ridged =
    (f: Field, sharp: number): Field =>
    (x, y, z) =>
      f(Math.sqrt(x * x + 0.00002) + sharp * 0, y, z) - sharp * Math.exp(-Math.abs(x) / 0.011);
  const dome = blend(
    0.035,
    egg([0, 1.695, 0.004], [0.097, 0.112, 0.119]),
    egg([0, 1.672, -0.045], [0.089, 0.082, 0.09]),
    // The long tail sweeps down and away from the neck.
    chain(
      [
        [0, 1.67, 0.06],
        [0, 1.632, 0.13],
        [0, 1.598, 0.205],
      ],
      [0.092, 0.075, 0.03],
      0.05,
    ),
  );
  const lames = (y: number, z: number) => {
    const t = (z - 0.075 - (y - 1.65) * 0.35) / 0.042;
    return t < 0 || t > 3.4 ? 0 : 0.0046 * (1 - (t % 1)) * smooth(0, 0.12, t % 1);
  };
  const flutes: Field = (x, y, z) => {
    const a = Math.atan2(x, 0.09 + Math.max(0, y - 1.66)) * 1.0;
    return 0.0017 * Math.cos(a * 22) * smooth(-0.02, 0.04, z) * smooth(0.12, 0.07, z) * smooth(1.69, 1.73, y);
  };
  const helm = ridged((x, y, z) => dome(x, y, z) - lames(y, z) - flutes(x, y, z), 0.0052);
  const slit = (x: number, y: number, z: number) => Math.max(Math.abs(y - 1.6685 - 0.05 * Math.abs(x)) - 0.0046, z + 0.035, Math.abs(x) - 0.083);
  const brim = (x: number, z: number) => 1.626 - 0.045 * smooth(0.02, 0.22, z) + 0.012 * smooth(-0.06, -0.13, z) + 0.004 * smooth(0, 0.09, Math.abs(x));
  const shell: Field = (x, y, z) => {
    const d = helm(x, y, z),
      e = y - brim(x, z),
      roll = 0.0028 * Math.exp(-((e / 0.0052) ** 2)),
      // A second plate, the visor, pivots over the brow.
      visor = 0.0036 * smooth(1.7135, 1.7105, y - 0.16 * Math.max(0, z + 0.02) + 0.03 * Math.abs(x)) * smooth(0.043, 0.04, z);
    return -Math.min(-Math.max(Math.abs(d + 0.004) - 0.0044, -e) + roll + visor, slit(x, y, z) + 0.0004);
  };
  const plates = reduce(cast(shell, [-0.13, 1.56, -0.16], [0.13, 1.83, 0.26], 0.0042), 5200, 0.0007, 0.5);
  list.push(
    piece(plates, "steel", only(rig, "head"), {
      flow: () => [0, 0, 1],
      wear: (v) => 0.45 + 0.55 * smooth(1.7, 1.6, v.p[1]) * 0.6,
    }),
  );
  // Darkness behind the sight.
  list.push(
    piece(reduce(cast(grow(dome, -0.013), [-0.12, 1.6, -0.15], [0.12, 1.76, 0.03], 0.012), 200, 0.004), "wool", only(rig, "head"), { wear: () => 1 }),
  );
  const bevor: Field = (x, y, z) => {
    const chin = blend(0.03, egg([0, 1.612, -0.034], [0.094, 0.07, 0.106]), limb([0, 1.585, -0.006], [0, 1.5, 0.004], 0.086, 0.104))(x, y, z),
      step = 0.004 * smooth(1.578, 1.5745, y + 0.12 * z) + 0.004 * smooth(1.546, 1.5425, y + 0.1 * z);
    return Math.max(Math.abs(chin - step - 0.0055 * Math.exp(-Math.abs(x) / 0.012) * smooth(0, -0.06, z)) - 0.003, y - 1.642 + 0.02 * smooth(-0.05, 0.04, z), 1.505 - y) - 0.0012;
  };
  list.push(
    piece(reduce(cast(bevor, [-0.13, 1.49, -0.17], [0.13, 1.67, 0.13], 0.0046), 1700, 0.0008, 0.5), "steel", closest(rig, ["chest", "neck", "head"], { chest: [0, 1.4, 0.02], head: [0, 1.7, 0] }, 4), {
      wear: () => 0.7,
    }),
  );
  const flare: Field = (x, y, z) => {
    const r = blend(0.03, egg([0, 1.478, 0.014], [0.158, 0.05, 0.134]), limb([0, 1.48, 0.012], [0, 1.56, 0.004], 0.112, 0.1))(x, y, z),
      front = 0.03 * smooth(0.02, -0.1, z);
    const lip = 0.003 * Math.exp(-(((y - 1.468 + front) / 0.004) ** 2));
    return Math.max(Math.abs(r) - 0.0028, 1.466 - front - y, y - 1.535) - 0.001 - lip;
  };
  list.push(piece(reduce(cast(flare, [-0.18, 1.42, -0.16], [0.18, 1.55, 0.17], 0.005), 1100, 0.0009, 0.5), "steel", only(rig, "chest"), { wear: () => 0.7 }));
  // Rivets round the brow, and the pivots of the visor.
  const studs: Mesh[] = [];
  for (const s of [-1, 1])
    for (const [a, y, r] of [
      [0.28, 1.722, 0.0042],
      [0.62, 1.72, 0.0042],
      [0.98, 1.716, 0.0042],
      [1.36, 1.7, 0.0085],
      [2.0, 1.645, 0.0042],
      [2.4, 1.635, 0.0042],
    ]) {
      const d: V = [Math.sin(a) * s, 0, -Math.cos(a)],
        l = rest([0, y, 0.01], d, helm, 0.003),
        c: V = [d[0] * l, y, 0.01 + d[2] * l];
      studs.push(cast(ball(c, r), ...around(c, [r + 0.004, r + 0.004, r + 0.004]), r * 0.6));
    }
  list.push(piece(reduce(join(...studs), 500, 0.001), "brass", only(rig, "head")));
  // It sits low: nobody's neck is that long.
  for (const { mesh } of list) for (const v of mesh.v) if (v.p[1] > 1.5) v.p = [v.p[0], v.p[1] - 0.026 * smooth(1.5, 1.56, v.p[1]), v.p[2]];
  return list;
}

function tail(from: string, wide: number, seed: number): Piece {
  const points = [0, 1, 2].map((i) => joint(`tail${from}${i}`));
  const tip = add(points[2], sub(points[2], points[1]), 1.15),
    path = curve([points[0], points[1], points[2], tip], 26);
  const m = sheet(12, 26, (u, v) => {
    const p = path[Math.round(v * 26)],
      k = u * 2 - 1,
      w = wide * (0.62 + 0.5 * smooth(0, 0.35, v)) * (1 - 0.12 * v);
    const fold = crease(k * 3.2 + v * 2.4 + seed) * 0.012 * (1 - v * 0.35);
    return [
      p[0] + k * w * Math.cos(0.35) + 0.01 * noise(v * 4, seed, 1),
      p[1] - 0.012 * Math.abs(k) + 0.012 * noise(k * 3, seed, 9) * smooth(0.8, 1, v),
      p[2] + fold + k * w * Math.sin(0.35) * (seed > 1 ? -1 : 1),
    ];
  });
  even(m);
  const list = closest(rig, ["chest", `tail${from}0`, `tail${from}1`, `tail${from}2`], { chest: [0, 1.52, 0.1], [`tail${from}2`]: tip }, 3);
  return piece(m, "dyed", list, { hem: (v) => Math.max(smooth(0.72, 1, v.uv![1]), smooth(0.1, 0, Math.min(v.uv![0], 1 - v.uv![0])) * 0.75), wear: (v) => v.uv![1] * 0.5 });
}

function hair(): Piece[] {
  const scalp = (x: number, y: number, z: number) => {
    const d = grow(egg([0, 1.692, 0.008], [0.079, 0.093, 0.096]), 0.004)(x, y, z);
    // Hairline: high over the brow, low behind the ears.
    const line = 1.705 + 0.02 * smooth(0.05, 0, Math.abs(x)) - 0.09 * smooth(-0.045, 0.05, z);
    return Math.max(d - 0.004 * crease(Math.atan2(x, 0.05 + z) * 9 + noise(x * 20, y * 20, z * 20) * 2), line - y);
  };
  const locks: Mesh[] = [];
  let k = 0;
  const lock = (a: number, b: number, long: number, thick: number, lift: number) => {
    // `a` goes round from the front, `b` from the crown downwards.
    const n: V = [Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)],
      root: V = [n[0] * 0.076, 1.692 + n[1] * 0.09, 0.008 + n[2] * 0.092];
    const j = k++,
      r = (q: number) => noise(j * 3.7, q * 5.1, 0.5);
    // Swept back over the skull by the wind, then falling free of it.
    const path: V[] = [add(root, n, -0.006)],
      steps = 7,
      stray: V = [r(1) * 0.55, r(2) * 0.3, r(3) * 0.3];
    let p = add(root, n, 0.004);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      p = add(p, unit(add([n[0] * 0.35, -0.25 - 0.75 * t, 0.85 - 0.45 * t], stray)), long / steps);
      const q: V = [p[0] / 0.079, (p[1] - 1.692) / 0.093, (p[2] - 0.008) / 0.096],
        l = Math.hypot(...q),
        clear = 1 + (0.006 + lift * 0.03 + 0.02 * t * (0.5 + 0.5 * r(4))) / 0.09;
      if (l < clear) p = [p[0] * (clear / l), 1.692 + (p[1] - 1.692) * (clear / l), 0.008 + (p[2] - 0.008) * (clear / l)];
      path.push(p);
    }
    locks.push(tube(path, 5, (t, q) => thick * smooth(-0.35, 0.3, t) * (1 - t) ** 0.62 * (1 + 0.5 * Math.cos(q * 2 + j)) + 0.0003));
  };
  for (let row = 0; row < 9; row++) {
    const b = 0.12 + row * 0.2,
      n = Math.round(6 + Math.sin(Math.min(b, 1.57)) * 17);
    for (let i = 0; i < n; i++) {
      const a = ((i + (row % 2) * 0.5) / n) * Math.PI * 2,
        front = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
      if (b > 1.2 && front < 1.15) continue;
      if (b > 1.45 && front < 1.7) continue;
      const w = noise(row * 7.3, i * 3.1, 2);
      lock(a + w * 0.45, b + w * 0.14, 0.112 + 0.05 * w + (front < 1 ? -0.012 : 0), 0.0108 + 0.003 * w, 0.5 * smooth(1.3, 0.2, b));
    }
  }
  // A few strands hang over the brow.
  for (const [x, long] of [
    [-0.042, 0.062],
    [-0.024, 0.075],
    [-0.006, 0.058],
    [0.018, 0.07],
    [0.036, 0.05],
    [0.052, 0.075],
    [-0.058, 0.082],
  ]) {
    const root: V = [x * 0.8, 1.762 - Math.abs(x) * 0.35, -0.062 + Math.abs(x) * 0.5],
      path = curve([root, [x * 1.05 + 0.006, 1.752 - Math.abs(x) * 0.3, -0.1 + Math.abs(x) * 0.55], [x * 1.3 + 0.01, 1.758 - long, -0.109 + Math.abs(x) * 0.6]], 7);
    locks.push(tube(path, 5, (t, q) => 0.0058 * (1 - t) ** 0.6 * (1 + 0.5 * Math.cos(q * 2)) + 0.0004));
  }
  const cap = reduce(cast(scalp, [-0.1, 1.58, -0.12], [0.1, 1.81, 0.13], 0.006), 800, 0.0015);
  const lie = (v: Vertex) => unit(add([v.p[0] * 2, -0.4, 1], v.n, -dot([v.p[0] * 2, -0.4, 1], v.n)));
  return [piece(cap, "hair", only(rig, "head"), { flow: lie, wear: () => 0.6 }), piece(join(...locks), "hair", only(rig, "head"), { flow: lie })];
}

function heads(): Record<string, () => Piece[]> {
  const loose: Piece["bones"] = closest(rig, ["chest", "neck", "head"], { chest: [0, 1.43, 0.02], neck: [0, 1.55, 0.02], head: [0, 1.75, 0.01] }, 5);
  const wrap = (mesh: Mesh, bones = loose) => piece(mesh, "dyed", bones, { flow: bandFlow });
  const cowl = (mesh: Mesh) =>
    piece(mesh, "dyed", loose, { wear: lining, flow: (v) => unit(add([0, -1, 0.3], v.n, -dot([0, -1, 0.3], v.n))) });
  // An iron band, beaten to a low point at the brow, holds the hood down.
  const under = cowlOf(0.022, 0.006);
  const band: Field = (x, y, z) => {
    const h = under(x, y, z) - 0.0085,
      m = 1.752 + 0.012 * smooth(0, -0.12, z) - 0.02 * smooth(0, 0.12, z),
      tall = 0.0125 + 0.015 * Math.exp(-((x / 0.02) ** 2)) * smooth(0, -0.08, z);
    return Math.max(Math.abs(h) - 0.0036, Math.abs(y - m) - tall) - 0.0014 - 0.0022 * Math.exp(-(((Math.abs(y - m) - tall) / 0.004) ** 2));
  };
  return {
    hood: () => [
      cowl(hood(0.045, 0)),
      ...person(1.78),
      veil(),
      wrap(collar([[1.522, 0.128, 0.122, 0.026, -0.012, 3], [1.488, 0.158, 0.138, 0.024, -0.016, 8]], 2400, [0.21, 1.44, 1.57])),
    ],
    sallet,
    antlers: () => [
      cowl(hood(0.022, 0.006)),
      ...person(1.78),
      veil(),
      piece(reduce(cast(band, [-0.15, 1.69, -0.19], [0.15, 1.82, 0.23], 0.0048), 1300, 0.0008, 0.5), "steel", only(rig, "head"), { flow: bandFlow, wear: () => 0.85 }),
      ...antlers(),
      wrap(collar([[1.51, 0.142, 0.13, 0.028, -0.014, 5]], 1500, [0.2, 1.45, 1.56])),
    ],
    scarf: () => [
      ...person(1.8),
      veil(1.648),
      ...hair(),
      wrap(collar([[1.588, 0.098, 0.106, 0.026, -0.006, 2], [1.545, 0.128, 0.128, 0.031, -0.012, 6], [1.496, 0.155, 0.146, 0.029, -0.016, 11]], 3600, [0.22, 1.44, 1.64])),
      tail("A", 0.062, 0.5),
      tail("B", 0.05, 2.1),
    ],
  };
}

// The heads are shaded as if they sat on these shoulders.
const shoulders = () => [
  piece(cast(torso, [-0.27, 1.1, -0.17], [0.27, 1.57, 0.18], 0.02), "coat", only(rig, "chest")),
  piece(mantle(), "dyed", only(rig, "chest")),
];
export const wanderer = { body, heads, shoulders };
