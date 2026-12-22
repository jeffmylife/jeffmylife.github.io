import {
  DodecahedronGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type Texture,
  type Camera,
  type Scene,
} from "three";
import { Action, Cue, Move, Spell, type Point, type World } from "./bindings";
import { clamp, randomSequence, tau } from "./forge";
import type { Figure } from "./figure";
import { Evocation } from "./evocation";
import { scenePoint } from "./rig";
import { Radiance, bloodLight, brassLight, coldLight, emberLight, silverLight, stormLight } from "./radiance";

type Pulse = { kind: number; p: Vector3; life: number; age: number; amount: number };
const center = new Vector3(),
  here = new Vector3(),
  next = new Vector3(),
  point = new Vector3();
const tint = [emberLight, coldLight, bloodLight, brassLight, 0xb98a60, stormLight];
const fragment = new Object3D();

class Trail {
  private samples = Array.from({ length: 32 }, () => ({ a: new Vector3(), b: new Vector3(), t: -1 }));
  private head = 0;
  clear() {
    for (const s of this.samples) s.t = -1;
  }
  add(a: Point, b: Point, t: number, big: boolean) {
    const s = this.samples[this.head++ % 32];
    scenePoint(s.b, b);
    scenePoint(s.a, a).lerp(s.b, big ? 0.52 : 0.16);
    s.t = t;
  }
  draw(g: Radiance, t: number, big: boolean, charged: boolean) {
    const duration = big ? 0.174 : 0.123;
    const color = big ? 0xf23817 : charged ? brassLight : 0x94c5f3;
    for (let j = 1; j < 32; j++) {
      const a = this.samples[(this.head + 31 - j) % 32],
        b = this.samples[(this.head + 32 - j) % 32];
      if (a.t < t - duration || a.t < 0) break;
      if (b.t - a.t > 0.041 || a.b.distanceToSquared(b.b) > 16700) continue;
      const life = clamp(1 - (t - b.t) / duration);
      const tail = clamp(1 - (t - a.t) / duration);
      const speed = clamp(a.b.distanceTo(b.b) / (big ? 23 : 9));
      const force = (big ? 0.97 : charged ? 0.89 : 0.61) * speed;
      g.ribbon(a.a, a.b, b.b, b.a, color, tail, life, force);
      g.line(
        a.b,
        b.b,
        tail * (big ? 2.1 : 0.84),
        big ? emberLight : silverLight,
        force * life,
        life * (big ? 2.1 : 0.84),
      );
      g.line(a.b, b.b, tail * (big ? 11 : 6), color, force * life * 0.76, life * (big ? 11 : 6), true);
      for (let i = 0; i < 3; i++) {
        const pos = 0.83 + 0.048 * i + 0.023 * Math.sin(a.t * (16 + i * 4) + i * 71);
        here.copy(a.a).lerp(a.b, pos);
        next.copy(b.a).lerp(b.b, pos);
        g.line(
          here,
          next,
          (big ? 1.27 : 0.66) * life,
          color,
          life * force * (0.21 + 0.17 * Math.sin(i * 31 + a.t * 88)),
        );
      }
      if (big) g.glow(a.b.x, a.b.y, a.b.z, 57, emberLight, life * 0.17);
    }
  }
}

function lightning(g: Radiance, p: Vector3, alpha: number, lifetime: number) {
  const random = randomSequence(7934 + Math.floor(lifetime * 26));
  const a = new Vector3(),
    b = new Vector3();
  for (let j = 0; j < 3; j++) {
    here.copy(p);
    for (let i = 0; i < 22; i++) {
      const n = (random() - 0.5) * (35 + i * 5) + i * j * (j === 1 ? 4 : -3);
      next.set(p.x + n, p.y + 42 * i + 22, p.z + (random() - 0.5) * 71);
      g.line(here, next, 12 - j * 3, stormLight, alpha, 12 - j * 3, true);
      g.line(here, next, 2.75 - j, silverLight, alpha);
      g.glow(next.x, next.y, next.z, 92, stormLight, alpha * 0.52);
      if (random() < 0.23) {
        const sign = random() > 0.5 ? 1 : -1;
        a.copy(next);
        for (let l = 0; l < 6; l++) {
          b.set(a.x + sign * (18 + random() * 19), a.y + random() * 81 - 38, a.z + random() * 69 - 34);
          g.line(a, b, 2 - l * 0.32, stormLight, 0.78 * alpha);
          a.copy(b);
        }
      }
      here.copy(next);
    }
  }
  g.ring(p.x, 4, p.z, 210 * (1 - alpha), 6, stormLight, alpha);
}

