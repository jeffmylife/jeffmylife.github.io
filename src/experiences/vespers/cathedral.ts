import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Camera,
  type Scene,
  type Texture,
} from "three";
import { Forge, bronze, fire, gold, randomSequence, tau, type P, type Pigment } from "./forge";
import { apse, belfry, offerings } from "./reliquary";
import { makeMetal } from "./materials";
import type { World } from "./bindings";
import type { loadTextures } from "./scene";

const basalt: Pigment = [0x302f33, 0.16, 0.88];
const stone: Pigment = [0x504a48, 0.13, 0.86];
const wet: Pigment = [0x3c3d42, 0.35, 0.63];
const lip: Pigment = [0x79695a, 0.37, 0.76];

const candle: Pigment = [0xff9c46, 0.26, 0.6, 5.8];

export function pillar() {
  const a = new Forge();
  a.shell(
    [
      [-839, 109, 109],
      [-76, 108, 108],
      [-19, 94, 94],
      [106, 84, 84],
      [154, 69, 69],
      [531, 66, 66],
      [584, 84, 84],
      [644, 64, 64],
      [826, 43, 43],
      [1114, 0.3, 0.3],
    ],
    basalt,
    12,
    6,
    0.17,
  );
  for (const [y, r, h] of [
    [-4, 112, 21],
    [35, 99, 13],
    [113, 94, 24],
    [136, 91, 9],
    [164, 82, 21],
    [236, 79, 12],
    [499, 78, 17],
    [532, 84, 29],
    [557, 82, 8],
    [607, 78, 26],
    [620, 74, 6],
    [794, 58, 19],
  ]) {
    a.band(y, r, r, h, stone, 0, 0, 12);
    a.band(y - 0.58 * h, r - 2, r - 2, h * 0.37, lip, 0, 0, 12);
  }
  for (let i = 0; i < 8; i++) {
    const a0 = (i * tau) / 8,
      x = 64 * Math.cos(a0),
      z = 64 * Math.sin(a0);
    a.tube(
      [
        [x, -100, z],
        [x, 140, z],
        [x, 543, z],
        [x, 662, z],
        [x, 870, z],
      ],
      [26, 18, 17, 13, 0.32],
      wet,
      7,
    );
    a.tube(
      [
        [x * 1.18, 146, z * 1.18],
        [x * 1.18, 526, z * 1.18],
      ],
      6,
      lip,
      5,
    );
    a.tube(
      [
        [x * 0.75, 601, z * 0.75],
        [x * 0.75, 766, z * 0.75],
        [x * 0.45, 932, z * 0.45],
      ],
      [14, 14, 1],
      basalt,
      5,
    );
  }
  return a;
}

export function arcade(broken: boolean) {
  const a = new Forge();
  for (const sign of [-1, 1]) {
    const p = (t: number, inner: number, z: number): P => [
      sign * (340 - inner) * (1 - t * t * 0.88 - t * 0.12),
      311 + (454 - inner * 1.3) * t + 40 * Math.sin(Math.PI * t),
      z,
    ];
    for (const [index, r, paint] of [
      [0, 43, basalt],
      [32, 17, stone],
      [50, 5, lip],
      [62, 5, wet],
      [-39, 14, wet],
      [-52, 4, lip],
    ] as const) {
      const path: P[] = [];
      const stop = broken ? (sign === 1 ? 6 : 4) : 12;
      for (let i = 0; i <= stop; i++) path.push(p(i / 12, index, 0));
      a.tube(path, r, paint, 6);
    }
    // Secondary ribs and carved leaf spurs on the inside of the arch.
    for (let i = 0; i < (broken ? 4 : 11); i++) {
      const t = i / 12;
      a.tube([p(t, 41, 9), p(t + 0.035, 72, 10), p(t + 0.068, 42, 10)], [9, 4.5, 8], stone, 5);
      a.tube([p(t, 0, 0), p(t + 0.012, 0, 0)], 46, wet, 6);
    }
  }
  if (!broken) {
    a.ring([0, 757, 0], 46, 10, stone);
    a.ring([0, 757, 0], 35, 4, bronze);
    a.tube(
      [
        [0, 799, 0],
        [0, 883, 0],
        [0, 962, 0],
      ],
      [14, 10, 0.1],
      wet,
    );
    a.tube(
      [
        [0, 732, 0],
        [0, 628, 0],
      ],
      3,
      bronze,
    );
    a.oval([0, 623, 0], [10, 18, 10], fire, undefined, 6);
  }
  return a;
}

