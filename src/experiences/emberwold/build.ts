import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";

type V = [number, number, number];

// Collects vertices for one mesh. Every surface in the world uses this layout:
// a normal, a texture position, and four values its shader can interpret.
export class Builder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly data: number[] = [];
  readonly face: number[] = [];
  readonly index: number[] = [];

  get count() {
    return this.position.length / 3;
  }
  vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    a = 0,
    b = 0,
    c = 0,
    d = 0,
  ) {
    this.position.push(x, y, z);
    this.normal.push(nx, ny, nz);
    this.uv.push(u, v);
    this.data.push(a, b, c, d);
    return this.count - 1;
  }
  quad(a: number, b: number, c: number, d: number) {
    this.index.push(a, b, c, a, c, d);
  }

  // A tube through the given points. `radius` may vary with angle, which is
  // how trunks grow buttresses and piers gather into clustered shafts.
  tube(
    points: V[],
    radius: (t: number, angle: number) => number,
    sides: number,
    {
      data = [0, 0, 0, 0],
      around = 1,
      along = 1,
      cap = false,
    }: { data?: number[]; around?: number; along?: number; cap?: boolean } = {},
  ) {
    const n = points.length,
      first = this.count;
    const tangent = new Vector3(),
      side = new Vector3(),
      other = new Vector3(),
      p = new Vector3(),
      q = new Vector3();
    let length = 0;
    for (let i = 0; i < n; i++) {
      p.set(...points[Math.max(0, i - 1)]);
      q.set(...points[Math.min(n - 1, i + 1)]);
      tangent.subVectors(q, p).normalize();
      if (i === 0) side.set(Math.abs(tangent.y) > 0.9 ? 1 : 0, Math.abs(tangent.y) > 0.9 ? 0 : 1, 0);
      side.addScaledVector(tangent, -side.dot(tangent)).normalize();
      other.crossVectors(tangent, side);
      if (i)
        length += Math.hypot(
          points[i][0] - points[i - 1][0],
          points[i][1] - points[i - 1][1],
          points[i][2] - points[i - 1][2],
        );
      const t = i / (n - 1);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          r = radius(t, a);
        const nx = side.x * c + other.x * s,
          ny = side.y * c + other.y * s,
          nz = side.z * c + other.z * s;
        this.vertex(
          points[i][0] + nx * r,
          points[i][1] + ny * r,
          points[i][2] + nz * r,
          nx,
          ny,
          nz,
          (k / sides) * around,
          length * along,
          data[0],
          data[1],
          data[2],
          data[3],
        );
      }
    }
    const row = sides + 1;
    for (let i = 0; i < n - 1; i++)
      for (let k = 0; k < sides; k++) {
        const a = first + i * row + k;
        this.quad(a, a + 1, a + row + 1, a + row);
      }
    if (cap) {
      const top = first + (n - 1) * row;
      for (let k = 1; k < sides - 1; k++) this.index.push(top, top + k, top + k + 1);
    }
    return first;
  }

  // Recompute smooth normals from the triangles of a range of vertices.
  smoothFrom(first: number, seam = 0) {
    const { position: p, normal: n, index } = this,
      start = first * 3;
    for (let i = start; i < n.length; i++) n[i] = 0;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3,
        b = index[t + 1] * 3,
        c = index[t + 2] * 3;
      if (a < start) continue;
      const ux = p[b] - p[a],
        uy = p[b + 1] - p[a + 1],
        uz = p[b + 2] - p[a + 2],
        vx = p[c] - p[a],
        vy = p[c + 1] - p[a + 1],
        vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy,
        y = uz * vx - ux * vz,
        z = ux * vy - uy * vx;
      for (const i of [a, b, c]) {
        n[i] += x;
        n[i + 1] += y;
        n[i + 2] += z;
      }
    }
    // Weld the two edges of a closed tube.
    if (seam)
      for (let i = first; i + seam < this.count; i += seam + 1)
        for (let k = 0; k < 3; k++) {
          const a = i * 3 + k,
            b = (i + seam) * 3 + k;
          n[a] = n[b] = n[a] + n[b];
        }
    for (let i = start; i < n.length; i += 3) {
      const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
      n[i] /= l;
      n[i + 1] /= l;
      n[i + 2] /= l;
    }
  }

  geometry() {
    const g = new BufferGeometry();
    const count = this.count;
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.position), 3));
    const n = new Int8Array(count * 4);
    for (let i = 0; i < count; i++)
      for (let k = 0; k < 3; k++)
        n[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, this.normal[i * 3 + k])) * 127);
    g.setAttribute("normal", new BufferAttribute(n, 4, true));
    g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute("data", new BufferAttribute(new Float32Array(this.data), 4));
    if (this.face.length) g.setAttribute("face", new BufferAttribute(new Float32Array(this.face), 4));
    g.setIndex(
      new BufferAttribute(count > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1),
    );
    g.computeBoundingSphere();
    return g;
  }
}

// Instanced copies are culled by hand, so three.js should never drop them.
export const everywhere = new Sphere(new Vector3(), 1e7);
