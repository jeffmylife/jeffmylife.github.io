// Metres. The pilgrimage starts to the south, looking down the negative Z axis.
// Shared by the mesh builders, path planner, collision solver and the guide.
export type Point = [x: number, z: number];
export type View = [x: number, z: number, yaw: number, pitch: number];

export const places = [
  { name: "The Lantern Road", view: [0.45, 38, -0.033, 0.122] },
  { name: "The Moonlit Court", view: [0.2, 7.7, -0.01, 0.203] },
  { name: "Orchard of Stars", view: [-25.8, -7, -1.11, 0.215] },
  { name: "The Painted Wall", view: [-34.6, -34.9, -0.03, 0.117] },
  { name: "The Quiet Nave", view: [0.15, -26, -0.003, 0.216] },
  { name: "The Great Lantern", view: [-2.6, -46.5, 0.23, 0.35] },
  { name: "The Quiet Bell", view: [27.6, -40.5, 1.52, 0.391] },
  { name: "The Golden Meadow", view: [25.2, -7.8, 1.32, 0.126] },
] satisfies { name: string; view: View }[];

// Eight lights sleep in the ruins. Coming within reach is enough to wake
// one. The great lantern above the altar answers only after the others.
export const lights = [
  { x: 2.25, y: 2.36, z: 26.6, reach: 4.2, stand: [0.9, 27.8], line: "The road remembers the way." },
  { x: 0, y: 1.62, z: 0, reach: 3.8, stand: [0, 1.7], line: "The court opens like a hand." },
  { x: -35, y: 4.2, z: -11, reach: 8.4, stand: [-30.6, -9.6], line: "Every leaf was holding a star." },
  { x: -35, y: 6.9, z: -45.6, reach: 8.9, stand: [-35, -40.2], line: "The painted sky begins to move." },
  { x: 0, y: 4.82, z: -40, reach: 3.6, stand: [0, -38.2], line: "The windows breathe in." },
  { x: 0, y: 11.4, z: -58.6, reach: 11, stand: [0, -51.2], line: "The last light. Now, the morning." },
  { x: 35, y: 9.1, z: -40, reach: 5.4, stand: [31.4, -40], line: "One clear note, after all this time." },
  { x: 35, y: 4.1, z: -11, reach: 7.2, stand: [31, -9.4], line: "The old war is a garden now." },
] satisfies { x: number; y: number; z: number; reach: number; stand: Point; line: string }[];
export const greatLantern = 5;

export function landmark(x: number, z: number) {
  if (x < -20) return z < -27 ? 3 : 2;
  if (x > 20) return z < -27 ? 6 : 7;
  if (z < -43) return 5;
  if (z < -21) return 4;
  return z < 14 ? 1 : 0;
}

export const court = { x: 0, z: 0, h: 0, r: 12 };
export const orchard = { x: -35, z: -11, h: -0.96, r: 12.5 };
export const field = { x: 35, z: -11, h: 1.6, r: 12.5 };
export const chapel = { x: -35, z: -40, h: 3.2, r: 9.5 };
export const bell = { x: 35, z: -40, h: 3.2, r: 9.5 };
export const islands = [court, orchard, field, chapel, bell];
export type Island = (typeof islands)[number];
export const choir = 3.2;
export const pillars = [-26, -33, -47, -54, -61];
export const colonnade = 6.55;

function way(from: Island, to: Island, w: number, start = from.r - 1.4, end = to.r - 1.4) {
  const dx = to.x - from.x,
    dz = to.z - from.z,
    length = Math.hypot(dx, dz);
  const ux = dx / length,
    uz = dz / length;
  const a = start - 2.3,
    b = length - end + 2.3;
  const x = from.x + ux * a,
    z = from.z + uz * a;
  // A bridge's local -Z follows the path. Only the middle span rises.
  const run = b - a - 4.6;
  const steps = Math.round(Math.abs(to.h - from.h) / 0.16);
  const rise = Math.min(run, steps * 0.53);
  const flat = (b - a - rise) / 2;
  return {
    x,
    z,
    ux,
    uz,
    w,
    len: b - a,
    h: from.h,
    y: to.h,
    steps,
    flat,
    at: (along: number, across = 0): Point => [x + ux * along - uz * across, z + uz * along + ux * across],
    top: (s: number) => from.h + (to.h - from.h) * (rise ? Math.max(0, Math.min(1, (s - flat) / rise)) : 0),
  };
}

