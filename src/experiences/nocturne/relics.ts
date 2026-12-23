import { finish } from "../vespers/rig";
import { patina } from "../vespers/patina";
import { DoubleSide } from "three";
import { masonry } from "./surfaces";
import { Forge, bronze, gold, tau, randomSequence, type P, type Pigment } from "../vespers/forge";
import { belfry } from "../vespers/reliquary";
import {
  Workshop,
  sides,
  front,
  brass,
  pale,
  paleFire,
  trim,
  slate,
  rock,
  pitch,
  pi,
  place,
  show,
  mourner,
} from "./workshop";
import { bell, chapel, field } from "./places";

const wax: Pigment = [0xfccfa4, 0.14, 0.68, 0.089];

export function candles(n: number, wide: number, deep: number, seed: number) {
  const f = new Forge(),
    random = randomSequence(seed);
  for (let i = 0; i < n; i++) {
    const x = (random() - 0.5) * wide,
      z = (random() - 0.5) * deep;
    const r = 0.021 + random() * 0.041,
      h = 0.071 + random() ** 1.7 * 0.47;
    f.tube(
      [
        [x, -0.06, z],
        [x, h, z],
        [x, h + 0.005, z],
      ],
      [r * 1.34, r, 0.002],
      wax,
      6,
    );
    f.tube(
      [
        [x, h, z],
        [x, h + 0.031, z],
        [x + 0.013, h + 0.115, z],
      ],
      [0.007, 0.023, 0.0001],
      paleFire,
      5,
    );
  }
  return f;
}

function gallery(w: Workshop) {
  const { x, z, h } = chapel;
  const wall = new Forge();
  const back = z - 6.36;
  wall.block([0, 3.61, -0.63], [15.55, 9.67, 1.22], slate);
  wall.block([0, 0.41, 0.02], [14.5, 0.84, 1.09], pitch);
  wall.block([0, 0.87, 0.069], [14.8, 0.14, 1.19], pale);
  wall.block([0, 0.72, 0.07], [14.87, 0.057, 1.16], brass);
  wall.block([0, 7.63, -0.4], [15.72, 0.58, 1.33], rock);
  wall.block([0, 7.93, -0.4], [15.92, 0.09, 1.53], brass);
  for (const y of [0.976, 6.46]) {
    wall.block([0, y, 0], [13.47, 0.316, 0.19], rock);
    wall.block([0, y, 0.096], [13.66, 0.098, 0.11], trim);
    wall.block([0, y + 0.183, 0.051], [13.41, 0.045, 0.13], bronze);
  }
  for (const i of sides) {
    wall.block([6.58 * i, 3.744, 0.04], [0.27, 5.7, 0.346], brass);
    wall.block([6.39 * i, 3.744, 0.04], [0.043, 5.62, 0.367], trim);
    w.panel(w.relief, x + 3.37 * i, h + 7.025, back + 0.014, 6.72, 1.28);
    w.tower(x + 7.02 * i, h - 1, back, 15.91, 1.286, "mural", true);
    w.tower(x + i * 4.26, h + 3.3, back - 0.98, 9.37, 0.62, "mural");
    w.bowl(x + i * 5.89, h + 0.88, back + 0.49, 0.9);
    for (const j of sides) {
      w.tower(x + 5.9 * i, h, z + j * 3.55, 11.5, 0.97, "cloister");
      w.lighting.map.contact(x + 5.9 * i, z + j * 3.55, 1.59);
      w.banner(x + 5.9 * i, h + 5.86, z + j * 3.55 + 0.65, 1.24, 3.83);
    }
    w.span(x + i * 5.9, h, z, 7.1, 8.95, pi * 0.5, false, "cloister");
    w.span(x, h, z + i * 3.55, 11.8, 11.52, 0, i === 1, "cloister");
    w.instance("mourner", mourner, [x + 7.29 * i, h, z - 1.72], 1.03, -i * 0.92, "cloister", true);
    w.light(x + i * 6.55, h + 1.417, z - 1.21, 0.29);
  }
  for (let i = 0; i < 8; i++) {
    const u = -4.58 + 1.31 * i;
    w.instance(
      "cloister" + (i % 2),
      () => candles(24, 1.18, 0.369, i * 5199),
      [x + u, h + 0.938, back + 0.296],
      1,
      0,
      "west",
      true,
      28,
    );
    w.lighting.map.light(x + u, back + 0.56, 3.8, 1.6);
  }
  w.panel(w.fresco, x, h + 3.701, back + 0.02, 13.08, 5.458, 0, true);
  w.add(wall, x, h, back, 0, true);
}

