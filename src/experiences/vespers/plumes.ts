import { DynamicDrawUsage, InstancedMesh, Matrix4, Vector3, type MeshStandardMaterial } from "three";
import type { World } from "./bindings";
import { Forge, bronze, clamp, gold, randomSequence, type P, type Pigment, type Ring } from "./forge";
import { scenePoint } from "./rig";

const char: Pigment = [0x130f15, 0.55, 0.54];
const lapis: Pigment = [0x36323f, 0.78, 0.47];
const coal: Pigment = [0xff550f, 0.33, 0.5, 1.86];
const patina: Pigment = [0xad5626, 0.68, 0.48, 0.08];

// A charred vane with a plated rachis. Overlapping, split sections interrupt
// its edge so a moving fan doesn't read as a continuous sheet of metal.
function quill() {
  const a = new Forge();
  const random = randomSequence(2747);
  const x = (t: number) => 14 * Math.sin(t * 3.14) - 23 * t ** 3;
  const width = (t: number) => 1 + Math.sin(t * Math.PI) ** 0.73 * 14;
  const vane: Ring[] = [];
  for (let n = 0; n <= 16; n++) {
    const u = n / 16;
    vane.push([u * 200, width(u) * 0.72, 2.75 - 2.53 * u, 0, 0, x(u)]);
  }
  a.shell(vane, char, 6);
  for (const sign of [-1, 1]) {
    const ridge: P[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      ridge.push([x(u), u * 200, sign * (2.6 - 2.48 * u)]);
    }
    a.tube(ridge, [1.8, 1.48, 0.64, 0.03], bronze, 4);
    for (let j = 1; j < 20; j++) {
      const u = j * 0.047,
        w = width(u) * (1 - random() ** 4 * 0.41);
      const k = u + 0.035;
      const v = Math.min(0.997, u + 0.06 + random() * 0.067);
      const dx = sign * (sign === -1 ? 1.13 : 0.87);
      a.shell(
        [
          [200 * u, 0.08, 0.26, 0, 0, x(u)],
          [200 * k, w * 0.49, 1.84 - k, 0, 0, x(k) + dx * w * 0.5],
          [200 * v, 0.05, 0.04, 0, 0, x(v) + dx * w * 1.11],
        ],
        random() < 0.32 ? lapis : char,
        4,
      );
      if (j % 5 === 1) {
        a.tube(
          [
            [x(u), 200 * u, 1.9],
            [x(k) + dx * w * 0.49, 200 * k, 1.4],
            [x(v) + dx * w * 1.11, 200 * v, 0],
          ],
          [0.79, 0.59, 0.04],
          j > 13 ? coal : patina,
          3,
        );
      }
    }
  }
  a.shell(
    [
      [4, 4.2, 4],
      [31, 7.2, 4, 0, 0, x(0.16)],
      [53, 1, 1, 0, 0, x(0.265)],
    ],
    bronze,
    7,
  );
  a.band(13, 6.14, 4.74, 3, gold, 0, 0, 6);
  a.tube(
    [
      [x(0.82), 164, 0],
      [x(0.94), 188, 0],
      [x(1) - 2, 204, 0],
    ],
    [1.68, 1.23, 0.13],
    coal,
    4,
  );
  return a.geometry();
}

const cross = new Vector3(),
  axis = new Vector3(),
  normal = new Vector3();
const pose = new Matrix4(),
  scale = new Vector3();

export class Plumes {
  readonly mesh;
  readonly tips: Vector3[] = [];
  private readonly variation = new Float32Array(56);
  constructor(material: MeshStandardMaterial) {
    const mesh = (this.mesh = new InstancedMesh(quill(), material, this.variation.length));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    // The end of the high fan does not enter the floor's reflected field.
    mesh.layers.set(1);
    const rng = randomSequence(20261);
    for (let i = 0; i < this.variation.length; i++) {
      this.variation[i] = 0.79 + 0.3 * rng();
      this.tips.push(new Vector3());
    }
  }
  pose(w: World) {
    const { mesh } = this,
      { saint: b, frame: s } = w;
    mesh.visible = s.blaze > 0;
    if (!mesh.visible) return;
    scenePoint(mesh.position, b.neck);
    mesh.rotation.y = Math.atan2(b.face.x, b.face.z);
    const drop = s.result === 1 ? clamp((s.ended - 0.28) * 0.86) : 0;
    const open = s.blaze * (1 - drop * 0.88);
    mesh.updateMatrix();
    for (let i = 0; i < this.variation.length; i++) {
      const sign = i < 28 ? -1 : 1;
      const j = i % 28;
      const short = j >= 18;
      const t = short ? (j - 17.58) / 10 : j / 17;
      const k = this.variation[i];
      const a = w.plumes[i * 4],
        sweep = w.plumes[i * 4 + 2] + (k - 0.94) * 0.27;
      const sin = Math.sin(a),
        cos = Math.cos(a);
      const extent = (short ? 0.47 + 0.59 * t : 0.89 + 1.21 * t) * k;
      const unfurl = clamp((open - 0.23 * (1 - t)) * 1.3);
      const length = 0.003 + extent * unfurl;
      const breadth = length * (short ? 1.57 : 1.24);
      cross.set(-sign * sin, cos, 0);
      axis.set(sign * cos * Math.cos(sweep), sin * Math.cos(sweep), -Math.sin(sweep));
      normal.crossVectors(cross, axis);
      pose.makeBasis(cross, axis, normal);
      pose.scale(scale.set(breadth, length, breadth));
      pose.setPosition(sign * (41 + 52 * t), -45 + 98 * t, (short ? -79 : -106) + 19 * t);
      mesh.setMatrixAt(i, pose);
      this.tips[i].set(-25, 204, 0).applyMatrix4(pose).applyMatrix4(mesh.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}
