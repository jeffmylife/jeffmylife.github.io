// What the game and the live server say to each other. Both import this file.
//
// Movement is binary: an 8 byte header, then 24 bytes for each traveller.
// Everything rarer is JSON text.

// Lands with the same name are the same land, so names are tidied the same way.
export const clean = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 24) || "Hollowmere";

export const crowd = 200; // travellers in one copy of a land
export const view = 1300; // metres at which another torch can be seen
export const headerSize = 8;
export const recordSize = 24;
export const flames = ["amber", "rose", "violet", "blue", "green", "white"] as const;
export const cloaks = ["ash", "moss", "crimson", "indigo", "ochre", "bone"] as const;
export const helms = ["hood", "sallet", "antlers", "scarf"] as const;
export const shibaCoats = ["none", "red", "black", "cream", "sesame"] as const;

export interface CharacterLook {
  flame: number; // 0..5
  cloak: number; // 0..5
  helm: number; // 0..3
  shiba: number; // 0..4 (0 = none, 1 = red, 2 = black & tan, 3 = cream, 4 = sesame)
}

export function packLook(l: CharacterLook): number {
  const f = ((Math.floor(l.flame) % flames.length) + flames.length) % flames.length,
    c = ((Math.floor(l.cloak) % cloaks.length) + cloaks.length) % cloaks.length,
    h = ((Math.floor(l.helm) % helms.length) + helms.length) % helms.length,
    s = ((Math.floor(l.shiba) % shibaCoats.length) + shibaCoats.length) % shibaCoats.length;
  return f | (c << 3) | (h << 6) | (s << 8);
}

export function unpackLook(code: number, fallbackFlame = 0): CharacterLook {
  if (!Number.isInteger(code) || code < 0) {
    return { flame: fallbackFlame % flames.length, cloak: 0, helm: 0, shiba: 1 };
  }
  return {
    flame: (code & 7) % flames.length,
    cloak: ((code >> 3) & 7) % cloaks.length,
    helm: ((code >> 6) & 3) % helms.length,
    shiba: ((code >> 8) & 7) % shibaCoats.length,
  };
}

export const bits = { out: 1, swim: 2, strike: 4, hurry: 8 } as const;
export const frames = { near: 1, all: 2 } as const;

export interface Header {
  kind: number;
  // How many people here are hurrying the hours, out of how many.
  hurriers: number;
  people: number;
  hour: number;
}
export interface Traveller {
  id: number;
  flame: number;
  state: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  // Where the flame is while it is away from the torch.
  fx: number;
  fy: number;
  fz: number;
}

export function writeHeader(d: DataView, h: Header) {
  d.setUint8(0, h.kind);
  d.setUint8(1, Math.min(255, h.hurriers));
  d.setUint16(2, h.people, true);
  d.setFloat32(4, h.hour, true);
}
export const readHeader = (d: DataView): Header => ({
  kind: d.getUint8(0),
  hurriers: d.getUint8(1),
  people: d.getUint16(2, true),
  hour: d.getFloat32(4, true),
});

const fine = 32; // flame steps to a metre
const turn = Math.PI * 2;
const near = (v: number) => Math.max(-32767, Math.min(32767, Math.round(v * fine)));
export function writeTraveller(d: DataView, o: number, t: Traveller) {
  d.setUint16(o, t.id, true);
  d.setUint8(o + 2, t.flame);
  d.setUint8(o + 3, t.state);
  d.setFloat32(o + 4, t.x, true);
  d.setFloat32(o + 8, t.y, true);
  d.setFloat32(o + 12, t.z, true);
  d.setUint16(o + 16, Math.round((((t.yaw % turn) + turn) % turn) * (65535 / turn)), true);
  d.setInt16(o + 18, near(t.fx - t.x), true);
  d.setInt16(o + 20, near(t.fy - t.y), true);
  d.setInt16(o + 22, near(t.fz - t.z), true);
}
export function readTraveller(d: DataView, o: number): Traveller {
  const x = d.getFloat32(o + 4, true),
    y = d.getFloat32(o + 8, true),
    z = d.getFloat32(o + 12, true);
  return {
    id: d.getUint16(o, true),
    flame: d.getUint8(o + 2) % flames.length,
    state: d.getUint8(o + 3),
    x,
    y,
    z,
    yaw: d.getUint16(o + 16, true) * (turn / 65535),
    fx: x + d.getInt16(o + 18, true) / fine,
    fy: y + d.getInt16(o + 20, true) / fine,
    fz: z + d.getInt16(o + 22, true) / fine,
  };
}

