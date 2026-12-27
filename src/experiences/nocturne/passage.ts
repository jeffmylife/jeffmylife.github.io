import { Forge, bronze, gold, tau, randomSequence, type P } from "../vespers/forge";
import { choir } from "./places";
import { candles } from "./relics";
import { Workshop, brass, front, pale, paleFire, pitch, pi, rock, sides, slate, trim } from "./workshop";

// Narrow the field of view naturally before the first view of the nave.
// A second open arcade on the other arm leads out toward the great bell.
export function passages(w: Workshop) {
  const west = new Forge(),
    h = choir;
  const axes = [-25.8, -21.13, -16.46, -11.79];
  for (const u of axes) {
    w.span(u, h - 0.11, -40, 5.26, 5.84, pi / 2, false, "crypt");
    for (const sign of sides) w.tower(u, h - 0.72, -40 + sign * 2.63, 8.91, 0.499, "crypt");
  }
  for (let i = 1; i < axes.length; i++) {
    const x = (axes[i] + axes[i - 1]) * 0.5;
    west.block([x, 5.83, -40], [4.67, 1.54, 5.15], slate);
    for (const s of sides) {
      const z = -40 + s * 2.51,
        face = s === 1 ? pi : 0;
      west.block([x, 2.24, z], [4.69, 6.89, 0.44], pitch);
      west.block([x, 0.39, z - 0.21 * s], [4.67, 0.65, 0.42], rock);
      west.block([x, 0.716, z - 0.235 * s], [4.68, 0.084, 0.47], trim);
      w.panel(w.relief, x, h + 1.76, z - 0.23 * s, 4.336, 1.589, face);
      for (const y of [0.961, 2.589, 2.76, 3.418]) {
        west.block([x, y, z - 0.228 * s], [4.66, 0.091, 0.123], y === 2.76 || y === 0.961 ? trim : slate);
      }
      west.block([x, 3.06, z - 0.24 * s], [3.77, 0.47, 0.128], slate);
      for (let j = 0; j < 9; j++) {
        const pos = x + (j - 4) * 0.412;
        west.block([pos, 3.06, z - 0.321 * s], [0.094, 0.096, 0.057], brass, [0, 0, pi * 0.25]);
      }
      for (let j = -2; j <= 2; j++) w.lighting.map.contact(x + j, -40 + s * 1.78, 2.1, 0.94);
      if ((i + s + 3) % 2 === 1) continue;
      w.instance(
        "crypt",
        () => candles(12, 1.05, 0.177, 799),
        [x + 0.45 * s, h + 0.76, z - 0.32 * s],
        1,
        face,
        "vault",
        false,
        24,
      );
      w.lighting.map.light(x + 0.45 * s, z - 0.46 * s, 2.63, 1.16);
      w.light(x + 0.48 * s, h + 1.09, z - 0.34 * s, 0.105, 0, false);
    }
    for (const s of sides)
      for (const j of sides) {
        const u = x + s * 2.335,
          v = -40 + j * 2.49;
        const path: P[] = [
          [u, 3.04, v],
          [x + s * 1.93, 4.12, -40 + j * 1.786],
          [x, 5.137, -40],
        ];
        west.tube(path, 0.153, rock, 7, 9);
        west.tube(
          path.map(([a, b, c]): P => [a, b - 0.13, c]),
          0.035,
          trim,
          6,
          9,
        );
      }
    west.ring([x, 4.966, -40], 0.34, 0.059, brass, front);
    west.tube(
      [
        [x, 5.148, -40],
        [x, 4.153, -40],
      ],
      0.016,
      bronze,
    );
    west.oval([x, 4.151, -40], [0.077, 0.09, 0.077], paleFire);
  }
  w.add(west, 0, h);
  // Wind chimes of different lengths suspended above the opposite arm.
  const east = new Forge();
  const random = randomSequence(39207);
  for (const u of [15.08, 21.83]) {
    for (const s of sides) w.tower(u, h - 0.76, -40 + 2.62 * s, 9.85, 0.519, "chimes");
    w.span(u, h - 0.6, -40, 5.24, 6.7, pi / 2, false, "chimes");
    for (let j = -4; j <= 4; j++) {
      const z = -40 + j * 0.441,
        y = 3.97 + 0.77 * random() - 0.164 * Math.abs(j);
      east.tube(
        [
          [u, 6.11 - 0.48 * Math.abs(j), z],
          [u, y, z],
        ],
        0.0124,
        brass,
        5,
      );
      east.tube(
        [
          [u, y, z],
          [u, y - 0.277, z],
          [u, y - 0.377, z],
        ],
        [0.044, 0.058, 0.134],
        j % 3 ? trim : pale,
        7,
      );
      east.oval([u, y - 0.382, z], [0.059, 0.064, 0.059], paleFire);
    }
  }
  w.add(east, 0, h, 0, 0, true);
}