function chime(w: Workshop) {
  const { x, z, h } = bell;
  const k = 0.0185;
  const bronzeBell = masonry(w.lighting);
  bronzeBell.side = DoubleSide;
  bronzeBell.defines = { BELL: 1 };
  const pendant = place(belfry(bronzeBell), x, h, z, pi * 0.27, [k, k, k]);
  w.scene.add(show(pendant, false, true));
  const weight = pendant.children[0];
  w.updates.push((t) => {
    weight.rotation.z = 0.156 * Math.sin(t * 1.57);
    weight.rotation.x = 0.04 * Math.sin(t * 0.47);
  });
  const structure = new Forge();
  const heart = new Forge();
  heart.ring([0, -207, 0], 87, 1.46, [0xe7a34c, 0.67, 0.36, 0.87], front, 72);
  for (let i = 0; i < 36; i++) {
    const t = (tau * i) / 36;
    const u = (r: number, y: number): P => [Math.cos(t) * r, y, Math.sin(t) * r];
    heart.tube([u(86, -207), u(86, -202), u(73, -191)], [0.6, 1.63, 0.09], trim, 5);
    if (i % 3 === 0) heart.tube([u(75, -191), u(61, -159), u(42, -112)], 1.52, brass, 6);
  }
  heart.band(-196, 11, 11, 5, trim);
  heart.band(-225, 18.5, 18.5, 2.7, trim);
  weight.add(heart.mesh(w.stone, false));
  for (const s of sides) {
    w.span(x + s * 4.23, h + 1.13, z, 8.46, 11.21, pi / 2, false, "belfry");
    w.span(x, h + 1.13, z + s * 4.23, 8.46, 11.21, 0, false, "belfry");
    for (const j of sides) {
      const u = j * 4.23,
        v = s * 4.23;
      const arm: P[] = [
        [u, 6, v],
        [u * 0.82, 9.04, v * 0.82],
        [u * 0.62, 11.4, v * 0.62],
        [0, 13.46, 0],
      ];
      structure.tube(arm, [0.36, 0.28, 0.32, 0.38], rock, 8, 19);
      structure.tube(
        arm.map(([x, y, z]): P => [x * 0.96, y - 0.261, z * 0.96]),
        0.094,
        brass,
        6,
        15,
      );
      w.tower(x + u, h, z + v, 21, 1.21, "belfry", true);
      w.bowl(x + u * 1.22, h, z + v * 1.227, 1.1);
      w.banner(x + u, h + 7.2, z + v + 0.81, 1.3, 4.97);
    }
  }
  for (const r of [1.97, 2.278, 2.46, 3.1, 3.19, 4.79]) {
    structure.ring([0, 0.005, 0], r, r === 3.1 ? 0.052 : 0.027, trim, front, 84);
  }
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    structure.block(
      [Math.sin(a) * 2.742, 0.013, Math.cos(a) * 2.742],
      [0.052, 0.019, i % 3 ? 0.282 : 0.633],
      gold,
      [0, a, 0],
    );
  }
  structure.tube(
    [
      [0, 13.3, 0],
      [0, 15.1, 0],
      [0, 15.772, 0],
    ],
    [0.54, 0.31, 0.001],
    brass,
    9,
  );
  w.add(structure, x, h, z, 0, true);
  w.lighting.map.light(x, z, 5.47, 0.72);
}

// A causeway covered with arms left point-first in the cinders. Each of
// the three blades has its own tang, fuller, peened pommel and guard.
const steel: Pigment = [0x9b9ea8, 0.74, 0.34];
const bevel: Pigment = [0xece6d0, 0.85, 0.29];
const leather: Pigment = [0x361a1a, 0.18, 0.78];

