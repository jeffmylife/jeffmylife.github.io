import {
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector3,
} from "three";
import { Forge, randomSequence, tau, type P, type Pigment } from "../vespers/forge";
import { field, orchard } from "./places";
import { Workshop, paleFire, brass, trim, front, rock, pitch, show } from "./workshop";
import { air, masonry } from "./surfaces";

// Each leaf is a folded, tapered strip with a fixed attachment and a
// flexible tip. A common travelling gust crosses the whole island.
class Leaves {
  private roots: number[] = [];
  private veins: number[] = [];
  private colors: number[] = [];
  private tint = new Color();
  add(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    r: number,
    c: number,
    power: number,
    light: number,
  ) {
    this.roots.push(x, y, z, r);
    this.veins.push(dx, dy, dz, Math.atan2(dx, dz));
    this.tint.setHex(c).multiplyScalar(power);
    this.colors.push(this.tint.r, this.tint.g, this.tint.b, light);
  }

  grow(w: Workshop, x: number, y: number, z: number, mirror: boolean, max: number, petal = false) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute([0, 0, 0, -1, 0.47, 0, 0, 0.52, 0.44, 1, 0.48, 0, 0, 1, 0], 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]);
    if (petal) {
      geometry.setAttribute(
        "position",
        new Float32BufferAttribute(
          [
            0, 0, 0, -0.85, 0.4, 0.04, -1, 0.84, 0.36, -0.57, 1.16, 0.14, 0, 1.08, 0.24, 0.58, 1.14, 0.33, 1,
            0.87, 0.24, 0.84, 0.41, 0.06, 0, 0.63, -0.18,
          ],
          3,
        ),
      );
      geometry.setIndex([0, 1, 8, 1, 2, 8, 2, 3, 8, 3, 4, 8, 4, 5, 8, 5, 6, 8, 6, 7, 8, 7, 0, 8]);
    }
    geometry.setAttribute("anchor", new InstancedBufferAttribute(new Float32Array(this.roots), 4));
    geometry.setAttribute("stem", new InstancedBufferAttribute(new Float32Array(this.veins), 4));
    geometry.setAttribute("pigment", new InstancedBufferAttribute(new Float32Array(this.colors), 4));
    geometry.instanceCount = this.roots.length / 4;
    const material = new ShaderMaterial({
      side: DoubleSide,
      uniforms: w.lighting.uniforms,
      vertexShader: /*glsl*/ `
        ${air}
        attribute vec4 anchor,stem,pigment;
        varying vec3 radiance;
        uniform sampler2D irradiance;
        void main(){
          vec3 at=(modelMatrix*vec4(anchor.xyz,1.)).xyz;
          vec3 crossBlade=vec3(cos(stem.w),0.,-sin(stem.w));
          float f=position.y;
          vec3 p=at+stem.xyz*f+crossBlade*position.x*anchor.w;
          p.y+=position.z*anchor.w;
          float gust=sin(1.47*hour+.65*at.x+.82*at.z)+.35*sin(3.18*hour+1.7*at.z-at.x);
          p.x+=gust*f*f*length(stem.xyz)*.135;
          float lit=.133+.79*f+.22*position.x;
          float hot=texture2D(irradiance,(p.xz+vec2(64.,70.))/128.).r;
          vec3 color=pigment.rgb*(lit*(.41+hot)+pigment.a);
          radiance=haze(max(color,vec3(0.)),p);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader: /*glsl*/ `
        varying vec3 radiance;
        void main(){gl_FragColor=vec4(radiance,1.);}
      `,
    });
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    geometry.boundingSphere = new Sphere(new Vector3(0, mirror ? 5.4 : 0.31, 0), mirror ? 14.2 : 12.8);
    w.scene.add(show(mesh, false, mirror));
    w.keep(mesh, x, z, max);
  }
}

const bark: Pigment = [0x8c827b, 0.24, 0.64];
const ivory: Pigment = [0xd0c6b3, 0.32, 0.62, 0.105];
const sap: Pigment = [0xffce77, 0.36, 0.38, 1.24];
const paleLeaf: Pigment = [0x9cdfff, 0.23, 0.49, 1.05];

// Grow forks in a persistent local direction. Thin twigs carry sprays
// of petals and pendant catkins. Exposed roots spiral out of the pool.
function whiteTree(w: Workshop) {
  const rand = randomSequence(38711);
  const { x, z, h } = orchard;
  const branches = new Forge(),
    fine = new Forge(),
    foliage = new Leaves();
  function twigs(start: P, angle: number, up: number, size: number, width: number, depth: number) {
    const curve: P[] = [start];
    let [u, v, b] = start;
    const bend = (rand() - 0.47) * 1.26,
      turn = (rand() - 0.54) * 0.97;
    for (let j = 1; j <= 5; j++) {
      const phase = angle + bend * j * 0.2 + 0.163 * Math.sin(j * 1.58);
      const rise = up + turn * j * 0.2 + 0.167 * Math.cos(j * 1.35);
      u += size * 0.2 * Math.cos(phase) * Math.cos(rise);
      b += size * 0.2 * Math.sin(phase) * Math.cos(rise);
      v += size * 0.2 * Math.sin(rise);
      curve.push([u, v, b]);
    }
    const source = depth > 1 ? branches : fine;
    source.tube(
      curve,
      [width, width * 0.856, width * 0.69, width * 0.674, width * 0.47, width * (depth > 0 ? 0.39 : 0.01)],
      depth > 2 ? bark : depth === 2 ? ivory : rand() < 0.12 ? sap : ivory,
      depth > 2 ? 9 : 5,
      depth > 1 ? 8 : 0,
      0.15,
    );
    if (depth > 0) {
      const end = curve[5],
        fork = curve[rand() < 0.49 ? 3 : 4];
      const side = rand() < 0.5 ? -1 : 1;
      twigs(
        end,
        angle + bend * 0.75,
        0.19 + up * 0.5 + (rand() - 0.52) * 0.79,
        size * (0.62 + rand() * 0.29),
        width * 0.565,
        depth - 1,
      );
      twigs(
        fork,
        angle + side * (0.61 + rand() * 0.78),
        up * 0.77 + 0.18 + rand() * 0.6,
        size * (0.52 + rand() * 0.22),
        width * 0.526,
        depth - 1,
      );
      if (depth > 2 || rand() < 0.28)
        twigs(
          curve[2],
          angle - side * (0.72 + rand() * 0.65),
          0.09 + rand() * 0.83,
          size * 0.54,
          width * 0.474,
          depth - 1,
        );
    } else {
      for (let j = 0; j < 11; j++) {
        const [a, y, z] = curve[Math.floor(rand() * 4) + 2];
        const phase = rand() * tau;
        foliage.add(
          a,
          y,
          z,
          Math.sin(phase) * 0.15,
          0.09 + rand() * 0.147,
          Math.cos(phase) * 0.164,
          0.035 + rand() * 0.057,
          rand() < 0.73 ? 0xdeeaff : 0xffe1be,
          0.32 + rand() * 0.873,
          0.34,
        );
      }
      if (rand() < 0.39 && v > 4.7) {
        const length = Math.min(v - 2.94, 0.58 + rand() * 3.91);
        fine.tube(
          [
            [u, v, b],
            [u + 0.034, v - 0.47 * length, b + 0.078],
            [u + 0.035, v - length, b + 0.029],
          ],
          [0.014, 0.009, 0.004],
          brass,
          3,
        );
        const n = length * 11;
        for (let j = 0; j < n; j++) {
          const a = rand() * tau,
            scale = 1 - (j / n) * 0.69;
          foliage.add(
            u + 0.034,
            v - (length * j) / n,
            b + 0.04,
            0.18 * Math.sin(a) * scale,
            -(0.15 + rand() * 0.19),
            0.18 * Math.cos(a) * scale,
            0.049 * scale,
            rand() < 0.23 ? 0xffdc8f : 0xbedcfc,
            0.65 + rand() * 0.62,
            0.56,
          );
        }
        fine.oval(
          [u + 0.035, v - length, b + 0.03],
          [0.023, 0.091, 0.023],
          rand() < 0.5 ? paleLeaf : paleFire,
          undefined,
          4,
        );
      }
    }
  }

  for (let i = 0; i < 14; i++) {
    const a = (tau * i) / 14,
      radius = rand() * 2.02 + 1.71;
    const p = (r: number, y: number, bend: number): P => [Math.sin(a + bend) * r, y, Math.cos(a + bend) * r];
    const root = [
      p(0.12, 1.37 + rand() * 0.86, -0.76),
      p(0.74, 0.69 + rand() * 0.28, -0.52),
      p(1.32, 0.31 + rand() * 0.24, -0.21),
      p(radius * 0.82, 0.16, 0.18),
      p(radius, -0.082, 0.12),
    ];
    branches.tube(root, [0.128, 0.351, 0.214, 0.096, 0.014], bark, 10, 12, 0.17);
    if (i % 2)
      branches.tube(
        root.map(([a, y, b], k): P => [a, y + [0.04, 0.31, 0.18, 0.087, 0.0][k], b]),
        [0.017, 0.034, 0.015, 0.007, 0.001],
        sap,
        4,
        14,
      );
  }
  const trunk: P[] = [
    [0, -0.36, 0],
    [0.13, 0.61, -0.31],
    [-0.22, 1.87, -0.32],
    [-0.22, 3.12, 0.14],
    [0.13, 4.2, 0.45],
    [0.07, 5.62, 0.06],
    [-0.71, 7.18, -1.13],
    [-1.11, 8.14, -1.4],
  ];
  branches.tube(trunk, [0.85, 0.841, 0.61, 0.53, 0.554, 0.451, 0.21, 0.082], bark, 18, 32, 0.224);
  for (let i = 0; i < 15; i++) {
    const a = (tau * i) / 15;
    const spiral = trunk.map(([u, v, b], j): P => {
      const f = (0.68 - 0.074 * j) * (0.94 + Math.sin(j * 3.092 + i) * 0.19),
        phase = a + j * (0.49 + 0.071 * Math.sin(i));
      return [u + f * Math.cos(phase), v, b + f * Math.sin(phase)];
    });
    branches.tube(spiral, [0.24, 0.094, 0.081, 0.033, 0.011], i % 4 ? bark : ivory, 6, 20);
    if (i % 3 === 0)
      branches.tube(
        spiral.map(([u, v, b]): P => [u + 0.043, v, b + 0.034]),
        [0.061, 0.039, 0.011],
        sap,
        4,
        21,
      );
  }
  for (let i = 0; i < 12; i++) {
    const j = 3 + (i % 5);
    twigs(trunk[j], 2.4 * i + 0.44, (i % 5) * 0.168 + 0.29, 2.68 + rand() * 1.28, 0.193 + rand() * 0.081, 4);
  }
  const timber = w.add(branches, x, h, z, 0, true);
  timber.material = masonry(w.lighting);
  timber.material.defines = { TIMBER: 1 };
  w.keep(w.add(fine, x, h, z, 0, false, false), x, z, 45);
  foliage.grow(w, x, h, z, true, 63);
  const ring = new Forge();
  for (const r of [2.04, 2.32, 7.67, 8.25, 8.41]) {
    ring.ring([0, 0.007, 0], r, 0.032, r < 5 ? trim : brass, front, 110);
  }
  w.add(ring, x, h, z);
  w.lighting.map.light(x, z, 8.19, 1.11);
  w.lighting.map.contact(x, z, 3.67);
  for (let i = 0; i < 10; i++) {
    const a = (tau * i) / 10;
    const u = x + 10.46 * Math.sin(a),
      v = z + 10.46 * Math.cos(a);
    if (Math.abs(u - x) < 3.47 || Math.abs(v - z - 2.62) < 3.64) continue;
    w.tower(u, h, v, 4.9 + rand() * 4, 0.57, "grove");
    w.light(u, h + 2.11, v, 0.3, 1, false);
  }
}

function meadow(w: Workshop) {
  const rand = randomSequence(830046);
  for (const eastern of [true, false]) {
    const { x, z, h } = eastern ? field : orchard;
    const sprouts = new Leaves(),
      flowers = new Leaves(),
      verge = new Forge();
    const n = eastern ? 3200 : 1190;
    for (let i = 0; i < n; i++) {
      const a = rand() * tau,
        r = Math.sqrt(rand()) * 12.04;
      const u = r * Math.sin(a),
        v = r * Math.cos(a);
      const lane = Math.abs(v + u * (eastern ? 0.314 : -0.314));
      const path = lane < 1.37 || (Math.abs(u) < 1.364 && v < 0) || Math.abs(r - 5.78) < 1.29;
      if (r < 1.45 || (path && rand() < 0.717)) continue;
      const afloat = !eastern && r < 8.46;
      const scale = (path ? 0.52 : 1) * (0.59 + rand() * 0.99);
      if (!afloat) {
        for (let j = 0; j < 4; j++) {
          const t = rand() * tau,
            bend = (0.04 + rand() * 0.21) * scale;
          sprouts.add(
            u + 0.24 * Math.sin(t),
            -0.049,
            v + 0.24 * Math.cos(t),
            Math.sin(t) * bend,
            (0.17 + rand() * 0.49) * scale,
            Math.cos(t) * bend,
            0.011 + rand() * 0.037,
            eastern ? (rand() > 0.53 ? 0x967659 : 0x643d38) : 0x506a68,
            0.48 + rand() * 0.63,
            0.016,
          );
        }
      }
      if ((!eastern || rand() > 0.44) && !path) {
        const y = afloat ? 0.022 : (0.129 + rand() * 0.37) * scale;
        const hot = rand();
        if (!afloat) sprouts.add(u, -0.03, v, 0.004, y + 0.049, 0.019, 0.016, 0x9a734c, 1, 0.05);
        const petals = eastern ? 5 : 7;
        for (let j = 0; j < petals; j++) {
          const t = (j * tau) / petals + hot,
            span = (eastern ? 0.095 : 0.112) * scale;
          const tint = eastern ? (hot > 0.41 ? 0xcc1509 : 0x8f100a) : hot > 0.36 ? 0xffeaca : 0xa9d8f4;
          flowers.add(
            u,
            y,
            v,
            span * Math.sin(t),
            (0.045 + rand() * 0.084) * scale,
            span * Math.cos(t),
            span * (eastern ? 0.81 : 0.54),
            tint,
            0.65 + rand() * 0.8,
            eastern ? 0.19 + hot * 0.29 : 0.42 + hot * 0.42,
          );
        }
        flowers.add(
          u,
          y,
          v,
          0.018,
          0.113 * scale,
          0.012,
          0.051 * scale,
          eastern ? 0x20181a : 0xffbb53,
          1.83,
          0.84,
        );
      }
      if (!afloat && i % 14 === 0) {
        const k = rand() * 0.31 + 0.058;
        verge.rubble([u, 0.001, v], [k, k * 0.73, k * 1.57], a, rand() < 0.6 ? rock : pitch, rand);
      }
    }
    w.keep(w.add(verge, x, h, z, 0, false, false), x, z, 35);
    sprouts.grow(w, x, h, z, false, 28);
    flowers.grow(w, x, h, z, false, 42, true);
  }
}

export function gardens(w: Workshop) {
  whiteTree(w);
  meadow(w);
}
