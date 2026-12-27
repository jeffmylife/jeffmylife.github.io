import type { Flora, Trunk } from "./flora";
import type { Land } from "./land";
import type { Box } from "./masonry";
import { clamp } from "./noise";
import type { Place, Places } from "./places";

export interface Hit {
  x: number;
  y: number;
  z: number;
  // Which way the surface faces.
  nx: number;
  ny: number;
  nz: number;
  distance: number;
  water: boolean;
  missed: boolean;
}

// Answers every question about what is solid: land, stone, trees, caves and
// the bridges the player has grown.
export class Ground {
  readonly bridges: Box[] = [];
  private boxes: Box[] = [];
  private bx = 1e9;
  private bz = 1e9;
  private bn = -1;
  private readonly trunks: Trunk[] = [];

  constructor(
    private readonly land: Land,
    private readonly places: Places,
    private readonly flora: Flora,
  ) {}

  // Keep a short list of the solids around the player.
  private near(x: number, z: number) {
    const total =
      this.places.list.size +
      this.bridges.length * 100 +
      [...this.places.list.values()].reduce((n, p) => n + p.boxes.length, 0);
    if (Math.hypot(x - this.bx, z - this.bz) < 3 && total === this.bn) return this.boxes;
    this.bx = x;
    this.bz = z;
    this.bn = total;
    this.boxes = [];
    const take = (b: Box) => {
      if (Math.hypot(b.x - x, b.z - z) < 9 + Math.hypot(b.hx, b.hz)) this.boxes.push(b);
    };
    for (const p of this.places.list.values())
      if (Math.hypot(p.site.x - x, p.site.z - z) < 140) p.boxes.forEach(take);
    this.bridges.forEach(take);
    return this.boxes;
  }

  hollow(x: number, y: number, z: number): Place | null {
    return this.places.under(x, y, z);
  }

