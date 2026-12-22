import {
  Forge,
  black,
  bronze,
  ember,
  fire,
  gilding,
  gold,
  mail,
  randomSequence,
  tau,
  type P,
  type Pigment,
} from "./forge";

export type Role = "saint" | "knight" | "mage";
const ebony: Pigment = [0x291f1b, 0.33, 0.64];
const antique: Pigment = [0x705038, 0.18, 0.58];
const sable: Pigment = [0x292329, 0.16, 0.64];
const velvet: Pigment = [0x8b1513, 0.07, 0.79];

// An embroidered funeral hood under the bone mask. The antlers sweep
// backwards out of the halo, with chipped tines and fluted bark.
export function crown() {
  const a = new Forge();
  const random = randomSequence(7301);
  a.shell(
    [
      [-26, 15, 12, -12, 4],
      [-19, 15, 14, -9],
      [-7, 13, 13, -6],
      [6, 12, 13, -5],
      [12, 9, 11, -3],
      [14, 5, 6, -1],
      [15, 0.1, 0.1, -1],
    ],
    sable,
    60,
    13,
    0.19,
  );
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const x = (13.7 - i * 0.95) * sign;
      a.tube(
        [
          [x, 7, 2 - i],
          [x + sign * 1.5, -5, -2 - i],
          [x + sign * 3, -21, -5 - i * 1.35],
          [x + sign * (4 + random() * 9), -37 + 10 * random(), -8 - i * 1.4],
        ],
        [1.6, 2.5, 2.3, 0.13],
        i % 3 ? sable : black,
        5,
        9,
      );
    }
    for (let i = 0; i < 10; i++) {
      const x = sign * (4.9 + i * 1.03);
      const len = 27 + random() * 14;
      const z = 6.7 - i * 0.68;
      a.tube(
        [
          [x, 11, z - 2],
          [x * 1.12, 1, z],
          [x * 1.27, -10, z - 1],
          [x * 1.43, -21, z - 7],
          [x * 1.53, -len, z - 10],
        ],
        [1.1, 0.96 + random(), 1.48 + random(), 2.1, 0.09],
        i % 2 ? sable : black,
        7,
        14,
        0.28,
      );
    }
    const asym = sign > 0 ? 1 : 0.86;
    function horn(pts: P[], radii: number[]) {
      const path: P[] = pts.map(([x, y, z], i) => [
        x * sign,
        y * asym + i * random() * 0.6,
        z + sign * random() * 2,
      ]);
      a.tube(path, radii, ebony, 13, pts.length * 4, 0.19);
      for (let j = 0; j < 5; j++) {
        const t = (j * tau) / 5;
        const ridges: P[] = path.map(([x, y, z], i) => [
          x - radii[i] * 0.32 * Math.cos(t),
          y + radii[i] * 0.79 * Math.cos(t),
          z + radii[i] * 0.85 * Math.sin(t),
        ]);
        a.tube(
          ridges,
          radii.map((r) => r * (0.12 + random() * 0.09)),
          j % 2 ? antique : ebony,
          4,
          pts.length * 3,
        );
      }
    }
    horn(
      [
        [7, 8, 11],
        [10, 14, 10],
        [18, 21, 7],
        [28, 24, 4],
        [38, 28, -2],
        [45, 34, -13],
        [46, 43, -20],
      ],
      [4.3, 4.45, 3.55, 3.2, 2.6, 1.55, 0.025],
    );
    horn(
      [
        [13, 17, 9],
        [14, 23, 10],
        [15, 29, 13],
        [13, 35, 18],
      ],
      [3, 2.12, 1.2, 0.03],
    );
    horn(
      [
        [21, 22, 6],
        [27, 29, 3],
        [28, 36, -1],
        [25, 45, -2],
      ],
      [2.92, 2, 1.15, 0.035],
    );
    horn(
      [
        [30, 25, 3],
        [37, 31, 4],
        [37.5, 39, 7],
        [41, 44, 9],
      ],
      [2.43, 1.71, 0.91, 0.05],
    );
    horn(
      [
        [37, 28, 0],
        [47, 29, -1],
        [55, 33, 0],
        [60, 38, 6],
      ],
      [2.55, 1.62, 0.88, 0.05],
    );
    horn(
      [
        [21, 21, 7],
        [27, 20, 13],
        [32, 23, 21],
        [35, 28, 24],
      ],
      [1.92, 1.76, 0.97, 0.04],
    );
    horn(
      [
        [42, 32, -10],
        [50, 34, -17],
        [56, 38, -23],
      ],
      [1.8, 1.03, 0.03],
    );
    for (let j = 0; j < 3; j++)
      a.ring(
        [sign * (10 + j * 0.66), 14 + j * 0.83, 10 - j * 0.37],
        4.54 - j * 0.18,
        0.42,
        bronze,
        [1.36, 0, -sign * 0.62],
        14,
      );
    a.oval([sign * 9.9, 0.55, 15], [0.72, 0.54, 0.5], ember);
  }
  // A broken diadem follows the ridge of the bone. Its two jaws stop at
  // the orbital sockets so the glowing eyes remain visible at a distance.
  const ruby: Pigment = [0xab1b0b, 0.23, 0.24, 0.97];
  for (const sign of [-1, 1]) {
    a.tube(
      [
        [0, 2, 20.1],
        [sign * 3, 5, 19.7],
        [sign * 6, 7.6, 18.6],
        [sign * 9.5, 8, 16.6],
        [sign * 12, 10, 12],
      ],
      [0.57, 0.76, 0.62, 0.8, 0.24],
      bronze,
      6,
      19,
    );
    a.tube(
      [
        [0, 0.5, 19.9],
        [sign * 4, 3.3, 19.5],
        [sign * 7.7, 5.6, 18],
        [sign * 10.6, 8.1, 15],
      ],
      [1, 0.24, 0.29, 0.03],
      gilding,
      5,
      15,
    );
    a.tube(
      [
        [0, -10, 23.3],
        [sign * 1.2, -3, 20.6],
        [sign * 3, 3.6, 20.3],
        [sign * 1.9, 7, 19.7],
        [0, 12.6, 18.2],
      ],
      [0.034, 0.29, 0.4, 0.33, 0.047],
      bronze,
      5,
      17,
    );
    for (let i = 0; i < 5; i++) {
      const u = i / 4;
      const x = sign * (2.42 + u * 7.4);
      const z = 19.5 - u * 2.4;
      const h = 9.4 + 3 * u;
      a.tube(
        [
          [x, h - 5, z],
          [x, h, z - 1],
          [x * 1.16, h + 5 + (i % 2) * 5.3, z - 0.5],
        ],
        [0.3, 0.62, 0.04],
        i % 2 ? gold : bronze,
        5,
      );
      a.oval([x, 5.1 + u * 3.1, z], [0.49, 0.52, 0.53], gilding, undefined, 5);
    }
    for (let i = 0; i < 4; i++) {
      const x = sign * (6.6 + 0.74 * i);
      const length = 9 + i * 5.7;
      const zz = 15 - i * 0.52;
      a.tube(
        [
          [x, -6, zz],
          [x * 1.27, -10, zz],
          [x * 1.35, -length - 6, zz - 1],
        ],
        [0.17, 0.21, 0.09],
        bronze,
        4,
      );
      a.oval([x * 1.35, -length - 6, zz - 1], [0.61, 1.12, 0.68], i % 2 ? gold : ruby, undefined, 6);
    }
  }
  a.oval([0, 4.9, 20.35], [1.45, 3.1, 1.02], bronze);
  a.oval([0, 4.9, 21.1], [0.83, 1.92, 0.67], ruby);
  return a;
}

