import { clamp, randomSequence } from "../vespers/forge";
import { bell, greatLantern } from "./places";
import { climate, smooth } from "./lighting";
import type { Vigil } from "./vigil";
import type { Walk } from "./walk";

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const beat = 0.94;

// Two bars to a chord. Low root, then the voices an open hand would reach.
const chords = [
  [38, 57, 62, 66, 69, 76],
  [35, 57, 62, 66, 69, 73],
  [43, 59, 62, 66, 71, 74],
  [45, 57, 62, 64, 69, 76],
  [42, 57, 61, 66, 69, 73],
  [43, 59, 62, 67, 69, 74],
  [40, 59, 62, 67, 71, 78],
  [45, 57, 61, 64, 69, 76],
];
// One long melody. Each woken light lets a little more of it be heard.
const theme = [
  78, 0, 76, 74, 0, 69, 0, 0, 71, 0, 74, 78, 0, 76, 0, 0, 79, 0, 78, 74, 0, 71, 0, 0, 69, 0, 71, 76, 0, 74, 0,
  0, 73, 0, 74, 78, 0, 81, 0, 0, 83, 0, 81, 78, 0, 74, 0, 0, 79, 0, 78, 76, 0, 71, 0, 0, 69, 0, 73, 76, 0, 74,
  0, 0,
];

// A small score for piano, glass and voices. There are no noise loops.
// Every sound is a short tone that begins and ends at silence.
class Chamber {
  private readonly out;
  private readonly wet;
  private readonly room;
  private readonly soft;
  private readonly random = randomSequence(101904);
  private next = 0;
  private step = 0;
  private nextBell = 0;
  private nextStep = 0;
  private nearby = false;

  constructor(private c: AudioContext) {
    const gain = (amount: number) => {
      const g = c.createGain();
      g.gain.value = amount;
      return g;
    };
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.knee.value = 14;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.009;
    limiter.release.value = 0.4;
    limiter.connect(c.destination);
    this.out = gain(0);
    this.out.connect(limiter);
    // The tail darkens as it decays, like a stone room full of cloth.
    const impulse = c.createBuffer(2, Math.floor(c.sampleRate * 4.6), c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const samples = impulse.getChannelData(k);
      let low = 0,
        lower = 0;
      for (let i = 500; i < samples.length; i++) {
        const u = i / samples.length;
        const cut = 1 - Math.exp((-2 * Math.PI * (3400 * (1 - u) ** 2 + 420)) / c.sampleRate);
        low += cut * (this.random() * 2 - 1 - low);
        lower += cut * (low - lower);
        samples[i] = lower * (1 - u) ** 3 * Math.min(1, (i - 500) / 900);
      }
    }
    this.room = c.createConvolver();
    this.room.buffer = impulse;
    this.wet = gain(0.9);
    this.room.connect(this.wet).connect(this.out);
    this.soft = c.createPeriodicWave(new Float32Array(5), [0, 1, 0.17, 0.05, 0.016]);
  }

  enable(on: boolean) {
    this.out.gain.setTargetAtTime(on ? 0.86 : 0, this.c.currentTime, on ? 0.56 : 0.03);
  }

