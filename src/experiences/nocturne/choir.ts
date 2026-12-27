import { DoubleSide, Float32BufferAttribute, Mesh, PlaneGeometry } from "three";
import { Forge, bronze, tau, type P } from "../vespers/forge";
import { choir as floor, colonnade as aisle, pillars } from "./places";
import { masonry } from "./surfaces";
import {
  Workshop,
  front,
  sides,
  pi,
  rock,
  pale,
  slate,
  pitch,
  brass,
  trim,
  paleFire,
  show,
} from "./workshop";

function pier() {
  const f = new Forge();
  f.shell(
    [
      [-1, 0.921, 0.921],
      [0.25, 0.936, 0.936],
      [0.48, 0.783, 0.783],
      [0.72, 0.67, 0.67],
      [1.6, 0.643, 0.643],
      [1.91, 0.498, 0.498],
      [7.6, 0.51, 0.51],
      [8.11, 0.624, 0.624],
      [8.5, 0.84, 0.84],
      [8.72, 0.89, 0.89],
      [9.5, 0.56, 0.56],
    ],
    slate,
    24,
    8,
  );
  for (const [y, r, h] of [
    [0.217, 0.92, 0.192],
    [0.6, 0.75, 0.121],
    [1.79, 0.69, 0.081],
    [1.95, 0.59, 0.111],
    [5.4, 0.626, 0.054],
    [7.48, 0.63, 0.1],
    [7.83, 0.69, 0.079],
    [8.21, 0.754, 0.192],
    [8.57, 0.87, 0.111],
  ]) {
    f.band(y, r, r, h, rock);
    f.band(y - h * 0.71, r, r, h * 0.27, trim);
  }
  for (let i = 0; i < 10; i++) {
    const t = (tau * i) / 10,
      x = Math.sin(t),
      z = Math.cos(t);
    const p = (k: number, y: number): P => [k * x, y, k * z];
    f.tube(
      [p(0.596, 0.47), p(0.57, 1.77), p(0.532, 1.95), p(0.522, 7.95), p(0.62, 8.21)],
      [0.14, 0.111, 0.104, 0.106, 0.15],
      i % 2 ? rock : pale,
      8,
    );
    f.tube([p(0.49, 7.27), p(0.721, 8.11), p(0.866, 8.33), p(0.83, 8.46)], [0.01, 0.122, 0.086, 0], pale, 5);
  }
  return f;
}

// Each vault rests on four actual clustered columns. The intersecting
// barrel surfaces meet on diagonal ribs that lead to a gilded boss.
function vault(w: Workshop, z0: number, z1: number) {
  const length = z0 - z1,
    center = (z0 + z1) * 0.5,
    height = 17.8,
    spring = 8.42;
  const geom = new PlaneGeometry(1, 1, 18, 16);
  const p = geom.attributes.position;
  const arch = (u: number) => Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.17 * Math.abs(u));
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2,
      v = p.getY(i) * 2;
    const h = Math.max(arch(u), arch(v));
    p.setXYZ(i, u * aisle, spring + h * (height - spring) + 0.2, -v * length * 0.5);
  }
  geom.computeVertexNormals();
  const lining = masonry(w.lighting);
  lining.side = DoubleSide;
  // Tint the crown darker so the ribs catch the reflected light.
  const color = Float32Array.from({ length: p.count * 3 }, (_, i) => [0.037, 0.032, 0.043][i % 3]);
  geom.setAttribute("color", new Float32BufferAttribute(color, 3));
  const web = show(new Mesh(geom, lining), false);
  web.position.set(0, floor, center);
  w.scene.add(web);
  const ribs = new Forge();
  for (const i of sides)
    for (const j of sides) {
      const curve: P[] = [];
      for (let k = 0; k <= 17; k++) {
        const v = Math.sin((1 - k / 17) * pi * 0.5);
        curve.push([aisle * i * v, spring + (height - spring) * arch(v), length * 0.5 * j * v]);
      }
      ribs.tube(curve, 0.173, rock, 7);
      ribs.tube(
        curve.map(([x, y, z]): P => [x * 0.985, y - 0.13, z * 0.988]),
        0.039,
        brass,
        6,
      );
    }
  ribs.oval([0, height - 0.274, 0], [0.44, 0.31, 0.4], brass);
  ribs.ring([0, height - 0.31, 0], 0.61, 0.076, trim, front);
  ribs.tube(
    [
      [0, height - 0.27, 0],
      [0, 14.19, 0],
    ],
    0.027,
    bronze,
  );
  ribs.oval([0, 14, 0], [0.103, 0.217, 0.1], paleFire);
  w.add(ribs, 0, floor, center);
}

