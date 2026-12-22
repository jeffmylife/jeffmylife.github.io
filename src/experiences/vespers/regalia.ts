import {
  Forge,
  black,
  edge,
  gilding,
  gold,
  moon,
  silver,
  steel,
  tau,
  randomSequence,
  type P,
  type Pigment,
} from "./forge";

const antique: Pigment = [0x97623b, 0.76, 0.47];
const alloy: Pigment = [0x493832, 0.61, 0.46];
const dark: Pigment = [0x2a2630, 0.61, 0.54];
const ruby: Pigment = [0xc30804, 0.12, 0.18, 1.34];
const ash: Pigment = [0x413738, 0.14, 0.9];

// The two headdresses share an eight-pointed star with the stone underfoot.
function star(a: Forge, p: P, r: number, gem: Pigment) {
  const [x, y, z] = p;
  const sign = Math.sign(z);
  for (let i = 0; i < 8; i++) {
    const u = (tau * i) / 8;
    const tip = r * (i % 2 ? 0.81 : i % 4 ? 1.16 : 1.49);
    a.tube([p, [x + tip * Math.sin(u), y + tip * Math.cos(u), z + 0.35 * sign]], [r * 0.23, 0.031], gold, 4);
  }
  a.ring([x, y, z + sign * 0.22], r * 0.42, r * 0.083, gilding, undefined, 15);
  a.oval([x, y, z + sign * 0.44], [0.287 * r, 0.393 * r, 0.28 * r], gem, undefined, 8);
}

export function headdress(mage: boolean) {
  const a = new Forge();
  if (mage) {
    // A pierced circlet and two pin chains are sewn to the edge of the hood.
    for (const sign of [-1, 1]) {
      const line: P[] = [
        [sign * 7.6, -3, 2],
        [sign * 7, 1, -5],
        [sign * 5.4, 4, -7.8],
        [0, 7, -8.51],
      ];
      a.tube(line, [0.71, 0.61, 0.31, 0.47], antique, 5, 14);
      a.tube(
        line.map(([x, y, z]): P => [x, y - 1.04, z - 0.45]),
        0.21,
        silver,
        4,
        14,
      );
      a.oval([sign * 7.8, -2.7, 2], [1.25, 2.09, 1.7], gold);
      a.oval([sign * 8.36, -2.7, 2.54], [1.09, 1.4, 1.06], moon);
      a.tube(
        [
          [sign * 8.2, -3.1, 2.8],
          [sign * 9.26, -7.7, 1],
          [sign * 8.7, -12.1, 2.1],
        ],
        0.18,
        gold,
        4,
        10,
      );
      a.oval([sign * 8.7, -12, 2.1], [0.56, 1.86, 0.54], edge);
    }
    star(a, [0, 5.97, -9.27], 2.4, moon);
    return a;
  }
  // A swept sallet with a reinforced comb and gold-edged temple plates.
  a.band(1.1, 9.07, 11.43, 1.21, alloy, -0.48, 1.83, 32);
  a.band(1.61, 9.14, 11.51, 0.4, gold, -0.48, 1.83, 32);
  a.band(-4.4, 7.97, 10.57, 0.76, antique, -0.83, 2.42, 32);
  const spine: P[] = [
    [0, 0.27, 11.51],
    [0, 6.2, 8.51],
    [0, 11.94, 3.13],
    [0, 12.88, -2],
    [0, 10.8, -7.83],
    [0, 6.42, -11.18],
    [0, -3.6, -11.73],
  ];
  a.tube(spine, [0.24, 0.78, 0.9, 1.22, 0.9, 0.63, 0.15], antique, 6, 29);
  a.tube(
    spine.map(([x, y, z]): P => [x, y + 0.69, z - 0.14]),
    [0.25, 0.49, 0.39, 0.08],
    gilding,
    5,
    29,
  );
  for (const side of [-1, 1]) {
    const stud: P = [side * 8.9, 0.6, -2.11];
    a.oval(stud, [1.81, 3.91, 3.16], alloy);
    a.oval([side * 10, 0.48, -2.61], [1.66, 2.41, 2.42], gold);
    a.oval([side * 11.29, 0.48, -2.61], [0.98, 1.59, 1.43], ruby);
    for (let i = 0; i < 4; i++) {
      const x = side * (9.38 + i * 0.41);
      const finish = 15.44 - i * 3.78;
      const root: P = [x, -1.6, -3.9],
        tip: P = [side * (13.9 + 1.41 * i), finish, -18.6 + i * 0.86];
      const petal: P[] = [
        root,
        [x + side * 0.17, 3 - i, -8.6],
        [side * (11.8 + 0.79 * i), finish * 0.55, -13.72 + i * 0.61],
        tip,
      ];
      a.tube(petal, [0.39, 2.54, 1.63, 0.03], i % 2 ? steel : dark, 6, 15, 0.13);
      a.tube(
        petal.map(([x, y, z], j): P => [x + side * (j === 1 ? 2.3 : j === 2 ? 1.51 : 0), y + 0.11, z]),
        [0.16, 0.42, 0.37, 0.03],
        gold,
        4,
        13,
      );
    }
    for (let j = 0; j < 4; j++) {
      a.tube(
        [
          [side * 7.2, -2 + 1.13 * j, 8 - j * 0.32],
          [side * 8.8, 1 + j, 2],
          [side * 7.94, 4.83 + j, -3.53],
          [side * 4.5, 7.41 + j * 0.72, -8.3],
        ],
        0.211,
        antique,
        4,
        9,
      );
    }
  }
  star(a, [0, 1.54, -11.91], 3.1, ruby);
  return a;
}

