import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Vector2,
  type Scene,
} from "three";
import { everywhere } from "./build";
import { tints } from "./company";
import { common } from "./glsl";
import type { Uniforms } from "./surfaces";

// The body of a flame, shared by the torch in your hand and every fire lit.
export const flameCode = /* glsl */ `
vec3 burning(vec2 p, float seed, float magic, float level, out float body) {
  // p.x runs -1 to 1 across, p.y 0 at the wick to 1 at the tip.
  float t = uTime * 1.15 + seed * 7.;
  float broad = texture2D(tNoise, vec2(p.x * .11 + seed, p.y * .17 - t * .27)).r - .5;
  float fine = texture2D(tNoise, vec2(p.x * .31 - seed, p.y * .36 - t * .63)).g - .5;
  float x = p.x + (broad * 1.5 + fine * .75) * smoothstep(.02, .8, p.y);
  float y = p.y / max(level, .05);
  float w = .56 * pow(max(1. - y, 0.), .72) * smoothstep(-.12, .2, y) + .012;
  float d = abs(x) / w + fine * .7 * y;
  body = smoothstep(1.05, .25, d) * smoothstep(1.04, .72, y) * smoothstep(0., .06, y);
  float heat = body * (1.12 - y * .72) + fine * .35 * body;
  vec3 warm = mix(vec3(.75, .1, .012), vec3(1., .4, .075), smoothstep(.12, .5, heat));
  warm = mix(warm, vec3(1., .82, .46), smoothstep(.55, .95, heat));
  vec3 live = mix(vec3(.85, .5, .1), vec3(.16, .82, .58), smoothstep(.1, .55, heat + broad * .5));
  live = mix(live, vec3(.86, 1., .8), smoothstep(.62, 1., heat));
  return mix(warm, live, magic) * body * mix(1.4, 7., heat);
}
`;
export const seen = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uPixels;
// How much of a soft sprite is in front of the world at this pixel.
float visible(float depth, float soft) {
  float z = texture2D(tDepth, gl_FragCoord.xy / uPixels).r;
  float n = .14, f = 5200.;
  float there = n * f / (f - z * (f - n));
  return clamp((there - depth) / soft, 0., 1.);
}
`;

// Give a flame the colour of the traveller who carries it, white at its heart.
const dyeCode = /* glsl */ `
vec3 dye(vec3 c, float who) {
  if (who < .5) return c;
  vec3 t;
${Object.values(tints)
  .map((hex, i) => {
    const { r, g, b } = new Color(hex);
    return `  if (int(who + .5) == ${i + 1}) t = vec3(${[r, g, b].map((v) => v.toFixed(3))});`;
  })
  .join("\n")}
  float l = dot(c, vec3(.42, .45, .13));
  t *= t;
  vec3 own = mix(t * l * 2., l * (vec3(.45) + t * .7), smoothstep(1.8, 5.5, l));
  return mix(c, own, .8);
}
`;
// Sparks are two rings, and each only ever overwrites itself: however many
// travellers stand close by, they cannot put out your own.
const own = 900;
export const strangers = 600;
const sparks = own + strangers;
const most = { flames: 64, glints: 150 };

export class FireShow {
  readonly uniforms: Uniforms;
  private readonly flames: Mesh;
  private readonly flamePlace: InstancedBufferAttribute;
  private readonly flameKind: InstancedBufferAttribute;
  private readonly embers: Mesh;
  private readonly emberPlace: InstancedBufferAttribute;
  private readonly emberTint: InstancedBufferAttribute;
  private readonly ribbon: Mesh;
  private readonly glints: Mesh;
  private readonly glintPlace: InstancedBufferAttribute;
  private readonly glintTint: InstancedBufferAttribute;
  // x y z, velocity, life, span, size, colour, drift
  private readonly bits = new Float32Array(sparks * 13);
  private next = 0;
  private nextStranger = 0;
  private readonly materials: ShaderMaterial[] = [];

  constructor(
    private readonly over: Scene,
    shared: Uniforms,
  ) {
    this.uniforms = { ...shared, tDepth: { value: null }, uPixels: { value: new Vector2(1, 1) } };
    const quad = (n: number, foot: boolean) => {
      const g = new InstancedBufferGeometry();
      const y0 = foot ? 0 : -1;
      g.setAttribute(
        "position",
        new BufferAttribute(new Float32Array([-1, y0, 0, 1, y0, 0, 1, 1, 0, -1, 1, 0]), 3),
      );
      g.setIndex([0, 1, 2, 0, 2, 3]);
      const a = new InstancedBufferAttribute(new Float32Array(n * 4), 4),
        b = new InstancedBufferAttribute(new Float32Array(n * 4), 4);
      a.setUsage(DynamicDrawUsage);
      b.setUsage(DynamicDrawUsage);
      g.setAttribute("aPlace", a);
      g.setAttribute("aTint", b);
      g.boundingSphere = everywhere;
      g.instanceCount = 0;
      return { g, a, b };
    };
    const make = (vertexShader: string, fragmentShader: string) => {
      const m = new ShaderMaterial({
        uniforms: this.uniforms,
        vertexShader: common + vertexShader,
        fragmentShader: common + seen + flameCode + dyeCode + fragmentShader,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      });
      this.materials.push(m);
      return m;
    };
    const add = (g: BufferGeometry, m: ShaderMaterial, order: number) => {
      const mesh = new Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      over.add(mesh);
      return mesh;
    };
    const f = quad(most.flames, true);
    this.flamePlace = f.a;
    this.flameKind = f.b;
    this.flames = add(
      f.g,
      make(
        /* glsl */ `
