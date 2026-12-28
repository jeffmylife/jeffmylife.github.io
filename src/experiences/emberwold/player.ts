import { quick } from "./combat";
import type { Ground } from "./ground";
import { clamp, ease, mix, smooth } from "./noise";

export interface Wish {
  forward: number;
  side: number;
  run: boolean;
  jump: boolean;
}
export type Step = "earth" | "leaves" | "stone" | "water" | "wood";

const radius = 0.32;
const lift = 0.58; // the tallest step taken without climbing
const float = -1.22;

// A body that walks, runs, jumps, climbs, wades and swims.
export class Player {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  onGround = true;
  swimming = false;
  flying = false;
  gliding = false;
  // Recharging spirit meter for Gale Ascent flight (0..1).
  flight = 1;
  climbing: {
    x0: number;
    y0: number;
    z0: number;
    x1: number;
    y1: number;
    z1: number;
    t: number;
    length: number;
  } | null = null;
  // Eased height of the eye, so stairs feel like a slope.
  eye = 1.7;
  bob = 0;
  speed = 0;
  // How much of the usual pace is allowed, as with a guard held up.
  pace = 1;
  private quickstep: { x: number; z: number; t: number } | null = null;
  private stride = 0;
  private pressed = 0;
  private air = 0;
  private jumpHeld = false;
  onStep: (kind: "step" | "land" | "jump" | "splash" | "climb", weight: number) => void = () => {};

  constructor(private readonly ground: Ground) {}

  put(x: number, z: number, y?: number) {
    this.x = x;
    this.z = z;
    this.y = y ?? this.ground.floor(x, z, 1e6);
    if (this.y < float) this.y = float;
    this.eye = this.y + 1.7;
    this.vx = this.vy = this.vz = 0;
    this.climbing = this.quickstep = null;
    this.flying = false;
    this.gliding = false;
  }

  // Both feet under you, or near enough to push off.
  get sure() {
    return (this.onGround || this.air < 0.18) && !this.swimming && !this.flying && !this.climbing;
  }
  // A short dash along the ground, in a direction of length one.
  dash(x: number, z: number) {
    this.quickstep = { x, z, t: 0 };
  }
  // The weight of a blow carries the body with it.
  shove(x: number, z: number) {
    this.vx += x;
    this.vz += z;
  }

  // Launch smoothly into the air (used by vertical flame flight and Gale Ascent).
  launch(vx: number, vy: number, vz: number, startFlight = false) {
    this.climbing = this.quickstep = null;
    this.onGround = false;
    this.swimming = false;
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    if (startFlight) this.flying = true;
    else this.gliding = true;
  }

  toggleFlight(force?: boolean) {
    const next = force ?? !this.flying;
    if (next && this.flight < 0.14) return false;
    this.flying = next;
    if (next) {
      this.climbing = null;
      this.onGround = false;
      this.gliding = false;
      this.vy = Math.max(this.vy, 6.2);
      this.y += 0.15;
    } else if (!this.onGround) {
      this.gliding = true;
    }
    return this.flying;
  }