// The shortest way round the clock from one hour to another, -12 to 12.
export const hoursBetween = (from: number, to: number) => ((((to - from + 12) % 24) + 24) % 24) - 12;

export type Up =
  | { t: "wake"; k: string }
  | { t: "bloom"; p: number[] }
  | { t: "root"; p: number[] }
  | { t: "look"; r: string }
  | { t: "hail" }
  | { t: "all" }
  | { t: "hour"; hour: number }
  | { t: "say"; text: string }
  | { t: "rift"; kind: "hit" | "seal"; id: string; amount: number }
  | {
      t: "flame";
      from: [number, number, number];
      to: [number, number, number];
      curl: 1 | -1;
      duration: number;
    };
export interface EchoTrail {
  flame: number;
  // Compact Wire v2 knots sampled ~1.2 s apart (dtMs + knot).
  knots: { dt: number; k: Knot }[];
}
export type Down =
  | {
      t: "hi";
      slot: number;
      copy: number;
      people: number;
      time: number;
      sky: SkyEvent | null;
      flames: Record<number, number>;
      looks?: Record<number, number>;
    }
  | { t: "came"; slot: number; flame: number; look?: number; people: number }
  | { t: "gone"; slot: number; people: number }
  | { t: "hail"; slot: number; t0: number }
  | { t: "wake"; k: string; slot: number; flame: number }
  | { t: "bloom" | "root"; p: number[]; slot: number }
  | { t: "region"; r: string; traces: import("./traces").Traces; echoes?: EchoTrail[] }
  | { t: "say"; text: string }
  | { t: "rift"; kind: "hit" | "seal"; id: string; amount: number }
  | SkyEvent
  | FlameEvent;

// Sixteen real minutes to a day (hours per millisecond), and how much faster
// the sky turns when everybody in the land hurries it together.
export const hourRateV2 = 24 / (16 * 60_000);
export const hurryBoostV2 = 480;

// ---- Wire v2
//
// Nothing speaks this yet. It is the agreement that live/room.ts and company.ts
// move to together: old and new cannot share a room, so the room's name has to
// say which it is. blood/emberwold-core/wire.blood writes the same bytes, and
// blood/emberwold-core/parity.test.mjs holds the two to each other.
//
// A knot says "at this moment I was here, moving like this". Everybody runs the
// same `predictKnotV2` from it, so a traveller only speaks when the prediction
// has gone wrong. Whoever sends must predict from their own knot as it was
// *read back*, not as it was meant, or the two sides slowly disagree.
//
// A knot is 10 bytes, bits counted from the lowest of the first byte:
//
//    0  slot      10  which traveller in this room
//   10  age        7  8 ms steps before the frame's time
//   17  x         14  1/64 m steps from the west side of a 256 m tile
//   31  z         14  the same from its north side
//   45  speed      7  1/16 m/s steps
//   52  heading    8  the way they are moving, 256 steps to a turn
//   60  yaw        8  the way they are looking
//   68  turn       5  sixteen more than n, where n|n| / 56.25 is radians a second
//   73  state      4  `bits`, as in v1
//   77  on ground  1  their height is the land's, so nobody has to send it
//   78  has y      1  two more bytes follow: y in 1/64 m steps, signed
//   79  spare      1  zero
//
// A frame is an 8 byte header and then tiles, each 6 bytes and its knots.