export function stole() {
  const a = new Forge();
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const x = sign * (0.79 * i + 10.7);
      const z = 8.3 - i * 1.46;
      a.tube(
        [
          [x, -6, z + 7],
          [x * 1.2, 5, z + 4],
          [x * 1.58, 13 - i * 0.7, z],
          [x * 1.96, 11 - i * 0.77, z - 5],
          [x * 1.93, 2 - i * 1.24, z - 15],
        ],
        [2.3, 2.5, 2.08, 1.94, 0.21],
        i === 0 ? bronze : velvet,
        8,
        13,
        0.14,
      );
    }
    a.oval([sign * 15.9, 1, 15.9], [3.8, 4.6, 1.7], bronze);
    a.ring([sign * 15.9, 1, 17.3], 3.3, 0.44, gilding);
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      a.ring(
        [sign * (14.7 - 14.7 * t), -3 - 10 * (2 * t - t * t), 16.8 + t * 6],
        1.11,
        0.23,
        i % 3 ? bronze : gold,
        [0.3, i % 2 ? 1.13 : 0.02, -0.6 * sign],
        8,
      );
    }
  }
  a.oval([0, -13, 19.1], [2, 2, 1.5], mail);
  // Ragged layered ermine and long hackles interrupt the hard shoulder
  // line. Avoid a regular ring of spikes when the saint leans forward.
  const rng = randomSequence(813);
  const ivory: Pigment = [0x857667, 0.13, 0.83];
  const umber: Pigment = [0x352b26, 0.11, 0.91];
  const slate: Pigment = [0x17171b, 0.04, 0.79];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 147; i++) {
      const u = rng(),
        layer = rng(),
        k = rng();
      const x = side * (10 + u * 12.4),
        y = 2 + layer * 5 + 2 * rng();
      const z = -15 + 23 * k,
        reach = 5 + 8 * layer + 10 * rng();
      const raised = 8 * layer + 2 * rng();
      const paint = rng() < 0.065 ? ivory : rng() < 0.27 ? umber : slate;
      a.tube(
        [
          [x, y, z],
          [x * 1.19, y + 4 + raised * 0.37, z - 2],
          [x + side * reach * 0.6, y + raised + 2, z - 7],
          [x + side * reach, y + raised + 2 - layer * 5 - k * 7, z - reach * 0.72],
        ],
        [2.8, 2.15, 1.2, 0.045],
        paint,
        4,
      );
    }
    for (let i = 0; i < 18; i++) {
      const v = i / 17,
        sign = side;
      const ox = sign * (15 + 5 * v);
      const z = 9 - 11 * v;
      const len = rng() * 12 + 8;
      a.tube(
        [
          [ox, 3, z],
          [ox + 3.5 * sign, 5, z + 2],
          [ox + sign * 7, 3.9, z + 2],
          [ox + sign * (6 + rng() * 6), -len, z - len * 0.23],
        ],
        [1, 2.05, 1.4, 0.02],
        i % 6 === 0 ? ivory : umber,
        4,
        7,
      );
    }
    // Cloak brooch with a scalloped aureole.
    const x = side * 15.9;
    a.oval([x, 1, 17.65], [2.41, 2.41, 0.89], bronze);
    a.oval([x, 1, 18.16], [1.22, 1.74, 0.89], ember);
    for (let i = 0; i < 13; i++) {
      const t = (tau * i) / 13;
      a.oval([x + 2.58 * Math.cos(t), 1 + 2.58 * Math.sin(t), 17.8], [0.51, 0.51, 0.42], gold, undefined, 5);
    }
  }
  return a;
}

