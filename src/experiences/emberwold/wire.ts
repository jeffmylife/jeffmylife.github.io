// What the game and the live server say to each other. Both import this file.
//
// Movement is binary: an 8 byte header, then 24 bytes for each traveller.
// Everything rarer is JSON text.

// Lands with the same name are the same land, so names are tidied the same way.
export const clean = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 24) || "Hollowmere";

export const crowd = 100; // travellers in one copy of a land
export const view = 1300; // metres at which another torch can be seen
export const headerSize = 8;
export const recordSize = 24;
export const flames = ["amber", "rose", "violet", "blue", "green", "white"] as const;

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
  | { t: "all" };
export type Down =
  | { t: "hi"; id: number; copy: number; people: number; hour: number | null }
  | { t: "came" | "gone"; id: number; people: number }
  | { t: "hail"; id: number }
  | { t: "wake"; k: string; id: number; flame: number }
  | { t: "bloom" | "root"; p: number[]; id: number }
  | { t: "region"; r: string; traces: import("./traces").Traces };
