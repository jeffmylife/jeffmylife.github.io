import { clamp, randomSequence } from "../vespers/forge";
import { bell } from "./places";
import { climate, smooth } from "./lighting";
import type { Walk } from "./walk";

// A small chamber score. The music, steps and bell share a stone-room
// impulse. Weather comes and goes between phrases, leaving room for quiet.
class Chamber {
  private readonly out;
  private readonly wet;
  private readonly room;
  private readonly organ;
  private readonly choir;
  private readonly bass;
  private readonly random = randomSequence(101904);
  private readonly impacts;
  private nextPhrase = 0;
  private nextBell = 0;
  private nextThunder = 10;
  private nextDrop = 2.7;
  private nextStep = 0;
  private phrase = 0;
  private nearby = false;

  constructor(private c: AudioContext) {
    const gain = (amount: number) => {
      const g = c.createGain();
      g.gain.value = amount;
      return g;
    };
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -16;
    limiter.knee.value = 13;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.009;
    limiter.release.value = 0.4;
    limiter.connect(c.destination);
    this.out = gain(0);
    this.out.connect(limiter);
    const impulse = c.createBuffer(2, Math.floor(c.sampleRate * 3.82), c.sampleRate);
    // Only footsteps and distant thunder use this buffer, always as short
    // one-shots. Roll off the treble before shaping each individual impact.
    this.impacts = c.createBuffer(2, Math.floor(c.sampleRate * 3.79), c.sampleRate);
    const smoothing = 1 - Math.exp((-2 * Math.PI * 1600) / c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const samples = impulse.getChannelData(k),
        impact = this.impacts.getChannelData(k);
      let low = 0;
      for (let i = 0; i < impact.length; i++) {
        low += smoothing * (this.random() * 2 - 1 - low);
        impact[i] = low;
      }
      for (let i = 580; i < samples.length; i++) {
        const fade = 1 - i / samples.length;
        samples[i] = (this.random() * 2 - 1) * fade * fade * fade;
      }
    }
    this.room = c.createConvolver();
    this.room.buffer = impulse;
    this.wet = gain(0.66);
    this.room.connect(this.wet).connect(this.out);

    // The upper harmonics carry the chord on small speakers.
    const pipes = c.createPeriodicWave(new Float32Array(6), [0, 1, 0.27, 0.16, 0.06, 0.035]);
    const pad = (notes: number[], level: number, wave?: PeriodicWave) => {
      const g = gain(level);
      g.connect(this.room);
      g.connect(this.out);
      for (const [j, f] of notes.entries()) {
        const osc = c.createOscillator(),
          mix = gain(0.079 / (1 + 0.7 * j));
        const lfo = c.createOscillator(),
          vibrato = gain(0.14 + 0.094 * j);
        lfo.frequency.value = 0.066 + 0.017 * j;
        lfo.connect(vibrato).connect(osc.frequency);
        if (wave) osc.setPeriodicWave(wave);
        osc.frequency.value = f;
        osc.connect(mix).connect(g);
        osc.start();
        lfo.start();
      }
      return g.gain;
    };
    this.organ = pad([73.416, 110, 146.83, 220, 293.66], 0.52, pipes);
    this.bass = pad([48.999, 73.416, 98.07, 147.3], 0, pipes);
    this.choir = pad([146.83, 220, 293.42, 294.18, 349.228, 440.8, 587.2], 0);
  }

  enable(on: boolean) {
    // Fade below -100 dB before the context suspends, even mid-bell.
    this.out.gain.setTargetAtTime(on ? 0.76 : 0, this.c.currentTime, on ? 0.56 : 0.03);
  }
  private note(
    hz: number,
    duration: number,
    strength: number,
    pan: number,
    delay: number,
    attack: number,
    drift = 0,
  ) {
    const c = this.c,
      osc = c.createOscillator(),
      start = c.currentTime + 0.012 + delay;
    osc.frequency.setValueAtTime(hz, start);
    if (drift) osc.frequency.linearRampToValueAtTime(hz + drift, start + duration);
    const gain = c.createGain(),
      panner = c.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    osc.connect(gain).connect(panner);
    panner.connect(this.out);
    panner.connect(this.room);
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(strength, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.000013, start + duration);
    gain.gain.linearRampToValueAtTime(0, start + duration + 0.01);
    osc.start(start);
    osc.stop(start + duration + 0.01);
  }

