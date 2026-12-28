import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  FloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NearestFilter,
  RGBAFormat,
  ShaderMaterial,
  type Scene,
  type Vector4,
} from "three";
import { Builder, everywhere } from "./build";
import { tintOf, type Company, type Other } from "./company";
import { strangers, type FireShow } from "./fire";
import { common } from "./glsl";
import { clamp, smooth } from "./noise";
import type { Fire } from "./places";
import { surface, type Surface, type Uniforms } from "./surfaces";
import { bits, flames } from "./wire";

const most = 32;
const tier2Max = 1024;
const horizonMax = 256;
// About as many sparks as one walking traveller keeps alight. When more people
// are near than there are sparks for, everybody throws fewer.
const keeps = 150;
const sparkling = 48; // metres
const magic = new Color(0.36, 1, 0.72);
const pale = new Color(0.88, 0.92, 1);
const colours = flames.map((_, i) => new Color(tintOf(i)));
const echoColours = colours.map((c) => c.clone().lerp(pale, 0.52));

// Where somebody's torch burns, from where they stand and look.
export function torchOf(o: { x: number; y: number; z: number; yaw: number }, low = false) {
  const s = Math.sin(o.yaw),
    c = Math.cos(o.yaw);
  return [o.x - s * 0.4 - c * 0.34, o.y + (low ? 0.62 : 1.5), o.z - c * 0.4 + s * 0.34] as const;
}

const paletteGlsl = `
vec3 flamePalette(int idx) {
${colours.map((c, i) => `  if (idx == ${i}) return vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)});`).join("\n")}
  return vec3(1., .62, .22);
}
`;

const depthGlsl = /* glsl */ `
uniform sampler2D tDepth; uniform vec2 uPixels;
float visible(float depth, float soft) {
  float z = texture2D(tDepth, gl_FragCoord.xy / uPixels).r;
  float n = .14, f = 5200.;
  float there = n * f / (f - z * (f - n));
  return clamp((there - depth) / soft, 0., 1.);
}
`;

// 3-Tier GPU Crowd LOD renderer:
//   Tier 1 (nearest 32, <130 m): instanced torch meshes, dynamic flames, sparks, footprints.
//   Tier 2 (up to 1,024, 110–1,350 m): 1 GPU instanced draw evaluating Wire v2 arc knots in the vertex shader.
//   Tier 3 (10,000+ horizon): 256 GPU-synthesized rising embers sampled from the 32x32 ember field.
export class Travellers {
  private readonly look: Surface;
  private readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly place: InstancedBufferAttribute;
  private readonly crowdData = new Float32Array(tier2Max * 2 * 4);
  private readonly crowdTex: DataTexture;
  private readonly crowdMesh: Mesh<InstancedBufferGeometry>;
  private readonly crowdMat: ShaderMaterial;
  private readonly horizonMesh: Mesh<InstancedBufferGeometry>;
  private readonly horizonMat: ShaderMaterial;
  private readonly walked = new Map<number, { far: number; side: number; struck: boolean }>();
  private readonly slotStamp = new Int32Array(tier2Max).fill(-1);
  private readonly slotAlive = new Uint8Array(tier2Max);
  private lastOx = 1e9;
  private lastOz = 1e9;

