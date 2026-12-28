import type { Span } from "./roots";
import { clean, cloaks, flames, helms, shibaCoats, type CharacterLook } from "./wire";

export interface Saved {
  // Original display casing of the land name.
  name?: string;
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
  // Doors that have been shut for good. Older walks have none.
  sealed?: string[];
}
export interface SavedSummary {
  name: string;
  woken: number;
  blooms: number;
  roots: number;
  played: number;
}
export interface ProfilePayload {
  look: CharacterLook;
  worlds: Record<string, Saved>;
  updatedAt: number;
}
export interface SyncResult {
  ok: boolean;
  key: string;
  lands: number;
  pulled: boolean;
  pushed: boolean;
  look?: CharacterLook;
  error?: string;
}

const prefix = "emberwold:";
const metaKeys = new Set(["last", "flame", "alone", "key", "look"]);
const keyAlphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const keyRegex = /^EMBER-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

const clampMod = (v: number, n: number) =>
  Number.isFinite(v) ? ((Math.floor(v) % n) + n) % n : 0;

export function sanitizeLook(raw: Partial<CharacterLook> | null | undefined, fallbackFlame = 0): CharacterLook {
  return {
    flame: clampMod(raw?.flame ?? fallbackFlame, flames.length),
    cloak: clampMod(raw?.cloak ?? 0, cloaks.length),
    helm: clampMod(raw?.helm ?? 0, helms.length),
    shiba: clampMod(raw?.shiba ?? 1, shibaCoats.length),
  };
}

export function loadLook(): CharacterLook {
  let fallbackFlame = 0;
  try {
    const f = Number(localStorage.getItem(prefix + "flame") ?? NaN);
    if (f in flames) fallbackFlame = f;
    else {
      fallbackFlame = Math.floor(Math.random() * flames.length);
      localStorage.setItem(prefix + "flame", String(fallbackFlame));
    }
    const raw = JSON.parse(localStorage.getItem(prefix + "look") ?? "null") as Partial<CharacterLook> | null;
    if (raw && typeof raw === "object") return sanitizeLook(raw, fallbackFlame);
  } catch {}
  return sanitizeLook(null, fallbackFlame);
}

export function saveLook(next: Partial<CharacterLook>): CharacterLook {
  const safe = sanitizeLook({ ...loadLook(), ...next });
  try {
    localStorage.setItem(prefix + "look", JSON.stringify(safe));
    localStorage.setItem(prefix + "flame", String(safe.flame));
  } catch {}
  return safe;
}

function randomChunk(len: number): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  let out = "";
  for (let i = 0; i < len; i++) out += keyAlphabet[bytes[i] % keyAlphabet.length];
  return out;
}

export function normalizeKey(raw: string): string | null {
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, "");
  return keyRegex.test(cleaned) ? cleaned : null;
}

export function travellerKey(): string {
  try {
    const existing = normalizeKey(localStorage.getItem(prefix + "key") ?? "");
    if (existing) return existing;
    const fresh = `EMBER-${randomChunk(4)}-${randomChunk(4)}`;
    localStorage.setItem(prefix + "key", fresh);
    return fresh;
  } catch {
    return `EMBER-${randomChunk(4)}-${randomChunk(4)}`;
  }
}

export function setTravellerKey(raw: string): string | null {
  const valid = normalizeKey(raw);
  if (!valid) return null;
  try {
    localStorage.setItem(prefix + "key", valid);
  } catch {}
  return valid;
}

function validSaved(s: unknown): s is Saved {
  if (!s || typeof s !== "object") return false;
  const v = s as Saved;
  if (![v.x, v.y, v.z, v.yaw, v.time].every(Number.isFinite)) return false;
  for (const key of ["woken", "blooms", "roots", "trail"] as const) if (!Array.isArray(v[key])) return false;
  return true;
}

export function restore(name: string): Saved | null {
  try {
    const s = JSON.parse(localStorage.getItem(prefix + clean(name).toLowerCase()) ?? "null") as unknown;
    return validSaved(s) ? s : null;
  } catch {
    return null;
  }
}
export function keep(name: string, s: Saved) {
  try {
    const titled = clean(name);
    localStorage.setItem(prefix + titled.toLowerCase(), JSON.stringify({ ...s, name: titled }));
    localStorage.setItem(prefix + "last", titled);
  } catch {
    // Private windows may refuse storage. The walk goes on without it.
  }
}
export function exportAllWorlds(): Record<string, Saved> {
  const worlds: Record<string, Saved> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const slug = k.slice(prefix.length);
      if (!slug || metaKeys.has(slug)) continue;
      const s = restore(slug);
      if (s) worlds[slug] = s;
    }
  } catch {}
  return worlds;
}
export function mergeWorldSave(local: Saved | null, remote: Saved): Saved {
  if (!local) return remote;
  const newer = (remote.played ?? 0) > (local.played ?? 0) ? remote : local;
  const woken = [...new Set([...local.woken, ...remote.woken])];
  const blooms = [...local.blooms];
  for (const b of remote.blooms) {
    if (!blooms.some((a) => Math.hypot((a[0] ?? 0) - (b[0] ?? 0), (a[2] ?? 0) - (b[2] ?? 0)) < 1.5))
      blooms.push(b);
  }
  const roots = [...local.roots];
  for (const r of remote.roots) {
    if (
      !roots.some(
        (a) =>
          Math.hypot(a.a[0] - r.a[0], a.a[2] - r.a[2]) < 3 &&
          Math.hypot(a.b[0] - r.b[0], a.b[2] - r.b[2]) < 3,
      )
    )
      roots.push(r);
  }
  return {
    name: newer.name ?? local.name ?? remote.name,
    x: newer.x,
    y: newer.y,
    z: newer.z,
    yaw: newer.yaw,
    time: newer.time,
    woken,
    sealed: [...new Set([...(local.sealed ?? []), ...(remote.sealed ?? [])])],
    blooms: blooms.slice(-160),
    roots: roots.slice(-60),
    trail: (remote.trail.length > local.trail.length ? remote.trail : local.trail).slice(-3000),
    played: Math.max(local.played ?? 0, remote.played ?? 0),
  };
}

