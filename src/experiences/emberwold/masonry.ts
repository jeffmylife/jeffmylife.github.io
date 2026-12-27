import { Builder } from "./build";
import { clamp, dice, mix, noise, smooth } from "./noise";

export type V = [number, number, number];
// A solid the player can stand on or be stopped by. Turned about y only.
export interface Box {
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  y0: number;
  y1: number;
}
export interface Opening {
  u: number;
  width: number;
  sill: number;
  spring: number;
  // 0 gives a round head, 1 a tall pointed one.
  point: number;
}
type Line = (u: number) => { x: number; z: number; yaw: number };
export interface WallPlan {
  line: Line;
  length: number;
  y0: number;
  top: (u: number) => number;
  thick: number;
  openings?: Opening[];
  moss?: number;
  course?: number;
  bent?: boolean;
}
export const straight =
  (x: number, z: number, yaw: number): Line =>
  (u) => ({ x: x + Math.cos(yaw) * u, z: z - Math.sin(yaw) * u, yaw });
export const round =
  (x: number, z: number, r: number, from = 0): Line =>
  (u) => {
    const a = from + u / r;
    return { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r, yaw: a };
  };

// Half the width of an opening at a height above its springing line.
function reach(o: Opening, y: number) {
  const h = o.width / 2;
  if (y <= 0) return h;
  const r = h * (1 + o.point);
  return Math.max(0, Math.sqrt(Math.max(0, r * r - y * y)) - (r - h));
}
const crown = (o: Opening) => {
  const h = o.width / 2,
    r = h * (1 + o.point);
  return Math.sqrt(r * r - (r - h) ** 2);
};

// Lays walls one block at a time, so that ruin shows as missing stones
// instead of torn polygons.
export class Mason extends Builder {
  readonly boxes: Box[] = [];
  // Hanging ivy, planted wherever a wall has a ledge for it.
  readonly ivy = new Builder();
  private readonly random;

  constructor(seed: number) {
    super();
    this.random = dice(seed);
  }
  roll() {
    return this.random();
  }

  block(c: V, half: V, along: V, up: V, moss: number, ao = 1, skip = "") {
    const [hx, hy, hz] = half,
      depth: V = [
        along[1] * up[2] - along[2] * up[1],
        along[2] * up[0] - along[0] * up[2],
        along[0] * up[1] - along[1] * up[0],
      ];
    const tone = this.random(),
      ou = this.random() * 7,
      ov = this.random() * 7;
    const side = (n: V, s: V, t: V, hn: number, hs: number, ht: number) => {
      const first = this.count;
      for (const [a, b] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        this.vertex(
          c[0] + n[0] * hn + s[0] * hs * a + t[0] * ht * b,
          c[1] + n[1] * hn + s[1] * hs * a + t[1] * ht * b,
          c[2] + n[2] * hn + s[2] * hs * a + t[2] * ht * b,
          n[0],
          n[1],
          n[2],
          ou + a * hs,
          ov + b * ht,
          tone,
          moss,
          ao,
          1,
        );
        this.face.push(a * hs, b * ht, hs, ht);
      }
      this.quad(first, first + 1, first + 2, first + 3);
    };
    const flip = (v: V): V => [-v[0], -v[1], -v[2]];
    if (!skip.includes("f")) side(depth, along, up, hz, hx, hy);
    if (!skip.includes("b")) side(flip(depth), flip(along), up, hz, hx, hy);
    if (!skip.includes("t")) side(up, along, flip(depth), hy, hx, hz);
    if (!skip.includes("u")) side(flip(up), along, depth, hy, hx, hz);
    if (!skip.includes("e")) {
      side(along, flip(depth), up, hx, hz, hy);
      side(flip(along), depth, up, hx, hz, hy);
    }
  }
  // A squared stone standing level, turned about y.
  slab(
    x: number,
    y: number,
    z: number,
    hx: number,
    hy: number,
    hz: number,
    yaw: number,
    moss = 0.4,
    ao = 1,
    solid = true,
  ) {
    this.block([x, y, z], [hx, hy, hz], [Math.cos(yaw), 0, -Math.sin(yaw)], [0, 1, 0], moss, ao, "u");
    if (solid) this.boxes.push({ x, z, yaw, hx, hz, y0: y - hy, y1: y + hy });
  }

