import type { Kind } from "./land";
import { clamp, dice } from "./noise";
import type { Step } from "./player";

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
export interface Air {
  night: number;
  wood: number;
  inside: number;
  // How near the closest waking machine is, and what it is.
  hum: number;
  hurry: number;
}
// Open, unhurried chords. Daylight sits higher than night.
const day = [
  [50, 57, 62, 66, 69, 76],
  [43, 59, 62, 66, 71, 74],
  [47, 54, 62, 66, 69, 73],
  [45, 57, 64, 69, 71, 76],
  [40, 55, 59, 64, 66, 71],
  [43, 57, 62, 67, 69, 74],
];
const dark = [
  [38, 53, 57, 60, 64, 69],
  [46, 53, 58, 62, 65, 72],
  [41, 53, 60, 64, 67, 72],
  [36, 55, 60, 64, 67, 71],
  [43, 55, 58, 62, 69, 74],
  [45, 52, 57, 60, 64, 71],
];

// Everything heard is a tone that starts and ends in silence. Nothing loops
// and nothing hisses.
class Instrument {
  private readonly out;
  private readonly wet;
  private readonly room;
  private readonly soft;
  private readonly random = dice(80417);
  private readonly drone: { osc: OscillatorNode; vol: GainNode }[] = [];
  private next = 0;
  private bar = 0;
  private rest = 0;
  private call = 0;
  private drip = 0;
  private live = 0;

  constructor(private readonly c: AudioContext) {
    const gain = (amount: number) => {
      const g = c.createGain();
      g.gain.value = amount;
      return g;
    };
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 14;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.008;
    limiter.release.value = 0.35;
    limiter.connect(c.destination);
    this.out = gain(0);
    this.out.connect(limiter);
    const impulse = c.createBuffer(2, Math.floor(c.sampleRate * 4.2), c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const s = impulse.getChannelData(k);
      let low = 0,
        lower = 0;
      for (let i = 400; i < s.length; i++) {
        const u = i / s.length,
          cut = 1 - Math.exp((-2 * Math.PI * (3000 * (1 - u) ** 2 + 380)) / c.sampleRate);
        low += cut * (this.random() * 2 - 1 - low);
        lower += cut * (low - lower);
        s[i] = lower * (1 - u) ** 3 * Math.min(1, (i - 400) / 900);
      }
    }
    this.room = c.createConvolver();
    this.room.buffer = impulse;
    this.wet = gain(0.7);
    this.room.connect(this.wet).connect(this.out);
    this.soft = c.createPeriodicWave(new Float32Array(5), [0, 1, 0.17, 0.05, 0.016]);
    // A sleeping hum for the machines, silent until one is close.
    for (const note of [38, 45, 50.04]) {
      const osc = c.createOscillator(),
        vol = gain(0);
      osc.setPeriodicWave(this.soft);
      osc.frequency.value = hz(note);
      osc.connect(vol).connect(this.out);
      osc.start();
      this.drone.push({ osc, vol });
    }
  }
  enable(on: boolean) {
    this.out.gain.setTargetAtTime(on ? 1.6 : 0, this.c.currentTime, on ? 0.6 : 0.04);
  }
  private tone(
    f: number,
    at: number,
    duration: number,
    level: number,
    { pan = 0, attack = 0.012, glide = 0, wave = false, send = 1 } = {},
  ) {
    // A long walk should never pile up more voices than a phone can play.
    if (this.live > 90 || f > 9000) return;
    const c = this.c,
      osc = c.createOscillator(),
      vol = c.createGain(),
      side = c.createStereoPanner(),
      start = Math.max(at, c.currentTime + 0.008);
    if (wave) osc.setPeriodicWave(this.soft);
    osc.frequency.setValueAtTime(f, start);
    if (glide) osc.frequency.exponentialRampToValueAtTime(f * glide, start + duration * 0.8);
    side.pan.value = clamp(pan, -1, 1);
    vol.gain.value = 0;
    vol.gain.setValueAtTime(0, start);
    vol.gain.linearRampToValueAtTime(level, start + attack);
    vol.gain.exponentialRampToValueAtTime(Math.max(0.00002, level * 0.0012), start + duration);
    vol.gain.linearRampToValueAtTime(0, start + duration + 0.02);
    osc.connect(vol).connect(side);
    side.connect(this.out);
    if (send) side.connect(this.room);
    this.live++;
    osc.onended = () => this.live--;
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }
  private piano(note: number, at: number, level: number, pan = 0) {
    const f = hz(note),
      long = clamp(5.6 - (note - 40) * 0.055, 1.9, 6);
    for (const [n, power] of [
      [1, 1],
      [2.001, 0.34],
      [3.004, 0.11],
      [4.011, 0.04],
    ])
      this.tone(f * n, at, long / n ** 0.62, level * power, { pan, attack: 0.008 + 0.002 * n });
  }
  private glass(note: number, at: number, level: number, pan = 0) {
    this.tone(hz(note), at, 2.8, level, { pan, attack: 0.02 });
    this.tone(hz(note) * 2.756, at, 0.9, level * 0.12, { pan, attack: 0.008 });
  }
  private voices(note: number, at: number, duration: number, level: number, attack = 2.6) {
    for (const [cents, pan] of [
      [-5, -0.5],
      [6, 0.5],
    ])
      this.tone(hz(note + cents / 100), at, duration, level, { pan, attack, wave: true });
  }

