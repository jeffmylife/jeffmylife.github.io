import { Forge, bronze, gold, tau, type P } from "../vespers/forge";
import {
  bridges,
  islands,
  court,
  orchard,
  field,
  road,
  stairs,
  chapel,
  type Bridge,
  type Island,
} from "./places";
import { Workshop, brass, rock, slate, pale, pitch, trim, front, pi, sides, mourner } from "./workshop";

function crossing(w: Workshop, b: Bridge, index: number) {
  const { at, top, len, h, y, flat, steps, w: width, ux, uz } = b;
  const yaw = Math.atan2(-ux, -uz);
  const [x, z] = at(len / 2);
  const bridge = new Forge();
  const half = width / 2;
  const run = len - 2 * flat;
  const [ax, az] = at(0);
  bridge.block([0, Math.min(h, y) - 1.62, -len * 0.5], [width - 0.08, 2.71, len], slate);
  bridge.block([0, Math.min(h, y) - 2.3, -len * 0.5], [width + 0.62, 0.44, len], pitch);
  for (const side of sides) {
    bridge.block([side * (half - 0.08), Math.min(h, y) - 0.6, -len * 0.5], [0.35, 0.23, len], rock);
    bridge.block([side * (half - 0.08), Math.min(h, y) - 0.8, -len * 0.5], [0.21, 0.076, len], pale);
  }
  // The player rides a continuous grade, but the masonry has true risers,
  // worn nosings and a slightly rougher tread at each edge.
  const deck = (start: number, end: number, y: number) => {
    const [mx, mz] = at((start + end) * 0.5);
    const floor = y - 0.022;
    w.ground(mx, floor, mz, width, end - start, yaw);
    bridge.block([0, floor - 0.195, -(start + end) / 2], [width - 0.03, 0.32, end - start], rock);
  };
  if (steps) {
    deck(0, flat, h);
    deck(len - flat, len, y);
    const rise = (y - h) / steps,
      depth = run / steps;
    for (let i = 0; i < steps; i++) {
      const top = h + rise * (i + 0.5),
        d = flat + i * depth;
      const lower = Math.min(h, y) - 0.33;
      bridge.block(
        [0, (lower + top) / 2, -d - depth * 0.5],
        [width - 0.03, top - lower, depth + 0.001],
        rock,
      );
      bridge.block(
        [0, top - 0.06, -d - depth * 0.5],
        [width + 0.028, 0.119, depth + 0.05],
        i % 5 === 0 ? pale : slate,
      );
      for (const side of sides)
        bridge.block(
          [side * (half - 0.72), top + 0.001, -d - depth * 0.5],
          [0.057, 0.006, depth + 0.05],
          trim,
        );
      if (i % 4 === 0)
        bridge.block(
          [0, top - 0.057, -d + (rise > 0 ? 0.03 : -depth - 0.03)],
          [width - 0.48, 0.014, 0.02],
          brass,
        );
    }
    // A single sloped picking surface across all steps.
    const [mx, mz] = at(len * 0.5);
    const ramp = w.ground(mx, (h + y) * 0.5, mz, width, Math.hypot(run, y - h), yaw);
    ramp.rotation.x += Math.atan2(y - h, run);
    w.scene.remove(ramp);
    ramp.updateMatrixWorld(true);
  } else deck(0, len, h);

  const a = b === road ? 1.82 : 2.27,
    n = Math.round((len - a - 2.17) / 1.37),
    span = (len - a - 2.17) / n;
  for (const side of sides) {
    const edge = side * (half - 0.13);
    for (let i = 0; i < n; i++) {
      const k = a + (i + 0.5) * span,
        r = w.random(),
        base = top(k),
        broken = r < 0.15 && b !== stairs;
      const high = broken ? 0.19 + r * 1.2 : 0.55 + (0.5 - r) * 0.055;
      const tilt = Math.atan2(top(k + span * 0.5) - top(k - span * 0.5), span);
      const pos: P = [edge, base + high, -k];
      const placement: P = [tilt, 0, 0];
      bridge.block([edge, base - 0.52, -k], [0.47, 1.35, span + 0.01], slate, placement);
      bridge.block([edge, base + high * 0.5, -k], [0.345, high + 0.01, span * 0.98], rock, placement);
      bridge.block(pos, [0.52, 0.13, span - 0.009], r > 0.72 ? pale : rock, placement);
      if (!broken) {
        bridge.block([edge - side * 0.047, base + high - 0.115, -k], [0.38, 0.047, span], brass, placement);
        bridge.block(
          [edge - side * 0.19, base + high * 0.51, -k],
          [0.051, 0.182, span * 0.74],
          pitch,
          placement,
        );
        if (i % 3 === 1)
          bridge.block([edge, base + 0.454, -k - span * 0.44], [0.54, 0.986, 0.27], pale, placement);
      }
      const [px, pz] = at(k, edge);
      w.lighting.map.contact(px, pz, 1.49, 0.87);
    }
    const carved = b === road;
    const stations = carved
      ? [4.5, 12.4, 21, 29.4, 37.9]
      : b === stairs
        ? [2.21, len - 2.35]
        : len > 16
          ? [2.51, len * 0.5, len - 2.52]
          : [2.44, len - 2.44];
    for (const [i, t] of stations.entries()) {
      const [px, pz] = at(t, edge + side * 0.32),
        base = top(t);
      if (carved && i % 2 === 1) {
        bridge.block([edge + side * 0.41, base - 0.48, -t], [1.56, 2.41, 1.54], slate);
        bridge.block([edge + side * 0.41, base + 0.62, -t], [1.67, 0.23, 1.61], rock);
        bridge.block([edge + side * 0.41, base + 0.47, -t], [1.68, 0.051, 1.62], brass);
        const scale = 1.54;
        w.instance(
          "mourner",
          mourner,
          [px, base + 0.61, pz],
          scale,
          (-side * pi) / 2 + 0.22 * side,
          "road",
          true,
        );
        w.light(px - side * 1.26, base + 2.72, pz + 0.25, 0.55);
      } else {
        bridge.block([edge + side * 0.32, base - 0.72, -t], [1.14, 2.48, 1.07], rock);
        bridge.block([edge + side * 0.32, base + 0.51, -t], [1.18, 0.15, 1.16], pale);
        w.bowl(px, base + 0.53, pz, carved || b === stairs ? 1.37 : 0.86);
      }
      if (carved && i % 2 === 0) {
        const [sx, sz] = at(t, edge + side * 1.74);
        w.tower(sx, base - 1.7, sz, i === 2 ? 14 : 10.5, 1.24, "road");
        w.banner(sx, base + 6.31, sz + 0.89, 1.52, 4.83);
      }
    }
    // Separate keystones support the elevated spans over the abyss.
    for (let i = 0; i <= Math.round(len / 11); i++) {
      const k = 1.2 + (i * (len - 2.4)) / Math.round(len / 11);
      bridge.block([side * (half - 0.88), -10, -k], [1.73, 19, 2.2], slate);
      bridge.block([side * (half - 0.88), -3.76, -k], [2, 1.18, 2.7], rock);
    }
  }
  w.add(bridge, ax, 0, az, yaw, true);
  if (index === 0) {
    w.span(x, -1.64, z + 16.7, 11.17, 11.2, 0, false, "road");
    w.span(x, -1.64, z - 16.7, 11.17, 11.2, 0, true, "road");
  }
}

