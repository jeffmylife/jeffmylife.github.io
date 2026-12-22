import { MathUtils, Vector3, type PerspectiveCamera } from "three";
import { Action, Move, type World } from "./bindings";
import { clamp, mix } from "./forge";
import { scenePoint } from "./rig";

const turn = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));
const ease = (x: number) => MathUtils.smoothstep(x, 0, 1);
const hero = new Vector3(),
  foe = new Vector3(),
  axis = new Vector3();
const goal = new Vector3(),
  look = new Vector3(),
  origin = new Vector3();

// A critically damped second order response. Evaluate the closed form over
// the actual display interval, independent of the 120 Hz combat clock.
class Spring {
  value = 0;
  speed = 0;
  move(goal: number, rate: number, dt: number, snap: boolean, limit = Infinity) {
    if (snap) {
      this.speed = 0;
      return (this.value = goal);
    }
    const delta = clamp(this.value - goal, -limit / rate, limit / rate);
    const start = this.speed + rate * delta;
    const decay = Math.exp(-rate * dt);
    this.speed = (this.speed - rate * start * dt) * decay;
    this.value += (delta + start * dt) * decay - delta;
    return this.value;
  }
}

export class DuelCamera {
  private readonly azimuth = new Spring();
  private readonly approach = new Spring();
  private readonly lift = new Spring();
  private readonly pitch = new Spring();
  private readonly turnTo = new Spring();
  private readonly anchor = new Vector3();
  private readonly lens = new Spring();
  private readonly breath = new Spring();
  private snap = true;
  private crossing = 0;
  private shoulder = 1;
  private readonly overhead = new Spring();
  private readonly sweep = new Spring();
  private lastAngle = 0;
  private lastTime = 0;

  reset() {
    this.snap = true;
    this.crossing = 0;
    this.shoulder = 1;
    this.lastTime = 0;
  }