  wall({ line, length, y0, top, thick, openings = [], moss = 0.4, course = 0.46, bent = false }: WallPlan) {
    let highest = 0;
    for (let u = 0; u <= length; u += 0.5) highest = Math.max(highest, top(u));
    const rows = Math.ceil(highest / course);
    for (let r = 0; r < rows; r++) {
      const y = (r + 0.5) * course;
      // The parts of this course that are not cut away by an opening.
      let spans: [number, number][] = [[0, length]];
      for (const o of openings) {
        if (y < o.sill || y > o.spring + crown(o)) continue;
        const w = reach(o, y - o.spring);
        if (w < 0.12) continue;
        spans = spans.flatMap(([a, b]) => {
          const cut: [number, number][] = [];
          if (o.u - w > a) cut.push([a, Math.min(b, o.u - w)]);
          if (o.u + w < b) cut.push([Math.max(a, o.u + w), b]);
          return cut;
        });
      }
      for (const [a, b] of spans) {
        let u = a - (r % 2) * 0.42,
          laid = a;
        while (u < b - 0.05) {
          const size = 0.62 + this.random() * 0.62;
          const from = laid,
            to = b - (u + size) < 0.3 ? b : Math.min(b, u + size);
          u = to;
          const w = to - from;
          if (w < 0.16 && to < b) continue;
          laid = to;
          const m = (from + to) / 2;
          if (y > top(m) + (this.random() - 0.5) * 0.5) continue;
          const at = line(m),
            worn = (this.random() - 0.5) * 0.05,
            turn = at.yaw + (this.random() - 0.5) * 0.014;
          const ao = mix(0.62, 1, smooth(0, 1.6, y));
          this.block(
            [at.x + Math.sin(at.yaw) * worn, y0 + y, at.z + Math.cos(at.yaw) * worn],
            [w / 2 + (bent ? 0.03 : 0.002), course / 2 + 0.002, thick / 2 + (this.random() - 0.5) * 0.05],
            [Math.cos(turn), 0, -Math.sin(turn)],
            [0, 1, 0],
            moss * mix(1.25, 0.75, clamp(y / 8)),
            ao,
            "u",
          );
        }
      }
    }
    for (const o of openings) this.ring(line, y0, o, thick, moss, top);
    this.solids({ line, length, y0, top, thick, openings });
    if (moss > 0.2) this.hang(line, length, y0, top, thick, openings, moss);
  }