export function halo() {
  const a = new Forge();
  for (const r of [29, 30, 31, 48.4, 49.3, 50]) {
    a.ring(
      [0, 0, 0.31],
      r,
      r === 30 ? 0.86 : 0.46,
      r === 29 ? fire : r === 49.3 ? bronze : gold,
      undefined,
      96,
    );
  }
  a.ring([0, 0, -0.72], 30.3, 1.45, bronze, undefined, 96);
  a.ring([0, 0, -0.64], 49.2, 1.61, bronze, undefined, 96);
  const point = (t: number, r: number, z: number): P => [Math.sin(t) * r, Math.cos(t) * r, z];
  for (let i = 0; i < 72; i++) {
    const t = (i * tau) / 72;
    const n = i % 9 === 0 ? 71 : i % 3 === 0 ? 60 : i % 2 === 0 ? 54 : 52;
    const w = i % 3 === 0 ? 1.09 : 0.37;
    a.tube(
      [point(t, 49, 0), point(t, 51, 0), point(t, n, 0)],
      [w, w * 0.71, 0.014],
      i % 2 ? bronze : gold,
      5,
    );
    a.tube(
      [point(t, 29, 0), point(t, i % 3 === 0 ? 22 : 25, 0.2)],
      [i % 3 === 0 ? 0.72 : 0.24, 0.014],
      i % 3 === 0 ? gold : bronze,
      4,
    );
    if (i % 3 === 0) {
      a.tube(
        [point(t - 0.025, 49, 0), point(t, 53, 0), point(t + 0.025, 49, 0)],
        [0.53, 0.69, 0.53],
        bronze,
        5,
      );
      a.oval(point(t, 50.5, 0.2), [0.57, 0.57, 0.57], antique, undefined, 5);
    }
  }
  return a;
}
export function bell() {
  const a = new Forge();
  a.shell(
    [
      [-20, 10, 10],
      [-17, 9, 9],
      [-13, 7, 7],
      [-4, 5, 5],
      [-2, 3, 3],
      [0, 0.5, 0.5],
    ],
    bronze,
    12,
    6,
  );
  a.band(-18, 10, 10, 1.82, gold);
  a.band(-11, 6.8, 6.8, 1.39, gilding);
  a.oval([0, -19, 0], [2.45, 4.3, 2.45], gold);
  a.ring([0, 1, 0], 2, 1, bronze);
  return a;
}