function projectiles(g: Radiance, w: World) {
  const shots = w.shots,
    t = w.frame.time;
  for (let i = 0; i < shots.length; i += 10) {
    const k = shots[i],
      life = shots[i + 8];
    if (life <= 0) continue;
    const x = shots[i + 1],
      y = -shots[i + 2],
      z = shots[i + 3],
      vx = shots[i + 4],
      vy = -shots[i + 5],
      vz = shots[i + 6];
    const age = shots[i + 7],
      p = age / life,
      power = shots[i + 9];
    center.set(x, y, z);
    if (k === Spell.spear || k === Spell.lightning) {
      const spear = k === Spell.spear;
      const color = spear ? bloodLight : stormLight;
      g.seal(x, z, spear ? 65 : 130, p, color, t);
      const tip = spear ? 318 + 18 * Math.sin(t * 6) - clamp((p - 0.77) / 0.23) ** 2 * 312 : 241;
      here.set(x, tip, z);
      next.set(x, tip + 402, z);
      g.line(center, here, 2.9, color, 0.7, 1.6);
      g.line(here, next, 5, spear ? emberLight : stormLight, 0.97, 0);
      g.line(here, next, 21, color, 0.76, 6, true);
      g.star(here, spear ? 48 : 76, color, p);
      g.glow(x, 79, z, 45, color, 0.47 + p * 0.27, 305);
      if (spear) {
        for (const d of [-1, 1]) {
          here.set(x, tip, z);
          next.set(x + d * 12, tip + 53, z + d * 8);
          g.line(here, next, 1, brassLight, 0.92, 4);
          here.set(x, tip + 101, z);
          g.line(here, next, 1, emberLight, 0.91, 3);
        }
      } else {
        g.ring(x, tip, z, 91, 3, stormLight, 0.84, t * 3);
      }
    } else if (k === Spell.shock) {
      const r = age * vx;
      g.ring(x, 4, z, r, 11, bloodLight, 0.92, 0, tau, 112);
      g.ring(x, 9, z, r - 5, 2.6, brassLight, 1, 0, tau, 112);
      g.ring(x, 2, z, r - 23, 29, emberLight, 0.14, 0, tau, 112);
      g.wave(x, z, r, t);
      for (let j = 0; j < 132; j++) {
        const a = (j * tau) / 132;
        const dx = Math.cos(a),
          dz = Math.sin(a);
        const h = 37 + 22 * Math.sin(t * 15 + j * 33.49);
        const k = (age * 2.48 + 0.618 * j) % 1;
        const w = r - k * 94;
        g.glow(x + r * dx, 10, z + r * dz, 59, emberLight, 0.53, h);
        here.set(x + dx * w, 5 + k * h, z + dz * w);
        next.set(x + dx * (w + 9), 1 + k * h, z + dz * (w + 9));
        g.line(here, next, 1.39 * (1 - k), brassLight, 0.92 * (1 - k), 0);
      }
    } else if (k === Spell.disc) {
      const heading = Math.atan2(vz, vx);
      const a = x - 49 * Math.cos(heading),
        b = z - 49 * Math.sin(heading);
      g.ring(a, y, b, 54, 13, bloodLight, 1, heading - 1.18, 2.36, 20);
      g.ring(a, y + 0.3, b, 60, 3, brassLight, 1, heading - 1.18, 2.36, 20);
      g.glow(x, y, z, 96, bloodLight, 0.99, 58);
      for (const d of [-1, 1]) {
        here.set(x - vz * 0.036 * d, y + d * 5, z + vx * 0.036 * d);
        next.set(x - vx * 0.16 - vz * 0.067 * d, y, z - vz * 0.16 + vx * 0.067 * d);
        g.line(here, next, 4, emberLight, 0.97, 0);
      }
    } else {
      const ice = k === Spell.ice;
      const color = ice ? coldLight : k === Spell.reflected ? brassLight : emberLight;
      const r = (ice ? 24 : 14) + power * 16;
      for (let j = 0; j < 15; j++) {
        const delay = j * 0.008,
          size = r * (1 - j / 15);
        g.glow(
          x - vx * delay,
          y - vy * delay + 6 * Math.sin(j * 23 + t * 36),
          z - vz * delay,
          size * 2.3,
          color,
          k === Spell.reflected ? 0.78 : 0.42,
          size * 2,
        );
      }
      if (ice) {
        for (let j = 0; j < 5; j++) {
          const a = (j * tau) / 5 + t * 11;
          here.set(
            x - vx * 0.07 - vz * 0.018 * Math.cos(a),
            y - vy * 0.07 + 21 * Math.sin(a),
            z - vz * 0.07 + vx * 0.018 * Math.cos(a),
          );
          next.set(x + vx * 0.018, y + vy * 0.018, z + vz * 0.018);
          g.line(here, next, 6, coldLight, 0.94, 0.3);
        }
      }
      if (k === Spell.reflected) g.star(center, 101, brassLight, 1.12);
      else if (ice) g.star(center, 71, coldLight, 0.68);
      g.spill(x, z, 96 + y * 0.32, color, 0.64 * clamp(1 - y / 370));
    }
  }
}

