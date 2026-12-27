import { BufferAttribute, BufferGeometry } from "three";
import type { Land, Site } from "./land";
import { hill } from "./land";
import { clamp, dice, mix, noise3, smooth } from "./noise";

type V = [number, number, number];
const soft = (a: number, b: number, k: number) => {
  const h = clamp(0.5 + (0.5 * (b - a)) / k);
  return mix(b, a, h) - k * h * (1 - h);
};

// The hollow inside one hill. Positions here are relative to the hill's
// middle, at the height of the ground around it.
export class Cave {
  readonly mouth: [V, V];
  readonly mouthRadius = 2.7;
  readonly well: { r: number; y: number };
  readonly floor = -1.6;
  readonly heart: V;
  private readonly path: { p: V; r: number }[] = [];
  private readonly seed: number;

  constructor(
    readonly site: Site,
    land: Land,
  ) {
    const random = dice(site.seed),
      s = Math.sin(site.yaw),
      c = Math.cos(site.yaw);
    this.seed = site.seed & 0xffff;
    // -z runs outwards from the middle, towards the mouth.
    const place = (side: number, y: number, out: number): V => [c * side - s * out, y, -s * side - c * out];
    const bend = random() < 0.5 ? 1 : -1;
    this.mouth = [place(0, 1.55, 84), place(0, 1.4, 50)];
    this.path = [
      { p: this.mouth[1], r: 2.7 },
      { p: place(bend * 7, 0.4, 42), r: 2.5 },
      { p: place(bend * 15, -0.6, 33), r: 3.6 },
      { p: place(bend * 12, -0.3, 23), r: 2.6 },
      { p: place(bend * 3, 0.8, 14), r: 4.2 },
    ];
    this.heart = [0, this.floor, 0];
    this.well = { r: 2.7, y: 8 };
    void land;
  }

  // Below zero inside the hollow, above zero in rock.
  dist(x: number, y: number, z: number, rough = true) {
    const [a, b] = this.mouth;
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
    const gate =
      Math.hypot(x - a[0] - dx * t, (y - a[1] - dy * t) * 0.92, z - a[2] - dz * t) - this.mouthRadius;
    let d = 1e9;
    for (let i = 0; i + 1 < this.path.length; i++) {
      const p = this.path[i].p,
        q = this.path[i + 1].p;
      const ex = q[0] - p[0],
        ey = q[1] - p[1],
        ez = q[2] - p[2],
        u = clamp(((x - p[0]) * ex + (y - p[1]) * ey + (z - p[2]) * ez) / (ex * ex + ey * ey + ez * ez));
      d = soft(
        d,
        Math.hypot(x - p[0] - ex * u, y - p[1] - ey * u, z - p[2] - ez * u) -
          mix(this.path[i].r, this.path[i + 1].r, u),
        2.2,
      );
    }
    // The great chamber, and the shaft that lets the sky in.
    const chamber = (Math.hypot(x / 15.5, (y - 3.6) / 9.6, z / 15.5) - 1) * 9.6;
    d = soft(d, chamber, 3.4);
    if (rough) {
      const n =
        noise3(x * 0.19, y * 0.24, z * 0.19, this.seed) * 1.35 +
        noise3(x * 0.53, y * 0.47, z * 0.53, this.seed + 5) * 0.55;
      // Hanging stone where the roof is high.
      const drip = Math.max(0, noise3(x * 0.62, 3.1, z * 0.62, this.seed + 9) - 0.42) * smooth(5, 11, y) * 7;
      d += n * 0.62 + drip;
    }
    // A level floor of silt.
    const floor = this.floor + (rough ? noise3(x * 0.13, 0.5, z * 0.13, this.seed + 3) * 0.35 : 0);
    d = Math.max(d, floor - y);
    const shaft = Math.max(Math.hypot(x, z) - this.well.r, this.well.y - y);
    d = Math.min(d, shaft);
    return Math.min(d, Math.max(gate, -0.05 - y));
  }

