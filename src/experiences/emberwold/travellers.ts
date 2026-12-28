import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type Scene,
} from "three";
import { Builder, everywhere } from "./build";
import { tintOf, type Company, type Other } from "./company";
import { strangers, type FireShow } from "./fire";
import { clamp, smooth } from "./noise";
import type { Fire } from "./places";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { bits, flames } from "./wire";

const most = 32;
// About as many sparks as one walking traveller keeps alight. When more people
// are near than there are sparks for, everybody throws fewer.
const keeps = 150;
const sparkling = 48; // metres
const magic = new Color(0.36, 1, 0.72);
const colours = flames.map((_, i) => new Color(tintOf(i)));

// Where somebody's torch burns, from where they stand and look.
export function torchOf(o: { x: number; y: number; z: number; yaw: number }, low = false) {
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  return [o.x - s * 0.4 - c * 0.34, o.y + (low ? 0.62 : 1.5), o.z - c * 0.4 + s * 0.34] as const;
}

// Other people are only ever seen by their light: a torch carried through the
// dark, a few embers where they are standing, and footprints that glow and go.
export class Travellers {
  private readonly look: Surface;
  private readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly place: InstancedBufferAttribute;
  private readonly walked = new Map<number, { far: number; side: number; struck: boolean }>();

