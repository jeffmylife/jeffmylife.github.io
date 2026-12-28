import { DoubleSide, Mesh, type Scene } from "three";
import { Builder } from "./build";
import type { Flora } from "./flora";
import type { Land } from "./land";
import type { Box, V } from "./masonry";
import { dice, hash, mix, noise, smooth } from "./noise";
import { surface, type Surface, type Uniforms } from "./surfaces";

export interface Span {
  a: V;
  b: V;
}

function rootSurface(shared: Uniforms, grow: { value: number }) {
  return surface(
    shared,
    /* glsl */ `
uniform float uGrow;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
void main() {
  // Each root thickens a little after its tip has passed.
  float here = smoothstep(0., 3.2, uGrow - data.x);
  vec3 p = position - normal * data.y * (1. - here);
  p.y -= (1. - here) * (1. - here) * 1.3;
  vec4 w = modelMatrix * vec4(p, 1.);
  vP = w.xyz; vN = normal; vUv = uv; vData = vec4(data.xyz, here);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
uniform float uGrow;
void cut() { if (vData.w < .02) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  vec4 c = skin(vUv, BARK); vec3 r = relief(vUv, BARK);
  vec3 t = normalize(cross(vec3(0., 1., 0.), n) + 1e-4), b = cross(n, t);
  float m = texture2D(tNoise, vP.xz / 5.).r;
  float moss = smoothstep(.45, .75, n.y * .7 + (m - .5) * 1.1 + vData.z * .2);
  vec3 col = mix(c.rgb * .8, skin(vP.xz * .8, MOSS).rgb, moss);
  float wet = smoothstep(.5, 0., vP.y);
  Skin s = Skin(col * (1. - wet * .5), mix(.85, .4, wet), 0., mix(1., r.z, .8) * (.55 + .45 * smoothstep(-.6, .5, n.y)), 0., 0., .08);
  vec3 lit = shade(vP, emboss(n, t, b, vec2(-r.x, r.y), 1.3), v, s, sunShadow(vP, n, 0.), 1.);
  // The growing end still holds some of the flame.
  float young = smoothstep(4.5, 0., uGrow - vData.x) * step(.02, vData.w);
  return lit + vec3(.3, .95, .55) * young * smoothstep(.45, .8, r.z) * .5;
}
#endif`,
    { side: DoubleSide, own: { uGrow: grow } },
  );
}

// A bridge of living roots, grown from where you stand to where you pointed.
export class Roots {
  readonly boxes: Box[] = [];
  readonly length: number;
  readonly key: string;
  private readonly grow = { value: 0 };
  private readonly look: Surface;
  private readonly mesh: Mesh;
  private readonly points: V[] = [];

