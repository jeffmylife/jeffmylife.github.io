import type { BufferGeometry } from "three";
import { Builder } from "./build";
import { clamp, dice, mix, noise, smooth } from "./noise";

type V = [number, number, number];
interface Species {
  height: number;
  girth: number;
  buttress: number;
  bare: number; // share of the trunk without branches
  branches: number;
  reach: number;
  rise: number;
  crook: number;
  leaf: number; // layer in the leaf artwork, -1 for none
  card: number;
  moss: number;
  fir?: boolean;
  snag?: boolean;
  roots?: number;
}
const species: Species[] = [
  {
    height: 25,
    girth: 1.42,
    buttress: 1.25,
    bare: 0.3,
    branches: 11,
    reach: 12,
    rise: 0.55,
    crook: 1.5,
    leaf: 0,
    card: 3.3,
    moss: 1,
    roots: 8,
  },
  {
    height: 30,
    girth: 1.02,
    buttress: 1,
    bare: 0.42,
    branches: 12,
    reach: 9.5,
    rise: 0.75,
    crook: 0.95,
    leaf: 0,
    card: 3.1,
    moss: 0.85,
    roots: 7,
  },
  {
    height: 29,
    girth: 0.58,
    buttress: 0.75,
    bare: 0.4,
    branches: 13,
    reach: 7.6,
    rise: 1,
    crook: 0.55,
    leaf: 1,
    card: 2.9,
    moss: 0.4,
    roots: 5,
  },
  {
    height: 21,
    girth: 0.33,
    buttress: 0.6,
    bare: 0.36,
    branches: 11,
    reach: 5.6,
    rise: 1.1,
    crook: 0.75,
    leaf: 1,
    card: 2.6,
    moss: 0.3,
    roots: 3,
  },
  {
    height: 27,
    girth: 0.46,
    buttress: 0.6,
    bare: 0.16,
    branches: 46,
    reach: 5,
    rise: -0.2,
    crook: 0.2,
    leaf: 2,
    card: 2.5,
    moss: 0.35,
    fir: true,
    roots: 4,
  },
  {
    height: 11,
    girth: 0.66,
    buttress: 0.95,
    bare: 0.5,
    branches: 5,
    reach: 3,
    rise: 0.8,
    crook: 0.95,
    leaf: -1,
    card: 0,
    moss: 0.9,
    snag: true,
    roots: 6,
  },
  {
    height: 4.6,
    girth: 0.055,
    buttress: 0.3,
    bare: 0.14,
    branches: 10,
    reach: 1.9,
    rise: 0.9,
    crook: 0.25,
    leaf: 1,
    card: 1.35,
    moss: 0,
  },
];
export const treeKinds = species.length;
export const sapling = 6;
export const girths = species.map((s) => s.girth);
export const heights = species.map((s) => s.height);
export const crowns = species.map((s) => Math.max(s.reach * 1.18, s.girth * 5));

export interface TreeShape {
  bark: BufferGeometry;
  leaves: BufferGeometry | null;
}