  // Wedge-shaped stones round the head of an arch.
  private ring(line: Line, y0: number, o: Opening, thick: number, moss: number, top: (u: number) => number) {
    const h = o.width / 2,
      r = h * (1 + o.point),
      sweep = Math.acos((r - h) / r),
      n = Math.max(3, Math.round((sweep * r) / 0.42)),
      band = 0.3;
    for (const e of [-1, 1])
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * sweep,
          rr = r + band * 0.5,
          du = e * (Math.cos(a) * rr - (r - h)),
          dy = Math.sin(a) * rr;
        if (o.u + du < 0 || o.spring + dy > top(o.u + du) + 0.7) continue;
        const at = line(o.u + du),
          c = Math.cos(at.yaw),
          s = -Math.sin(at.yaw);
        const ux = Math.cos(a) * e,
          uy = Math.sin(a);
        this.block(
          [at.x, y0 + o.spring + dy, at.z],
          [((sweep * r) / n) * 0.5 + 0.012, band / 2, thick / 2 + 0.055],
          [uy * c, -ux, uy * s],
          [ux * c, uy, ux * s],
          moss * 0.8,
          0.94,
        );
      }
  }
  private solids({ line, length, y0, top, thick, openings = [] }: WallPlan) {
    const cuts = [0, length];
    for (const o of openings)
      for (const k of [-1, -0.6, 0, 0.6, 1]) cuts.push(clamp(o.u + (k * o.width) / 2, 0, length));
    for (let u = 1.5; u < length; u += 1.5) cuts.push(u);
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i++) {
      const w = cuts[i + 1] - cuts[i];
      if (w < 0.05) continue;
      const m = (cuts[i] + cuts[i + 1]) / 2,
        at = line(m),
        h = Math.round(top(m) / 0.46) * 0.46;
      const add = (a: number, b: number) =>
        b - a > 0.05 &&
        this.boxes.push({
          x: at.x,
          z: at.z,
          yaw: at.yaw,
          hx: w / 2 + 0.02,
          hz: thick / 2,
          y0: y0 + a,
          y1: y0 + b,
        });
      const o = openings.find((q) => Math.abs(m - q.u) < q.width / 2);
      if (!o) {
        add(-1, h);
        continue;
      }
      if (o.sill > 0) add(-1, Math.min(o.sill, h));
      const k = Math.abs(m - o.u),
        r = (o.width / 2) * (1 + o.point);
      add(o.spring + Math.sqrt(Math.max(0, r * r - (k + r - o.width / 2) ** 2)), h);
    }
  }
  private hang(
    line: Line,
    length: number,
    y0: number,
    top: (u: number) => number,
    thick: number,
    openings: Opening[],
    moss: number,
  ) {
    for (let u = 0.6; u < length; u += 1.5) {
      if (this.random() > moss * 0.85) continue;
      const h = top(u);
      if (h < 1.6) continue;
      const at = line(u),
        size = Math.min(h * 0.9, 1.6 + this.random() * 2.6),
        out = this.random() < 0.5 ? 1 : -1;
      if (openings.some((o) => Math.abs(o.u - u) < o.width / 2 + 0.9 && h - size < o.spring + crown(o)))
        continue;
      this.trail(
        at.x,
        y0 + h + 0.12,
        at.z,
        at.yaw,
        (thick / 2 + 0.05) * out,
        1.1 + this.random() * 0.9,
        size,
        out,
      );
    }
  }
  trail(x: number, y: number, z: number, yaw: number, off: number, half: number, size: number, out: number) {
    const { ivy } = this,
      c = Math.cos(yaw),
      s = -Math.sin(yaw),
      nx = Math.sin(yaw) * out,
      nz = Math.cos(yaw) * out,
      first = ivy.count,
      phase = this.random() * 6;
    for (let q = 0; q <= 3; q++) {
      const t = q / 3,
        away = Math.abs(off) + (q === 0 ? -0.25 : 0.03 + Math.sin(t * 5 + phase) * 0.05);
      for (const e of [-1, 1])
        ivy.vertex(
          x + c * half * e + nx * away,
          y - (q === 0 ? -0.02 : t * size),
          z + s * half * e + nz * away,
          nx + c * e * 0.4,
          0.45,
          nz + s * e * 0.4,
          e * 0.5 + 0.5,
          t,
          0,
          0.004 + t * 0.03,
          phase,
          7,
        );
    }
    for (let q = 0; q < 3; q++)
      ivy.quad(first + q * 2, first + q * 2 + 1, first + q * 2 + 3, first + q * 2 + 2);
  }

  private shaft(
    points: V[],
    radius: (t: number, a: number) => number,
    sides: number,
    moss: number,
    ao: number,
  ) {
    const first = this.tube(points, radius, sides, {
      data: [this.random(), moss, ao, 1],
      around: 4,
      cap: true,
    });
    this.smoothFrom(first, sides);
    for (let i = first; i < this.count; i++) this.face.push(0, 0, 9, 9);
  }
  // A pier of clustered shafts on a square foot, built up in drums.
  pier(x: number, z: number, y0: number, height: number, r: number, moss = 0.4, whole = true) {
    this.slab(x, y0 + 0.28, z, r * 1.5, 0.3, r * 1.5, 0, moss, 0.8, false);
    let y = y0 + 0.58;
    const top = y0 + height - (whole ? r * 1.15 : 0);
    while (y < top - 0.05) {
      const h = Math.min(top - y, 0.62 + this.random() * 0.3),
        dx = (this.random() - 0.5) * 0.02,
        dz = (this.random() - 0.5) * 0.02;
      this.shaft(
        [
          [x + dx, y + 0.004, z + dz],
          [x + dx, y + 0.03, z + dz],
          [x + dx, y + h - 0.03, z + dz],
          [x + dx, y + h - 0.004, z + dz],
        ],
        (t, a) => r * (0.86 + 0.16 * Math.abs(Math.cos(a * 4)) ** 0.7) * (t < 0.1 || t > 0.9 ? 0.975 : 1),
        32,
        moss * mix(1.2, 0.5, (y - y0) / height),
        mix(0.7, 1, smooth(0, 1.5, y - y0)),
      );
      y += h;
    }
    if (whole) {
      this.shaft(
        [0, 0.12, 0.3, 0.55, 0.8, 1].map((t): V => [x, top + t * r * 1.05, z]),
        (t, a) => r * (0.98 + 0.52 * t * t) * (0.94 + 0.08 * Math.abs(Math.cos(a * 4))),
        32,
        moss * 0.5,
        0.95,
      );
      this.slab(x, y0 + height, z, r * 1.58, 0.13, r * 1.58, 0, moss * 0.8, 1, false);
    }
    this.boxes.push({
      x,
      z,
      yaw: 0,
      hx: r * 0.92,
      hz: r * 0.92,
      y0: y0 - 1,
      y1: y0 + height + (whole ? 0.13 : 0),
    });
  }
  // One stone rib of a vault. Below 1, `until` leaves it broken in the air.
  rib(a: V, b: V, rise: number, until: number, size: number, moss = 0.3) {
    const flat = Math.hypot(b[0] - a[0], b[2] - a[2]),
      ux = (b[0] - a[0]) / flat,
      uz = (b[2] - a[2]) / flat,
      half = flat / 2;
    const r = (half * half + rise * rise) / (2 * half),
      sweep = Math.asin(Math.min(1, rise / r));
    const n = Math.round((sweep * r) / 0.5);
    for (const e of [0, 1])
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        if ((e ? 1 - t * 0.5 : t * 0.5) > until && (e === 0 || until < 0.5 + t * 0.5)) continue;
        const g = t * sweep,
          along = r - Math.cos(g) * r,
          y = Math.sin(g) * r;
        const u = e ? flat - along : along,
          s = e ? -1 : 1;
        const tx = Math.sin(g) * s,
          ty = Math.cos(g);
        this.block(
          [a[0] + ux * u, a[1] + y, a[2] + uz * u],
          [(sweep * r) / n / 2 + 0.01, size * 0.62, size * 0.5],
          [ux * tx, ty, uz * tx],
          [ux * -ty * s, tx * s, uz * -ty * s],
          moss,
          0.92,
        );
      }
  }
  // A single tall stone, split from a cliff and stood on end.
  menhir(x: number, z: number, y: number, height: number, yaw: number, moss = 0.7) {
    const seed = Math.floor(this.random() * 9999),
      lean = (this.random() - 0.5) * 0.3,
      twist = this.random() * 6;
    const points = [0, 0.12, 0.3, 0.5, 0.68, 0.84, 0.94, 1].map((t): V => [
      x + Math.cos(yaw) * lean * t,
      y - 0.5 + t * (height + 0.5),
      z - Math.sin(yaw) * lean * t,
    ]);
    this.shaft(
      points,
      (t, a) => {
        const c = Math.abs(Math.cos(a + yaw)),
          s = Math.abs(Math.sin(a + yaw));
        const slab = Math.min(0.78 / Math.max(c, 0.05), 0.42 / Math.max(s, 0.05), 0.84);
        const chipped = noise(Math.cos(a) * 1.7 + seed, t * 3.4 + Math.sin(a) * 1.7, 5) * 0.15;
        return (
          (slab + chipped) *
          mix(1.06, 0.66, t * t) *
          (t > 0.97 ? 0.45 : t > 0.9 ? 0.82 : 1) *
          (1 + 0.05 * Math.sin(t * 9 + twist))
        );
      },
      18,
      moss,
      0.95,
    );
    this.boxes.push({ x, z, yaw, hx: 0.72, hz: 0.42, y0: y - 1, y1: y + height - 0.2 });
  }
  steps(
    x: number,
    z: number,
    yaw: number,
    y0: number,
    count: number,
    width: number,
    rise = 0.24,
    going = 0.42,
    moss = 0.5,
  ) {
    for (let k = 0; k < count; k++) {
      const d = k * going,
        w = width / 2;
      for (let q = -1; q <= 1; q += 2)
        this.slab(
          x + Math.sin(yaw) * d + Math.cos(yaw) * w * 0.5 * q,
          y0 + (k + 0.5) * rise - 0.4 + (this.random() - 0.5) * 0.03,
          z + Math.cos(yaw) * d - Math.sin(yaw) * w * 0.5 * q,
          w * 0.5 - 0.005,
          rise / 2 + 0.4,
          going * 0.62,
          yaw,
          moss,
          0.9,
        );
    }
  }
  // Old paving with slabs lost to the grass.
  paving(
    x: number,
    z: number,
    yaw: number,
    hx: number,
    hz: number,
    y: (x: number, z: number) => number,
    worn: number,
    seed: number,
  ) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      gap = 1.18;
    for (let q = -hz; q < hz; q += gap)
      for (let p = -hx + ((Math.round(q / gap) & 1) * gap) / 2; p < hx; p += gap) {
        if (noise(p / 5, q / 5, seed) * 0.5 + 0.5 < worn + this.random() * 0.12) continue;
        const wx = x + c * p + s * q,
          wz = z - s * p + c * q;
        this.slab(
          wx,
          y(wx, wz) - 0.02 + this.random() * 0.045,
          wz,
          gap / 2 - 0.02,
          0.09,
          gap / 2 - 0.02,
          yaw + (this.random() - 0.5) * 0.03,
          0.5,
          0.92,
          false,
        );
      }
  }
  // Stones that fell and stayed where they landed.
  rubble(x: number, z: number, r: number, count: number, y: (x: number, z: number) => number, moss = 0.6) {
    for (let k = 0; k < count; k++) {
      const a = this.random() * 6.283,
        d = Math.sqrt(this.random()) * r,
        px = x + Math.cos(a) * d,
        pz = z + Math.sin(a) * d,
        h = 0.18 + this.random() * 0.22;
      const yaw = this.random() * 3,
        tilt = (this.random() - 0.5) * 0.9;
      const along: V = [Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.sin(yaw) * Math.cos(tilt)],
        up: V = [-Math.cos(yaw) * Math.sin(tilt), Math.cos(tilt), Math.sin(yaw) * Math.sin(tilt)];
      this.block(
        [px, y(px, pz) + h * 0.5, pz],
        [h * (1 + this.random() * 0.8), h, h * (0.9 + this.random() * 0.4)],
        along,
        up,
        moss,
        0.75,
      );
    }
  }
}
// A broken wall top: mostly standing, with a few deep bites out of it.
export const ragged =
  (height: number, bite: number, seed: number, scale = 5) =>
  (u: number) => {
    const n = noise(u / scale, 0.5, seed) * 0.7 + noise(u / (scale * 0.33), 3.5, seed) * 0.3;
    return Math.max(0.4, height - bite * smooth(-0.05, 0.75, n) * 1.1 - 0.3 * noise(u * 1.7, 9.5, seed));
  };