  private strike(level: number, pan: number) {
    const partials = [
      [0.5, 0.87],
      [1, 0.98],
      [1.201, 0.54],
      [1.506, 0.38],
      [2.002, 0.35],
      [2.697, 0.26],
      [3.003, 0.19],
      [4.071, 0.093],
      [5.491, 0.052],
    ];
    for (const [ratio, power] of partials) {
      const f = 146.83 * ratio;
      this.note(f, 16 / (1 + 0.55 * ratio), 0.098 * power * level, pan, 0, 0.032);
      this.note(f + 0.46, 13 / (1 + 0.73 * ratio), 0.051 * power * level, pan * 0.68, 0.041, 0.074);
    }
  }

  private rustle(hz: number, sec: number, volume: number, q: number) {
    const c = this.c,
      src = c.createBufferSource(),
      tone = c.createBiquadFilter(),
      vol = c.createGain();
    src.buffer = this.impacts;
    tone.type = "lowpass";
    tone.frequency.value = hz;
    tone.Q.value = q;
    const t = c.currentTime + 0.012;
    // The source and its envelope can round to adjacent samples. Start
    // silent so the first sample never escapes at the default gain of 1.
    vol.gain.value = 0;
    vol.gain.setValueAtTime(0, t);
    vol.gain.linearRampToValueAtTime(volume, t + sec * 0.088);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + sec);
    vol.gain.linearRampToValueAtTime(0, t + sec + 0.03);
    src.connect(tone).connect(vol);
    vol.connect(this.out);
    vol.connect(this.room);
    src.start(t, this.random() * 0.41);
    src.stop(t + sec + 0.03);
  }

  mix(walk: Walk) {
    const [x, z, yaw] = walk.view;
    const { church, grove, heat, choir } = climate(x, z),
      c = this.c,
      t = c.currentTime;
    const dist = Math.hypot(bell.x - x, bell.z - z);
    const follow = (gain: AudioParam, value: number) => gain.setTargetAtTime(value, t, 0.62);
    follow(this.organ, 0.55 + 0.16 * church + 0.14 * Math.sin(0.22 * t));
    follow(this.bass, 0.09 + 0.72 * heat + 0.38 * choir);
    follow(this.choir, 0.09 + 0.21 * grove + 0.5 * church + 0.29 * choir);
    follow(this.wet.gain, 0.59 + 0.34 * church);

    if (t >= this.nextPhrase) {
      const tune = [2, 1.7818, 1.4983, 1.3348, 1.4983, 2.3784, 2, 1.12246];
      const f = 146.83 * tune[this.phrase++ % tune.length];
      const amp = 0.048 + 0.014 * grove + 0.026 * church;
      const pan = 0.4 * Math.sin(t * 0.232);
      this.note(f, 15.8, amp, pan, 0.03, 2.78, -0.34);
      this.note(f + 0.52, 14.4, amp * 0.72, -pan, 0.25, 3.28, -0.31);
      this.note(f * 2.004, 9.6, amp * 0.36, pan, 0.08, 1.87, -0.14);
      this.note(f * 3.001, 5.8, amp * 0.18, -pan, 0.13, 0.21, -0.23);
      this.nextPhrase = t + 5.59;
    }
    if (dist > 11.4) this.nearby = false;
    if (t >= this.nextBell || (!this.nearby && dist < 8.6)) {
      this.nearby = dist < 11.4;
      const pan = Math.cos(yaw) * (bell.x - x) + Math.sin(yaw) * (bell.z - z);
      this.strike(0.168 + 0.78 * smooth((35 - dist) / 32), (pan / Math.max(dist, 4)) * 0.84);
      this.nextBell = t + 26;
    }
    if (t >= this.nextThunder) {
      this.rustle(92, 3.3, 0.62 * (1 - 0.72 * church), 4);
      this.nextThunder = t + 19 + 19 * this.random();
    }
    if (t >= this.nextDrop && church < 0.5 && heat < 0.5) {
      const f = [587.33, 733.38, 880, 1174.66][Math.floor(this.random() * 4)];
      this.note(f, 1.45 + 2.13 * grove, 0.008 + 0.011 * grove, this.random() * 1.6 - 0.8, 0.08, 0.023);
      this.nextDrop = t + 1.34 + 2.8 * (1 - grove) + this.random() * 2.97;
    }
    if (walk.distance >= this.nextStep && walk.speed > 0.64) {
      this.nextStep = walk.distance + 1.22 + Math.min(0.61, walk.speed * 0.074);
      this.rustle(149 + 67 * this.random(), 0.214, 0.289, 1);
      this.rustle(790 + grove * 540, 0.18, 0.029 + grove * 0.015, -3);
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
  update(walk: Walk) {
    if (this.enabled && this.c && this.c.currentTime >= this.next) {
      this.next = this.c.currentTime + 0.053;
      this.chamber?.mix(walk);
    }
  }
  dispose() {
    clearTimeout(this.pending);
    void this.c?.close().catch(() => {});
  }
}
