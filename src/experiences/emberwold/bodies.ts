import {
  BufferAttribute,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  NearestFilter,
  RGBAFormat,
} from "three";
import { everywhere } from "./build";
import type { Bone, V } from "./rig";

// Sculpted bodies, baked by `pnpm sculpt`. One file holds each family.
export interface Body {
  attributes: Record<string, BufferAttribute>;
  // The same vertices joined by fewer and fewer triangles.
  levels: BufferAttribute[];
}
export type Bodies = Record<string, Body>;
const stride = 28;

export async function loadBodies(file: "deer" | "shiba" | "wanderer", cancel?: AbortSignal): Promise<Bodies> {
  const response = await fetch(`/emberwold/${file}.bin`, { signal: cancel });
  if (!response.ok || !response.body)
    throw Error("Some of the artwork didn’t load. Check your connection and try again.");
  const raw = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).arrayBuffer();
  const size = new DataView(raw).getUint32(0, true),
    parts = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size))) as {
      name: string;
      vertices: number;
      levels: number[];
    }[],
    bodies: Bodies = {};
  let at = 4 + size;
  for (const { name, vertices: n, levels } of parts) {
    // Columns of differences between neighbours, which pack down small.
    const from = new Uint8Array(raw, at, n * stride);
    const take = (first: number, width: number) => {
      const rows = new Uint8Array(n * width);
      for (let b = 0; b < width; b++)
        for (let i = 0, v = 0; i < n; i++)
          rows[i * width + b] = v = (v + from[(first + b) * n + i]) & 255;
      return rows.buffer;
    };
    at += n * stride;
    const count = levels.reduce((a, b) => a + b, 0),
      low = new Uint8Array(raw, at, count),
      high = new Uint8Array(raw, at + count, count),
      index = new Uint16Array(count);
    for (let i = 0, v = 0; i < count; i++) index[i] = v = (v + low[i] + (high[i] << 8)) & 65535;
    at += count * 2;
    let first = 0;
    bodies[name] = {
      attributes: {
        position: new BufferAttribute(new Int16Array(take(0, 8)), 4, true),
        normal: new BufferAttribute(new Int8Array(take(8, 4)), 4, true),
        data: new BufferAttribute(new Uint8Array(take(12, 4)), 4, true),
        flow: new BufferAttribute(new Int8Array(take(16, 4)), 4, true),
        joint: new BufferAttribute(new Uint8Array(take(20, 4)), 4),
        weight: new BufferAttribute(new Uint8Array(take(24, 4)), 4, true),
      },
      levels: levels.map((l) => new BufferAttribute(index.slice(first, (first += l)), 1)),
    };
  }
  return bodies;
}

// One unit of the file is this many metres.
const metres = 2.6;
export const skinning = /* glsl */ `
uniform highp sampler2D tBones;
attribute vec4 joint; attribute vec4 weight; attribute vec4 flow;
attribute float aRow;
vec3 rested() { return position * ${metres.toFixed(1)}; }
mat3x4 bones() {
  int row = int(aRow + .5);
  mat3x4 m = mat3x4(0.);
  for (int i = 0; i < 4; i++) {
    if (weight[i] <= 0.) break;
    int k = int(joint[i] + .5) * 3;
    m += weight[i] * mat3x4(texelFetch(tBones, ivec2(k, row), 0), texelFetch(tBones, ivec2(k + 1, row), 0), texelFetch(tBones, ivec2(k + 2, row), 0));
  }
  return m;
}
`;

