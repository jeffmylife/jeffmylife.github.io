import {
  CircleGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  type BufferGeometry,
  type Material,
  type Scene,
} from "three";
import { Forge, bronze, gold, fire, tau, randomSequence, type P, type Pigment } from "../vespers/forge";
import { pillar, arcade } from "../vespers/cathedral";
import { type Lighting, mirrorLayer, shadowLayer } from "./lighting";
import { masonry, painting } from "./surfaces";
import type { Art } from "./art";

export const pale: Pigment = [0x968575, 0.2, 0.73];
export const rock: Pigment = [0x655f60, 0.19, 0.79];
export const slate: Pigment = [0x454651, 0.23, 0.67];
export const pitch: Pigment = [0x272633, 0.17, 0.82];
export const trim: Pigment = [0xb18a55, 0.65, 0.39];
export const brass: Pigment = [0x796045, 0.71, 0.49];
export const paleFire: Pigment = [0xffb760, 0.13, 0.45, 4.5];
export const front: P = [-Math.PI / 2, 0, 0];
export const pi = Math.PI;
export const sides = [-1, 1];

export type Flame = { x: number; y: number; z: number; scale: number; tone: number };
type Batch = {
  shape: BufferGeometry;
  material: Material;
  items: Matrix4[];
  mirror: boolean;
  cast: boolean;
  distance: number;
};

export function place<T extends Object3D>(
  o: T,
  x: number,
  y: number,
  z: number,
  angle = 0,
  scale: P = [1, 1, 1],
) {
  o.position.set(x, y, z);
  o.rotation.y = angle;
  o.scale.set(...scale);
  return o;
}

export function show<T extends Object3D>(o: T, cast = true, reflect = false) {
  o.traverse((m) => {
    if (cast) m.layers.enable(shadowLayer);
    if (reflect) m.layers.enable(mirrorLayer);
  });
  return o;
}

export class Workshop {
  readonly stone;
  readonly floor;
  readonly flag;
  readonly lancet;
  readonly fresco;
  readonly relief;
  readonly rose;
  readonly orrery;
  readonly lamps: Flame[] = [];
  readonly walkable: Mesh[] = [];
  readonly updates: Array<(t: number) => void> = [];
  readonly ranges: { mesh: Object3D; x: number; z: number; max: number }[] = [];
  readonly random = randomSequence(384726);
  private readonly template = new Object3D();
  private readonly batches = new Map<string, Batch>();
  private readonly geometry = new Map<string, BufferGeometry>();
  constructor(
    readonly scene: Scene,
    readonly art: Art,
    readonly lighting: Lighting,
  ) {
    this.floor = masonry(lighting, true);
    this.stone = masonry(lighting);
    this.flag = painting(lighting, art.banner, "cloth", 1.05);
    this.lancet = painting(lighting, art.lancet, "glass", 2.67);
    this.orrery = painting(lighting, art.rosenight, "glass", 2.62);
    this.rose = painting(lighting, art.rosedawn, "glass", 1.9);
    this.fresco = painting(lighting, art.mural, "paint", 1.2);
    this.relief = painting(lighting, art.tides, "relief", 1.2);
  }

