import { DurableObject } from "cloudflare:workers";
import { Land } from "../src/experiences/emberwold/land";
import {
  check,
  leave,
  regionOf,
  regionOfChange,
  type Change,
  type Traces,
} from "../src/experiences/emberwold/traces";
import {
  bits,
  crowd,
  fieldCellMetresV2,
  fieldCellsV2,
  fieldSideV2,
  framesV2,
  headerSizeV2,
  hourRateV2,
  hurryBoostV2,
  knotSizeOfV2,
  oldestV2,
  packEmberCellV2,
  packFieldFrameV2,
  packKnotV2,
  predictKnotV2,
  reachV2,
  sinceV2,
  slotsV2,
  tileOfV2,
  tileSizeV2,
  tileV2,
  unpackFrameV2,
  view,
  writeHeaderV2,
  writeTileV2,
  type Down,
  type EchoTrail,
  type FlameEvent,
  type Knot,
  type SkyEvent,
} from "../src/experiences/emberwold/wire";
import type { CellSample } from "./beacon";
import { copyOf, type Bindings } from "./worker";

const beat = 200; // ms between near frames
const farEvery = 5; // send far tiles every 5th beat (1 s)
const fieldEvery = 12; // send Tier 3 ember-field every 2.4 s while busy
const beaconGap = 5000; // ms between Beacon cross-copy exchanges
const echoStepMs = 1800; // ms between recorded echo knots
const nearReach = 160; // metres for beat-rate updates
const gone = 75_000; // ms of silence before someone is let go
const edge = 5_000_000;
const guests = 20; // places kept for friends who were invited
const patience = 5 * 60_000; // before asking again a region that could not answer
// Fewer than a region remembers, so that a batch told twice is known entirely.
const batch = 100;
const pending = 5000;
const maxTilesPerFrame = 255;

interface Player {
  ws: WebSocket;
  slot: number;
  flame: number;
  look: number;
  placed: boolean;
  knot: Knot;
  knotTime: number; // uint32 ms on the room clock
  ti: number;
  tj: number;
  tileKey: number;
  hurrying: boolean;
  seenTiles: Set<number>;
  heard: number;
  kept: number;
  moves: number;
  acts: number;
  refused: number;
  // Compact walk history kept in RAM to leave a quiet echo in this region.
  echoRegion: string;
  echoAt: number;
  echoTrail: { dt: number; k: Knot }[];
}
interface TileBucket {
  i: number;
  j: number;
  key: number;
  players: Set<Player>;
  dirtyNear: Set<Player>;
  dirtyFar: Set<Player>;
}
interface EncodedTile {
  bytes: Uint8Array;
  onlySlot: number; // slot if exactly 1 knot, else -1
}
interface KeptSky {
  t0: number;
  hour0: number;
  set: boolean;
  at: number;
}
interface Kept {
  slot: number;
  flame: number;
  look?: number;
  placed: boolean;
  knot: Knot;
  knotTime: number;
  heard: number;
  land: string;
  copy: number;
  sky: KeptSky;
}
// Something done here that its region has not taken yet.
interface Left {
  land: string;
  copy: number;
  region: string;
  change: Change;
}

const refill = (left: number, most: number, perSecond: number, ms: number) =>
  Math.min(most, left + (ms / 1000) * perSecond);
const clock = (now: number) => now >>> 0;
const tileKey = (i: number, j: number) => ((i & 0xffff) << 16) | (j & 0xffff);
const finite = (v: unknown, n: number): v is number[] =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x));
const blankKnot = (slot: number): Knot => ({
  slot,
  age: 0,
  x: 0,
  z: 0,
  speed: 0,
  heading: 0,
  yaw: 0,
  turn: 0,
  state: 0,
  onGround: true,
  y: null,
});

// Squared distance from point (x, z) to tile (i, j)'s 256 m square.
function tileDistSq(x: number, z: number, i: number, j: number) {
  const x0 = i * tileV2,
    z0 = j * tileV2;
  const dx = x < x0 ? x0 - x : x > x0 + tileV2 ? x - (x0 + tileV2) : 0;
  const dz = z < z0 ? z0 - z : z > z0 + tileV2 ? z - (z0 + tileV2) : 0;
  return dx * dx + dz * dz;
}

