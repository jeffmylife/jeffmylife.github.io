import {
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Vector3,
  type BufferGeometry,
  type Color,
  type Scene,
} from "three";
import { ball, bronzeSurface, hoop, rod } from "./bronze";
import { Builder, everywhere } from "./build";
import { Cave } from "./cave";
import type { Jobs } from "./jobs";
import { hill, type Land, type Site } from "./land";
import { Mason, ragged, round, straight, type Box, type Opening, type V } from "./masonry";
import { chance, clamp, dice, ease, mix, smooth } from "./noise";
import type { Surface, Uniforms } from "./surfaces";

export interface Fire {
  x: number;
  y: number;
  z: number;
  size: number;
  level: number;
  // The light and the flame of somebody else's torch have their own colour.
  tint?: Color;
  dye?: number;
  // How far its light carries, when that is not a matter of its size.
  reach?: number;
  // Which flame it is, 0 to 1, for a fire that moves. Others go by their place.
  seed?: number;
}
type Part = { mesh: Mesh | Group; move: (part: Mesh | Group, awake: number, time: number) => void };
export interface Looks {
  stone: Surface;
  ivy: Surface;
  cave: Surface;
}

// One ruin, cave or machine: its stones, its solids, and what wakes in it.
export class Place {
  readonly group = new Group();
  readonly boxes: Box[] = [];
  readonly fires: Fire[] = [];
  readonly heart = new Vector3();
  readonly cave: Cave | null;
  readonly parts: Part[] = [];
  readonly glow = { value: 0 };
  // Trees and flowers that belong to the place itself.
  readonly garden: { kind: "fern" | "flowers" | "bluebells" | "grass"; at: number[] }[] = [];
  private readonly late: Box[] = [];
  private readonly trash: { dispose(): void }[] = [];
  awake = false;
  level = 0;
  ready = false;
  gone = false;

  constructor(
    readonly site: Site,
    private readonly land: Land,
    private readonly looks: Looks,
    private readonly shared: Uniforms,
  ) {
    this.cave = site.kind === "cave" ? new Cave(site, land) : null;
    this.group.position.y = 0;
  }

  *build(): Generator<void, void, void> {
    const { site } = this,
      m = new Mason(site.seed);
    if (site.kind === "castle") yield* this.castle(m);
    else if (site.kind === "tower") yield* this.tower(m);
    else if (site.kind === "valley") yield* this.valley(m);
    else if (site.kind === "ring") yield* this.ring(m);
    else yield* this.hollow(m);
    if (this.gone) return;
    for (const b of m.boxes) this.boxes.push({ ...b, x: b.x + site.x, z: b.z + site.z });
    this.solid(m.geometry(), this.looks.stone, [1, 2]);
    yield;
    if (m.ivy.count) this.solid(single(m.ivy.geometry()), this.looks.ivy, [1]);
    if (this.awake) {
      this.level = 1;
      this.boxes.push(...this.late);
      this.late.length = 0;
    }
    this.ready = true;
  }

  private solid(g: BufferGeometry, look: Surface, layers: number[]) {
    const mesh = new Mesh(g, look.look);
    mesh.userData.caster = look.caster;
    for (const l of layers) mesh.layers.enable(l);
    this.group.add(mesh);
    this.trash.push(g);
    return mesh;
  }
  private bronze(b: Builder) {
    const look = bronzeSurface(this.shared, this.glow);
    this.trash.push(look.look, look.caster);
    return this.solid(b.geometry(), look, [1, 2]);
  }
  // Local position, turned with the place.
  private at(x: number, z: number): [number, number] {
    const c = Math.cos(this.site.yaw),
      s = Math.sin(this.site.yaw);
    return [x * c + z * s, -x * s + z * c];
  }
  private ground = (x: number, z: number) => this.land.height(this.site.x + x, this.site.z + z);