export class Magic {
  private g;
  private readonly evocation;
  private rubble = new InstancedMesh(
    new DodecahedronGeometry(),
    new MeshStandardMaterial({ color: 0x554947, flatShading: true, roughness: 0.88 }),
    128,
  );
  private sparks;
  private feedback: Pulse[] = [];
  private small = new Trail();
  private large = new Trail();
  shake = 0;
  flash = 0;
  private elapsed = 0;
  constructor(scene: Scene, field: Texture) {
    this.g = new Radiance(scene, field);
    this.evocation = new Evocation(scene, field);
    this.rubble.instanceMatrix.setUsage(DynamicDrawUsage);
    this.rubble.frustumCulled = false;
    this.rubble.receiveShadow = true;
    scene.add(this.rubble);
    const random = randomSequence(738914);
    this.sparks = Float32Array.from({ length: 448 * 5 }, random);
  }
  clear() {
    this.shake = this.flash = 0;
    this.feedback.length = 0;
    this.small.clear();
    this.evocation.reset();
    this.large.clear();
  }
  record(w: World) {
    const f = w.frame;
    if (f.freeze > 0 || f.result) return;
    if (!f.mage && f.action === Action.swing && f.omega > 2)
      this.small.add(w.player.grip, w.player.tip, f.time, false);
    if (
      f.active ||
      ((f.move === Move.cleave || f.move === Move.vault) &&
        f.elapsed >= f.wind &&
        f.elapsed < f.wind + f.strike)
    )
      this.large.add(w.saint.grip, w.saint.tip, f.time, true);
  }
  emit(kind: number, x: number, y: number, z: number, amount: number) {
    this.evocation.emit(kind, x, y, z);
    let life = 0,
      shake = 0,
      flash = 0;
    switch (kind) {
      case Cue.change:
      case Cue.win:
        life = 1.45;
        shake = 19;
        flash = 0.64;
        break;
      case Cue.slam:
        life = 0.74;
        shake = 13 * amount;
        flash = 0.17;
        break;
      case Cue.storm:
        life = 0.36;
        shake = 10;
        flash = 0.43;
        break;
      case Cue.spear:
        life = 0.4;
        shake = 5;
        break;
      case Cue.strike:
        life = 0.19;
        shake = clamp(Math.abs(amount) * 0.097, 2.7, 10);
        break;
      case Cue.flesh:
        life = 0.35;
        shake = 13;
        break;
      case Cue.toll:
      case Cue.stagger:
      case Cue.shatter:
        life = 0.64;
        shake = 6;
        break;
      case Cue.parry:
      case Cue.perfect:
        life = 0.47;
        shake = 8;
        flash = 0.28;
        break;
      case Cue.dodge:
      case Cue.heal:
      case Cue.scrape:
        life = 0.48;
        break;
    }
    this.shake = Math.max(this.shake, shake);
    this.flash = Math.max(this.flash, flash);
    if (life) this.feedback.push({ kind, p: new Vector3(x, -y, z), life, age: 0, amount });
  }
  private afterglow(dt: number, w: World) {
    const g = this.g,
      s = w.frame;
    for (let i = this.feedback.length - 1; i >= 0; i--) {
      const fx = this.feedback[i],
        { kind, p, age, life } = fx;
      if (age >= life) {
        this.feedback.splice(i, 1);
        continue;
      }
      const k = age / life,
        a = (1 - k) ** 2;
      fx.age += dt;
      if (kind === Cue.storm) lightning(g, p, 1 - k, age);
      else if (kind === Cue.slam || kind === Cue.spear) {
        const r = kind === Cue.spear ? 65 : 111 * fx.amount;
        g.ring(p.x, 3, p.z, r * (0.9 + 0.7 * k), 6 * a + 1, bloodLight, a);
        g.spill(p.x, p.z, r * 1.9, emberLight, 0.86 * a);
        g.glow(p.x, 41, p.z, r * 1.6, emberLight, 0.55 * a, 89);
        for (let j = 0; j < 16; j++) {
          const u = j * 5.1;
          here.set(p.x, 3, p.z);
          const dr = r * (0.33 + 0.93 * Math.abs(Math.sin(j * 31))) * (1 + k * 0.7);
          next.set(p.x + Math.cos(u) * dr, 4, p.z + Math.sin(u) * dr);
          g.line(here, next, 4, emberLight, a, 0.1);
        }
      } else if (kind === Cue.strike || kind === Cue.flesh) {
        const cold = fx.amount < 0;
        const color = kind === Cue.flesh ? bloodLight : cold ? coldLight : brassLight;
        const reach = clamp(65 + Math.abs(fx.amount), 51, 172);
        g.star(p, reach, color, a);
        for (let j = 0; j < 11; j++) {
          const angle = j * 7.043 + fx.amount;
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const arc = reach * (0.37 + 0.18 * Math.sin(j * 3.49)) * (0.29 + 0.71 * k);
          here.set(p.x + cos * arc * k, p.y + sin * arc * k, p.z + Math.cos(j * 49) * arc * k);
          next.set(p.x + cos * arc, p.y + sin * arc, p.z + Math.cos(j * 49) * arc);
          g.line(here, next, 1.59 * a, j % 3 ? color : silverLight, a, 0.04);
        }
        if (s.mage && !cold) g.glow(p.x, p.y + 41 * k, p.z, reach, emberLight, 1 - k, reach * 1.2, 8);
      } else if (kind === Cue.dodge) {
        if (s.mage) {
          g.glow(p.x, 66 + p.y, p.z, 95, stormLight, a, 174);
          g.ring(p.x, 2, p.z, 42 + k * 60, 2, stormLight, a);
        }
      } else if (kind === Cue.change || kind === Cue.win) {
        // The mantle sheds a spiral of hot ash. Put the strongest shafts
        // behind the saint, preserving his silhouette and the incoming wave.
        const f = w.saint.face;
        const scale = kind === Cue.win ? 1.34 : 1;
        const spread = Math.sin(k * 1.54);
        g.glow(p.x - 96 * f.x, 269, p.z - 96 * f.z, 475, emberLight, 0.83 * a, 590);
        for (let j = 0; j < 39; j++) {
          const theta = (((j * 0.618034) % 1) - 0.5) * 3.6 + k * 0.21;
          const d = 146 + 74 * Math.sin(j * 17.31) + 237 * spread;
          const x = Math.sin(theta) * f.z - Math.cos(theta) * f.x;
          const z = -Math.cos(theta) * f.z - Math.sin(theta) * f.x;
          const height = 261 + 427 * (0.5 + 0.5 * Math.sin(j * 72.53)) + k * 159;
          const wide = (6 + 4 * Math.sin(j * 31.3)) * scale;
          here.set(p.x + x * d, 3, p.z + z * d);
          next.set(p.x + x * (d + 37) + k * 61, height, p.z + z * (d + 37));
          g.line(here, next, wide * 2.7, emberLight, 0.37 * a, 0, true);
          g.line(here, next, wide * 0.34, brassLight, 0.66 * a, 0, true);
          g.glow(here.x, height * 0.34, here.z, wide * 6.4, emberLight, 0.58 * a, height * 0.59, 8);
        }
        for (let j = 0; j < 96; j++) {
          const u = j * 2.39996 + spread * 1.28;
          const h = (j * 0.239 + k * 1.3) % 1;
          const r = (122 + 126 * spread + Math.sin(47 * j) * 34) * scale;
          const xx = p.x + r * Math.cos(u),
            zz = p.z + r * Math.sin(u);
          here.set(xx, 572 * h, zz);
          next.set(xx + 15 * Math.sin(u), 572 * h - 29, zz - 15 * Math.cos(u));
          g.line(here, next, 1.68 * (1 - h), brassLight, (1 - k) * (1 - h), 0.01);
        }
      } else {
        const tint = kind === Cue.shatter ? coldLight : kind === Cue.toll ? bloodLight : brassLight;
        g.star(p, (kind === Cue.parry || kind === Cue.perfect ? 189 : 98) * (1 + 0.41 * k), tint, a);
        if (kind !== Cue.scrape) g.ring(p.x, 6, p.z, 25 + k * 131, 1 + 3 * a, tint, a);
      }
    }
  }