// One copy of a land and the travellers walking in it. Speaks Wire v2 with
// 256 m spatial tiles, encode-once tile reuse, and event-driven shared sky.
export class Room extends DurableObject<Bindings> {
  private readonly players = new Map<WebSocket, Player>();
  private readonly slots: (Player | null)[] = new Array(slotsV2).fill(null);
  private readonly grid = new Map<number, TileBucket>();
  private readonly dirtyNearTiles = new Set<TileBucket>();
  private readonly dirtyFarTiles = new Set<TileBucket>();
  private readonly seen = new Map<string, { traces: Traces; at: number }>();
  // The same as is stored, by the same keys, less whatever is on its way.
  private readonly changes = new Map<string, Left>();
  private land: Land | null = null;
  private name = "";
  private copy = 0;
  private nextSlot = 0;
  private skyT0 = 0;
  private skyHour0 = 0;
  private skySet = false;
  private skyAt = 0;
  private hurriers = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private last = 0;
  private ticks = 0;
  private beaconAt = 0;
  private landPeople = 0;
  private landCopies = 1;
  private beaconCells: CellSample[] = [];

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env);
    // Waking from sleep: sockets are still open, so rebuild slots and grid cleanly.
    for (const ws of ctx.getWebSockets()) {
      const k = ws.deserializeAttachment() as Kept | null;
      if (!k || k.slot < 0 || k.slot >= slotsV2 || this.slots[k.slot]) continue;
      const p = this.makePlayer(
        ws,
        k.slot,
        k.flame,
        k.look ?? k.flame,
        k.heard,
        k.placed,
        k.knot,
        k.knotTime,
      );
      this.players.set(ws, p);
      this.slots[k.slot] = p;
      this.nextSlot = (k.slot + 1) % slotsV2;
      this.settle(k.land, k.copy);
      if (p.placed) {
        this.placeInGrid(p, tileOfV2(p.knot.x), tileOfV2(p.knot.z));
        if (p.hurrying) this.hurriers++;
      }
      if (k.sky?.set && k.sky.at > this.skyAt) {
        this.skySet = true;
        this.skyT0 = k.sky.t0;
        this.skyHour0 = k.sky.hour0;
        this.skyAt = k.sky.at;
      }
    }
    for (const [key, left] of ctx.storage.kv.list<Left>({ prefix: "left " })) {
      this.changes.set(key, left);
      this.settle(left.land, left.copy);
    }
  }

  private settle(name: string, copy: number) {
    if (this.land) return;
    this.name = name;
    this.copy = copy;
    this.land = new Land(name);
  }

  private makePlayer(
    ws: WebSocket,
    slot: number,
    flame: number,
    look: number,
    heard: number,
    placed: boolean,
    knot: Knot,
    knotTime: number,
  ): Player {
    return {
      ws,
      slot,
      flame,
      look,
      placed,
      knot,
      knotTime,
      ti: 0,
      tj: 0,
      tileKey: 0,
      hurrying: placed && !!(knot.state & bits.hurry),
      seenTiles: new Set(),
      heard,
      kept: 0,
      moves: 20,
      acts: 8,
      refused: 0,
      echoRegion: "",
      echoAt: 0,
      echoTrail: [],
    };
  }

  private allocSlot(): number {
    for (let n = 0; n < slotsV2; n++) {
      const s = (this.nextSlot + n) % slotsV2;
      if (!this.slots[s]) {
        this.nextSlot = (s + 1) % slotsV2;
        return s;
      }
    }
    return -1;
  }

  private placeInGrid(p: Player, ti: number, tj: number) {
    const key = tileKey(ti, tj);
    if (p.placed && p.tileKey === key && this.grid.get(key)?.players.has(p)) return;
    this.removeFromGrid(p);
    let bucket = this.grid.get(key);
    if (!bucket) {
      bucket = { i: ti, j: tj, key, players: new Set(), dirtyNear: new Set(), dirtyFar: new Set() };
      this.grid.set(key, bucket);
    }
    bucket.players.add(p);
    p.ti = ti;
    p.tj = tj;
    p.tileKey = key;
  }

  private removeFromGrid(p: Player) {
    const old = this.grid.get(p.tileKey);
    if (!old || !old.players.has(p)) return;
    old.players.delete(p);
    old.dirtyNear.delete(p);
    old.dirtyFar.delete(p);
    if (!old.players.size) {
      this.grid.delete(p.tileKey);
      this.dirtyNearTiles.delete(old);
      this.dirtyFarTiles.delete(old);
    }
  }

  async fetch(request: Request) {
    const q = new URL(request.url).searchParams,
      now = Date.now();
    this.settle(q.get("land")!, Number(q.get("copy")));
    this.sweep(now);
    const limit = Math.min(slotsV2, crowd + (q.get("guest") ? guests : 0));
    if (this.players.size >= limit) return new Response("Full", { status: 503 });
    const slot = this.allocSlot();
    if (slot < 0) return new Response("Full", { status: 503 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    const flame = Number(q.get("flame")),
      look = Number(q.get("look") ?? flame),
      tNow = clock(now);
    // Advance sky anchor before population changes if anybody is hurrying.
    if (this.skySet && this.hurriers > 0) this.anchorSky(now);
    const flames: Record<number, number> = {},
      looks: Record<number, number> = {};
    for (const o of this.players.values()) {
      flames[o.slot] = o.flame;
      looks[o.slot] = o.look;
    }
    const p = this.makePlayer(ours, slot, flame, look, now, false, blankKnot(slot), tNow);
    this.players.set(ours, p);
    this.slots[slot] = p;
    this.keep(ours, p, now);
    const people = this.players.size;
    this.say(ours, {
      t: "hi",
      slot,
      copy: this.copy,
      people,
      time: tNow,
      sky: this.skySet ? this.skyEvent(now) : null,
      flames,
      looks,
    });
    this.tell({ t: "came", slot, flame, look, people }, ours);
    if (this.skySet && this.hurriers > 0) this.tell(this.skyEvent(now), ours);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    const p = this.players.get(ws);
    if (!p) return ws.close(1008, "Unknown");
    const now = Date.now(),
      gap = now - p.heard;
    p.heard = now;
    p.moves = refill(p.moves, 20, 8, gap);
    p.acts = refill(p.acts, 8, 0.7, gap);
    p.refused = Math.max(0, p.refused - gap / 1000);
    if (typeof message === "string") {
      if (p.acts < 1 || message.length > 500) return this.refuse(ws, p);
      p.acts--;
      return this.act(ws, p, message, now);
    }
    if (p.moves < 1 || message.byteLength < headerSizeV2 + tileSizeV2 + 10 || message.byteLength > 40)
      return this.refuse(ws, p);
    p.moves--;
    const frame = unpackFrameV2(new DataView(message));
    if (!frame || frame.kind !== framesV2.step || frame.tiles.length !== 1 || frame.tiles[0].knots.length !== 1)
      return this.refuse(ws, p);
    const k = frame.tiles[0].knots[0];
    if (
      ![k.x, k.z, k.speed, k.heading, k.yaw, k.turn].every(Number.isFinite) ||
      Math.abs(k.x) > edge ||
      Math.abs(k.z) > edge ||
      (k.y !== null && (!Number.isFinite(k.y) || Math.abs(k.y) > 2000))
    )
      return this.refuse(ws, p);
    const tNow = clock(now),
      wasPlaced = p.placed,
      jumped = !wasPlaced || Math.hypot(k.x - p.knot.x, k.z - p.knot.z) > 150;
    const knot: Knot = { ...k, slot: p.slot, age: 0 };
    const kTime = (tNow - Math.min(oldestV2, Math.max(0, k.age))) >>> 0;
    p.knot = knot;
    p.knotTime = kTime;
    p.placed = true;
    const ti = tileOfV2(knot.x),
      tj = tileOfV2(knot.z);
    if (jumped) p.seenTiles.clear();
    this.placeInGrid(p, ti, tj);
    const bucket = this.grid.get(p.tileKey)!;
    bucket.dirtyNear.add(p);
    bucket.dirtyFar.add(p);
    this.dirtyNearTiles.add(bucket);
    this.dirtyFarTiles.add(bucket);
    const hurrying = !!(knot.state & bits.hurry);
    if (hurrying !== p.hurrying) {
      if (this.skySet) this.anchorSky(now);
      p.hurrying = hurrying;
      this.hurriers += hurrying ? 1 : -1;
      if (this.skySet) this.tell(this.skyEvent(now));
    }
    if (!wasPlaced || now - p.kept > 5000) this.keep(ws, p, now);
    this.sampleEcho(p, now);
    if (this.players.size > 1) this.wind(Math.max(0, this.last + beat - now));
    else if (this.landCopies > 1 || copyOf(this.copy).copy > 0) this.wind(Math.max(0, this.last + beat - now));
  }

  private sampleEcho(p: Player, now: number) {
    const r = regionOf(p.knot.x, p.knot.z);
    if (p.echoRegion && p.echoRegion !== r) this.flushEcho(p);
    p.echoRegion = r;
    if (p.echoAt && now - p.echoAt < echoStepMs) return;
    if (p.echoTrail.length >= 24) this.flushEcho(p);
    const dt = p.echoAt ? Math.min(5000, now - p.echoAt) : 0;
    p.echoAt = now;
    p.echoTrail.push({ dt, k: { ...p.knot, slot: 0, age: 0 } });
  }

  private flushEcho(p: Player) {
    const list = p.echoTrail,
      r = p.echoRegion;
    p.echoTrail = [];
    p.echoAt = 0;
    if (!r || list.length < 5) return;
    const first = list[0].k,
      last = list[list.length - 1].k;
    if (Math.hypot(last.x - first.x, last.z - first.z) < 18) return;
    const trail: EchoTrail = { flame: p.flame, knots: list };
    this.ctx.waitUntil(
      this.env.REGIONS.getByName(`${this.name}@${r}`)
        .recordEcho(trail)
        .catch(() => {}),
    );
  }

  private refuse(ws: WebSocket, p: Player) {
    if (++p.refused < 60) return;
    ws.close(1008, "Too much");
    this.drop(ws);
  }

  // ---- event-driven shared sky

  private skyRate() {
    if (!this.hurriers) return hourRateV2;
    return hourRateV2 * (1 + hurryBoostV2 * (this.hurriers / Math.max(1, this.players.size)));
  }

  private hourNow(now: number) {
    if (!this.skySet) return 0;
    const elapsed = Math.max(0, sinceV2(this.skyT0, clock(now)));
    return (((this.skyHour0 + elapsed * this.skyRate()) % 24) + 24) % 24;
  }

  private anchorSky(now: number) {
    this.skyHour0 = this.hourNow(now);
    this.skyT0 = clock(now);
    this.skyAt = now;
  }

  private skyEvent(now: number): SkyEvent {
    const t0 = clock(now);
    return { t: "sky", t0, hour0: this.hourNow(now), rate: this.skyRate(), hurriers: this.hurriers };
  }

  // ---- what travellers do

  private async act(ws: WebSocket, p: Player, text: string, now: number) {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text);
    } catch {
      return this.refuse(ws, p);
    }
    if (!m || typeof m !== "object") return this.refuse(ws, p);
    if (m.t === "hour") {
      const h = m.hour;
      if (typeof h !== "number" || !Number.isFinite(h)) return this.refuse(ws, p);
      if (!this.skySet) {
        this.skySet = true;
        this.skyHour0 = ((h % 24) + 24) % 24;
        this.skyT0 = clock(now);
        this.skyAt = now;
        this.keep(ws, p, now);
        if (this.players.size > 1) this.tell(this.skyEvent(now));
      }
      return;
    }
    if (!p.placed) return this.refuse(ws, p);
    if (m.t === "hail") return this.near(p, { t: "hail", slot: p.slot, t0: clock(now) }, view, ws);
    if (m.t === "say") {
      if (typeof m.text !== "string") return this.refuse(ws, p);
      const cleanText = m.text.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
      if (!cleanText) return;
      // Anonymous proximity whisper: no slot, no identity, never persisted, 30 m radius only.
      return this.near(p, { t: "say", text: cleanText }, 30, ws);
    }
    if (m.t === "rift") {
      if (
        (m.kind !== "hit" && m.kind !== "seal") ||
        typeof m.id !== "string" ||
        m.id.length === 0 ||
        m.id.length > 48 ||
        typeof m.amount !== "number" ||
        !Number.isFinite(m.amount) ||
        m.amount <= 0 ||
        m.amount > 150
      )
        return this.refuse(ws, p);
      return this.near(p, { t: "rift", kind: m.kind, id: m.id, amount: m.amount }, 240, ws);
    }
    if (m.t === "flame") {
      const { from, to, curl, duration } = m;
      if (
        !finite(from, 3) ||
        !finite(to, 3) ||
        (curl !== 1 && curl !== -1) ||
        typeof duration !== "number" ||
        !Number.isFinite(duration) ||
        duration < 100 ||
        duration > 5000 ||
        Math.hypot(from[0] - p.knot.x, from[2] - p.knot.z) > 60 ||
        Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) > 220
      )
        return this.refuse(ws, p);
      const ev: FlameEvent = {
        t: "flame",
        slot: p.slot,
        t0: clock(now),
        from: [from[0], from[1], from[2]],
        to: [to[0], to[1], to[2]],
        curl,
        duration,
      };
      return this.near(p, ev, view, ws);
    }
    if (m.t === "all") return this.sendAll(ws, p, now);
    if (m.t === "look") {
      if (typeof m.r !== "string" || !/^-?\d{1,5},-?\d{1,5}$/.test(m.r)) return this.refuse(ws, p);
      try {
        const traces = await this.region(m.r, now);
        // On quiet lands, also return up to 2 recent asynchronous echoes stored in Region SQLite.
        let echoes: EchoTrail[] | undefined;
        if (this.players.size <= 3) {
          const raw = await this.env.REGIONS.getByName(`${this.name}@${m.r}`)
            .readEchoes()
            .catch(() => [] as EchoTrail[]);
          if (raw.length) echoes = raw.slice(-2);
        }
        this.say(ws, { t: "region", r: m.r, traces, ...(echoes && { echoes }) });
      } catch (e) {
        console.warn("region did not answer", String(e));
      }
      return;
    }
    const c = check(this.land!, p.knot.x, p.knot.z, m, p.flame);
    if (!c) return this.refuse(ws, p);
    const region = regionOfChange(c),
      known = this.seen.get(region);
    if (known) leave(known.traces, c, Math.floor(now / 1000));
    this.near(p, { ...c, slot: p.slot }, view + 300, ws);
    await this.hold(region, c, now);
  }

  private async region(key: string, now: number) {
    const known = this.seen.get(key);
    if (known && now - known.at < 5 * 60_000) return known.traces;
    const traces = (await this.env.REGIONS.getByName(`${this.name}@${key}`).read(this.name, key)) as Traces;
    for (const { region, change } of this.changes.values())
      if (region === key) leave(traces, change, Math.floor(now / 1000));
    this.seen.delete(key);
    this.seen.set(key, { traces, at: now });
    if (this.seen.size > 60) this.seen.delete(this.seen.keys().next().value!);
    return traces;
  }

  // ---- handing on what was left (alarm-driven so idle rooms sleep)

  private get pace() {
    return 2000 + Math.min(copyOf(this.copy).copy, 90) * 1000;
  }
  private async hold(region: string, change: Change, now: number) {
    if (this.changes.size >= pending) return console.warn("traces lost", region);
    const op = crypto.randomUUID(),
      key = `left ${now} ${op}`,
      left: Left = { land: this.name, copy: this.copy, region, change: { ...change, op } };
    this.changes.set(key, left);
    this.ctx.storage.kv.put(key, left);
    await this.arm(this.pace);
  }
  private async arm(wait: number) {
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + wait);
  }
  async alarm() {
    const batches = new Map<string, [string, Left][]>();
    for (const entry of this.changes) {
      const { region } = entry[1],
        list = batches.get(region);
      if (!list) batches.set(region, [entry]);
      else if (list.length < batch) list.push(entry);
    }
    const taken = await Promise.all([...batches].map(([region, list]) => this.handOn(region, list)));
    if (this.changes.size) await this.arm(taken.every(Boolean) ? this.pace : patience);
  }
  private async handOn(region: string, list: [string, Left][]) {
    for (const [key] of list) this.changes.delete(key);
    const taken = await this.env.REGIONS.getByName(`${this.name}@${region}`)
      .add(
        this.name,
        region,
        list.map(([, { change }]) => change),
      )
      .catch((e: unknown) => {
        console.warn("region did not answer", region, String(e));
        return false;
      });
    for (const [key, left] of list)
      if (taken) this.ctx.storage.kv.delete(key);
      else this.changes.set(key, left);
    return taken;
  }

  // ---- encode-once spatial tile broadcasting

  private rebase(p: Player, tNow: number): Knot {
    const elapsed = Math.max(0, sinceV2(p.knotTime, tNow));
    if (elapsed <= oldestV2) return { ...p.knot, age: elapsed };
    const sec = elapsed / 1000,
      ahead = predictKnotV2(p.knot, sec),
      stopped = sec >= reachV2;
    p.knot = {
      ...p.knot,
      age: 0,
      x: ahead.x,
      z: ahead.z,
      heading: ahead.heading,
      yaw: ahead.yaw,
      speed: stopped ? 0 : p.knot.speed,
      turn: stopped ? 0 : p.knot.turn,
    };
    p.knotTime = tNow;
    const ti = tileOfV2(p.knot.x),
      tj = tileOfV2(p.knot.z);
    if (ti !== p.ti || tj !== p.tj) this.placeInGrid(p, ti, tj);
    return p.knot;
  }

  private encodeBucket(i: number, j: number, list: Iterable<Player>, tNow: number): EncodedTile | null {
    const knots: Knot[] = [];
    let size = tileSizeV2;
    for (const o of list) {
      if (!o.placed) continue;
      const k = this.rebase(o, tNow);
      // Rebase may have stepped this player across a tile border.
      if (o.ti !== i || o.tj !== j) continue;
      knots.push(k);
      size += knotSizeOfV2(k);
    }
    if (!knots.length) return null;
    const bytes = new Uint8Array(size),
      d = new DataView(bytes.buffer);
    writeTileV2(d, 0, i, j, knots.length);
    let o = tileSizeV2;
    for (const k of knots) o += packKnotV2(d, o, k, i, j);
    return { bytes, onlySlot: knots.length === 1 ? knots[0].slot : -1 };
  }

  private sendChunks(ws: WebSocket, kind: number, chunks: EncodedTile[], tNow: number) {
    for (let start = 0; start < chunks.length; start += maxTilesPerFrame) {
      const slice = chunks.slice(start, start + maxTilesPerFrame);
      let size = headerSizeV2;
      for (const c of slice) size += c.bytes.byteLength;
      const bytes = new Uint8Array(size);
      writeHeaderV2(new DataView(bytes.buffer), {
        kind,
        tiles: slice.length,
        people: this.players.size,
        time: tNow,
      });
      let o = headerSizeV2;
      for (const c of slice) {
        bytes.set(c.bytes, o);
        o += c.bytes.byteLength;
      }
      this.send(ws, bytes);
    }
  }

  private sendAll(ws: WebSocket, p: Player, now: number) {
    const tNow = clock(now),
      chunks: EncodedTile[] = [];
    for (const o of this.players.values()) if (o.placed) this.rebase(o, tNow);
    for (const bucket of [...this.grid.values()]) {
      const enc = this.encodeBucket(bucket.i, bucket.j, bucket.players, tNow);
      if (enc && enc.onlySlot !== p.slot) chunks.push(enc);
    }
    if (!chunks.length) {
      const empty = new Uint8Array(headerSizeV2);
      writeHeaderV2(new DataView(empty.buffer), {
        kind: framesV2.far,
        tiles: 0,
        people: this.players.size,
        time: tNow,
      });
      this.send(ws, empty);
      return;
    }
    this.sendChunks(ws, framesV2.far, chunks, tNow);
  }

  private wind(wait: number) {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      const now = Date.now();
      this.last = now;
      this.sweep(now);
      this.flush(now);
    }, wait);
  }

  private flush(now: number) {
    const tNow = clock(now),
      farTick = ++this.ticks % farEvery === 0,
      nearSq = nearReach * nearReach,
      viewSq = view * view;
    const nearCache = new Map<number, EncodedTile | null>(),
      farCache = new Map<number, EncodedTile | null>(),
      fullCache = new Map<number, EncodedTile | null>();

    const nearChunk = (b: TileBucket) => {
      let c = nearCache.get(b.key);
      if (c === undefined) {
        c = b.dirtyNear.size ? this.encodeBucket(b.i, b.j, b.dirtyNear, tNow) : null;
        nearCache.set(b.key, c);
      }
      return c;
    };
    const farChunk = (b: TileBucket) => {
      let c = farCache.get(b.key);
      if (c === undefined) {
        c = b.dirtyFar.size ? this.encodeBucket(b.i, b.j, b.dirtyFar, tNow) : null;
        farCache.set(b.key, c);
      }
      return c;
    };
    const fullChunk = (b: TileBucket) => {
      let c = fullCache.get(b.key);
      if (c === undefined) {
        c = this.encodeBucket(b.i, b.j, b.players, tNow);
        fullCache.set(b.key, c);
      }
      return c;
    };

    for (const o of this.players.values()) if (o.placed) this.rebase(o, tNow);
    const buckets = [...this.grid.values()];
    let pendingFar = false;

    for (const p of [...this.players.values()]) {
      if (!p.placed) continue;
      const chunks: EncodedTile[] = [],
        nextSeen = new Set<number>(),
        px = p.knot.x,
        pz = p.knot.z;
      for (const b of buckets) {
        const dSq = tileDistSq(px, pz, b.i, b.j);
        if (dSq >= viewSq) continue;
        nextSeen.add(b.key);
        const entered = !p.seenTiles.has(b.key);
        let chunk: EncodedTile | null = null;
        if (entered) chunk = fullChunk(b);
        else if (dSq <= nearSq) chunk = nearChunk(b);
        else if (farTick) chunk = farChunk(b);
        else if (b.dirtyFar.size && (b.dirtyFar.size > 1 || !b.dirtyFar.has(p))) pendingFar = true;
        if (chunk && chunk.onlySlot !== p.slot) chunks.push(chunk);
      }
      p.seenTiles = nextSeen;
      if (chunks.length) this.sendChunks(p.ws, framesV2.near, chunks, tNow);
    }

    for (const b of this.dirtyNearTiles) b.dirtyNear.clear();
    this.dirtyNearTiles.clear();
    if (this.ticks % fieldEvery === 0) this.sendFields(now, tNow);
    if (farTick) {
      for (const b of this.dirtyFarTiles) b.dirtyFar.clear();
      this.dirtyFarTiles.clear();
    } else if (pendingFar && this.players.size > 1) {
      // Only keep ticking if somebody actually has a far watcher waiting for the 1 s flush.
      this.wind(beat);
    } else if (!pendingFar) {
      for (const b of this.dirtyFarTiles) b.dirtyFar.clear();
      this.dirtyFarTiles.clear();
    }
  }

  private collectLocalCells(): CellSample[] {
    const map = new Map<string, { x: number; z: number; count: number; flame: number; mixed: boolean }>();
    for (const p of this.players.values()) {
      if (!p.placed) continue;
      const cx = Math.floor(p.knot.x / fieldCellMetresV2),
        cz = Math.floor(p.knot.z / fieldCellMetresV2),
        key = `${cx},${cz}`,
        known = map.get(key);
      if (!known) map.set(key, { x: cx, z: cz, count: 1, flame: p.flame, mixed: false });
      else {
        if (known.flame !== p.flame) known.mixed = true;
        known.count++;
      }
    }
    const out: CellSample[] = [];
    for (const c of map.values()) out.push([c.x, c.z, c.count, c.mixed ? 6 : c.flame]);
    return out;
  }

  private sendFields(now: number, tNow: number) {
    const local = this.collectLocalCells();
    const shouldBeacon =
      this.env.BEACONS &&
      now - this.beaconAt >= beaconGap &&
      (copyOf(this.copy).copy > 0 || this.landCopies > 1 || this.players.size >= 2);
    if (shouldBeacon) {
      this.beaconAt = now;
      this.ctx.waitUntil(
        this.env.BEACONS.getByName(this.name)
          .report(this.copy, this.players.size, local)
          .then((res) => {
            this.landPeople = res.landPeople;
            this.landCopies = res.copies;
            this.beaconCells = res.cells;
          })
          .catch(() => {}),
      );
    }
    // Use merged cross-copy cells when Beacon has multiple copies; otherwise local cells only if wide.
    const source = this.landCopies > 1 && this.beaconCells.length ? this.beaconCells : local;
    const totalPeople = Math.max(this.players.size, this.landPeople);
    if (!source.length || (this.landCopies <= 1 && this.players.size <= 4)) return;

    // Group recipients by 512 m quantized field origin so nearby players share one packed binary frame.
    const cache = new Map<string, Uint8Array>();
    for (const p of [...this.players.values()]) {
      if (!p.placed) continue;
      const ox = Math.floor(p.knot.x / 512) * 4 - 16,
        oz = Math.floor(p.knot.z / 512) * 4 - 16,
        key = `${ox},${oz}`;
      let bytes = cache.get(key);
      if (!bytes) {
        const grid = new Uint8Array(fieldCellsV2);
        let lit = 0;
        for (const [cx, cz, count, flame] of source) {
          const rx = cx - ox,
            rz = cz - oz;
          if (rx < 0 || rx >= fieldSideV2 || rz < 0 || rz >= fieldSideV2) continue;
          grid[rz * fieldSideV2 + rx] = packEmberCellV2(count, flame);
          lit++;
        }
        if (!lit) continue;
        const d = packFieldFrameV2({ people: totalPeople, time: tNow, originX: ox, originZ: oz, cells: grid });
        bytes = new Uint8Array(d.buffer);
        cache.set(key, bytes);
      }
      this.send(p.ws, bytes);
    }
  }

  private send(ws: WebSocket, data: string | Uint8Array) {
    try {
      ws.send(data);
    } catch {
      this.drop(ws);
    }
  }
  private say(ws: WebSocket, m: Down) {
    this.send(ws, JSON.stringify(m));
  }
  private tell(m: Down, except?: WebSocket) {
    const text = JSON.stringify(m);
    for (const ws of [...this.players.keys()]) if (ws !== except) this.send(ws, text);
  }
  private near(p: Player, m: Down, reach: number, except: WebSocket) {
    const text = JSON.stringify(m),
      rSq = reach * reach,
      px = p.knot.x,
      pz = p.knot.z;
    for (const b of this.grid.values()) {
      if (tileDistSq(px, pz, b.i, b.j) >= rSq) continue;
      for (const o of [...b.players]) {
        if (o.ws === except || !o.placed) continue;
        const dx = o.knot.x - px,
          dz = o.knot.z - pz;
        if (dx * dx + dz * dz < rSq) this.send(o.ws, text);
      }
    }
  }

  // ---- coming and going

  private keep(ws: WebSocket, p: Player, now: number) {
    p.kept = now;
    const k: Kept = {
      slot: p.slot,
      flame: p.flame,
      look: p.look,
      placed: p.placed,
      knot: p.knot,
      knotTime: p.knotTime,
      heard: p.heard,
      land: this.name,
      copy: this.copy,
      sky: { t0: this.skyT0, hour0: this.skyHour0, set: this.skySet, at: this.skyAt },
    };
    ws.serializeAttachment(k);
  }
  private sweep(now: number) {
    for (const [ws, p] of [...this.players])
      if (now - p.heard > gone) {
        ws.close(1001, "Quiet too long");
        this.drop(ws);
      }
  }
  private drop(ws: WebSocket) {
    const p = this.players.get(ws);
    if (!p) return;
    if (p.placed) this.flushEcho(p);
    const now = Date.now(),
      hadHurry = this.hurriers > 0;
    if (this.skySet && hadHurry) this.anchorSky(now);
    this.players.delete(ws);
    if (this.slots[p.slot] === p) this.slots[p.slot] = null;
    this.removeFromGrid(p);
    if (p.hurrying) this.hurriers = Math.max(0, this.hurriers - 1);
    const people = this.players.size;
    if (!people) {
      this.skySet = false;
      this.hurriers = 0;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (this.env.BEACONS && (this.landCopies > 1 || copyOf(this.copy).copy > 0)) {
        this.ctx.waitUntil(
          this.env.BEACONS.getByName(this.name)
            .report(this.copy, 0, [])
            .catch(() => {}),
        );
      }
    }
    this.tell({ t: "gone", slot: p.slot, people });
    if (people && this.skySet && hadHurry) this.tell(this.skyEvent(now));
  }
  webSocketClose(ws: WebSocket) {
    this.drop(ws);
  }
  webSocketError(ws: WebSocket) {
    this.drop(ws);
  }
}