// Every pose of one kind of body, one row of the picture for each of them.
export class Poses {
  readonly picture: DataTexture;
  private readonly data: Float32Array;
  constructor(
    readonly bones: Bone[],
    readonly rows: number,
  ) {
    this.data = new Float32Array(bones.length * 3 * rows * 4);
    this.picture = new DataTexture(this.data, bones.length * 3, rows, RGBAFormat, FloatType);
    this.picture.minFilter = this.picture.magFilter = NearestFilter;
  }
  write(row: number, s: Skeleton, x: number, y: number, z: number, yaw: number, size = 1) {
    const { data, bones } = this,
      { turn, at } = s,
      c = Math.cos(yaw) * size,
      n = Math.sin(yaw) * size;
    let o = row * bones.length * 12;
    for (let i = 0; i < bones.length; i++) {
      const m = i * 9,
        [a, b, d] = bones[i].at,
        px = at[i * 3] - turn[m] * a - turn[m + 1] * b - turn[m + 2] * d,
        py = at[i * 3 + 1] - turn[m + 3] * a - turn[m + 4] * b - turn[m + 5] * d,
        pz = at[i * 3 + 2] - turn[m + 6] * a - turn[m + 7] * b - turn[m + 8] * d;
      for (let k = 0; k < 3; k++) {
        data[o + k] = c * turn[m + k] + n * turn[m + 6 + k];
        data[o + 4 + k] = size * turn[m + 3 + k];
        data[o + 8 + k] = c * turn[m + 6 + k] - n * turn[m + k];
      }
      data[o + 3] = c * px + n * pz + x;
      data[o + 7] = size * py + y;
      data[o + 11] = c * pz - n * px + z;
      o += 12;
    }
  }
  dispose() {
    this.picture.dispose();
  }
}

// Bones are placed one at a time, parents before their children.
export class Skeleton {
  readonly turn: Float32Array;
  readonly at: Float32Array;
  constructor(readonly bones: Bone[]) {
    this.turn = new Float32Array(bones.length * 9);
    this.at = new Float32Array(bones.length * 3);
  }
  // Where a point of the resting body has moved to.
  carry(i: number, p: V): V {
    const { turn: t, at, bones } = this,
      m = i * 9,
      b = bones[i].at,
      x = p[0] - b[0],
      y = p[1] - b[1],
      z = p[2] - b[2];
    return [
      at[i * 3] + t[m] * x + t[m + 1] * y + t[m + 2] * z,
      at[i * 3 + 1] + t[m + 3] * x + t[m + 4] * y + t[m + 5] * z,
      at[i * 3 + 2] + t[m + 6] * x + t[m + 7] * y + t[m + 8] * z,
    ];
  }
  private settle(i: number) {
    const { parent, at } = this.bones[i];
    const [x, y, z] = parent < 0 ? at : this.carry(parent, at);
    this.at[i * 3] = x;
    this.at[i * 3 + 1] = y;
    this.at[i * 3 + 2] = z;
  }
  // The first bone may stand anywhere.
  root(x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    const [a, b, c] = this.bones[0].at;
    this.at.set([a + x, b + y, c + z]);
    this.face(0, rx, ry, rz, false);
  }
  // Turn a bone from where its parent holds it.
  bend(i: number, rx = 0, ry = 0, rz = 0) {
    this.settle(i);
    const { turn: t } = this,
      p = this.bones[i].parent * 9,
      m = i * 9;
    this.face(i, rx, ry, rz, false);
    const [a, b, c, d, e, f, g, h, k] = t.subarray(m, m + 9);
    for (let r = 0; r < 3; r++) {
      const [u, v, w] = [t[p + r * 3], t[p + r * 3 + 1], t[p + r * 3 + 2]];
      t[m + r * 3] = u * a + v * d + w * g;
      t[m + r * 3 + 1] = u * b + v * e + w * h;
      t[m + r * 3 + 2] = u * c + v * f + w * k;
    }
  }
  // Turn a bone about x, then z, then y, whatever its parent does.
  face(i: number, rx: number, ry: number, rz: number, settle = true) {
    if (settle) this.settle(i);
    const [a, b, c, d, e, f] = [rx, ry, rz].flatMap((q) => [Math.cos(q), Math.sin(q)]);
    this.turn.set(
      [
        c * e,
        -c * f * a + d * b,
        c * f * b + d * a,
        f,
        e * a,
        -e * b,
        -d * e,
        d * f * a + c * b,
        -d * f * b + c * a,
      ],
      i * 9,
    );
  }
  // Point a bone's end at a place, with its bend facing `pole`.
  aim(i: number, end: V, to: V, pole: V, restPole: V) {
    this.settle(i);
    const from = basis(minus(end, this.bones[i].at), restPole),
      [x, y, z] = [this.at[i * 3], this.at[i * 3 + 1], this.at[i * 3 + 2]],
      goal = basis([to[0] - x, to[1] - y, to[2] - z], pole);
    for (let r = 0; r < 3; r++)
      for (let c = 0; c < 3; c++)
        this.turn[i * 9 + r * 3 + c] =
          goal[r] * from[c] + goal[3 + r] * from[3 + c] + goal[6 + r] * from[6 + c];
  }
  // Two bones that together reach for a place, like a leg to its footprint.
  reach(upper: number, lower: number, end: V, to: V, pole: V) {
    this.settle(upper);
    const a = length(minus(this.bones[lower].at, this.bones[upper].at)),
      b = length(minus(end, this.bones[lower].at)),
      o: V = [this.at[upper * 3], this.at[upper * 3 + 1], this.at[upper * 3 + 2]],
      d = minus(to, o),
      l = Math.min(Math.max(length(d), Math.abs(a - b) * 1.05 + 1e-4), (a + b) * 0.9985),
      n = scale(d, 1 / (length(d) || 1)),
      along = (a * a - b * b + l * l) / (2 * l),
      out = Math.sqrt(Math.max(0, a * a - along * along)),
      p = dot(pole, n),
      side = minus(pole, scale(n, p)),
      w = 1 / (length(side) || 1);
    const joint: V = [
      o[0] + n[0] * along + side[0] * w * out,
      o[1] + n[1] * along + side[1] * w * out,
      o[2] + n[2] * along + side[2] * w * out,
    ];
    this.aim(upper, this.bones[lower].at, joint, pole, pole);
    this.aim(lower, end, [o[0] + n[0] * l, o[1] + n[1] * l, o[2] + n[2] * l], pole, pole);
  }
}
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: V) => Math.hypot(a[0], a[1], a[2]);
// Three directions at right angles: along, towards the pole, and across.
function basis(d: V, pole: V) {
  const x = scale(d, 1 / (length(d) || 1)),
    q = minus(pole, scale(x, dot(pole, x))),
    y = scale(q, 1 / (length(q) || 1));
  return [
    ...x,
    ...y,
    x[1] * y[2] - x[2] * y[1],
    x[2] * y[0] - x[0] * y[2],
    x[0] * y[1] - x[1] * y[0],
  ];
}

