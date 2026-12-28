import { ease, mix } from "./noise";
import { regionOf, regionSize, type Found, type Traces } from "./traces";
import {
  bits,
  flames,
  frames,
  headerSize,
  hoursBetween,
  readHeader,
  readTraveller,
  recordSize,
  view,
  writeHeader,
  writeTraveller,
  type Down,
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

type Snap = Traveller & { when: number };
// Somebody else in this land, drawn a moment behind so that they move smoothly.
export interface Other extends Traveller {
  snaps: Snap[];
  gap: number;
  lit: number;
  speed: number;
  leaving: boolean;
  // Set for one frame when they have ridden their flame somewhere else.
  from: [number, number, number] | null;
}
export interface Stance extends Omit<Traveller, "id" | "flame"> {
  hour: number;
}
export interface Meeting {
  people(count: number): void;
  hail(who: Other): void;
  wake(place: string, flame: number): void;
  traces(traces: Traces): void;
  bloom(p: number[]): void;
  root(p: number[]): void;
}

const hourRate = 24 / (16 * 60);
const prefix = "emberwold:";
function myFlame() {
  let flame = NaN;
  try {
    flame = Number(localStorage.getItem(prefix + "flame") ?? NaN);
    if (!(flame in flames)) {
      flame = Math.floor(Math.random() * flames.length);
      localStorage.setItem(prefix + "flame", String(flame));
    }
  } catch {}
  return flame in flames ? flame : 0;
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

// Everybody else in this land. When the live world cannot be reached the walk
// simply goes on alone, and this keeps trying quietly in the background.
export class Company {
  readonly others = new Map<number, Other>();
  readonly places = new Map<string, Found>();
  readonly flame = myFlame();
  everyone: Traveller[] = [];
  people = 0;
  hurriers = 0;
  copy = -1;
  private id = -1;
  private socket: WebSocket | null = null;
  private tries = 0;
  private again = 0;
  private hiding = 0;
  private hour: number | null = null;
  private hourAt = 0;
  private sent: Stance | null = null;
  private sentAt = 0;
  private looked = 0;
  private readonly asked = new Map<string, number>();
  private readonly pulse: number;
  private readonly events = new AbortController();
  private over = false;

  constructor(
    private readonly land: string,
    copy: number,
    private readonly stance: () => Stance,
    private readonly on: Meeting,
  ) {
    this.copy = copy;
    this.connect();
    this.pulse = window.setInterval(() => this.beat(), 100);
    const { signal } = this.events;
    document.addEventListener(
      "visibilitychange",
      () => {
        clearTimeout(this.hiding);
        // Someone who has looked away for a while makes room for others.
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
    const q = new URLSearchParams({ land: this.land, flame: String(this.flame) });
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
    this.sent = this.hour = null;
    this.id = -1;
    this.asked.clear();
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

  // ---- hearing

  private hear(m: Down) {
    if (m.t === "hi") {
      this.id = m.id;
      this.copy = m.copy;
      this.setHour(m.hour);
      this.count(m.people);
      this.beat();
    } else if (m.t === "came") this.count(m.people);
    else if (m.t === "gone") {
      const o = this.others.get(m.id);
      if (o) o.leaving = true;
      this.everyone = this.everyone.filter((p) => p.id !== m.id);
      this.count(m.people);
    } else if (m.t === "hail") {
      const o = this.others.get(m.id);
      if (o) this.on.hail(o);
    } else if (m.t === "wake") {
      this.found(m.k, m.flame);
      this.on.wake(m.k, m.flame);
    } else if (m.t === "bloom") this.on.bloom(m.p);
    else if (m.t === "root") this.on.root(m.p);
    else if (m.t === "region") {
      for (const [key, found] of Object.entries(m.traces.places)) this.places.set(key, found);
      this.on.traces(m.traces);
    }
  }
  private found(key: string, flame: number) {
    const known = this.places.get(key);
    if (known) known.n++;
    else this.places.set(key, { n: 1, first: Date.now() / 1000, flame });
  }
  private setHour(hour: number | null) {
    this.hour = hour;
    this.hourAt = performance.now();
  }
  private frame(data: ArrayBuffer) {
    const d = new DataView(data),
      head = readHeader(d),
      now = performance.now(),
      list: Traveller[] = [];
    for (let o = headerSize; o + recordSize <= d.byteLength; o += recordSize) list.push(readTraveller(d, o));
    this.hurriers = head.hurriers;
    this.setHour(head.hour);
    this.count(head.people);
    if (head.kind === frames.all) {
      this.everyone = list;
      this.watcher?.();
      return;
    }
    for (const t of list) {
      if (t.id === this.id) continue;
      const known = this.others.get(t.id);
      if (!known) {
        this.others.set(t.id, {
          ...t,
          snaps: [{ ...t, when: now }],
          gap: 400,
          lit: 0,
          speed: 0,
          leaving: false,
          from: null,
        });
        continue;
      }
      const last = known.snaps[known.snaps.length - 1];
      known.leaving = false;
      // Only gaps between steps count. Standing still is not being slow.
      if (now - last.when < 1500) known.gap = mix(known.gap, now - last.when, 0.2);
      // After a rest, start the next step from now and not from long ago.
      else known.snaps.push({ ...last, when: now - known.gap });
      known.snaps.push({ ...t, when: now });
      if (known.snaps.length > 6) known.snaps.shift();
    }
  }

  // ---- telling

  private say(m: Up) {
    if (this.socket?.readyState !== WebSocket.OPEN || this.id < 0) return false;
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
  get nearest() {
    const s = this.sent;
    let best = Infinity;
    if (s)
      for (const o of this.others.values())
        if (!o.leaving) best = Math.min(best, Math.hypot(o.x - s.x, o.z - s.z));
    return best;
  }
  // Movement is only worth sending as often as somebody could notice it: four
  // times a second side by side, once a second as a far light, and hardly at
  // all when there is nobody to see.
  private beat() {
    const ws = this.socket;
    if (ws?.readyState !== WebSocket.OPEN || this.id < 0) return;
    const s = this.stance(),
      now = performance.now(),
      was = this.sent,
      since = now - this.sentAt,
      near = this.nearest;
    this.look(s, now);
    if (was) {
      const moved = Math.hypot(s.x - was.x, s.y - was.y, s.z - was.z),
        turned = Math.abs(s.yaw - was.yaw) > 0.08,
        flown = Math.hypot(s.fx - was.fx, s.fy - was.fy, s.fz - was.fz) > 0.1,
        changed = s.state !== was.state,
        hurrying = !!(s.state & bits.hurry),
        seen = near < view + 100;
      let wait = seen ? 5000 : 25_000;
      if (moved > 120) wait = 300;
      if (seen && (moved > 0.04 || turned || flown)) wait = near < 160 ? 240 : 1000;
      if (hurrying) wait = 240;
      // Starting or stopping something is told at once.
      if (seen ? changed : (s.state ^ was.state) & bits.hurry) wait = 200;
      if (since < wait) return;
    }
    const bytes = new DataView(new ArrayBuffer(headerSize + recordSize));
    writeHeader(bytes, { kind: 0, hurriers: 0, people: 0, hour: s.hour });
    writeTraveller(bytes, headerSize, { ...s, id: 0, flame: this.flame });
    ws.send(bytes.buffer as ArrayBuffer);
    this.sent = s;
    this.sentAt = now;
  }
  // Ask what others have left in the squares around, one at a time.
  private look(s: Stance, now: number) {
    if (now - this.looked < 1700 || !this.sent) return;
    const reach = 900;
    for (const dx of [0, -reach, reach])
      for (const dz of [0, -reach, reach]) {
        const r = regionOf(s.x + dx, s.z + dz);
        if (now - (this.asked.get(r) ?? -1e9) < 6 * 60_000) continue;
        this.looked = now;
        this.asked.set(r, now);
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

  // The hour everybody here shares, or null when there is no one to share it.
  get sky() {
    if (this.people < 2 || this.hour === null) return null;
    return (this.hour + ((performance.now() - this.hourAt) / 1000) * hourRate) % 24;
  }
  // Move the sky towards everybody else's, forwards rather than back.
  turn(time: number, dt: number) {
    const { sky } = this;
    if (sky === null) return time;
    const off = hoursBetween(time, sky);
    if (off > -4 && off < 0.5) return ease(time, time + off, 0.8, dt);
    return time + Math.min(8 * dt, (off < 0 ? off + 24 : off) * 3 * dt);
  }
  update(dt: number) {
    const now = performance.now(),
      s = this.stance();
    for (const [id, o] of this.others) {
      const last = o.snaps[o.snaps.length - 1];
      if (now - last.when > 26_000 || Math.hypot(last.x - s.x, last.z - s.z) > view + 250) o.leaving = true;
      o.lit = ease(o.lit, o.leaving ? 0 : 1, o.leaving ? 3 : 2, dt);
      if (o.leaving && o.lit < 0.02) {
        this.others.delete(id);
        continue;
      }
      o.from = null;
      const at = now - Math.min(1300, o.gap * 1.25 + 60);
      while (o.snaps.length > 2 && o.snaps[1].when <= at) o.snaps.shift();
      const [a, b = a] = o.snaps,
        u = b === a ? 1 : Math.max(0, Math.min(1, (at - a.when) / (b.when - a.when)));
      const to = u < 1 ? a : b,
        x = mix(a.x, b.x, u),
        y = mix(a.y, b.y, u),
        z = mix(a.z, b.z, u);
      o.state = to.state;
      if (Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > 30) {
        // Nobody walks that far in one step: they went by flame.
        if (Math.hypot(b.x - o.x, b.z - o.z) > 1) {
          o.from = [o.x, o.y, o.z];
          [o.x, o.y, o.z] = [b.x, b.y, b.z];
        }
        a.x = b.x;
        a.y = b.y;
        a.z = b.z;
        continue;
      }
      const px = o.x,
        pz = o.z;
      o.x = ease(o.x, x, 14, dt);
      o.y = ease(o.y, y, 14, dt);
      o.z = ease(o.z, z, 14, dt);
      if (dt) o.speed = ease(o.speed, Math.hypot(o.x - px, o.z - pz) / dt, 6, dt);
      const spin = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
      o.yaw = a.yaw + spin * u;
      o.fx = mix(a.fx, b.fx, u);
      o.fy = mix(a.fy, b.fy, u);
      o.fz = mix(a.fz, b.fz, u);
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
