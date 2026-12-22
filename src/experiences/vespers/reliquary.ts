import {
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  type MeshStandardMaterial,
  type Texture,
} from "three";
import { Forge, black, bronze, gold, mail, steel, tau, randomSequence, type Pigment, type P } from "./forge";

const recess: Pigment = [0x151823, 0.26, 0.71];
const oxidized: Pigment = [0x574836, 0.71, 0.49];
const lead: Pigment = [0x414249, 0.38, 0.64];
const wax: Pigment = [0xceb38c, 0.08, 0.87, 0.11];
const wick: Pigment = [0xffac4b, 0.07, 0.65, 7.7];

// The rose and the lancets below it sit inside a load-bearing pointed bay.
export function apse(glass: Texture, material: MeshStandardMaterial) {
  const group = new Group(),
    a = new Forge();
  const radial = (angle: number, r: number, z: number): P => [
    r * Math.cos(angle),
    409 + r * Math.sin(angle),
    z,
  ];
  for (const [r, w] of [
    [178, 10],
    [191, 8],
    [199, 4],
    [205, 5],
    [210, 3],
  ]) {
    a.ring([0, 409, -6], r, w, r === 199 ? oxidized : lead, undefined, 86);
  }
  for (let j = 0; j < 36; j++) {
    const t = (j * tau) / 36;
    a.tube(
      [radial(t, 191, -10), radial(t, 212, -10), radial(t, j % 3 ? 223 : 247, -8)],
      [6, 10, 0.5],
      lead,
      5,
    );
  }
  for (let j = -2; j <= 2; j++) {
    const x = j * 94;
    const h = 164 + 19 * j * j;
    for (const sign of [-1, 1]) {
      const u = x + sign * 47;
      a.tube(
        [
          [u, -200, 9],
          [u, h - 18, 9],
          [x + sign * 39, h + 12, 9],
          [x + sign * 26, h + 37, 9],
          [x, h + 56, 9],
        ],
        j === -2 || j === 2 ? 10 : 7,
        lead,
        7,
        19,
      );
      a.tube(
        [
          [u, -121, -4],
          [u, h, -4],
          [x + sign * 36, h + 24, -4],
          [x, h + 56, -4],
        ],
        [5, 3, 4, 2],
        oxidized,
        5,
      );
      a.tube(
        [
          [u, h + 6, 9],
          [u, h + 55, 9],
          [u, h + 91, 9],
        ],
        [15, 9, 0.12],
        recess,
        5,
      );
      for (let k = 0; k < 3; k++) a.ring([x + sign * 19, h + 2 - k * 35, 5], 15, 3.8, lead, undefined, 12);
    }
    a.tube(
      [
        [x, -120, 5],
        [x, h + 22, 5],
      ],
      4,
      lead,
      6,
    );
    a.ring([x, h + 19, 4], 14, 3, oxidized);
  }
  const pane = new Mesh(
    new CircleGeometry(180, 93),
    new MeshBasicMaterial({
      map: glass,
      side: DoubleSide,
    }),
  );
  pane.material.color.setScalar(2.37);
  pane.position.set(0, 409, 0);
  group.add(pane, a.mesh(material, false));
  return group;
}

// A bell's mouth is open from below. The blackened interior, clapper and
// several bands of ornament read at very different distances from the arena.
function bourdon() {
  const a = new Forge();
  a.shell(
    [
      [-214, 101, 101],
      [-207, 89, 89],
      [-190, 78, 78],
      [-159, 65, 65],
      [-104, 49, 49],
      [-69, 42, 42],
      [-62, 0.1, 0.1],
    ],
    recess,
    36,
  );
  a.shell(
    [
      [-214, 101, 101],
      [-213, 116, 116],
      [-204, 119, 119],
      [-191, 105, 105],
      [-173, 94, 94],
      [-154, 86, 86],
      [-127, 78, 78],
      [-69, 64, 64],
      [-53, 61, 61],
      [-48, 55, 55],
      [-40, 52, 52],
      [-36, 41, 41],
      [-32, 0.4, 0.4],
    ],
    oxidized,
    44,
    22,
    0.047,
  );
  for (const [y, r, w] of [
    [-208, 117, 5],
    [-194, 108, 3],
    [-179, 99, 3],
    [-161, 92, 8],
    [-151, 86, 2],
    [-135, 82, 2],
    [-80, 70, 4],
    [-63, 67, 3],
    [-51, 62, 6],
    [-42, 54, 5],
  ])
    a.band(y, r, r, w, bronze, 0, 0, 40);
  for (let j = 0; j < 18; j++) {
    const t = (j * tau) / 18;
    const p = (dx: number, h: number, r: number): P => [r * Math.cos(t + dx), h, r * Math.sin(t + dx)];
    a.tube([p(-0.166, -82, 71), p(0, -98, 75), p(0.166, -82, 71)], 3.2, bronze, 5);
    a.tube([p(0, -84, 70), p(0, -107, 77), p(0, -131, 80)], [1, 6, 0.1], bronze, 5);
    a.tube([p(-0.16, -164, 92), p(0, -174, 96), p(0.16, -164, 92)], 2.7, gold, 4);
    if (j % 3 === 0) {
      a.tube([p(0, -34, 27), p(0, -14, 29), p(0, -4, 23), p(0, 1, 5)], 7, bronze, 6, 8);
    }
  }
  a.ring([0, 5, 0], 15, 6, mail);
  a.tube(
    [
      [0, -45, 0],
      [0, -203, 0],
      [0, -224, 0],
    ],
    7,
    mail,
    7,
  );
  a.oval([0, -225, 0], [18, 26, 18], bronze);
  return a;
}