  constructor(
    private readonly scene: Scene,
    shared: Uniforms,
  ) {
    const b = new Builder();
    b.tube(
      [
        [0.07, -0.86, 0.05],
        [0.04, -0.45, 0.025],
        [0, -0.09, 0],
      ],
      (t) => 0.021 + t * 0.012,
      9,
      { around: 1, along: 1.4 },
    );
    // The head is wrapped in cloth and pitch, turn over turn.
    b.tube(
      Array.from({ length: 22 }, (_, i) => [0, -0.15 + i * 0.0095, 0] as [number, number, number]),
      (t, a) =>
        (0.034 + 0.026 * Math.sin(Math.min(1, t * 1.25) * 2.4) + 0.006 * Math.sin(t * 38 + a)) *
        (t > 0.97 ? 0.2 : 1),
      12,
      { data: [1, 0, 0, 0], around: 2, along: 6 },
    );
    const g = new InstancedBufferGeometry(),
      flat = b.geometry();
    for (const [name, attribute] of Object.entries(flat.attributes)) g.setAttribute(name, attribute);
    g.setIndex(flat.index);
    this.place = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute("aPlace", this.place);
    g.boundingSphere = everywhere;
    g.instanceCount = 0;
    this.look = surface(
      shared,
      /* glsl */ `
attribute vec4 aPlace;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
void main() {
  float c = cos(aPlace.w), s = sin(aPlace.w);
  mat3 turn = mat3(c, 0., -s, 0., 1., 0., s, 0., c);
  vec4 w = vec4(turn * position + aPlace.xyz, 1.);
  vP = w.xyz; vN = turn * normal; vUv = uv; vData = vec4(data.x, position.y, 0., 0.);
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  vec3 wood = skin(vUv, BARK).rgb;
  vec3 col = mix(wood * vec3(.75, .6, .48), wood * vec3(.42, .34, .26) + vec3(.008, .005, .003), vData.x);
  Skin s = Skin(col, .86, 0., 1., 0., 0., .05);
  vec3 lit = shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
  // Its own fire lights the wood from above.
  float glow = smoothstep(-.42, .04, vData.y);
  return lit + (col + .02) * vec3(1., .5, .2) * glow * glow * mix(3.4, 1.5, vData.x);
}
#endif`,
    );
    this.mesh = new Mesh(g, this.look.look);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  // Add everybody's fire to what is about to be drawn.
  update(
    dt: number,
    time: number,
    company: Company | null,
    eye: { x: number; y: number; z: number },
    night: number,
    ox: number,
    oz: number,
    show: FireShow,
    fires: (Fire & { d: number })[],
    glints: Parameters<FireShow["update"]>[5],
  ) {
    const near = [...(company?.others.values() ?? [])]
      .map((o) => ({ o, d: Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z) }))
      .sort((a, b) => a.d - b.d);
    const close = near.filter(({ d }) => d < sparkling).length,
      thin = Math.min(1, strangers / keeps / Math.max(1, close));
    let n = 0;
    for (const { o, d } of near) {
      const tint = colours[o.flame],
        out = !!(o.state & bits.out),
        [x, y, z] = torchOf(o, !!(o.state & bits.swim)),
        flicker = 0.88 + 0.12 * Math.sin(time * 11 + o.id * 2.7) * Math.sin(time * 7.3 + o.id),
        level = o.lit * (out ? 0.16 : 1) * flicker;
      const bob = Math.sin(time * 7.5 + o.id) * 0.02 * Math.min(1, o.speed / 3);
      if (d < 130) {
        if (n < most && o.lit > 0.4) this.place.setXYZW(n++, x - ox, y + bob, z - oz, o.yaw);
        fires.push({
          x,
          y: y + bob - 0.02,
          z,
          size: 0.62,
          level,
          d,
          tint,
          dye: o.flame + 1,
          seed: (o.id * 0.6180339887) % 1,
        });
      }
      // From far away a torch is a small point that never quite holds still.
      glints.push({
        x,
        y: y + 0.12,
        z,
        size: 0.34,
        colour: tint,
        level: level * (0.32 + 0.68 * night) * (0.35 + 0.65 * smooth(6, 60, d)) * 1.15,
      });
      if (out && d < 500)
        glints.push({ x: o.fx, y: o.fy, z: o.fz, size: 0.6, colour: magic, level: 0.95 * o.lit });
      if (dt) this.trace(o, d, dt, tint, out, show, thin);
    }
    for (const id of this.walked.keys()) if (!company?.others.has(id)) this.walked.delete(id);
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.place.needsUpdate = true;
  }
  private trace(
    o: Other,
    d: number,
    dt: number,
    tint: Color,
    out: boolean,
    show: FireShow,
    thin: number,
  ) {
    let w = this.walked.get(o.id);
    if (!w) this.walked.set(o.id, (w = { far: 0, side: 1, struck: false }));
    if (o.from) {
      show.burst(o.from[0], o.from[1] + 1.2, o.from[2], 40 * thin, 2.2, magic, 5, true);
      show.burst(o.x, o.y + 1.2, o.z, 50 * thin, 2.4, tint, 5, true);
    }
    const struck = !!(o.state & bits.strike);
    if (struck && !w.struck && d < 60) show.burst(o.x, o.y + 1.1, o.z, 16 * thin, 2.4, tint, 6, true);
    w.struck = struck;
    const some = (rate: number) => Math.random() < rate * thin * dt;
    if (out && d < 160 && some(26)) {
      const j = () => (Math.random() - 0.5) * 0.3;
      show.spark(o.fx + j(), o.fy + j(), o.fz + j(), j(), 0.2, j(), 1.4, 0.017, magic, 3.4, 1, true);
    }
    if (d > sparkling || o.state & bits.swim) return;
    if (some(34 * clamp(1.4 - d / 40))) {
      const a = Math.random() * 6.283,
        r = 0.08 + Math.random() * 0.17;
      show.spark(
        o.x + Math.cos(a) * r,
        o.y + 0.25 + Math.random() * 1.15,
        o.z + Math.sin(a) * r,
        0,
        0.05,
        0,
        1.5 + Math.random(),
        0.01 + Math.random() * 0.012,
        tint,
        3.6,
        0.3,
        true,
      );
    }
    w.far += o.speed * dt;
    if (w.far < 0.82) return;
    w.far = 0;
    w.side = -w.side;
    const c = Math.cos(o.yaw) * 0.13 * w.side,
      s = -Math.sin(o.yaw) * 0.13 * w.side;
    for (let k = 0; k < 4; k++) {
      if (Math.random() > thin) continue;
      show.spark(
        o.x + c - Math.sin(o.yaw) * (k * 0.06 - 0.1),
        o.y + 0.045,
        o.z + s - Math.cos(o.yaw) * (k * 0.06 - 0.1),
        0,
        0,
        0,
        2.6 + Math.random() * 1.4,
        0.03,
        tint,
        3,
        0,
        true,
      );
    }
  }
  dispose() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.look.look.dispose();
    this.look.caster.dispose();
  }
}