function windowFrame() {
  const f = new Forge();
  for (const s of sides) {
    for (const [r, b] of [
      [1.61, 0.154],
      [1.79, 0.102],
      [1.907, 0.048],
      [2.08, 0.153],
    ]) {
      const path: P[] = [
        [s * r, 0.84, 0],
        [s * r, 7.69, 0],
        [s * 0.944 * r, 8.44, 0],
        [s * 0.711 * r, 9.57, 0],
        [0, r + 8.95, 0],
      ];
      f.tube(path, b, r === 1.907 ? trim : rock, 7, 22);
      if (r === 1.61)
        f.tube(
          path.map(([x, y]): P => [x, y, 0.127]),
          0.033,
          trim,
          4,
          22,
        );
    }
    f.block([s * 2.03, 4.44, -0.09], [0.55, 9, 0.31], pitch);
    f.tube(
      [
        [s * 1.94, 9, 0],
        [s * 1.94, 10.87, 0],
        [s * 1.94, 12.59, 0],
      ],
      [0.16, 0.189, 0],
      pale,
    );
    f.ring([s * 0.59, 9.49, 0], 0.39, 0.044, brass);
  }
  for (const y of [1.24, 1.6, 3.6, 5.9, 8.66]) {
    f.block([0, y, 0.08], [3.27, 0.047, 0.05], brass);
  }
  f.ring([0, 10.24, 0], 0.29, 0.068, trim);
  f.block([0, 1.06, 0], [4.04, 0.23, 0.59], rock);
  f.block([0, 1.25, 0], [3.67, 0.1, 0.36], pale);
  return f;
}

function side(w: Workshop, s: number) {
  const x = s * 10.87;
  const facing = (-s * pi) / 2;
  const wall = new Forge();
  for (const z of [-29.5, -36.5, -43.5, -50.5, -57.5]) {
    const entrance = z === -36.5 || z === -43.5;
    const middle = entrance ? z + (z > -40 ? 1.35 : -1.35) : z;
    const width = entrance ? 4.34 : 7.009;
    wall.block([x, 9.5, middle], [0.73, 19.23, width], slate);
    wall.block([x - s * 0.12, 0.45, middle], [0.92, 0.95, width], pitch);
    wall.block([x - s * 0.24, 0.92, middle], [0.97, 0.14, width], pale);
    for (const sign of sides) {
      wall.block([x - s * 0.389, 6.17, middle + sign * (width * 0.5 - 0.243)], [0.38, 13, 0.354], rock);
    }
    for (const h of [11.6, 12.07, 16.54, 17.12]) {
      wall.block([x - s * 0.21, h, z], [0.94, 0.16, 7.02], rock);
      wall.block([x - s * 0.233, h - 0.14, z], [0.81, 0.053, 7.02], trim);
    }
    const winX = x - s * 0.49;
    if (!entrance) {
      w.panel(w.lancet, winX, floor + 5.724, z, 3.28, 8.901, facing, true);
      w.instance("lancet", windowFrame, [x - s * 0.612, floor, z], 1, facing, "side" + s, true);
      w.shrine(s * 9.74, floor, z, facing, 0.92);
      w.panel(w.relief, x + s * 0.4, floor + 3.37, z, 6.85, 2.27, -facing);
    } else {
      w.panel(w.lancet, winX, floor + 8.08, middle, 2.29, 6.28, facing, true);
      w.bowl(s * 9.78, floor, z, 1.34);
      w.tower(x + s * 1.27, floor - 1, z, 22, 1.52, "side" + s);
    }
  }
  wall.block([x, 14.75, -40], [0.732, 8.6, 5.38], slate);
  w.span(x, floor, -40, 6.22, 9.57, pi / 2, false, "door");
  for (const sign of sides) w.tower(x, floor, -40 + sign * 3.09, 14, 0.62, "door");
  for (const z of pillars) {
    w.instance("pier", pier, [s * aisle, floor, z], 1, 0, "choir" + s, true);
    w.lighting.map.contact(s * aisle, z, 2.85);
    w.tower(s * 11.51, floor - 1.36, z, 23 + (z % 3) * 1.57, 1.21, "outer" + s);
    const rib: P[] = [];
    for (let j = 0; j <= 18; j++) {
      const t = j / 18;
      rib.push([s * aisle * (1 - t * t), 8 + 10.03 * t + Math.sin(pi * t) * 1.12, z]);
    }
    wall.tube(rib, 0.34, slate, 8);
    wall.tube(
      rib.map(([u, y, v]): P => [u * 0.97, y - 0.27, v]),
      0.146,
      pale,
      7,
    );
    wall.tube(
      rib.map(([u, y, v]): P => [u * 0.96, y - 0.394, v]),
      0.044,
      trim,
      6,
    );
    if (z !== -26 && z !== -61) w.bowl(s * (aisle - 1.14), floor, z, 1.12);
    if (z === -47 || z === -33) w.banner(s * aisle, floor + 8.31, z + 0.81, 1.46, 5.39);
  }
  for (let i = 1; i < pillars.length; i++) {
    const span = pillars[i - 1] - pillars[i],
      z = pillars[i] + span * 0.5;
    w.span(s * aisle, floor + 4.86, z, span, span > 10 ? 11.6 : 7.2, pi / 2, false, "side" + s);
    wall.block([s * 8.66, 14.17, z], [4.45, 0.48, span + 0.07], pitch);
    if (span < 10) {
      w.panel(w.relief, s * (aisle - 0.068), floor + 13.34, z, 6.96, 2.32, facing);
      wall.block([s * (aisle + 0.28), 14.77, z], [0.47, 5.17, span], pitch);
    }
  }
  w.add(wall, 0, floor, 0);
}