  update(air: Air) {
    const now = this.c.currentTime,
      r = this.random;
    this.wet.gain.setTargetAtTime(0.6 + 0.55 * air.inside, now, 0.7);
    this.drone.forEach(({ osc, vol }, i) => {
      vol.gain.setTargetAtTime(
        air.hum ** 1.5 * [0.03, 0.016, 0.012][i] + air.hurry * [0.02, 0.016, 0.02][i],
        now,
        0.5,
      );
      osc.frequency.setTargetAtTime(hz([38, 45, 50.04][i] + air.hurry * [0, 7, 12][i]), now, 1.1);
    });
    if (this.next < now - 0.5) this.next = now + 0.4;
    // One slow phrase, then a while of nothing but the place itself.
    while (this.next < now + 0.6) {
      const at = this.next;
      if (this.rest > 0) {
        this.rest--;
        this.next += 3;
        continue;
      }
      const chord = (air.night > 0.45 || air.inside > 0.6 ? dark : day)[this.bar % 6],
        beat = 1.16;
      this.piano(chord[0], at, 0.055, -0.15);
      for (let i = 1; i < 4; i++) this.voices(chord[i], at + i * 0.14, 9.4, 0.0058, 2.8);
      const line = [5, 4, 3, 5, 2, 4].map((k) => chord[k]);
      for (let i = 0; i < 6; i++) {
        if (r() < 0.36) continue;
        this.piano(
          line[i] + (r() < 0.24 ? 12 : 0),
          at + (i + 1) * beat + r() * 0.03,
          0.026 + r() * 0.016,
          r() * 0.7 - 0.35,
        );
      }
      if (r() < 0.4)
        this.glass(chord[3 + Math.floor(r() * 3)] + 24, at + beat * (2 + r() * 4), 0.007, r() * 1.4 - 0.7);
      this.next += beat * 7.6;
      if (++this.bar % 6 === 0) this.rest = 5 + Math.floor(r() * 6);
    }
    if (this.call === 0) this.call = now + 3;
    if (now > this.call && air.inside < 0.4) {
      if (air.night < 0.3) this.bird(air.wood);
      else if (air.wood > 0.15) this.owl(r() * 1.6 - 0.8, 0.5 + r() * 0.5);
      this.call = now + (air.night < 0.3 ? 1.6 + r() * 6 * (1.4 - air.wood) : 14 + r() * 24);
    }
    if (now > this.drip && air.inside > 0.4) {
      const f = 520 + r() * 900,
        pan = r() * 1.6 - 0.8;
      this.tone(f, now, 0.11, 0.022, { glide: 1.7, pan, attack: 0.004 });
      if (r() < 0.4) this.tone(f * 1.12, now + 0.19, 0.09, 0.012, { glide: 1.6, pan, attack: 0.004 });
      this.drip = now + 0.8 + r() * 3.6;
    }
  }
  // A short whistled phrase, different every time but never sharp.
  private bird(wood: number) {
    const r = this.random,
      now = this.c.currentTime + 0.03,
      pan = r() * 1.7 - 0.85,
      level = (0.004 + r() * 0.007) * (0.5 + wood * 0.7),
      base = 2100 + r() * 1700,
      kind = r();
    let t = now;
    const n = 2 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const long = kind < 0.4 ? 0.07 : 0.13 + r() * 0.1;
      this.tone(base * (kind < 0.4 ? 1 : [1, 1.19, 0.89, 1.33][Math.floor(r() * 4)]), t, long, level, {
        pan,
        glide: kind < 0.7 ? 0.84 : 1.16,
        attack: 0.018,
      });
      t += long + 0.03 + (kind < 0.4 ? 0.03 : r() * 0.09);
    }
  }
  private owl(pan: number, power: number) {
    const now = this.c.currentTime + 0.05;
    for (const [at, f, long, level] of [
      [0, 392, 0.36, 0.7],
      [0.62, 370, 0.2, 0.45],
      [0.9, 392, 0.9, 1],
    ])
      this.tone(f, now + at, long, level * 0.017 * power, {
        pan,
        attack: long * 0.3,
        glide: 0.93,
        wave: true,
      });
  }
  step(on: Step, weight: number) {
    const r = this.random(),
      pan = (this.random() - 0.5) * 0.3;
    if (on === "water") {
      this.tone(300 + r * 240, 0, 0.13, 0.024 * weight, { glide: 1.9, pan, attack: 0.012 });
      this.tone(190 + r * 90, 0, 0.18, 0.03 * weight, { glide: 1.4, pan, attack: 0.02, send: 0 });
      return;
    }
    const low = { earth: 74, leaves: 82, stone: 118, wood: 142 }[on];
    this.tone(low + 14 * r, 0, 0.13, 0.075 * weight, { glide: 0.58, pan, attack: 0.009, send: 0 });
    if (on === "stone" || on === "wood")
      this.tone((on === "wood" ? 320 : 640) + 90 * r, 0, 0.055, 0.007 * weight, {
        glide: 0.7,
        pan,
        attack: 0.004,
      });
    else this.tone(210 + 60 * r, 0.0, 0.07, 0.008 * weight, { glide: 0.6, pan, attack: 0.012, send: 0 });
  }
  land(weight: number, wet: boolean) {
    this.tone(70, 0, 0.26, 0.14 * weight, { glide: 0.5, attack: 0.008, send: 0 });
    if (wet)
      for (let i = 0; i < 4; i++)
        this.tone(260 + this.random() * 420, this.c.currentTime + i * 0.045, 0.18, 0.024 * weight, {
          glide: 1.8,
          pan: this.random() - 0.5,
          attack: 0.012,
        });
  }
  throw() {
    const t = this.c.currentTime + 0.01;
    this.tone(196, t, 0.6, 0.032, { glide: 2.3, attack: 0.05, wave: true });
    [69, 74, 78, 81].forEach((n, i) => this.glass(n + 12, t + 0.05 + i * 0.055, 0.0085, i * 0.25 - 0.4));
  }
  home() {
    const t = this.c.currentTime + 0.01;
    this.glass(81, t, 0.009, -0.4);
    this.glass(74, t + 0.09, 0.011, -0.5);
    this.tone(150, t, 0.3, 0.035, { glide: 0.7, attack: 0.02 });
  }
  ride() {
    const t = this.c.currentTime + 0.01;
    this.tone(110, t, 0.75, 0.07, { glide: 2.6, attack: 0.08, wave: true });
    [62, 69, 74, 78, 81, 86].forEach((n, i) =>
      this.tone(hz(n), t + i * 0.034, 0.75, 0.013, { attack: 0.02, pan: i * 0.3 - 0.75 }),
    );
  }
  grow(roots: boolean) {
    const t = this.c.currentTime + 0.02,
      scale = [50, 54, 57, 62, 66, 69, 74, 78, 81];
    if (roots)
      for (let i = 0; i < 6; i++)
        this.tone(64 + i * 11, t + i * 0.16, 0.5, 0.03, {
          glide: 1.3,
          attack: 0.1,
          wave: true,
          pan: this.random() - 0.5,
        });
    scale.forEach((n, i) =>
      this.glass(n + 12, t + 0.12 + i * (roots ? 0.13 : 0.07), 0.0085, Math.sin(i * 1.7) * 0.6),
    );
  }
  wake(count: number, kind: Kind) {
    const t = this.c.currentTime + 0.03,
      up = [62, 66, 69, 74, 76, 78, 81, 86, 88, 90];
    this.piano(38, t, 0.12);
    this.piano(50, t, 0.08);
    // Old bronze turns over before it rises.
    if (kind !== "castle" && kind !== "valley")
      for (let i = 0; i < 4; i++)
        this.tone(58 + i * 6, t + 0.5 + i * 0.55, 1.5, 0.05, { glide: 1.24, attack: 0.3, wave: true });
    for (const [i, n] of [50, 57, 62, 66, 69].entries()) this.voices(n, t + 0.1 * i, 9, 0.012, 1);
    up.slice(0, Math.min(10, 6 + count)).forEach((n, i) => {
      this.piano(n, t + 0.3 + i * 0.13, 0.044 - 0.0022 * i, Math.sin(i * 1.4) * 0.5);
      if (i > 2) this.glass(n + 12, t + 0.36 + i * 0.13, 0.01, -Math.sin(i * 1.4) * 0.6);
    });
    for (const [ratio, power] of [
      [1, 1],
      [1.26, 0.3],
      [1.498, 0.34],
      [2.002, 0.36],
      [3.003, 0.12],
    ])
      this.tone(hz(50) * ratio, t + 2.4, 8 / (1 + 0.5 * ratio), 0.045 * power, { attack: 0.02 });
  }
  // Every flame calls with three notes of its own.
  hail(flame: number, near: number, pan = 0) {
    const t = this.c.currentTime + 0.01,
      root = [62, 64, 66, 69, 71, 74][flame % 6];
    [root, root + 7, root + 12].forEach((n, i) => {
      this.glass(n + 12, t + i * 0.16, 0.026 * near, pan);
      this.tone(hz(n), t + i * 0.16, 1.7, 0.03 * near, { attack: 0.03, pan });
    });
  }
  // Steel through the air. Each cut of a combination has a voice of its own.
  sword(cut: "sweep" | "back" | "cleave" | "heavy" = "sweep") {
    const r = this.random(),
      t = this.c.currentTime + 0.008,
      [f, long, level, pan] = {
        sweep: [340, 0.24, 0.026, 0.25],
        back: [410, 0.22, 0.026, -0.25],
        cleave: [250, 0.36, 0.042, 0],
        heavy: [215, 0.42, 0.05, 0.2],
      }[cut];
    this.tone(f + r * 40, t, long, level, { glide: 0.42, attack: long * 0.28, pan, send: 0 });
    this.tone((f + r * 40) * 0.5, t, long * 1.2, level * 0.9, { glide: 0.5, attack: long * 0.3, pan: -pan, send: 0 });
    for (const n of [1, 2.32, 3.77])
      this.tone((cut === "back" ? 1390 : 1240) * n, t + 0.05, 0.5 / n, 0.0045 / n, { attack: 0.02, pan: -pan });
  }
  // The blade lands on something made of shadow, or on what the shadow hid.
  bite(open: boolean, heavy: boolean) {
    const t = this.c.currentTime + 0.004,
      f = heavy ? 392 : 523,
      power = heavy ? 1.5 : 1;
    this.tone(heavy ? 74 : 96, t, heavy ? 0.34 : 0.18, 0.15 * power, { glide: 0.45, attack: 0.003, send: 0 });
    if (!open) {
      // Muffled: most of it goes into the smoke.
      this.tone(196, t, 0.2, 0.05, { glide: 0.55, attack: 0.004, wave: true });
      this.tone(f * 1.5, t, 0.22, 0.008, { attack: 0.003 });
      return;
    }
    for (const [n, level] of [
      [1, 1],
      [1.51, 0.6],
      [2.74, 0.42],
      [4.1, 0.2],
    ])
      this.tone(f * n, t, (heavy ? 1.1 : 0.6) / n ** 0.6, 0.024 * level * power, { attack: 0.002 });
    this.glass(heavy ? 81 : 86, t + 0.02, 0.012 * power, 0.2);
  }
  // A blow turned aside at the last moment. It rings.
  parry() {
    const t = this.c.currentTime + 0.003;
    this.tone(82, t, 0.4, 0.2, { glide: 0.45, attack: 0.002, send: 0 });
    for (const [n, level, long] of [
      [1, 1, 2.4],
      [1.003, 0.7, 2.2],
      [2.01, 0.6, 1.5],
      [2.76, 0.5, 1],
      [4.07, 0.34, 0.6],
      [5.4, 0.22, 0.4],
    ])
      this.tone(1046 * n, t, long, 0.05 * level, { attack: 0.002, pan: (n - 2.5) * 0.12 });
    this.glass(93, t + 0.05, 0.016, 0.3);
  }
  block() {
    const t = this.c.currentTime + 0.003,
      r = this.random() * 30;
    this.tone(104, t, 0.2, 0.15, { glide: 0.55, attack: 0.003, send: 0 });
    for (const n of [1, 1.47, 2.56, 3.9]) this.tone((520 + r) * n, t, 0.42 / n ** 0.5, 0.022 / n, { attack: 0.002 });
  }
  // Its shadow breaks and falls away.
  shatter() {
    const t = this.c.currentTime + 0.01;
    this.tone(220, t, 0.7, 0.07, { glide: 0.32, attack: 0.006, wave: true });
    [98, 93, 90, 86, 81, 78, 74].forEach((n, i) => this.glass(n, t + i * 0.032, 0.013, Math.sin(i * 2.3) * 0.7));
    this.tone(hz(50), t + 0.06, 1.5, 0.05, { attack: 0.03, wave: true });
  }
  // What it is about to do can be heard before it does it.
  tell(kind: "lunge" | "gore" | "orb", long: number, pan = 0) {
    const t = this.c.currentTime + 0.008,
      [f, up, level] = { lunge: [116, 3.1, 0.06], gore: [175, 2.1, 0.05], orb: [262, 2.6, 0.032] }[kind];
    this.tone(f, t, long * 1.15, level, { glide: up, attack: long * 0.8, wave: true, pan });
    this.tone(f * 1.5, t, long * 1.15, level * 0.5, { glide: up, attack: long * 0.85, pan });
    // One bright note as it goes past the point of turning back.
    if (kind !== "orb") this.tone(1480, t + long * 0.68, 0.22, 0.014, { attack: 0.006, pan });
  }
  orb(pan = 0) {
    const t = this.c.currentTime + 0.006;
    this.tone(330, t, 0.6, 0.05, { glide: 0.4, attack: 0.015, wave: true, pan });
    this.tone(660, t, 0.4, 0.014, { glide: 0.5, attack: 0.01, pan });
  }
  dash() {
    const t = this.c.currentTime + 0.004;
    this.tone(300, t, 0.24, 0.05, { glide: 0.36, attack: 0.05, send: 0 });
    this.tone(150, t, 0.28, 0.05, { glide: 0.5, attack: 0.04, wave: true, send: 0 });
  }
  // A held blade has all the fire it can carry.
  ready() {
    const t = this.c.currentTime + 0.004;
    this.glass(86, t, 0.014);
    this.tone(147, t, 0.5, 0.04, { glide: 1.5, attack: 0.04, wave: true });
  }
  strike(stone: boolean) {
    if (stone)
      for (const n of [1, 1.51, 2.74, 4.1]) this.tone(880 * n, 0, 0.7 / n, 0.014 / n, { attack: 0.002 });
    this.tone(stone ? 130 : 96, 0, 0.14, 0.09, { glide: 0.6, attack: 0.004, send: 0 });
  }
  // Through a door and out under another sky.
  cross() {
    const t = this.c.currentTime + 0.02;
    this.tone(147, t, 1.6, 0.05, { glide: 2, attack: 0.3, wave: true });
    [62, 69, 74, 78, 81, 86, 90, 93].forEach((n, i) => this.glass(n, t + i * 0.09, 0.012, i * 0.22 - 0.8));
  }
  // A heavy door meets its frame, and a key turns in it.
  shut() {
    const t = this.c.currentTime + 0.01;
    this.tone(62, t, 0.7, 0.2, { glide: 0.55, attack: 0.004 });
    this.tone(124, t, 0.3, 0.07, { glide: 0.6, attack: 0.003 });
    this.piano(38, t + 0.16, 0.12);
    [50, 57, 62, 66].forEach((n, i) => this.voices(n, t + 0.3 + i * 0.1, 7, 0.009, 1.4));
    [74, 78, 81, 86, 90, 93].forEach((n, i) => this.glass(n, t + 0.34 + i * 0.13, 0.014, 0.8 - i * 0.3));
  }
  // Something light on its feet comes closer.
  lunge() {
    this.tone(150, 0, 0.5, 0.035, { glide: 0.5, attack: 0.12, wave: true });
  }
  // What is left of a shadow once it lets go.
  release() {
    const t = this.c.currentTime + 0.01;
    this.tone(98, t, 0.9, 0.06, { glide: 1.5, attack: 0.02, wave: true });
    [69, 74, 78, 86].forEach((n, i) => this.glass(n, t + 0.05 + i * 0.07, 0.012, i * 0.3 - 0.45));
  }
  stag() {
    const t = this.c.currentTime + 0.05;
    this.glass(86, t, 0.012, 0.3);
    this.glass(93, t + 0.34, 0.01, -0.2);
    this.glass(81, t + 0.7, 0.012, 0.1);
  }
}

// Holds the browser's audio, which may only start after a click.
export class Sound {
  private context: AudioContext | null = null;
  private player: Instrument | null = null;
  play(on: boolean) {
    if (on && !this.context) {
      try {
        this.context = new AudioContext({ latencyHint: "balanced" });
        this.player = new Instrument(this.context);
      } catch {
        this.context = null;
        return;
      }
    }
    if (on) void this.context?.resume().catch(() => {});
    this.player?.enable(on);
  }
  get now() {
    return this.context?.state === "running" ? this.player : null;
  }
  dispose() {
    void this.context?.close().catch(() => {});
    this.context = this.player = null;
  }
}