  keep(mesh: Object3D, x: number, z: number, max: number) {
    this.ranges.push({ mesh, x, z, max });
  }
  add(shape: Forge, x = 0, y = 0, z = 0, angle = 0, reflect = false, cast = true) {
    const m = place(shape.mesh(this.stone, false), x, y, z, angle);
    this.scene.add(show(m, cast, reflect));
    return m;
  }
  // Maintain one source geometry per repeated ornament. Keep batches
  // spatially local so looking into the nave culls the far side gardens.
  instance(
    name: string,
    create: () => Forge | BufferGeometry,
    at: P,
    size: number | P,
    angle = 0,
    area = "",
    mirror = false,
    range = 0,
    cast = true,
  ) {
    const id = name + "-" + area;
    let batch = this.batches.get(id);
    if (!batch) {
      let shape = this.geometry.get(name);
      if (!shape) {
        const source = create();
        shape = source instanceof Forge ? source.geometry() : source;
        this.geometry.set(name, shape);
      }
      batch = { shape, material: this.stone, items: [], mirror, cast, distance: range };
      this.batches.set(id, batch);
    }
    const item = place(this.template, ...at, angle, typeof size === "number" ? [size, size, size] : size);
    item.updateMatrix();
    batch.items.push(item.matrix.clone());
  }
  finish() {
    for (const b of this.batches.values()) {
      const group = new InstancedMesh(b.shape, b.material, b.items.length);
      b.items.forEach((m, i) => group.setMatrixAt(i, m));
      this.scene.add(show(group, b.cast, b.mirror));
      if (b.distance) {
        group.computeBoundingSphere();
        const { center, radius } = group.boundingSphere!;
        this.keep(group, center.x, center.z, b.distance + radius);
      }
    }
    this.batches.clear();
  }

  ground(x: number, y: number, z: number, w: number, d = 0, yaw = 0) {
    const tile = new Mesh(d ? new PlaneGeometry(w, d) : new CircleGeometry(w, 100), this.floor);
    tile.position.set(x, y, z);
    tile.rotation.set(-pi / 2, yaw, 0, "YXZ");
    this.walkable.push(tile);
    this.scene.add(tile);
    return tile;
  }
  panel(
    material: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    angle = 0,
    mirror = false,
  ) {
    const shape =
      material === this.flag
        ? new PlaneGeometry(w, h, 10, 18)
        : material === this.rose || material === this.orrery
          ? new CircleGeometry(w * 0.5, 96)
          : new PlaneGeometry(w, h);
    const pane = place(new Mesh(shape, material), x, y, z, angle);
    this.scene.add(show(pane, false, mirror));
    return pane;
  }
  banner(x: number, y: number, z: number, w: number, h: number, angle = 0) {
    const rod = new Forge();
    rod.tube(
      [
        [-w * 0.67, 0, 0],
        [w * 0.67, 0, 0],
      ],
      0.046,
      brass,
      7,
    );
    for (const s of sides) {
      rod.oval([s * w * 0.67, 0, 0], [0.092, 0.117, 0.092], gold);
      rod.tube(
        [
          [s * w * 0.43, 0, 0],
          [s * w * 0.21, 0.48, 0],
          [0, 0.68, 0],
        ],
        0.022,
        bronze,
        5,
      );
    }
    this.add(rod, x, y, z, angle);
    this.panel(this.flag, x, y - h * 0.5, z, w, h, angle, true);
  }
  light(x: number, y: number, z: number, scale: number, tone = 0, glow = true) {
    this.lamps.push({ x, y, z, scale, tone });
    if (glow) this.lighting.map.light(x, z, 1.6 + scale * 4.8, Math.min(5, scale * 3.86));
  }
  bowl(x: number, y: number, z: number, scale = 1) {
    this.instance(
      "bowl",
      lotus,
      [x, y, z],
      scale * 1.06,
      0,
      "b" + Math.round(x / 24) + "/" + Math.round(z / 24),
      true,
    );
    this.light(x, y + 1.04 * scale, z, scale * 0.98);
    this.lighting.map.contact(x, z, 0.82 * scale, 0.85);
  }
  shrine(x: number, y: number, z: number, yaw: number, scale = 1) {
    const seed = this.random() > 0.5 ? 190 : 3392;
    this.instance(
      "gift" + seed,
      () => gift(seed),
      [x, y, z],
      scale,
      yaw,
      "g" + Math.round(x / 24) + "/" + Math.round(z / 24),
      false,
      29,
      false,
    );
    this.lighting.map.contact(x, z, 1.47);
    this.light(x, y + 0.31, z, 0.36);
  }
  tower(x: number, y: number, z: number, h: number, w: number, area = "", mirror = false) {
    this.instance("spire", pillar, [x, y, z], [w / 112, h / 1114, w / 112], 0, area, mirror);
    this.lighting.map.contact(x, z, w * 2.12);
  }
  span(x: number, y: number, z: number, w: number, h: number, angle = 0, broken = false, area = "") {
    this.instance(
      "arch" + broken,
      () => arcade(broken),
      [x, y, z],
      [w / 680, h / 765, w / 680],
      angle,
      area,
      true,
    );
  }
}

