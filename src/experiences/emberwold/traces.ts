import { cell, type Land } from "./land";

// What travellers leave behind them in a land, kept one region at a time.
// The game, the live server and the Convex record all share these rules.

export const regionCells = 4;
export const regionSize = cell * regionCells;

export interface Found {
  // How many travellers have woken it, when the first did, and their flame.
  n: number;
  first: number;
  flame: number;
}
export interface Traces {
  places: Record<string, Found>;
  // x, y, z, planted. Times are whole seconds.
  blooms: number[][];
  // One end x, y, z, the other end x, y, z, grown.
  roots: number[][];
}
// `op` names this one deed, so that telling a region twice changes it once. The
// server gives it: `check` never passes on one that a traveller sent.
export type Change = { op?: string } & (
  { t: "wake"; k: string; flame: number } | { t: "bloom"; p: number[] } | { t: "root"; p: number[] }
);

const day = 86400;
const limits = { blooms: 160, roots: 40 };
// Left alone, the land slowly takes everything back.
const lasts = { blooms: 7 * day, roots: 30 * day };
const apart = 3;

export const nothing = (): Traces => ({ places: {}, blooms: [], roots: [] });
export const regionOf = (x: number, z: number) =>
  `${Math.floor(x / regionSize)},${Math.floor(z / regionSize)}`;
export const regionOfPlace = (key: string) =>
  key
    .split(",")
    .map((n) => Math.floor(Number(n) / regionCells))
    .join(",");
const wide = (r: number[]) => Math.hypot(r[3] - r[0], r[5] - r[2]);
export const middle = (r: number[]) => [(r[0] + r[3]) / 2, (r[2] + r[5]) / 2] as const;
export const regionOfChange = (c: Change) => {
  if (c.t === "wake") return regionOfPlace(c.k);
  if (c.t === "bloom") return regionOf(c.p[0], c.p[2]);
  return regionOf(...middle(c.p));
};
export const sameBloom = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]) < apart;
export const sameRoot = (a: number[], b: number[]) =>
  Math.hypot(a[0] - b[0], a[2] - b[2]) < 6 && Math.hypot(a[3] - b[3], a[5] - b[5]) < 4;

export function fade(t: Traces, now: number) {
  t.blooms = t.blooms.filter((b) => now - b[3] < lasts.blooms).slice(-limits.blooms);
  t.roots = t.roots.filter((r) => now - r[6] < lasts.roots).slice(-limits.roots);
  return t;
}
// Apply one change. False means the land already looks that way.
export function leave(t: Traces, c: Change, now: number) {
  if (c.t === "wake") {
    const known = t.places[c.k];
    if (known) known.n++;
    else t.places[c.k] = { n: 1, first: now, flame: c.flame };
    return true;
  }
  const { list, same } =
    c.t === "bloom" ? { list: t.blooms, same: sameBloom } : { list: t.roots, same: sameRoot };
  const found = list.findIndex((o) => same(o, c.p));
  // Growing something again keeps it fresh.
  if (found >= 0) list.splice(found, 1);
  list.push([...c.p, now]);
  fade(t, now);
  return found < 0;
}

const finite = (p: unknown, n: number): p is number[] =>
  Array.isArray(p) && p.length === n && p.every((v) => typeof v === "number" && Number.isFinite(v));
const round = (p: number[]) => p.map((v) => Math.round(v * 100) / 100);

// Whether a traveller standing at (x, z) could really have done this. The land
// follows from its name, so the server can check without storing any of it.
export function check(land: Land, x: number, z: number, message: Record<string, unknown>, flame: number) {
  const { t, k, p } = message;
  if (t === "wake") {
    if (typeof k !== "string" || !/^-?\d{1,6},-?\d{1,6}$/.test(k)) return null;
    const [i, j] = k.split(",").map(Number),
      site = land.site(i, j);
    if (`${i},${j}` !== k || Math.hypot(site.x - x, site.z - z) > 240) return null;
    return { t, k, flame } as const;
  }
  const stands = (px: number, py: number, pz: number, off: number) =>
    Math.hypot(px - x, pz - z) < 200 && Math.abs(py - land.height(px, pz)) < off;
  if (t === "bloom") {
    if (!finite(p, 3) || !stands(p[0], p[1], p[2], 60)) return null;
    return { t, p: round(p) } as const;
  }
  if (t === "root") {
    if (!finite(p, 6) || wide(p) < 2 || wide(p) > 200) return null;
    // Both ends rest on a bank, and the middle on nothing.
    if (!stands(p[0], p[1], p[2], 12) || !stands(p[3], p[4], p[5], 12)) return null;
    return { t, p: round(p) } as const;
  }
  return null;
}

export function isTraces(v: unknown): v is Traces {
  const t = v as Traces;
  return !!t && typeof t.places === "object" && Array.isArray(t.blooms) && Array.isArray(t.roots);
}
