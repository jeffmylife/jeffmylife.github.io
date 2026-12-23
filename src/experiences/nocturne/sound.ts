import { clamp, randomSequence } from "../vespers/forge";
import { bell } from "./places";
import { climate, smooth } from "./lighting";
import type { Walk } from "./walk";

// A small chamber score. All voices share a stereo stone-room impulse,
// but the rain, footsteps and resonating bell also have a dry path.
class Chamber {
  private readonly out;
  private readonly wet;
  private readonly room;
  private readonly air;
  private readonly wind;
  private readonly ash;
  private readonly organ;
  private readonly choir;
  private readonly bass;
  private readonly pond;
  private readonly random = randomSequence(101904);
  private readonly noise;
  private nextPhrase = 0;
  private nextBell = 0;
  private nextThunder = 10;
  private nextDrop = 0;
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
    this.noise = c.createBuffer(2, Math.floor(c.sampleRate * 3.79), c.sampleRate);
    for (let k = 0; k < 2; k++) {
      const samples = impulse.getChannelData(k),
        noise = this.noise.getChannelData(k);
      for (let i = 0; i < noise.length; i++) noise[i] = this.random() * 2 - 1;
      for (let i = 580; i < samples.length; i++) {
        const fade = 1 - i / samples.length;
        samples[i] = (this.random() * 2 - 1) * fade * fade * fade;
      }
    }
    this.room = c.createConvolver();
    this.room.buffer = impulse;
    this.wet = gain(0.66);
    this.room.connect(this.wet).connect(this.out);

    const loop = (mode: BiquadFilterType, hz: number, q: number) => {
      const voice = c.createBufferSource(),
        tone = c.createBiquadFilter(),
        g = gain(0);
      tone.type = mode;
      tone.frequency.value = hz;
      tone.Q.value = q;
      voice.buffer = this.noise;
      voice.loop = true;
      voice.connect(tone).connect(g).connect(this.out);
      voice.start(c.currentTime, this.random() * 2.4);
      return g.gain;
    };
    this.air = loop("highpass", 3100, 0.42);
    this.wind = loop("lowpass", 437, -1);
    this.ash = loop("bandpass", 1520, 0.37);
    this.pond = loop("bandpass", 694, 0.91);
    const pad = (notes: number[], level: number) => {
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
        osc.frequency.value = f;
        osc.connect(mix).connect(g);
        osc.start();
        lfo.start();
      }
      return g.gain;
    };
    this.organ = pad([73.416, 110, 146.83, 220, 293.66], 0.52);
    this.bass = pad([48.999, 73.416, 98.07, 147.3], 0);
    this.choir = pad([146.83, 220, 293.42, 294.18, 349.228, 440.8, 587.2], 0);
  }

  enable(on: boolean) {
    this.out.gain.setTargetAtTime(on ? 0.76 : 0, this.c.currentTime, on ? 0.56 : 0.055);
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
      start = c.currentTime + delay;
    osc.frequency.value = hz;
    if (drift) osc.frequency.linearRampToValueAtTime(hz + drift, start + duration);
    const gain = c.createGain(),
      panner = c.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    osc.connect(gain).connect(panner);
    panner.connect(this.out);
    panner.connect(this.room);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(strength, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.000013, start + duration);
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
    src.buffer = this.noise;
    tone.type = "lowpass";
    tone.frequency.value = hz;
    tone.Q.value = q;
    const t = c.currentTime;
    vol.gain.setValueAtTime(0, t);
    vol.gain.linearRampToValueAtTime(volume, t + sec * 0.088);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + sec);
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
    follow(this.wind, (0.329 + 0.089 * Math.sin(t * 0.287)) * (1 - 0.81 * church));
    follow(this.air, 0.022 * (1 - 0.97 * church) * (1 - 0.74 * heat));
    follow(this.ash, 0.076 * heat);
    follow(this.pond, 0.119 * grove);
    follow(this.organ, 0.68 + 0.19 * church + 0.14 * Math.sin(0.22 * t));
    follow(this.bass, 0.11 + 0.86 * heat + 0.49 * choir);
    follow(this.choir, 0.04 + 0.236 * grove + 0.61 * church + 0.33 * choir);
    follow(this.wet.gain, 0.59 + 0.34 * church);

    if (t >= this.nextPhrase) {
      const tune = [2, 1.7818, 1.4983, 1.3348, 1.4983, 2.3784, 2, 1.12246];
      const f = 146.83 * tune[this.phrase++ % tune.length];
      const amp = 0.024 + 0.022 * grove + 0.029 * church;
      const pan = 0.4 * Math.sin(t * 0.232);
      this.note(f, 15.8, amp, pan, 0.03, 3.59, -0.34);
      this.note(f + 0.52, 14.4, amp * 0.73, -pan, 0.25, 3.88, -0.31);
      this.note(f * 2.004, 10.6, amp * 0.26, pan, 0.08, 2.97, -0.14);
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
    if (t >= this.nextDrop && grove > 0.39) {
      const f = [587.33, 733.38, 880, 1174.66][Math.floor(this.random() * 4)];
      this.note(f, 3.58, 0.019 * grove, this.random() * 1.6 - 0.8, 0.08, 0.014);
      this.nextDrop = t + 1.34 + this.random() * 2.97;
    }
    if (walk.distance >= this.nextStep && walk.speed > 0.64) {
      this.nextStep = walk.distance + 1.22 + Math.min(0.61, walk.speed * 0.074);
      this.rustle(149 + 67 * this.random(), 0.214, 0.289, 1);
      this.rustle(1002 + grove * 2300, 0.23, 0.039 + grove * 0.033, -2);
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