function roseTracery(w: Workshop, y: number, z: number, r: number) {
  const a = new Forge();
  for (const [offset, thick] of [
    [-0.07, 0.14],
    [0.201, 0.136],
    [0.487, 0.235],
    [0.786, 0.053],
    [0.873, 0.061],
  ]) {
    a.ring([0, 0, 0], r + offset, thick, offset === 0.201 || offset > 0.72 ? trim : rock, undefined, 84);
  }
  for (let i = 0; i < 36; i++) {
    const t = (tau * i) / 36;
    const point = (d: number): P => [Math.cos(t) * d, Math.sin(t) * d, 0];
    a.oval(
      point(r + 0.98),
      i % 3 ? [0.07, 0.07, 0.07] : [0.16, 0.16, 0.12],
      i % 3 ? pale : trim,
      undefined,
      8,
    );
  }
  w.add(a, 0, y, z);
  w.panel(z > -40 ? w.orrery : w.rose, 0, y, z - 0.031, r * 2, r * 2, 0, true);
}

function facade(w: Workshop) {
  const z = -25.79;
  const f = new Forge();
  // Deep, nested archivolts over a clear path through the west front.
  for (const s of sides) {
    f.block([s * 7.88, 9.7, z], [6.17, 19.61, 0.79], slate);
    for (const [r, b] of [
      [4.79, 0.37],
      [5.19, 0.18],
      [5.55, 0.094],
      [5.81, 0.182],
    ]) {
      const point = (u: number): P => [
        s * r * (1 - u * u),
        5.8 + u * (r + 1.1) + 0.84 * Math.sin(u * pi),
        z + 0.69,
      ];
      const curve: P[] = [[s * r, -0.1, z + 0.69]];
      for (let i = 0; i <= 15; i++) curve.push(point(i / 15));
      f.tube(curve, b, r === 5.55 ? trim : pale, 8);
      if (r === 4.79)
        for (let i = 0; i < 14; i++) f.tube([point(i / 14), point((i + 0.13) / 14)], 0.409, brass, 7);
    }
    w.tower(s * 8.76, floor - 2, z + 0.63, 37.5, 2.54, "front", true);
    w.tower(s * 11.61, floor - 2, z + 2.32, 23.4, 1.47, "front");
    w.tower(s * 5.37, floor - 1.56, z + 1.36, 19.45, 1.02, "front");
    w.banner(s * 8.76, 17.29, z + 2.68, 2.66, 10);
    w.bowl(s * 4.35, floor - 0.33, z + 1.84, 1.46);
    w.shrine(s * 6.87, floor, z + 2.43, 0.11 * s);
    w.panel(w.lancet, s * 7.38, floor + 9.46, z + 0.447, 2.33, 6.4, 0, true);
    f.tube(
      [
        [s * 10, 18.36, z],
        [s * 7, 20.42, z],
        [0, 25.4, z],
      ],
      0.266,
      rock,
      6,
    );
    f.tube(
      [
        [s * 9.1, 18.36, z + 0.37],
        [0, 24.75, z + 0.37],
      ],
      0.08,
      trim,
    );
    f.block([s * 7.43, 17.47, z], [0.68, 9.75, 0.74], rock);
    // Tracery rises in progressively narrower ranks into the gable.
    for (let j = 0; j < 9; j++) {
      const x = s * (j + 0.5),
        h = 24.8 - j * 0.598;
      f.block([x, (19 + h) / 2, z], [1.003, h - 19, 0.6], j % 2 ? slate : pitch);
      f.block([x + 0.3 * s, (19 + h) / 2, z + 0.3], [0.08, h - 18, 0.12], pale);
    }
  }
  f.block([0, 15.35, z], [9.62, 7.73, 0.79], pitch);
  f.block([0, 18.94, z], [18, 0.28, 1.14], pale);
  f.block([0, 11.78, z], [12, 0.18, 0.97], brass);
  f.tube(
    [
      [0, 23.2, z],
      [0, 30.1, z],
    ],
    [0.218, 0.052],
    trim,
  );
  // A small whale turns with the wind at the top of the roof.
  f.oval([0, 25.4, z], [0.42, 0.42, 0.42], brass);
  f.oval([0.35, 28.2, z], [1.32, 0.5, 0.24], brass, [0, 0, 0.06]);
  f.tube(
    [
      [-0.5, 28.2, z],
      [-1.5, 28.3, z],
      [-2.05, 28.95, z],
    ],
    [0.3, 0.13, 0.05],
    brass,
  );
  f.oval([-2.2, 29.12, z], [0.5, 0.09, 0.16], brass, [0, 0, 0.5]);
  f.oval([0.35, 27.75, z], [0.2, 0.5, 0.07], brass, [0, 0, 0.6]);
  w.add(f, 0, floor, 0, 0, true);
  roseTracery(w, floor + 15.58, z + 0.59, 3.45);
}

