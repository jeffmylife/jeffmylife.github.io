import { Vector3 } from "three";
import { clamp } from "../vespers/forge";
import { places } from "./places";
import type { Whale } from "./whale";

export type Pose = { position: Vector3; target: Vector3 };

// The flight into morning. Offsets are metres to the whale's right, above
// it and ahead of it. The last leg returns to the start of the road.
const shots: [at: number, eye: [number, number, number], look: [number, number, number]][] = [
  [0, [-31, -13, 33], [0, 1, 7]],
  [7, [-23, -5, 25], [0, 0, 8]],
  [14, [-17, 3.5, 15], [2, 1, 9]],
  [20, [-9, 13, -7], [0, 3, 30]],
  [27, [-2, 14.5, -21], [1, 3, 40]],
  [34, [8, 17, -38], [0, 4, 36]],
  [42, [10, 20, -46], [0, 6, 40]],
];
export const ascentLength = 45;
const homeward = 33.5;

export class Ascent {
  private readonly right = new Vector3();
  private readonly home = new Vector3();
  private readonly homeLook = new Vector3();
  readonly pose: Pose = { position: new Vector3(), target: new Vector3() };
  time = 0;

  private channel(t: number, which: 1 | 2, axis: number) {
    let i = 0;
    while (i < shots.length - 2 && t > shots[i + 1][0]) i++;
    const a = shots[Math.max(0, i - 1)],
      b = shots[i],
      c = shots[i + 1],
      d = shots[Math.min(shots.length - 1, i + 2)];
    const h = c[0] - b[0],
      u = clamp((t - b[0]) / h);
    const m = i ? ((c[which][axis] - a[which][axis]) * h) / (c[0] - a[0]) : 0;
    const n = d === c ? 0 : ((d[which][axis] - b[which][axis]) * h) / (d[0] - b[0]);
    const v = b[which][axis],
      w = c[which][axis];
    return v + u * (1 - u) ** 2 * m + (3 - 2 * u) * u * u * (w - v) + u * u * (u - 1) * n;
  }

  // True once the camera is standing on the road again.
  update(dt: number, whale: Whale) {
    this.time += dt;
    const t = this.time,
      { position, target } = this.pose;
    this.right.set(-whale.heading.z, 0, whale.heading.x);
    for (const [out, which] of [
      [position, 1],
      [target, 2],
    ] as const) {
      out
        .copy(whale.position)
        .addScaledVector(this.right, this.channel(t, which, 0))
        .addScaledVector(whale.heading, this.channel(t, which, 2));
      out.y += this.channel(t, which, 1);
    }
    const [x, z, yaw, pitch] = places[0].view;
    const k = clamp((t - homeward) / (ascentLength - homeward));
    if (k > 0) {
      // Travel first, then settle straight down between the two arches.
      const across = clamp(k / 0.72),
        down = clamp((k - 0.2) / 0.8);
      const e = across ** 3 * (across * (across * 6 - 15) + 10),
        f = down ** 3 * (down * (down * 6 - 15) + 10);
      this.home.set(x, 58 + (1.635 - 58) * f, z);
      const high = position.y;
      position.lerp(this.home, e);
      position.y = high + (this.home.y - high) * Math.max(e * (1 - f), f);
      this.homeLook.set(
        x + Math.sin(yaw) * 60,
        position.y + Math.tan(pitch) * 60 * f - 9 * (1 - f),
        z - Math.cos(yaw) * 60,
      );
      target.lerp(this.homeLook, e);
    }
    return t >= ascentLength;
  }
}
