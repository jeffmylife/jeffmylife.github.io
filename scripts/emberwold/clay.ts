// Clay: shapes are described as distance fields, then turned into meshes.
// Everybody in Emberwold is sculpted with these few tools by `pnpm sculpt`.
import { MeshoptSimplifier } from "meshoptimizer";

export type V = [number, number, number];
// How far a point is from a surface, negative inside.
export type Field = (x: number, y: number, z: number) => number;

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const mix3 = (a: V, b: V, t: number): V => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

// ---- noise

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
};
// Soft noise in space, -1 to 1.
export function noise(x: number, y: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z),
    s = (t: number) => t * t * (3 - 2 * t),
    u = s(x - i),
    v = s(y - j),
    w = s(z - k);
  const row = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(row(0, 0), row(1, 0), v), mix(row(0, 1), row(1, 1), v), w) * 2 - 1;
}

// ---- lumps of clay

type Turn = number[];
// Turns about x, then y, then z, as a matrix that takes the world to the lump.
export function turned([a, b, c]: V): Turn {
  const [ca, sa, cb, sb, cc, sc] = [a, b, c].flatMap((t) => [Math.cos(t), Math.sin(t)]);
  const m = [
    [cb * cc, sa * sb * cc - ca * sc, ca * sb * cc + sa * sc],
    [cb * sc, sa * sb * sc + ca * cc, ca * sb * sc - sa * cc],
    [-sb, sa * cb, ca * cb],
  ];
  return [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]];
}
function placed(at: V, turn: V | undefined, f: Field): Field {
  if (!turn) return (x, y, z) => f(x - at[0], y - at[1], z - at[2]);
  const m = turned(turn);
  return (x, y, z) => {
    x -= at[0];
    y -= at[1];
    z -= at[2];
    return f(m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z);
  };
}
export const ball = (at: V, r: number): Field => placed(at, undefined, (x, y, z) => Math.hypot(x, y, z) - r);
export const egg = (at: V, [a, b, c]: V, turn?: V): Field =>
  placed(at, turn, (x, y, z) => {
    const k = Math.hypot(x / a, y / b, z / c),
      g = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
    return g < 1e-6 ? -Math.min(a, b, c) : (k * (k - 1)) / g;
  });
export const slab = (at: V, [a, b, c]: V, round: number, turn?: V): Field =>
  placed(at, turn, (x, y, z) => {
    const p = Math.abs(x) - a + round,
      q = Math.abs(y) - b + round,
      r = Math.abs(z) - c + round;
    return (
      Math.hypot(Math.max(p, 0), Math.max(q, 0), Math.max(r, 0)) + Math.min(Math.max(p, q, r), 0) - round
    );
  });
// A limb between two joints, thicker at one end.
export function limb(a: V, b: V, ra: number, rb: number): Field {
  const d = sub(b, a),
    l = dot(d, d) || 1e-9;
  return (x, y, z) => {
    x -= a[0];
    y -= a[1];
    z -= a[2];
    const t = clamp((x * d[0] + y * d[1] + z * d[2]) / l);
    return Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t) - (ra + (rb - ra) * t);
  };
}
// A limb through many joints.
export const chain = (points: V[], radii: number[], k = 0.01): Field =>
  blend(k, ...points.slice(1).map((p, i) => limb(points[i], p, radii[i], radii[i + 1])));