export const wireV2 = 2;
export const tileV2 = 256; // metres
export const slotsV2 = 1024;
export const headerSizeV2 = 8;
export const tileSizeV2 = 6;
export const knotSizeV2 = 10;
export const tallKnotSizeV2 = 12;
export const oldestV2 = 127 * 8; // ms, the greatest age a knot can have
export const reachV2 = 1.5; // seconds a knot is carried forward before it stands still
// `step` goes up to the server with a single knot in it. The others come down.
// `field` carries the Tier-3 32x32 logarithmic ember-density grid.
export const framesV2 = { near: 1, far: 2, step: 3, field: 4 } as const;
export const fieldSideV2 = 32;
export const fieldCellsV2 = 1024;
export const fieldCellMetresV2 = 128;

export interface Knot {
  slot: number;
  // Milliseconds from this moment to the time of the frame that carries it. A
  // knot too old to say so must be moved on with `predictKnotV2` first.
  age: number;
  x: number;
  z: number;
  speed: number;
  // Radians, turning the way yaw does: 0 moves towards -z, and a quarter turn
  // towards -x.
  heading: number;
  yaw: number;
  // Radians a second, for the heading and the yaw alike.
  turn: number;
  state: number;
  onGround: boolean;
  // Their own height, which is only sent while off the ground: on a bridge, a
  // floor, or in the air. Null when off the ground means it was not told.
  y: number | null;
}
export interface Ahead {
  x: number;
  z: number;
  heading: number;
  yaw: number;
  vx: number;
  vz: number;
}
export interface FrameV2 {
  kind: number;
  people: number;
  // Milliseconds on the room's clock. It wraps every 49 days: see `sinceV2`.
  time: number;
  tiles: { i: number; j: number; knots: Knot[] }[];
}
// Sent only when the pace of the sky changes, and to whoever arrives. The hour
// at any later time follows from it. Both are JSON text, on the room's clock.
export interface SkyEvent {
  t: "sky";
  t0: number;
  hour0: number;
  rate: number; // hours a millisecond
  hurriers: number;
}
// One flight of a flame, enough to fly it again exactly as magic.ts does.
export interface FlameEvent {
  t: "flame";
  slot: number;
  t0: number;
  from: [number, number, number];
  to: [number, number, number];
  curl: 1 | -1;
  duration: number; // ms
}

const fineV2 = 64;
const stepsV2 = tileV2 * fineV2;
// The nearest whole number, halves upwards, kept between two limits. What is
// not a number becomes the lower one.
const whole = (v: number, lo: number, hi: number) => {
  const n = Math.floor(v + 0.5);
  return n >= lo ? (n <= hi ? n : hi) : lo;
};
const angleCode = (a: number) => {
  const n = Math.floor(a * (256 / turn) + 0.5);
  return whole(n - Math.floor(n / 256) * 256, 0, 255);
};
const turnCode = (w: number) => {
  const n = whole(Math.sqrt(Math.abs(w) * 56.25), 0, 15);
  return (w < 0 ? -n : n) + 16;
};

// The tile a coordinate belongs to. Not simply floor(x / 256): the last few
// millimetres of a tile round up into the next one.
export const tileOfV2 = (v: number) => Math.floor(Math.floor(v * fineV2 + 0.5) / stepsV2);
export const knotSizeOfV2 = (k: Knot) => (!k.onGround && k.y !== null ? tallKnotSizeV2 : knotSizeV2);

