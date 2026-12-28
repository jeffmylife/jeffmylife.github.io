import { Color } from "three";
import type { FireShow } from "./fire";
import type { Flora } from "./flora";
import type { Ground, Hit } from "./ground";
import type { Land } from "./land";
import type { V } from "./masonry";
import { clamp, ease, mix, smooth } from "./noise";
import type { Place, Places } from "./places";
import type { Player } from "./player";
import type { Span } from "./roots";

export type Stage = "held" | "out" | "resting" | "waking" | "returning";
const live = new Color(0.32, 1, 0.68);
const gold = new Color(1, 0.62, 0.2);
const speed = 27;

// The torch's flame. It leaves your hand, does the work, and comes home.
export class Magic {
  stage: Stage = "held";
  x = 0;
  y = 0;
  z = 0;
  // How much flame is still on the torch, and how much of it is awake.
  torch = 1;
  charm = 0;
  strength = 0;
  readonly trail: { x: number; y: number; z: number; age: number }[] = [];
  private t = 0;
  private long = 1;
  private from: V = [0, 0, 0];
  private to: V = [0, 0, 0];
  private hit: Hit | null = null;
  private heart: Place | null = null;
  private curl = 1;
  private side: V = [1, 0, 0];
  private grew = false;
  // Riding the flame to where it rests.
  ride: { from: V; to: V; t: number; long: number } | null = null;
  rush = 0;

  onThrow: (flight: { from: V; to: V; curl: 1 | -1; duration: number }) => void = () => {};
  onLand: (x: number, z: number) => void = () => {};
  onWake: (p: Place) => void = () => {};
  onRide: () => void = () => {};
  onArrive: () => void = () => {};
  // What grew, and where: a middle, or two ends.
  onGrow: (kind: "roots" | "flowers", at: number[]) => void = () => {};
  onHome: () => void = () => {};

  constructor(
    private readonly land: Land,
    private readonly ground: Ground,
    private readonly places: Places,
    private readonly flora: Flora,
    private readonly player: Player,
    private readonly build: (span: Span) => boolean,
    private readonly woken: () => number,
    // How many others are standing close by.
    private readonly friends: () => number,
  ) {}

  get reach() {
    // Flames reach further together.
    return 27 + 6 * Math.min(this.woken(), 13) + 6 * Math.min(this.friends(), 3);
  }

  // Where the flame would go, leaning a little towards anything asleep.
  aim(eye: V, dir: V, wide: number): { hit: Hit; heart: Place | null } {
    const hit = this.ground.ray(...eye, ...dir, this.reach);
    let best = wide,
      heart: Place | null = null;
    for (const p of this.places.list.values()) {
      if (p.awake || !p.ready) continue;
      const dx = p.heart.x - eye[0],
        dy = p.heart.y + 0.2 - eye[1],
        dz = p.heart.z - eye[2],
        d = Math.hypot(dx, dy, dz);
      if (d > this.reach + 8) continue;
      const off = Math.acos(clamp((dx * dir[0] + dy * dir[1] + dz * dir[2]) / d, -1, 1));
      if (off > best + (1.1 / Math.max(d, 1.5)) * 0.4) continue;
      if (d > 3 && this.ground.ray(...eye, dx / d, dy / d, dz / d, d).distance < d - 1.6) continue;
      best = off;
      heart = p;
    }
    return { hit, heart };
  }

  cast(head: V, eye: V, dir: V, wide: number) {
    if (this.stage !== "held" || this.ride) return;
    const { hit, heart } = this.aim(eye, dir, wide);
    this.send(
      head,
      heart ? [heart.heart.x, heart.heart.y + 0.35, heart.heart.z] : this.rest(hit),
      hit,
      heart,
    );
  }
  // Leave the torch for a place close at hand.
  offer(head: V, heart: Place) {
    if (this.stage === "held" && !this.ride)
      this.send(head, [heart.heart.x, heart.heart.y + 0.35, heart.heart.z], null, heart);
  }
  private rest(h: Hit): V {
    const lift = h.missed ? 0 : h.ny > 0.5 ? 1.15 : 0.55;
    return [h.x + h.nx * lift, h.y + h.ny * lift + (h.ny > 0.5 ? 0 : 0.1), h.z + h.nz * lift];
  }
  private send(head: V, to: V, hit: Hit | null, heart: Place | null) {
    this.stage = "out";
    this.from = [...head];
    this.to = to;
    this.hit = hit;
    this.heart = heart;
    this.t = 0;
    this.grew = false;
    const curl: 1 | -1 = Math.random() < 0.5 ? -1 : 1;
    this.curl = curl;
    const dx = to[0] - head[0],
      dz = to[2] - head[2],
      l = Math.hypot(dx, dz) || 1;
    this.side = [-dz / l, 0, dx / l];
    this.long = clamp(Math.hypot(dx, to[1] - head[1], dz) / speed, 0.24, 3.4);
    [this.x, this.y, this.z] = head;
    this.onThrow({ from: [...head], to: [...to], curl, duration: Math.round(this.long * 1000) });
  }

