import { DurableObject } from "cloudflare:workers";
import { Land } from "../src/experiences/emberwold/land";
import { check, leave, regionOfChange, type Change, type Traces } from "../src/experiences/emberwold/traces";
import {
  bits,
  crowd,
  frames,
  headerSize,
  hoursBetween,
  readHeader,
  readTraveller,
  recordSize,
  view,
  writeHeader,
  type Down,
  type Traveller,
} from "../src/experiences/emberwold/wire";
import type { Bindings } from "./worker";

const beat = 200; // ms between frames sent out
const gone = 75_000; // ms of silence before someone is let go
const hourRate = 24 / (16 * 60_000);
const hurryRate = 13 / 1000; // hours a millisecond, when everybody hurries
const edge = 5_000_000;
const guests = 20; // places kept for friends who were invited

interface Player {
  id: number;
  flame: number;
  at: Traveller;
  // Their latest 24 bytes, ready to pass on, and the order they arrived in.
  record: Uint8Array;
  order: number;
  told: number;
  heard: number;
  kept: number;
  moves: number;
  acts: number;
  refused: number;
}
interface Kept {
  id: number;
  flame: number;
  record: number[];
  heard: number;
  hour: number;
  hourAt: number;
  land: string;
  copy: number;
}
const refill = (left: number, most: number, perSecond: number, ms: number) =>
  Math.min(most, left + (ms / 1000) * perSecond);

// One copy of a land and the travellers walking in it. It sleeps for free
// whenever nobody is near anybody else.
export class Room extends DurableObject<Bindings> {
  private readonly players = new Map<WebSocket, Player>();
  private readonly seen = new Map<string, { traces: Traces; at: number }>();
  private readonly changes = new Map<string, Change[]>();
  private land: Land | null = null;
  private name = "";
  private copy = 0;
  private order = 1;
  private nextId = 1;
  private hour = 0;
  private hourAt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sending = false;
  private turning = false;
  private due = 0;
  private last = 0;
  private handed = 0;

  constructor(ctx: DurableObjectState, env: Bindings) {
    super(ctx, env);
    // Waking from sleep: the sockets are still open, so pick up where we were.
    for (const ws of ctx.getWebSockets()) {
      const k = ws.deserializeAttachment() as Kept | null;
      if (!k) continue;
      const record = Uint8Array.from(k.record);
      this.players.set(ws, this.player(k.id, k.flame, record, k.heard));
      this.nextId = Math.max(this.nextId, k.id + 1);
      this.settle(k.land, k.copy);
      if (k.hourAt > this.hourAt) [this.hour, this.hourAt] = [k.hour, k.hourAt];
    }
  }
  private settle(name: string, copy: number) {
    if (this.land) return;
    this.name = name;
    this.copy = copy;
    this.land = new Land(name);
  }
  private player(id: number, flame: number, record: Uint8Array, heard: number): Player {
    return {
      id,
      flame,
      record,
      at: readTraveller(new DataView(record.buffer, record.byteOffset), 0),
      order: this.order++,
      told: 0,
      heard,
      kept: 0,
      moves: 20,
      acts: 8,
      refused: 0,
    };
  }