export function groupOf(mesh: Mesh | Group, material: Material) {
  const group = mesh.clone();
  group.traverse((o) => {
    if (o instanceof Mesh) o.material = material;
  });
  return group;
}

// A stone heron keeps watch beside the walkway, a lit lantern in its bill.
export function heron() {
  const f = new Forge();
  f.shell(
    [
      [-0.6, 0.62, 0.66],
      [0.04, 0.6, 0.64],
      [0.13, 0.63, 0.67],
      [0.24, 0.57, 0.6],
      [0.3, 0.38, 0.42],
      [0.42, 0.29, 0.33],
    ],
    rock,
    24,
  );
  f.band(0.19, 0.64, 0.68, 0.05, brass, 0, 0, 24);
  // Reeds climb the plinth around the feet.
  for (let i = 0; i < 9; i++) {
    const a = (tau * i) / 9,
      s = Math.sin(a),
      c = Math.cos(a),
      top = 0.62 + 0.34 * Math.abs(Math.sin(i * 2.3));
    f.tube(
      [
        [s * 0.3, 0.32, c * 0.32],
        [s * 0.33, top * 0.72, c * 0.35],
        [s * 0.44, top, c * 0.46],
      ],
      [0.026, 0.021, 0.004],
      i % 3 ? pale : trim,
      5,
      7,
    );
  }
  for (const s of sides) {
    f.tube(
      [
        [s * 0.075, 0.36, 0.05],
        [s * 0.08, 0.82, 0.0],
        [s * 0.085, 0.87, -0.015],
        [s * 0.1, 1.32, 0.03],
      ],
      [0.026, 0.023, 0.034, 0.05],
      pale,
      8,
      12,
    );
    // Long coverts lie over the back and end below the short tail.
    for (let i = 0; i < 8; i++) {
      const k = i / 7;
      f.tube(
        [
          [s * (0.09 + 0.13 * k), 1.86 - 0.16 * k, 0.13 - 0.1 * k],
          [s * (0.2 + 0.05 * k), 1.62 - 0.12 * k, -0.18],
          [s * (0.13 + 0.05 * k), 1.36 - 0.07 * k, -0.5 - 0.07 * k],
          [s * 0.05, 1.2 - 0.05 * k, -0.72 - 0.05 * k],
        ],
        [0.05, 0.07, 0.046, 0.008],
        i % 3 === 1 ? pale : rock,
        7,
        12,
        0.12,
      );
    }
  }
  f.oval([0, 1.58, -0.12], [0.235, 0.27, 0.43], pale, [-0.4, 0, 0], 20);
  f.tube(
    [
      [0, 1.68, 0.12],
      [0, 1.95, 0.34],
      [0, 2.2, 0.28],
      [0, 2.42, 0.12],
      [0, 2.63, 0.13],
      [0, 2.71, 0.24],
    ],
    [0.17, 0.115, 0.078, 0.066, 0.066, 0.072],
    pale,
    14,
    30,
  );
  f.oval([0, 2.71, 0.28], [0.079, 0.08, 0.135], pale, [0.12, 0, 0], 14);
  f.tube(
    [
      [0, 2.71, 0.38],
      [0, 2.69, 0.56],
      [0, 2.65, 0.83],
    ],
    [0.045, 0.027, 0.005],
    trim,
    7,
  );
  for (const s of sides)
    f.tube(
      [
        [s * 0.04, 2.77, 0.26],
        [s * 0.055, 2.79, 0.08],
        [s * 0.05, 2.69, -0.17],
      ],
      [0.018, 0.015, 0.002],
      trim,
      5,
      9,
    );
  // Its lantern has a glazed drum and a small pointed roof.
  f.tube(
    [
      [0, 2.67, 0.72],
      [0, 2.45, 0.72],
    ],
    0.009,
    brass,
    5,
  );
  f.shell(
    [
      [2.46, 0.002, 0.002, 0.72],
      [2.4, 0.075, 0.075, 0.72],
      [2.34, 0.12, 0.12, 0.72],
      [2.32, 0.1, 0.1, 0.72],
    ],
    brass,
    12,
  );
  f.oval([0, 2.2, 0.72], [0.082, 0.115, 0.082], fire, undefined, 12);
  f.band(2.08, 0.1, 0.1, 0.04, brass, 0.72, 0, 12);
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6;
    f.tube(
      [
        [Math.sin(a) * 0.1, 2.09, 0.72 + Math.cos(a) * 0.1],
        [Math.sin(a) * 0.1, 2.33, 0.72 + Math.cos(a) * 0.1],
      ],
      0.008,
      brass,
      4,
    );
  }
  return f;
}