  // A second click goes to the flame, once it has learned how.
  follow() {
    if (
      this.woken() < 1 ||
      this.ride ||
      (this.stage !== "out" && this.stage !== "resting" && this.stage !== "waking")
    )
      return false;
    const stand = this.landing();
    if (!stand) return false;
    const p = this.player,
      d = Math.hypot(stand[0] - p.x, stand[1] - p.y, stand[2] - p.z);
    this.ride = { from: [p.x, p.y, p.z], to: stand, t: 0, long: clamp(0.24 + d / 120, 0.3, 0.85) };
    p.climbing = null;
    this.onRide();
    return true;
  }
  // Somewhere to stand by the flame: on top of a ledge, or at its foot.
  private landing(): V | null {
    const g = this.ground,
      p = this.player;
    if (this.stage === "out") {
      // Catch it in flight.
      const y = g.floor(this.x, this.z, this.y + 0.3);
      if (this.y - y > 30) return null;
      return [this.x, Math.max(y, -1.22), this.z];
    }
    if (this.heart) {
      const h = this.heart.heart,
        dx = p.x - h.x,
        dz = p.z - h.z,
        l = Math.hypot(dx, dz) || 1,
        x = h.x + (dx / l) * 1.7,
        z = h.z + (dz / l) * 1.7;
      return [x, g.floor(x, z, h.y + 0.4), z];
    }
    const h = this.hit!;
    if (!h.missed && h.ny < 0.5)
      for (const into of [0.5, 0.8]) {
        const x = h.x - h.nx * into,
          z = h.z - h.nz * into,
          y = g.floor(x, z, h.y + 2.6);
        if (y > h.y - 0.6 && !g.blocked(x, z, y + 0.1, y + 1.6)) return [x, y, z];
      }
    const x = h.x + h.nx * 0.6,
      z = h.z + h.nz * 0.6,
      q = { x, z },
      y = g.floor(x, z, Math.max(h.y + 0.5, 0.2));
    g.push(q, y, 0.34, 0.5);
    return [q.x, Math.max(g.floor(q.x, q.z, y + 0.6), -1.22), q.z];
  }

  // Bring the flame home early.
  recall() {
    if (this.stage === "resting" || this.stage === "out") this.home();
  }
  // Put it straight back, when the player has been set down somewhere else.
  reset() {
    this.stage = "held";
    this.ride = this.heart = null;
    this.trail.length = 0;
    this.torch = 1;
    this.strength = this.charm = this.rush = 0;
  }
  private home() {
    this.stage = "returning";
    this.t = 0;
    this.from = [this.x, this.y, this.z];
  }

  private grow(time: number) {
    this.grew = true;
    if (this.woken() < 2 || this.heart || !this.hit || this.hit.missed) return;
    const h = this.hit,
      p = this.player;
    if (!h.water) {
      if (h.ny < 0.6 || this.ground.hollow(h.x, h.y + 0.5, h.z)) return;
      this.flora.bloom({ x: h.x, y: h.y, z: h.z, r: 4.6, born: time });
      this.onGrow("flowers", [h.x, h.y, h.z]);
      return;
    }
    if (p.swimming || p.y < -0.5) return;
    // Carry on to the far bank when it is close behind the flame.
    const dx = h.x - p.x,
      dz = h.z - p.z,
      d = Math.hypot(dx, dz);
    if (d < 4) return;
    const ux = dx / d,
      uz = dz / d,
      at = (q: number) => this.land.height(p.x + ux * q, p.z + uz * q);
    let start = 0;
    while (start < d - 3 && at(start + 0.5) > 0.35) start += 0.5;
    let end = d;
    for (let q = d; q < d + 14 + this.reach * 0.3; q += 0.5)
      if (at(q) > 0.45) {
        end = q + 0.6;
        break;
      }
    start = Math.max(0, start - 0.8);
    const y0 = Math.max(0.42, Math.min(p.y, at(start) + 0.05)),
      y1 = Math.max(0.42, at(end) + 0.04);
    const span: Span = {
      a: [p.x + ux * start, y0, p.z + uz * start],
      b: [p.x + ux * end, y1, p.z + uz * end],
    };
    if (this.build(span)) this.onGrow("roots", [...span.a, ...span.b]);
  }

