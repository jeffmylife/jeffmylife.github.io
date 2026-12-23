import type { Point, Walkfield } from "./places";

// Build the coarse grid only on the first long click. Short, clear steps
// and the entire guided walk never need pathfinding. Sub-cell collision is
// always resolved by the continuous Wasm field.
const step = 0.5,
  width = 201,
  depth = 241,
  size = width * depth;
function index(x: number, z: number) {
  return Math.round(x / step + 100) + Math.round(z / step + 130) * width;
}
function point(i: number): Point {
  return [((i % width) - 100) * step, (Math.floor(i / width) - 130) * step];
}
const neighbors = [1, -1, width, -width, width + 1, width - 1, -width + 1, -width - 1];

export class Routes {
  private grid?: Uint8Array;
  constructor(private field: Walkfield) {}

  private clear(a: Point, b: Point) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const n = Math.ceil(Math.hypot(dx, dz) / 0.125);
    for (let i = 1; i < n; i++) {
      if (this.field.clearance(a[0] + (dx * i) / n, a[1] + (dz * i) / n) < 0.045) return false;
    }
    return true;
  }

  private nearest(p: Point) {
    const cell = index(...p);
    let chosen = -1,
      best = Infinity;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const id = cell + i + j * width;
        if (!this.grid?.[id]) continue;
        const [x, z] = point(id);
        const score = (x - p[0]) ** 2 + (z - p[1]) ** 2;
        if (score < best) {
          best = score;
          chosen = id;
        }
      }
    return chosen;
  }

  find(from: Point, to: Point): Point[] {
    const margin = this.field.clearance(...to);
    if (margin < -1.5) return [];
    if (margin > 0.12 && this.clear(from, to)) return [to];
    if (!this.grid) {
      this.grid = new Uint8Array(size);
      for (let i = 0; i < size; i++) this.grid[i] = Number(this.field.clearance(...point(i)) > 0.21);
    }
    const source = this.nearest(from),
      goal = this.nearest(to);
    if (source < 0 || goal < 0) return [];
    const via = new Int32Array(size).fill(-1),
      queue = new Int32Array(size);
    via[source] = source;
    queue[0] = source;
    let head = 0,
      tail = 1;
    while (head < tail && via[goal] < 0) {
      const id = queue[head++];
      for (const offset of neighbors) {
        const next = id + offset;
        if (this.grid[next] && via[next] === -1) {
          via[next] = id;
          queue[tail++] = next;
        }
      }
    }
    if (via[goal] < 0) return [];
    const raw: Point[] = [point(goal)];
    // Preserve the exact destination after a detour. A rounded grid cell
    // can miss the first step of the camera path by more than 30 cm.
    if (margin > 0.12 && this.clear(raw[0], to)) raw.unshift(to);
    for (let at = goal; at !== source; at = via[at]) raw.push(point(via[at]));
    const result: Point[] = [];
    let start = from;
    // Pull the path tight around parapets without cutting through pillars.
    for (let i = raw.length - 1; i >= 0;) {
      let furthest = i;
      while (furthest > 0 && this.clear(start, raw[furthest - 1])) furthest--;
      start = raw[furthest];
      result.push(start);
      i = furthest - 1;
    }
    return result;
  }
}
