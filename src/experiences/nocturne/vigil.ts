import { Vector3 } from "three";
import { clamp } from "../vespers/forge";
import type { Lighting } from "./lighting";
import { greatLantern, lights } from "./places";
import type { Wake } from "./wake";

export type Moment = { light: number; count: number };

// What has woken so far, and everything that follows from it. A light
// spreads a ring of growth, then sends a star up to the whale.
export class Vigil {
  readonly awake = lights.map(() => false);
  readonly levels = new Float32Array(lights.length);
  count = 0;
  // Seconds since the last light woke, and where its star set out from.
  since = 100;
  latest = -1;
  readonly origin = new Vector3();
  private dawnTarget = 0;
  private bloom = 0;
  dawn = 0;
  joy = 0;

  constructor(
    private lighting: Lighting,
    private wake: Wake,
  ) {}

  get complete() {
    return this.count === lights.length;
  }
  get remaining() {
    return lights.length - 1 - this.count;
  }
  // The nearest light that would answer. The guide star flies toward it.
  next(x: number, z: number) {
    let best = -1,
      score = Infinity;
    for (const [i, light] of lights.entries()) {
      if (this.awake[i] || (i === greatLantern && this.count < lights.length - 1)) continue;
      const d = Math.hypot(light.x - x, light.z - z);
      if (d < score) {
        score = d;
        best = i;
      }
    }
    return best;
  }
  visit(x: number, z: number): Moment | null {
    const i = this.next(x, z);
    if (i < 0 || this.since < 1.2) return null;
    const light = lights[i];
    if (Math.hypot(light.x - x, light.z - z) > light.reach) return null;
    this.awake[i] = true;
    this.count++;
    this.latest = i;
    this.since = 0;
    this.origin.set(light.x, light.y, light.z);
    return { light: i, count: this.count };
  }
  morning(instant = false) {
    this.dawnTarget = 1;
    if (instant) this.dawn = 1;
    if (instant) this.wake.grow(0, -20, 150, 0);
  }
  reset() {
    this.awake.fill(false);
    this.levels.fill(0);
    this.count = 0;
    this.latest = -1;
    this.since = 100;
    this.dawn = this.dawnTarget = this.joy = this.bloom = 0;
    this.wake.clear();
  }

  update(dt: number) {
    const u = this.lighting.uniforms;
    this.since += dt;
    for (let i = 0; i < this.levels.length; i++) {
      if (this.awake[i]) this.levels[i] += (1 - this.levels[i]) * (1 - Math.exp(-dt * 0.95));
    }
    const ring = u.ring.value;
    if (this.latest >= 0 && this.since < 9) {
      const last = this.latest === greatLantern;
      const radius = this.since * (last ? 11 : 4.9);
      ring.set(this.origin.x, this.origin.z, radius, clamp(1 - this.since / (last ? 9 : 5)));
      this.wake.grow(this.origin.x, this.origin.z, Math.min(last ? 90 : 15.5, radius + 0.6), 0.55);
      this.wake.glow(this.origin.x, this.origin.z, 11.5, clamp(this.since * 0.6));
    } else ring.w = 0;
    this.joy += (this.count / lights.length - this.joy) * (1 - Math.exp(-dt * 0.5));
    // Morning takes about half a minute, however it began.
    this.dawn = Math.min(this.dawnTarget, this.dawn + dt / 27);
    // Flowers cross the whole island as the light does.
    if (this.dawn > this.bloom && this.bloom < 1) {
      this.bloom += 0.05;
      this.wake.grow(0, -20, 150 * this.bloom, 0.25);
    }
    const k = this.dawn * this.dawn * (3 - 2 * this.dawn);
    u.dawn.value = k;
    u.joy.value = this.joy;
    u.lit.value.set(this.levels);
    u.sunrise.value.set(0.24, -0.09 + 0.31 * k, -1).normalize();
    this.wake.update(dt);
  }
}