  async fetch(request: Request) {
    const q = new URL(request.url).searchParams,
      now = Date.now();
    this.settle(q.get("land")!, Number(q.get("copy")));
    this.sweep(now);
    if (this.players.size >= crowd + (q.get("guest") ? guests : 0))
      return new Response("Full", { status: 503 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    const id = this.nextId;
    this.nextId = (this.nextId % 65535) + 1;
    // Nobody can see them until they have said where they are.
    const record = new Uint8Array(recordSize),
      p = this.player(id, Number(q.get("flame")), record, now);
    p.order = 0;
    const alone = !this.players.size;
    this.players.set(ours, p);
    this.keep(ours, p, now);
    const people = this.players.size;
    // The first to arrive brings their own hour with them.
    this.say(ours, { t: "hi", id, copy: this.copy, people, hour: alone ? null : this.hourNow(now) });
    this.tell({ t: "came", id, people }, ours);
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
      if (p.acts < 1 || message.length > 400) return this.refuse(ws, p);
      p.acts--;
      return this.act(ws, p, message, now);
    }
    if (p.moves < 1 || message.byteLength !== headerSize + recordSize) return this.refuse(ws, p);
    p.moves--;
    const d = new DataView(message),
      head = readHeader(d),
      t = readTraveller(d, headerSize);
    if (
      ![t.x, t.y, t.z].every(Number.isFinite) ||
      Math.abs(t.x) > edge ||
      Math.abs(t.z) > edge ||
      Math.abs(t.y) > 2000
    )
      return this.refuse(ws, p);
    // Someone who has jumped sees everybody at the other end straight away.
    if (!p.order || Math.hypot(t.x - p.at.x, t.z - p.at.z) > 150) p.told = 0;
    if ((t.state | p.at.state) & bits.hurry) this.turning = true;
    d.setUint16(headerSize, p.id, true);
    d.setUint8(headerSize + 2, p.flame);
    p.record = new Uint8Array(message, headerSize);
    p.at = { ...t, id: p.id, flame: p.flame };
    p.order = this.order++;
    this.turnSky(p, head.hour, gap, now);
    if (now - p.kept > 5000) this.keep(ws, p, now);
    if (this.players.size > 1) {
      this.sending = true;
      this.wind(Math.max(0, this.last + beat - now));
    }
  }
  private refuse(ws: WebSocket, p: Player) {
    if (++p.refused < 60) return;
    ws.close(1008, "Too much");
    this.drop(ws);
  }

  // ---- the sky everybody shares

  private hourNow(now: number) {
    return (this.hour + (now - this.hourAt) * hourRate) % 24;
  }
  private get hurriers() {
    let n = 0;
    for (const p of this.players.values()) if (p.order && p.at.state & bits.hurry) n++;
    return n;
  }
  // The sky turns as fast as the share of travellers asking it to. One person
  // among many can only nudge it, and all of them together can fetch the dawn.
  private turnSky(p: Player, hour: number, gap: number, now: number) {
    if (!Number.isFinite(hour)) return;
    let next = hour;
    if (this.players.size > 1) {
      if (!(p.at.state & bits.hurry)) return;
      const shared = this.hourNow(now),
        ahead = hoursBetween(shared, hour);
      if (ahead < 0) return;
      // Whoever gets ahead of the sky is followed, but only as fast as it may turn.
      const share = this.hurriers / this.players.size;
      next = shared + Math.min(ahead, hurryRate * Math.min(gap, 1500) * share + 0.3);
    }
    this.hour = ((next % 24) + 24) % 24;
    this.hourAt = now;
  }

  // ---- what travellers do

  private async act(ws: WebSocket, p: Player, text: string, now: number) {
    let m: Record<string, unknown>;
    try {
      m = JSON.parse(text);
    } catch {
      return this.refuse(ws, p);
    }
    if (!m || typeof m !== "object" || !p.order) return this.refuse(ws, p);
    if (m.t === "hail") return this.near(p, { t: "hail", id: p.id }, view, ws);
    if (m.t === "all") return ws.send(this.frame(frames.all, [...this.players.values()], p));
    if (m.t === "look") {
      if (typeof m.r !== "string" || !/^-?\d{1,5},-?\d{1,5}$/.test(m.r)) return this.refuse(ws, p);
      try {
        this.say(ws, { t: "region", r: m.r, traces: await this.region(m.r, now) });
      } catch (e) {
        console.warn("region did not answer", String(e));
      }
      return;
    }
    const c = check(this.land!, p.at.x, p.at.z, m, p.flame);
    if (!c) return this.refuse(ws, p);
    const region = regionOfChange(c),
      known = this.seen.get(region);
    if (known) leave(known.traces, c, Math.floor(now / 1000));
    const list = this.changes.get(region);
    if (list) list.push(c);
    else this.changes.set(region, [c]);
    this.near(p, { ...c, id: p.id }, view + 300, ws);
    this.wind(this.pace);
  }
  private async region(key: string, now: number) {
    const known = this.seen.get(key);
    if (known && now - known.at < 5 * 60_000) return known.traces;
    const traces = (await this.env.REGIONS.getByName(`${this.name}@${key}`).read(this.name, key)) as Traces;
    // Keep what was done here and has not been handed on yet.
    for (const c of this.changes.get(key) ?? []) leave(traces, c, Math.floor(now / 1000));
    this.seen.delete(key);
    this.seen.set(key, { traces, at: now });
    if (this.seen.size > 60) this.seen.delete(this.seen.keys().next().value!);
    return traces;
  }

  // ---- sending

  // Busy lands have many copies. The further out a copy is, the longer it
  // gathers changes, so that together they never crowd the region.
  private get pace() {
    return 2000 + Math.min(this.copy, 90) * 1000;
  }
  private wind(wait: number) {
    const when = Date.now() + wait;
    if (this.timer !== null) {
      if (when >= this.due) return;
      clearTimeout(this.timer);
    }
    this.due = when;
    this.timer = setTimeout(() => this.tick(), wait);
  }
  private tick() {
    this.timer = null;
    const now = Date.now();
    if (this.sending) {
      this.sending = false;
      this.last = now;
      this.sweep(now);
      this.flush();
    }
    if (!this.changes.size) return;
    if (now - this.handed >= this.pace) {
      this.handed = now;
      this.ctx.waitUntil(this.handOn());
    } else this.wind(this.handed + this.pace - now);
  }
  private async handOn() {
    const all = [...this.changes];
    this.changes.clear();
    await Promise.all(
      all.map(([key, changes]) =>
        this.env.REGIONS.getByName(`${this.name}@${key}`)
          .add(this.name, key, changes)
          .catch((e: unknown) => console.warn("traces lost", key, String(e))),
      ),
    );
  }
  private flush() {
    const all = [...this.players].filter(([, p]) => p.order);
    for (const [ws, p] of all) {
      const news: Player[] = [];
      for (const [, o] of all)
        if (o !== p && o.order > p.told && Math.hypot(o.at.x - p.at.x, o.at.z - p.at.z) < view) news.push(o);
      p.told = this.order;
      // While the sky turns, everybody in the land needs to hear how far.
      if (news.length || this.turning) this.send(ws, this.frame(frames.near, news, p));
    }
    this.order++;
    this.turning = false;
  }
  private frame(kind: number, list: Player[], to: Player) {
    const shown = list.filter((o) => o !== to && o.order),
      bytes = new Uint8Array(headerSize + shown.length * recordSize);
    writeHeader(new DataView(bytes.buffer), {
      kind,
      hurriers: this.hurriers,
      people: this.players.size,
      hour: this.hourNow(Date.now()),
    });
    shown.forEach((o, i) => bytes.set(o.record, headerSize + i * recordSize));
    return bytes;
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
    const text = JSON.stringify(m);
    for (const [ws, o] of [...this.players])
      if (ws !== except && o.order && Math.hypot(o.at.x - p.at.x, o.at.z - p.at.z) < reach)
        this.send(ws, text);
  }

  // ---- coming and going

  private keep(ws: WebSocket, p: Player, now: number) {
    p.kept = now;
    const k: Kept = {
      id: p.id,
      flame: p.flame,
      record: [...p.record],
      heard: p.heard,
      hour: this.hour,
      hourAt: this.hourAt,
      land: this.name,
      copy: this.copy,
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
    this.players.delete(ws);
    this.tell({ t: "gone", id: p.id, people: this.players.size });
  }
  webSocketClose(ws: WebSocket) {
    this.drop(ws);
  }
  webSocketError(ws: WebSocket) {
    this.drop(ws);
  }
}
