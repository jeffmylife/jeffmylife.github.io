import type { Land } from "./land";
import { clamp, ease, mix, smooth } from "./noise";
import { loadLook, saveLook } from "./save";
import { decodeSnapshot } from "./snapshot";
import { regionOf, regionSize, type Found, type Traces } from "./traces";
import {
  bits,
  flames,
  framesV2,
  hoursBetween,
  packFrameV2,
  packLook,
  predictKnotV2,
  readHeaderV2,
  sinceV2,
  tileOfV2,
  unpackFieldFrameV2,
  unpackFrameV2,
  unpackLook,
  view,
  wireV2,
  type CharacterLook,
  type Down,
  type EchoTrail,
  type EmberFieldFrame,
  type FlameEvent,
  type Knot,
  type SkyEvent,
  type Traveller,
  type Up,
} from "./wire";

// How each traveller's flame looks to everybody else.
export const tints: Record<(typeof flames)[number], string> = {
  amber: "#ff9a30",
  rose: "#ff6a72",
  violet: "#ad7dfa",
  blue: "#5a9ff5",
  green: "#8ed98a",
  white: "#fff0d8",
};
export const tintOf = (flame: number) => tints[flames[flame % flames.length]];

interface TimedKnot {
  knot: Knot;
  when: number; // local performance.now() ms
}
interface Flight {
  from: [number, number, number];
  to: [number, number, number];
  side: [number, number, number];
  curl: 1 | -1;
  duration: number;
  startLocal: number;
}
// Somebody else in this land, drawn smoothly along timestamped arc knots.
export interface Other extends Traveller {
  look: CharacterLook;
  hailAt: number;
  knots: TimedKnot[];
  delay: number;
  lateness: number;
  jitter: number;
  ex: number;
  ey: number;
  ez: number;
  lit: number;
  speed: number;
  leaving: boolean;
  version: number;
  echo?: boolean;
  flight: Flight | null;
  // Set for one frame when they have ridden their flame somewhere else.
  from: [number, number, number] | null;
}
export interface Stance extends Omit<Traveller, "id" | "flame"> {
  vx: number;
  vz: number;
  onGround: boolean;
  hour: number;
}
export interface Meeting {
  people(count: number): void;
  hail(who: Other): void;
  wake(place: string, flame: number): void;
  traces(traces: Traces): void;
  bloom(p: number[]): void;
  root(p: number[]): void;
  field?(field: EmberFieldFrame): void;
  whisper?(text: string): void;
  rift?(ev: { kind: "hit" | "seal"; id: string; amount: number }): void;
}

const prefix = "emberwold:";
const echoSlotBase = 960;
const echoSlotCap = 60;
const shortAngle = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