// Skip the detail of a shape that is far away. `r` must enclose all of it.
// Keep the full smoothing radius of any later blend inside the detailed region.
export function bound(at: V, r: number, f: Field, margin = 0.05): Field {
  return (x, y, z) => {
    const d = Math.hypot(x - at[0], y - at[1], z - at[2]) - r;
    return d > margin ? d : f(x, y, z);
  };
}
export function soften(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export function blend(k: number, ...f: Field[]): Field {
  if (k <= 0) return (x, y, z) => f.reduce((d, g) => Math.min(d, g(x, y, z)), 1e9);
  return (x, y, z) => {
    let d = f[0](x, y, z);
    for (let i = 1; i < f.length; i++) d = soften(d, f[i](x, y, z), k);
    return d;
  };
}
export const carve =
  (k: number, a: Field, ...tools: Field[]): Field =>
  (x, y, z) => {
    let d = a(x, y, z);
    for (const t of tools) d = -soften(-d, t(x, y, z), k);
    return d;
  };
export const within =
  (k: number, a: Field, b: Field): Field =>
  (x, y, z) =>
    -soften(-a(x, y, z), -b(x, y, z), k);
export const grow =
  (f: Field, by: number | Field): Field =>
  (x, y, z) =>
    f(x, y, z) - (typeof by === "number" ? by : by(x, y, z));
export const mirror =
  (f: Field): Field =>
  (x, y, z) =>
    f(Math.abs(x), y, z);
// The space on one side of a plane.
export const beyond = (at: V, normal: V): Field => {
  const n = unit(normal);
  return (x, y, z) => (x - at[0]) * n[0] + (y - at[1]) * n[1] + (z - at[2]) * n[2];
};
// A hollow skin around a shape.
export const skinOf =
  (f: Field, thick: number): Field =>
  (x, y, z) =>
    Math.abs(f(x, y, z)) - thick;

// ---- meshes

export interface Vertex {
  p: V;
  n: V;
  // How far the surface bulges here: edges are positive, creases negative.
  bulge: number;
  // Where it lies on a sheet: across, and down.
  uv?: [number, number];
}
export interface Mesh {
  v: Vertex[];
  index: number[];
}

export function slope(f: Field, [x, y, z]: V, e = 0.0015): V {
  return [
    f(x + e, y, z) - f(x - e, y, z),
    f(x, y + e, z) - f(x, y - e, z),
    f(x, y, z + e) - f(x, y, z - e),
  ].map((d) => d / (2 * e)) as V;
}

// Wrap a skin around a field, one vertex for every cell it passes through.
export function cast(f: Field, low: V, high: V, step: number): Mesh {
  const n = [0, 1, 2].map((i) => Math.ceil((high[i] - low[i]) / step) + 1),
    [nx, ny, nz] = n,
    at = (i: number, j: number, k: number) => i + nx * (j + ny * k),
    d = new Float32Array(nx * ny * nz).fill(1e3),
    block = 8,
    reach = block * step * 0.87 * 2;
  for (let c = 0; c < nz; c += block)
    for (let b = 0; b < ny; b += block)
      for (let a = 0; a < nx; a += block) {
        const mid = f(
          low[0] + (a + block / 2) * step,
          low[1] + (b + block / 2) * step,
          low[2] + (c + block / 2) * step,
        );
        const near = Math.abs(mid) < reach;
        for (let k = c; k < Math.min(nz, c + block); k++)
          for (let j = b; j < Math.min(ny, b + block); j++)
            for (let i = a; i < Math.min(nx, a + block); i++)
              d[at(i, j, k)] = near ? f(low[0] + i * step, low[1] + j * step, low[2] + k * step) : mid;
      }
  const cell = new Int32Array(d.length).fill(-1),
    v: Vertex[] = [],
    index: number[] = [];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let inside = 0;
        const c: number[] = [];
        for (let q = 0; q < 8; q++) {
          c[q] = d[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))];
          if (c[q] < 0) inside++;
        }
        if (!inside || inside === 8) continue;
        let x = 0,
          y = 0,
          z = 0,
          m = 0;
        for (let q = 0; q < 8; q++)
          for (const bit of [1, 2, 4]) {
            if (q & bit) continue;
            const r = q | bit;
            if (c[q] < 0 === c[r] < 0) continue;
            const t = c[q] / (c[q] - c[r]);
            x += (q & 1) + (bit === 1 ? t : 0);
            y += ((q >> 1) & 1) + (bit === 2 ? t : 0);
            z += (q >> 2) + (bit === 4 ? t : 0);
            m++;
          }
        const p: V = [low[0] + (i + x / m) * step, low[1] + (j + y / m) * step, low[2] + (k + z / m) * step];
        cell[at(i, j, k)] = v.length;
        v.push({ p, n: [0, 1, 0], bulge: 0 });
      }
  // Settle every vertex onto the true surface, without leaving its own cell.
  for (const q of v) {
    const from = q.p;
    for (let r = 0; r < 3; r++) {
      const g = slope(f, q.p, step * 0.3),
        l = dot(g, g);
      if (l < 1e-4) break;
      q.p = add(q.p, g, -clamp(f(...q.p) / l, -step * 0.5, step * 0.5));
    }
    const moved = Math.hypot(...sub(q.p, from));
    if (moved > step) q.p = mix3(from, q.p, step / moved);
  }
  const face = (a: number, b: number, c: number, e: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) return;
    if (flip) index.push(a, c, b, a, e, c);
    else index.push(a, b, c, a, c, e);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const here = d[at(i, j, k)] < 0,
          g = (a: number, b: number, c: number) => cell[at(i - a, j - b, k - c)];
        if (here !== d[at(i + 1, j, k)] < 0) face(g(0, 1, 1), g(0, 0, 1), g(0, 0, 0), g(0, 1, 0), !here);
        if (here !== d[at(i, j + 1, k)] < 0) face(g(1, 0, 1), g(1, 0, 0), g(0, 0, 0), g(0, 0, 1), !here);
        if (here !== d[at(i, j, k + 1)] < 0) face(g(1, 1, 0), g(0, 1, 0), g(0, 0, 0), g(1, 0, 0), !here);
      }
  dress(v, f, step);
  return { v, index };
}
// Read normals and bulges out of the field itself.
export function dress(v: Vertex[], f: Field, step: number) {
  for (const q of v) {
    q.n = unit(slope(f, q.p, step * 0.4));
    const e = 0.008,
      [x, y, z] = q.p;
    q.bulge =
      (f(x + e, y, z) +
        f(x - e, y, z) +
        f(x, y + e, z) +
        f(x, y - e, z) +
        f(x, y, z + e) +
        f(x, y, z - e) -
        6 * f(x, y, z)) /
      e;
  }
}