function platform(w: Workshop, island: Island) {
  const { x, z, h, r } = island;
  w.ground(x, h, z, r);
  const shape = new Forge();
  shape.shell(
    [
      [-33, r * 0.69, r * 0.69],
      [-5.4, r - 0.72, r - 0.72],
      [-3.2, r + 0.2, r + 0.2],
      [-2.8, r - 0.43, r - 0.43],
      [-0.72, r - 0.16, r - 0.16],
      [-0.33, r + 0.14, r + 0.14],
      [-0.04, r, r],
    ],
    slate,
    72,
    24,
  );
  shape.band(-0.25, r + 0.06, r + 0.06, 0.32, rock, 0, 0, 72);
  shape.band(-0.58, r + 0.15, r + 0.15, 0.12, brass, 0, 0, 72);
  const n = Math.round((tau * r) / 1.22),
    a = tau / n;
  const cuts = bridges.filter((b) => {
    const mx = b.x + (b.ux * b.len) / 2,
      mz = b.z + (b.uz * b.len) / 2;
    return Math.hypot(mx - x, mz - z) < r + b.len / 2 + 0.5;
  });
  for (let i = 0; i < n; i++) {
    const t = i * a,
      sx = Math.sin(t),
      sz = Math.cos(t);
    const px = sx * (r - 0.16),
      pz = sz * (r - 0.16);
    if (
      cuts.some((b) => {
        const dx = px + x - b.x,
          dz = pz + z - b.z;
        const s = dx * b.ux + dz * b.uz;
        return s > -1 && s < b.len + 1 && Math.abs(b.ux * dz - b.uz * dx) < b.w * 0.5 + 0.56;
      })
    )
      continue;
    const wall = island === court || island === chapel;
    const c = wall ? 0.52 : 0.18;
    shape.block([px, c * 0.4, pz], [a * r + 0.006, c + 0.18, 0.45], slate, [0, t, 0]);
    shape.block([px, c + 0.018, pz], [a * r, 0.119, 0.56], rock, [0, t, 0]);
    if (wall && i % 2 === 0) shape.block([px, c + 0.12, pz], [0.4, 0.34, 0.41], brass, [0, t, 0]);
    w.lighting.map.contact(x + px, z + pz, 0.86);
    if (i % 7 === 1 && island !== orchard && island !== field) w.bowl(x + px, h + c + 0.03, z + pz, 0.83);
  }
  w.add(shape, x, h, z);
}