  update(dt: number, time: number, head: V, fires: FireShow) {
    this.t += dt;
    const out = this.stage !== "held";
    this.torch = ease(this.torch, this.stage === "held" ? 1 : 0.1, this.stage === "held" ? 5 : 9, dt);
    this.charm = ease(this.charm, out ? 1 : 0, out ? 10 : 1.5, dt);
    this.strength = ease(this.strength, out ? (this.stage === "waking" ? 26 : 15) : 0, out ? 6 : 5, dt);
    const swirl = (u: number, size: number) => {
      const a = u * 11 * this.curl + time * 0.7,
        w = Math.sin(u * Math.PI) * size;
      return [this.side[0] * Math.cos(a) * w, Math.sin(a) * w, this.side[2] * Math.cos(a) * w];
    };
    const { from, to } = this;
    if (this.stage === "out") {
      const u = clamp(this.t / this.long),
        s = mix(u, smooth(0, 1, u), 0.45),
        [sx, sy, sz] = swirl(s, clamp(this.long * 0.62, 0.12, 1.05));
      this.x = mix(from[0], to[0], s) + sx;
      this.y = mix(from[1], to[1], s) + sy;
      this.z = mix(from[2], to[2], s) + sz;
      if (u >= 1) {
        this.t = 0;
        this.stage = this.heart ? "waking" : "resting";
        fires.burst(
          this.x,
          this.y,
          this.z,
          this.heart ? 90 : 26,
          this.heart ? 3.4 : 1.7,
          this.heart ? gold : live,
        );
        if (this.heart && !this.heart.awake) {
          this.heart.wake();
          this.onWake(this.heart);
        } else this.onLand(this.x, this.z);
      }
    } else if (this.stage === "resting" || this.stage === "waking") {
      const w = this.stage === "waking",
        a = time * (w ? 3.4 : 1.1),
        r = w ? 0.5 + smooth(0, 2.6, this.t) * 0.7 : 0.16;
      this.x = ease(this.x, to[0] + Math.cos(a) * r, 5, dt);
      this.y = ease(
        this.y,
        to[1] + Math.sin(time * 1.7) * 0.12 + (w ? smooth(0.2, 2.6, this.t) * 1.6 : 0),
        5,
        dt,
      );
      this.z = ease(this.z, to[2] + Math.sin(a) * r, 5, dt);
      if (!this.grew && this.t > 0.35) this.grow(time);
      const left = Math.hypot(this.x - this.player.x, this.z - this.player.z) > this.reach + 24;
      if (this.t > (w ? 3 : 7.5) || (left && !w)) this.home();
    } else if (this.stage === "returning") {
      const d0 = Math.hypot(from[0] - head[0], from[1] - head[1], from[2] - head[2]),
        u = clamp(this.t / clamp(d0 / 40, 0.3, 1.7)),
        s = u * u * (1.6 - 0.6 * u),
        [sx, sy, sz] = swirl(s, 0.35);
      this.x = mix(from[0], head[0], s) + sx;
      this.y = mix(from[1], head[1], s) + sy;
      this.z = mix(from[2], head[2], s) + sz;
      if (u >= 1) {
        this.stage = "held";
        this.t = 0;
        this.heart = null;
        this.torch = 0.7;
        this.onHome();
      }
    }

    for (const p of this.trail) p.age += dt / 0.62;
    while (this.trail.length && this.trail[this.trail.length - 1].age >= 1) this.trail.pop();
    if (out && this.stage !== "resting") {
      const last = this.trail[0];
      if (!last || Math.hypot(last.x - this.x, last.y - this.y, last.z - this.z) > 0.16)
        this.trail.unshift({ x: this.x, y: this.y, z: this.z, age: 0 });
      if (this.trail.length > 90) this.trail.length = 90;
    }
    if (out) {
      const n = (this.stage === "resting" ? 14 : 55) * dt;
      for (let k = Math.random() < n % 1 ? Math.ceil(n) : Math.floor(n); k > 0; k--)
        fires.spark(
          this.x + (Math.random() - 0.5) * 0.24,
          this.y + (Math.random() - 0.5) * 0.24,
          this.z + (Math.random() - 0.5) * 0.24,
          (Math.random() - 0.5) * 0.7,
          Math.random() * 0.4,
          (Math.random() - 0.5) * 0.7,
          0.8 + Math.random() * 1.7,
          0.013 + Math.random() * 0.014,
          Math.random() < 0.6 ? live : gold,
          3.4,
        );
    }
    this.travel(dt);
  }

  private travel(dt: number) {
    const r = this.ride;
    if (!r) {
      this.rush = ease(this.rush, 0, 7, dt);
      return;
    }
    r.t = Math.min(1, r.t + dt / r.long);
    const u = smooth(0, 1, r.t),
      p = this.player;
    this.rush = Math.sin(r.t * Math.PI);
    p.x = mix(r.from[0], r.to[0], u);
    p.z = mix(r.from[2], r.to[2], u);
    p.y = mix(r.from[1], r.to[1], u) + Math.sin(u * Math.PI) * 0.5;
    p.eye = p.y + 1.7;
    p.vx = p.vy = p.vz = 0;
    p.onGround = false;
    if (r.t < 1) return;
    this.ride = null;
    p.put(r.to[0], r.to[2], r.to[1]);
    p.bob = -0.1;
    if (this.stage !== "waking" && this.stage !== "held") this.home();
    this.onArrive();
  }
}