// Keep only triangles with some corner that `keep` likes.
export function trim(m: Mesh, keep: (v: Vertex) => boolean): Mesh {
  const ok = m.v.map(keep),
    index: number[] = [];
  for (let i = 0; i < m.index.length; i += 3) {
    const t = m.index.slice(i, i + 3);
    if (t.some((k) => ok[k])) index.push(...t);
  }
  return compact({ v: m.v, index });
}
export function compact(m: Mesh): Mesh {
  const to = new Map<number, number>(),
    v: Vertex[] = [],
    index = m.index.map((i) => {
      let k = to.get(i);
      if (k === undefined) {
        to.set(i, (k = v.length));
        v.push(m.v[i]);
      }
      return k;
    });
  return { v, index };
}

// Fewer triangles for the same shape. Returns only a new index.
export function thin(m: Mesh, triangles: number, error = 0.004, shading = 0.35) {
  if (m.index.length / 3 <= triangles) return m.index;
  const p = new Float32Array(m.v.flatMap((v) => v.p)),
    n = new Float32Array(m.v.flatMap((v) => v.n));
  const scale = MeshoptSimplifier.getScale(p, 3);
  const [index] = MeshoptSimplifier.simplifyWithAttributes(
    new Uint32Array(m.index),
    p,
    3,
    n,
    3,
    [shading, shading, shading],
    null,
    Math.round(triangles) * 3,
    error / scale,
    ["Prune"],
  );
  return [...index];
}
export const reduce = (m: Mesh, triangles: number, error = 0.004, shading = 0.2): Mesh =>
  compact({ v: m.v, index: thin(m, triangles, error * 3, shading) });