export function causeway(w: Workshop) {
  for (const island of islands) platform(w, island);
  bridges.forEach((b, i) => crossing(w, b, i));
  for (const s of sides)
    for (const sign of sides) {
      const x = s * 5.8,
        z = sign * 7.8;
      w.tower(x, 0, z, sign < 0 ? 16.5 : 12.3, 1.26, "court", true);
      w.banner(x, 6.65, z + 0.87, 1.53, 4.92);
      w.shrine(x, 0, z + 1.32, -0.21 * s);
    }
  w.span(0, 0, -7.8, 11.6, 11.15, 0, false, "court");
  w.span(0, 0, 7.8, 11.6, 12, 0, true, "court");
  const gateway = new Forge();
  gateway.block([0, -1, 51.7], [11, 3, 2.2], pitch);
  gateway.block([0, 0.46, 51.09], [11, 0.16, 1.12], rock);
  for (const s of sides) {
    w.tower(4.36 * s, 0, 51, 22, 1.6, "gate");
    w.bowl(s * 3.3, 0.52, 50.94, 1.3);
  }
  gateway.ring([0, 6.8, 51], 2.5, 0.14, bronze, undefined, 90);
  gateway.ring([0, 6.8, 51], 2.19, 0.041, gold, undefined, 90);
  gateway.tube(
    [
      [0, 13.8, 51],
      [0, 9.3, 51],
    ],
    0.076,
    brass,
  );
  for (let i = 0; i < 32; i++) {
    const a = (tau * i) / 32;
    const p = (r: number): P => [Math.sin(a) * r, 6.8 + Math.cos(a) * r, 51];
    gateway.tube([p(2.2), p(2.78), p(i % 4 ? 2.9 : 3.77)], [0.027, 0.085, 0], trim, 5);
  }
  w.span(0, 0, 51, 8.72, 13.4);
  w.add(gateway, 0, 0, 0, 0, true);
  const line = new Forge();
  for (const r of [3.61, 4.1, 7.9]) line.ring([0, 0.007, 0], r, 0.017, trim, front, 104);
  w.add(line);
}