export const road = way({ x: 0, z: 52, h: 0, r: 0 }, court, 8.6, 2.3, 11.9);
export const stairs = way(court, { x: 0, z: -26, h: choir, r: 0 }, 9.8, 11.9, 0);
export const bridges = [
  road,
  stairs,
  way(court, orchard, 5.6, 12, 12.5),
  way(court, field, 5.6, 12, 12.5),
  way(orchard, chapel, 5.4, 12.5, 9.5),
  way(field, bell, 5.4, 12.5, 9.5),
  way(chapel, { x: -10.8, z: -40, h: choir, r: 0 }, 5.1, 9.5, 0),
  way(bell, { x: 10.8, z: -40, h: choir, r: 0 }, 5.1, 9.5, 0),
];
export type Bridge = (typeof bridges)[number];

export const pedestals: Array<[x: number, z: number, r: number]> = [
  [orchard.x, orchard.z, 2.25],
  [field.x, field.z, 1.6],
  [0, -58.5, 4.8],
  [0, 51.8, 0.99],
  [2.25, 26.6, 0.52],
  [0, 0, 0.74],
  [0, -40, 0.74],
];
for (const sign of [-1, 1]) {
  for (const z of pillars) pedestals.push([sign * colonnade, z, 1.1]);
  // Lamps and the inner corner of each supporting pier.
  for (const z of [-33, -47, -54]) pedestals.push([sign * (colonnade - 1.14), z, 0.77]);
  pedestals.push([sign * 4.35, -23.95, 1.02]);
  pedestals.push([sign * 4.75, -56.98, 0.98]);
  pedestals.push([sign * 7.29 - 0.4 * sign, chapel.z - 1.45, 1.12]);
  for (const z of [-43.1, -36.9]) pedestals.push([sign * 10.87, z, 0.98]);
  // The side aisles meet the transept via a clear central crossing.
  for (const z of [-29.5, -36.5, -43.5, -50.5, -57.5]) pedestals.push([sign * 9.75, z, 0.98]);
  for (const x of [-1, 1]) {
    pedestals.push([x * 5.8, sign * 7.8, 1.46]);
    pedestals.push([field.x + x * 7.96, field.z + sign * 7.12, 1.04]);
    pedestals.push([field.x + x * 7.19, field.z + sign * 6.31, 0.779]);
    pedestals.push([bell.x + x * 4.23, bell.z + sign * 4.23, 1.26]);
  }
  for (const x of [-5.9, 5.9]) pedestals.push([chapel.x + x, chapel.z + sign * 3.55, 0.98]);
}

export interface Walkfield {
  clear(): void;
  circle(x: number, z: number, r: number, h: number): void;
  strip(
    x: number,
    z: number,
    ux: number,
    uz: number,
    len: number,
    halfWidth: number,
    h: number,
    y: number,
    flat: number,
  ): void;
  block(x: number, z: number, r: number): void;
  clearance(x: number, z: number): number;
  height(x: number, z: number): number;
  warp(x: number, z: number): void;
  move(dx: number, dz: number, dt: number): void;
  location(): number;
  memory: WebAssembly.Memory;
}

export function buildField(field: Walkfield) {
  field.clear();
  for (const { x, z, h, r } of islands) field.circle(x, z, r - 0.72, h);
  for (const { x, z, ux, uz, w, h, y, len, flat } of bridges) {
    field.strip(x, z, ux, uz, len, w / 2 - 0.66, h, y, flat);
  }
  field.strip(0, -26.45, 0, -1, 34.78, 10.12, choir, choir, 0);
  // Painted wall, sanctuary dais and the broken gate at the southern end.
  for (const [x, z, r] of pedestals) field.block(x, z, r);
  // Fill the space behind the painting up to the end of its island.
  // Otherwise the route grid can find a disconnected sliver of floor there.
  for (let x = -7; x <= 7; x++) field.block(chapel.x + x, chapel.z - 7.62, 2.18);
  for (let x = -4; x <= 4; x++) field.block(x, 52, 1.2);
  // The high altar rises in two shallow tiers below the great lantern.
  for (let x = -5; x <= 5; x++) field.block(x, -57.26, 2.18);
  for (const x of [-4, 4]) field.block(x, -59, 2.86);
  field.warp(places[0].view[0], places[0].view[1]);
}