export function cathedral(w: Workshop) {
  w.ground(0, floor, -43.51, 21.74, 37.59);
  const mass = new Forge();
  mass.block([0, -11, -43.46], [21.7, 21.982, 37.62], slate);
  mass.block([0, 12.04, -62.25], [22.36, 24.52, 1.31], pitch);
  mass.block([0, 19.54, -43.69], [14.23, 1.99, 37.54], pitch);
  mass.block([0, 0.296, -59.11], [11, 0.571, 5.11], rock);
  mass.block([0, 0.1, -58.74], [11.51, 0.185, 6.83], slate);
  mass.block([0, 0.58, -59.11], [10.96, 0.068, 5.12], brass);
  for (const s of sides) {
    side(w, s);
    w.panel(w.lancet, s * 7.9, floor + 6.55, -61.47, 3.62, 9.8, 0, true);
    w.instance("lancet", windowFrame, [s * 7.9, floor, -61.3], 1.11, 0, "apse");
    w.banner(s * 5.56, 15.36, -60.82, 2.01, 9.43);
    w.bowl(s * 4.75, floor + 0.6, -56.98, 1.52);
    w.tower(s * 6.41, floor, -62.06, 26, 1.3, "apse");
    for (const z of [-27, -33, -40, -47, -54, -61]) {
      w.lighting.map.contact(s * 10.71, z, 4.32, 0.92);
    }
    for (let i = 0; i < 4; i++)
      w.shrine(s * (1.29 + i * 1.14), floor + 0.18, -55.8 - i * 0.114, 0.07 * s, 0.55);
  }
  for (let i = 1; i < pillars.length; i++) vault(w, pillars[i - 1], pillars[i]);
  w.add(mass, 0, floor, 0);
  w.lighting.map.contact(0, -58, 6.83, 0.99);
  w.lighting.map.light(0, -57.1, 10.7, 5.2);
  roseTracery(w, floor + 11.43, -61.41, 5.36);
  facade(w);
}