// An open lotus of beaten bronze on a turned stone stem.
export function lotus() {
  const f = new Forge();
  f.shell(
    [
      [-1.3, 0.48, 0.48],
      [0.1, 0.48, 0.48],
      [0.24, 0.35, 0.35],
      [0.36, 0.21, 0.21],
      [0.62, 0.17, 0.17],
      [0.72, 0.25, 0.25],
      [0.86, 0.38, 0.38],
      [0.95, 0.42, 0.42],
      [0.95, 0.36, 0.36],
      [0.9, 0.001, 0.001],
    ],
    slate,
    24,
  );
  f.band(0.12, 0.485, 0.485, 0.07, rock, 0, 0, 24);
  f.band(0.4, 0.2, 0.2, 0.05, brass, 0, 0, 24);
  for (const [n, r, high, turn] of [
    [10, 0.44, 1.06, 0],
    [10, 0.37, 1.13, 0.5],
  ])
    for (let i = 0; i < n; i++) {
      const a = (tau * (i + turn)) / n;
      const p = (d: number, y: number): P => [Math.sin(a) * d, y, Math.cos(a) * d];
      f.tube(
        [p(r * 0.52, 0.74), p(r * 0.98, 0.86), p(r * 1.13, high - 0.07), p(r * 1.1, high)],
        [0.05, 0.105, 0.086, 0.012],
        turn ? brass : trim,
        7,
        9,
      );
    }
  f.oval([0, 0.95, 0], [0.3, 0.05, 0.3], [0xff9c46, 0.26, 0.6, 5.8], undefined, 14);
  return f;
}

// Votive candles and floating flowers left at the foot of a pillar.
export function gift(seed: number) {
  const f = new Forge(),
    random = randomSequence(seed);
  for (let i = 0; i < 30; i++) {
    const x = (random() - 0.5) * 2,
      z = (random() - 0.5) * 0.62,
      h = 0.05 + random() ** 1.8 * 0.34,
      r = 0.017 + random() * 0.026;
    f.tube(
      [
        [x, 0, z],
        [x, h, z],
        [x, h + 0.004, z],
      ],
      [r * 1.2, r, 0.002],
      [0xf5dcb4, 0.08, 0.8, 0.14],
      7,
    );
    if (random() < 0.2) continue;
    f.tube(
      [
        [x, h, z],
        [x, h + 0.034, z],
        [x + 0.01, h + 0.1, z],
      ],
      [0.006, 0.016, 0.001],
      paleFire,
      5,
    );
  }
  for (let i = 0; i < 5; i++) {
    const x = (random() - 0.5) * 1.9,
      z = 0.2 + random() * 0.34;
    for (let j = 0; j < 8; j++) {
      const a = (tau * j) / 8;
      f.oval(
        [x + Math.sin(a) * 0.075, 0.045, z + Math.cos(a) * 0.075],
        [0.026, 0.014, 0.062],
        [0xf5ecff, 0.1, 0.6, 0.12],
        [-0.5, a, 0],
        6,
      );
    }
    f.oval([x, 0.05, z], [0.026, 0.022, 0.026], gold, undefined, 6);
  }
  return f;
}