const profileDoor = () =>
  /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? `http://${location.hostname}:8787/emberwold/live/profile`
    : `${location.origin}/emberwold/live/profile`;

export async function pullProfile(key?: string, preferRemoteLook = false): Promise<SyncResult> {
  const useKey = key ? normalizeKey(key) : travellerKey();
  if (!useKey) return { ok: false, key: "", lands: listSaved().length, pulled: false, pushed: false, error: "Invalid key" };
  try {
    const res = await fetch(profileDoor(), {
      method: "GET",
      headers: { "X-Traveller-Key": useKey },
    });
    if (res.status === 404) {
      return { ok: true, key: useKey, lands: listSaved().length, pulled: false, pushed: false };
    }
    if (!res.ok) {
      return { ok: false, key: useKey, lands: listSaved().length, pulled: false, pushed: false, error: `HTTP ${res.status}` };
    }
    const payload = (await res.json()) as Partial<ProfilePayload>;
    if (payload.worlds && typeof payload.worlds === "object") {
      for (const [slug, remote] of Object.entries(payload.worlds)) {
        if (!validSaved(remote)) continue;
        const local = restore(slug);
        const merged = mergeWorldSave(local, remote);
        keep(merged.name ?? slug, merged);
      }
    }
    let look: CharacterLook | undefined;
    if (payload.look && typeof payload.look === "object") {
      const hasLocalLook = (() => {
        try {
          return !!localStorage.getItem(prefix + "look");
        } catch {
          return false;
        }
      })();
      if (preferRemoteLook || !hasLocalLook) look = saveLook(payload.look);
    }
    return { ok: true, key: useKey, lands: listSaved().length, pulled: true, pushed: false, look };
  } catch {
    return { ok: false, key: useKey, lands: listSaved().length, pulled: false, pushed: false, error: "Offline" };
  }
}

export async function pushProfile(key?: string): Promise<SyncResult> {
  const useKey = key ? normalizeKey(key) : travellerKey();
  if (!useKey) return { ok: false, key: "", lands: listSaved().length, pulled: false, pushed: false, error: "Invalid key" };
  const worlds = exportAllWorlds();
  const payload: ProfilePayload = {
    look: loadLook(),
    worlds,
    updatedAt: Date.now(),
  };
  try {
    const res = await fetch(profileDoor(), {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Traveller-Key": useKey,
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false, key: useKey, lands: Object.keys(worlds).length, pulled: false, pushed: false, error: `HTTP ${res.status}` };
    }
    return { ok: true, key: useKey, lands: Object.keys(worlds).length, pulled: false, pushed: true, look: payload.look };
  } catch {
    return { ok: false, key: useKey, lands: Object.keys(worlds).length, pulled: false, pushed: false, error: "Offline" };
  }
}

export async function syncProfile(key?: string, preferRemoteLook = false): Promise<SyncResult> {
  const pulled = await pullProfile(key, preferRemoteLook);
  if (!pulled.ok) return pulled;
  const pushed = await pushProfile(pulled.key);
  return {
    ok: pushed.ok,
    key: pulled.key,
    lands: pushed.lands,
    pulled: pulled.pulled,
    pushed: pushed.pushed,
    look: pulled.look ?? pushed.look,
    error: pushed.error,
  };
}
export function listSaved(): SavedSummary[] {
  const found: SavedSummary[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const slug = k.slice(prefix.length);
      if (!slug || metaKeys.has(slug)) continue;
      const s = restore(slug);
      if (!s) continue;
      const label = s.name ? clean(s.name) : slug.replace(/\b\w/g, (c) => c.toUpperCase());
      found.push({
        name: label,
        woken: s.woken.length,
        blooms: s.blooms.length,
        roots: s.roots.length,
        played: s.played,
      });
    }
  } catch {}
  return found.sort((a, b) => b.played - a.played || b.woken - a.woken);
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