// Write a knot at `o`, measured from tile (i, j), and say how long it was.
export function packKnotV2(d: DataView, o: number, k: Knot, i = tileOfV2(k.x), j = tileOfV2(k.z)) {
  const x = whole(k.x * fineV2 - i * stepsV2, 0, stepsV2 - 1),
    z = whole(k.z * fineV2 - j * stepsV2, 0, stepsV2 - 1),
    yaw = angleCode(k.yaw),
    tall = !k.onGround && k.y !== null;
  d.setUint32(o, (k.slot & 1023) | (whole(k.age / 8, 0, 127) << 10) | (x << 17) | (z << 31), true);
  d.setUint32(
    o + 4,
    (z >> 1) | (whole(k.speed * 16, 0, 127) << 13) | (angleCode(k.heading) << 20) | (yaw << 28),
    true,
  );
  d.setUint16(
    o + 8,
    (yaw >> 4) |
      (turnCode(k.turn) << 4) |
      ((k.state & 15) << 9) |
      (Number(k.onGround) << 13) |
      (Number(tall) << 14),
    true,
  );
  if (!tall) return knotSizeV2;
  d.setInt16(o + 10, whole(k.y! * fineV2 + 32768, 0, 65535) - 32768, true);
  return tallKnotSizeV2;
}
export function unpackKnotV2(d: DataView, o: number, i: number, j: number): Knot {
  const a = d.getUint32(o, true),
    b = d.getUint32(o + 4, true),
    c = d.getUint16(o + 8, true),
    n = ((c >> 4) & 31) - 16;
  return {
    slot: a & 1023,
    age: ((a >> 10) & 127) * 8,
    x: i * tileV2 + ((a >> 17) & 16383) / fineV2,
    z: j * tileV2 + ((a >>> 31) | ((b & 8191) << 1)) / fineV2,
    speed: ((b >> 13) & 127) / 16,
    heading: ((b >> 20) & 255) * (turn / 256),
    yaw: ((b >>> 28) | ((c & 15) << 4)) * (turn / 256),
    turn: (n * Math.abs(n)) / 56.25,
    state: (c >> 9) & 15,
    onGround: !!((c >> 13) & 1),
    y: (c >> 14) & 1 ? d.getInt16(o + 10, true) / fineV2 : null,
  };
}

// Where a knot has got to after some seconds: along an arc, or a straight line
// when it is not turning.
export function predictKnotV2(
  k: Pick<Knot, "x" | "z" | "speed" | "heading" | "yaw" | "turn">,
  seconds: number,
): Ahead {
  const t = seconds > 0 ? Math.min(seconds, reachV2) : 0,
    a = k.turn * t,
    // sin(a)/a and (1 - cos(a))/a lose their digits near nothing, so use their series.
    straight = Math.abs(a) < 1e-4,
    along = straight ? t * (1 - (a * a) / 6) : Math.sin(a) / k.turn,
    aside = straight ? t * a * 0.5 : (1 - Math.cos(a)) / k.turn,
    vx = -Math.sin(k.heading) * k.speed,
    vz = -Math.cos(k.heading) * k.speed,
    heading = k.heading + a,
    pace = seconds < reachV2 ? k.speed : 0;
  return {
    x: k.x + vx * along + vz * aside,
    z: k.z + vz * along - vx * aside,
    heading,
    yaw: k.yaw + a,
    vx: -Math.sin(heading) * pace,
    vz: -Math.cos(heading) * pace,
  };
}

// Milliseconds from one time on the room's clock to another, however it wrapped.
export const sinceV2 = (from: number, to: number) => (to - from) | 0;

export function writeHeaderV2(d: DataView, h: Omit<FrameV2, "tiles"> & { tiles: number }) {
  d.setUint8(0, (wireV2 << 4) | h.kind);
  d.setUint8(1, h.tiles);
  d.setUint16(2, h.people, true);
  d.setUint32(4, h.time, true);
}
// Null for anything that is not a v2 frame.
export function readHeaderV2(d: DataView) {
  if (d.byteLength < headerSizeV2 || d.getUint8(0) >> 4 !== wireV2) return null;
  return {
    kind: d.getUint8(0) & 15,
    tiles: d.getUint8(1),
    people: d.getUint16(2, true),
    time: d.getUint32(4, true),
  };
}
// A tile's knots are measured from its corner, so once written it can be copied
// as it is to everybody who should see it.
export function writeTileV2(d: DataView, o: number, i: number, j: number, knots: number) {
  d.setInt16(o, i, true);
  d.setInt16(o + 2, j, true);
  d.setUint16(o + 4, knots, true);
}
export const readTileV2 = (d: DataView, o: number) => ({
  i: d.getInt16(o, true),
  j: d.getInt16(o + 2, true),
  knots: d.getUint16(o + 4, true),
});

