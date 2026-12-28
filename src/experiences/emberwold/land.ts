import { chance, choose, clamp, dice, fbm, hash, hashName, mix, noise, smooth } from "./noise";

// Which places stand on high ground, and which on the rest.
const uplands: [number, Kind][] = [
  [0.5, "tower"],
  [0.82, "castle"],
  [1, "cave"],
];
const lowlands: [number, Kind][] = [
  [0.3, "ring"],
  [0.6, "cave"],
  [0.84, "castle"],
  [1, "tower"],
];
// Metres between the middles of neighbouring places.
export const cell = 440;
export type Kind = "valley" | "castle" | "tower" | "ring" | "cave";
export interface Site {
  key: string;
  i: number;
  j: number;
  x: number;
  z: number;
  y: number;
  yaw: number;
  // Where footpaths arrive. For a cave this is its mouth.
  door: { x: number; z: number };
  seed: number;
  kind: Kind;
  name: string;
  // The ground is levelled inside `pad` and rejoins the land by `rim`.
  pad: number;
  rim: number;
}
// Ground made level for the building everybody starts in. It is laid over the
// finished land, so `raw` and everything that follows from it stays as it was.
export interface Clearing {
  x: number;
  z: number;
  y: number;
  yaw: number;
  // Half the width and half the depth of the level part.
  hx: number;
  hz: number;
  // Metres for the land to find its own height again.
  rim: number;
}
type Trail = { points: Float64Array; box: number[] };

export const kinds: Record<Kind, { label: string; pad: number; rim: number; names: [string[], string[]] }> = {
  valley: {
    label: "Drowned valley",
    pad: 44,
    rim: 104,
    names: [
      ["Sunken", "Still", "Pale", "Silent", "Silver"],
      ["Arches", "Mere", "Steps", "Belfry", "Causeway"],
    ],
  },
  castle: {
    label: "Castle",
    pad: 34,
    rim: 82,
    names: [
      ["Empty", "Last", "Grey", "Waiting", "Green"],
      ["Hall", "Keep", "Watch", "Gate", "Court"],
    ],
  },
  tower: {
    label: "Star tower",
    pad: 17,
    rim: 62,
    names: [
      ["Leaning", "Star", "Quiet", "Moonlit", "Far"],
      ["Observatory", "Spire", "Archive", "Lantern", "Stair"],
    ],
  },
  ring: {
    label: "Sleeping machine",
    pad: 18,
    rim: 66,
    names: [
      ["Buried", "Patient", "Bronze", "Broken", "Mossy"],
      ["Ring", "Wheel", "Engine", "Compass", "Hours"],
    ],
  },
  cave: {
    label: "Cave",
    pad: 0,
    rim: 0,
    names: [
      ["Low", "Nameless", "Long", "Cold", "Hollow"],
      ["Throat", "Stair", "Echo", "Door", "Hill"],
    ],
  },
};

// The hill raised over every cave, measured from its middle.
export const hill = { radius: 78, height: 31 };

// Everything about a world follows from its name. Nothing here is stored:
// any point can be asked about at any time, and always gives the same answer.
export class Land {
  readonly seed: number;
  // Set once by the game. Ask for `beginning` before it is.
  clearing: Clearing | null = null;
  // Two points with nothing but grass between them, so one is seen from the other.
  view: [{ x: number; z: number }, { x: number; z: number }] | null = null;
  private readonly sites = new Map<string, Site>();
  private readonly trails = new Map<string, Trail[]>();

  constructor(readonly name: string) {
    this.seed = hashName(name || "nowhere") % 100_000_007;
  }