  constructor(
    readonly span: Span,
    private readonly scene: Scene,
    looks: Uniforms,
    land: Land,
    private readonly flora: Flora,
    grown: boolean,
    time: number,
    readonly shared = false,
  ) {
    const { a, b } = span,
      flat = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.max(4, Math.ceil(flat / 0.7)),
      dx = (b[0] - a[0]) / flat,
      dz = (b[2] - a[2]) / flat;
    const seed = hash(Math.round(a[0] * 10), Math.round(b[2] * 10), 7) & 0xffff,
      random = dice(seed);
    this.length = flat;
    this.key = `${a.map((v) => v.toFixed(1))}|${b.map((v) => v.toFixed(1))}`;
    const wander = (d: number) => noise(d / 9, 0.5, seed) * 1.5 * smooth(0, 4, d) * smooth(flat, flat - 4, d);
    for (let k = 0; k <= n; k++) {
      const t = k / n,
        d = t * flat,
        w = wander(d);
      const x = a[0] + dx * d - dz * w,
        z = a[2] + dz * d + dx * w;
      const y = mix(a[1], b[1], smooth(0, 1, t)) + Math.sin(t * Math.PI) * Math.min(1.2, flat * 0.03);
      this.points.push([x, Math.max(y, 0.42, land.height(x, z) + 0.05), z]);
    }
    const m = new Builder(),
      ox = a[0],
      oz = a[2];
    const strand = (
      from: number,
      to: number,
      side: (d: number) => number,
      up: (d: number) => number,
      r: number,
    ) => {
      const path: V[] = [];
      for (let k = from; k <= to; k++) {
        const p = this.points[k],
          q = this.points[Math.min(n, k + 1)],
          o = this.points[Math.max(0, k - 1)];
        const l = Math.hypot(q[0] - o[0], q[2] - o[2]) || 1,
          sx = -(q[2] - o[2]) / l,
          sz = (q[0] - o[0]) / l,
          s = side(k * 0.7);
        path.push([p[0] + sx * s - ox, p[1] + up(k * 0.7) - r, p[2] + sz * s - oz]);
      }
      if (path.length < 2) return;
      const first = m.count,
        sides = 8;
      const thick = (t: number) =>
        r * (0.75 + 0.25 * Math.sin(t * 17 + r * 90)) * (1 - 0.35 * smooth(0.8, 1, t));
      m.tube(path, thick, sides, { data: [0, 0, 0, 0], around: 1, along: 0.6 });
      const moss = random();
      for (let i = 0; i < path.length; i++)
        for (let k = 0; k <= sides; k++) {
          const o = (first + i * (sides + 1) + k) * 4;
          m.data[o] = (from + i) * (flat / n) + r * 6;
          m.data[o + 1] = thick(i / (path.length - 1));
          m.data[o + 2] = moss;
        }
    };
    for (let k = 0; k < 9; k++) {
      const base = ((k + 0.5) / 9 - 0.5) * 1.35,
        phase = random() * 6,
        pace = 0.35 + random() * 0.4,
        r = 0.09 + random() * 0.09;
      strand(
        0,
        n,
        (d) => base + Math.sin(d * pace + phase) * 0.24,
        (d) => Math.cos(d * pace * 1.3 + phase) * 0.05 - Math.abs(base) * 0.08,
        r,
      );
    }
    for (const e of [-1, 1]) {
      const phase = random() * 6;
      strand(
        0,
        n,
        (d) => e * (0.86 + Math.sin(d * 0.6 + phase) * 0.1),
        (d) => 0.16 + Math.sin(d * 0.9 + phase) * 0.12,
        0.13,
      );
    }
    // Feelers that hold it to the bed below.
    for (let k = 2; k < n - 1; k += 3) {
      const p = this.points[k],
        h = land.height(p[0], p[2]);
      if (p[1] - h < 0.8) continue;
      const e = random() < 0.5 ? -1 : 1,
        drop = Math.min(5, p[1] - h + 0.3),
        first = m.count,
        r = 0.07 + random() * 0.07;
      const path: V[] = [0, 0.3, 0.65, 1].map((t) => [
        p[0] - ox - dz * e * (0.5 + t * t * 1.1),
        p[1] - 0.1 - t * drop,
        p[2] - oz + dx * e * (0.5 + t * t * 1.1),
      ]);
      m.tube(path, (t) => r * (1 - t * 0.5), 6, { along: 0.6 });
      for (let i = first; i < m.count; i++) {
        m.data[i * 4] = k * (flat / n) + 1;
        m.data[i * 4 + 1] = r;
      }
    }
    for (let k = 0; k < n; k++) {
      const p = this.points[k],
        q = this.points[k + 1],
        l = Math.hypot(q[0] - p[0], q[2] - p[2]);
      this.boxes.push({
        x: (p[0] + q[0]) / 2,
        z: (p[2] + q[2]) / 2,
        yaw: Math.atan2(-(q[2] - p[2]), q[0] - p[0]),
        hx: l / 2 + 0.12,
        hz: 0.85,
        y0: Math.min(p[1], q[1]) - 0.35,
        y1: (p[1] + q[1]) / 2,
      });
    }
    this.look = rootSurface(looks, this.grow);
    this.mesh = new Mesh(m.geometry(), this.look.look);
    this.mesh.userData.caster = this.look.caster;
    this.mesh.layers.enable(1);
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    const garden: { kind: "fern" | "flowers" | "bluebells"; at: number[] }[] = [];
    for (let k = 0; k < n * 1.5; k++) {
      const i = Math.floor(random() * n),
        p = this.points[i],
        e = random() < 0.5 ? -1 : 1,
        w = 0.62 + random() * 0.3;
      garden.push({
        kind: random() < 0.42 ? "fern" : random() < 0.6 ? "flowers" : "bluebells",
        at: [
          p[0] - dz * e * w,
          p[1] - 0.05,
          p[2] + dx * e * w,
          0.3 + random() * 0.45,
          random() * 6.28,
          random(),
          0,
          grown ? 0 : time + this.after(i * 0.7) + 0.4 + random(),
        ],
      });
    }
    flora.extras.set(this.key, garden);
    flora.fresh();
    this.grow.value = grown ? flat + 9 : 0;
  }
  private after(d: number) {
    return d / 17;
  }
  shift(ox: number, oz: number) {
    this.mesh.position.set(this.span.a[0] - ox, 0, this.span.a[2] - oz);
  }
  update(dt: number) {
    if (this.grow.value < this.length + 9)
      this.grow.value = Math.min(
        this.length + 9,
        this.grow.value + dt * mix(17, 6, smooth(this.length - 2, this.length + 4, this.grow.value)),
      );
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.look.look.dispose();
    this.look.caster.dispose();
    this.flora.extras.delete(this.key);
  }
}