export function packFrameV2(f: FrameV2) {
  let size = headerSizeV2;
  for (const t of f.tiles) size += t.knots.reduce((n, k) => n + knotSizeOfV2(k), tileSizeV2);
  const d = new DataView(new ArrayBuffer(size));
  writeHeaderV2(d, { ...f, tiles: f.tiles.length });
  let o = headerSizeV2;
  for (const { i, j, knots } of f.tiles) {
    writeTileV2(d, o, i, j, knots.length);
    o += tileSizeV2;
    for (const k of knots) o += packKnotV2(d, o, k, i, j);
  }
  return d;
}
// Null for anything cut short, too long, or not a v2 frame. Frames come from
// strangers, so nothing about them is taken on trust.
export function unpackFrameV2(d: DataView): FrameV2 | null {
  const head = readHeaderV2(d);
  if (!head) return null;
  const tiles: FrameV2["tiles"] = [];
  let o = headerSizeV2;
  for (let n = 0; n < head.tiles; n++) {
    if (o + tileSizeV2 > d.byteLength) return null;
    const { i, j, knots: count } = readTileV2(d, o),
      knots: Knot[] = [];
    o += tileSizeV2;
    for (let q = 0; q < count; q++) {
      if (o + knotSizeV2 > d.byteLength) return null;
      const size = d.getUint8(o + 9) & 64 ? tallKnotSizeV2 : knotSizeV2;
      if (o + size > d.byteLength) return null;
      knots.push(unpackKnotV2(d, o, i, j));
      o += size;
    }
    tiles.push({ i, j, knots });
  }
  return o === d.byteLength ? { ...head, tiles } : null;
}

// ---- Tier 3 ember-field codec (matches blood/emberwold-core/field.blood)

export interface EmberFieldFrame {
  people: number; // total travellers across all copies of this land
  time: number;
  originX: number; // west cell index (128 m cells)
  originZ: number; // north cell index (128 m cells)
  cells: Uint8Array; // 1024 bytes: low 4 bits = log density (0..15), bits 4..6 = flame (0..6)
}

export function emberLevelV2(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  let n = (count - 1) >>> 0,
    level = 2;
  while (n > 1 && level < 15) {
    n >>>= 1;
    level++;
  }
  return level;
}

export function packEmberCellV2(count: number, flame: number): number {
  const lvl = emberLevelV2(count);
  return lvl === 0 ? 0 : (lvl & 15) | ((flame & 7) << 4);
}

export function packFieldFrameV2(f: EmberFieldFrame): DataView {
  let lit = 0;
  for (let i = 0; i < fieldCellsV2; i++) if (f.cells[i]) lit++;
  const size = headerSizeV2 + 10 + lit * 3;
  const d = new DataView(new ArrayBuffer(size));
  writeHeaderV2(d, { kind: framesV2.field, tiles: 0, people: Math.min(65535, f.people), time: f.time });
  d.setInt32(headerSizeV2, f.originX, true);
  d.setInt32(headerSizeV2 + 4, f.originZ, true);
  d.setUint16(headerSizeV2 + 8, lit, true);
  let o = headerSizeV2 + 10;
  for (let i = 0; i < fieldCellsV2; i++) {
    const v = f.cells[i];
    if (!v) continue;
    d.setUint16(o, i, true);
    d.setUint8(o + 2, v);
    o += 3;
  }
  return d;
}

export function unpackFieldFrameV2(d: DataView): EmberFieldFrame | null {
  const head = readHeaderV2(d);
  if (!head || head.kind !== framesV2.field || d.byteLength < headerSizeV2 + 10) return null;
  const originX = d.getInt32(headerSizeV2, true),
    originZ = d.getInt32(headerSizeV2 + 4, true),
    lit = d.getUint16(headerSizeV2 + 8, true);
  if (lit > fieldCellsV2 || d.byteLength !== headerSizeV2 + 10 + lit * 3) return null;
  const cells = new Uint8Array(fieldCellsV2);
  let o = headerSizeV2 + 10;
  for (let n = 0; n < lit; n++) {
    const idx = d.getUint16(o, true);
    if (idx >= fieldCellsV2) return null;
    cells[idx] = d.getUint8(o + 2);
    o += 3;
  }
  return { people: head.people, time: head.time, originX, originZ, cells };
}