export function fireBowl() {
  const a = new Forge();
  a.shell(
    [
      [-132, 48, 48],
      [12, 48, 48],
      [28, 33, 33],
      [36, 23, 23],
      [65, 18, 18],
      [71, 29, 29],
      [93, 38, 38],
      [98, 34, 34],
      [95, 0.1, 0.1],
    ],
    wet,
    10,
  );
  a.band(14, 48, 48, 10, stone);
  a.band(31, 33, 33, 7, lip);
  a.band(68, 24, 24, 5, bronze);
  a.band(94, 39, 39, 5, gold);
  a.oval([0, 98, 0], [32, 7, 32], candle, undefined, 10);
  for (let i = 0; i < 8; i++) {
    const t = (i * tau) / 8,
      x = Math.cos(t),
      z = Math.sin(t);
    a.tube(
      [
        [x * 13, 56, z * 13],
        [x * 35, 92, z * 35],
        [x * 41, 122, z * 41],
      ],
      [6, 5, 0.1],
      bronze,
      4,
    );
  }
  return a;
}

function rim() {
  const a = new Forge();
  a.shell(
    [
      [-376, 1070, 1070],
      [-38, 1060, 1060],
      [-16, 1080, 1080],
      [-4, 1072, 1072],
      [-1, 1026, 1026],
    ],
    wet,
    160,
  );
  for (const [r, h, ink] of [
    [942, 1.1, bronze],
    [970, 0.82, lip],
    [993, 1.7, bronze],
    [1030, 2.6, stone],
    [1055, 8, wet],
  ] as const) {
    a.ring([0, 0, 0], r, h, ink, [Math.PI / 2, 0, 0], 160);
  }
  // Minute marks and sunbursts of a weathered brass dial.
  for (let i = 0; i < 192; i++) {
    const t = (i * tau) / 192;
    const reach = i % 16 === 0 ? 44 : i % 4 === 0 ? 21 : 9;
    const r = 944 + reach / 2;
    a.block([Math.sin(t) * r, 0.36, Math.cos(t) * r], [i % 4 ? 1.4 : 2.8, 1.2, reach], bronze, [0, t, 0]);
  }
  return a;
}

function pennant(brocade: Texture) {
  const geo = new BufferGeometry(),
    pos = [],
    uv = [],
    faces = [];
  for (let i = 0; i < 25; i++)
    for (let j = 0; j < 9; j++) {
      const k = i * 9 + j;
      pos.push((j - 4) * 12, -i * 17 + (i === 24 ? Math.sin(j * 741) * 57 : 0), 0);
      uv.push(j / 8, 1 - i / 24);
      if (i > 0 && j > 0) faces.push(k - 10, k - 1, k, k - 10, k, k - 9);
    }
  geo.setAttribute("position", new Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  const time = { value: 0 };
  const cloth = new MeshStandardMaterial({
    map: brocade,
    color: 0xe6a9a4,
    side: DoubleSide,
    roughness: 0.91,
  });
  cloth.onBeforeCompile = (s) => {
    s.uniforms.bannerTime = time;
    s.vertexShader =
      "uniform float bannerTime; varying vec2 clothUv;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      clothUv = vec2(uv.x,1.-uv.y);
      float a = bannerTime * 2.3 - clothUv.y*7. + uv.x*3.;
      transformed.z += clothUv.y*(37. + 29.*sin(a)+9.*sin(a*2.9));
      transformed.x += clothUv.y*(52. + 19.*sin(a*1.1+uv.x*2.));
      transformed.y += 16.*clothUv.y*sin(a+1.6);
    `,
      );
    s.fragmentShader =
      "varying vec2 clothUv;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
      float x = abs(clothUv.x-.5);
      if (clothUv.y > .88-.18*sin(79.*clothUv.x)*sin(31.*x)) discard;
      diffuseColor.rgb *= .85+.23*sin(26.*x+clothUv.y*3.);
      diffuseColor.rgb *= texture2D(map, vMapUv).rgb;
      diffuseColor.rgb += vec3(.054,.005,.002)*clothUv.y;
    `,
      );
  };
  return { flag: new Mesh(geo, cloth), time };
}

type Assets = Awaited<ReturnType<typeof loadTextures>>;

// Use the same scale of stone across piers, vaults and broken pieces. Each
// triangle projects onto its most nearly parallel masonry plane.
function dressed(builder: Forge, surface: MeshStandardMaterial, scale = 1 / 280) {
  const g = builder.geometry().toNonIndexed();
  g.computeVertexNormals();
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const x = Math.abs(b.x),
      y = Math.abs(b.y),
      z = Math.abs(b.z);
    for (let j = i; j < i + 3; j++) {
      uv[j * 2] = (x > z && x > y ? p.getZ(j) : p.getX(j)) * scale;
      uv[j * 2 + 1] = (y > x && y > z ? p.getZ(j) : p.getY(j)) * scale;
    }
  }
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.deleteAttribute("finish");
  g.deleteAttribute("color");
  const mesh = new Mesh(g, surface);
  mesh.receiveShadow = true;
  return mesh;
}