export function pavement(w: Workshop) {
  const detail = new Forge(),
    random = randomSequence(78351);
  for (const sign of sides) {
    for (const z of [18.77, 30.61, 42.48]) {
      const x = 2.86 * sign;
      detail.block([x, -0.019, z], [0.087, 0.004, 11.85], brass);
      detail.block([x + 0.19 * sign, -0.019, z], [0.023, 0.004, 11.85], trim);
      for (let i = 0; i < 18; i++) {
        const t = z - 5.63 + i * 0.657;
        detail.block([x, -0.016, t], [0.102, 0.006, 0.102], trim, [0, pi * 0.25, 0]);
      }
    }
    // Rain-worn fragments and scattered votives along the low parapets.
    for (let i = 0; i < 140; i++) {
      const x = sign * (3.11 + 0.83 * random()),
        z = 12.74 + 36.7 * random();
      const k = 0.03 + 0.203 * random() ** 2;
      detail.rubble(
        [x, -0.026, z],
        [k, k * (0.33 + 0.61 * random()), k * 1.6],
        tau * random(),
        random() < 0.6 ? rock : slate,
        random,
      );
    }
    for (const z of [15.3, 21.86, 31.15, 38.64, 46.61]) {
      w.instance(
        "roadwax",
        () => candles(11, 0.34, 1.8, 17),
        [sign * 3.69, -0.023, z],
        0.71,
        0,
        "road",
        false,
        13,
      );
      w.lighting.map.light(sign * 3.69, z, 1.84, 1.55);
    }
    for (const z of [-28.3, -35.7, -43.1, -50.5]) {
      detail.block([sign * 3.59, choir + 0.007, z], [0.069, 0.012, 7.39], trim);
      detail.block([sign * 3.83, choir + 0.009, z], [0.027, 0.016, 7.38], brass);
      for (let i = 0; i < 10; i++)
        detail.block([sign * 3.73, choir + 0.008, z + i * 0.738 - 3.32], [0.133, 0.011, 0.138], bronze, [
          0,
          pi / 4,
          0,
        ]);
    }
  }
  for (const z of [16.26, 26.77, 37.36, 47.91]) {
    for (const r of [0.441, 0.491, 0.739]) detail.ring([0, -0.019, z], r, 0.013, trim, front, 32);
    // Phases of the moon, set into the road from new to full.
    for (let i = 0; i < 8; i++) {
      const t = (tau * i) / 8;
      detail.ring(
        [Math.sin(t) * 0.615, -0.017, z + Math.cos(t) * 0.615],
        0.075,
        0.011,
        i % 2 ? brass : gold,
        front,
        18,
      );
    }
  }
  for (const r of [1.33, 1.58, 3.25, 3.41]) detail.ring([0, choir + 0.006, -40], r, 0.017, trim, front, 88);
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    const p = (u: number, s: number): P => [Math.sin(a + s) * u, choir + 0.009, -40 + Math.cos(a + s) * u];
    detail.tube(
      [p(1.59, -0.105), p(2.3, -0.1), p(2.86, 0), p(2.3, 0.1), p(1.59, 0.105)],
      0.02,
      i % 3 ? brass : gold,
      4,
      14,
    );
  }
  w.add(detail, 0, 0, 0, 0, false, false);
}