  look(dx: number, dy: number) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -1.45, 1.45);
  }

  update(dt: number, wish: Wish) {
    if (this.climbing) return this.climb(dt);
    const { ground } = this;
    const l = Math.hypot(wish.forward, wish.side),
      k = l > 1 ? 1 / l : 1;
    const f = wish.forward * k,
      s = wish.side * k,
      sin = Math.sin(this.yaw),
      cos = Math.cos(this.yaw);
    const wx = -sin * f + cos * s,
      wz = -cos * f - sin * s;

    // ---- Free 3D soaring flight (Gale Ascent)
    if (this.flying) {
      this.flight = Math.max(0, this.flight - dt * (wish.run ? 0.13 : 0.085));
      if (this.flight <= 0.01) {
        this.flying = false;
        this.gliding = true;
      } else {
        const flySpeed = wish.run ? 19.5 : 12.2;
        const pitchLift = f * Math.sin(this.pitch) * flySpeed * 0.85;
        const rise = (wish.jump ? 7.4 : 0) + pitchLift;
        const flatF = f * Math.cos(this.pitch * 0.75);
        const fx = -sin * flatF + cos * s,
          fz = -cos * flatF - sin * s;
        this.vx = ease(this.vx, fx * flySpeed, 5.5, dt);
        this.vz = ease(this.vz, fz * flySpeed, 5.5, dt);
        this.vy = ease(this.vy, rise, 5.5, dt);
        const before = { x: this.x, z: this.z };
        const stepReach = Math.hypot(this.vx, this.vz) * dt,
          steps = Math.max(1, Math.ceil(stepReach / 0.24));
        for (let i = 0; i < steps; i++) {
          const p = { x: this.x + (this.vx * dt) / steps, z: this.z + (this.vz * dt) / steps };
          ground.push(p, this.y, radius, lift);
          this.x = p.x;
          this.z = p.z;
        }
        this.y += this.vy * dt;
        const floor = ground.floor(this.x, this.z, this.y + lift + 0.05);
        if (this.y <= floor + 0.04 && this.vy < 0) {
          this.y = Math.max(floor, float);
          this.vy = 0;
          this.flying = false;
          this.onGround = floor >= float;
        }
        this.speed = ease(this.speed, Math.hypot(this.x - before.x, this.z - before.z) / Math.max(dt, 1e-3), 8, dt);
        this.jumpHeld = wish.jump;
        this.settle(dt);
        return;
      }
    }

    let top = (wish.run && this.pace === 1 ? 7.6 : 4.1) * this.pace;
    if (this.gliding && !this.onGround) top = wish.run ? 11.5 : 8.4;
    if (this.swimming) top *= 0.52;
    else if (this.y < -0.35) top *= mix(1, 0.6, smooth(-0.35, -1, this.y));
    if (l > 0.1 && this.onGround && !this.swimming) {
      const ahead = ground.floor(this.x + wx * 0.7, this.z + wz * 0.7, this.y + 1),
        slope = (ahead - this.y) / 0.7;
      top *= clamp(1.12 - Math.max(0, slope) * 0.62, 0.3, 1);
    }
    const grip = this.onGround || this.swimming ? 11 : this.gliding ? 4.2 : 2.2;
    const q = this.quickstep;
    if (q) {
      // Off hard, and already slowing by the time it can be steered again.
      const v = mix(14, 5, smooth(0.25, 1, q.t));
      this.vx = q.x * v;
      this.vz = q.z * v;
      if ((q.t += dt / quick) >= 1 || this.swimming) this.quickstep = null;
    } else {
      this.vx = ease(this.vx, wx * top, grip, dt);
      this.vz = ease(this.vz, wz * top, grip, dt);
    }

    const before = { x: this.x, z: this.z };
    // Short steps, so that running never skips through a wall.
    const reach = Math.hypot(this.vx, this.vz) * dt,
      n = Math.max(1, Math.ceil(reach / 0.16));
    let touched = false;
    for (let i = 0; i < n; i++) {
      const p = { x: this.x + (this.vx * dt) / n, z: this.z + (this.vz * dt) / n };
      if (ground.push(p, this.y, radius, lift)) touched = true;
      // Ground too steep to walk up turns the body along it.
      const h = ground.floor(p.x, p.z, this.y + 2.2),
        d = Math.hypot(p.x - this.x, p.z - this.z);
      if (d > 1e-4 && h - this.y > lift * 0.5 && this.onGround) {
        // A stair rises once and stops, a cliff keeps on rising behind its edge.
        const behind = ground.floor(
          p.x + ((p.x - this.x) / d) * 0.35,
          p.z + ((p.z - this.z) / d) * 0.35,
          this.y + 2.2,
        );
        if (h - this.y > lift || behind - this.y > 0.75) {
          touched = true;
          break;
        }
      }
      this.x = p.x;
      this.z = p.z;
    }
    const moved = Math.hypot(this.x - before.x, this.z - before.z);
    this.speed = ease(this.speed, moved / Math.max(dt, 1e-3), 12, dt);

    const jump = wish.jump && !this.jumpHeld;
    this.jumpHeld = wish.jump;
    this.pressed = touched && f > 0.4 && moved < reach * 0.6 ? this.pressed + dt : 0;
    if (
      (this.pressed > 0.13 || jump || (!this.onGround && f > 0.3 && touched)) &&
      this.reach(-sin, -cos, jump || !this.onGround ? 2.7 : 1.75)
    )
      return;

    const floor = ground.floor(this.x, this.z, this.y + lift + 0.02);
    const wasWet = this.swimming;
    this.swimming = floor < float - 0.02 && this.y <= float + 0.04;
    if (this.swimming) {
      if (!wasWet && this.vy < -2) this.onStep("splash", clamp(-this.vy / 9, 0.3, 1));
      this.vy = ease(this.vy, (float - this.y) * 6, 5, dt);
      this.y += this.vy * dt;
      this.onGround = false;
      if (jump) this.vy = 3.4;
      this.air = 0;
    } else if (this.onGround && this.vy <= 0 && floor > this.y - 0.62) {
      this.y = floor;
      this.vy = 0;
      this.air = 0;
      this.gliding = false;
      this.flight = Math.min(1, this.flight + dt * 0.42);
      if (jump) {
        this.vy = 5;
        this.onGround = false;
        this.y += 0.02;
        this.onStep("jump", 0.5);
      }
    } else {
      // Hold Space while falling (or after vertical flame launch) to glide smoothly on ember wings.
      if (wish.jump && this.vy < -0.35 && this.y - floor > 1.4) this.gliding = true;
      else if (!wish.jump && this.air > 0.35 && this.vy < -1.5) this.gliding = false;
      const gravity = this.gliding ? 3.2 : 13.5;
      this.vy -= gravity * dt;
      if (this.gliding && this.vy < -2.4) this.vy = ease(this.vy, -2.4, 8, dt);
      if (this.gliding) this.flight = Math.min(1, this.flight + dt * 0.08);
      // A short grace lets you jump just after leaving an edge.
      this.air += dt;
      if (jump && this.air < 0.14 && this.vy < 0) this.vy = 5;
      this.y += this.vy * dt;
      this.onGround = false;
      if (this.y <= floor) {
        const weight = clamp(-this.vy / 13, 0, 1);
        this.y = floor;
        this.vy = 0;
        this.onGround = true;
        this.gliding = false;
        if (weight > 0.12) this.onStep(this.y < -0.2 ? "splash" : "land", weight);
        this.bob -= weight * 0.32;
      } else if (this.y < float && floor < float) this.y = Math.max(this.y, float - 0.9);
    }

    if (this.onGround || this.swimming) {
      this.stride += moved * (this.swimming ? 0.5 : wish.run ? 0.42 : 0.56);
      if (this.stride >= 1) {
        this.stride -= 1;
        this.onStep("step", clamp(this.speed / 7, 0.25, 1));
      }
    }
    this.settle(dt);
  }

  private settle(dt: number) {
    const to = this.y + 1.7;
    this.eye =
      this.onGround || this.swimming || this.climbing
        ? ease(this.eye, to, 15, dt)
        : ease(this.eye, to, 40, dt);
    this.eye = clamp(this.eye, to - 0.7, to + 0.7);
    this.bob = ease(this.bob, 0, 7, dt);
  }
  get sway() {
    return { phase: this.stride, amount: this.onGround ? clamp(this.speed / 6) : 0 };
  }

  // Look for a ledge in front, within arm's reach.
  private reach(dx: number, dz: number, high: number) {
    for (const d of [0.55, 0.8]) {
      const x = this.x + dx * d,
        z = this.z + dz * d,
        y = this.ground.floor(x, z, this.y + high, 0);
      if (y < this.y + lift || y > this.y + high) continue;
      if (this.ground.blocked(x, z, y + 0.1, y + 1.5)) continue;
      const p = { x: this.x + dx * (d + 0.12), z: this.z + dz * (d + 0.12) };
      this.climbing = {
        x0: this.x,
        y0: this.y,
        z0: this.z,
        x1: p.x,
        y1: y,
        z1: p.z,
        t: 0,
        length: 0.26 + (y - this.y) * 0.21,
      };
      this.vx = this.vy = this.vz = this.pressed = 0;
      this.swimming = false;
      this.onStep("climb", 0.5);
      return true;
    }
    return false;
  }
  private climb(dt: number) {
    const c = this.climbing!;
    c.t = Math.min(1, c.t + dt / c.length);
    this.y = mix(c.y0, c.y1, smooth(0, 0.82, c.t));
    const f = smooth(0.42, 1, c.t);
    this.x = mix(c.x0, c.x1, f);
    this.z = mix(c.z0, c.z1, f);
    this.speed = ease(this.speed, 1, 6, dt);
    if (c.t >= 1) {
      this.climbing = null;
      this.onGround = true;
      const s = Math.sin(this.yaw),
        k = Math.cos(this.yaw);
      this.vx = -s * 1.8;
      this.vz = -k * 1.8;
    }
    this.settle(dt);
  }
}