  private warning(w: World, boss: Figure, t: number) {
    const g = this.g,
      s = w.frame,
      b = w.saint;
    const ratio = s.wind ? clamp(s.elapsed / s.wind) : 0;
    const power = ratio * clamp((s.wind + s.strike - s.elapsed) * 4);
    const intensity = 0.78 + power * 1.4 + s.blaze * 0.6;
    boss.head.updateWorldMatrix(true, false);
    for (const sign of [-1, 1]) {
      point.set(sign * 10.4, 0.87, 16.65).applyMatrix4(boss.head.matrixWorld);
      g.glow(point.x, point.y, point.z, 16 + power * 11, bloodLight, intensity);
      g.glow(point.x, point.y, point.z, 3, bloodLight, intensity);
    }
    if (s.blaze > 0 && boss.plumes) {
      const head = b.head,
        f = b.face;
      const fire = s.blaze * (s.result === 1 ? clamp(1 - s.ended) : 1);
      g.glow(head.x - f.x * 138, -head.y + 6, head.z - f.z * 138, 412, emberLight, fire * 0.98);
      for (let j = 0; j < boss.plumes.tips.length; j++) {
        const tip = boss.plumes.tips[j];
        if (j % 28 >= 18) continue;
        const brightness = fire * (0.49 + 0.25 * Math.sin(7 * t + 31 * j));
        g.glow(tip.x, tip.y, tip.z, 29, emberLight, brightness);
        const u = (j * 0.86 + t * 0.97) % 1;
        g.glow(tip.x + u * 32, tip.y + u * 64, tip.z - 24 * u, 3.1, emberLight, brightness * (1 - u), 6);
      }
    }
    if (s.move === Move.ascend && s.elapsed < s.wind) {
      g.seal(s.bx, s.bz, 247, ratio, brassLight, t);
      return;
    }
    if (s.move === Move.stagger) {
      g.glow(b.head.x, -b.head.y + 12, b.head.z, 154, brassLight, 0.5);
      return;
    }
    if (power <= 0) return;
    const warn = clamp((s.elapsed - s.wind + 0.2) / 0.095) * clamp((s.wind + 0.055 - s.elapsed) / 0.09);
    scenePoint(point, b.grip).lerp(scenePoint(next, b.tip), 0.806);
    g.glow(point.x, point.y, point.z, 148, bloodLight, power * 0.94);
    g.star(point, 70 + 133 * warn, brassLight, warn * 1.28);
    const edge = b.edge;
    for (const d of [-1, 1]) {
      here.set(point.x + d * 20 * edge.x, point.y - d * 20 * edge.y, point.z + d * 20 * edge.z);
      next.set(point.x + d * 68 * edge.x, point.y - d * 68 * edge.y, point.z + d * 68 * edge.z);
      g.line(point, next, 10, emberLight, power, 3, true);
      g.glow(here.x, here.y, here.z, 67, emberLight, power * 0.81);
    }
    if (s.move === Move.vault) {
      g.seal(
        s.target + b.face.x * 57,
        s.targetZ + b.face.z * 57,
        162,
        s.elapsed / (s.wind + s.strike),
        bloodLight,
        t,
      );
    } else if (s.move === Move.procession && s.elapsed < s.wind) {
      for (const side of [-1, 1]) {
        const x = b.face.z * side * 84,
          z = -b.face.x * side * 84;
        here.set(s.bx + x, 3, s.bz + z);
        next.set(s.target + x, 3, s.targetZ + z);
        g.line(here, next, 1.7, bloodLight, power * 0.81);
        g.line(here, next, 13, bloodLight, power * 0.22, 7, true);
        for (let j = 0; j < 10; j++) {
          const u = (j * 0.1 + 2 * t) % 1;
          point.copy(here).lerp(next, u);
          g.glow(point.x, 6, point.z, 9, emberLight, power, 21);
        }
      }
    }
  }