function detritus() {
  const a = new Forge();
  const random = randomSequence(18012);
  const fracture = randomSequence(358);
  for (let i = 0; i < 760; i++) {
    const t = random() * tau;
    const edge = Math.pow(random(), 0.36);
    const r = 138 + edge * 918;
    const pile = 1 + Math.sin(t * 13) + Math.cos(t * 18);
    const size = (0.55 + random() ** 3 * 4.9) * (r > 855 ? 2.6 : 0.74);
    if (pile < -0.21 || (r < 760 && random() > 0.35)) continue;
    const at: P = [Math.sin(t) * r, 0, Math.cos(t) * r];
    if (size > 3.5) a.rubble(at, [size * 1.52, size, size * 1.89], t + random() * 3.4, basalt, fracture);
    else
      a.block(at, [size * 1.5, size, size * 1.84], basalt, [
        random() * 0.8,
        t + random() * 3.4,
        random() * 2.4,
      ]);
  }
  return a;
}

function remnants() {
  const a = new Forge(),
    random = randomSequence(7737);
  const fracture = randomSequence(543);
  for (let i = 0; i < 96; i++) {
    if (i % 8 === 3 || fracture() < 0.17) continue;
    const t = (i * tau) / 96;
    const r = 1008 + fracture() * 9;
    const height = 5 + 13 * fracture() ** 3;
    a.rubble([Math.sin(t) * r, -1, Math.cos(t) * r], [62, height, 34 + fracture() * 9], t, wet, fracture);
  }
  // Broken levels of an ambulatory, with entire bays open to the drop.
  for (let i = 0; i < 80; i++) {
    const t = (i * tau) / 80,
      h = Math.sin(t * 5 + 2) * 23 + Math.cos(t * 13) * 12 + random() * 23;
    if (h < 2) continue;
    for (let j = 0; j < h; j += 19) {
      const shift = t + random() * 0.014;
      const radius = 1048 + random() * 11;
      a.rubble(
        [Math.sin(shift) * radius, j * 0.82, Math.cos(shift) * radius],
        [82, 21, 48],
        shift,
        wet,
        fracture,
      );
    }
  }
  return a;
}

export class Cathedral {
  readonly fires: Vector3[] = [];
  private readonly bowls: Mesh[] = [];
  private readonly flags;
  private readonly bells: Mesh[] = [];
  private readonly swords: Mesh[] = [];
  private readonly heights: number[] = [];
  private readonly distant: Group[] = [];
  private readonly target = new Vector3();