  // blood/emberwold-core/terrain.blood does the same sums in the same order, so
  // change them together: `pnpm test:wasm` compares every bit.
  private raw(x: number, z: number) {
    const s = this.seed;
    const wx = x + 170 * noise(x / 760, z / 760, s + 1),
      wz = z + 170 * noise(x / 760, z / 760, s + 2);
    const broad = fbm(wx / 1500, wz / 1500, s + 3, 3);
    const high = smooth(-0.02, 0.34, fbm(wx / 2300, wz / 2300, s + 9, 2));
    let ridge = 1 - Math.abs(noise(wx / 620, wz / 620, s + 12));
    ridge = ridge * ridge * (0.72 + 0.4 * noise(wx / 210, wz / 210, s + 13));
    const rolling = fbm(x / 250, z / 250, s + 15, 4);
    let h = 19 + broad * 74 + high * ridge * 118 + rolling * (17 + high * 24);
    // Some uplands break into shelves and cliffs.
    const shelf = high * smooth(0.02, 0.3, noise(x / 420, z / 420, s + 21));
    if (shelf > 0) {
      const step = 17,
        t = h / step,
        f = t - Math.floor(t);
      h = mix(h, (Math.floor(t) + smooth(0.62, 0.98, f)) * step, shelf * 0.8);
    }
    // Low ground settles into wide, shallow basins that water can lie in.
    if (h < 9) h = 9 - (9 - h) * mix(0.42, 1, smooth(9, 2, h) * 0.24);
    h = Math.max(h, -8 + noise(x / 60, z / 60, s + 22));
    const river = Math.abs(noise(wx / 1050, wz / 1050, s + 24) + 0.16 * noise(x / 170, z / 170, s + 25));
    const bed = h < 34 ? -2.1 : h * 0.5 - 18;
    const width = mix(0.05, 0.085, smooth(60, 4, h));
    h = mix(h, Math.min(h, bed), 1 - smooth(width * 0.24, width, river));
    return h + fbm(x / 21, z / 21, s + 30, 3) * 0.95 * smooth(-3, 3, h);
  }

  site(i: number, j: number): Site {
    const key = i + "," + j;
    const known = this.sites.get(key);
    if (known) return known;
    const s = this.seed;
    let best = { x: 0, z: 0, y: 0, score: -1e9, kind: "ring" as Kind };
    const taste = chance(i, j, s + 40);
    // Try several spots and keep the one that suits a place best.
    for (let n = 0; n < 7; n++) {
      const x = (i + 0.27 + 0.46 * chance(i, j, s + 50 + n)) * cell,
        z = (j + 0.27 + 0.46 * chance(i, j, s + 60 + n)) * cell;
      const y = this.raw(x, z),
        d = 26;
      const slope = Math.hypot(
        this.raw(x + d, z) - this.raw(x - d, z),
        this.raw(x, z + d) - this.raw(x, z - d),
      );
      const kind = y < 4.5 ? "valley" : choose(taste, y > 58 ? uplands : lowlands);
      const score =
        -slope * 0.05 + (kind === "valley" ? 1.4 - Math.abs(y) * 0.12 : 0) + chance(i, j, s + 70 + n) * 0.7;
      if (score > best.score) best = { x, z, y, score, kind };
    }
    const { kind, x, z } = best,
      { pad, rim, names } = kinds[kind];
    const y = kind === "valley" ? -0.55 : Math.max(best.y, kind === "cave" ? 7 : 4);
    const pick = (list: string[], k: number) => list[Math.floor(chance(i, j, s + k) * list.length)];
    const site: Site = {
      key,
      i,
      j,
      x,
      z,
      y,
      kind,
      pad,
      rim,
      seed: hash(i, j, s + 80),
      yaw: chance(i, j, s + 81) * Math.PI * 2,
      door: { x, z },
      name: `The ${pick(names[0], 82)} ${pick(names[1], 83)}`,
    };
    if (kind === "cave") {
      // The mouth faces whichever side falls away the most.
      let low = 1e9;
      for (let n = 0; n < 9; n++) {
        const a = (n / 9) * Math.PI * 2,
          h = this.raw(x - Math.sin(a) * 118, z - Math.cos(a) * 118);
        const cost = h < 2 ? 200 - h : h;
        if (cost < low) [low, site.yaw] = [cost, a];
      }
      // Sit no higher than the land in front, so that you can walk in.
      const front = this.raw(x - Math.sin(site.yaw) * 118, z - Math.cos(site.yaw) * 118);
      site.y = Math.max(7, site.y - 26, Math.min(site.y, front + 3));
      site.door = { x: x - Math.sin(site.yaw) * 80, z: z - Math.cos(site.yaw) * 80 };
    }
    this.sites.set(key, site);
    if (this.sites.size > 4000) this.sites.delete(this.sites.keys().next().value!);
    return site;
  }
  siteAt(x: number, z: number) {
    return this.site(Math.floor(x / cell), Math.floor(z / cell));
  }
  around(x: number, z: number, radius: number) {
    const found: Site[] = [];
    for (let j = Math.floor((z - radius) / cell); j <= Math.floor((z + radius) / cell); j++)
      for (let i = Math.floor((x - radius) / cell); i <= Math.floor((x + radius) / cell); i++) {
        const site = this.site(i, j);
        if (Math.hypot(site.x - x, site.z - z) <= radius) found.push(site);
      }
    return found;
  }

