import type { Span } from "./roots";

export interface Saved {
  x: number;
  y: number;
  z: number;
  yaw: number;
  time: number;
  woken: string[];
  blooms: number[][];
  roots: Span[];
  // Where the player has walked, as pairs, for the map.
  trail: number[];
  played: number;
}
const prefix = "emberwold:";
const tidy = (name: string) => name.trim().replace(/\s+/g, " ").slice(0, 24);
export const clean = (name: string) => tidy(name) || "Hollowmere";

export function restore(name: string): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(prefix + clean(name).toLowerCase()) ?? "null") as Saved | null;
    if (!s || ![s.x, s.y, s.z, s.yaw, s.time].every(Number.isFinite)) return null;
    for (const key of ["woken", "blooms", "roots", "trail"] as const) if (!Array.isArray(s[key])) return null;
    return s;
  } catch {
    return null;
  }
}
export function keep(name: string, s: Saved) {
  try {
    localStorage.setItem(prefix + clean(name).toLowerCase(), JSON.stringify(s));
    localStorage.setItem(prefix + "last", clean(name));
  } catch {
    // Private windows may refuse storage. The walk goes on without it.
  }
}
export function forget(name: string) {
  try {
    localStorage.removeItem(prefix + clean(name).toLowerCase());
  } catch {}
}
export function lastWorld() {
  const asked = new URLSearchParams(location.search).get("world");
  if (asked) return clean(asked);
  try {
    return clean(localStorage.getItem(prefix + "last") ?? "");
  } catch {
    return clean("");
  }
}
const before = [
  "Hollow",
  "Ember",
  "Alder",
  "Silver",
  "Quiet",
  "Thorn",
  "Lantern",
  "Moss",
  "Winter",
  "Heron",
  "Rowan",
  "Star",
  "Fern",
  "Raven",
  "Willow",
  "Amber",
];
const after = [
  "mere",
  "fell",
  "wood",
  "reach",
  "vale",
  "march",
  "combe",
  "holt",
  "water",
  "stead",
  "moor",
  "dale",
];
export const invent = () =>
  before[Math.floor(Math.random() * before.length)] + after[Math.floor(Math.random() * after.length)];