  constructor(scene: Scene, art: Assets, grain: Texture) {
    const mat = makeMetal(grain).surface;
    this.flags = pennant(art.brocade);
    const surface = new MeshStandardMaterial({
      map: art.masonry,
      normalMap: art.relief,
      color: 0x7e8291,
      roughness: 0.84,
      metalness: 0.11,
      side: DoubleSide,
    });
    // Micro-detail and distant stone are below a pixel in the rough
    // reflection. Layer 1 is visible only to the main camera.
    const curb = surface.clone();
    curb.color.setHex(0x595f68);
    curb.roughness = 0.52;
    curb.metalness = 0.17;
    for (const near of [
      rim().mesh(mat, false),
      dressed(detritus(), curb, 1 / 170),
      dressed(remnants(), curb, 1 / 210),
    ]) {
      near.layers.set(1);
      scene.add(near);
    }

    const random = randomSequence(3737);
    const { minster, cloister } = art.models;
    for (const source of [minster, cloister])
      source.traverse((item) => {
        if (item instanceof Mesh) {
          item.material.color.setHex(source === minster ? 0x464453 : 0x686574);
          item.material.roughness = 0.96;
          item.layers.set(1);
        }
      });
    // Each ruin stands at its own depth. Keep the middle of the opening
    // camera view low to give the antlers a distinct silhouette.
    for (const [angle, r, base, width, height, abbey] of [
      [-2.45, 2580, -850, 0.88, 1.94, 0],
      [-1.49, 2730, -648, 1.35, 1.27, 0],
      [-1.12, 2000, -260, 1.05, 0.78, 1],
      [-0.2, 3040, -1420, 1.7, 2.34, 0],
      [0.46, 2530, -340, 1.8, 0.78, 1],
      [1.49, 2980, -990, 0.88, 2.46, 0],
      [1.75, 2510, -700, 0.74, 1.68, 0],
      [2.19, 2010, -477, 1.36, 0.89, 1],
      [2.66, 3575, -800, 0.98, 1.15, 0],
      [3.22, 2280, -757, 1.16, 0.84, 1],
      [-2.87, 2360, -245, 0.77, 0.43, 1],
      [-0.9, 3900, -950, 1.8, 2.44, 0],
    ]) {
      const obj = (abbey ? cloister : minster).clone();
      obj.position.set(Math.sin(angle) * r, base, Math.cos(angle) * r);
      obj.rotation.set(0.025, angle + Math.PI + (random() - 0.5) * 1.75, abbey ? 0.062 : 0);
      obj.scale.set(width, height, width);
      this.distant.push(obj);
      scene.add(obj);
    }

    const support = dressed(pillar(), surface);
    const span = dressed(arcade(false), surface),
      broken = dressed(arcade(true), surface);
    const pendulum = belfry(mat);
    const glass = apse(art.rose, mat);
    const radius = 1630,
      spacing = Math.asin(340 / radius);
    for (const [i, angle] of [0.061, 1.154, 2.171, 3.922, 5.22].entries()) {
      const gate = (i === 1 ? broken : span).clone();
      const height = [1.14, 1.09, 1.22, 1.23, 1.04][i];
      const y = [-157, -64, -103, -119, -145][i];
      const bay = new Group();
      bay.position.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
      bay.rotation.y = angle;
      bay.scale.y = height;
      gate.position.z = radius * (Math.cos(spacing) - 1);
      bay.add(gate);
      if (i === 0 || i === 2) {
        const rose = glass.clone();
        rose.position.z = gate.position.z - 9;
        bay.add(rose);
      } else if (i === 3 || i === 4) {
        const tower = pendulum.clone();
        tower.position.z = gate.position.z;
        this.bells.push(tower.children[0] as Mesh);
        bay.add(tower);
      }
      for (const sign of [-1, 1]) {
        const pier = support.clone();
        pier.rotation.y = spacing * sign;
        pier.position.set(sign * 340, 0, gate.position.z);
        if ((sign === 1 && i !== 2) || (sign === -1 && (i === 2 || i === 3))) {
          const flag = this.flags.flag.clone();
          flag.rotation.y = Math.PI;
          flag.position.set(-43 * sign, 559, -82);
          flag.scale.set(1.28, 1.24, 1);
          pier.add(flag);
        }
        bay.add(pier);
      }
      this.distant.push(bay);
      scene.add(bay);
    }

    const bowl = fireBowl().mesh(mat, false);
    const votives = [601, 2284, 1723, 68].map((seed) => offerings(mat, seed));
    for (let i = 0; i < 12; i++) {
      const angle = (tau * (i + 0.5)) / 12;
      const altar = votives[i % 4].clone();
      const a = angle + (i % 2 ? 0.157 : -0.119);
      altar.position.set(Math.sin(a) * 1002, 0, Math.cos(a) * 1002);
      altar.rotation.y = a;
      altar.layers.set(1);
      this.swords.push(altar);
      scene.add(altar);
      const lamp = bowl.clone();
      const scale = [0.52, 0.92, 1.27, 0.55, 0.89, 0.5, 0.78, 1.29, 0.56, 0.85, 0.49, 1.29][i];
      lamp.scale.setScalar(scale);
      lamp.position.set(Math.sin(angle) * 1037, -11 * scale, Math.cos(angle) * 1037);
      this.heights.push(92 * scale);
      this.fires.push(lamp.position.clone().setY(92 * scale));
      this.bowls.push(lamp);
      scene.add(lamp);
    }
  }

  update(camera: Camera, time: number, w: World) {
    // Near the parapet the camera can pass behind a brazier. Cull only the
    // foreground bowl and its flame when they would hide the player.
    const x = w.frame.x - camera.position.x,
      z = w.frame.z - camera.position.z;
    const distance = Math.max(x * x + z * z, 1);
    for (let i = 0; i < this.bowls.length; i++) {
      const fire = this.fires[i];
      const dx = fire.x - camera.position.x,
        dz = fire.z - camera.position.z;
      const u = (dx * x + dz * z) / distance;
      const blocked = u > 0 && u < 1 && (dx - u * x) ** 2 + (dz - u * z) ** 2 < 91 ** 2;
      this.bowls[i].visible = !blocked;
      fire.y = blocked ? -1 : this.heights[i];
      const shrine = this.swords[i],
        v = shrine.position;
      const px = v.x - camera.position.x,
        pz = v.z - camera.position.z;
      const fraction = (px * x + pz * z) / distance;
      shrine.visible = !(
        fraction > 0 &&
        fraction < 1.03 &&
        (px - fraction * x) ** 2 + (pz - fraction * z) ** 2 < 137 ** 2
      );
    }
    this.flags.time.value = time;
    for (const [i, bell] of this.bells.entries())
      bell.rotation.z = (0.067 + w.frame.blaze * 0.28) * Math.sin((1.24 + i * 0.18) * time + 1.2 * i);
    camera.getWorldDirection(this.target);
    for (const obj of this.distant) {
      const dx = obj.position.x - camera.position.x,
        dz = obj.position.z - camera.position.z;
      obj.visible = dx * this.target.x + dz * this.target.z > -137;
    }
  }
}