  // The highest surface no higher than `y`, and what kind it is.
  floor(x: number, z: number, y: number, radius = 0.2) {
    let best = -1e9;
    const cave = this.hollow(x, y, z) ?? this.hollow(x, y - 0.8, z);
    if (cave?.cave) {
      const c = cave.cave,
        px = x - cave.site.x,
        pz = z - cave.site.z;
      let q = y - cave.site.y;
      for (let k = 0; k < 90; k++) {
        const d = c.dist(px, q, pz);
        if (d > -0.02) break;
        q -= Math.max(0.03, -d * 0.8);
        if (q < -60) break;
      }
      best = q + cave.site.y;
    } else {
      const h = this.land.height(x, z);
      if (h <= y || h - y < 3) best = h;
    }
    for (const b of this.near(x, z)) {
      if (b.y1 > y || b.y1 < best) continue;
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        px = x - b.x,
        pz = z - b.z;
      if (Math.abs(px * c - pz * s) < b.hx + radius && Math.abs(px * s + pz * c) < b.hz + radius) best = b.y1;
    }
    for (const r of this.rocks(x, z)) {
      const u = Math.hypot(x - r.x, z - r.z) / (r.r * 0.86);
      if (u >= 1) continue;
      const top = r.y + r.r * 0.66 * Math.sqrt(1 - u * u);
      if (top <= y && top > best) best = top;
    }
    return best;
  }
  private *rocks(x: number, z: number) {
    const p = Math.floor(x / 13),
      q = Math.floor(z / 13);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const r = this.flora.rock(p + a, q + b);
        if (r && r.r > 0.5) yield r;
      }
  }

  // Move a standing body out of anything it overlaps.
  push(p: { x: number; z: number }, y: number, radius: number, step: number, tall = 1.7) {
    let touched = false;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const b of this.near(p.x, p.z)) {
        if (b.y1 <= y + step || b.y0 >= y + tall) continue;
        const c = Math.cos(b.yaw),
          s = Math.sin(b.yaw),
          dx = p.x - b.x,
          dz = p.z - b.z;
        const u = dx * c - dz * s,
          v = dx * s + dz * c;
        const qu = clamp(u, -b.hx, b.hx),
          qv = clamp(v, -b.hz, b.hz);
        let eu = u - qu,
          ev = v - qv;
        const d = Math.hypot(eu, ev);
        if (d >= radius) continue;
        if (d < 1e-5) {
          // Inside it: leave by the nearest side.
          const du = b.hx - Math.abs(u),
            dv = b.hz - Math.abs(v);
          if (du < dv) [eu, ev] = [(du + radius) * (u < 0 ? -1 : 1), 0];
          else [eu, ev] = [0, (dv + radius) * (v < 0 ? -1 : 1)];
        } else {
          eu *= (radius - d) / d;
          ev *= (radius - d) / d;
        }
        p.x += eu * c + ev * s;
        p.z += -eu * s + ev * c;
        moved = touched = true;
      }
      if (!moved) break;
    }
    const cave = this.hollow(p.x, y + 0.9, p.z);
    if (cave?.cave) {
      const c = cave.cave,
        { x: sx, y: sy, z: sz } = cave.site;
      for (const up of [0.75, 1.45])
        for (let k = 0; k < 3; k++) {
          const at = (x: number, z: number) => c.dist(x - sx, y + up - sy, z - sz),
            d = at(p.x, p.z);
          if (d < -radius) break;
          const gx = at(p.x + 0.15, p.z) - at(p.x - 0.15, p.z),
            gz = at(p.x, p.z + 0.15) - at(p.x, p.z - 0.15),
            l = Math.hypot(gx, gz);
          if (l < 0.02) break;
          p.x -= (gx / l) * (d + radius + 0.01);
          p.z -= (gz / l) * (d + radius + 0.01);
          touched = true;
        }
    } else {
      for (const t of this.flora.trunksNear(p.x, p.z, 1, this.trunks)) {
        const dx = p.x - t.x,
          dz = p.z - t.z,
          d = Math.hypot(dx, dz),
          r = t.r + radius;
        if (d > r || d < 1e-4 || y > t.y + 14) continue;
        p.x += (dx / d) * (r - d);
        p.z += (dz / d) * (r - d);
        touched = true;
      }
      for (const r of this.rocks(p.x, p.z)) {
        const top = r.y + r.r * 0.66;
        if (top < y + step) continue;
        const dx = p.x - r.x,
          dz = p.z - r.z,
          d = Math.hypot(dx, dz),
          reach =
            r.r * 0.84 * Math.sqrt(Math.max(0.1, 1 - (Math.max(0, y + step - r.y) / (r.r * 0.66)) ** 2)) +
            radius * 0.6;
        if (d > reach || d < 1e-4) continue;
        p.x += (dx / d) * (reach - d);
        p.z += (dz / d) * (reach - d);
        touched = true;
      }
    }
    return touched;
  }

  // Whether something stands in the way between two heights.
  blocked(x: number, z: number, y0: number, y1: number) {
    for (const b of this.near(x, z)) {
      if (b.y1 <= y0 || b.y0 >= y1) continue;
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        px = x - b.x,
        pz = z - b.z;
      if (Math.abs(px * c - pz * s) < b.hx + 0.2 && Math.abs(px * s + pz * c) < b.hz + 0.2) return true;
    }
    const cave = this.hollow(x, y0, z);
    if (cave?.cave) return cave.cave.dist(x - cave.site.x, y1 - cave.site.y, z - cave.site.z) > 0;
    return false;
  }

  // Look along a line for the first thing it meets.
  ray(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): Hit {
    let best = far,
      n = [0, 1, 0],
      water = false,
      missed = true;
    if (dy < -1e-4 && y > 0) {
      const t = -y / dy;
      if (t < best && !this.hollow(x, y, z)) [best, water, missed] = [t, true, false];
    }
    const ax = x + dx * far * 0.5,
      az = z + dz * far * 0.5;
    const test = (b: Box) => {
      if (Math.hypot(b.x - ax, b.z - az) > far * 0.5 + Math.hypot(b.hx, b.hz) + 1) return;
      const c = Math.cos(b.yaw),
        s = Math.sin(b.yaw),
        px = x - b.x,
        pz = z - b.z;
      const o = [px * c - pz * s, y - (b.y0 + b.y1) / 2, px * s + pz * c],
        d = [dx * c - dz * s, dy, dx * s + dz * c],
        h = [b.hx, (b.y1 - b.y0) / 2, b.hz];
      let t0 = 0,
        t1 = best,
        axis = -1;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-7) {
          if (Math.abs(o[k]) > h[k]) return;
          continue;
        }
        let a = (-h[k] - o[k]) / d[k],
          e = (h[k] - o[k]) / d[k];
        if (a > e) [a, e] = [e, a];
        if (a > t0) [t0, axis] = [a, k];
        t1 = Math.min(t1, e);
        if (t0 > t1) return;
      }
      if (axis < 0) return;
      best = t0;
      water = missed = false;
      const g = [0, 0, 0];
      g[axis] = -Math.sign(d[axis]);
      n = [g[0] * c + g[2] * s, g[1], -g[0] * s + g[2] * c];
    };
    for (const p of this.places.list.values())
      if (Math.hypot(p.site.x - x, p.site.z - z) < far + 120) p.boxes.forEach(test);
    this.bridges.forEach(test);
    for (const t of this.flora.trunksNear(ax, az, far * 0.5, [])) {
      const ox = x - t.x,
        oz = z - t.z,
        a = dx * dx + dz * dz,
        b = ox * dx + oz * dz,
        c = ox * ox + oz * oz - t.r * t.r,
        q = b * b - a * c;
      if (q < 0 || a < 1e-6) continue;
      const k = (-b - Math.sqrt(q)) / a;
      if (k > 0 && k < best && y + dy * k < t.y + 16) {
        best = k;
        water = missed = false;
        n = [(ox + dx * k) / t.r, 0, (oz + dz * k) / t.r];
      }
    }
    // March through open air and hollow hills alike.
    let t = 0.05;
    while (t < best) {
      const px = x + dx * t,
        py = y + dy * t,
        pz = z + dz * t,
        h = this.land.height(px, pz);
      let gap = (py - h) * 0.55;
      if (py < h + 1.5) {
        const p = this.places.under(px, py, pz);
        if (p?.cave)
          gap = Math.max(-p.cave.dist(px - p.site.x, py - p.site.y, pz - p.site.z) * 0.85, py > h ? gap : -1);
        if (gap < 0.03) {
          best = t;
          water = missed = false;
          if (p?.cave) {
            const c = p.cave,
              g = (a: number, b: number, e: number) =>
                c.dist(px - p.site.x + a, py - p.site.y + b, pz - p.site.z + e);
            n = [g(-0.2, 0, 0) - g(0.2, 0, 0), g(0, -0.2, 0) - g(0, 0.2, 0), g(0, 0, -0.2) - g(0, 0, 0.2)];
          } else
            n = [
              this.land.height(px - 0.5, pz) - this.land.height(px + 0.5, pz),
              1,
              this.land.height(px, pz - 0.5) - this.land.height(px, pz + 0.5),
            ];
          const l = Math.hypot(n[0], n[1], n[2]) || 1;
          n = n.map((v) => v / l);
          break;
        }
      }
      t += Math.max(0.1 + t * 0.004, Math.min(gap, 9));
    }
    return {
      x: x + dx * best,
      y: y + dy * best,
      z: z + dz * best,
      nx: n[0],
      ny: n[1],
      nz: n[2],
      distance: best,
      water,
      missed,
    };
  }
}