  private tone(
    f: number,
    at: number,
    duration: number,
    level: number,
    { pan = 0, attack = 0.012, glide = 0, wave = false, send = 1 } = {},
  ) {
    const c = this.c,
      osc = c.createOscillator(),
      vol = c.createGain(),
      side = c.createStereoPanner();
    const start = Math.max(at, c.currentTime + 0.012);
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
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  // Felt on strings. High partials fade first and sit slightly sharp.
  private piano(note: number, at: number, level: number, pan = 0) {
    const f = hz(note),
      long = clamp(5.6 - (note - 40) * 0.055, 1.9, 6);
    for (const [n, power] of [
      [1, 1],
      [2.001, 0.36],
      [3.004, 0.13],
      [4.011, 0.05],
      [6.03, 0.013],
    ])
      if (f * n < 5200)
        this.tone(f * n, at, long / n ** 0.62, level * power, { pan, attack: 0.007 + 0.002 * n });
  }
  private glass(note: number, at: number, level: number, pan = 0) {
    this.tone(hz(note), at, 3.2, level, { pan, attack: 0.02 });
    this.tone(hz(note) * 2.756, at, 1.1, level * 0.13, { pan, attack: 0.008 });
  }
  // Three slightly different singers to a note, slow to enter.
  private voices(note: number, at: number, duration: number, level: number, attack = 2.6) {
    for (const [cents, pan] of [
      [-5, -0.55],
      [1, 0.1],
      [6, 0.5],
    ])
      this.tone(hz(note + cents / 100), at, duration, level, { pan, attack, wave: true });
  }

  private strike(level: number, pan: number) {
    for (const [ratio, power] of [
      [0.5, 0.8],
      [1, 1],
      [1.26, 0.3],
      [1.498, 0.36],
      [2.002, 0.4],
      [2.52, 0.12],
      [3.003, 0.16],
      [4.02, 0.06],
    ]) {
      const f = hz(50) * ratio;
      this.tone(f, 0, 14 / (1 + 0.55 * ratio), 0.1 * power * level, { pan, attack: 0.02 });
      this.tone(f + 0.4, 0, 11 / (1 + 0.7 * ratio), 0.05 * power * level, { pan: pan * 0.6, attack: 0.05 });
    }
  }

  // A light wakes. The scale climbs with the star, over a chord that blooms.
  wake(light: number, count: number) {
    const t = this.c.currentTime + 0.03,
      scale = [62, 66, 69, 74, 76, 78, 81, 86, 88, 90, 93];
    const last = light === greatLantern;
    this.piano(38, t, 0.12);
    this.piano(50, t, 0.09);
    for (const [i, n] of [50, 57, 62, 66, 69].entries())
      this.voices(n, t + 0.08 * i, last ? 11 : 6.4, last ? 0.017 : 0.0105, 0.9);
    const n = Math.min(scale.length, 5 + count);
    for (let i = 0; i < n; i++) {
      const at = t + 0.18 + i * 0.105 + i * i * 0.006;
      this.piano(scale[i], at, 0.052 - 0.0025 * i, Math.sin(i * 1.4) * 0.5);
      if (i > 2) this.glass(scale[i] + 12, at + 0.05, 0.012, -Math.sin(i * 1.4) * 0.6);
    }
    if (light === 6 || last) this.strike(0.85, 0.2);
  }

  // Long gliding calls, answered an octave lower.
  whale(power = 1) {
    const t = this.c.currentTime + 0.05;
    for (const [at, f, glide, long, level] of [
      [0, 174, 1.62, 3.6, 0.046],
      [2.7, 292, 0.61, 4.2, 0.04],
      [5.8, 131, 1.26, 5, 0.04],
      [6.1, 262, 1.5, 3.4, 0.015],
    ])
      for (const [n, k] of [
        [1, 1],
        [2, 0.24],
        [3, 0.07],
      ])
        this.tone(f * n, t + at, long, level * k * power, {
          glide,
          attack: long * 0.34,
          pan: 0.35 - at * 0.09,
        });
  }

  // Schedule half a second ahead so a busy frame never bends the tempo.
  score(walk: Walk, vigil: Vigil, aloft: boolean) {
    const c = this.c,
      now = c.currentTime;
    const [x, z, yaw] = walk.view;
    const { church, grove } = climate(x, z);
    const full = Math.max(vigil.dawn, vigil.count / 8);
    this.wet.gain.setTargetAtTime(0.82 + 0.3 * church, now, 0.62);
    if (this.next < now - 0.4) this.next = now + 0.15;
    while (this.next < now + 0.5) {
      const at = this.next,
        i = this.step++;
      const chord = chords[Math.floor(i / 8) % chords.length],
        k = i % 8;
      const human = () => at + this.random() * 0.022;
      const strength = aloft ? 1 : 0.62 + 0.38 * full;
      if (k === 0) {
        this.piano(chord[0], human(), 0.076 * strength, -0.12);
        const voices = aloft || vigil.dawn ? 5 : full > 0.35 || church > 0.4 ? 4 : 3;
        for (let j = 1; j <= voices; j++)
          this.voices(
            chord[j],
            at + j * 0.12,
            beat * 9.6,
            (0.0048 + 0.0042 * full + 0.002 * church) * (aloft ? 1.35 : 1),
          );
        this.tone(hz(chord[0]), at, beat * 9, 0.03 + 0.02 * full, { attack: 1.4, wave: true, send: 0 });
      }
      // The left hand rocks gently and becomes a full arpeggio later on.
      if (k === 3 || k === 5 || (full > 0.3 && k % 2 === 1) || aloft) {
        const n = chord[1 + ((k * 2 + Math.floor(i / 8)) % 5)];
        this.piano(n, human(), (0.026 + 0.012 * this.random()) * strength, 0.25 * Math.sin(i));
      }
      if (aloft) this.piano(chord[1 + ((k * 3 + 2) % 5)] + 12, at + beat * 0.5, 0.017, -0.3 * Math.cos(i));
      const bar = Math.floor(i / 8) % 8;
      const note = theme[i % theme.length];
      if (note && (aloft || bar % 2 === 0 || full > 0.45)) {
        this.piano(note, human(), (aloft ? 0.068 : 0.046) * (0.85 + 0.15 * this.random()), 0.1);
        if (aloft) {
          this.voices(note, at, beat * 2.6, 0.012, 0.22);
          this.piano(note + 12, at + 0.02, 0.014, 0.35);
        }
      }
      if (this.random() < 0.1 + 0.34 * grove + 0.1 * full) {
        const n = chord[2 + Math.floor(this.random() * 4)] + 24;
        this.glass(n, at + this.random() * beat, 0.0075 + 0.005 * grove, this.random() * 1.6 - 0.8);
      }
      this.next += beat * (aloft ? 0.82 : 1);
    }
    if (aloft) return;

    const dist = Math.hypot(bell.x - x, bell.z - z);
    if (dist > 11.4) this.nearby = false;
    if (vigil.awake[6] && (now >= this.nextBell || (!this.nearby && dist < 8.6))) {
      if (this.nextBell) {
        const pan = Math.cos(yaw) * (bell.x - x) + Math.sin(yaw) * (bell.z - z);
        this.strike(0.1 + 0.45 * smooth((35 - dist) / 32), (pan / Math.max(dist, 4)) * 0.84);
      }
      this.nearby = dist < 11.4;
      this.nextBell = now + beat * 32;
    }
    if (walk.distance >= this.nextStep && walk.speed > 0.64) {
      this.nextStep = walk.distance + 1.22 + Math.min(0.61, walk.speed * 0.074);
      // A soft heel, and now and then a flower answering it.
      this.tone(92 + 16 * this.random(), 0, 0.15, 0.05, { attack: 0.012, glide: 0.6, send: 0 });
      if (this.random() < 0.55) {
        const chord = chords[Math.floor(Math.max(0, this.step - 1) / 8) % chords.length];
        this.glass(chord[1 + Math.floor(this.random() * 5)] + 12, 0, 0.0095, this.random() - 0.5);
      }
    }
  }
}

export class Sound {
  private c?: AudioContext;
  private chamber?: Chamber;
  private pending?: number;
  private next = 0;
  private enabled = false;
  play(on: boolean) {
    clearTimeout(this.pending);
    this.enabled = on;
    if (!on) {
      this.chamber?.enable(false);
      this.pending = window.setTimeout(() => {
        void this.c?.suspend().catch(() => {});
      }, 360);
      return;
    }
    if (typeof AudioContext === "undefined") return;
    try {
      const c = (this.c ??= new AudioContext({ latencyHint: "playback" }));
      void c.resume().catch(() => {});
      this.chamber ??= new Chamber(c);
      this.chamber.enable(true);
    } catch {
      // A browser can decline audio on a managed or silent device.
    }
  }
  private get live() {
    return this.enabled && this.c?.state === "running" ? this.chamber : undefined;
  }
  wake(light: number, count: number) {
    this.live?.wake(light, count);
  }
  whale() {
    this.live?.whale();
  }
  morning() {
    this.live?.whale(1.35);
  }
  reset() {
    this.next = 0;
  }
  update(walk: Walk, vigil: Vigil, aloft: boolean) {
    if (this.c && this.live && this.c.currentTime >= this.next) {
      this.next = this.c.currentTime + 0.053;
      this.chamber?.score(walk, vigil, aloft);
    }
  }
  dispose() {
    clearTimeout(this.pending);
    void this.c?.close().catch(() => {});
  }
}