  // The stone bowl that waits for the flame.
  private bowl(m: Mason, x: number, y: number, z: number, size = 1) {
    const profile: [number, number][] = [
      [0.46, 0],
      [0.46, 0.12],
      [0.3, 0.2],
      [0.21, 0.4],
      [0.2, 0.62],
      [0.27, 0.74],
      [0.5, 0.86],
      [0.61, 1],
      [0.62, 1.07],
      [0.54, 1.07],
      [0.42, 0.98],
      [0.02, 0.92],
    ];
    const first = m.tube(
      profile.map(([, h]): V => [x, y + h * size, z]),
      (t) => profile[Math.round(t * (profile.length - 1))][0] * size,
      28,
      { data: [0.7, 0.35, 0.95, 1], around: 3 },
    );
    m.smoothFrom(first, 28);
    for (let i = first; i < m.count; i++) m.face.push(0, 0, 9, 9);
    m.boxes.push({ x, z, yaw: 0, hx: 0.42 * size, hz: 0.42 * size, y0: y - 1, y1: y + size });
    this.heart.set(this.site.x + x, y + 1.02 * size, this.site.z + z);
    this.fires.push({ x: this.heart.x, y: this.heart.y, z: this.heart.z, size: 1.5 * size, level: 1 });
  }
  private hang(b: Builder, move: Part["move"]) {
    const mesh = this.bronze(b);
    this.parts.push({ mesh, move });
    return mesh;
  }

  // A round tower with a stair winding up inside it. Returns the top floor.
  private *spire(
    m: Mason,
    x: number,
    z: number,
    y0: number,
    r: number,
    high: number,
    door: number,
    bite: number,
    moss = 0.5,
  ): Generator<void, number, void> {
    const thick = 0.85,
      inner = r - thick / 2,
      wide = Math.min(1.7, inner * 0.42),
      seed = this.site.seed & 0xffff;
    const length = Math.PI * 2 * r,
      openings: Opening[] = [{ u: door * r, width: 1.9, sill: 0, spring: 1.75, point: 0.7 }];
    const rise = 0.27,
      count = Math.floor(high / rise),
      turn = 0.42 / (inner - wide * 0.5),
      start = door + 0.75;
    for (let k = 1; k < high / 4.4; k++) {
      const a = (door + 1.7 + k * 2.1) % 6.283;
      openings.push({ u: a * r, width: 0.95, sill: k * 4.2 + 0.4, spring: k * 4.2 + 1.9, point: 0.9 });
    }
    openings.sort((a, b) => a.u - b.u);
    const top = ragged(high + 3.1, bite, seed, 4.5);
    m.wall({
      line: round(x, z, r),
      length,
      y0,
      top: (u) => Math.max(high + 0.55, top(u)),
      thick,
      openings: openings.filter((o) => o.u > 1 && o.u < length - 1),
      moss,
      bent: true,
    });
    yield;
    for (let k = 0; k < count; k++) {
      const a = start + k * turn,
        d = inner - wide / 2;
      m.slab(
        x + Math.sin(a) * d,
        y0 + (k + 0.5) * rise + 0.03,
        z + Math.cos(a) * d,
        turn * inner * 0.56,
        rise * 0.52,
        wide / 2,
        a,
        moss * 0.6,
        0.85,
      );
    }
    // The floor leaves a gap where the stair comes through, thirteen steps long
    // so that nobody meets it with their head.
    const last = start + (count - 1) * turn,
      floor = y0 + count * rise;
    for (let q = -Math.ceil(inner); q <= inner; q++)
      for (let p = -Math.ceil(inner); p <= inner; p++) {
        const d = Math.hypot(p, q);
        if (d > inner + 0.35) continue;
        let a = last - Math.atan2(p, q);
        a -= Math.floor(a / 6.2832) * 6.2832;
        if (d > inner - wide - 0.75 && a < 13 * turn && a > -0.1) continue;
        m.slab(x + p, floor - 0.12, z + q, 0.495, 0.13, 0.495, 0, moss, 0.95);
      }
    yield;
    return floor;
  }

