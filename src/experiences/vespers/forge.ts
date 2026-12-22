import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";

// Offline-style mesh construction, performed once on entry. Each rigid part
// gets a single indexed draw, including all its different inlays and fittings.
export type P = [number, number, number];
export type Pigment = [number, number, number, number?]; // sRGB, metal, roughness, emission
export const black: Pigment = [0x15151c, 0.13, 0.82];
export const hide: Pigment = [0x46231b, 0.07, 0.77];
export const mail: Pigment = [0x36343b, 0.62, 0.56];
export const steel: Pigment = [0x454955, 0.79, 0.38];
export const silver: Pigment = [0xc4c6c5, 0.83, 0.275];
export const edge: Pigment = [0xefe8d8, 0.765, 0.22];
export const bronze: Pigment = [0x956237, 0.8, 0.45];
export const gold: Pigment = [0xf1b463, 0.78, 0.32];
export const gilding: Pigment = [0xffd995, 0.76, 0.235];
export const ash: Pigment = [0xe3d2ae, 0.13, 0.51];
export const red: Pigment = [0x781319, 0.06, 0.78];
export const ember: Pigment = [0xff3909, 0.18, 0.31, 4.6];
export const moon: Pigment = [0x5bdcff, 0.36, 0.24, 3.4];
export const night: Pigment = [0x153956, 0.06, 0.78];
export const fire: Pigment = [0xffb451, 0.48, 0.38, 2.85];
export const tau = 2 * Math.PI;
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (x: number, y: number, t: number) => x + (y - x) * t;
export function randomSequence(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

// y, half-width, half-depth, centre z, edge dip, centre x
export type Ring = [number, number, number, number?, number?, number?];
const blacksmith = new Color();
const transform = new Matrix4();
const origin = new Vector3();
const turns = new Quaternion();
const angles = new Euler();
const unit = new Vector3(1, 1, 1);

export class Forge {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private alloy: number[] = [];
  private faces: number[] = [];

  private point(x: number, y: number, z: number, paint: Pigment, shade = 1) {
    this.xyz.push(x, y, z);
    blacksmith.setHex(paint[0]);
    this.rgb.push(blacksmith.r * shade, blacksmith.g * shade, blacksmith.b * shade);
    this.alloy.push(paint[1], paint[2], paint[3] ?? 0);
  }
  private join(start: number, n: number) {
    for (let i = 0; i < n; i++) {
      const a = start + i,
        b = start + ((i + 1) % n);
      this.faces.push(a, b, b + n, a, b + n, a + n);
    }
  }
  // Elliptical rings form shells. Ridge channels follow the taper, while
  // pointed lower lips overlap adjacent lames without stretching textures.
  shell(rings: Ring[], paint: Pigment, n = 20, flutes = 0, relief = 0.057) {
    for (let j = 0; j < rings.length; j++) {
      const [y, a, b, z = 0, dip = 0, x = 0] = rings[j];
      const index = this.xyz.length / 3;
      for (let i = 0; i < n; i++) {
        const t = (tau * i) / n;
        const channel = flutes ? Math.pow(0.5 + 0.5 * Math.cos(flutes * t), 3) : 0;
        const k = 1 + relief * channel;
        const rim = Math.abs(Math.cos(t)) ** 7;
        this.point(
          x + a * k * Math.sin(t),
          y - dip * rim,
          z + b * k * Math.cos(t),
          paint,
          1 - 0.17 * channel,
        );
      }
      if (j) this.join(index - n, n);
    }
    return this;
  }
  band(y: number, a: number, b: number, thick: number, paint: Pigment, z = 0, dip = 0, n = 20) {
    return this.shell(
      [
        [y - thick / 2, a, b, z, dip],
        [y, a + 0.28 * thick, b + 0.28 * thick, z, dip],
        [y + thick / 2, a, b, z, dip],
      ],
      paint,
      n,
    );
  }
  // Sweep a tapered polygon through control points. Parallel transport of
  // the section keeps the ridges continuous across antlers and gold wire.
  tube(points: P[], radii: number | number[], paint: Pigment, sides = 6, smooth = 0, ridge = 0) {
    let path = points.map((p) => new Vector3(...p));
    if (smooth && path.length > 2) path = new CatmullRomCurve3(path).getPoints(smooth);
    const axis = new Vector3(),
      u = new Vector3(),
      v = new Vector3();
    for (let i = 0; i < path.length; i++) {
      const center = path[i],
        index = this.xyz.length / 3;
      axis.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(0, i - 1)]).normalize();
      if (!i) {
        if (Math.abs(axis.y) > 0.97) u.set(1, 0, 0);
        else u.set(0, 1, 0);
      }
      u.addScaledVector(axis, -axis.dot(u)).normalize();
      v.crossVectors(axis, u);
      const t = typeof radii === "number" ? 0 : (i * (radii.length - 1)) / (path.length - 1);
      const k = Math.floor(t);
      const radius = typeof radii === "number" ? radii : mix(radii[k], radii[k + 1] ?? radii[k], t - k);
      for (let j = 0; j < sides; j++) {
        const a = (tau * j) / sides;
        const r = radius * (j % 2 ? 1 - ridge : 1);
        const m = Math.cos(a) * r,
          n = Math.sin(a) * r;
        this.point(
          center.x + u.x * m + v.x * n,
          center.y + u.y * m + v.y * n,
          center.z + u.z * m + v.z * n,
          paint,
          j % 2 ? 1 - ridge : 1,
        );
      }
      if (i) this.join(index - sides, sides);
    }
    return this;
  }
  private add(shape: BufferGeometry, paint: Pigment, p: P, scale: P, rotation?: P) {
    transform.compose(
      origin.set(...p),
      rotation ? turns.setFromEuler(angles.set(...rotation)) : turns.identity(),
      unit.set(...scale),
    );
    const coords = shape.attributes.position;
    const start = this.xyz.length / 3;
    for (let i = 0; i < coords.count; i++) {
      origin.fromBufferAttribute(coords, i).applyMatrix4(transform);
      this.point(origin.x, origin.y, origin.z, paint);
    }
    const ids = shape.index;
    if (ids) for (let i = 0; i < ids.count; i++) this.faces.push(start + ids.getX(i));
    else for (let i = 0; i < coords.count; i++) this.faces.push(start + i);
    shape.dispose();
    return this;
  }
  oval(center: P, size: P, paint: Pigment, rotation?: P, n = 10) {
    return this.add(
      new SphereGeometry(1, n, Math.max(5, Math.ceil(n * 0.66))),
      paint,
      center,
      size,
      rotation,
    );
  }
  block(center: P, size: P, paint: Pigment, rotation?: P) {
    return this.add(new BoxGeometry(), paint, center, size, rotation);
  }
  // Clipped corners and sloping fractures on the upper edge of a stone.
  // Build the exposed faces only. These pieces are set into the ground.
  rubble(center: P, size: P, yaw: number, paint: Pigment, random: () => number) {
    const start = this.xyz.length / 3;
    const [x, y, z] = center;
    const [w, h, d] = size;
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw);
    for (let j = 0; j < 8; j++) {
      const a = ((j + 0.5) * Math.PI) / 4;
      const u = Math.sin(a),
        v = Math.cos(a);
      const px = (Math.abs(u) > 0.6 ? Math.sign(u) : u * (0.57 + 1.66 * random())) * w * 0.5;
      const pz = (Math.abs(v) > 0.6 ? Math.sign(v) : v * (0.57 + 1.66 * random())) * d * 0.5;
      const dx = px * cos + pz * sin,
        dz = pz * cos - px * sin;
      const inset = 0.71 + random() * 0.26;
      this.point(x + dx, y - h * 0.57, z + dz, paint);
      this.point(x + dx, y + h * (0.08 + 0.31 * random()), z + dz, paint);
      this.point(x + dx * inset, y + h * (0.46 + 0.14 * random()), z + dz * inset, paint);
    }
    const cap = start + 24;
    this.point(x, y + h * 0.58, z, paint);
    for (let j = 0; j < 8; j++) {
      const a = start + j * 3,
        b = start + ((j + 1) % 8) * 3;
      for (let k = 0; k < 2; k++) this.faces.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
      this.faces.push(cap, a + 2, b + 2);
    }
    return this;
  }
  ring(center: P, r: number, thick: number, paint: Pigment, rotation?: P, n = 24) {
    return this.add(new TorusGeometry(r, thick, 5, n), paint, center, [1, 1, 1], rotation);
  }
  plate(
    outline: [number, number][],
    z: number,
    thick: number,
    bevel: number,
    paint: Pigment,
    pos: P = [0, 0, 0],
    rotation?: P,
  ) {
    const s = new Shape();
    for (const [i, p] of outline.entries()) {
      if (i === 0) s.moveTo(...p);
      else s.lineTo(...p);
    }
    s.closePath();
    const geom = new ExtrudeGeometry(s, {
      depth: thick,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 1,
      steps: 1,
    });
    geom.translate(0, 0, z - thick / 2);
    return this.add(geom, paint, pos, [1, 1, 1], rotation);
  }
  geometry() {
    const geom = new BufferGeometry();
    geom.setAttribute("position", new Float32BufferAttribute(this.xyz, 3));
    geom.setAttribute("color", new Float32BufferAttribute(this.rgb, 3));
    geom.setAttribute("finish", new Float32BufferAttribute(this.alloy, 3));
    geom.setIndex(this.faces);
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
    return geom;
  }
  mesh(material: MeshStandardMaterial, shadow = true) {
    const obj = new Mesh(this.geometry(), material);
    obj.castShadow = obj.receiveShadow = shadow;
    return obj;
  }
}