  private player(w: World, t: number) {
    const s = w.frame,
      g = this.g;
    const charging = s.action === Action.charge;
    const power = charging ? s.power : 0;
    const hand = w.player.grip,
      tip = w.player.tip;
    const orb =
      s.action === Action.ice
        ? coldLight
        : s.action === Action.thunder
          ? stormLight
          : charging
            ? emberLight
            : 0x6ebdef;
    if (s.mage) {
      scenePoint(here, hand).lerp(scenePoint(point, tip), 0.85);
      g.glow(here.x, here.y, here.z, 47 + power * 76, orb, 0.69 + power * 0.41);
      g.star(here, 27 + power * 58, orb, 0.92 + power);
    }
    if (charging || s.action === Action.mend || s.action === Action.guard || s.counter > 0) {
      const mending = s.action === Action.mend,
        magic = charging && s.mage;
      const r = magic ? 26 + power * 31 : mending ? 40 : 18;
      const tint = magic ? orb : mending || s.counter > 0 || charging ? brassLight : coldLight;
      scenePoint(center, hand).lerp(scenePoint(next, tip), mending ? 0 : magic ? 0.85 : 0.33);
      if (mending) center.set(s.x, 43 - s.y, s.z);
      g.glow(center.x, center.y, center.z, r * 2.4, tint, 0.32 + power * 0.53);
      if (s.counter > 0 || power >= 1) g.star(center, 86, brassLight, 0.77);
      if (!s.mage && !mending) {
        scenePoint(here, hand).lerp(next, 0.16);
        g.line(here, next, 2.5, tint, 0.31 + power * 0.66);
        g.line(here, next, 13, tint, 0.24 + power * 0.25, 6, true);
      }
      for (let j = 0; j < 31; j++) {
        const a = 2.4 * j + 4.76 * t;
        const k = (0.077 * j + t * 1.23) % 1;
        g.glow(
          center.x + Math.sin(a) * r * k,
          center.y + (mending ? 103 : r) * (1 - k),
          center.z + Math.cos(a) * r * k,
          6,
          tint,
          k,
        );
      }
      if (mending) g.ring(s.x, 3, s.z, 42, 2, brassLight, 0.83);
    }
    if (s.mage && s.action === Action.roll) g.glow(s.x, 61 - s.y, s.z, 127, coldLight, 1.06, 160);
  }