// Lightweight IndexedDB cache for region traces so returning visits show
// nearby blooms, roots and discoveries immediately.
let regionDb: Promise<IDBDatabase | null> | null = null;
function openRegionDb(): Promise<IDBDatabase | null> {
  if (regionDb) return regionDb;
  if (typeof indexedDB === "undefined") return (regionDb = Promise.resolve(null));
  regionDb = new Promise((resolve) => {
    try {
      const req = indexedDB.open("emberwold-regions-v1", 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains("regions")) req.result.createObjectStore("regions");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return regionDb;
}
async function cachedRegion(key: string): Promise<Traces | null> {
  const db = await openRegionDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction("regions", "readonly");
      const req = tx.objectStore("regions").get(key);
      req.onsuccess = () => resolve((req.result as Traces) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function cacheRegion(key: string, traces: Traces) {
  const db = await openRegionDb();
  if (!db) return;
  try {
    const tx = db.transaction("regions", "readwrite");
    tx.objectStore("regions").put(traces, key);
  } catch {}
}

interface ActiveEcho {
  id: number;
  trail: EchoTrail;
  startedAt: number;
  cursor: number;
  nextAt: number;
}

export function myFlame() {
  return loadLook().flame;
}
export function setMyFlame(flame: number) {
  return saveLook({ flame }).flame;
}
export function alone(change?: boolean) {
  try {
    if (change !== undefined) localStorage.setItem(prefix + "alone", change ? "1" : "");
    return localStorage.getItem(prefix + "alone") === "1";
  } catch {
    return change ?? false;
  }
}
const door = () =>
  /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? `ws://${location.hostname}:8787/emberwold/live`
    : `wss://${location.host}/emberwold/live`;
const snapshotDoor = () =>
  /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? `http://${location.hostname}:8787/emberwold/live/snapshot`
    : `${location.origin}/emberwold/live/snapshot`;

// Everybody else in this land. Speaks Wire v2 arc knots with client-side
// prediction-error gating, min-RTT clock sync, and deterministic flame flights.
export class Company {
  readonly others = new Map<number, Other>();
  readonly places = new Map<string, Found>();
  readonly characterLook = loadLook();
  readonly flame = this.characterLook.flame;
  everyone: Traveller[] = [];
  people = 0;
  landPeople = 0;
  hurriers = 0;
  copy = -1;
  emberField: EmberFieldFrame | null = null;
  private slot = -1;
  private socket: WebSocket | null = null;
  private tries = 0;
  private again = 0;
  private hiding = 0;
  private clockReady = false;
  private clockServer = 0;
  private clockLocal = 0;
  private skyState: SkyEvent | null = null;
  private readonly flameBySlot = new Map<number, number>();
  private readonly lookBySlot = new Map<number, CharacterLook>();
  private readonly pendingHails: { slot: number; when: number }[] = [];
  private readonly echoes = new Map<number, ActiveEcho>();
  private nextEchoSlot = 0;
  private sentKnot: Knot | null = null;
  private sentAt = 0;
  private lastSampleAt = 0;
  private lastAngle = 0;
  private turnRate = 0;
  private looked = 0;
  private readonly asked = new Map<string, number>();
  private readonly pulse: number;
  private readonly events = new AbortController();
  private over = false;

  constructor(
    private readonly landName: string,
    copy: number,
    private readonly land: Land,
    private readonly stance: () => Stance,
    private readonly on: Meeting,
  ) {
    this.copy = copy;
    this.connect();
    this.pulse = window.setInterval(() => this.beat(), 50);
    const { signal } = this.events;
    document.addEventListener(
      "visibilitychange",
      () => {
        clearTimeout(this.hiding);
        if (document.hidden) this.hiding = window.setTimeout(() => this.hang(), 20_000);
        else if (!this.socket) this.connect();
      },
      { signal },
    );
    window.addEventListener("online", () => !this.socket && this.connect(), { signal });
    window.addEventListener("pagehide", () => this.hang(), { signal });
  }

  private connect() {
    clearTimeout(this.again);
    if (this.over || this.socket || document.hidden) return;
    const q = new URLSearchParams({
      v: String(wireV2),
      land: this.landName,
      flame: String(this.flame),
      look: String(packLook(this.characterLook)),
    });
    if (this.copy >= 0) q.set("with", String(this.copy));
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${door()}?${q}`);
    } catch {
      return;
    }
    ws.binaryType = "arraybuffer";
    this.socket = ws;
    const opened = performance.now();
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
      if (this.socket !== ws) return;
      if (typeof e.data !== "string") return this.frame(e.data);
      try {
        this.hear(JSON.parse(e.data) as Down);
      } catch (error) {
        console.warn("Emberwold could not read a message", error);
      }
    };
    ws.onclose = (e) => {
      if (this.socket !== ws) return;
      this.leave();
      if (performance.now() - opened > 30_000) this.tries = 0;
      const wait = e.code === 1008 ? 120_000 : Math.min(600_000, 1500 * 2 ** this.tries++);
      this.again = window.setTimeout(() => this.connect(), wait * (0.5 + Math.random()));
    };
  }
  private leave() {
    this.socket = null;
    this.sentKnot = null;
    this.skyState = null;
    this.clockReady = false;
    this.slot = -1;
    this.hurriers = 0;
    this.asked.clear();
    this.flameBySlot.clear();
    this.lookBySlot.clear();
    this.pendingHails.length = 0;
    this.echoes.clear();
    this.emberField = null;
    this.everyone = [];
    for (const o of this.others.values()) o.leaving = true;
    this.count(0);
  }
  private hang() {
    const ws = this.socket;
    if (!ws) return;
    this.leave();
    ws.close(1000);
  }
  private count(people: number) {
    if (people === this.people) return;
    this.people = people;
    this.on.people(people);
  }

  // ---- room clock synchronization (zero extra packets)

  private syncClock(serverTime: number, localNow: number) {
    if (!this.clockReady) {
      this.clockReady = true;
      this.clockServer = serverTime;
      this.clockLocal = localNow;
      return;
    }
    const expectedLocal = this.clockLocal + sinceV2(this.clockServer, serverTime),
      delta = localNow - expectedLocal;
    // Tighten immediately on faster packets; relax slowly for clock drift.
    if (delta < 0) this.clockLocal += delta;
    else if (delta > 0) this.clockLocal += Math.min(delta, 0.5);
  }
  private serverToLocal(serverTime: number) {
    return this.clockLocal + sinceV2(this.clockServer, serverTime);
  }
  private localToServer(localTime: number) {
    return (this.clockServer + Math.round(localTime - this.clockLocal)) >>> 0;
  }

  // ---- hearing

  private hear(m: Down) {
    const now = performance.now();
    if (m.t === "hi") {
      this.slot = m.slot;
      this.copy = m.copy;
      this.syncClock(m.time, now);
      this.flameBySlot.clear();
      this.lookBySlot.clear();
      for (const [k, f] of Object.entries(m.flames)) this.flameBySlot.set(Number(k), f);
      if (m.looks)
        for (const [k, l] of Object.entries(m.looks))
          this.lookBySlot.set(Number(k), unpackLook(l, this.flameBySlot.get(Number(k)) ?? 0));
      this.flameBySlot.set(m.slot, this.flame);
      this.lookBySlot.set(m.slot, this.characterLook);
      this.skyState = m.sky;
      this.hurriers = m.sky?.hurriers ?? 0;
      this.count(m.people);
      if (!m.sky) this.say({ t: "hour", hour: this.stance().hour });
      this.beat();
    } else if (m.t === "came") {
      this.flameBySlot.set(m.slot, m.flame);
      const charLook = m.look !== undefined ? unpackLook(m.look, m.flame) : { flame: m.flame, cloak: 0, helm: 0, shiba: 1 };
      this.lookBySlot.set(m.slot, charLook);
      const o = this.others.get(m.slot);
      if (o) {
        o.flame = m.flame;
        o.look = charLook;
      }
      this.count(m.people);
    } else if (m.t === "gone") {
      this.flameBySlot.delete(m.slot);
      this.lookBySlot.delete(m.slot);
      const o = this.others.get(m.slot);
      if (o) o.leaving = true;
      this.everyone = this.everyone.filter((p) => p.id !== m.slot);
      this.count(m.people);
    } else if (m.t === "sky") {
      this.syncClock(m.t0, now);
      this.skyState = m;
      this.hurriers = m.hurriers;
    } else if (m.t === "hail") {
      const when = this.clockReady ? this.serverToLocal(m.t0) : now;
      this.pendingHails.push({ slot: m.slot, when });
    } else if (m.t === "flame") {
      this.acceptFlight(m, now);
    } else if (m.t === "wake") {
      this.found(m.k, m.flame);
      this.on.wake(m.k, m.flame);
    } else if (m.t === "bloom") this.on.bloom(m.p);
    else if (m.t === "root") this.on.root(m.p);
    else if (m.t === "say") this.on.whisper?.(m.text);
    else if (m.t === "rift") this.on.rift?.({ kind: m.kind, id: m.id, amount: m.amount });
    else if (m.t === "region") {
      for (const [key, found] of Object.entries(m.traces.places)) this.places.set(key, found);
      this.on.traces(m.traces);
      void cacheRegion(`${this.landName.toLowerCase()}@${m.r}`, m.traces);
      if (m.echoes?.length) for (const tr of m.echoes) this.spawnEcho(tr, now);
    }
  }
  private spawnEcho(trail: EchoTrail, now: number) {
    if (!trail.knots.length || this.echoes.size >= 4) return;
    // Do not spawn duplicates starting at the exact same spot.
    const k0 = trail.knots[0].k;
    for (const existing of this.echoes.values()) {
      const e0 = existing.trail.knots[0].k;
      if (Math.hypot(e0.x - k0.x, e0.z - k0.z) < 6) return;
    }
    const id = echoSlotBase + (this.nextEchoSlot++ % echoSlotCap);
    const y = this.knotY(k0);
    this.echoes.set(id, { id, trail, startedAt: now, cursor: 1, nextAt: now + (trail.knots[1]?.dt ?? 1500) });
    const echoFlame = trail.flame % flames.length;
    this.others.set(id, {
      id,
      flame: echoFlame,
      look: { flame: echoFlame, cloak: 0, helm: 0, shiba: 0 },
      hailAt: -9e9,
      state: k0.state,
      x: k0.x,
      y,
      z: k0.z,
      yaw: k0.yaw,
      fx: k0.x,
      fy: y + 1.5,
      fz: k0.z,
      knots: [{ knot: { ...k0, slot: id }, when: now }],
      delay: 240,
      lateness: 0,
      jitter: 0,
      ex: 0,
      ey: 0,
      ez: 0,
      lit: 0,
      speed: k0.speed,
      leaving: false,
      version: 1,
      echo: true,
      flight: null,
      from: null,
    });
  }
  private acceptFlight(m: FlameEvent, now: number) {
    const o = this.others.get(m.slot);
    if (!o) return;
    const dx = m.to[0] - m.from[0],
      dz = m.to[2] - m.from[2],
      l = Math.hypot(dx, dz) || 1;
    o.flight = {
      from: m.from,
      to: m.to,
      side: [-dz / l, 0, dx / l],
      curl: m.curl,
      duration: m.duration,
      startLocal: this.clockReady ? this.serverToLocal(m.t0) : now,
    };
  }
  private found(key: string, flame: number) {
    const known = this.places.get(key);
    if (known) known.n++;
    else this.places.set(key, { n: 1, first: Date.now() / 1000, flame });
  }

  private knotY(k: Knot, x = k.x, z = k.z) {
    return k.onGround || k.y === null ? this.land.height(x, z) : k.y;
  }

  private frame(data: ArrayBuffer) {
    const viewData = new DataView(data),
      head = readHeaderV2(viewData);
    if (!head) return;
    const now = performance.now();
    this.syncClock(head.time, now);
    if (head.kind === framesV2.field) {
      const field = unpackFieldFrameV2(viewData);
      if (field) {
        this.emberField = field;
        this.landPeople = Math.max(this.people, field.people);
        this.on.field?.(field);
      }
      return;
    }
    const f = unpackFrameV2(viewData);
    if (!f) return;
    this.count(f.people);
    if (f.kind === framesV2.far) {
      const list: Traveller[] = [];
      for (const tile of f.tiles) {
        for (const k of tile.knots) {
          if (k.slot === this.slot) continue;
          const y = this.knotY(k);
          list.push({
            id: k.slot,
            flame: this.flameBySlot.get(k.slot) ?? 0,
            state: k.state,
            x: k.x,
            y,
            z: k.z,
            yaw: k.yaw,
            fx: k.x,
            fy: y + 1.5,
            fz: k.z,
          });
        }
      }
      this.everyone = list;
      this.watcher?.();
      return;
    }
    for (const tile of f.tiles) {
      for (const k of tile.knots) {
        if (k.slot === this.slot) continue;
        const when = this.serverToLocal((f.time - k.age) >>> 0),
          lateness = clamp(now - when, 0, 1200);
        const known = this.others.get(k.slot);
        if (!known) {
          const y = this.knotY(k),
            slotFlame = this.flameBySlot.get(k.slot) ?? 0,
            slotLook = this.lookBySlot.get(k.slot) ?? { flame: slotFlame, cloak: 0, helm: 0, shiba: 1 };
          this.others.set(k.slot, {
            id: k.slot,
            flame: slotFlame,
            look: slotLook,
            hailAt: -9e9,
            state: k.state,
            x: k.x,
            y,
            z: k.z,
            yaw: k.yaw,
            fx: k.x,
            fy: y + 1.5,
            fz: k.z,
            knots: [{ knot: k, when }],
            delay: clamp(lateness + 110, 180, 900),
            lateness,
            jitter: 35,
            ex: 0,
            ey: 0,
            ez: 0,
            lit: 0,
            speed: k.speed,
            leaving: false,
            version: 1,
            flight: null,
            from: null,
          });
          continue;
        }
        known.leaving = false;
        const prev = known.knots[known.knots.length - 1];
        // Ignore out-of-order stale knots.
        if (when < prev.when) continue;
        const at = now - known.delay,
          before = this.sample(known, at);
        known.jitter = mix(known.jitter, Math.abs(lateness - known.lateness), 0.15);
        known.lateness = mix(known.lateness, lateness, 0.15);
        known.delay = mix(known.delay, clamp(known.lateness + known.jitter * 2 + 70, 150, 900), 0.15);
        known.knots.push({ knot: k, when });
        known.version++;
        if (known.knots.length > 8) known.knots.shift();
        const after = this.sample(known, at);
        // Absorb any jump from the new knot into a residual error that fades out in ~150 ms.
        const jump = Math.hypot(after.x - before.x, after.z - before.z);
        if (jump <= 30) {
          known.ex = clamp(known.ex + (before.x - after.x), -4, 4);
          known.ey = clamp(known.ey + (before.y - after.y), -4, 4);
          known.ez = clamp(known.ez + (before.z - after.z), -4, 4);
        }
      }
    }
  }

  // ---- telling

  private say(m: Up) {
    if (this.socket?.readyState !== WebSocket.OPEN || this.slot < 0) return false;
    this.socket.send(JSON.stringify(m));
    return true;
  }
  wake(key: string) {
    if (this.say({ t: "wake", k: key })) this.found(key, this.flame);
  }
  grow(kind: "bloom" | "root", p: number[]) {
    this.say({ t: kind, p });
  }
  hail() {
    this.say({ t: "hail" });
  }
  whisper(text: string) {
    const cleanText = text.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
    if (!cleanText) return false;
    return this.say({ t: "say", text: cleanText });
  }
  riftEvent(kind: "hit" | "seal", id: string, amount: number) {
    return this.say({ t: "rift", kind, id, amount });
  }
  flameFlight(flight: {
    from: [number, number, number];
    to: [number, number, number];
    curl: 1 | -1;
    duration: number;
  }) {
    this.say({ t: "flame", ...flight });
  }

  get nearest() {
    const s = this.sentKnot;
    let best = Infinity;
    if (s)
      for (const o of this.others.values())
        if (!o.leaving && !o.echo) best = Math.min(best, Math.hypot(o.x - s.x, o.z - s.z));
    return best;
  }

  // Only send when the quantized arc prediction diverges from where we really
  // are, or when state changes, or as a quiet heartbeat.
  private beat() {
    const ws = this.socket;
    if (ws?.readyState !== WebSocket.OPEN || this.slot < 0) return;
    const s = this.stance(),
      now = performance.now(),
      speed = Math.min(7.9375, Math.hypot(s.vx, s.vz)),
      heading = speed > 0.08 ? Math.atan2(-s.vx, -s.vz) : s.yaw,
      steer = speed > 0.25 ? heading : s.yaw;
    if (this.lastSampleAt > 0) {
      const dt = (now - this.lastSampleAt) / 1000;
      if (dt > 0.01 && dt < 0.5) {
        const w = clamp(shortAngle(this.lastAngle, steer) / dt, -4, 4);
        this.turnRate = mix(this.turnRate, w, 0.35);
      }
    }
    this.lastSampleAt = now;
    this.lastAngle = steer;

    this.look(s, now);

    const sent = this.sentKnot,
      since = now - this.sentAt,
      near = this.nearest,
      seen = near < view + 100;
    let send = !sent;
    if (sent) {
      const pred = predictKnotV2(sent, since / 1000),
        errPos = Math.hypot(s.x - pred.x, s.z - pred.z),
        stateChanged = s.state !== sent.state || s.onGround !== sent.onGround,
        hurryFlipped = !!((s.state ^ sent.state) & bits.hurry),
        limit = Math.max(0.12, 0.003 * near);
      if (hurryFlipped) send = since >= 60;
      else if (seen && stateChanged) send = since >= 80;
      else if (errPos > 120) send = since >= 100;
      else if (seen && errPos > limit) send = since >= 100;
      else if (seen && !s.onGround && sent.y !== null && Math.abs(s.y - sent.y) > 0.15) send = since >= 100;
      else if (seen && near < 160 && speed < 0.12 && Math.abs(shortAngle(pred.yaw, s.yaw)) > 0.14)
        send = since >= 120;
      else if (since >= (seen ? 5000 : 25_000)) send = true;
    }
    if (!send) return;

    const rawKnot: Knot = {
      slot: this.slot,
      age: 0,
      x: s.x,
      z: s.z,
      speed,
      heading,
      yaw: s.yaw,
      turn: speed > 0.25 ? this.turnRate : 0,
      state: s.state,
      onGround: s.onGround,
      y: s.onGround ? null : s.y,
    };
    const ti = tileOfV2(rawKnot.x),
      tj = tileOfV2(rawKnot.z),
      bytes = packFrameV2({
        kind: framesV2.step,
        people: 0,
        time: this.clockReady ? this.localToServer(now) : 0,
        tiles: [{ i: ti, j: tj, knots: [rawKnot] }],
      });
    // Predict from the quantized knot read back, so sender and watcher agree.
    const roundTrip = unpackFrameV2(bytes);
    ws.send(bytes.buffer as ArrayBuffer);
    this.sentKnot = roundTrip?.tiles[0]?.knots[0] ?? rawKnot;
    this.sentAt = now;
  }

  // Ask what others have left in the squares around, one at a time.
  private look(s: Stance, now: number) {
    if (now - this.looked < 1700 || !this.sentKnot) return;
    const reach = 900;
    for (const dx of [0, -reach, reach])
      for (const dz of [0, -reach, reach]) {
        const r = regionOf(s.x + dx, s.z + dz);
        if (now - (this.asked.get(r) ?? -1e9) < 6 * 60_000) continue;
        this.looked = now;
        this.asked.set(r, now);
        const landSlug = this.landName.toLowerCase();
        // 1. Hydrate immediately from IndexedDB if cached.
        void cachedRegion(`${landSlug}@${r}`).then((cached) => {
          if (!cached || this.over) return;
          for (const [key, found] of Object.entries(cached.places))
            if (!this.places.has(key)) this.places.set(key, found);
          this.on.traces(cached);
        });
        // 2. Pull CDN-cached immutable R2 binary snapshot (EWS1) if published.
        void fetch(`${snapshotDoor()}?land=${encodeURIComponent(landSlug)}&r=${encodeURIComponent(r)}`)
          .then((res) => (res.ok ? res.arrayBuffer() : null))
          .then((buf) => {
            if (!buf || this.over) return;
            const snap = decodeSnapshot(new Uint8Array(buf));
            if (!snap) return;
            for (const [key, found] of Object.entries(snap.traces.places)) this.places.set(key, found);
            this.on.traces(snap.traces);
            void cacheRegion(`${landSlug}@${r}`, snap.traces);
          })
          .catch(() => {});
        // 3. Ask live room for any fresh <5m deltas and quiet-land echoes.
        this.say({ t: "look", r });
        return;
      }
    for (const r of this.asked.keys()) {
      const [i, j] = r.split(",").map(Number);
      if (Math.hypot((i + 0.5) * regionSize - s.x, (j + 0.5) * regionSize - s.z) > 3 * regionSize)
        this.asked.delete(r);
    }
  }

  // While the map is open, keep hearing where everybody is.
  private watcher: (() => void) | null = null;
  watch(then: () => void) {
    const ask = () => this.people > 1 && this.say({ t: "all" });
    this.watcher = then;
    ask();
    const timer = window.setInterval(ask, 3000);
    return () => {
      clearInterval(timer);
      this.watcher = null;
    };
  }

  // ---- every frame

  // Continuous shared room time in seconds (for synchronized shrine pulse).
  get sharedTime(): number | null {
    if (!this.clockReady || this.people < 2) return null;
    return this.localToServer(performance.now()) / 1000;
  }
  // The hour everybody here shares, or null when there is no one to share it.
  get sky() {
    if (this.people < 2 || !this.skyState || !this.clockReady) return null;
    const elapsed = Math.max(0, sinceV2(this.skyState.t0, this.localToServer(performance.now())));
    return (((this.skyState.hour0 + elapsed * this.skyState.rate) % 24) + 24) % 24;
  }
  // Move the sky towards everybody else's, forwards rather than back.
  turn(time: number, dt: number) {
    const { sky } = this;
    if (sky === null) return time;
    const off = hoursBetween(time, sky);
    if (off > -4 && off < 0.5) return ease(time, time + off, 0.8, dt);
    return time + Math.min(8 * dt, (off < 0 ? off + 24 : off) * 3 * dt);
  }

  // Evaluate an Other's smooth trajectory at local timestamp `at`.
  private sample(o: Other, at: number) {
    const ks = o.knots;
    let idx = 0;
    while (idx + 2 < ks.length && ks[idx + 1].when <= at) idx++;
    const a = ks[idx],
      b = ks[idx + 1];
    if (b && at <= b.when) {
      const dist = Math.hypot(b.knot.x - a.knot.x, b.knot.z - a.knot.z);
      if (dist > 30) {
        return {
          x: b.knot.x,
          y: this.knotY(b.knot),
          z: b.knot.z,
          yaw: b.knot.yaw,
          state: b.knot.state,
          speed: b.knot.speed,
          teleported: true,
        };
      }
      const span = Math.max(0.001, (b.when - a.when) / 1000),
        u = clamp((at - a.when) / Math.max(1, b.when - a.when), 0, 1),
        u2 = u * u,
        u3 = u2 * u,
        h00 = 2 * u3 - 3 * u2 + 1,
        h10 = u3 - 2 * u2 + u,
        h01 = -2 * u3 + 3 * u2,
        h11 = u3 - u2,
        va = predictKnotV2(a.knot, 0),
        vb = predictKnotV2(b.knot, 0),
        x = h00 * a.knot.x + h10 * va.vx * span + h01 * b.knot.x + h11 * vb.vx * span,
        z = h00 * a.knot.z + h10 * va.vz * span + h01 * b.knot.z + h11 * vb.vz * span,
        yaw = a.knot.yaw + shortAngle(a.knot.yaw, b.knot.yaw) * u;
      let y: number;
      if (a.knot.onGround && b.knot.onGround) y = this.land.height(x, z);
      else y = mix(this.knotY(a.knot), this.knotY(b.knot), u);
      return {
        x,
        y,
        z,
        yaw,
        state: u < 0.5 ? a.knot.state : b.knot.state,
        speed: mix(a.knot.speed, b.knot.speed, u),
        teleported: false,
      };
    }
    const last = b ?? a,
      ahead = predictKnotV2(last.knot, (at - last.when) / 1000);
    return {
      x: ahead.x,
      y: this.knotY(last.knot, ahead.x, ahead.z),
      z: ahead.z,
      yaw: ahead.yaw,
      state: last.knot.state,
      speed: Math.hypot(ahead.vx, ahead.vz),
      teleported: false,
    };
  }

  private evalFlight(o: Other, at: number) {
    const fl = o.flight;
    if (!fl || !(o.state & bits.out)) {
      o.fx = o.x;
      o.fy = o.y + 1.5;
      o.fz = o.z;
      return;
    }
    const elapsed = at - fl.startLocal;
    if (elapsed < 0) return;
    const u = clamp(elapsed / Math.max(1, fl.duration), 0, 1),
      sharedSec = (this.clockReady ? this.localToServer(at) : at) / 1000;
    if (u < 1) {
      const s = mix(u, smooth(0, 1, u), 0.45),
        a = s * 11 * fl.curl + sharedSec * 0.7,
        size = clamp((fl.duration / 1000) * 0.62, 0.12, 1.05),
        w = Math.sin(s * Math.PI) * size;
      o.fx = mix(fl.from[0], fl.to[0], s) + fl.side[0] * Math.cos(a) * w;
      o.fy = mix(fl.from[1], fl.to[1], s) + Math.sin(a) * w;
      o.fz = mix(fl.from[2], fl.to[2], s) + fl.side[2] * Math.cos(a) * w;
    } else {
      const a = sharedSec * 1.1;
      o.fx = fl.to[0] + Math.cos(a) * 0.16;
      o.fy = fl.to[1] + Math.sin(sharedSec * 1.7) * 0.12;
      o.fz = fl.to[2] + Math.sin(a) * 0.16;
    }
  }

  update(dt: number) {
    const now = performance.now(),
      s = this.stance(),
      fade = dt > 0 ? Math.exp(-dt / 0.15) : 1;

    // Advance asynchronous Echo replays; gently fade them out when live company is nearby.
    const liveNear = this.nearest < 80;
    for (const [id, echo] of this.echoes) {
      const o = this.others.get(id);
      if (!o) {
        this.echoes.delete(id);
        continue;
      }
      if (liveNear) {
        o.leaving = true;
        this.echoes.delete(id);
        continue;
      }
      while (echo.cursor < echo.trail.knots.length && now >= echo.nextAt) {
        const entry = echo.trail.knots[echo.cursor++];
        o.knots.push({ knot: { ...entry.k, slot: id }, when: echo.nextAt });
        o.version++;
        if (o.knots.length > 8) o.knots.shift();
        const next = echo.trail.knots[echo.cursor];
        echo.nextAt += next ? Math.max(250, next.dt) : 3000;
      }
      if (echo.cursor >= echo.trail.knots.length && now >= echo.nextAt) {
        o.leaving = true;
        this.echoes.delete(id);
      }
    }

    for (const [id, o] of this.others) {
      const last = o.knots[o.knots.length - 1];
      if (!o.echo && (now - last.when > 28_000 || Math.hypot(last.knot.x - s.x, last.knot.z - s.z) > view + 250))
        o.leaving = true;
      o.lit = ease(o.lit, o.leaving ? 0 : 1, o.leaving ? 3 : 2, dt);
      if (o.leaving && o.lit < 0.02) {
        this.others.delete(id);
        continue;
      }
      o.from = null;
      const at = now - o.delay;
      while (o.knots.length > 2 && o.knots[1].when <= at) o.knots.shift();
      const target = this.sample(o, at);
      o.state = target.state;
      if (target.teleported) {
        if (Math.hypot(target.x - o.x, target.z - o.z) > 1) {
          o.from = [o.x, o.y, o.z];
          o.x = target.x;
          o.y = target.y;
          o.z = target.z;
          o.ex = o.ey = o.ez = 0;
        }
        if (o.knots.length > 1) o.knots.shift();
        o.yaw = target.yaw;
        o.speed = target.speed;
        this.evalFlight(o, at);
        continue;
      }
      o.ex *= fade;
      o.ey *= fade;
      o.ez *= fade;
      const px = o.x,
        pz = o.z;
      o.x = target.x + o.ex;
      o.y = target.y + o.ey;
      o.z = target.z + o.ez;
      o.yaw = target.yaw;
      if (dt > 0) o.speed = ease(o.speed, Math.hypot(o.x - px, o.z - pz) / dt, 8, dt);
      this.evalFlight(o, at);
    }

    // Deliver timestamped hails on the sender's delayed timeline.
    for (let i = this.pendingHails.length - 1; i >= 0; i--) {
      const h = this.pendingHails[i],
        o = this.others.get(h.slot);
      if (!o) {
        if (now - h.when > 2000) this.pendingHails.splice(i, 1);
        continue;
      }
      if (now - o.delay >= h.when || now - h.when > 1200) {
        this.pendingHails.splice(i, 1);
        o.hailAt = now;
        this.on.hail(o);
      }
    }
  }

  dispose() {
    this.over = true;
    clearInterval(this.pulse);
    clearTimeout(this.again);
    clearTimeout(this.hiding);
    this.events.abort();
    this.hang();
    this.others.clear();
  }
}