  // Trace the rock face, skipping solid regions, a slice at a time.
  *mesh(land: Land, done: (g: BufferGeometry) => void): Generator<void, void, void> {
    const { site } = this;
    const step = 0.72,
      n = 10,
      size = step * n;
    const position: number[] = [],
      normal: number[] = [],
      data: number[] = [],
      index: number[] = [];
    const v = new Float32Array((n + 2) ** 3),
      ids = new Int32Array((n + 1) ** 3);
    const m = n + 2,
      w = n + 1;
    const [a] = this.mouth;
    const low = -3.4,
      high = hill.height + 4;
    const bx = Math.min(-20, a[0] - 4),
      ex = Math.max(20, a[0] + 4),
      bz = Math.min(-20, a[2] - 4),
      ez = Math.max(20, a[2] + 4);
    for (let cy = low; cy < high; cy += size) {
      for (let cz = bz; cz < ez; cz += size) {
        for (let cx = bx; cx < ex; cx += size) {
          const h = size / 2;
          if (Math.abs(this.dist(cx + h, cy + h, cz + h, false)) > size * 1.02 + 2.6) continue;
          let inside = 0;
          for (let k = 0; k < m; k++)
            for (let j = 0; j < m; j++)
              for (let i = 0; i < m; i++) {
                const d = this.dist(cx + i * step, cy + j * step, cz + k * step);
                v[(k * m + j) * m + i] = d;
                if (d < 0) inside++;
              }
          yield;
          if (!inside || inside === m ** 3) continue;
          ids.fill(-1);
          for (let k = 0; k < w; k++)
            for (let j = 0; j < w; j++)
              for (let i = 0; i < w; i++) {
                const o = (k * m + j) * m + i;
                let mask = 0,
                  hits = 0,
                  px = 0,
                  py = 0,
                  pz = 0;
                const corner = (q: number) => v[o + (q & 1) + ((q >> 1) & 1) * m + (q >> 2) * m * m];
                for (let q = 0; q < 8; q++) if (corner(q) < 0) mask |= 1 << q;
                if (mask === 0 || mask === 255) continue;
                for (const [p, q] of edges) {
                  const A = corner(p),
                    B = corner(q);
                  if (A < 0 === B < 0) continue;
                  const t = A / (A - B);
                  px += mix(p & 1, q & 1, t);
                  py += mix((p >> 1) & 1, (q >> 1) & 1, t);
                  pz += mix(p >> 2, q >> 2, t);
                  hits++;
                }
                const x = cx + (i + px / hits) * step,
                  y = cy + (j + py / hits) * step,
                  z = cz + (k + pz / hits) * step;
                ids[(k * w + j) * w + i] = position.length / 3;
                position.push(x, y, z);
                const e = 0.35;
                let gx = this.dist(x - e, y, z) - this.dist(x + e, y, z),
                  gy = this.dist(x, y - e, z) - this.dist(x, y + e, z),
                  gz = this.dist(x, y, z - e) - this.dist(x, y, z + e);
                const l = Math.hypot(gx, gy, gz) || 1;
                gx /= l;
                gy /= l;
                gz /= l;
                normal.push(gx, gy, gz);
                // How open the space in front of this spot is.
                const open = clamp(-this.dist(x + gx * 1.6, y + gy * 1.6, z + gz * 1.6) / 1.5) * 0.6 + 0.4;
                const ground = land.height(site.x + x, site.z + z) - site.y;
                const out = Math.hypot(x, z);
                const daylight = smooth(52, 74, out) + smooth(9, 20, y) * smooth(5, 2.5, out) * 0.8;
                const spill = smooth(15, 3, out) * smooth(9, -1, y);
                data.push(y - ground, daylight, open, spill);
              }
          for (let k = 0; k < w; k++)
            for (let j = 0; j < w; j++)
              for (let i = 0; i < w; i++) {
                const o = (k * m + j) * m + i,
                  s0 = v[o] < 0;
                const at = (x: number, y: number, z: number) => ids[(z * w + y) * w + x];
                const face = (p: number, q: number, r: number, s: number) => {
                  if (p < 0 || q < 0 || r < 0 || s < 0) return;
                  if (s0) index.push(p, r, q, p, s, r);
                  else index.push(p, q, r, p, r, s);
                };
                if (i < n && j > 0 && k > 0 && s0 !== v[o + 1] < 0)
                  face(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
                if (j < n && i > 0 && k > 0 && s0 !== v[o + m] < 0)
                  face(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1));
                if (k < n && i > 0 && j > 0 && s0 !== v[o + m * m] < 0)
                  face(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
              }
          yield;
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
    g.setAttribute("data", new BufferAttribute(new Float32Array(data), 4));
    g.setIndex(new BufferAttribute(new Uint32Array(index), 1));
    g.computeBoundingSphere();
    done(g);
  }
}
const edges: [number, number][] = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];