  draw(w: World, cam: Camera, boss: Figure, lamps: Vector3[], dt: number) {
    const g = this.g,
      s = w.frame,
      t = s.time + s.ended;
    this.elapsed += dt;
    g.clear(cam, this.elapsed);
    this.evocation.draw(w, dt, g);
    this.warning(w, boss, t);
    this.player(w, t);
    projectiles(g, w);
    this.small.draw(g, t, false, s.power > 0.75 || s.counter > 0);
    this.large.draw(g, t, true, false);
    this.afterglow(dt, w);
    const a = w.particles;
    let count = 0;
    for (let i = 0; i < a.length; i += 10) {
      if (a[i + 6] <= 0) continue;
      const k = a[i + 6] / a[i + 7],
        r = a[i + 9],
        c = tint[a[i + 8]];
      if (a[i + 8] === 6) {
        if (count >= 128) continue;
        const size = r * clamp(k * 4) * (1.1 + 0.81 * Math.sin(i * 3.9));
        const spin = a[i + 6] * 13 + i;
        fragment.position.set(a[i], -a[i + 1] + size, a[i + 2]);
        fragment.rotation.set(spin * 1.5, spin, -spin * 0.36);
        fragment.scale.set(size * 1.45, size * 0.69, size);
        fragment.updateMatrix();
        this.rubble.setMatrixAt(count++, fragment.matrix);
        continue;
      }
      here.set(a[i], -a[i + 1], a[i + 2]);
      next.set(a[i] - a[i + 3] * 0.026, -a[i + 1] + a[i + 4] * 0.026, a[i + 2] - a[i + 5] * 0.026);
      if (a[i + 8] !== 4) g.line(here, next, r * 0.76, c, k, 0.07);
      g.glow(here.x, here.y, here.z, r * 4, c, k * (a[i + 8] === 4 ? 0.34 : 1.04));
    }
    this.rubble.count = count;
    this.rubble.instanceMatrix.needsUpdate = count > 0;
    const motes = this.sparks;
    for (let i = 0; i < motes.length; i += 5) {
      const speed = motes[i + 4];
      const t = this.elapsed;
      const x = (((motes[i] + t * 0.023) % 1) - 0.5) * 2900;
      const z = (motes[i + 1] - 0.5) * 2810;
      const u = (motes[i + 2] + t * (0.018 + 0.067 * speed)) % 1;
      const y = 675 * u;
      const size = 1.43 + motes[i + 3] * 2.55;
      const glow = 0.66 + Math.sin(4.5 * t + i * 0.48) * 0.32;
      const energy = clamp(1 - Math.abs(u - 0.4) * 1.66) * glow;
      if ((x - cam.position.x) ** 2 + (z - cam.position.z) ** 2 < 82 ** 2) continue;
      g.glow(
        x + 18 * Math.sin(i + t),
        y,
        z,
        size,
        speed < 0.46 ? 0xf8dca3 : 0xff691c,
        energy,
        size * 0.58,
        3,
      );
    }
    for (let i = 0; i < lamps.length; i++) {
      const t = this.elapsed;
      const { x, y, z } = lamps[i];
      if (y < 0 || cam.position.distanceToSquared(lamps[i]) < 154 ** 2) continue;
      const f = 0.79 + Math.cos(i * 31 + t * 13) * 0.092 + Math.sin(17.16 * t + i) * 0.14;
      const dim = clamp(y / 90, 0.48, 1.24);
      g.glow(x, y + 20, z, 181 * dim, emberLight, 0.57 * f, 188 * dim);
      g.glow(x, y + 27 * dim, z, 64 * dim, brassLight, 0.82 * f, 94 * dim);
      g.glow(x, y + 61 * dim, z, 56 * dim, emberLight, 1.61 * f, 94 * dim, 8);
      g.spill(x, z, 164, emberLight, 0.42 * f);
      for (let j = 0; j < 23; j++) {
        const u = (motes[j * 7 + 2] + t * (0.9 + motes[j * 7]) + 0.73 * i) % 1;
        const xx = x + 28 * (motes[j * 7 + 3] - 0.5) + 16 * u * u + Math.sin(i + j + u * 6) * 6;
        const zz = z + 31 * (motes[j * 7 + 4] - 0.5);
        const size = (1 - u) ** 1.54 * 19 * dim;
        const h = y + u * (91 + motes[j * 7] * 27) * dim;
        g.glow(xx, h, zz, 1 + size, j % 3 ? emberLight : brassLight, 0.83 * (1 - u), 2 + size * 2.7);
        if (j % 2) g.glow(xx + 5, h + u * 83, zz, 1.65, brassLight, 0.86, 3, 3);
      }
    }
    g.flush();
    this.shake *= Math.exp(-dt * 19);
    this.flash *= Math.exp(-dt * 9);
  }
}