  follow(
    cam: PerspectiveCamera,
    w: World,
    dt: number,
    touch: boolean,
    intro: number,
    steady: boolean,
    shock: number,
  ) {
    const s = w.frame;
    const zoom = this.snap;
    hero.set(s.x, 0, s.z);
    foe.set(s.bx, 0, s.bz);
    const dist = hero.distanceTo(foe);
    const narrow = ease((1.32 - cam.aspect) / 0.88);
    const raw = Math.atan2(s.x - s.bx, s.z - s.bz);
    const elapsed = s.time + s.ended;
    if (zoom) this.lastAngle = raw;
    // Inside a crossing roll the line between both hips can reverse in one
    // tick. Exchange screen sides instead of chasing through a half-turn
    // with the boss between the camera and player. Ordinary strafing keeps
    // the same shoulder and is still free to orbit continuously.
    if (dist > 52 || zoom) {
      const diff = turn(raw - this.lastAngle);
      if (Math.abs(diff) > 2.1) {
        this.crossing = 1;
        this.shoulder *= -1;
      }
      this.lastAngle += diff;
    }
    this.crossing = Math.max(0, this.crossing - dt * 1.6);
    const close = this.approach.move(ease((670 - dist) / 529), 12, dt, zoom);
    const vault =
      s.move === Move.vault
        ? ease((s.elapsed - s.wind + 0.29) / 0.5) * (1 - ease((s.elapsed - s.wind - 0.51) / 0.51))
        : 0;
    const flying = this.lift.move(Math.max(vault, clamp(-s.by / 201)), 14, dt, zoom);
    const ascent =
      s.move === Move.ascend ? ease((s.elapsed - 0.23) / 0.66) * (1 - ease((s.elapsed - 2.04) / 0.91)) : 0;
    const ending = s.result === 1 ? ease((s.ended - 0.08) / 1.43) : 0;
    const tension = steady
      ? 0
      : this.breath.move(
          s.action === Action.charge ? s.power : s.action === Action.roll ? -0.38 : 0,
          11,
          dt,
          zoom,
        );
    const counterpan = this.sweep.move(ascent * (steady ? 0.13 : 0.69), 8, dt, zoom);
    const offset = mix(0.43, 1.14 - counterpan - 0.09 * s.blaze, close) * (1 - 0.52 * narrow);
    const desired = this.lastAngle + this.shoulder * offset;
    const yaw = this.azimuth.move(
      zoom ? desired : this.azimuth.value + turn(desired - this.azimuth.value),
      18,
      dt,
      zoom,
      4.52,
    );
    const reach =
      (341 + 124 * close + 115 * flying + 98 * ascent + 14 * s.blaze - 17 * tension) * (1 + 0.51 * narrow);
    const alt =
      149 +
      43 * close +
      24 * flying +
      0.14 * -s.y +
      this.overhead.move(24 * this.crossing, 13, dt, zoom) +
      23 * narrow -
      47 * counterpan;
    if (zoom) this.anchor.copy(hero);
    this.anchor.lerp(hero, 1 - Math.exp(-dt * 23));
    // Orbit the damped player position. The eccentric angle leaves a clear
    // sightline past the leading shoulder at sword range.
    origin.copy(this.anchor);
    axis.set(Math.sin(yaw), 0, Math.cos(yaw));
    cam.position.copy(origin).addScaledVector(axis, reach);
    cam.position.y = alt;
    const px = hero.x - cam.position.x,
      pz = hero.z - cam.position.z;
    const bx = foe.x - cam.position.x,
      bz = foe.z - cam.position.z;
    const pa = Math.atan2(-px, -pz),
      ba = Math.atan2(-bx, -bz);
    const weight = mix(0.755, 0.605, close) - narrow * 0.14;
    const bearing = pa + turn(ba - pa) * weight;
    const focus = this.turnTo.move(
      zoom ? bearing : this.turnTo.value + turn(bearing - this.turnTo.value),
      33,
      dt,
      zoom,
    );
    const sn = Math.sin(focus),
      cs = Math.cos(focus);
    // Frame boots and crown as angular bounds. Plan the lift from the boss's
    // visible crouch so the horizon stays calm on takeoff and landing.
    const near = Math.max(120, -px * sn - pz * cs);
    const far = Math.max(152, -bx * sn - bz * cs);
    const below = Math.atan2(alt, near);
    const above = Math.atan2(439 + 195 * flying + 38 * s.blaze + 57 * counterpan - alt, far);
    const feet = touch ? 0.6 : 0.683;
    const crown = 0.93;
    const fit = 2 * Math.atan((Math.tan(0.5 * (above + below)) * 2) / (feet + crown));
    const goalFov = 51.4 + close * 6.6 + narrow * 8 + flying * 4.5 + ascent * 2.3 + (touch ? 4 : 0);
    const fov = this.lens.move(Math.min(71, Math.max(goalFov, MathUtils.radToDeg(fit))), 12, dt, zoom);
    const y = Math.tan(MathUtils.degToRad(fov / 2));
    const low = below - Math.atan(y * feet),
      high = Math.atan(y * crown) - above;
    const center = (low + high) * 0.5;
    const level = low > high ? center : clamp(low + 0.014, low, high);
    const target = this.pitch.move(level - 0.019 * ascent + 0.071 * ending, 14, dt, zoom);
    const span = reach + 0.53 * dist;
    look.set(cam.position.x - sn * span, alt - Math.tan(target) * span, cam.position.z - cs * span);
    cam.fov = fov;
    if (intro > 0) {
      const blend = ease(intro * 1.18);
      goal.set(s.bx + 95 + 161 * (1 - intro), 232 + 25 * intro, s.bz + 329 + 121 * narrow);
      cam.position.lerp(goal, blend);
      scenePoint(goal, w.saint.head);
      goal.y -= 27;
      look.lerp(goal, blend);
      cam.fov = mix(cam.fov, 43 + narrow * 24, blend);
    }
    cam.lookAt(look);
    if (!steady && shock > 0.05) {
      // An impact impulse decays with the event envelope, including during
      // hit stop. This clock keeps moving while the weapon is in contact.
      const t = this.lastTime;
      cam.translateX(Math.sin(t * 59) * shock * 0.24);
      cam.translateY((Math.cos(t * 43) * 0.16 + 0.16) * shock);
      cam.translateZ(shock * 0.81);
      cam.rotateZ(0.00042 * shock * Math.cos(t * 54));
    }
    cam.updateProjectionMatrix();
    this.lastTime = Math.max(this.lastTime + dt, elapsed);
    this.snap = false;
  }
}
