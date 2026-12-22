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
  Uniform,
  type Texture,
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
  varying vec2 ground;
  void main(){
    shade=ink;
    uvType=stamp;
    ground=position.xz;
    vec4 view=modelViewMatrix*vec4(position,1.);
    view.xy+=shift;
    gl_Position=projectionMatrix*view;
  }
`;
const fragmentShader = `
  varying vec4 shade;
  varying vec3 uvType;
  varying vec2 ground;
  uniform sampler2D field;
  uniform float clock;
  float thread(float d,float width,float pixel) {
    return 1.-smoothstep(width,width+pixel,abs(d));
  }
  // A repeated pointed arch encloses a second, counter-rotating tracery.
  // The only moving boundary on the ground is the time until impact.
  float rose(vec2 p, float d, float t) {
    float px=clamp(fwidth(d)*.76,.002,.029);
    float a=atan(p.y,p.x);
    float n=fract(a*1.90985932+.087*clock)-.5;
    float cusp=.82-.32*pow(abs(n)*2.,1.69);
    float r=abs(d-cusp);
    float petals=thread(r,.002,px*1.73)+thread(r-.03,.001,px)*.41;
    float wheel=abs(fract(3.81971863*a-.048*clock)-.5);
    float outer=thread(d-1.,.008,px)+thread(d-.952,.001,px)*.53;
    float teeth=thread(d-.899,.023,px)*thread(wheel-.16,.022,.038);
    float inner=thread(d-.439,.003,px)+thread(d-.397,.002,px);
    float spark=thread(length(vec2(d-.746,n*1.26))-.044,.004,px);
    float timer=thread(d-max(t,.002),.008,px);
    float ground=texture2D(field,p*1.4).r;
    float base=.078+.13*t+.1*smoothstep(.61,.84,d);
    float design=outer+teeth+.68*inner+.68*petals+spark+.18*thread(d-.972,.043,px);
    return (base+.8*design)*(1.-smoothstep(.99,1.05,d))*(.39+ground)+timer*(.7+.3*t);
  }
  void main(){
    vec2 p=uvType.xy;
    float a=shade.a;
    float d=length(p);
    float kind=uvType.z;
    vec3 c=shade.rgb;
    if (kind>.5) {
      float k=max(0.,1.-d);
      if (kind<1.5) a*=k*k*k;
      else if (kind<2.5) a*=k*k*exp(-84.*abs(p.x*p.y));
      else if (kind<3.5) a*=1.-smoothstep(.62,1.,d);
      else if (kind<4.5) a*=pow(max(0.,1.-abs(p.y)),2.);
      else if (kind<5.5) {
        // The foil is parameterized by distance from the hilt and the age
        // of each endpoint, independent of the presentation frame rate.
        vec2 s=vec2(p.x,p.y);
        float n=texture2D(field,vec2(s.x*1.68,s.y*.73)).r;
        float mist=texture2D(field,vec2(s.x*3.67,s.y*.38)).r;
        float edge=smoothstep(.78,.99,s.x);
        float cut=smoothstep(.96,1.,s.x);
        float g=sin(186.*s.x+3.7*n+2.*s.y);
        float silk=smoothstep(.29,.91,s.x)*(.05+.34*mist*mist+.091*g);
        a*=max(0.,(silk+.29*edge+.79*cut)*s.y*s.y*(.43+n*1.51));
        c=mix(c,vec3(1.,.91,.83),.59*cut);
      } else if (kind<6.5) {
        a*=rose(p,d,(kind-6.)*2.5)*(1.-smoothstep(1030.,1047.,length(ground)));
      } else if (kind<7.5) {
        // Bent filaments moving along the crest of an expanding ground wave.
        vec2 q=p*vec2(4.,.57)-vec2(clock*.09,clock*1.14);
        float m=texture2D(field,q*.45).r;
        float n=texture2D(field,q+vec2(1.6*m,-clock*.41)).r;
        float h=1.-smoothstep(.16,.96,p.y+.32-m*.76);
        float f=smoothstep(.19,.69,m*.45+n*.55);
        a*=h*h*f*f*(.16+.96*(1.-p.y));
        c=mix(c,vec3(1.,.79,.36),f*(1.-p.y)*.8);
      } else if (kind<8.5) {
        vec2 q=vec2(p.x*1.34,p.y*.64-clock*1.13);
        float n=texture2D(field,q*.83).r;
        float ash=texture2D(field,q+vec2(n,-clock*.46)).r;
        a*=k*smoothstep(.09,.68,n*ash*1.74);
      } else {
        float rough=texture2D(field,ground*.0057).r;
        a*=k*k*(.31+1.21*rough)*(1.-smoothstep(986.,1048.,length(ground)));
      }
    }
    gl_FragColor=vec4(pow(c,vec3(2.2))*1.55,a);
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
  private readonly clock = new Uniform(0);
  constructor(scene: Scene, field: Texture) {
    this.geom.setAttribute("position", this.positions.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("ink", this.colors.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("stamp", this.marks.setUsage(DynamicDrawUsage));
    this.geom.setAttribute("shift", this.shift.setUsage(DynamicDrawUsage));
    const indices: number[] = [];
    for (let i = 0; i < capacity * 4; i += 4) indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.geom.setIndex(indices);
    const material = new ShaderMaterial({
      transparent: true,
      uniforms: { field: new Uniform(field), clock: this.clock },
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
  clear(cam: Camera, time: number) {
    this.clock.value = time;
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
  // Reflected spell light lies on the paving. A screen-facing flare
  // at foot height would be sliced in half at grazing angles.
  spill(x: number, z: number, r: number, c: number, a: number) {
    if (a <= 0.001 || this.vertices >= capacity * 4) return;
    this.point(x - r, 0.85, z - r, -1, -1, c, a, 9);
    this.point(x + r, 0.85, z - r, 1, -1, c, a, 9);
    this.point(x + r, 0.85, z + r, 1, 1, c, a, 9);
    this.point(x - r, 0.85, z + r, -1, 1, c, a, 9);
  }
  star(p: Vector3, r: number, c: number, a: number) {
    this.glow(p.x, p.y, p.z, r * 1.28, c, a, r * 0.8, 2);
    this.glow(p.x, p.y, p.z, r * 1.3, c, a * 0.33);
    this.glow(p.x, p.y, p.z, r * 0.18, silverLight, a);
  }
  ribbon(
    a: Vector3,
    b: Vector3,
    c: Vector3,
    d: Vector3,
    color: number,
    old: number,
    fresh: number,
    alpha: number,
  ) {
    if (this.vertices >= capacity * 4) return;
    this.point(a.x, a.y, a.z, 0, old, color, alpha, 5);
    this.point(b.x, b.y, b.z, 1, old, color, alpha, 5);
    this.point(c.x, c.y, c.z, 1, fresh, color, alpha, 5);
    this.point(d.x, d.y, d.z, 0, fresh, color, alpha, 5);
  }
  wave(x: number, z: number, r: number, t: number) {
    let c = 1,
      s = 0;
    const segments = 112;
    for (let j = 0; j < segments; j++) {
      if (this.vertices >= capacity * 4) return;
      const a = (tau * (j + 1)) / segments;
      const u = Math.cos(a),
        v = Math.sin(a);
      const height = 78 + 14 * Math.sin(t * 9);
      const inner = r - 27;
      this.point(x + c * r, 1, z + s * r, (j / segments) * 7, 0, emberLight, 1.41, 7);
      this.point(x + u * r, 1, z + v * r, ((j + 1) / segments) * 7, 0, emberLight, 1.41, 7);
      this.point(x + u * inner, height, z + v * inner, ((j + 1) / segments) * 7, 1, emberLight, 1.41, 7);
      this.point(x + c * inner, height, z + s * inner, (j / segments) * 7, 1, emberLight, 1.41, 7);
      c = u;
      s = v;
    }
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
    if (this.vertices >= capacity * 4) return;
    const radius = r * 1.08;
    const kind = 6 + clamp(p) * 0.4;
    for (const [dx, dz] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      this.point(x + radius * dx, 1.77, z + radius * dz, 1.08 * dx, 1.08 * dz, c, 0.97, kind);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12 - t * 0.04555;
      const xx = x + Math.cos(a) * r,
        zz = z + Math.sin(a) * r;
      this.glow(xx, 3, zz, 19, c, 0.61, 9 + 43 * p, 8);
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