// Single batched, torso-bound gorget. The shoulder tips are separate from
// the moving plates of the arm so they can overlap as the elbow lifts.
export function collar(mage: boolean) {
  const a = new Forge();
  const random = randomSequence(mage ? 514 : 614);
  if (!mage) {
    for (let i = 0; i < 78; i++) {
      const t = (i * tau) / 78,
        dx = Math.sin(t),
        dz = Math.cos(t);
      const k = random(),
        spread = 5 + 4 * random();
      const y = 3.1 + 2.1 * k;
      const tip: P = [dx * (19 + spread), y - 4 - 8 * random(), dz * (14 + spread * 0.42) - 2];
      a.tube(
        [[dx * 10, -4, dz * 11], [dx * 14, y, dz * 13], [dx * 18, y + random(), dz * 15], tip],
        [2.79, 2.37, 1.64, 0.11],
        i % 4 === 0 ? ash : i % 2 ? dark : black,
        5,
        5,
      );
    }
  }
  for (const sign of [-1, 1]) {
    const z = mage ? -16.34 : -17.97;
    const start: P = [sign * 18.33, 1.1, -5.21];
    for (let j = 0; j < 2; j++) {
      const path: P[] = [
        start,
        [sign * 17, -1.27, -11.84],
        [sign * 12.14, -3.24 - j * 1.74, z + 0.17],
        [sign * 5.2, -4.42 - 2.42 * j, z - 1.65],
        [0, -5.12 - 3.21 * j, z - 2],
      ];
      a.tube(path, j ? 0.3 : 0.65, j ? silver : antique, 5, 17);
      for (let i = 1; i < 8; i++) {
        const k = i / 8,
          x = sign * (15 - 15 * k);
        a.oval(
          [x, -2.13 - (3.25 + 3.21 * j) * Math.sin(k * 1.4), z + 0.21 - 2.13 * k],
          [0.5, 0.51, 0.46],
          gilding,
          undefined,
          5,
        );
      }
    }
    a.oval([sign * 15.76, 0.54, -13.41], [3.31, 3.61, 0.95], antique);
    star(a, [sign * 15.86, 0.44, -14.41], 2.91, mage ? moon : ruby);
  }
  star(a, [0, -6.33, mage ? -18.6 : -20.37], 4.14, mage ? moon : ruby);
  return a;
}