  private *castle(m: Mason): Generator<void, void, void> {
    const { site } = this,
      y = site.y,
      seed = site.seed & 0xffff,
      yaw = site.yaw;
    const wide = 9,
      half = 22,
      along = yaw - Math.PI / 2;
    const [wx, wz] = this.at(-wide, -half),
      [ex, ez] = this.at(wide, -half);
    const windows = Array.from({ length: 6 }, (_, k): Opening => ({
      u: 3.7 + k * 7.32,
      width: 2.5,
      sill: 2.9,
      spring: 6.1,
      point: 0.9,
    }));
    m.wall({
      line: straight(wx, wz, along),
      length: half * 2,
      y0: y,
      top: ragged(13, 9.5, seed, 9),
      thick: 1.15,
      openings: windows,
      moss: 0.55,
    });
    yield;
    m.wall({
      line: straight(ex, ez, along),
      length: half * 2,
      y0: y,
      top: ragged(12, 11.5, seed + 1, 8),
      thick: 1.15,
      openings: windows,
      moss: 0.55,
    });
    yield;
    // The great window behind the dais.
    const jag = ragged(17, 3.5, seed + 2, 5);
    m.wall({
      line: straight(wx, wz, yaw),
      length: wide * 2,
      y0: y,
      top: (u) => jag(u) - Math.abs(u - wide) * 0.62,
      thick: 1.3,
      openings: [
        { u: wide, width: 6.2, sill: 3.4, spring: 7.4, point: 0.75 },
        { u: 2.5, width: 1.3, sill: 3, spring: 6, point: 1 },
        { u: wide * 2 - 2.5, width: 1.3, sill: 3, spring: 6, point: 1 },
      ],
      moss: 0.5,
    });
    for (const e of [-1, 0, 1]) {
      const [px, pz] = this.at(e * 1.55, -half);
      for (let k = 0; k < 9 - Math.abs(e) * 1; k++)
        if (m.roll() < 0.93 - k * 0.05)
          m.slab(px, y + 3.7 + k * 0.62, pz, 0.12, 0.3, 0.2, yaw, 0.2, 1, false);
    }
    yield;
    const [fx, fz] = this.at(-wide, half);
    m.wall({
      line: straight(fx, fz, yaw),
      length: wide * 2,
      y0: y,
      top: ragged(11, 7, seed + 3, 5),
      thick: 1.3,
      openings: [{ u: wide, width: 4.2, sill: 0, spring: 3.3, point: 0.85 }],
      moss: 0.7,
    });
    yield;
    const reach = 4.7,
      high = 8.2;
    for (let k = 0; k < 6; k++) {
      const z = -half + 3.7 + k * 7.32,
        stand = [-1, 1].map((e) => chance(k, e, seed + 7) > 0.2);
      for (const e of [-1, 1]) {
        const [px, pz] = this.at(e * reach, z),
          whole = stand[e < 0 ? 0 : 1];
        m.pier(px, pz, y, whole ? high : 1.2 + 4 * chance(k, e, seed + 8), 0.62, 0.5, whole);
        if (!whole) continue;
        const [sx, sz] = this.at(e * (wide - 0.4), z);
        m.rib(
          [px, y + high + 0.1, pz],
          [sx, y + high - 0.2, sz],
          2.4,
          chance(k, e, seed + 9) < 0.55 ? 1 : 0.35,
          0.34,
        );
      }
      if (stand[0] && stand[1]) {
        const [ax, az] = this.at(-reach, z),
          [bx, bz] = this.at(reach, z);
        m.rib(
          [ax, y + high + 0.1, az],
          [bx, y + high + 0.1, bz],
          5.4,
          chance(k, 4, seed + 10) < 0.62 ? 1 : 0.3 + 0.4 * chance(k, 5, seed + 10),
          0.42,
        );
      }
      if (k < 5)
        for (const e of [-1, 1])
          if (stand[e < 0 ? 0 : 1] && chance(k + 1, e, seed + 7) > 0.2) {
            const [ax, az] = this.at(e * reach, z),
              [bx, bz] = this.at(e * reach, z + 7.32);
            m.rib(
              [ax, y + high + 0.1, az],
              [bx, y + high + 0.1, bz],
              4,
              chance(k, e + 6, seed + 11) < 0.7 ? 1 : 0.4,
              0.36,
            );
          }
      yield;
    }
    m.paving(0, 0, yaw, wide - 0.8, half - 0.9, this.ground, 0.38, seed + 12);
    const [dx, dz] = this.at(0, -11);
    m.steps(dx, dz, yaw + Math.PI, y, 3, 9.5, 0.22, 0.6);
    const [px, pz] = this.at(0, -16.8);
    for (let q = -2; q <= 2; q++)
      for (let p = -3; p <= 3; p++) {
        const [sx, sz] = this.at(p * 1.36, -16.2 + q * 1.42);
        m.slab(sx, y + 0.26, sz, 0.67, 0.4, 0.7, yaw, 0.35, 0.95);
      }
    this.bowl(m, px, y + 0.66, pz, 1.15);
    m.rubble(...this.at(5, 6), 4, 22, this.ground);
    m.rubble(...this.at(-6, 14), 4, 18, this.ground);
    m.rubble(...this.at(11, -4), 5, 26, this.ground);
    yield;
    const [tx, tz] = this.at(wide + 4.4, half - 1);
    yield* this.spire(m, tx, tz, y, 3.7, 13.5, clamp((((yaw + 0.4) % 6.283) + 6.283) % 6.283, 0.6, 5.6), 4);
    // A great wheel of lamps, fallen, that the flame lifts back to the roof.
    const wheel = hoop(3, 0.36, 0.14);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI;
      rod(wheel, [Math.cos(a) * 3, 0, Math.sin(a) * 3], [-Math.cos(a) * 3, 0, -Math.sin(a) * 3], 0.045);
    }
    ball(wheel, 0, 0, 0, 0.3);
    const [cx, cz] = this.at(0.6, -3.5),
      first = this.fires.length;
    for (let k = 0; k < 8; k++) this.fires.push({ x: 0, y: 0, z: 0, size: 0.5, level: 0 });
    this.hang(wheel, (mesh, awake, time) => {
      const up = smooth(0.1, 0.85, awake),
        sway = Math.sin(time * 0.5) * 0.02 * up,
        turn = yaw + awake * 2 + time * 0.09 * up;
      mesh.position.set(cx, y + mix(1.1, 7.7, up), cz);
      mesh.rotation.set(mix(0.42, sway, up), turn, mix(0.16, sway * 0.6, up), "YXZ");
      mesh.updateMatrix();
      const p = new Vector3();
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        p.set(Math.cos(a) * 3, 0.2, Math.sin(a) * 3).applyMatrix4(mesh.matrix);
        Object.assign(this.fires[first + k], {
          x: p.x + site.x,
          y: p.y,
          z: p.z + site.z,
          level: smooth(0.6 + k * 0.03, 0.75 + k * 0.03, awake),
        });
      }
    });
  }

  private *tower(m: Mason): Generator<void, void, void> {
    const { site } = this,
      y = site.y,
      seed = site.seed & 0xffff,
      door = (((site.yaw + Math.PI) % 6.283) + 6.283) % 6.283;
    const floor = yield* this.spire(m, 0, 0, y, 5.4, 20.5, clamp(door, 0.6, 5.6), 2.3, 0.45);
    this.bowl(m, 0, floor, 0, 1.1);
    // Buttresses and what is left of a wall around the foot.
    for (let k = 0; k < 5; k++) {
      const a = door + 0.9 + k * 1.12;
      for (let q = 0; q < 9 - (k % 3) * 2; q++) {
        const d = 6.25 - q * 0.07;
        m.slab(Math.sin(a) * d, y + 0.4 + q * 0.8, Math.cos(a) * d, 0.55, 0.4, 0.9 - q * 0.05, a, 0.55, 0.9);
      }
    }
    m.wall({
      line: round(0, 0, 14.5),
      length: Math.PI * 2 * 14.5,
      y0: y,
      top: (u) => ragged(3.4, 4.2, seed + 4, 7)(u) - 0.3,
      thick: 0.9,
      openings: [{ u: clamp(door, 0.3, 5.9) * 14.5, width: 2.6, sill: 0, spring: 2, point: 0.5 }],
      moss: 0.8,
      bent: true,
    });
    m.rubble(9, 3, 4, 20, this.ground);
    m.paving(0, 0, site.yaw, 4.2, 4.2, () => y + 0.02, 0.1, seed);
    yield;
    // Rings that once followed the stars.
    const centre = floor + 3.5;
    [2.6, 2.05, 1.5].forEach((r, k) => {
      const b = hoop(r, 0.2 - k * 0.03, 0.08, k < 2);
      if (k === 2) rod(b, [0, 0, -r], [0, 0, r], 0.02);
      for (let q = 0; q < 2; q++)
        ball(b, Math.cos(q * 2.4 + k) * r, 0, Math.sin(q * 2.4 + k) * r, 0.13 + 0.05 * ((q + k) % 2));
      const tilt = [0.35, 1.1, 1.9][k];
      this.hang(b, (mesh, awake, time) => {
        const go = smooth(0.15, 1, awake),
          t = time * [0.21, -0.33, 0.5][k] * go;
        mesh.position.set(0, mix(floor + 0.85 + k * 0.1, centre, smooth(0, 0.7, awake)), 0);
        mesh.rotation.set(mix(0.12 * k, tilt, go) + t * 0.3, t + k, mix(0.1, tilt * 0.4, go), "XYZ");
      });
    });
  }

  private *valley(m: Mason): Generator<void, void, void> {
    const { site } = this,
      seed = site.seed & 0xffff,
      yaw = site.yaw,
      base = -2.6;
    const arches = (n: number, gap: number, width: number, spring: number) =>
      Array.from({ length: n }, (_, k): Opening => ({
        u: gap * (k + 0.5),
        width,
        sill: 0,
        spring,
        point: 0.42,
      }));
    const [ax, az] = this.at(-42, -15);
    const top = ragged(14.2, 11, seed, 11);
    m.wall({
      line: straight(ax, az, yaw),
      length: 84,
      y0: base,
      top,
      thick: 1.7,
      openings: arches(12, 7, 4.9, 6.2),
      moss: 0.75,
      course: 0.52,
    });
    yield;
    const [bx, bz] = this.at(17, -14);
    m.wall({
      line: straight(bx, bz, yaw - Math.PI / 2),
      length: 49,
      y0: base,
      top: ragged(11, 11.5, seed + 1, 8),
      thick: 1.5,
      openings: arches(7, 7, 4.7, 4.9),
      moss: 0.8,
      course: 0.5,
    });
    yield;
    // A tower standing in the water, on a wide round foot.
    for (let k = 0; k < 2; k++)
      m.wall({
        line: round(0, 0, 7.2 - k * 0.85),
        length: Math.PI * 2 * (7.2 - k * 0.85),
        y0: base,
        top: () => 2.6 + k * 0.42,
        thick: 1.4,
        moss: 0.7,
        bent: true,
      });
    const door = (((yaw + 0.2) % 6.283) + 6.283) % 6.283;
    const floor = yield* this.spire(m, 0, 0, 0.45, 4.9, 12.5, clamp(door, 0.5, 5.7), 5, 0.65);
    m.paving(0, 0, yaw, 3.6, 3.6, () => 0.5, 0.05, seed);
    m.boxes.push({ x: 0, z: 0, yaw: 0, hx: 4.6, hz: 4.6, y0: -3, y1: 0.55 });
    this.bowl(m, 0, floor, 0, 1.1);
    const [rx, rz] = this.at(-20, 14);
    m.rubble(rx, rz, 9, 34, (x, z) => Math.max(this.ground(x, z), -1.6) - 0.1, 0.8);
    yield;
    // Stepping stones sleep on the lake bed until the tower wakes.
    const stones = new Mason(seed + 5),
      random = dice(seed + 6);
    const away = clamp(door, 0.5, 5.7);
    for (let k = 0; k < 26; k++) {
      const d = 8.6 + k * 1.62,
        a = away + Math.sin(k * 0.35) * 0.09;
      const x = Math.sin(a) * d,
        z = Math.cos(a) * d;
      if (this.ground(x, z) > 0.35) break;
      stones.slab(
        x,
        0.02,
        z,
        0.72 + random() * 0.2,
        0.3,
        0.6 + random() * 0.12,
        a + (random() - 0.5) * 0.3,
        0.6,
        0.95,
      );
    }
    for (const b of stones.boxes) this.late.push({ ...b, x: b.x + site.x, z: b.z + site.z });
    if (stones.count) {
      const mesh = this.solid(stones.geometry(), this.looks.stone, [1, 2]);
      this.parts.push({
        mesh,
        move: (p, awake) => void (p.position.y = -2.4 * (1 - smooth(0.05, 0.95, awake))),
      });
    }
    const crownwork = hoop(3.1, 0.3, 0.1);
    this.hang(crownwork, (mesh, awake, time) => {
      const go = smooth(0.1, 0.9, awake);
      mesh.position.set(0, floor + mix(0.35, 4.1, go), 0);
      mesh.rotation.set(
        mix(0.12, Math.sin(time * 0.3) * 0.12, go),
        time * 0.16 * go,
        mix(0.05, Math.cos(time * 0.23) * 0.1, go),
      );
    });
  }

  private *ring(m: Mason): Generator<void, void, void> {
    const { site } = this,
      y = site.y,
      seed = site.seed & 0xffff,
      random = dice(seed);
    for (let k = 0; k < 3; k++)
      m.wall({
        line: round(0, 0, 9.4 - k * 0.9),
        length: Math.PI * 2 * (9.4 - k * 0.9),
        y0: y - 0.5,
        top: () => 0.78 + k * 0.26,
        thick: 1.05,
        course: 0.26,
        moss: 0.75,
        bent: true,
      });
    yield;
    // Tall stones keep watch, some of them still carrying a lintel.
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + site.yaw + 0.35,
        d = 14.5,
        x = Math.sin(a) * d,
        z = Math.cos(a) * d,
        h = 2.6 + random() * 2.3,
        g = this.ground(x, z);
      if (random() < 0.16) {
        m.block(
          [x, g + 0.35, z],
          [h / 2, 0.42, 0.55],
          [Math.cos(a + 1), 0.05, -Math.sin(a + 1)],
          [-0.05, 1, 0],
          0.9,
          0.8,
        );
        continue;
      }
      m.menhir(x, z, g, h, a);
    }
    const [hx, hz] = this.at(0, 11.4);
    this.bowl(m, hx, this.ground(hx, hz) - 0.05, hz, 1.1);
    yield;
    const rings: [number, number, number, number][] = [
      [6.3, 0.95, 0.36, 0],
      [5.25, 0.72, 0.28, 1],
      [4.35, 0.52, 0.22, 2],
    ];
    for (const [r, wide, deep, k] of rings) {
      const b = hoop(r, wide, deep);
      if (k === 2) {
        rod(b, [-r, 0, 0], [r, 0, 0], 0.09);
        ball(b, 0, 0, 0, 0.75);
      }
      if (k < 2) for (const e of [-1, 1]) ball(b, e * (r - deep * 1.3), 0, 0, 0.3);
      this.hang(b, (mesh, awake, time) => {
        const up = smooth(0, 0.7, awake),
          go = smooth(0.35, 1, awake),
          t = time * go;
        // It shudders free of the soil before it rises.
        const shake = Math.sin(awake * 90) * 0.03 * smooth(0, 0.08, awake) * smooth(0.4, 0.2, awake);
        mesh.position.set(shake, y + mix(0.75 - k * 0.1, 8.2, up), shake * 0.7);
        mesh.rotation.set(
          mix(1.18 + k * 0.05, [1.25, 0.6, 1.57][k] + t * [0.05, 0.16, 0.27][k], go),
          mix(site.yaw + 0.3 + k * 0.04, site.yaw + t * [0.2, -0.29, 0.4][k], go),
          mix(0.1 * k, t * [0.03, 0.11, -0.2][k], go),
          "YXZ",
        );
      });
    }
    this.fires.push({ x: site.x, y: y + 8.2, z: site.z, size: 1.9, level: 0 });
    const fire = this.fires[this.fires.length - 1];
    this.parts.push({ mesh: new Group(), move: (_, awake) => void (fire.level = smooth(0.75, 1, awake)) });
  }

  private *hollow(m: Mason): Generator<void, void, void> {
    const { site, land } = this,
      cave = this.cave!,
      y = site.y;
    const s = Math.sin(site.yaw),
      c = Math.cos(site.yaw);
    const place = (side: number, out: number): [number, number] => [c * side - s * out, -s * side - c * out];
    // A carved doorway where the tunnel meets the open air.
    let out = 78;
    while (out > 55 && land.height(site.x + place(0, out)[0], site.z + place(0, out)[1]) < y + 1.7)
      out -= 0.5;
    const [wx, wz] = place(-5.5, out + 0.6);
    m.wall({
      line: straight(wx, wz, site.yaw),
      length: 11,
      y0: y - 0.4,
      top: ragged(6.2, 2.6, site.seed & 0xffff, 3),
      thick: 1.6,
      openings: [{ u: 5.5, width: 4, sill: 0, spring: 2.5, point: 0.6 }],
      moss: 0.9,
    });
    for (const e of [-1, 1]) {
      const [px, pz] = place(e * 3.1, out + 2.2);
      m.pier(px, pz, y - 0.2, e > 0 ? 4.4 : 2.1, 0.42, 0.8, e > 0);
    }
    const [qx, qz] = place(0, out + 4);
    m.paving(qx, qz, site.yaw, 2, 5, () => y, 0.3, 5);
    m.rubble(...place(5, out + 3), 3, 16, this.ground, 0.8);
    yield;
    const floor = y + cave.floor,
      level = () => floor + 0.1;
    // Inside: a round of paving under the light, and the bowl beside it.
    m.paving(0, 0, site.yaw, 5.2, 5.2, level, 0.3, 9);
    const [bx, bz] = place(0.6, 6.6);
    this.bowl(m, bx, floor + 0.05, bz, 1.05);
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + 0.5,
        d = 9.4;
      if (Math.abs(Math.cos(a - site.yaw - Math.PI)) > 0.93) continue;
      m.pier(
        Math.sin(a) * d,
        Math.cos(a) * d,
        floor - 0.2,
        1.4 + 5.2 * chance(k, 3, site.seed & 0xffff),
        0.5,
        0.4,
        k % 2 === 0,
      );
    }
    m.rubble(4, -5, 4, 18, level, 0.5);
    yield;
    const random = dice(site.seed + 2);
    for (let k = 0; k < 90; k++) {
      const a = random() * 6.283,
        d = 0.6 + random() * 4.6;
      const kind = (["fern", "flowers", "bluebells", "grass"] as const)[Math.floor(random() ** 1.4 * 4)];
      this.garden.push({
        kind,
        at: [
          site.x + Math.cos(a) * d,
          floor + 0.05,
          site.z + Math.sin(a) * d,
          0.45 + random() * 0.5,
          random() * 6.28,
          random(),
          0.5,
          0,
        ],
      });
    }
    for (const [r, wide, deep, k] of [
      [3.3, 0.5, 0.2, 0],
      [2.65, 0.36, 0.15, 1],
    ]) {
      const b = hoop(r, wide, deep);
      if (k) {
        rod(b, [-r, 0, 0], [r, 0, 0], 0.05);
        ball(b, 0, 0, 0, 0.42);
      }
      this.hang(b, (mesh, awake, time) => {
        const up = smooth(0, 0.75, awake),
          t = time * smooth(0.4, 1, awake);
        mesh.position.set(0, floor + mix(0.5, 5.4, up), 0);
        mesh.rotation.set(
          mix(1.3 - k * 0.2, 0.5 + k + t * [0.12, 0.3][k], up),
          site.yaw + 0.6 + t * [0.25, -0.35][k],
          t * 0.07,
          "YXZ",
        );
      });
    }
    this.fires.push({ x: site.x, y: floor + 5.4, z: site.z, size: 1.2, level: 0 });
    const fire = this.fires[this.fires.length - 1];
    this.parts.push({ mesh: new Group(), move: (_, awake) => void (fire.level = smooth(0.8, 1, awake)) });
    let shape: BufferGeometry | null = null;
    yield* cave.mesh(land, (g) => (shape = g));
    if (this.gone || !shape) return;
    const mesh = this.solid(shape, this.looks.cave, [1]);
    mesh.position.y = y;
  }

  wake() {
    this.awake = true;
  }
  update(dt: number, time: number) {
    if (!this.ready) return;
    if (this.awake && this.level < 1) {
      this.level = Math.min(1, this.level + dt / 9);
      if (this.level > 0.94 && this.late.length) this.boxes.push(...this.late.splice(0));
    }
    this.glow.value = ease(this.glow.value, this.awake ? smooth(0, 0.6, this.level) : 0, 3, dt);
    for (const p of this.parts) p.move(p.mesh, this.level, time);
    this.fires[0].level = this.awake ? smooth(0, 0.04, this.level) : 0;
  }
  // The top of a hill cave's shaft, and its mouth, for cutting the ground.
  holes(ox: number, oz: number) {
    const { cave, site } = this;
    if (!cave) return null;
    const [a, b] = cave.mouth;
    return {
      a: [a[0] + site.x - ox, a[1] + site.y, a[2] + site.z - oz, cave.mouthRadius],
      b: [b[0] + site.x - ox, b[1] + site.y, b[2] + site.z - oz, 0],
      well: [site.x - ox, site.y + cave.well.y, site.z - oz, cave.well.r],
    };
  }
  // Whether plants must keep clear of a spot.
  bars(x: number, z: number, y: number) {
    const { site } = this,
      dx = x - site.x,
      dz = z - site.z,
      d = Math.hypot(dx, dz);
    if (this.cave) {
      if (d < 3.6) return true;
      const [a, b] = this.cave.mouth,
        ex = b[0] - a[0],
        ez = b[2] - a[2],
        t = clamp(((dx - a[0]) * ex + (dz - a[2]) * ez) / (ex * ex + ez * ez));
      return Math.hypot(dx - a[0] - ex * t, dz - a[2] - ez * t) < 4.4 && y < site.y + 5.5;
    }
    if (d > site.pad + 12) return false;
    for (const box of this.boxes) {
      const c = Math.cos(box.yaw),
        s = Math.sin(box.yaw),
        px = x - box.x,
        pz = z - box.z;
      if (
        Math.abs(px * c - pz * s) < box.hx + 0.35 &&
        Math.abs(px * s + pz * c) < box.hz + 0.35 &&
        box.y0 < y + 2 &&
        box.y1 > y - 0.5
      )
        return true;
    }
    return false;
  }
  dispose(scene: Scene) {
    this.gone = true;
    scene.remove(this.group);
    for (const t of this.trash) t.dispose();
  }
}

