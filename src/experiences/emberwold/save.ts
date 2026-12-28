import type { Span } from "./roots";
import { clean } from "./wire";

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
// An invitation: a land, a place in it, and which copy of it a friend is in.
export interface Invitation {
  land: string;
  copy: number;
  x: number;
  z: number;
}
export function invited(): Invitation | null {
  const q = new URLSearchParams(location.search),
    land = q.get("world"),
    [x, z] = (q.get("at") ?? "").split(",").map(Number),
    copy = Number(q.get("with") ?? -1);
  if (!land || !Number.isFinite(x) || !Number.isFinite(z) || Math.max(Math.abs(x), Math.abs(z)) > 1e6)
    return null;
  return { land: clean(land), copy: Number.isInteger(copy) ? copy : -1, x, z };
}
export function invite({ land, copy, x, z }: Invitation) {
  const url = new URL("/play/emberwold", location.origin);
  url.searchParams.set("world", land);
  url.searchParams.set("at", `${Math.round(x)},${Math.round(z)}`);
  if (copy >= 0) url.searchParams.set("with", String(copy));
  return url.href;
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