// `coarse` keeps the same silhouette with a fraction of the triangles.
export function growTree(kind: number, coarse: boolean): TreeShape {
  const s = species[kind],
    random = dice(kind * 977 + 41),
    bark = new Builder(),
    leaves = new Builder();
  const spin = random() * 6.28,
    lean = (random() - 0.5) * s.crook * 1.3;
  const bow = (y: number): V => {
    const t = y / s.height;
    return [
      Math.sin(spin) * lean * t * 2.4 + s.crook * noise(t * 2.1, 0.5, kind + 3) * smooth(0, 0.25, t),
      y,
      Math.cos(spin) * lean * t * 2.4 + s.crook * noise(t * 2.1, 7.5, kind + 9) * smooth(0, 0.25, t),
    ];
  };
  const rings = coarse ? 8 : 20,
    sides = kind === sapling ? 4 : coarse ? 8 : 22,
    trunk: V[] = [];
  for (let i = 0; i <= rings; i++) trunk.push(bow(-0.7 + (s.height + 0.7) * (i / rings) ** 1.75));
  const lobes = 5 + (kind % 3),
    first = bark.count;
  const girthAt = (y: number) =>
    s.girth * (s.snag ? mix(1, 0.62, y / s.height) : mix(1, 0.08, clamp(y / s.height) ** 0.82));
  bark.tube(
    trunk,
    (t, a) => {
      const y = -0.7 + (s.height + 0.7) * t ** 1.75,
        flare = Math.exp(-Math.max(y, 0) / (s.girth * 1.25 + 0.3)) * s.buttress;
      const wave = 0.5 + 0.5 * Math.cos(a * lobes + spin + Math.sin(a * 2 + spin) * 1.3 + y * 0.18);
      const knots = coarse ? 0 : noise(Math.cos(a) * 1.6 + 5, y * 0.55 + Math.sin(a) * 1.6, kind + 20) * 0.11;
      return (
        girthAt(y) *
        (1 + flare * (0.24 + 1.15 * wave * wave) + (wave - 0.5) * 0.13 * Math.exp(-y / 9) + knots)
      );
    },
    sides,
    {
      data: [0, 0, 0, s.moss],
      around: Math.max(1, Math.round((s.girth * 6.28) / 1.7)),
      along: 1 / 1.7,
      cap: true,
    },
  );
  if (kind !== sapling) bark.smoothFrom(first, sides);
  if (!coarse)
    for (let r = 0; r < (s.roots ?? 0); r++) {
      const a = (r / s.roots!) * 6.28 + random() * 0.7,
        length = s.girth * (2.6 + random() * 2.6),
        points: V[] = [];
      let turn = a;
      let x = Math.cos(a) * s.girth * 0.7,
        z = Math.sin(a) * s.girth * 0.7;
      for (let q = 0; q <= 7; q++) {
        const t = q / 7;
        points.push([
          x,
          s.girth * 0.55 * (1 - t) ** 2 - 0.08 - t * t * 0.34 + Math.sin(q * 2.1 + a) * 0.05,
          z,
        ]);
        turn += (random() - 0.5) * 0.75;
        x += (Math.cos(turn) * length) / 7;
        z += (Math.sin(turn) * length) / 7;
      }
      const thick = s.girth * (0.17 + random() * 0.12);
      bark.tube(points, (t) => thick * (1 - t * 0.72), 7, { data: [0, 0, 0, s.moss], around: 1, along: 0.6 });
    }

  // Leaves lit as one rounded crown look far softer than flat cards.
  const middle = s.height * mix(s.bare, 1, 0.45);
  function card(at: V, out: V, size: number, bend: number, tilt: number) {
    const ox = out[0],
      oy = out[1],
      oz = out[2],
      l = Math.hypot(ox, oz) || 1;
    let rx = -oz / l,
      rz = ox / l;
    const c = Math.cos(tilt),
      sn = Math.sin(tilt);
    const ry = sn;
    rx *= c;
    rz *= c;
    const phase = random() * 6.28,
      w = size * 0.5;
    let nx = at[0] * 0.8,
      ny = (at[1] - middle) * 0.8 + s.reach * 0.55,
      nz = at[2] * 0.8;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const base = leaves.count,
      rows = coarse ? 1 : 2;
    for (let q = 0; q <= rows; q++) {
      const t = q / rows,
        droop = t * t * size * (s.fir ? 0.24 : 0.3);
      for (const e of [-1, 1])
        leaves.vertex(
          at[0] + ox * size * t + rx * w * e,
          at[1] + oy * size * t - droop + ry * w * e,
          at[2] + oz * size * t + rz * w * e,
          nx + ox * 0.25 * t + rx * e * 0.22,
          ny + oy * 0.25 * t,
          nz + oz * 0.25 * t + rz * e * 0.22,
          e * 0.5 + 0.5,
          1 - t,
          bend,
          0.02 + t * 0.075,
          phase,
          s.leaf,
        );
    }
    for (let q = 0; q < rows; q++)
      leaves.quad(base + q * 2, base + q * 2 + 1, base + q * 2 + 3, base + q * 2 + 2);
  }
  const bendAt = (y: number) => (y / 30) ** 2 * 0.75;
  let skip = 0;
  function spray(at: V, dir: V, size: number) {
    if (s.leaf < 0) return;
    const n = s.fir ? 1 : 3;
    for (let k = 0; k < n; k++) {
      const d: V = [
        dir[0] + (random() - 0.5) * 1.5,
        dir[1] * 0.4 + (random() - 0.4) * 0.8,
        dir[2] + (random() - 0.5) * 1.5,
      ];
      const l = Math.hypot(...d),
        grow = size * (0.75 + random() * 0.5),
        tilt = (random() - 0.5) * 1.7;
      if (coarse && skip++ % 3 !== 0) continue;
      card(
        [at[0], at[1], at[2]],
        [d[0] / l, d[1] / l, d[2] / l],
        coarse ? grow * 1.62 : grow,
        bendAt(at[1]),
        tilt,
      );
    }
  }
  const golden = 2.39996;
  for (let b = 0; b < s.branches; b++) {
    const f = (b + random() * 0.6) / s.branches,
      y = s.height * mix(s.bare, s.snag ? 0.94 : 0.97, f),
      start = bow(y),
      a = b * golden + random() * 0.5;
    if (s.fir) {
      const length = s.reach * (1 - f) ** 0.8 * (0.8 + random() * 0.35) + 0.5;
      const dir: V = [Math.cos(a), mix(-0.32, 0.3, f), Math.sin(a)];
      if (!coarse)
        bark.tube(
          [
            start,
            [
              start[0] + dir[0] * length * 0.8,
              start[1] + dir[1] * length * 0.8,
              start[2] + dir[2] * length * 0.8,
            ],
          ],
          (t) => 0.055 * (1 - t * 0.8),
          4,
          { data: [bendAt(y), 0.01, 0, 0], along: 0.6 },
        );
      const steps = Math.max(1, Math.round(length / 1.9));
      for (let q = 0; q < steps; q++) {
        const t = (q + 0.1) / steps,
          at: V = [
            start[0] + dir[0] * length * t,
            start[1] + dir[1] * length * t,
            start[2] + dir[2] * length * t,
          ];
        if (coarse && (b + q) % 2) continue;
        card(
          at,
          [dir[0], dir[1] - 0.1, dir[2]],
          Math.min(s.card, (length * (1 - t) + 0.9) * 1.2) * (coarse ? 1.35 : 1),
          bendAt(y),
          (random() - 0.5) * 0.7,
        );
        if (!coarse)
          for (const e of [-0.8, 0.8]) {
            const w: V = [Math.cos(a + e), dir[1] - 0.16, Math.sin(a + e)];
            card(at, w, Math.min(s.card, (length * (1 - t) + 0.7) * 0.85), bendAt(y), (random() - 0.5) * 0.7);
          }
      }
      continue;
    }
    const crown = s.snag ? 1 - f * 0.5 : Math.sqrt(Math.max(0, 1 - ((f - 0.32) / 0.75) ** 2));
    const length = s.reach * (0.28 + 0.72 * crown) * (0.75 + random() * 0.4);
    const points: V[] = [start];
    let dx = Math.cos(a),
      dz = Math.sin(a),
      dy = s.rise * (0.5 + f * 0.9) + random() * 0.25;
    const steps = coarse ? 3 : 6;
    let at = start;
    const twigs: [V, V, number][] = [];
    for (let q = 1; q <= steps; q++) {
      const l = Math.hypot(dx, dy, dz),
        k = length / steps / l;
      at = [at[0] + dx * k, at[1] + dy * k, at[2] + dz * k];
      points.push(at);
      dx += (random() - 0.5) * 0.7 * Math.min(1.3, s.crook);
      dz += (random() - 0.5) * 0.7 * Math.min(1.3, s.crook);
      dy += (random() - 0.62) * 0.36;
      if (coarse) random();
    }
    // The same random stream drives both levels of detail from here.
    for (const t of kind === sapling ? [0.45, 0.8, 1] : [0.3, 0.46, 0.6, 0.72, 0.84, 0.94, 1]) {
      const i = Math.min(points.length - 2, Math.floor(t * (points.length - 1))),
        u = t * (points.length - 1) - i,
        p = points[i],
        n = points[i + 1];
      const from: V = [mix(p[0], n[0], u), mix(p[1], n[1], u), mix(p[2], n[2], u)];
      const swing = a + (random() - 0.5) * 2.7,
        d: V = [Math.cos(swing), 0.12 + random() * 0.65, Math.sin(swing)];
      twigs.push([from, d, length * (0.17 + random() * 0.17) * (1.15 - t * 0.4)]);
    }
    const girth = Math.min(girthAt(y) * 0.72, s.girth * 0.36 * (0.5 + crown * 0.6));
    bark.tube(points, (t) => girth * (1 - t * 0.86) + 0.012, coarse ? 3 : 7, {
      data: [bendAt(y), 0.004, a, s.moss * 0.8],
      around: Math.max(1, Math.round((girth * 6.28) / 1.7)),
      along: 1 / 1.7,
    });
    for (const [from, d, l] of twigs) {
      const l2 = Math.hypot(...d),
        u: V = [d[0] / l2, d[1] / l2, d[2] / l2];
      const tip: V = [from[0] + u[0] * l, from[1] + u[1] * l, from[2] + u[2] * l];
      if (!coarse && kind !== sapling)
        bark.tube(
          [
            from,
            [mix(from[0], tip[0], 0.5), mix(from[1], tip[1], 0.5) + l * 0.09, mix(from[2], tip[2], 0.5)],
            tip,
          ],
          (t) => girth * 0.3 * (1 - t * 0.8) + 0.008,
          4,
          {
            data: [bendAt(y), 0.012, a, 0.2],
            along: 0.6,
          },
        );
      spray(tip, u, s.card);
      if (kind !== sapling && random() < 0.7)
        spray(
          [mix(from[0], tip[0], 0.45), mix(from[1], tip[1], 0.45), mix(from[2], tip[2], 0.45)],
          u,
          s.card * 0.86,
        );
    }
  }
  return { bark: bark.geometry(), leaves: leaves.count ? leaves.geometry() : null };
}