  constructor(
    private readonly scene: Scene,
    private readonly over: Scene,
    shared: Uniforms,
    fireUniforms: Uniforms,
    emberTex: DataTexture,
    emberOrigin: Vector4,
  ) {
    // ---- Tier 1: close instanced wooden torches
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
  float glow = smoothstep(-.42, .04, vData.y);
  return lit + (col + .02) * vec3(1., .5, .2) * glow * glow * mix(3.4, 1.5, vData.x);
}
#endif`,
    );
    this.mesh = new Mesh(g, this.look.look);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);

    // ---- Tier 2: 1,024 GPU-evaluated distant travellers (1 instanced draw call)
    this.crowdTex = new DataTexture(this.crowdData, tier2Max, 2, RGBAFormat, FloatType);
    this.crowdTex.minFilter = NearestFilter;
    this.crowdTex.magFilter = NearestFilter;
    this.crowdTex.needsUpdate = true;

    const cg = new InstancedBufferGeometry();
    cg.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    cg.setIndex([0, 1, 2, 0, 2, 3]);
    const slots = new Float32Array(tier2Max);
    for (let i = 0; i < tier2Max; i++) slots[i] = i;
    cg.setAttribute("aSlot", new InstancedBufferAttribute(slots, 1));
    cg.boundingSphere = everywhere;
    cg.instanceCount = 0;

    this.crowdMat = new ShaderMaterial({
      uniforms: {
        ...fireUniforms,
        tCrowd: { value: this.crowdTex },
        uCrowdNow: { value: 0 },
      },
      vertexShader:
        common +
        paletteGlsl +
        /* glsl */ `
uniform sampler2D tCrowd;
uniform float uCrowdNow;
attribute float aSlot;
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  int slot = int(aSlot + .5);
  vec4 r0 = texelFetch(tCrowd, ivec2(slot, 0), 0);
  vec4 r1 = texelFetch(tCrowd, ivec2(slot, 1), 0);
  float lit = fract(r1.w);
  int meta = int(floor(r1.w));
  bool isEcho = meta >= 8;
  int flameIdx = meta - (isEcho ? 8 : 0);
  if (lit < .015) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  // Evaluate Wire v2 arc prediction right in the vertex shader.
  float dt = clamp(uCrowdNow - r0.w, 0., 1.5);
  float w = r1.z;
  float a = w * dt;
  float along = abs(a) < 1e-4 ? dt * (1. - a * a / 6.) : sin(a) / w;
  float aside = abs(a) < 1e-4 ? dt * a * .5 : (1. - cos(a)) / w;
  float vx = -sin(r1.y) * r1.x;
  float vz = -cos(r1.y) * r1.x;
  vec3 wp = vec3(r0.x + vx * along + vz * aside, r0.y + 1.58, r0.z + vz * along - vx * aside);
  float dist = length(wp - uEye);
  // Smooth 20 m crossfade out of Tier 1 (110 -> 130 m) and out at horizon.
  float tierFade = isEcho ? smoothstep(3., 12., dist) : smoothstep(108., 130., dist);
  float farFade = 1. - smoothstep(1220., 1380., dist);
  float flick = .86 + .14 * sin(uTime * 10.5 + aSlot * 2.7) * sin(uTime * 6.9 + aSlot);
  float level = lit * tierFade * farFade * flick * (.38 + .65 * uNight) * (isEcho ? .62 : 1.15);
  if (level < .01) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  vec4 v = viewMatrix * vec4(wp, 1.);
  vD = -v.z;
  // Cap screen-space size so 1,000 overlapping glows never crush mobile fill-rate.
  float size = min(.38 * max(1., vD * .026), max(1.2, vD * .024));
  v.xy += position.xy * size;
  vUv = position.xy;
  vec3 tint = flamePalette(flameIdx);
  if (isEcho) tint = mix(tint, vec3(.88, .93, 1.), .55);
  vCol = vec4(tint, level);
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader:
        common +
        depthGlsl +
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  float r = length(vUv);
  if (r > 1. || vCol.a < .01) discard;
  float c = exp(-r * 8.5) * .52 + exp(-r * 32.) * 2.3
    + exp(-abs(vUv.x) * 56. - abs(vUv.y) * 7.) * .15
    + exp(-abs(vUv.y) * 56. - abs(vUv.x) * 9.) * .09;
  gl_FragColor = vec4(vCol.rgb * c * (1. - r) * vCol.a * visible(vD, 2.5), 1.);
}`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.crowdMesh = new Mesh(cg, this.crowdMat);
    this.crowdMesh.frustumCulled = false;
    this.crowdMesh.renderOrder = 1;
    this.crowdMesh.visible = false;
    over.add(this.crowdMesh);

    // ---- Tier 3: 256 GPU-synthesized rising embers from the 32x32 crowd field
    const hg = new InstancedBufferGeometry();
    hg.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    hg.setIndex([0, 1, 2, 0, 2, 3]);
    const seeds = new Float32Array(horizonMax);
    for (let i = 0; i < horizonMax; i++) seeds[i] = i;
    hg.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 1));
    hg.boundingSphere = everywhere;
    hg.instanceCount = horizonMax;

    this.horizonMat = new ShaderMaterial({
      uniforms: {
        ...fireUniforms,
        tEmber: { value: emberTex },
        uFieldOrigin: { value: emberOrigin },
      },
      vertexShader:
        common +
        /* glsl */ `
uniform sampler2D tEmber;
uniform vec4 uFieldOrigin;
attribute float aSeed;
varying vec2 vUv; varying float vD; varying vec4 vCol;
float h11(float p) { return fract(sin(p * 127.1 + 311.7) * 43758.5453); }
void main() {
  if (uFieldOrigin.w < .5) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  float life = fract(uTime * (.09 + h11(aSeed + 3.) * .08) + h11(aSeed + 7.));
  float cycle = floor(uTime * (.09 + h11(aSeed + 3.) * .08) + h11(aSeed + 7.));
  float pick = aSeed * 19.37 + cycle * 7.13;
  // Probe a deterministic cell in the 32x32 ember field.
  vec2 cell = floor(vec2(h11(pick), h11(pick + 11.3)) * 32.);
  vec4 ef = texelFetch(tEmber, ivec2(cell), 0);
  if (ef.a < .04 || h11(pick + 29.1) > min(1., ef.a * 1.8)) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  float cellSize = uFieldOrigin.z / 32.;
  vec2 jitter = vec2(h11(pick + 41.7), h11(pick + 59.9));
  vec3 wp = vec3(
    uFieldOrigin.x + (cell.x + jitter.x) * cellSize + uWind.x * life * 18.,
    18. + h11(pick + 73.1) * 42. + life * (45. + ef.a * 55.),
    uFieldOrigin.y + (cell.y + jitter.y) * cellSize + uWind.y * life * 18.
  );
  float dist = length(wp - uEye);
  if (dist < 140. || dist > 2600.) {
    gl_Position = vec4(2., 2., 2., 1.);
    vUv = vec2(0.); vD = 1.; vCol = vec4(0.);
    return;
  }
  vec4 v = viewMatrix * vec4(wp, 1.);
  vD = -v.z;
  float env = smoothstep(0., .18, life) * (1. - smoothstep(.65, 1., life));
  float size = min(max(.65, vD * .0055), 8.);
  v.xy += position.xy * size;
  vUv = position.xy;
  vCol = vec4(ef.rgb * 3.0, env * (.42 + .95 * uNight) * (.48 + .52 * ef.a));
  gl_Position = projectionMatrix * v;
}`,
      fragmentShader:
        common +
        depthGlsl +
        /* glsl */ `
varying vec2 vUv; varying float vD; varying vec4 vCol;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1. || vCol.a < .01) discard;
  float c = exp(-r * 5.5) * (1. - r) + .6 * smoothstep(.18, 0., r);
  gl_FragColor = vec4(vCol.rgb * c * vCol.a * visible(vD, 4.), 1.);
}`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.horizonMesh = new Mesh(hg, this.horizonMat);
    this.horizonMesh.frustumCulled = false;
    this.horizonMesh.renderOrder = 1;
    this.horizonMesh.visible = false;
    over.add(this.horizonMesh);
  }

  // Add everybody's fire to what is about to be drawn across all 3 LOD tiers.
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
    emberFieldActive = false,
  ) {
    const nowSec = performance.now() / 1000;
    const originShifted = ox !== this.lastOx || oz !== this.lastOz;
    if (originShifted) {
      this.lastOx = ox;
      this.lastOz = oz;
    }

    const others = company?.others;
    const near: { o: Other; d: number }[] = [];
    let maxSlot = -1;
    let dirtyTex = false;

    this.slotAlive.fill(0);

    if (others) {
      for (const o of others.values()) {
        const d = Math.hypot(o.x - eye.x, o.y - eye.y, o.z - eye.z);
        if (d < 140) near.push({ o, d });
        const slot = o.id & 1023;
        this.slotAlive[slot] = 1;
        if (slot > maxSlot) maxSlot = slot;
        // Write Tier 2 GPU texel only when a knot changed, lit changed meaningfully, or origin shifted.
        const stamp = o.version * 32 + Math.round(o.lit * 20) + (o.echo ? 1 : 0);
        if (originShifted || this.slotStamp[slot] !== stamp) {
          this.slotStamp[slot] = stamp;
          const last = o.knots[o.knots.length - 1];
          const k = last?.knot;
          const r0 = slot * 4;
          const r1 = (tier2Max + slot) * 4;
          const baseX = k ? k.x : o.x;
          const baseZ = k ? k.z : o.z;
          this.crowdData[r0] = baseX - ox;
          this.crowdData[r0 + 1] = o.y;
          this.crowdData[r0 + 2] = baseZ - oz;
          this.crowdData[r0 + 3] = last ? (last.when + o.delay) / 1000 : nowSec;
          this.crowdData[r1] = k ? k.speed : 0;
          this.crowdData[r1 + 1] = k ? k.heading : o.yaw;
          this.crowdData[r1 + 2] = k ? k.turn : 0;
          const meta = (o.flame % flames.length) + (o.echo ? 8 : 0);
          this.crowdData[r1 + 3] = meta + clamp(o.lit, 0, 0.99);
          dirtyTex = true;
        }
        // Magic flames in flight within 500 m still draw crisp cyan glints.
        if (!o.echo && o.state & bits.out && d < 500)
          glints.push({ x: o.fx, y: o.fy, z: o.fz, size: 0.6, colour: magic, level: 0.95 * o.lit });
      }
    }

    // Zero out departed Tier 2 slots.
    for (let s = 0; s < tier2Max; s++) {
      if (!this.slotAlive[s] && this.slotStamp[s] !== -1) {
        this.slotStamp[s] = -1;
        this.crowdData[(tier2Max + s) * 4 + 3] = 0;
        dirtyTex = true;
      }
    }

    if (dirtyTex) this.crowdTex.needsUpdate = true;
    this.crowdMat.uniforms.uCrowdNow.value = nowSec;
    this.crowdMesh.geometry.instanceCount = maxSlot + 1;
    this.crowdMesh.visible = maxSlot >= 0;
    this.horizonMesh.visible = emberFieldActive;

    // ---- Tier 1: nearest 32 full torches, flames, sparks, footprints
    near.sort((a, b) => a.d - b.d);
    const close = near.filter(({ o, d }) => !o.echo && d < sparkling).length,
      thin = Math.min(1, strangers / keeps / Math.max(1, close));
    let n = 0;
    for (const { o, d } of near) {
      const tint = o.echo ? echoColours[o.flame % echoColours.length] : colours[o.flame % colours.length],
        out = !o.echo && !!(o.state & bits.out),
        [x, y, z] = torchOf(o, !!(o.state & bits.swim)),
        flicker = 0.88 + 0.12 * Math.sin(time * 11 + o.id * 2.7) * Math.sin(time * 7.3 + o.id),
        // Crossfade smoothly out over 110..130 m as Tier 2 takes over.
        tier1Fade = 1 - smooth(110, 130, d),
        level = o.lit * (out ? 0.16 : 1) * flicker * (o.echo ? 0.55 : 1) * tier1Fade;
      const bob = Math.sin(time * 7.5 + o.id) * 0.02 * Math.min(1, o.speed / 3);
      if (d < 130 && !o.echo) {
        if (n < most && o.lit > 0.4 && tier1Fade > 0.15) this.place.setXYZW(n++, x - ox, y + bob, z - oz, o.yaw);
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
      if (d < 128) {
        glints.push({
          x,
          y: y + 0.12,
          z,
          size: o.echo ? 0.28 : 0.34,
          colour: tint,
          level: level * (0.32 + 0.68 * night) * (0.35 + 0.65 * smooth(6, 60, d)) * 1.15,
        });
      }
      if (dt && !o.echo) this.trace(o, d, dt, tint, out, show, thin);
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
    this.over.remove(this.crowdMesh);
    this.crowdMesh.geometry.dispose();
    this.crowdMat.dispose();
    this.crowdTex.dispose();
    this.over.remove(this.horizonMesh);
    this.horizonMesh.geometry.dispose();
    this.horizonMat.dispose();
  }
}