function chain(a: Forge, entry: P, end: P, sag: number, count: number) {
  const position = (t: number): P => [
    entry[0] + (end[0] - entry[0]) * t,
    entry[1] + (end[1] - entry[1]) * t - 4 * t * (1 - t) * sag,
    entry[2] + (end[2] - entry[2]) * t,
  ];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const [x, y, z] = position(t);
    const dx = end[0] - entry[0],
      dy = end[1] - entry[1] - 4 * (1 - 2 * t) * sag,
      dz = end[2] - entry[2];
    const length = Math.hypot(dx, dy, dz);
    const u = dx / length,
      v = dy / length,
      w = dz / length;
    const ring: P[] = [];
    const across = i % 2 === 0 ? 1 : 0.26;
    for (let j = 0; j <= 8; j++) {
      const r = (j * tau) / 8;
      const m = (length / count) * 0.79 * Math.cos(r),
        n = 6.4 * Math.sin(r);
      ring.push([x + u * m - v * n * across, y + v * m + u * n * across, z + w * m + n * (1 - across)]);
    }
    a.tube(ring, 2.4, mail, 4);
  }
}

export function belfry(material: MeshStandardMaterial) {
  const support = new Forge();
  const weight = bourdon().mesh(material, false);
  chain(support, [0, 693, 0], [0, 467, 0], 0, 12);
  chain(support, [-335, 574, 0], [0, 513, 0], 41, 17);
  chain(support, [335, 574, 0], [0, 513, 0], 41, 17);
  chain(support, [-341, 371, 3], [-136, 559, 0], 89, 18);
  for (const side of [-1, 1]) {
    support.tube(
      [
        [side * 300, 471, 0],
        [side * 151, 636, 0],
        [0, 712, 0],
      ],
      [14, 13, 10],
      lead,
      7,
      13,
    );
  }
  const mount = support.mesh(material, false);
  weight.position.y = 462;
  mount.add(weight);
  return mount;
}

// Consecrated swords and banks of votives. Each shrine is a single indexed
// draw. Vary the lean, blade profile and ember height at the perimeter.
export function offerings(material: MeshStandardMaterial, seed: number) {
  const a = new Forge(),
    random = randomSequence(seed);
  const count = 3 + Math.floor(random() * 5);
  for (let i = 0; i < count; i++) {
    const x = (random() - 0.5) * 214,
      z = (random() - 0.5) * 56,
      h = 56 + random() * 91;
    const lean = (random() - 0.5) * 0.96;
    const haft = (x0: number, y: number, dz = 0): P => [
      x + x0 * Math.cos(lean) + Math.sin(lean) * y,
      y * Math.cos(lean) - Math.sin(lean) * x0,
      z + dz,
    ];
    const width = random() * 4.7 + 3.8;
    a.tube([haft(0, -5), haft(0, h * 0.39), haft(0, h - 24)], [width * 0.62, width, width * 0.94], steel, 4);
    a.tube([haft(0, h - 27), haft(0, h - 4), haft(0, h)], [3, 3, 4.5], black, 6);
    a.tube([haft(-20, h - 28), haft(0, h - 24), haft(20, h - 28)], [1.5, 4.1, 1.5], oxidized, 5);
    a.oval(haft(0, h), [4.9, 5.3, 4.9], bronze, undefined, 6);
    if (i % 3 === 1) a.ring(haft(0, h - 24), 10, 1.4, bronze, undefined, 10);
  }
  for (let i = 0; i < 39; i++) {
    const x = (random() - 0.5) * 196,
      z = -random() * 43 - 9;
    const h = 6 + random() ** 1.8 * 31,
      r = 1.4 + random() * 2.35;
    a.tube(
      [
        [x, 0, z],
        [x, h - 2, z],
        [x, h, z],
      ],
      [r * 1.21, r, r * 0.44],
      wax,
      5,
    );
    if (random() < 0.24) continue;
    a.tube(
      [
        [x, h - 1, z],
        [x, h + 3, z],
        [x + 1.6, h + 7 + random() * 5, z],
      ],
      [0.67, r * 0.7, 0.14],
      wick,
      5,
    );
  }
  return a.mesh(material, false);
}
