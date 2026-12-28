import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  type Scene,
} from "three";
import { everywhere } from "./build";
import type { FireShow } from "./fire";
import type { Flora } from "./flora";
import type { V } from "./masonry";
import { clamp } from "./noise";
import type { Fire } from "./places";

export type SpellId = 0 | 1 | 2 | 3 | 4;

export interface SpellMeta {
  id: SpellId;
  key: string;
  name: string;
  hint: string;
  cooldown: number;
}

export const spellBook: readonly SpellMeta[] = [
  { id: 0, key: "1", name: "Ember Flight", hint: "Send flame anywhere (even skyward), cast again to ride", cooldown: 0 },
  { id: 1, key: "2", name: "Gale Ascent", hint: "Soar freely through the sky (Space climbs, Shift boosts)", cooldown: 1.2 },
  { id: 2, key: "3", name: "Sunblade Cleave", hint: "Blazing solar arc that fells trees and cleaves shadow", cooldown: 1.4 },
  { id: 3, key: "4", name: "Starfall Nova", hint: "Radiant pillar & shockwave that strips darkness", cooldown: 4.5 },
  { id: 4, key: "5", name: "Sanctuary Beam", hint: "Focused beam of light to expose monsters & seal doors", cooldown: 2.2 },
];

const solarGold = new Color(1, 0.72, 0.24);
const solarCrimson = new Color(1, 0.34, 0.14);
const starViolet = new Color(0.76, 0.62, 1);
const galeMint = new Color(0.42, 1, 0.76);
const leafEmber = new Color(0.95, 0.78, 0.34);

interface SlashWave {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  dz: number;
  yaw: number;
  pitch: number;
  tilt: number;
  age: number;
  life: number;
  speed: number;
  radius: number;
}

interface NovaPulse {
  x: number;
  y: number;
  z: number;
  age: number;
  life: number;
  radius: number;
}

interface BeamState {
  active: number;
  duration: number;
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  length: number;
}

function buildCrescent(): BufferGeometry {
  const segs = 22,
    positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs,
      a = (u - 0.5) * Math.PI * 0.92;
    const taper = Math.sin(u * Math.PI);
    const outerR = 2.6,
      innerR = 2.6 - 0.95 * Math.pow(taper, 0.65);
    const ox = Math.sin(a) * outerR,
      oz = -Math.cos(a) * outerR + outerR * 0.45;
    const ix = Math.sin(a) * innerR,
      iz = -Math.cos(a) * innerR + outerR * 0.45;
    positions.push(ox, 0, oz, ix, 0, iz);
    uvs.push(u, 1, u, 0);
  }
  for (let i = 0; i < segs; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  g.boundingSphere = everywhere;
  return g;
}

function buildRing(): BufferGeometry {
  const segs = 40,
    positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs,
      a = u * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    positions.push(c * 1.0, 0.25, s * 1.0, c * 0.72, 0.05, s * 0.72);
    uvs.push(u, 1, u, 0);
  }
  for (let i = 0; i < segs; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  g.boundingSphere = everywhere;
  return g;
}

function buildCylinder(segs = 12): BufferGeometry {
  const positions: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const u = i / segs,
      a = u * Math.PI * 2,
      c = Math.cos(a),
      s = Math.sin(a);
    positions.push(c, 0, s, c, 1, s);
    uvs.push(u, 0, u, 1);
  }
  for (let i = 0; i < segs; i++) {
    const k = i * 2;
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  g.boundingSphere = everywhere;
  return g;
}

