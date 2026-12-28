import { add, clamp, compact, dot, sub, thin, type Mesh, type Shade, type V, type Vertex } from "./clay";
import type { Bone } from "../../src/experiences/emberwold/rig";

// What a surface is made of and how its shader should treat it.
export interface Paint {
  // Four values from 0 to 1. The first is always the material.
  data: [number, number, number, number];
  // Which way fur lies or cloth hangs, and one more value.
  flow?: V;
  extra?: number;
}
export interface Piece {
  mesh: Mesh;
  bones: (p: V) => [bone: number, weight: number][];
  paint: (v: Vertex, open: number) => Paint;
}

// Bind to the closest of the named bones, blending near the joints.
export function closest(rig: Bone[], names: string[], ends: Record<string, V> = {}, hard = 5) {
  const list = names.map((name) => {
    const i = rig.findIndex((b) => b.name === name);
    if (i < 0) throw Error(`No bone called ${name}`);
    const next = rig.find((b) => b.parent === i && names.includes(b.name)) ?? rig.find((b) => b.parent === i);
    return { i, a: rig[i].at, b: ends[name] ?? next?.at ?? rig[i].at };
  });
  return (p: V): [number, number][] => {
    const near = list.map(({ i, a, b }): [number, number] => {
      const d = sub(b, a),
        t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1)),
        l = Math.hypot(...sub(p, add(a, d, t)));
      return [i, 1 / (l + 0.004) ** hard];
    });
    return near;
  };
}
export const only = (rig: Bone[], name: string) => {
  const i = rig.findIndex((b) => b.name === name);
  if (i < 0) throw Error(`No bone called ${name}`);
  return (): [number, number][] => [[i, 1]];
};

function four(list: [number, number][]) {
  const best = [...list].sort((a, b) => b[1] - a[1]).slice(0, 4),
    sum = best.reduce((s, [, w]) => s + w, 0) || 1,
    joint = [0, 0, 0, 0],
    weight = [0, 0, 0, 0];
  best.forEach(([i, w], k) => {
    joint[k] = i;
    weight[k] = Math.round((w / sum) * 255);
  });
  weight[0] += 255 - weight.reduce((s, w) => s + w, 0);
  return { joint, weight };
}

// Positions fit in 16 bits. One unit of the file is `size` metres.
export const size = 2.6;
export interface Part {
  name: string;
  vertices: number;
  levels: number[];
  bytes: Uint8Array;
}
const stride = 28;

export function pack(name: string, pieces: Piece[], shade: Shade, levels: [number, number][]): Part {
  const all: Vertex[] = [],
    index: number[] = [],
    rows: Uint8Array[] = [];
  for (const { mesh, bones, paint } of pieces) {
    const from = all.length;
    for (const v of mesh.v) {
      const row = new Uint8Array(stride),
        d = new DataView(row.buffer),
        { data, flow = [0, 0, 0], extra = 0 } = paint(v, shade.open(v)),
        { joint, weight } = four(bones(v.p)),
        byte = (x: number) => Math.round(clamp(x, -1, 1) * 127);
      v.p.forEach((x, k) => d.setInt16(k * 2, Math.round((x / size) * 32767), true));
      [...v.n.map(byte), 0].forEach((x, k) => d.setInt8(8 + k, x));
      data.forEach((x, k) => d.setUint8(12 + k, Math.round(clamp(x) * 255)));
      [...flow.map(byte), byte(extra)].forEach((x, k) => d.setInt8(16 + k, x));
      joint.forEach((x, k) => d.setUint8(20 + k, x));
      weight.forEach((x, k) => d.setUint8(24 + k, x));
      all.push(v);
      rows.push(row);
    }
    for (const i of mesh.index) index.push(i + from);
  }
  if (all.length > 65535) throw Error(`${name} has too many vertices`);
  const whole = { v: all, index };
  const lists = [index, ...levels.map(([n, error]) => thin(whole, n, error, 0.12))];
  const count = lists.reduce((n, l) => n + l.length, 0),
    bytes = new Uint8Array(all.length * stride + count * 2);
  // Neighbouring vertices are alike, so store columns of differences.
  for (let b = 0; b < stride; b++)
    for (let i = 0; i < all.length; i++)
      bytes[b * all.length + i] = (rows[i][b] - (i ? rows[i - 1][b] : 0)) & 255;
  let o = all.length * stride,
    last = 0;
  const half = count;
  let at = 0;
  for (const l of lists)
    for (const i of l) {
      const e = (i - last) & 65535;
      last = i;
      bytes[o + at] = e & 255;
      bytes[o + half + at] = e >> 8;
      at++;
    }
  o += count * 2;
  return { name, vertices: all.length, levels: lists.map((l) => l.length), bytes };
}
export { compact };
