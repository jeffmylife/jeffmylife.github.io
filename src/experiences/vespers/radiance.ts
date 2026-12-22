import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
  Matrix4,
  type Camera,
  type Scene,
} from "three";
import { clamp, tau } from "./forge";

// Ribbons, cinders, flares and floor seals use one transparent batch. The
// offset is camera-facing only for light falloff, never for solid characters.
const capacity = 6144;
const vertexShader = `
  attribute vec4 ink;
  attribute vec3 stamp;
  attribute vec2 shift;
  varying vec4 shade;
  varying vec3 uvType;
  void main(){
    shade=ink;
    uvType=stamp;
    vec4 view=modelViewMatrix*vec4(position,1.);
    view.xy+=shift;
    gl_Position=projectionMatrix*view;
  }
`;
const fragmentShader = `
  varying vec4 shade;
  varying vec3 uvType;
  void main(){
    vec2 p=uvType.xy;
    float a=shade.a;
    float d=length(p);
    if (uvType.z>.5) {
      float k=max(0.,1.-d);
      if (uvType.z<1.5) a*=k*k*k;
      else if (uvType.z<2.5) a*=k*k*exp(-84.*abs(p.x*p.y));
      else if (uvType.z<3.5) a*=1.-smoothstep(.62,1.,d);
      else a*=pow(1.-abs(p.y),2.);
    }
    gl_FragColor=vec4(pow(shade.rgb,vec3(2.2))*1.5,a);
  }
`;

export const emberLight = 0xff4b0d;
export const brassLight = 0xffbb61;
export const silverLight = 0xfff3df;
export const bloodLight = 0xf01f08;
export const coldLight = 0x54caff;
export const stormLight = 0xb6a3ff;

export class Radiance {
  private vertices = 0;
  private geom = new BufferGeometry();
  private positions = new Float32BufferAttribute(new Float32Array(capacity * 12), 3);
  private colors = new Float32BufferAttribute(new Float32Array(capacity * 16), 4);
  private marks = new Float32BufferAttribute(new Float32Array(capacity * 12), 3);
  private shift = new Float32BufferAttribute(new Float32Array(capacity * 8), 2);
  private readonly mesh;
  constructor(scene: Scene) {
    this.geom.setAttribute("position", this.positions.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("ink", this.colors.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("stamp", this.marks.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("shift", this.shift.setUsage(DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < capacity * 4; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geom.setIndex(indices);
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
      vertexShader,
      fragmentShader,
      toneMapped: false,
    });
    material.forceSinglePass = true;
    this.mesh = new Mesh(this.geom, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  private view = new Matrix4();
  clear(cam: Camera) {
    this.vertices = 0;
    cam.updateMatrixWorld();
    this.view.copy(cam.matrixWorldInverse);
  }
  private point(
    x: number,
    y: number,
    z: number,
    u: number,
    v: number,
    color: number,
    alpha: number,
    stamp: number,
    dx = 0,
    dy = 0,
  ) {
    const i = this.vertices++;
    this.positions.setXYZ(i, x, y, z);
    this.colors.setXYZW(
      i,
      ((color >> 16) & 255) / 255,
      ((color >> 8) & 255) / 255,
      (color & 255) / 255,
      alpha,
    );
    this.marks.setXYZ(i, u, v, stamp);
    this.shift.setXY(i, dx, dy);
  }
  glow(x: number, y: number, z: number, r: number, c: number, a: number, h = r, kind = 1) {
    if (a <= 0.001 || this.vertices >= capacity * 4) return;
    this.point(x, y, z, -1, -1, c, a, kind, -r, -h);
    this.point(x, y, z, 1, -1, c, a, kind, r, -h);
    this.point(x, y, z, 1, 1, c, a, kind, r, h);
    this.point(x, y, z, -1, 1, c, a, kind, -r, h);
  }
  star(p: Vector3, r: number, c: number, a: number) {
    this.glow(p.x, p.y, p.z, r * 1.28, c, a, r * 0.8, 2);
    this.glow(p.x, p.y, p.z, r * 1.3, c, a * 0.33);
    this.glow(p.x, p.y, p.z, r * 0.18, silverLight, a);
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, ink: number, alpha: number, outer = alpha) {
    if (this.vertices >= capacity * 4) return;
    this.point(a.x, a.y, a.z, -1, -1, ink, alpha, 0);
    this.point(b.x, b.y, b.z, 1, -1, ink, outer, 0);
    this.point(c.x, c.y, c.z, 1, 1, ink, outer, 0);
    this.point(d.x, d.y, d.z, -1, 1, ink, alpha, 0);
  }
  line(a: Vector3, b: Vector3, w: number, c: number, alpha: number, end = w, soft = false) {
    if (this.vertices >= capacity * 4) return;
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z;
    const m = this.view.elements;
    const vx = dx * m[0] + dy * m[4] + dz * m[8],
      vy = dx * m[1] + dy * m[5] + dz * m[9];
    const l = Math.sqrt(vx * vx + vy * vy) || 1;
    const sx = -vy / l,
      sy = vx / l;
    const nx = sx * sx + sy * sy < 0.005 ? 1 : sx,
      ny = sy;
    const k = soft ? 4 : 0;
    this.point(a.x, a.y, a.z, -1, -1, c, alpha, k, -w * nx, -w * ny);
    this.point(a.x, a.y, a.z, -1, 1, c, alpha, k, w * nx, w * ny);
    this.point(b.x, b.y, b.z, 1, 1, c, alpha, k, end * nx, end * ny);
    this.point(b.x, b.y, b.z, 1, -1, c, alpha, k, -end * nx, -end * ny);
  }
  // World-space annulus. Arcs don't billboard when seen edge-on.
  ring(
    x: number,
    y: number,
    z: number,
    r: number,
    width: number,
    c: number,
    alpha: number,
    from = 0,
    arc = tau,
    count = 56,
  ) {
    const left = r - width / 2,
      right = r + width / 2;
    let co = Math.cos(from),
      si = Math.sin(from);
    for (let i = 1; i <= count; i++) {
      if (this.vertices >= capacity * 4) return;
      const t = from + (arc * i) / count,
        nc = Math.cos(t),
        ns = Math.sin(t);
      this.point(x + left * co, y, z + left * si, 0, 0, c, alpha, 0);
      this.point(x + right * co, y, z + right * si, 0, 0, c, alpha, 0);
      this.point(x + right * nc, y, z + right * ns, 0, 0, c, alpha, 0);
      this.point(x + left * nc, y, z + left * ns, 0, 0, c, alpha, 0);
      co = nc;
      si = ns;
    }
  }
  seal(x: number, z: number, r: number, p: number, c: number, t: number) {
    this.ring(x, 1.8, z, r, 2, c, 0.92);
    this.ring(x, 1.4, z, r * clamp(p), 3, c, 0.85);
    this.ring(x, 1.3, z, r * 0.85, 1.4, c, 0.47);
    this.ring(x, 1.2, z, r * 0.46, r * 0.91, c, 0.12 + 0.22 * p);
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12 + t;
      this.ring(x, 1.8, z, r * 0.9, r * 0.15, c, 0.81, a, 0.093, 2);
      const xx = x + Math.cos(a) * r,
        zz = z + Math.sin(a) * r;
      this.glow(xx, 3, zz, 14, c, 0.56, 22 * p);
    }
  }
  flush() {
    this.geom.setDrawRange(0, this.vertices * 1.5);
    for (const attr of [this.positions, this.colors, this.marks, this.shift]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.vertices * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
