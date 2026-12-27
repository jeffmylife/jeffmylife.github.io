import { Color, Vector3 } from "three";
import { clamp, mix, smooth } from "./noise";

type Tone = [number, number, number];
interface Key {
  at: number; // height of the sun, as the sine of its angle
  zenith: Tone;
  horizon: Tone;
  glow: Tone;
  sun: Tone;
  mist: number;
}
const keys: Key[] = [
  {
    at: -0.3,
    zenith: [0.0075, 0.0135, 0.03],
    horizon: [0.02, 0.036, 0.056],
    glow: [0, 0, 0],
    sun: [0, 0, 0],
    mist: 1.5,
  },
  {
    at: -0.13,
    zenith: [0.014, 0.027, 0.066],
    horizon: [0.06, 0.082, 0.13],
    glow: [0.1, 0.04, 0.035],
    sun: [0, 0, 0],
    mist: 1.6,
  },
  {
    at: -0.03,
    zenith: [0.05, 0.092, 0.2],
    horizon: [0.27, 0.215, 0.24],
    glow: [0.62, 0.24, 0.1],
    sun: [0.35, 0.09, 0.025],
    mist: 1.5,
  },
  {
    at: 0.07,
    zenith: [0.115, 0.19, 0.36],
    horizon: [0.62, 0.45, 0.31],
    glow: [1.05, 0.5, 0.17],
    sun: [3.3, 1.48, 0.52],
    mist: 1.25,
  },
  {
    at: 0.26,
    zenith: [0.15, 0.275, 0.56],
    horizon: [0.66, 0.62, 0.56],
    glow: [0.62, 0.42, 0.22],
    sun: [4.6, 3.15, 1.85],
    mist: 0.8,
  },
  {
    at: 0.62,
    zenith: [0.125, 0.285, 0.66],
    horizon: [0.53, 0.64, 0.74],
    glow: [0.24, 0.2, 0.14],
    sun: [4.9, 4.1, 3.05],
    mist: 0.62,
  },
  {
    at: 1,
    zenith: [0.11, 0.27, 0.66],
    horizon: [0.5, 0.63, 0.76],
    glow: [0.18, 0.16, 0.12],
    sun: [5, 4.4, 3.5],
    mist: 0.58,
  },
];

// The sky at any hour. Everything that is lit takes its colours from here.
export class Hours {
  readonly sun = new Vector3();
  readonly moon = new Vector3();
  readonly light = new Vector3();
  readonly lightCol = new Color();
  readonly zenith = new Color();
  readonly horizon = new Color();
  readonly glow = new Color();
  night = 0;
  mist = 1;
  // How bright the open air is, for the eye to adapt to.
  level = 1;

  // `time` counts hours since the first midnight.
  set(time: number) {
    const a = ((time - 6) / 24) * Math.PI * 2;
    this.sun.set(Math.cos(a) * 0.93, Math.sin(a) * 0.86 + 0.02, Math.sin(a) * 0.36 + 0.22).normalize();
    const b = ((time - 18.4) / 24) * Math.PI * 2;
    this.moon
      .set(Math.cos(b) * 0.82, Math.abs(Math.sin(b)) * 0.6 + 0.3, -0.5 + Math.sin(b) * 0.2)
      .normalize();
    const e = this.sun.y;
    let i = 0;
    while (i < keys.length - 2 && keys[i + 1].at < e) i++;
    const p = keys[i],
      q = keys[i + 1],
      t = smooth(p.at, q.at, e);
    const blend = (c: Color, k: "zenith" | "horizon" | "glow" | "sun") =>
      c.setRGB(mix(p[k][0], q[k][0], t), mix(p[k][1], q[k][1], t), mix(p[k][2], q[k][2], t));
    blend(this.zenith, "zenith");
    blend(this.horizon, "horizon");
    blend(this.glow, "glow");
    this.mist = mix(p.mist, q.mist, t);
    this.night = smooth(0.02, -0.16, e);
    // The moon takes over only once the sun has faded to nothing.
    const moonlight = smooth(-0.075, -0.17, e);
    if (moonlight > 0) {
      this.light.copy(this.moon);
      this.lightCol.setRGB(0.2 * moonlight, 0.29 * moonlight, 0.42 * moonlight);
    } else {
      this.light.copy(this.sun);
      this.light.y = Math.max(this.light.y, 0.035);
      this.light.normalize();
      blend(this.lightCol, "sun").multiplyScalar(smooth(-0.07, 0.03, e));
    }
    this.level = clamp(
      (this.zenith.g + this.horizon.g) * 0.55 + this.lightCol.g * Math.max(this.light.y, 0.12) * 0.42,
      0.012,
      2,
    );
  }
}