function sword(style: number) {
  const f = new Forge();
  const blade = style === 1 ? 0.078 : style === 2 ? 0.046 : 0.061;
  f.block([0, 0.47, 0], [blade * 1.7, 1.25, 0.034], steel);
  f.block([0, 0.896, 0], [blade * 0.29, 0.45, 0.039], slate);
  for (const s of sides) {
    f.tube(
      [
        [0, 1.084, 0],
        [0.154 * s, 1.087, 0],
        [0.242 * s, 1.08 + (style - 1) * 0.083, 0],
      ],
      [0.041, 0.021, 0.033],
      style === 1 ? trim : rock,
      5,
    );
    f.tube(
      [
        [blade * s, -0.08, 0],
        [blade * s, 1.073, 0],
      ],
      0.011,
      bevel,
      3,
    );
  }
  f.tube(
    [
      [0, 1.08, 0],
      [0, 1.14, 0],
      [0, 1.43, 0],
      [0, 1.455, 0],
    ],
    [0.049, 0.028, 0.024, 0.046],
    leather,
    5,
  );
  f.tube(
    [
      [0, 1.42, 0],
      [0, 1.473, 0],
      [0, 1.548, 0],
    ],
    [0.027, 0.056, 0.013],
    style === 2 ? steel : trim,
    6,
  );
  if (style === 0) f.ring([0, 1.09, 0.026], 0.066, 0.013, bronze, undefined, 9);
  return f;
}

function swords(w: Workshop) {
  const { x, z, h, r } = field,
    random = randomSequence(64509);
  const king = w.art.models.blade;
  finish(king, 0xd1c7b9, 0.75, 0.61);
  const heat = { value: 1.51 };
  patina(king, "burden", w.art.grain, heat);
  king.rotation.order = "YXZ";
  king.rotation.y = -pi * 0.48;
  king.rotation.z = pi - 0.157;
  king.scale.set(0.084, 0.062, 0.081);
  king.position.set(x, h + 6.31, z + 0.97);
  w.scene.add(show(king, true, true));
  w.updates.push((t) => {
    heat.value = 1.59 + 0.21 * Math.sin(t * 0.74);
  });
  const bed = new Forge();
  for (let i = 0; i < 46; i++) {
    const a = random() * tau,
      r = 0.2 + random() * 1.09;
    bed.rubble(
      [Math.sin(a) * r, 0.077, Math.cos(a) * r],
      [0.36 + random() * 0.59, 0.75 + random(), 0.43 + random() * 0.33],
      a,
      random() > 0.66 ? rock : pitch,
      random,
    );
  }
  w.add(bed, x, h, z);
  w.lighting.map.contact(x, z, 3.2);
  w.lighting.map.light(x, z, 6.35, 3.36);
  w.light(x - 0.68, h + 0.37, z, 0.81);
  const models = [0, 1, 2].map((i) => sword(i).geometry());
  // Leave the processional paths and the space around the great sword bare.
  for (let i = 0; i < 560; i++) {
    const a = tau * random(),
      dist = r * Math.sqrt(random()),
      u = dist * Math.cos(a),
      v = dist * Math.sin(a);
    if (
      dist > 11.93 ||
      dist < 1.93 ||
      Math.abs(v + u * 0.31) < 1.68 ||
      (v < 0 && Math.abs(u) < 1.82) ||
      Math.abs(dist - 5.72) < 1.41
    )
      continue;
    const style = i % 3,
      s = 0.61 + random() * 0.62;
    const batch = "sword" + style + "-" + Math.floor(random() * 4);
    w.instance(
      batch,
      () => {
        const swordGeometry = models[style].clone();
        swordGeometry.rotateZ((random() - 0.5) * 0.77);
        swordGeometry.rotateX((random() - 0.5) * 0.45);
        return swordGeometry;
      },
      [x + u, h - 0.24 * random(), z + v],
      s,
      a + 2 * random(),
      "field",
      false,
      31,
    );
    w.lighting.map.contact(x + u, z + v, 0.66, 0.84);
  }
  for (const g of models) g.dispose();
  for (const i of sides)
    for (const j of sides) {
      const u = x + 7.96 * i,
        v = z + 7.12 * j;
      w.tower(u, h - 0.57, v, 6.17, 0.71, "field");
      w.bowl(u - 0.77 * i, h, v - 0.81 * j, 1.08);
    }
}

export function relics(w: Workshop) {
  gallery(w);
  chime(w);
  swords(w);
}