  // Metres outside the level ground, and how far in front and to the side.
  private beyond(c: Clearing, x: number, z: number) {
    const dx = x - c.x,
      dz = z - c.z,
      cos = Math.cos(c.yaw),
      sin = Math.sin(c.yaw),
      side = Math.abs(dx * cos - dz * sin),
      ahead = -dx * sin - dz * cos;
    return {
      side,
      ahead,
      off: Math.hypot(Math.max(0, side - c.hx), Math.max(0, Math.abs(ahead) - c.hz)),
    };
  }
  // Whether nothing taller than grass may grow here.
  cleared(x: number, z: number) {
    const { clearing: c, view } = this;
    if (c && Math.hypot(x - c.x, z - c.z) < 60 && this.beyond(c, x, z).off < 12) return true;
    if (!view) return false;
    const [a, b] = view,
      dx = b.x - a.x,
      dz = b.z - a.z,
      t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz));
    return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 7;
  }

  // `h` is the bare land here, for anyone who has it already.
  height(x: number, z: number, h = this.raw(x, z)) {
    const c = this.clearing,
      y = this.settled(x, z, h);
    if (!c || Math.hypot(x - c.x, z - c.z) > c.hx + c.hz + c.rim) return y;
    return mix(c.y, y, smooth(0, c.rim, this.beyond(c, x, z).off));
  }
  private settled(x: number, z: number, h: number) {
    const site = this.siteAt(x, z);
    const dx = x - site.x,
      dz = z - site.z,
      d = Math.hypot(dx, dz);
    if (site.kind === "cave") {
      // Level the ground around it first, so that the mouth opens at the foot.
      const base = mix(site.y, h, smooth(hill.radius + 4, 117, d));
      if (d > hill.radius) return base;
      // A steep round hill, a little uneven so that it reads as natural.
      const edge = d / hill.radius + 0.06 * noise(x / 19, z / 19, site.seed & 65535);
      let rise = hill.height * smooth(1, 0.34, edge);
      // A short cliff for the doorway to stand in.
      const s = Math.sin(site.yaw),
        c = Math.cos(site.yaw),
        out = -dx * s - dz * c,
        side = Math.abs(dx * c - dz * s);
      if (out > 0 && side < 15) rise = Math.max(rise, 7.4 * smooth(69.4, 67.6, out) * smooth(15, 8, side));
      return base + rise;
    }
    if (d > site.rim) return h;
    const level = site.y + (site.kind === "valley" ? 1.1 * noise(x / 17, z / 17, this.seed + 33) - 0.3 : 0);
    return mix(level, h, smooth(site.pad, site.rim, d));
  }

  // How thickly trees grow, 0 to 1.
  wood(x: number, z: number, h = this.height(x, z)) {
    const s = this.seed;
    let w = smooth(-0.2, 0.22, fbm(x / 430, z / 430, s + 35, 3) + 0.05);
    w *= smooth(118, 74, h) * smooth(0.6, 3.2, h);
    const site = this.siteAt(x, z),
      d = Math.hypot(x - site.x, z - site.z);
    if (site.kind === "ring") w = Math.max(w, smooth(150, 60, d) * 0.9);
    if (site.kind === "cave") w *= smooth(30, 96, d) * 0.7 + 0.3;
    w *= smooth(site.pad * 0.72, site.pad + 14, d);
    const c = this.clearing;
    if (!c || Math.hypot(x - c.x, z - c.z) > 200) return w;
    // Keep the wood off the walls, and open a long view from the front.
    const { off, side, ahead } = this.beyond(c, x, z);
    w *= smooth(10, 30, off);
    if (ahead > 0) w *= Math.max(smooth(0.7, 1.1, side / (15 + ahead * 0.34)), smooth(110, 180, ahead));
    return w;
  }

  private trailsOf(i: number, j: number) {
    const key = i + "," + j;
    let list = this.trails.get(key);
    if (list) return list;
    list = [];
    const s = this.seed,
      a = this.site(i, j);
    for (const [di, dj, k] of [
      [1, 0, 90],
      [0, 1, 91],
    ]) {
      if (chance(i, j, s + k) < 0.16) continue;
      const b = this.site(i + di, j + dj),
        bend = (chance(i, j, s + k + 2) - 0.5) * 230;
      const from = a.door,
        to = b.door;
      const cx = (from.x + to.x) / 2 + bend * dj,
        cz = (from.z + to.z) / 2 + bend * di;
      const n = 22,
        points = new Float64Array((n + 1) * 2),
        box = [1e12, 1e12, -1e12, -1e12];
      for (let q = 0; q <= n; q++) {
        const t = q / n,
          wander = Math.sin(t * Math.PI) * 24;
        const x =
            (1 - t) ** 2 * from.x +
            2 * t * (1 - t) * cx +
            t * t * to.x +
            wander * noise(q * 0.31, k, a.seed & 65535),
          z =
            (1 - t) ** 2 * from.z +
            2 * t * (1 - t) * cz +
            t * t * to.z +
            wander * noise(q * 0.31, k + 9.5, a.seed & 65535);
        points[q * 2] = x;
        points[q * 2 + 1] = z;
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], z);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], z);
      }
      list.push({ points, box });
    }
    this.trails.set(key, list);
    if (this.trails.size > 2000) this.trails.delete(this.trails.keys().next().value!);
    return list;
  }
  trailsNear(x: number, z: number, margin = 0) {
    const found: Trail[] = [],
      i = Math.floor(x / cell),
      j = Math.floor(z / cell);
    for (let q = j - 1; q <= j + 1; q++)
      for (let p = i - 1; p <= i + 1; p++)
        for (const t of this.trailsOf(p, q))
          if (
            x > t.box[0] - margin &&
            z > t.box[1] - margin &&
            x < t.box[2] + margin &&
            z < t.box[3] + margin
          )
            found.push(t);
    return found;
  }
  // Metres to the nearest footpath, or `far` when none is close.
  path(x: number, z: number, far = 14, nearby = this.trailsNear(x, z, far)) {
    let best = far * far;
    for (const { points: p, box } of nearby) {
      if (x < box[0] - far || z < box[1] - far || x > box[2] + far || z > box[3] + far) continue;
      for (let q = 0; q + 3 < p.length; q += 2) {
        const dx = p[q + 2] - p[q],
          dz = p[q + 3] - p[q + 1];
        const t = clamp(((x - p[q]) * dx + (z - p[q + 1]) * dz) / (dx * dx + dz * dz));
        const ex = x - p[q] - dx * t,
          ez = z - p[q + 1] - dz * t;
        best = Math.min(best, ex * ex + ez * ez);
      }
    }
    return Math.sqrt(best);
  }

  // A bright open ridge with lower ground, water and somewhere to go below it.
  beginning() {
    const random = dice(this.seed + 5);
    let best = { x: 0, z: 0, yaw: 0, score: -1e9 };
    for (let n = 0; n < 420; n++) {
      const a = random() * Math.PI * 2,
        r = 120 + n * 7;
      const x = Math.cos(a) * r,
        z = Math.sin(a) * r,
        h = this.height(x, z);
      if (h < 34 || h > 108) continue;
      const wood = this.wood(x, z, h);
      if (wood > 0.16) continue;
      const slope =
        Math.hypot(
          this.height(x + 3, z) - this.height(x - 3, z),
          this.height(x, z + 3) - this.height(x, z - 3),
        ) / 6;
      if (slope > 0.34) continue;
      for (const site of this.around(x, z, 560)) {
        const d = Math.hypot(site.x - x, site.z - z);
        if (d < 190) continue;
        const ux = (site.x - x) / d,
          uz = (site.z - z) / d;
        let clear = 1e9,
          trees = 0,
          drop = 0;
        for (let q = 20; q < d; q += 20) {
          const g = this.height(x + ux * q, z + uz * q);
          clear = Math.min(clear, mix(h + 1.7, site.y + 14, q / d) - g);
          trees += this.wood(x + ux * q, z + uz * q, g) * (q < 170 ? -0.12 : 20 / d);
          drop = Math.max(drop, h - g);
        }
        let score = Math.min(clear, 6) * 0.5 + Math.min(drop, 50) * 0.055 + Math.min(trees, 0.6) * 4;
        score += site.kind === "valley" ? 2.6 : site.kind === "castle" ? 1 : 0;
        score -= slope * 3 + r * 0.0007 + Math.abs(d - 330) * 0.004;
        if (score > best.score) best = { x, z, yaw: Math.atan2(-ux, -uz), score };
      }
    }
    return best;
  }
}
