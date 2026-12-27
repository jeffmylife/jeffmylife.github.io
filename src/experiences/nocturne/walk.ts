import { length, sample } from "./guide";
import { Routes } from "./path";
import { places, type Walkfield, type Point, type View } from "./places";

export type Axes = { forward: number; strafe: number; turn: number; lift: number; brisk: boolean };
const clampPitch = (v: number) => Math.max(-1.24, Math.min(1.32, v));
export const arc = (r: number) => Math.atan2(Math.sin(r), Math.cos(r));

export class Walk {
  view: View = [...places[0].view];
  private readonly walker: Float32Array;
  private readonly paths;
  private route: Point[] = [];
  private timeout = 0;
  private h = 0;
  private v = 0;
  private time = 0;
  private aligned = false;
  private steering = 0;
  guided = false;
  finished = false;
  distance = 0;
  speed = 0;
  constructor(private field: Walkfield) {
    this.paths = new Routes(field);
    this.walker = new Float32Array(field.memory.buffer, field.location(), 4);
    this.place(0);
  }
  place(index: number) {
    this.stop();
    this.view = [...places[index].view];
    this.field.warp(this.view[0], this.view[1]);
    this.speed = 0;
  }
  stop() {
    this.guided = this.finished = false;
    this.route = [];
    this.timeout = 0;
    this.steering = this.h = this.v = 0;
    this.field.warp(this.view[0], this.view[1]);
  }
  private interrupt() {
    if (this.guided || this.route.length) this.stop();
  }
  look(yaw: number, pitch: number) {
    this.interrupt();
    // Keep sub-pixel trackpad deltas. Apply them with the same short
    // response time on both a 60 Hz and a ProMotion display.
    this.h += yaw;
    this.v += pitch;
  }
  guide() {
    this.stop();
    const [x, z, yaw] = this.view;
    let score = Infinity,
      chosen = 0;
    // Join a nearby point on the path even after wandering away.
    // Facing breaks ties where the guide crosses its own route.
    for (let t = 0; t < length - 1; t += 0.35) {
      const [u, v, look] = sample(t);
      const d = (u - x) ** 2 + (v - z) ** 2 + 0.32 * Math.abs(arc(yaw - look));
      if (d < score) {
        chosen = t;
        score = d;
      }
    }
    if (chosen > length - 10) chosen = length - 28;
    const [tx, tz, heading, pitch] = sample(chosen);
    this.time = chosen;
    const gap = Math.hypot(tx - x, tz - z);
    this.aligned =
      gap < 0.004 && Math.abs(arc(heading - yaw)) < 0.01 && Math.abs(pitch - this.view[3]) < 0.01;
    if (gap > 0.13) {
      this.route = this.paths.find([x, z], [tx, tz]);
      if (!this.route.length) return;
    }
    this.guided = true;
  }
  destination(point: Point) {
    const path = this.paths.find([this.view[0], this.view[1]], point);
    if (path.length === 0) return null;
    this.stop();
    this.route = path;
    return path[path.length - 1];
  }
  // A point a few paces along the way to somewhere, for the guide star.
  ahead(goal: Point, paces: number): Point {
    let [x, z] = this.view;
    let left = paces;
    for (const [tx, tz] of this.paths.find([x, z], goal)) {
      const d = Math.hypot(tx - x, tz - z);
      if (d >= left) return [x + ((tx - x) * left) / d, z + ((tz - z) * left) / d];
      left -= d;
      x = tx;
      z = tz;
    }
    return [x, z];
  }
  private step(dt: number, input: Axes) {
    const [x, z, yaw, pitch] = this.view;
    const { forward, strafe, turn, lift, brisk } = input;
    const moving = !!(forward || strafe || turn || lift);
    if (moving) this.interrupt();

    if (this.guided && this.aligned) {
      this.time = Math.min(length, this.time + dt);
      this.view = sample(this.time);
      this.field.warp(this.view[0], this.view[1]);
      if (this.time >= length) {
        this.stop();
        this.finished = true;
      }
      return;
    }

    const a = 1 - Math.exp(-dt * 29);
    this.steering += (turn - this.steering) * (1 - Math.exp(-dt * 18));
    let heading = yaw + this.h * a + this.steering * dt * 1.61;
    let angle = pitch + this.v * a + lift * dt * 1.38;
    this.h *= 1 - a;
    this.v *= 1 - a;
    let vx = 0,
      vz = 0;
    if (this.route.length) {
      const [tx, tz] = this.route[0];
      const dx = tx - x,
        dz = tz - z,
        d = Math.hypot(dx, dz);
      const final = this.route.length === 1;
      if (d < (final ? 0.072 : 0.19)) {
        this.route.shift();
        if (final) this.field.warp(x, z);
      } else {
        const rotate = arc(Math.atan2(dx, -dz) - heading);
        const pace = this.guided ? 2.54 : brisk ? 5.14 : 3.52;
        const k =
          Math.min(pace, d * (final ? 5.26 : 12)) * (this.guided ? Math.max(0.28, Math.cos(rotate)) : 1);
        vx = (dx / d) * k;
        vz = (dz / d) * k;
        heading += rotate * (1 - Math.exp(-dt * (this.guided ? 2.32 : 3.47)));
        angle += ((this.guided ? 0.132 : 0.041) - angle) * (1 - Math.exp(-dt * 2.28));
      }
    } else if (this.guided) {
      const [tx, tz, u, v] = sample(this.time);
      const delta = arc(u - heading),
        tilt = v - angle;
      heading += delta * (1 - Math.exp(-dt * 2.54));
      angle += tilt * (1 - Math.exp(-dt * 2.54));
      // Finish the approach as the camera turns. Only transfer to the
      // spline once the remaining displacement is less than a step.
      vx = (tx - x) * 6;
      vz = (tz - z) * 6;
      if (Math.hypot(tx - x, tz - z) < 0.004 && Math.abs(delta) + Math.abs(tilt) < 0.014) {
        vx = vz = 0;
        this.field.warp(tx, tz);
        this.aligned = true;
      }
    } else {
      const k = (brisk ? 5.56 : 3.24) / Math.max(1, Math.hypot(forward, strafe));
      const c = Math.cos(heading),
        s = Math.sin(heading);
      vx = (s * forward + c * strafe) * k;
      vz = (s * strafe - c * forward) * k;
    }
    this.field.move(vx, vz, dt);
    this.view[0] = this.walker[0];
    this.view[1] = this.walker[1];
    this.view[2] = arc(heading);
    this.view[3] = clampPitch(angle);
    if (this.route.length) {
      // A click right on a rail should never leave the controls held.
      const moved = Math.hypot(this.view[0] - x, this.view[1] - z);
      this.timeout = moved < dt * 0.029 ? this.timeout + dt : 0;
      if (this.timeout > 0.67) this.stop();
    }
  }
  advance(dt: number, input: Axes) {
    const [x, z] = this.view;
    let left = Math.min(dt, 0.1);
    while (left > 0.000001) {
      const span = Math.min(left, 1 / 60);
      this.step(span, input);
      left -= span;
    }
    const distance = Math.hypot(this.view[0] - x, this.view[1] - z);
    this.distance += distance;
    this.speed += (distance / Math.max(0.001, dt) - this.speed) * (1 - Math.exp(-dt * 17));
    return this.view;
  }
}