// Many copies of one body at one level of detail.
export interface Copies {
  shape: InstancedBufferGeometry;
  row: InstancedBufferAttribute;
  own: InstancedBufferAttribute;
  count: number;
}
export function copiesOf(body: Body, level: number, most: number): Copies {
  const shape = new InstancedBufferGeometry();
  for (const [name, a] of Object.entries(body.attributes)) shape.setAttribute(name, a);
  shape.setIndex(body.levels[Math.min(level, body.levels.length - 1)]);
  const row = new InstancedBufferAttribute(new Float32Array(most), 1).setUsage(DynamicDrawUsage),
    own = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
  shape.setAttribute("aRow", row);
  shape.setAttribute("aOwn", own);
  shape.boundingSphere = everywhere;
  shape.instanceCount = 0;
  return { shape, row, own, count: 0 };
}

// Fine grain shared by hair, cloth, hide and steel, measured on the resting
// body so that it never swims over the surface as somebody moves.
export const grain = /* glsl */ `
float speck(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float soft3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(speck(i), speck(i + vec3(1., 0., 0.)), f.x), mix(speck(i + vec3(0., 1., 0.)), speck(i + vec3(1., 1., 0.)), f.x), f.y),
    mix(mix(speck(i + vec3(0., 0., 1.)), speck(i + vec3(1., 0., 1.)), f.x), mix(speck(i + vec3(0., 1., 1.)), speck(i + 1.), f.x), f.y), f.z);
}
// Noise drawn out along one direction, like hair or thread.
float combed(vec3 p, vec3 lie, float fine) {
  float s = 0.;
  for (float i = -1.5; i < 2.; i++) s += soft3((p + lie * i * 1.1 / fine) * fine);
  return s * .25 - .5;
}
// Tilt a normal by the slope of a height, in metres, read from the screen.
vec3 raised(vec3 p, vec3 n, float height, float amount) {
  vec3 px = dFdx(p), py = dFdy(p), a = cross(py, n), b = cross(n, px);
  float d = dot(px, a);
  vec3 g = sign(d) * (dFdx(height) * a + dFdy(height) * b);
  return normalize(abs(d) * n - g * amount + n * 1e-9);
}
`;
