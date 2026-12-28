import { BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3, type Scene } from "three";
import type { Jobs, Work } from "./jobs";
import type { Land } from "./land";
import { clamp, smooth } from "./noise";
import { RawGrids } from "./rawGrids";
import type { Surface } from "./surfaces";

const grid = 32;
const leaf = 32; // metres along the side of the finest tile
const top = 2048;
const row = grid + 3; // one hanging row all round hides the joins

interface Tile {
  key: string;
  x: number;
  z: number;
  size: number;
  low: number;
  high: number;
  mesh: Mesh | null;
  asked: boolean;
  seen: number;
}

// Rolling ground, finer underfoot and coarser towards the horizon.
export class Terrain {
  private readonly tiles = new Map<string, Tile>();
  private readonly index: BufferAttribute;
  private readonly grids: RawGrids;
  private pass = 0;
  private lastX = 1e9;
  private lastZ = 1e9;
  private settled = false;
  ox = 0;
  oz = 0;

  constructor(
    private readonly land: Land,
    private readonly scene: Scene,
    private readonly jobs: Jobs,
    private readonly look: Surface,
    private readonly detail: number,
  ) {
    this.grids = new RawGrids(land.seed);
    const index: number[] = [];
    for (let z = 0; z < row - 1; z++)
      for (let x = 0; x < row - 1; x++) {
        const a = z * row + x;
        index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    this.index = new BufferAttribute(new Uint16Array(index), 1);
  }

  private tile(size: number, i: number, j: number) {
    const key = size + ":" + i + ":" + j;
    let t = this.tiles.get(key);
    if (!t) {
      t = { key, x: i * size, z: j * size, size, low: -10, high: 160, mesh: null, asked: false, seen: 0 };
      this.tiles.set(key, t);
    }
    t.seen = this.pass;
    return t;
  }
  private distance(t: Tile, x: number, z: number) {
    const dx = Math.max(t.x - x, 0, x - t.x - t.size),
      dz = Math.max(t.z - z, 0, z - t.z - t.size);
    return Math.hypot(dx, dz);
  }
  private ask(t: Tile) {
    if (t.asked) return;
    t.asked = true;
    this.settled = false;
    this.jobs.add(
      this.shape(t),
      () => this.distance(t, this.lastX, this.lastZ) / t.size + (t.size === top ? -4 : 0),
      () => this.tiles.get(t.key) !== t,
    );
  }

  private *shape(t: Tile): Work {
    const { land } = this,
      step = t.size / grid,
      n = row + 2;
    const h = new Float32Array(n * n),
      asked = this.grids.ask(t.x - 2 * step, t.z - 2 * step, step, n);
    if (asked) yield asked.done;
    const raw = asked?.raw;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++)
        h[z * n + x] = land.height(t.x + (x - 2) * step, t.z + (z - 2) * step, raw?.[z * n + x]);
      if (z % 9 === 8) yield;
    }
    const position = new Float32Array(row * row * 3),
      normal = new Int8Array(row * row * 4),
      data = new Uint8Array(row * row * 4);
    let low = 1e9,
      high = -1e9;
    const trails = land.trailsNear(t.x + t.size / 2, t.z + t.size / 2, t.size / 2 + 8);
    for (let z = 0; z < row; z++) {
      for (let x = 0; x < row; x++) {
        const k = z * row + x,
          q = (z + 1) * n + x + 1;
        const skirt = x === 0 || z === 0 || x === row - 1 || z === row - 1;
        const cx = clamp(x - 1, 0, grid),
          cz = clamp(z - 1, 0, grid);
        const y = h[(cz + 2) * n + cx + 2];
        low = Math.min(low, y);
        high = Math.max(high, y);
        position[k * 3] = cx * step;
        position[k * 3 + 1] = skirt ? y - step * 1.6 - 0.2 : y;
        position[k * 3 + 2] = cz * step;
        const e = skirt ? (cz + 2) * n + cx + 2 : q;
        const gx = (h[e - 1] - h[e + 1]) / (2 * step),
          gz = (h[e - n] - h[e + n]) / (2 * step),
          l = Math.hypot(gx, gz, 1);
        normal[k * 4] = (gx / l) * 127;
        normal[k * 4 + 1] = 127 / l;
        normal[k * 4 + 2] = (gz / l) * 127;
        const wx = t.x + cx * step,
          wz = t.z + cz * step;
        data[k * 4] = land.wood(wx, wz, y) * 255;
        data[k * 4 + 1] =
          trails.length && step < 9 ? smooth(2.7, 0.5, land.path(wx, wz, 6, trails)) * 255 : 0;
        data[k * 4 + 2] = smooth(1.5, 0.1, y) * 255;
      }
      if (z % 9 === 8) yield;
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(position, 3));
    g.setAttribute("normal", new BufferAttribute(normal, 4, true));
    g.setAttribute("data", new BufferAttribute(data, 4, true));
    g.setIndex(this.index);
    g.boundingSphere = new Sphere(
      new Vector3(t.size / 2, (low + high) / 2, t.size / 2),
      Math.hypot(t.size * 0.71, (high - low) / 2 + step * 2),
    );
    const mesh = new Mesh(g, this.look.look);
    mesh.userData.caster = this.look.caster;
    if (t.size <= 128) mesh.layers.enable(2);
    if (t.size <= 32) mesh.layers.enable(1);
    mesh.position.set(t.x - this.ox, 0, t.z - this.oz);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.visible = false;
    t.mesh = mesh;
    t.low = low;
    t.high = high;
    this.scene.add(mesh);
    this.settled = false;
  }

  shift(ox: number, oz: number) {
    this.ox = ox;
    this.oz = oz;
    for (const t of this.tiles.values()) {
      t.mesh?.position.set(t.x - ox, 0, t.z - oz);
      t.mesh?.updateMatrix();
    }
  }

  update(x: number, z: number) {
    if (this.settled && Math.hypot(x - this.lastX, z - this.lastZ) < 3) return;
    this.lastX = x;
    this.lastZ = z;
    this.settled = true;
    this.pass++;
    for (const t of this.tiles.values()) if (t.mesh) t.mesh.visible = false;
    const visit = (t: Tile): boolean => {
      const d = this.distance(t, x, z);
      if (t.size > leaf && d < t.size * this.detail) {
        const half = t.size / 2,
          i = t.x / half,
          j = t.z / half;
        const four = [
          this.tile(half, i, j),
          this.tile(half, i + 1, j),
          this.tile(half, i, j + 1),
          this.tile(half, i + 1, j + 1),
        ];
        // A tile gives way only when everything that replaces it is ready.
        if (four.every((c) => this.ready(c))) {
          four.forEach(visit);
          return true;
        }
        four.forEach((c) => this.ask(c));
      }
      if (t.mesh) {
        t.mesh.visible = true;
        return true;
      }
      this.ask(t);
      return false;
    };
    const reach = 3000;
    for (let j = Math.floor((z - reach) / top); j <= Math.floor((z + reach) / top); j++)
      for (let i = Math.floor((x - reach) / top); i <= Math.floor((x + reach) / top); i++) {
        const t = this.tile(top, i, j);
        if (this.distance(t, x, z) < reach) visit(t);
      }
    for (const t of this.tiles.values())
      if (t.seen < this.pass - 40) {
        this.drop(t);
        this.tiles.delete(t.key);
      }
  }
  private ready(t: Tile) {
    return !!t.mesh;
  }
  private drop(t: Tile) {
    if (!t.mesh) return;
    this.scene.remove(t.mesh);
    t.mesh.geometry.index = null;
    t.mesh.geometry.dispose();
    t.mesh = null;
  }
  dispose() {
    this.grids.dispose();
    for (const t of this.tiles.values()) this.drop(t);
    this.tiles.clear();
  }
}
