import type { Found, Traces } from "./traces";

// Immutable binary region snapshot codec ("EWS1"), ready for Cloudflare R2
// CDN-cached reads and IndexedDB browser caching. Checksum matches Blood's `fnv1a`.

const magic = 0x45575331; // "EWS1"
const headBytes = 18;
const placeBytes = 17;
const bloomBytes = 16;
const rootBytes = 28;

export interface RegionSnapshot {
  revision: number;
  traces: Traces;
}

export function fnv1a(bytes: Uint8Array): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 16777619) >>> 0;
  return h;
}

export function encodeSnapshot(snap: RegionSnapshot): Uint8Array {
  const places: [number, number, Found][] = [];
  for (const [key, found] of Object.entries(snap.traces.places)) {
    const [i, j] = key.split(",").map(Number);
    if (Number.isInteger(i) && Number.isInteger(j)) places.push([i, j, found]);
  }
  const { blooms, roots } = snap.traces;
  const size = headBytes + places.length * placeBytes + blooms.length * bloomBytes + roots.length * rootBytes;
  const out = new Uint8Array(size),
    d = new DataView(out.buffer);
  d.setUint32(0, magic, true);
  d.setUint32(4, snap.revision >>> 0, true);
  d.setUint16(8, places.length, true);
  d.setUint16(10, blooms.length, true);
  d.setUint16(12, roots.length, true);
  let o = headBytes;
  for (const [i, j, f] of places) {
    d.setInt32(o, i, true);
    d.setInt32(o + 4, j, true);
    d.setUint32(o + 8, f.n >>> 0, true);
    d.setUint32(o + 12, Math.max(0, Math.round(f.first)) >>> 0, true);
    d.setUint8(o + 16, f.flame & 255);
    o += placeBytes;
  }
  for (const b of blooms) {
    d.setFloat32(o, b[0], true);
    d.setFloat32(o + 4, b[1], true);
    d.setFloat32(o + 8, b[2], true);
    d.setUint32(o + 12, Math.max(0, Math.round(b[3])) >>> 0, true);
    o += bloomBytes;
  }
  for (const r of roots) {
    for (let k = 0; k < 6; k++) d.setFloat32(o + k * 4, r[k], true);
    d.setUint32(o + 24, Math.max(0, Math.round(r[6])) >>> 0, true);
    o += rootBytes;
  }
  // Checksum covers everything after the header.
  d.setUint32(14, fnv1a(out.subarray(headBytes)), true);
  return out;
}

export function decodeSnapshot(bytes: Uint8Array): RegionSnapshot | null {
  if (bytes.byteLength < headBytes) return null;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (d.getUint32(0, true) !== magic) return null;
  const revision = d.getUint32(4, true),
    placeCount = d.getUint16(8, true),
    bloomCount = d.getUint16(10, true),
    rootCount = d.getUint16(12, true),
    crc = d.getUint32(14, true);
  const expected = headBytes + placeCount * placeBytes + bloomCount * bloomBytes + rootCount * rootBytes;
  if (bytes.byteLength !== expected) return null;
  if (fnv1a(bytes.subarray(headBytes)) !== crc) return null;
  let o = headBytes;
  const places: Record<string, Found> = {};
  for (let n = 0; n < placeCount; n++) {
    const i = d.getInt32(o, true),
      j = d.getInt32(o + 4, true);
    places[`${i},${j}`] = {
      n: d.getUint32(o + 8, true),
      first: d.getUint32(o + 12, true),
      flame: d.getUint8(o + 16),
    };
    o += placeBytes;
  }
  const blooms: number[][] = [];
  for (let n = 0; n < bloomCount; n++) {
    blooms.push([
      Math.round(d.getFloat32(o, true) * 100) / 100,
      Math.round(d.getFloat32(o + 4, true) * 100) / 100,
      Math.round(d.getFloat32(o + 8, true) * 100) / 100,
      d.getUint32(o + 12, true),
    ]);
    o += bloomBytes;
  }
  const roots: number[][] = [];
  for (let n = 0; n < rootCount; n++) {
    const r: number[] = [];
    for (let k = 0; k < 6; k++) r.push(Math.round(d.getFloat32(o + k * 4, true) * 100) / 100);
    r.push(d.getUint32(o + 24, true));
    roots.push(r);
    o += rootBytes;
  }
  return { revision, traces: { places, blooms, roots } };
}