// Manages the flashy 5-spell arsenal: Sunblade Cleave (fells trees & cuts monsters),
// Starfall Nova (radiant pillar & dome), Sanctuary Beam (light tether), and Gale Ascent ribbons.
export class Spells {
  selected: SpellId = 0;
  readonly cooldowns = [0, 0, 0, 0, 0];
  private wave: SlashWave | null = null;
  private nova: NovaPulse | null = null;
  private readonly beam: BeamState = { active: 0, duration: 1.8, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1, length: 24 };
  private readonly slashMesh: Mesh;
  private readonly slashMat: ShaderMaterial;
  private readonly ringMesh: Mesh;
  private readonly ringMat: ShaderMaterial;
  private readonly pillarMesh: Mesh;
  private readonly pillarMat: ShaderMaterial;
  private readonly beamMesh: Mesh;
  private readonly beamMat: ShaderMaterial;
  private slashFlip = 1;

  constructor(private readonly scene: Scene) {
    this.slashMat = new ShaderMaterial({
      uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
uniform float uAlpha; uniform float uTime; varying vec2 vUv;
void main() {
  float edge = sin(vUv.x * 3.14159);
  float core = pow(vUv.y, 1.8) * edge;
  float flicker = .86 + .14 * sin(vUv.x * 32. - uTime * 28.);
  vec3 col = mix(vec3(1., .32, .08), vec3(1., .92, .65), pow(vUv.y, 2.2)) * (2.6 * flicker);
  gl_FragColor = vec4(col, core * uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.slashMesh = new Mesh(buildCrescent(), this.slashMat);
    this.slashMesh.frustumCulled = false;
    this.slashMesh.visible = false;
    scene.add(this.slashMesh);

    this.ringMat = new ShaderMaterial({
      uniforms: { uAlpha: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
uniform float uAlpha; varying vec2 vUv;
void main() {
  float band = sin(vUv.y * 3.14159);
  vec3 col = mix(vec3(.72, .56, 1.), vec3(1., .86, .48), vUv.y) * 2.4;
  gl_FragColor = vec4(col, band * uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.ringMesh = new Mesh(buildRing(), this.ringMat);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.visible = false;
    scene.add(this.ringMesh);

    this.pillarMat = new ShaderMaterial({
      uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
uniform float uAlpha; uniform float uTime; varying vec2 vUv;
void main() {
  float fade = (1. - vUv.y) * smoothstep(0., .08, vUv.y);
  float streak = .72 + .28 * sin(vUv.x * 37.7 + uTime * 10.);
  vec3 col = mix(vec3(1., .76, .3), vec3(.82, .72, 1.), vUv.y) * 2.2 * streak;
  gl_FragColor = vec4(col, fade * uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.pillarMesh = new Mesh(buildCylinder(18), this.pillarMat);
    this.pillarMesh.frustumCulled = false;
    this.pillarMesh.visible = false;
    scene.add(this.pillarMesh);

    this.beamMat = new ShaderMaterial({
      uniforms: { uAlpha: { value: 0 }, uTime: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
uniform float uAlpha; uniform float uTime; varying vec2 vUv;
void main() {
  float taper = smoothstep(0., .06, vUv.y) * (1. - smoothstep(.85, 1., vUv.y));
  float pulse = .82 + .18 * sin(vUv.y * 40. - uTime * 26.);
  vec3 col = mix(vec3(.45, 1., .78), vec3(1., .92, .62), pulse) * 2.5;
  gl_FragColor = vec4(col, taper * uAlpha);
}`,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    this.beamMesh = new Mesh(buildCylinder(10), this.beamMat);
    this.beamMesh.frustumCulled = false;
    this.beamMesh.visible = false;
    scene.add(this.beamMesh);
  }

  select(id: SpellId) {
    this.selected = id;
  }

  get beamActive() {
    return this.beam.active > 0;
  }

  ready(id: SpellId) {
    return this.cooldowns[id] <= 0.01;
  }

  // Launch a sweeping blazing crescent that chops trees & cleaves shadow monsters.
  castSunblade(origin: V, dir: V, yaw: number, pitch: number, power: number, fires: FireShow) {
    if (!this.ready(2)) return false;
    this.cooldowns[2] = Math.max(0.85, spellBook[2].cooldown - power * 0.06);
    this.slashFlip = -this.slashFlip;
    this.wave = {
      x: origin[0] + dir[0] * 1.4,
      y: origin[1] + dir[1] * 1.4 - 0.15,
      z: origin[2] + dir[2] * 1.4,
      dx: dir[0],
      dy: dir[1],
      dz: dir[2],
      yaw,
      pitch,
      tilt: this.slashFlip * 0.28,
      age: 0,
      life: 0.62 + power * 0.04,
      speed: 32,
      radius: 3.1 + power * 0.25,
    };
    fires.burst(this.wave.x, this.wave.y, this.wave.z, 34, 3.2, solarGold, 7);
    return true;
  }

  // Call down a blinding radiant pillar & shockwave around the player.
  castNova(at: V, power: number, fires: FireShow) {
    if (!this.ready(3)) return false;
    this.cooldowns[3] = Math.max(2.6, spellBook[3].cooldown - power * 0.2);
    const radius = 18 + power * 2.5;
    this.nova = { x: at[0], y: at[1], z: at[2], age: 0, life: 1.35, radius };
    fires.burst(at[0], at[1] + 1.2, at[2], 95, 5.4, solarGold, 8);
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2,
        spd = 5 + Math.random() * 14;
      fires.spark(
        at[0] + Math.cos(a) * 0.8,
        at[1] + 0.6 + Math.random() * 2.5,
        at[2] + Math.sin(a) * 0.8,
        Math.cos(a) * spd,
        2 + Math.random() * 11,
        Math.sin(a) * spd,
        1.1 + Math.random() * 1.1,
        0.04 + Math.random() * 0.05,
        i % 3 === 0 ? starViolet : solarGold,
        8,
        0.35,
      );
    }
    return true;
  }

  // Channel a focused Sanctuary Beam forward for 1.8s (exposes shadows & seals Rift Doors).
  castBeam(origin: V, dir: V, power: number, fires: FireShow) {
    if (!this.ready(4)) return false;
    this.cooldowns[4] = Math.max(1.4, spellBook[4].cooldown - power * 0.08);
    this.beam.duration = 1.8 + power * 0.12;
    this.beam.active = this.beam.duration;
    this.beam.ox = origin[0];
    this.beam.oy = origin[1];
    this.beam.oz = origin[2];
    this.beam.dx = dir[0];
    this.beam.dy = dir[1];
    this.beam.dz = dir[2];
    this.beam.length = 24 + power * 2;
    fires.burst(origin[0], origin[1], origin[2], 22, 2.0, galeMint, 6);
    return true;
  }

  // Burst upward embers when activating Gale Ascent flight.
  burstGale(x: number, y: number, z: number, fires: FireShow) {
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2,
        r = 0.6 + Math.random() * 1.3;
      fires.spark(
        x + Math.cos(a) * r,
        y + 0.2 + Math.random() * 1.2,
        z + Math.sin(a) * r,
        Math.cos(a + 1.2) * 3.5,
        3.5 + Math.random() * 6,
        Math.sin(a + 1.2) * 3.5,
        1.0 + Math.random() * 0.9,
        0.03 + Math.random() * 0.03,
        i % 2 === 0 ? galeMint : solarGold,
        6,
        0.3,
      );
    }
  }

  update(
    dt: number,
    age: number,
    ox: number,
    oz: number,
    head: V,
    dir: V,
    player: { x: number; y: number; z: number; flying: boolean; gliding: boolean },
    flora: Flora,
    fires: FireShow,
    lamps: (Fire & { d: number })[],
    onTreeFelled?: (count: number) => void,
    onBeamTick?: (origin: V, dir: V, length: number, dt: number) => void,
    onWaveTick?: (at: V, radius: number) => void,
  ) {
    for (let i = 0; i < this.cooldowns.length; i++) this.cooldowns[i] = Math.max(0, this.cooldowns[i] - dt);

    // ---- Gale Ascent & ember-wing glide ribbons
    if (dt > 0 && (player.flying || player.gliding)) {
      const rate = player.flying ? 32 : 16;
      const n = rate * dt;
      for (let k = Math.random() < n % 1 ? Math.ceil(n) : Math.floor(n); k > 0; k--) {
        const a = age * 7 + k * 2.4,
          r = player.flying ? 0.95 : 0.7;
        fires.spark(
          player.x + Math.cos(a) * r,
          player.y + 0.35 + Math.random() * 0.5,
          player.z + Math.sin(a) * r,
          (Math.random() - 0.5) * 1.2,
          player.flying ? -1.4 : -0.4,
          (Math.random() - 0.5) * 1.2,
          0.7 + Math.random() * 0.7,
          0.025 + Math.random() * 0.02,
          player.flying ? galeMint : solarGold,
          5.5,
          0.25,
        );
      }
    }

    // ---- Active Sunblade Cleave crescent wave
    const w = this.wave;
    if (w) {
      w.age += dt;
      if (w.age >= w.life) {
        this.wave = null;
        this.slashMesh.visible = false;
      } else {
        w.x += w.dx * w.speed * dt;
        w.y += w.dy * w.speed * dt;
        w.z += w.dz * w.speed * dt;
        const u = w.age / w.life,
          scale = 0.85 + u * 1.65;
        this.slashMesh.visible = true;
        this.slashMesh.position.set(w.x - ox, w.y, w.z - oz);
        this.slashMesh.rotation.set(w.pitch, w.yaw, w.tilt, "YXZ");
        this.slashMesh.scale.set(scale, 1, scale);
        this.slashMat.uniforms.uAlpha.value = (1 - u * u) * 0.95;
        this.slashMat.uniforms.uTime.value = age;
        lamps.push({ x: w.x, y: w.y, z: w.z, size: 1.15, level: 1.2 * (1 - u), d: 8, tint: solarGold });

        // Trail sparks behind the solar arc
        for (let k = 0; k < 4; k++) {
          fires.spark(
            w.x + (Math.random() - 0.5) * 2.8,
            w.y + (Math.random() - 0.5) * 0.8,
            w.z + (Math.random() - 0.5) * 2.8,
            -w.dx * 2 + (Math.random() - 0.5) * 2,
            0.8 + Math.random() * 2.2,
            -w.dz * 2 + (Math.random() - 0.5) * 2,
            0.6 + Math.random() * 0.7,
            0.03 + Math.random() * 0.03,
            k % 2 === 0 ? solarGold : solarCrimson,
            6.5,
            0.35,
          );
        }

        // Chop real trees along the slash path!
        const felled = flora.fell(w.x, w.z, w.radius);
        if (felled.length) {
          onTreeFelled?.(felled.length);
          for (const t of felled) {
            // Dramatic trunk-to-canopy burst of golden embers & glowing leaves!
            fires.burst(t.x, t.y + 1.5, t.z, 30, 3.6, solarGold, 7);
            for (let i = 0; i < 24; i++) {
              const up = Math.random();
              fires.spark(
                t.x + (Math.random() - 0.5) * Math.max(1.2, t.r * 0.9),
                t.y + 0.6 + up * Math.min(t.h, 14),
                t.z + (Math.random() - 0.5) * Math.max(1.2, t.r * 0.9),
                w.dx * 3 + (Math.random() - 0.5) * 3,
                1.5 + Math.random() * 4.5,
                w.dz * 3 + (Math.random() - 0.5) * 3,
                1.2 + Math.random() * 1.4,
                0.045 + Math.random() * 0.05,
                i % 3 === 0 ? solarCrimson : leafEmber,
                5.5,
                0.2,
              );
            }
          }
        }
        onWaveTick?.([w.x, w.y, w.z], w.radius + 1.4);
      }
    } else {
      this.slashMesh.visible = false;
    }

    // ---- Active Starfall Nova pillar + shockwave ring
    const n = this.nova;
    if (n) {
      n.age += dt;
      if (n.age >= n.life) {
        this.nova = null;
        this.ringMesh.visible = false;
        this.pillarMesh.visible = false;
      } else {
        const u = n.age / n.life;
        const rNow = Math.max(0.5, Math.pow(u, 0.55) * n.radius);
        this.ringMesh.visible = true;
        this.ringMesh.position.set(n.x - ox, n.y + 0.25, n.z - oz);
        this.ringMesh.scale.set(rNow, 1 + u * 2.5, rNow);
        this.ringMat.uniforms.uAlpha.value = Math.sin(u * Math.PI) * 0.92;

        const pFade = clamp(1 - u * 1.45);
        this.pillarMesh.visible = pFade > 0.02;
        if (this.pillarMesh.visible) {
          const pRad = 0.7 + (1 - pFade) * 3.8;
          this.pillarMesh.position.set(n.x - ox, n.y, n.z - oz);
          this.pillarMesh.scale.set(pRad, 52, pRad);
          this.pillarMat.uniforms.uAlpha.value = pFade * 0.78;
          this.pillarMat.uniforms.uTime.value = age;
        }
        lamps.push({
          x: n.x,
          y: n.y + 3,
          z: n.z,
          size: 2.2,
          level: 1.8 * (1 - u),
          d: 4,
          tint: u < 0.4 ? solarGold : starViolet,
        });
      }
    } else {
      this.ringMesh.visible = false;
      this.pillarMesh.visible = false;
    }

    // ---- Active Sanctuary Beam (follows player aim continuously while channeling!)
    if (this.beam.active > 0) {
      this.beam.active = Math.max(0, this.beam.active - dt);
      const b = this.beam;
      b.ox = head[0];
      b.oy = head[1];
      b.oz = head[2];
      b.dx = dir[0];
      b.dy = dir[1];
      b.dz = dir[2];
      const u = clamp(b.active / Math.max(0.01, b.duration));
      this.beamMesh.visible = u > 0.02;
      if (this.beamMesh.visible) {
        this.beamMesh.position.set(b.ox - ox, b.oy, b.oz - oz);
        // Align cylinder +Y axis with dir
        const yaw = Math.atan2(b.dx, b.dz),
          horiz = Math.hypot(b.dx, b.dz),
          tilt = Math.atan2(horiz, b.dy);
        this.beamMesh.rotation.set(tilt, yaw, 0, "YXZ");
        const wBeam = 0.13 + 0.05 * Math.sin(age * 24);
        this.beamMesh.scale.set(wBeam, b.length, wBeam);
        this.beamMat.uniforms.uAlpha.value = Math.min(1, u * 3) * 0.85;
        this.beamMat.uniforms.uTime.value = age;
        if (dt > 0) {
          onBeamTick?.([b.ox, b.oy, b.oz], [b.dx, b.dy, b.dz], b.length, dt);
          if (Math.random() < dt * 28) {
            const dist = 2 + Math.random() * (b.length - 3);
            fires.spark(
              b.ox + b.dx * dist + (Math.random() - 0.5) * 0.35,
              b.oy + b.dy * dist + (Math.random() - 0.5) * 0.35,
              b.oz + b.dz * dist + (Math.random() - 0.5) * 0.35,
              0,
              0.7,
              0,
              0.6 + Math.random() * 0.5,
              0.026,
              galeMint,
              6,
              0.2,
            );
          }
        }
      }
    } else {
      this.beamMesh.visible = false;
    }
  }

  dispose() {
    for (const m of [this.slashMesh, this.ringMesh, this.pillarMesh, this.beamMesh]) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.slashMat.dispose();
    this.ringMat.dispose();
    this.pillarMat.dispose();
    this.beamMat.dispose();
  }
}
