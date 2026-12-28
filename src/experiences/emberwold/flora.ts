import {
  DynamicDrawUsage,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  DoubleSide,
  WebGLRenderTarget,
  type BufferGeometry,
  type WebGLRenderer,
} from "three";
import { Builder, everywhere } from "./build";
import { common, sampling } from "./glsl";
import type { Jobs } from "./jobs";
import type { Land } from "./land";
import { chance, choose, dice, hash, mix, noise, smooth } from "./noise";
import {
  barkSurface,
  distantTreeSurface,
  leafSurface,
  surface,
  type Surface,
  type Uniforms,
} from "./surfaces";
import { crowns, girths, growTree, heights, sapling, treeKinds } from "./trees";

// What springs up where the flame has bloomed.
const bloomMix = [
  [0.42, "flowers"],
  [0.78, "bluebells"],
  [0.9, "fern"],
  [1, "grass"],
] as const;
const stride = 8;
// Copies of one plant. The list is refilled as the player moves.
class Copies {
  readonly meshes: Mesh[] = [];
  private readonly place: InstancedBufferAttribute;
  private readonly spin: InstancedBufferAttribute;
  count = 0;

  constructor(
    parts: { shape: BufferGeometry; look: Surface; layers: number[] }[],
    private readonly limit: number,
    scene: Scene,
  ) {
    this.place = new InstancedBufferAttribute(new Float32Array(limit * 4), 4);
    this.spin = new InstancedBufferAttribute(new Float32Array(limit * 4), 4);
    this.place.setUsage(DynamicDrawUsage);
    this.spin.setUsage(DynamicDrawUsage);
    for (const { shape, look, layers } of parts) {
      const g = new InstancedBufferGeometry();
      for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
      g.setIndex(shape.index);
      g.setAttribute("aPlace", this.place);
      g.setAttribute("aSpin", this.spin);
      g.boundingSphere = everywhere;
      g.instanceCount = 0;
      const mesh = new Mesh(g, look.look);
      mesh.userData.caster = look.caster;
      mesh.frustumCulled = false;
      for (const l of layers) mesh.layers.enable(l);
      this.meshes.push(mesh);
      scene.add(mesh);
    }
  }
  clear() {
    this.count = 0;
  }
  add(from: ArrayLike<number>, at: number, ox: number, oz: number) {
    if (this.count >= this.limit) return;
    const p = this.place.array as Float32Array,
      s = this.spin.array as Float32Array,
      k = this.count++ * 4;
    p[k] = from[at] - ox;
    p[k + 1] = from[at + 1];
    p[k + 2] = from[at + 2] - oz;
    p[k + 3] = from[at + 3];
    s[k] = from[at + 4];
    s[k + 1] = from[at + 5];
    s[k + 2] = from[at + 6];
    s[k + 3] = from[at + 7];
  }
  done() {
    for (const m of this.meshes) {
      (m.geometry as InstancedBufferGeometry).instanceCount = this.count;
      m.visible = this.count > 0;
    }
    for (const a of [this.place, this.spin]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
  dispose(scene: Scene) {
    for (const m of this.meshes) {
      scene.remove(m);
      m.geometry.dispose();
    }
  }
}

const treeCell = 48;
const lowCell = 9;
// Trees keep a kind beside their placement.
interface Grove {
  items: Float64Array;
  kinds: Uint8Array;
}
export interface Trunk {
  x: number;
  z: number;
  y: number;
  r: number;
}
export interface Bloom {
  x: number;
  y: number;
  z: number;
  r: number;
  born: number;
  // Grown by somebody else, so it is not part of this player's own walk.
  shared?: boolean;
}

const lowKinds = ["grass", "fern", "flowers", "bluebells", "sprig"] as const;
type Low = (typeof lowKinds)[number];

export class Flora {
  private readonly groves = new Map<string, Grove | null>();
  private readonly felled = new Set<string>();
  private readonly beds = new Map<string, Record<Low, number[]> | null>();
  private readonly near: Copies[] = [];
  private readonly mid: Copies[] = [];
  private readonly far: Copies;
  private readonly low: Record<Low, Copies>;
  private readonly stones: Copies;
  private readonly cards: InstancedBufferAttribute;
  private readonly atlas: { colour: WebGLRenderTarget; normal: WebGLRenderTarget };
  private lastX = 1e9;
  private lastZ = 1e9;
  private lowX = 1e9;
  private lowZ = 1e9;
  private dirty = true;
  private readonly reach: { near: number; mid: number; far: number; low: number };
  blooms: Bloom[] = [];
  // Plants that belong to one bridge or cave, at any height.
  readonly extras = new Map<string, { kind: Low; at: number[] }[]>();
  ox = 0;
  oz = 0;

  constructor(
    private readonly land: Land,
    private readonly scene: Scene,
    private readonly jobs: Jobs,
    shared: Uniforms,
    renderer: WebGLRenderer,
    light: boolean,
    private readonly barred: (x: number, z: number, y: number) => boolean,
  ) {
    const r = (this.reach = light
      ? { near: 26, mid: 84, far: 460, low: 24 }
      : { near: 44, mid: 150, far: 700, low: 40 });
    const nearRange = [0, 0, r.near, r.near + 7],
      midRange = [r.near, r.near + 7, r.mid, r.mid + 16],
      farRange = [r.mid, r.mid + 16, r.far * 0.86, r.far];
    const bark = [barkSurface(shared, nearRange), barkSurface(shared, midRange)],
      leaf = [leafSurface(shared, nearRange), leafSurface(shared, midRange)];
    const shapes = [];
    for (let k = 0; k < treeKinds; k++) {
      const fine = growTree(k, false),
        coarse = growTree(k, true);
      shapes.push(fine);
      const parts = (s: typeof fine, level: number, layers: number[]) => [
        { shape: s.bark, look: bark[level], layers },
        ...(s.leaves ? [{ shape: s.leaves, look: leaf[level], layers }] : []),
      ];
      this.near.push(new Copies(parts(fine, 0, [1]), light ? 90 : 260, scene));
      this.mid.push(new Copies(parts(coarse, 1, light ? [2] : [1, 2]), light ? 420 : 1300, scene));
    }
    // The far shadow map sees near trees through their coarse shapes.
    this.atlas = photograph(renderer, shared, shapes);
    const card = new Builder();
    card.quad(
      card.vertex(-1, 0, 0, 0, 0, 1, 0, 0),
      card.vertex(1, 0, 0, 0, 0, 1, 1, 0),
      card.vertex(1, 1, 0, 0, 0, 1, 1, 1),
      card.vertex(-1, 1, 0, 0, 0, 1, 0, 1),
    );
    const distant = distantTreeSurface(shared, farRange);
    for (const m of [distant.look, distant.caster]) {
      m.uniforms.tFarColour = { value: this.atlas.colour.texture };
      m.uniforms.tFarNormal = { value: this.atlas.normal.texture };
    }
    const limit = light ? 5200 : 13000;
    this.far = new Copies([{ shape: card.geometry(), look: distant, layers: [2] }], limit, scene);
    this.cards = new InstancedBufferAttribute(new Float32Array(limit * 4), 4);
    this.cards.setUsage(DynamicDrawUsage);
    this.far.meshes[0].geometry.setAttribute("aCard", this.cards);

    const lowRange = [0, 0, r.low * 0.62, r.low];
    const meadow = leafSurface(shared, lowRange, { LOW: "" });
    const copies = (shape: BufferGeometry, n: number, layers: number[] = []) =>
      new Copies([{ shape, look: meadow, layers }], light ? n * 0.4 : n, scene);
    this.low = {
      grass: copies(tuft(4, 1.12, 0.46, 4, 0.62), 15000),
      fern: copies(fernShape(), 1500, [1]),
      flowers: copies(tuft(5, 0.5, 0.42, 2), 2600),
      bluebells: copies(tuft(6, 0.5, 0.46, 2), 2600),
      sprig: copies(tuft(1, 0.8, 0.7, 3), 500, [1]),
    };
    this.stones = new Copies(
      [{ shape: boulder(), look: rockSurface(shared, [0, 0, r.mid * 0.8, r.mid]), layers: [1, 2] }],
      900,
      scene,
    );
  }

  // Which trees stand in one square of land. Always the same answer.
  private grove(i: number, j: number) {
    const key = i + "," + j;
    const known = this.groves.get(key);
    if (known !== undefined) return known;
    this.groves.set(key, null);
    this.jobs.add(
      this.plant(i, j, key),
      () => Math.hypot((i + 0.5) * treeCell - this.lastX, (j + 0.5) * treeCell - this.lastZ) / 90,
      () => !this.groves.has(key),
    );
    return null;
  }
  private *plant(i: number, j: number, key: string): Generator<void, void, void> {
    const { land } = this,
      s = land.seed,
      gap = 6,
      n = treeCell / gap;
    const items: number[] = [],
      kinds: number[] = [];
    const trails = land.trailsNear((i + 0.5) * treeCell, (j + 0.5) * treeCell, treeCell);
    for (let b = 0; b < n; b++) {
      for (let a = 0; a < n; a++) {
        const p = i * n + a,
          q = j * n + b,
          roll = chance(p, q, s + 200);
        const x = (p + 0.12 + 0.76 * chance(p, q, s + 201)) * gap,
          z = (q + 0.12 + 0.76 * chance(p, q, s + 202)) * gap;
        const y = land.height(x, z);
        if (y < 0.7) continue;
        const w = land.wood(x, z, y);
        // A few trees stand alone in the open.
        if (roll > w * 0.66 + 0.006 || land.cleared(x, z)) continue;
        const slope = Math.hypot(land.height(x + 1.5, z) - y, land.height(x, z + 1.5) - y) / 1.5;
        if (slope > 0.95) continue;
        const pick = chance(p, q, s + 203),
          old = smooth(0.35, 0.75, noise(x / 190, z / 190, s + 204) * 0.7 + 0.5);
        const high = smooth(46, 82, y + noise(x / 60, z / 60, s + 205) * 16);
        let kind = choose(pick, [
          [0.16 + old * 0.2, 0],
          [0.36 + old * 0.3, 1],
          [0.62, 2],
          [0.8, 3],
          [0.84, 5],
          [1, sapling],
        ]);
        if (chance(p, q, s + 206) < high) kind = pick < 0.88 ? 4 : 5;
        // Old giants need room around them.
        if (kind === 0 && ((p + q) & 1 || chance(p, q, s + 207) < 0.3)) kind = 3;
        const path = land.path(x, z, 7, trails);
        if (path < 1.7 + girths[kind] * 1.5) continue;
        if (this.barred(x, z, y)) continue;
        if (this.felled.has(`${Math.round(x)},${Math.round(z)}`)) continue;
        const scale = (0.74 + 0.5 * chance(p, q, s + 208)) * (w < 0.12 ? 0.9 : 1);
        items.push(x, y - 0.12, z, scale, chance(p, q, s + 209) * 6.283, chance(p, q, s + 210), w, 0);
        kinds.push(kind);
      }
      if (b % 2) yield;
    }
    if (!this.groves.has(key)) return;
    this.groves.set(key, { items: new Float64Array(items), kinds: new Uint8Array(kinds) });
    this.dirty = true;
  }

  private bed(i: number, j: number) {
    const key = i + "," + j;
    const known = this.beds.get(key);
    if (known !== undefined) return known;
    this.beds.set(key, null);
    this.jobs.add(
      this.sow(i, j, key),
      () => Math.hypot((i + 0.5) * lowCell - this.lowX, (j + 0.5) * lowCell - this.lowZ) / 60,
      () => !this.beds.has(key),
    );
    return null;
  }
  private *sow(i: number, j: number, key: string): Generator<void, void, void> {
    const { land } = this,
      s = land.seed,
      random = dice(hash(i, j, s + 220)),
      x0 = i * lowCell,
      z0 = j * lowCell;
    // Heights and cover come from a small grid, which is plenty at this scale.
    const m = 7,
      h = new Float32Array(m * m),
      w = new Float32Array(m * m),
      f = new Float32Array(m * m);
    const trails = land.trailsNear(x0 + lowCell / 2, z0 + lowCell / 2, 16);
    for (let q = 0; q < m; q++)
      for (let p = 0; p < m; p++) {
        const x = x0 + (p / (m - 1)) * lowCell,
          z = z0 + (q / (m - 1)) * lowCell,
          k = q * m + p;
        h[k] = land.height(x, z);
        w[k] = land.wood(x, z, h[k]);
        f[k] = trails.length ? land.path(x, z, 8, trails) : 8;
      }
    yield;
    const at = (g: Float32Array, u: number, v: number) => {
      const p = Math.min(m - 2, Math.floor(u * (m - 1))),
        q = Math.min(m - 2, Math.floor(v * (m - 1))),
        a = u * (m - 1) - p,
        b = v * (m - 1) - q,
        k = q * m + p;
      return mix(mix(g[k], g[k + 1], a), mix(g[k + m], g[k + m + 1], a), b);
    };
    const bed: Record<Low, number[]> = { grass: [], fern: [], flowers: [], bluebells: [], sprig: [] };
    const put = (kind: Low, u: number, v: number, scale: number, y: number, wood: number, born = 0) =>
      bed[kind].push(
        x0 + u * lowCell,
        y - 0.03,
        z0 + v * lowCell,
        scale,
        random() * 6.283,
        random(),
        wood,
        born,
      );
    for (let n = 0; n < 330; n++) {
      const u = random(),
        v = random(),
        roll = random(),
        size = random();
      const y = at(h, u, v);
      if (y < 0.12) continue;
      const path = at(f, u, v);
      if (path < 1.1 + size * 0.7) continue;
      const wood = at(w, u, v),
        x = x0 + u * lowCell,
        z = z0 + v * lowCell;
      const slope =
        Math.abs(at(h, Math.min(1, u + 0.12), v) - at(h, Math.max(0, u - 0.12), v)) +
        Math.abs(at(h, u, Math.min(1, v + 0.12)) - at(h, u, Math.max(0, v - 0.12)));
      if (slope > 1.9) continue;
      if (this.barred(x, z, y)) continue;
      const patch = noise(x / 9, z / 9, s + 230) * 0.5 + 0.5,
        drift = noise(x / 26, z / 26, s + 231) * 0.5 + 0.5;
      const lush = 1 - smooth(0.25, 0.6, wood);
      if (roll < lush * 0.9 * (0.45 + patch * 0.75))
        put("grass", u, v, 0.42 + size * size * 0.85 * (0.5 + drift * 0.8), y, wood);
      else if (n < 95 && wood > 0.22 && patch > 0.46 && roll < 0.55)
        put("fern", u, v, 0.55 + size * 0.75, y, wood);
      else if (n < 190 && lush > 0.3 && drift > 0.62) put("flowers", u, v, 0.6 + size * 0.5, y, wood);
      else if (wood > 0.25 && wood < 0.86 && drift < 0.36 && patch > 0.4)
        put("bluebells", u, v, 0.65 + size * 0.5, y, wood);
      else if (n < 11 && wood > 0.3) put("sprig", u, v, 0.8 + size * 0.9, y, wood);
      else if (n < 150 && patch > 0.6) put("grass", u, v, 0.35 + size * 0.35, y, wood);
    }
    // Whatever the flame has touched stays in flower.
    for (const b of this.blooms) {
      if (b.x + b.r < x0 || b.z + b.r < z0 || b.x - b.r > x0 + lowCell || b.z - b.r > z0 + lowCell) continue;
      for (let n = 0; n < 150; n++) {
        const u = random(),
          v = random(),
          x = x0 + u * lowCell,
          z = z0 + v * lowCell,
          d = Math.hypot(x - b.x, z - b.z) / b.r;
        if (random() < d * 1.05) continue;
        const y = at(h, u, v);
        if (y < 0.12 || Math.abs(y - b.y) > 7 || this.barred(x, z, y)) continue;
        put(
          choose(random(), bloomMix),
          u,
          v,
          0.65 + random() * 0.55,
          y,
          at(w, u, v),
          b.born ? b.born + d * 1.6 + random() * 0.7 : 0,
        );
      }
    }
    if (!this.beds.has(key)) return;
    this.beds.set(key, bed);
    this.lowX = 1e9;
  }
  bloom(b: Bloom) {
    this.blooms.push(b);
    if (this.blooms.length > 400) this.blooms.shift();
    // Replant the squares it covers.
    for (let j = Math.floor((b.z - b.r) / lowCell); j <= Math.floor((b.z + b.r) / lowCell); j++)
      for (let i = Math.floor((b.x - b.r) / lowCell); i <= Math.floor((b.x + b.r) / lowCell); i++) {
        const key = i + "," + j;
        if (this.beds.get(key)) this.jobs.add(this.sow(i, j, key), () => -2);
      }
  }
  fresh() {
    this.lowX = 1e9;
  }
  // Clear anything planted before a building's walls were known.
  replant(x: number, z: number, r: number) {
    for (const [key] of this.groves) {
      const [i, j] = key.split(",").map(Number);
      if (Math.hypot((i + 0.5) * treeCell - x, (j + 0.5) * treeCell - z) < r + treeCell)
        this.groves.delete(key);
    }
    for (const [key] of this.beds) {
      const [i, j] = key.split(",").map(Number);
      if (Math.hypot((i + 0.5) * lowCell - x, (j + 0.5) * lowCell - z) < r + lowCell) this.beds.delete(key);
    }
    this.lastX = this.lowX = 1e9;
  }

  // Chop trees within `radius` of (x, z) — used by Sunblade Cleave battle magic.
  fell(x: number, z: number, radius: number): { x: number; y: number; z: number; h: number; r: number }[] {
    const cut: { x: number; y: number; z: number; h: number; r: number }[] = [];
    const m = radius + 4;
    for (let j = Math.floor((z - m) / treeCell); j <= Math.floor((z + m) / treeCell); j++)
      for (let i = Math.floor((x - m) / treeCell); i <= Math.floor((x + m) / treeCell); i++) {
        const key = `${i},${j}`,
          g = this.groves.get(key);
        if (!g || !g.kinds.length) continue;
        let removed = false;
        const nextItems: number[] = [],
          nextKinds: number[] = [];
        for (let k = 0; k < g.kinds.length; k++) {
          const at = k * stride,
            tx = g.items[at],
            ty = g.items[at + 1],
            tz = g.items[at + 2],
            scale = g.items[at + 3],
            kind = g.kinds[k];
          if (Math.hypot(tx - x, tz - z) <= radius + girths[kind] * scale) {
            this.felled.add(`${Math.round(tx)},${Math.round(tz)}`);
            cut.push({ x: tx, y: ty, z: tz, h: heights[kind] * scale, r: crowns[kind] * scale });
            removed = true;
            continue;
          }
          for (let c = 0; c < stride; c++) nextItems.push(g.items[at + c]);
          nextKinds.push(kind);
        }
        if (removed) {
          this.groves.set(key, { items: new Float64Array(nextItems), kinds: new Uint8Array(nextKinds) });
          this.dirty = true;
          this.lastX = 1e9;
        }
      }
    return cut;
  }

  trunksNear(x: number, z: number, radius: number, out: Trunk[]) {
    out.length = 0;
    const m = radius + 3;
    for (let j = Math.floor((z - m) / treeCell); j <= Math.floor((z + m) / treeCell); j++)
      for (let i = Math.floor((x - m) / treeCell); i <= Math.floor((x + m) / treeCell); i++) {
        const g = this.groves.get(i + "," + j);
        if (!g) continue;
        for (let k = 0; k < g.kinds.length; k++) {
          const at = k * stride,
            kind = g.kinds[k];
          if (kind === sapling) continue;
          const r = girths[kind] * g.items[at + 3] * 1.18;
          if (Math.hypot(g.items[at] - x, g.items[at + 2] - z) < radius + r)
            out.push({ x: g.items[at], z: g.items[at + 2], y: g.items[at + 1], r });
        }
      }
    return out;
  }

  shift(ox: number, oz: number) {
    this.ox = ox;
    this.oz = oz;
    this.lastX = this.lowX = 1e9;
  }
  update(x: number, z: number) {
    if (this.dirty || Math.hypot(x - this.lastX, z - this.lastZ) > 4) {
      this.lastX = x;
      this.lastZ = z;
      this.dirty = false;
      this.gather(x, z);
    }
    if (Math.hypot(x - this.lowX, z - this.lowZ) > 2.2) {
      this.lowX = x;
      this.lowZ = z;
      this.gatherLow(x, z);
    }
  }
  private gather(x: number, z: number) {
    const { near, mid, far } = this.reach,
      { ox, oz } = this;
    for (const c of [...this.near, ...this.mid, this.far, this.stones]) c.clear();
    const cards = this.cards.array as Float32Array;
    for (let j = Math.floor((z - far) / treeCell); j <= Math.floor((z + far) / treeCell); j++)
      for (let i = Math.floor((x - far) / treeCell); i <= Math.floor((x + far) / treeCell); i++) {
        const away = Math.hypot((i + 0.5) * treeCell - x, (j + 0.5) * treeCell - z);
        if (away > far + treeCell * 0.7) continue;
        const g = this.grove(i, j);
        if (!g) continue;
        for (let k = 0; k < g.kinds.length; k++) {
          const at = k * stride,
            kind = g.kinds[k],
            d = Math.hypot(g.items[at] - x, g.items[at + 2] - z);
          if (d < near + 12) this.near[kind].add(g.items, at, ox, oz);
          if (d < mid + 20) this.mid[kind].add(g.items, at, ox, oz);
          if (d > mid - 6 && d < far && kind !== sapling && this.far.count < cards.length / 4) {
            const c = this.far.count * 4;
            cards[c] = crowns[kind];
            cards[c + 1] = heights[kind] * 1.12;
            cards[c + 2] = kind;
            this.far.add(g.items, at, ox, oz);
          }
        }
      }
    // Boulders gather on slopes and by water.
    const s = this.land.seed,
      gap = 13,
      r = mid * 0.9;
    const m = Math.ceil(r / gap);
    const item = new Float64Array(8);
    for (let b = -m; b <= m; b++)
      for (let a = -m; a <= m; a++) {
        const p = Math.floor(x / gap) + a,
          q = Math.floor(z / gap) + b;
        if (chance(p, q, s + 240) > 0.3) continue;
        const rock = this.rock(p, q);
        if (!rock) continue;
        item.set([rock.x, rock.y, rock.z, rock.r, rock.yaw, chance(p, q, s + 246), rock.wood, 0]);
        this.stones.add(item, 0, ox, oz);
      }
    for (const c of [...this.near, ...this.mid, this.far, this.stones]) c.done();
    this.cards.clearUpdateRanges();
    this.cards.addUpdateRange(0, this.far.count * 4);
    this.cards.needsUpdate = true;
    for (const [key] of this.groves) {
      const [i, j] = key.split(",").map(Number);
      if (Math.hypot((i + 0.5) * treeCell - x, (j + 0.5) * treeCell - z) > far + 260) this.groves.delete(key);
    }
  }
  private readonly rocks = new Map<
    string,
    { x: number; y: number; z: number; r: number; yaw: number; wood: number } | null
  >();
  rock(p: number, q: number) {
    const key = p + "," + q;
    let rock = this.rocks.get(key);
    if (rock !== undefined) return rock;
    rock = null;
    const s = this.land.seed,
      gap = 13;
    if (chance(p, q, s + 240) <= 0.3) {
      const x = (p + chance(p, q, s + 241)) * gap,
        z = (q + chance(p, q, s + 242)) * gap,
        y = this.land.height(x, z);
      const slope = Math.hypot(this.land.height(x + 2, z) - y, this.land.height(x, z + 2) - y) / 2;
      const r =
        0.35 + chance(p, q, s + 243) ** 4 * 2.6 + smooth(0.3, 0.8, slope) * chance(p, q, s + 244) * 1.7;
      if (
        y > -2 &&
        chance(p, q, s + 245) < 0.35 + slope * 1.4 &&
        this.land.path(x, z, 8) > r + 1.6 &&
        !this.barred(x, z, y) &&
        !this.doorstep(x, z)
      )
        rock = {
          x,
          y: y - r * 0.24,
          z,
          r,
          yaw: chance(p, q, s + 247) * 6.283,
          wood: this.land.wood(x, z, y),
        };
    }
    this.rocks.set(key, rock);
    if (this.rocks.size > 6000) this.rocks.clear();
    return rock;
  }
  // Nothing heavy may block the way into a hill.
  private doorstep(x: number, z: number) {
    const { kind, door } = this.land.siteAt(x, z);
    return kind === "cave" && Math.hypot(x - door.x, z - door.z) < 24;
  }
  private gatherLow(x: number, z: number) {
    const r = this.reach.low;
    for (const k of lowKinds) this.low[k].clear();
    // Fill from the middle outwards so the nearest plants are never dropped.
    const n = Math.ceil(r / lowCell),
      ci = Math.floor(x / lowCell),
      cj = Math.floor(z / lowCell);
    for (let ring = 0; ring <= n; ring++)
      for (let b = -ring; b <= ring; b++)
        for (let a = -ring; a <= ring; a++) {
          if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
          const i = ci + a,
            j = cj + b;
          if (Math.hypot((i + 0.5) * lowCell - x, (j + 0.5) * lowCell - z) > r + lowCell * 0.7) continue;
          const bed = this.bed(i, j);
          if (!bed) continue;
          for (const k of lowKinds)
            for (let at = 0; at < bed[k].length; at += stride) this.low[k].add(bed[k], at, this.ox, this.oz);
        }
    for (const list of this.extras.values()) {
      if (!list.length || Math.hypot(list[0].at[0] - x, list[0].at[2] - z) > r + 90) continue;
      for (const { kind, at } of list)
        if (Math.hypot(at[0] - x, at[2] - z) < r) this.low[kind].add(at, 0, this.ox, this.oz);
    }
    for (const k of lowKinds) this.low[k].done();
    for (const [key] of this.beds) {
      const [i, j] = key.split(",").map(Number);
      if (Math.hypot((i + 0.5) * lowCell - x, (j + 0.5) * lowCell - z) > r + 60) this.beds.delete(key);
    }
  }
  dispose() {
    for (const c of [...this.near, ...this.mid, this.far, this.stones, ...lowKinds.map((k) => this.low[k])])
      c.dispose(this.scene);
    this.atlas.colour.dispose();
    this.atlas.normal.dispose();
  }
}

// Crossed cards, leaning apart, for grass and flowers.
function tuft(layer: number, width: number, height: number, cards: number, spread = 0.14) {
  const b = new Builder(),
    random = dice(layer * 31 + 7);
  for (let k = 0; k < cards; k++) {
    const a = (k / cards) * Math.PI + random() * 0.5,
      c = Math.cos(a),
      s = Math.sin(a),
      lean = (random() - 0.5) * 0.3,
      off = (random() - 0.5) * spread,
      first = b.count;
    for (let q = 0; q <= 2; q++) {
      const t = q / 2;
      for (const e of [-1, 1])
        b.vertex(
          c * e * width * 0.5 - s * (off + lean * t * t),
          t * height,
          s * e * width * 0.5 + c * (off + lean * t * t),
          c * e * 0.35,
          0.9,
          s * e * 0.35,
          e * 0.5 + 0.5,
          1 - t,
          t * t * 0.3,
          t * t * 0.05,
          random() * 6,
          layer,
        );
    }
    for (let q = 0; q < 2; q++)
      b.quad(first + q * 2, first + q * 2 + 1, first + q * 2 + 3, first + q * 2 + 2);
  }
  return b.geometry();
}
function fernShape() {
  const b = new Builder(),
    random = dice(77);
  for (let k = 0; k < 9; k++) {
    const a = k * 2.399 + random() * 0.4,
      c = Math.cos(a),
      s = Math.sin(a),
      length = 0.85 + random() * 0.35,
      rise = 1.15 - (k / 9) * 0.5,
      first = b.count;
    let x = 0.03,
      y = 0,
      angle = rise;
    const rows = 5;
    for (let q = 0; q <= rows; q++) {
      const t = q / rows,
        w = 0.21 * (1 - 0.3 * t);
      for (const e of [-1, 1])
        b.vertex(
          c * x - s * w * e,
          y - Math.abs(w) * 0.12,
          s * x + c * w * e,
          -s * e * 0.3 - c * 0.25,
          0.9,
          c * e * 0.3 - s * 0.25,
          e * 0.5 + 0.5,
          1 - t,
          t * 0.12,
          t * 0.03,
          k,
          3,
        );
      x += (Math.cos(angle) * length) / rows;
      y += (Math.sin(angle) * length) / rows;
      angle -= 0.42;
    }
    for (let q = 0; q < rows; q++)
      b.quad(first + q * 2, first + q * 2 + 1, first + q * 2 + 3, first + q * 2 + 2);
  }
  return b.geometry();
}
function boulder() {
  const b = new Builder(),
    n = 14;
  const at = (u: number, v: number) => {
    const a = u * Math.PI * 2,
      e = (v - 0.5) * Math.PI;
    let x = Math.cos(a) * Math.cos(e),
      y = Math.sin(e),
      z = Math.sin(a) * Math.cos(e);
    // Flat planes cut from a ball read as split stone.
    let r = 1.12;
    const random = dice(12);
    for (let k = 0; k < 15; k++) {
      let px = random() * 2 - 1,
        py = random() * 1.7 - 0.7,
        pz = random() * 2 - 1;
      const l = Math.hypot(px, py, pz);
      px /= l;
      py /= l;
      pz /= l;
      const d = x * px + y * py + z * pz;
      if (d > 0.01) r = Math.min(r, (0.72 + random() * 0.24) / d);
      else random();
    }
    x *= r;
    y *= r * 0.78;
    z *= r * 1.12;
    return [x, y, z] as const;
  };
  for (let q = 0; q <= n; q++)
    for (let p = 0; p <= n * 2; p++) {
      const [x, y, z] = at((p % (n * 2)) / (n * 2), q / n);
      b.vertex(x, y, z, 0, 1, 0, p / n, q / n);
    }
  for (let q = 0; q < n; q++)
    for (let p = 0; p < n * 2; p++) {
      const a = q * (n * 2 + 1) + p;
      b.quad(a, a + n * 2 + 1, a + n * 2 + 2, a + 1);
    }
  b.smoothFrom(0, n * 2);
  return b.geometry();
}
function rockSurface(shared: Uniforms, range: number[]) {
  return surface(
    shared,
    /* glsl */ `
attribute vec4 aPlace; attribute vec4 aSpin; uniform vec4 uRange;
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying float vFade;
void main() {
  float c = cos(aSpin.x), s = sin(aSpin.x);
  mat2 turn = mat2(c, -s, s, c);
  vec3 p = position * aPlace.w; p.xz = turn * p.xz; p += aPlace.xyz;
  vec3 n = normal; n.xz = turn * n.xz;
  vP = p; vN = n; vData = vec4(position.y, aSpin.yz, aPlace.y);
  vFade = 1. - smoothstep(uRange.z, uRange.w, distance(p.xz, uEye.xz));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec4 vData; varying float vFade;
void cut() { if (weave(gl_FragCoord.xy) > vFade) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP), b; float h;
  vec4 c = tri(vP + vData.y * 9., n, .5, ROCK, b, h, 1.35);
  float m = texture2D(tNoise, vP.xz / 9. + vP.y / 13.).r;
  float moss = smoothstep(.5, .75, n.y * .75 + vData.z * .4 + (m - .5) * .9 - smoothstep(.6, -1., vP.y) * .5);
  c.rgb = mix(c.rgb * (.8 + .3 * vData.y), skin(vP.xz * .9, MOSS).rgb * .92, moss);
  float ao = mix(.45, 1., smoothstep(-.1, .5, vData.x)) * mix(1., h, .7 * (1. - moss));
  Skin s = Skin(c.rgb, .9, 0., ao, 0., vData.z * .8, .06);
  return shade(vP, normalize(mix(b, n, moss * .4)), v, s, sunShadow(vP, n, vData.z * .8), 1.);
}
#endif`,
    { own: { uRange: { value: range } } },
  );
}

// Photograph every tree from eight sides, once, for use in the distance.
function photograph(
  renderer: WebGLRenderer,
  shared: Uniforms,
  shapes: { bark: BufferGeometry; leaves: BufferGeometry | null }[],
) {
  const size = 2048;
  const target = (type?: typeof HalfFloatType) =>
    new WebGLRenderTarget(size, size, {
      type,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      anisotropy: 4,
    });
  const colour = target(HalfFloatType),
    normal = target();
  const make = (leafy: boolean, normals: boolean) =>
    new ShaderMaterial({
      uniforms: shared,
      side: DoubleSide,
      vertexShader:
        "attribute vec4 data; varying vec2 vUv; varying vec3 vN; varying vec4 vData; varying float vY; void main() { vUv = uv; vN = normal; vData = data; vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader:
        common +
        sampling +
        "uniform sampler2DArray tLeaf; varying vec2 vUv; varying vec3 vN; varying vec4 vData; varying float vY;\nvoid main() {" +
        (leafy
          ? "vec4 c = texture(tLeaf, vec3(vUv, vData.w)); if (c.a < .42) discard;"
          : "vec4 c = skin(vUv, BARK); c.rgb = mix(c.rgb, skin(vUv, MOSS).rgb * .8, smoothstep(.45, .8, vData.w * exp(-max(vY, 0.) * .3)));") +
        (normals ? "gl_FragColor = vec4(normalize(vN) * .5 + .5, 1.);" : "gl_FragColor = vec4(c.rgb, 1.);") +
        "}",
    });
  const materials = [make(false, false), make(true, false), make(false, true), make(true, true)];
  const scene = new Scene(),
    tile = size / 8;
  const clear = renderer.getClearAlpha();
  renderer.setClearAlpha(0);
  shapes.forEach((shape, k) => {
    const h = heights[k] * 1.12,
      w = crowns[k];
    const camera = new OrthographicCamera(-w, w, h, -1, 0.1, 120);
    const bark = new Mesh(shape.bark, materials[0]);
    scene.add(bark);
    const leaves = shape.leaves && new Mesh(shape.leaves, materials[1]);
    if (leaves) scene.add(leaves);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      camera.position.set(Math.sin(a) * 60, 0, Math.cos(a) * 60);
      camera.lookAt(0, 0, 0);
      for (const [t, at] of [
        [colour, 0],
        [normal, 2],
      ] as const) {
        bark.material = materials[at];
        if (leaves) leaves.material = materials[at + 1];
        t.viewport.set(i * tile, k * tile, tile, tile);
        t.scissor.set(i * tile, k * tile, tile, tile);
        t.scissorTest = true;
        renderer.setRenderTarget(t);
        renderer.clear();
        renderer.render(scene, camera);
      }
    }
    scene.clear();
  });
  renderer.setRenderTarget(null);
  renderer.setClearAlpha(clear);
  for (const t of [colour, normal]) {
    t.scissorTest = false;
    t.viewport.set(0, 0, size, size);
  }
  for (const m of materials) m.dispose();
  return { colour, normal };
}