attribute vec4 aPlace; attribute vec4 aTint; varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  vec3 to = uEye - aPlace.xyz;
  vec3 side = normalize(vec3(to.z, 0., -to.x));
  vec3 p = aPlace.xyz + side * position.x * aPlace.w * .42 + vec3(0., position.y * aPlace.w, 0.);
  vUv = position.xy; vK = aTint;
  vec4 v = viewMatrix * vec4(p, 1.);
  vD = -v.z;
  gl_Position = projectionMatrix * v;
}`,
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  float body;
  vec3 c = burning(vUv, vK.x, vK.y, vK.z, body);
  gl_FragColor = vec4(dye(c, vK.w) * visible(vD, .25) * .8, 1.);
}`,
      ),
      2,
    );
    const e = quad(sparks, false);
    this.emberPlace = e.a;
    this.emberTint = e.b;
    this.embers = add(
      e.g,
      make(
        /* glsl */ `
attribute vec4 aPlace; attribute vec4 aTint; varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  vec4 v = viewMatrix * vec4(aPlace.xyz, 1.);
  vD = -v.z;
  // Tiny sparks keep at least a pixel so they do not flicker away.
  float size = max(aPlace.w, vD * .0011);
  v.xy += position.xy * size;
  vUv = position.xy; vK = vec4(aTint.rgb, aTint.a * min(1., aPlace.w / (vD * .0011)));
  gl_Position = projectionMatrix * v;
}`,
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  float r = dot(vUv, vUv);
  float c = exp(-r * 6.) * (1. - r) + .8 * smoothstep(.12, .0, r);
  if (r > 1.) discard;
  gl_FragColor = vec4(vK.rgb * c * vK.a * visible(vD, .12), 1.);
}`,
      ),
      3,
    );
    const g = quad(most.glints, false);
    this.glintPlace = g.a;
    this.glintTint = g.b;
    this.glints = add(
      g.g,
      make(
        /* glsl */ `
attribute vec4 aPlace; attribute vec4 aTint; varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  vec4 v = viewMatrix * vec4(aPlace.xyz, 1.);
  vD = -v.z;
  v.xy += position.xy * aPlace.w * max(1., vD * .028);
  vUv = position.xy; vK = aTint;
  gl_Position = projectionMatrix * v;
}`,
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vK;
void main() {
  float r = length(vUv);
  if (r > 1.) discard;
  float c = exp(-r * 9.) * .5 + exp(-r * 34.) * 2.4 + exp(-abs(vUv.x) * 60. - abs(vUv.y) * 7.) * .16 + exp(-abs(vUv.y) * 60. - abs(vUv.x) * 9.) * .1;
  gl_FragColor = vec4(vK.rgb * c * (1. - r) * vK.a * visible(vD, 2.5), 1.);
}`,
      ),
      1,
    );
    const n = 44,
      r = new BufferGeometry(),
      index: number[] = [];
    r.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(DynamicDrawUsage),
    );
    r.setAttribute("aAlong", new BufferAttribute(new Float32Array(n * 2 * 3), 3).setUsage(DynamicDrawUsage));
    for (let i = 0; i < n - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    r.setIndex(index);
    this.ribbon = add(
      r,
      make(
        /* glsl */ `
attribute vec3 aAlong; varying vec3 vA; varying float vD;
void main() {
  vA = aAlong;
  vec4 v = viewMatrix * vec4(position, 1.);
  vD = -v.z;
  gl_Position = projectionMatrix * v;
}`,
        /* glsl */ `
varying vec3 vA; varying float vD;
void main() {
  // vA: metres along, side -1..1, age 0..1
  float t = uTime;
  float a = texture2D(tNoise, vec2(vA.x * .055 - t * .5, vA.y * .16 + t * .05)).r;
  float b = texture2D(tNoise, vec2(vA.x * .13 - t * .9, vA.y * .3 + .4)).g;
  float line = abs(vA.y + (a - .5) * 1.5);
  float tongue = smoothstep(.55 + b * .5, .0, line) * (1. - vA.z);
  float core = smoothstep(.16, 0., line) * (1. - vA.z);
  vec3 c = mix(vec3(1., .6, .17), vec3(.18, .86, .62), smoothstep(.35, .65, a + b * .3));
  gl_FragColor = vec4((c * tongue * tongue * 3.2 + vec3(.85, 1., .82) * core * core * 3.) * visible(vD, .3), 1.);
}`,
      ),
      2,
    );
    this.ribbon.visible = false;
  }

  spark(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    span: number,
    size: number,
    colour: Color,
    bright: number,
    drift = 1,
    // Thrown by somebody else.
    others = false,
  ) {
    const b = this.bits,
      k = (others ? own + this.nextStranger : this.next) * 13;
    if (others) this.nextStranger = (this.nextStranger + 1) % strangers;
    else this.next = (this.next + 1) % own;
    b.set(
      [x, y, z, vx, vy, vz, 0, span, size, colour.r * bright, colour.g * bright, colour.b * bright, drift],
      k,
    );
  }
  burst(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    colour: Color,
    bright = 5,
    others = false,
  ) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283,
        e = Math.random() * 2 - 1,
        s = speed * (0.3 + Math.random() * 0.9),
        c = Math.sqrt(1 - e * e);
      this.spark(
        x,
        y,
        z,
        Math.cos(a) * c * s,
        e * s + speed * 0.4,
        Math.sin(a) * c * s,
        0.9 + Math.random() * 2,
        0.02 + Math.random() * 0.03,
        colour,
        bright,
        1,
        others,
      );
    }
  }
  // Points of a trail, newest first, with the eye they are seen from.
  trail(
    points: { x: number; y: number; z: number; age: number }[],
    eye: { x: number; y: number; z: number },
    ox: number,
    oz: number,
    width: number,
  ) {
    this.ribbon.visible = points.length > 2;
    if (!this.ribbon.visible) return;
    const p = this.ribbon.geometry.attributes.position as BufferAttribute,
      a = this.ribbon.geometry.attributes.aAlong as BufferAttribute,
      n = p.count / 2;
    let length = 0;
    for (let i = 0; i < n; i++) {
      const k = Math.min(i, points.length - 1),
        q = points[k],
        r = points[Math.min(points.length - 1, k + 1)],
        s = points[Math.max(0, k - 1)];
      if (i && i < points.length) length += Math.hypot(q.x - s.x, q.y - s.y, q.z - s.z);
      const tx = s.x - r.x,
        ty = s.y - r.y,
        tz = s.z - r.z,
        ex = eye.x - q.x,
        ey = eye.y - q.y,
        ez = eye.z - q.z;
      let nx = ty * ez - tz * ey,
        ny = tz * ex - tx * ez,
        nz = tx * ey - ty * ex;
      const l = Math.hypot(nx, ny, nz) || 1,
        w =
          width *
          Math.sin(Math.min(1, (k + 1) / 4) * 1.57) *
          (1 - q.age * 0.5) *
          Math.min(1, (points.length - 1 - k) / 7) *
          Math.min(1, Math.hypot(ex, ey, ez) / 6);
      nx *= w / l;
      ny *= w / l;
      nz *= w / l;
      p.setXYZ(i * 2, q.x - nx - ox, q.y - ny, q.z - nz - oz);
      p.setXYZ(i * 2 + 1, q.x + nx - ox, q.y + ny, q.z + nz - oz);
      const age = i >= points.length ? 1 : q.age;
      a.setXYZ(i * 2, length, -1, age);
      a.setXYZ(i * 2 + 1, length, 1, age);
    }
    p.needsUpdate = a.needsUpdate = true;
  }

  update(
    dt: number,
    time: number,
    ox: number,
    oz: number,
    fires: { x: number; y: number; z: number; size: number; level: number; magic?: number; dye?: number; seed?: number }[],
    glints: { x: number; y: number; z: number; size: number; colour: Color; level: number }[],
  ) {
    const { bits: b } = this,
      p = this.emberPlace.array as Float32Array,
      t = this.emberTint.array as Float32Array;
    let n = 0;
    for (let i = 0; i < sparks; i++) {
      const k = i * 13;
      if (b[k + 6] >= b[k + 7]) continue;
      b[k + 6] += dt;
      const u = Math.min(1, b[k + 6] / b[k + 7]),
        d = b[k + 12],
        slow = Math.exp(-1.6 * dt);
      const s = time * 1.3 + i;
      b[k + 3] = b[k + 3] * slow + Math.sin(s + b[k + 1]) * d * dt * 1.4;
      b[k + 4] = b[k + 4] * slow + (0.5 + Math.sin(s * 0.7) * 0.5) * d * dt;
      b[k + 5] = b[k + 5] * slow + Math.cos(s * 1.1 + b[k]) * d * dt * 1.4;
      b[k] += b[k + 3] * dt;
      b[k + 1] += b[k + 4] * dt;
      b[k + 2] += b[k + 5] * dt;
      const o = n++ * 4;
      p[o] = b[k] - ox;
      p[o + 1] = b[k + 1];
      p[o + 2] = b[k + 2] - oz;
      p[o + 3] = b[k + 8];
      t[o] = b[k + 9];
      t[o + 1] = b[k + 10];
      t[o + 2] = b[k + 11];
      t[o + 3] = Math.min(1, u * 9) * (1 - u) ** 1.4 * (0.7 + 0.3 * Math.sin(time * 17 + i * 3.1));
    }
    const finish = (mesh: Mesh, count: number, ...attributes: InstancedBufferAttribute[]) => {
      (mesh.geometry as InstancedBufferGeometry).instanceCount = count;
      mesh.visible = count > 0;
      for (const a of attributes) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, count * 4);
        a.needsUpdate = true;
      }
    };
    finish(this.embers, n, this.emberPlace, this.emberTint);
    let m = 0;
    for (const f of fires) {
      if (f.level < 0.02 || m >= most.flames) continue;
      this.flamePlace.setXYZW(m, f.x - ox, f.y, f.z - oz, f.size * (0.4 + 0.6 * f.level));
      this.flameKind.setXYZW(
        m++,
        f.seed ?? (((f.x * 0.37 + f.z * 0.61 + f.size) % 1) + 1) % 1,
        f.magic ?? 0,
        Math.min(1, 0.35 + f.level * 0.65),
        f.dye ?? 0,
      );
    }
    finish(this.flames, m, this.flamePlace, this.flameKind);
    m = 0;
    for (const g of glints) {
      if (g.level < 0.01 || m >= most.glints) continue;
      this.glintPlace.setXYZW(m, g.x - ox, g.y, g.z - oz, g.size);
      this.glintTint.setXYZW(m++, g.colour.r, g.colour.g, g.colour.b, g.level);
    }
    finish(this.glints, m, this.glintPlace, this.glintTint);
  }
  dispose() {
    for (const m of [this.flames, this.embers, this.ribbon, this.glints]) {
      this.over.remove(m);
      m.geometry.dispose();
    }
    this.materials.forEach((m) => m.dispose());
  }
}