// Wrap one mesh as a single copy, so it can share the plants' shader.
function single(shape: BufferGeometry) {
  const g = new InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) g.setAttribute(name, attribute);
  g.setIndex(shape.index);
  g.setAttribute("aPlace", new InstancedBufferAttribute(new Float32Array([0, 0, 0, 1]), 4));
  g.setAttribute("aSpin", new InstancedBufferAttribute(new Float32Array([0, 0.35, 0, 0]), 4));
  g.instanceCount = 1;
  g.boundingSphere = everywhere;
  return g;
}

// Builds places as the player nears them and lets them go again afterwards.
export class Places {
  readonly list = new Map<string, Place>();
  private lastX = 1e9;
  private lastZ = 1e9;
  ox = 0;
  oz = 0;

  constructor(
    private readonly land: Land,
    private readonly scene: Scene,
    private readonly jobs: Jobs,
    private readonly looks: Looks,
    private readonly shared: Uniforms,
    private readonly awake: (key: string) => boolean,
    private readonly built: (p: Place) => void,
    private readonly reach: number,
  ) {}

  update(x: number, z: number, dt: number, time: number) {
    if (Math.hypot(x - this.lastX, z - this.lastZ) > 12) {
      this.lastX = x;
      this.lastZ = z;
      for (const site of this.land.around(x, z, this.reach)) {
        if (this.list.has(site.key)) continue;
        const p = new Place(site, this.land, this.looks, this.shared);
        p.awake = this.awake(site.key);
        this.list.set(site.key, p);
        this.jobs.add(
          this.raise(p),
          () => Math.hypot(site.x - this.lastX, site.z - this.lastZ) / 160,
          () => p.gone,
        );
      }
      for (const [key, p] of this.list)
        if (Math.hypot(p.site.x - x, p.site.z - z) > this.reach + 160) {
          p.dispose(this.scene);
          this.list.delete(key);
        }
      this.cutHoles(x, z);
    }
    for (const p of this.list.values())
      if (Math.hypot(p.site.x - x, p.site.z - z) < 420 || !p.level) p.update(dt, time);
  }
  private *raise(p: Place): Generator<void, void, void> {
    yield* p.build();
    if (p.gone) return;
    p.group.position.set(p.site.x - this.ox, 0, p.site.z - this.oz);
    p.update(0, 0);
    this.scene.add(p.group);
    this.lastX = 1e9;
    this.built(p);
  }
  private cutHoles(x: number, z: number) {
    const caves = [...this.list.values()]
      .filter((p) => p.cave && p.ready)
      .sort((a, b) => Math.hypot(a.site.x - x, a.site.z - z) - Math.hypot(b.site.x - x, b.site.z - z));
    for (let i = 0; i < 2; i++) {
      const h = caves[i]?.holes(this.ox, this.oz);
      const { uMouth, uWell } = this.shared;
      uMouth.value[i * 2].fromArray(h?.a ?? [0, 0, 0, 0]);
      uMouth.value[i * 2 + 1].fromArray(h?.b ?? [0, 0, 0, 0]);
      uWell.value[i].fromArray(h?.well ?? [0, 0, 0, 0]);
    }
  }
  shift(ox: number, oz: number) {
    this.ox = ox;
    this.oz = oz;
    for (const p of this.list.values()) p.group.position.set(p.site.x - ox, 0, p.site.z - oz);
    this.lastX = 1e9;
  }
  bars = (x: number, z: number, y: number) => {
    const p = this.list.get(this.land.siteAt(x, z).key);
    return !!p && p.bars(x, z, y);
  };
  // The cave whose hollow holds this point, if any.
  under(x: number, y: number, z: number) {
    const p = this.list.get(this.land.siteAt(x, z).key);
    if (!p?.cave || !p.ready) return null;
    if (Math.hypot(x - p.site.x, z - p.site.z) > hill.radius + 8) return null;
    return p.cave.dist(x - p.site.x, y - p.site.y, z - p.site.z) < 0.5 ? p : null;
  }
  dispose() {
    for (const p of this.list.values()) p.dispose(this.scene);
    this.list.clear();
  }
}
