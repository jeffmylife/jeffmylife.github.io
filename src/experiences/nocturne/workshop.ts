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
import { pillar, arcade, fireBowl } from "../vespers/cathedral";
import { offerings } from "../vespers/reliquary";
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
  private readonly offerings: Mesh[];
  constructor(
    readonly scene: Scene,
    readonly art: Art,
    readonly lighting: Lighting,
  ) {
    this.floor = masonry(lighting, true);
    this.stone = masonry(lighting);
    this.flag = painting(lighting, art.brocade, "cloth", 0.78);
    this.lancet = painting(lighting, art.lancet, "glass", 2.67);
    this.orrery = painting(lighting, art.orrery, "glass", 2.62);
    this.rose = painting(lighting, art.rose, "glass", 2.84);
    this.fresco = painting(lighting, art.canticle, "paint", 1.2);
    this.relief = painting(lighting, art.frieze, "relief", 1.2);
    this.offerings = [190, 3392].map((seed) => offerings(this.stone, seed));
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
    const k = scale * 0.0106;
    this.instance(
      "bowl",
      fireBowl,
      [x, y, z],
      k,
      0,
      "b" + Math.round(x / 24) + "/" + Math.round(z / 24),
      true,
    );
    this.light(x, y + 98 * k, z, scale * 0.98);
    this.lighting.map.contact(x, z, 0.82 * scale, 0.85);
  }
  shrine(x: number, y: number, z: number, yaw: number, scale = 0.012) {
    const item = place(this.offerings[Number(this.random() > 0.5)].clone(), x, y, z, yaw, [
      scale,
      scale,
      scale,
    ]);
    this.scene.add(item);
    this.keep(item, x, z, 29);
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

// A cloaked penitent kneels beside the walkway holding out an oil lamp.
// The carved mask and the scalloped edge are separate from the deep hood.
export function mourner() {
  const f = new Forge();
  f.shell(
    [
      [-0.6, 0.61, 0.66],
      [0.04, 0.67, 0.73],
      [0.21, 0.68, 0.68],
      [0.28, 0.56, 0.59],
      [1.08, 0.49, 0.47, -0.065],
      [1.63, 0.49, 0.39, -0.125],
      [1.93, 0.29, 0.31, -0.14],
      [2.32, 0.226, 0.25, -0.13],
      [2.46, 0.065, 0.07, -0.19],
    ],
    rock,
    24,
    12,
    0.154,
  );
  for (let j = 0; j < 14; j++) {
    const a = (j * tau) / 14;
    const x = Math.sin(a),
      z = Math.cos(a);
    f.tube(
      [
        [x * 0.71, 0.18, z * 0.728],
        [x * 0.51, 0.87, z * 0.52 - 0.055],
        [x * 0.45, 1.61, z * 0.34 - 0.11],
        [x * 0.21, 1.88, z * 0.22 - 0.09],
      ],
      [0.118, 0.072, 0.047, 0.018],
      j % 4 === 0 ? brass : pale,
      6,
    );
  }
  f.oval([0, 2.07, 0.015], [0.251, 0.34, 0.256], pitch, [0.44, 0, 0]);
  f.oval([0, 1.998, 0.16], [0.18, 0.246, 0.154], pale, [0.39, 0, 0]);
  f.oval([0, 2.209, 0.113], [0.25, 0.22, 0.243], slate, [0.52, 0, 0]);
  f.tube(
    [
      [0, 2.43, 0],
      [0, 2.23, 0.322],
      [0, 1.91, 0.362],
      [0, 1.78, 0.31],
    ],
    [0.034, 0.026, 0.017, 0],
    trim,
    5,
  );
  for (const s of sides) {
    const brow: P[] = [
      [0, 2.4, 0.072],
      [s * 0.242, 2.23, 0.173],
      [s * 0.311, 1.97, 0.08],
      [s * 0.281, 1.73, 0.17],
      [s * 0.11, 1.38, 0.422],
    ];
    f.tube(brow, [0.062, 0.072, 0.077, 0.084, 0.024], pale, 7, 11);
    f.tube(
      [
        [s * 0.39, 1.71, -0.04],
        [s * 0.513, 1.34, 0.14],
        [s * 0.406, 1.09, 0.248],
        [s * 0.201, 1.17, 0.674],
      ],
      [0.18, 0.172, 0.224, 0.163],
      rock,
      11,
      9,
      0.088,
    );
    f.tube(
      [
        [s * 0.45, 1.75, 0.087],
        [s * 0.59, 1.33, 0.207],
        [s * 0.408, 1.156, 0.45],
        [s * 0.13, 1.25, 0.68],
      ],
      [0.06, 0.071, 0.042, 0.03],
      pale,
      6,
      10,
    );
    f.oval([s * 0.13, 1.218, 0.79], [0.096, 0.082, 0.18], trim);
    f.tube(
      [
        [s * 0.24, 1.75, 0.21],
        [s * 0.155, 1.62, 0.37],
        [0, 1.52, 0.456],
      ],
      0.022,
      trim,
      4,
    );
  }
  f.shell(
    [
      [1.195, 0.061, 0.061, 0.84],
      [1.265, 0.23, 0.23, 0.84],
      [1.36, 0.259, 0.259, 0.84],
      [1.35, 0.012, 0.012, 0.84],
    ],
    brass,
    14,
  );
  f.oval([0, 1.36, 0.84], [0.18, 0.032, 0.18], fire);
  f.ring([0, 2.124, -0.189], 0.492, 0.028, trim, undefined, 36);
  return f;
}