// A sheet, `across` by `down` cells. A closed one meets itself.
export function sheet(across: number, down: number, at: (u: number, v: number) => V, closed = false): Mesh {
  const v: Vertex[] = [],
    index: number[] = [],
    row = closed ? across : across + 1;
  for (let j = 0; j <= down; j++)
    for (let i = 0; i < row; i++) v.push({ p: at(i / across, j / down), n: [0, 0, 0], bulge: 0, uv: [i / across, j / down] });
  for (let j = 0; j < down; j++)
    for (let i = 0; i < across; i++) {
      const a = j * row + i,
        b = j * row + ((i + 1) % row);
      index.push(a, b, b + row, a, b + row, a + row);
    }
  const m = { v, index };
  even(m);
  return m;
}
// Smooth normals taken from the triangles.
export function even(m: Mesh) {
  for (const q of m.v) q.n = [0, 0, 0];
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.v[m.index[i]], m.v[m.index[i + 1]], m.v[m.index[i + 2]]];
    const n = cross(sub(b.p, a.p), sub(c.p, a.p));
    for (const q of [a, b, c]) q.n = add(q.n, n);
  }
  for (const q of m.v) q.n = unit(q.n);
}
export function flip(m: Mesh): Mesh {
  const index = [...m.index];
  for (let i = 0; i < index.length; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  return { v: m.v.map((q) => ({ ...q, n: [-q.n[0], -q.n[1], -q.n[2]] as V })), index };
}
export function join(...m: Mesh[]): Mesh {
  const v: Vertex[] = [],
    index: number[] = [];
  for (const q of m) {
    const from = v.length;
    for (const w of q.v) v.push(w);
    for (const i of q.index) index.push(i + from);
  }
  return { v, index };
}
// Every triangle gets its own flat normal, for blades and other hard things.
export function facet(m: Mesh): Mesh {
  const v: Vertex[] = [],
    index: number[] = [];
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => m.v[m.index[i + k]]);
    const n = unit(cross(sub(b.p, a.p), sub(c.p, a.p)));
    for (const q of [a, b, c]) {
      index.push(v.length);
      v.push({ ...q, n });
    }
  }
  return { v, index };
}
// A tube along a path, its radius free to change with both length and angle.
export function tube(path: V[], sides: number, radius: (t: number, angle: number) => number): Mesh {
  const n = path.length;
  let side: V = [1, 0, 0];
  const rows = path.map((p, i) => {
    const t = unit(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]));
    if (i === 0) side = Math.abs(t[0]) > 0.8 ? [0, 1, 0] : [1, 0, 0];
    side = unit(add(side, t, -dot(side, t)));
    return { p, side, other: cross(t, side) };
  });
  return sheet(
    sides,
    n - 1,
    (u, v) => {
      const i = Math.round(v * (n - 1)),
        { p, side, other } = rows[i],
        a = u * Math.PI * 2,
        r = radius(v, a);
      return add(add(p, side, Math.cos(a) * r), other, Math.sin(a) * r);
    },
    true,
  );
}
// A smooth curve through points.
export function curve(points: V[], n: number): V[] {
  const at = (i: number) => points[clamp(i, 0, points.length - 1)];
  return Array.from({ length: n + 1 }, (_, k) => {
    const t = (k / n) * (points.length - 1),
      i = Math.min(points.length - 2, Math.floor(t)),
      f = t - i,
      [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    return [0, 1, 2].map(
      (q) =>
        0.5 *
        (2 * b[q] +
          (c[q] - a[q]) * f +
          (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f +
          (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f),
    ) as V;
  });
}

// ---- how much open air each point sees

export class Shade {
  private readonly box: Float32Array;
  private readonly kids: Int32Array;
  private readonly t: Float32Array;
  private readonly order: Int32Array;
  private nodes = 0;
  constructor(m: Mesh) {
    const count = m.index.length / 3;
    this.t = new Float32Array(count * 9);
    m.index.forEach((i, k) => this.t.set(m.v[i].p, k * 3));
    this.order = Int32Array.from({ length: count }, (_, i) => i);
    this.box = new Float32Array(count * 2 * 6 + 6);
    this.kids = new Int32Array(count * 2 * 2 + 2);
    this.split(0, count);
  }
  private split(a: number, b: number): number {
    const id = this.nodes++,
      { box, t, order } = this,
      o = id * 6;
    box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], o);
    for (let i = a; i < b; i++)
      for (let k = 0; k < 9; k++) {
        const v = t[order[i] * 9 + k],
          c = k % 3;
        if (v < box[o + c]) box[o + c] = v;
        if (v > box[o + 3 + c]) box[o + 3 + c] = v;
      }
    if (b - a <= 4) {
      this.kids[id * 2] = -a - 1;
      this.kids[id * 2 + 1] = b;
      return id;
    }
    let c = 0;
    for (let k = 1; k < 3; k++)
      if (box[o + 3 + k] - box[o + k] > box[o + 3 + c] - box[o + c]) c = k;
    const mid = (i: number) => t[i * 9 + c] + t[i * 9 + 3 + c] + t[i * 9 + 6 + c];
    order.subarray(a, b).sort((p, q) => mid(p) - mid(q));
    const m = (a + b) >> 1,
      left = this.split(a, m),
      right = this.split(m, b);
    this.kids[id * 2] = left;
    this.kids[id * 2 + 1] = right;
    return id;
  }
  // Distance to the first thing hit, or `far`.
  ray(p: V, d: V, far: number) {
    const { box, kids, t, order } = this,
      stack = [0],
      inv = d.map((q) => 1 / (Math.abs(q) < 1e-9 ? 1e-9 : q));
    let best = far;
    while (stack.length) {
      const id = stack.pop()!,
        o = id * 6;
      let a = 0,
        b = best;
      for (let k = 0; k < 3; k++) {
        const u = (box[o + k] - p[k]) * inv[k],
          v = (box[o + 3 + k] - p[k]) * inv[k];
        a = Math.max(a, Math.min(u, v));
        b = Math.min(b, Math.max(u, v));
      }
      if (a > b) continue;
      if (kids[id * 2] >= 0) {
        stack.push(kids[id * 2], kids[id * 2 + 1]);
        continue;
      }
      for (let i = -kids[id * 2] - 1; i < kids[id * 2 + 1]; i++) {
        const q = order[i] * 9,
          e1: V = [t[q + 3] - t[q], t[q + 4] - t[q + 1], t[q + 5] - t[q + 2]],
          e2: V = [t[q + 6] - t[q], t[q + 7] - t[q + 1], t[q + 8] - t[q + 2]],
          h = cross(d, e2),
          g = dot(e1, h);
        if (Math.abs(g) < 1e-12) continue;
        const s: V = [p[0] - t[q], p[1] - t[q + 1], p[2] - t[q + 2]],
          u = dot(s, h) / g;
        if (u < 0 || u > 1) continue;
        const r = cross(s, e1),
          v = dot(d, r) / g;
        if (v < 0 || u + v > 1) continue;
        const w = dot(e2, r) / g;
        if (w > 1e-5 && w < best) best = w;
      }
    }
    return best;
  }
  open(v: Vertex, far = 0.32, rays = 72) {
    const n = v.n,
      t = unit(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)),
      b = cross(n, t),
      from = add(v.p, n, 0.004);
    let sum = 0;
    for (let i = 0; i < rays; i++) {
      const r = Math.sqrt((i + 0.5) / rays),
        a = i * 2.39996,
        z = Math.sqrt(1 - r * r);
      const d = add(add([n[0] * z, n[1] * z, n[2] * z], t, Math.cos(a) * r), b, Math.sin(a) * r);
      const hit = this.ray(from, d, far) / far;
      sum += Math.min(1, hit ** 0.6);
    }
    return sum / rays;
  }
}
