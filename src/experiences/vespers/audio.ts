import { Cue, Move, type Frame } from "./bindings";
import { clamp, randomSequence } from "./forge";

type Voice = "sine" | "triangle" | "bow" | "choir";

// Instruments share a single room response. The attack of a bell, air through
// the nave, and the grit of a blade all use the same seeded noise recording.
class Chapel {
  readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly dry = this.ctx.createGain();
  private readonly noise;
  private readonly bow;
  private readonly choir;
  private readonly random = randomSequence(827);
  private beat = 0;
  private next = 0;
  private active = false;
  private muted = false;
  private ended = false;
  private lastEmpty = 0;

  constructor() {
    const c = this.ctx;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -15;
    limiter.ratio.value = 4.2;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.29;
    this.out.connect(limiter).connect(c.destination);
    this.dry.connect(this.out);
    const hall = c.createConvolver();
    const room = c.createBuffer(2, Math.floor(c.sampleRate * 2.95), c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const a = room.getChannelData(ch);
      for (let i = 0; i < a.length; i++) {
        const t = i / c.sampleRate;
        a[i] =
          t < 0.039
            ? 0
            : (2 * this.random() - 1) * Math.exp(-t * 2.73) * (0.63 + 0.37 * Math.cos(i * 0.0017));
      }
    }
    hall.buffer = room;
    const reverb = c.createGain();
    reverb.gain.value = 0.315;
    this.dry.connect(hall).connect(reverb).connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const hiss = this.noise.getChannelData(0);
    for (let i = 0; i < hiss.length; i++) hiss[i] = 2 * this.random() - 1;
    const wave = (spectrum: number[]) =>
      c.createPeriodicWave(new Float32Array(spectrum.length), Float32Array.from(spectrum));
    this.bow = wave([0, 1, 0.58, 0.34, 0.25, 0.15, 0.12, 0.06, 0.048, 0.024, 0.011, 0.012, 0.006]);
    this.choir = wave([0, 1, 0.28, 0.15, 0.41, 0.68, 0.12, 0.04, 0.09, 0.02, 0.005, 0.024, 0.04, 0.02]);
  }

  private tone(
    freq: number,
    volume: number,
    life: number,
    voice: Voice = "sine",
    attack = 0.008,
    end = freq,
    delay = 0,
    pan = 0,
  ) {
    const c = this.ctx,
      t = c.currentTime + delay,
      osc = c.createOscillator();
    if (voice === "bow" || voice === "choir") osc.setPeriodicWave(this[voice]);
    else osc.type = voice;
    osc.frequency.setValueAtTime(freq, t);
    if (end !== freq) osc.frequency.exponentialRampToValueAtTime(end, t + life * 0.86);
    this.route(osc, volume, t, attack, life, pan);
    osc.start(t);
    osc.stop(t + life + 0.01);
  }

  private route(source: AudioNode, gain: number, t: number, attack: number, life: number, pan: number) {
    const c = this.ctx,
      env = c.createGain();
    env.gain.setValueAtTime(0.00001, t);
    env.gain.linearRampToValueAtTime(gain, t + attack);
    env.gain.exponentialRampToValueAtTime(0.00001, t + life);
    source.connect(env);
    if (Math.abs(pan) > 0.01) {
      const stereo = c.createStereoPanner();
      stereo.pan.value = pan;
      env.connect(stereo).connect(this.dry);
    } else env.connect(this.dry);
  }

  private air(
    freq: number,
    end: number,
    gain: number,
    life: number,
    attack = 0.005,
    pan = 0,
    delay = 0,
    q = 0.8,
  ) {
    const c = this.ctx,
      t = c.currentTime + delay;
    const src = c.createBufferSource(),
      filter = c.createBiquadFilter();
    src.buffer = this.noise;
    src.loop = true;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, t);
    filter.frequency.exponentialRampToValueAtTime(end, t + life * 0.78);
    filter.Q.value = q;
    src.connect(filter);
    this.route(filter, gain, t, attack, life, pan);
    src.start(t, this.random() * 2);
    src.stop(t + life + 0.02);
  }

  private bell(pitch: number, power: number, pan = 0) {
    const overtones = [0.5, 1, 1.201, 1.504, 2.013, 2.563, 3.01, 3.71, 4.139, 5.232, 6.02, 8.61];
    for (let j = 0; j < overtones.length; j++) {
      const f = overtones[j] * pitch;
      this.tone(
        f,
        (power * (j === 1 ? 0.119 : 0.082)) / (1 + j * 0.31),
        4.7 / (1 + 0.23 * j),
        "sine",
        0.003 + this.random() * 0.006,
        f * 0.999,
        0,
        pan,
      );
    }
    this.air(2500, 710, power * 0.19, 0.24, 0.004, pan);
  }
  private drum(weight: number, delay = 0) {
    this.tone(117, 0.38 * weight, 0.95, "sine", 0.004, 32, delay);
    this.tone(69, 0.19 * weight, 1.18, "triangle", 0.015, 37, delay);
    this.air(348, 43, 0.68 * weight, 0.82, 0.007, 0, delay);
    this.air(2400, 390, 0.19 * weight, 0.25, 0.006, 0, delay);
  }
  private scrape(weight: number, pan: number) {
    this.air(6730, 840, 0.49 * weight, 0.39, 0.003, pan);
    for (const f of [461, 771, 1298, 2133, 3632, 5120]) {
      this.tone(f, 0.032 * weight, Math.min(0.72, 738 / f), "sine", 0.002, f * 1.014, 0, pan);
    }
  }

  set(active: boolean, muted: boolean) {
    this.active = active;
    this.muted = muted;
    const c = this.ctx;
    this.out.gain.setTargetAtTime(active && !muted ? 0.62 : 0, c.currentTime, 0.032);
    if (active && !muted && c.state !== "running") void c.resume().catch(() => {});
  }

  start() {
    this.ended = false;
    this.next = this.ctx.currentTime;
    this.beat = 0;
    if (!this.muted) this.bell(117, 1.1);
  }

  score(s: Frame) {
    if (!this.active || this.ended || this.muted) return;
    const t = this.ctx.currentTime;
    if (this.next > t + 0.08) return;
    const beat = this.beat++,
      fierce = s.phase === 2;
    const span = fierce ? 0.48 : 0.67;
    const root = [36.71, 36.71, 38.89, 32.7, 29.135, 30.87, 27.5, 34.648][(beat >> 3) % 8];
    this.next = Math.max(this.next, t) + span;
    if (beat % 8 === 0) {
      // A slow open fifth, slight beating between the two bowed strings.
      for (const n of [1, 2, 2.007, 2.997, 4.01]) {
        this.tone(
          root * n,
          n === 1 ? 0.179 : 0.044,
          span * 14,
          n === 1 ? "sine" : "bow",
          span * 1.45,
          root * n * 1.002,
          0,
          n > 2 ? 0.44 : -0.42,
        );
      }
      this.air(236, 526, 0.18, span * 13.5, span * 3.1, 0.23);
    }
    if (beat % 4 === 0) {
      const note = [8, 6, 6.3496, 6, 5.339, 4.7568, 6, 4][(beat >> 2) % 8];
      for (const d of [-1, 1]) {
        this.tone(root * note + d * 0.9, 0.025, span * 8.8, "choir", span * 1.64, root * note, 0, 0.51 * d);
      }
      if (fierce || beat % 8 === 4) this.drum(fierce ? 0.51 : 0.26);
    }
    if (fierce && beat % 4 !== 0) {
      this.tone(root * (beat % 2 ? 2 : 3), 0.072, 0.68, "bow", 0.041);
      if (beat % 4 === 3) this.drum(0.25, 0.18);
    }
  }

  play(kind: number, amount: number, pan: number) {
    if (this.muted || !this.active) return;
    const p = clamp(pan, -0.9, 0.9);
    switch (kind) {
      case Cue.step:
      case Cue.land:
        this.air(202, 74, 0.37 * amount, 0.3, 0.007, p);
        if (kind === Cue.step && amount > 0.66) this.drum(0.37);
        this.air(1217, 623, 0.09 * amount, 0.21, 0.003, p);
        break;
      case Cue.jump:
      case Cue.dodge:
        this.air(1084, 85, 0.31, 0.52, 0.064, p);
        if (amount === 1 && kind === Cue.dodge) this.tone(492, 0.064, 0.42, "sine", 0.011, 110, 0, p);
        break;
      case Cue.draw:
        if (amount === 2) this.air(330, 1760, 0.21, 0.56, 0.18, p, 0, 5.7);
        else this.scrape(0.57, p);
        break;
      case Cue.scrape:
      case Cue.stab:
      case Cue.swing:
      case Cue.rush:
        this.air(amount === 2 ? 1300 : 1770, 58, 0.76, 0.56, 0.067, p);
        this.tone(162, 0.106, 0.46, "triangle", 0.034, 32, 0, p);
        if (kind === Cue.scrape || kind === Cue.stab) this.scrape(0.43, p);
        break;
      case Cue.strike:
      case Cue.brace:
      case Cue.guardBreak:
        this.scrape(0.9, p);
        this.drum(clamp(Math.abs(amount) / 105, 0.48, 1.18));
        break;
      case Cue.flesh:
        this.drum(0.98);
        this.air(2400, 181, 0.34, 0.48, 0.003, p);
        this.tone(63, 0.22, 1.15, "bow", 0.001, 29);
        break;
      case Cue.cast:
        this.air(824, 95, 0.64, 0.87, 0.037, p);
        this.tone(306 + amount * 88, 0.13, 0.7, "triangle", 0.022, 44);
        break;
      case Cue.rime:
      case Cue.shatter:
      case Cue.spear:
        for (let j = 0; j < 7; j++)
          this.tone(667 + j * 128, 0.033, 0.51, "sine", 0.004, 2539 + j * 170, j * 0.017, p);
        this.air(5327, 827, 0.44, 0.49, 0.023, p);
        break;
      case Cue.storm:
      case Cue.slam:
      case Cue.change:
        this.drum(1.17);
        this.drum(0.6, 0.118);
        this.air(3540, 69, 0.81, 1.51, 0.006, p);
        this.air(209, 59, 0.75, 2.37, 0.13, -p);
        if (kind === Cue.change) this.bell(98, 1.5);
        break;
      case Cue.wave:
        this.air(172, 32, 0.64, 0.92, 0.075, p);
        break;
      case Cue.tell:
        if (amount === Move.choir || amount === Move.litany)
          this.bell(amount === Move.choir ? 207 : 244, 0.71, p);
        else {
          this.air(215, 1819, 0.45, 0.84, 0.28, p, 0, 1.9);
          this.tone(amount === Move.reap ? 132 : 74, 0.137, 0.92, "bow", 0.29, 42, 0, p);
        }
        break;
      case Cue.toll:
        this.bell(145, 0.37, p);
        break;
      case Cue.parry:
      case Cue.perfect:
      case Cue.stagger:
        this.scrape(1.06, p);
        this.bell(kind === Cue.perfect ? 521 : 349, 0.96, p);
        this.drum(0.73);
        break;
      case Cue.heal:
      case Cue.focus:
        for (const [i, n] of [293.66, 440, 587.32].entries())
          this.tone(n, 0.064, 1.15, "sine", 0.02, n, i * 0.057);
        break;
      case Cue.drink:
        this.air(681, 247, 0.19, 0.48, 0.034);
        break;
      case Cue.empty:
        if (this.ctx.currentTime - this.lastEmpty > 0.33) {
          this.air(334, 142, 0.39, 0.15);
          this.lastEmpty = this.ctx.currentTime;
        }
        break;
      case Cue.lose:
      case Cue.win:
        this.ended = true;
        this.bell(kind === Cue.win ? 293.66 : 73.42, 1.19);
        this.drum(0.89);
        this.tone(55, 0.132, 3.5, "bow", 0.176, kind === Cue.win ? 73.42 : 31);
        break;
    }
  }
}

export class AudioScene {
  private chapel?: Chapel;
  private blocked = false;
  muted = false;
  active = false;
  set(active: boolean, muted = this.muted) {
    this.active = active;
    this.muted = muted;
    // Construct the graph only as a consequence of a play/unmute gesture.
    if (!this.chapel && active && !muted && !this.blocked) {
      try {
        this.chapel = new Chapel();
      } catch {
        this.blocked = true;
      }
    }
    this.chapel?.set(active, muted);
  }
  start() {
    this.set(true);
    this.chapel?.start();
  }
  frame(s: Frame) {
    this.chapel?.score(s);
  }
  event(kind: number, amount: number, pan: number) {
    this.chapel?.play(kind, amount, pan);
  }
  dispose() {
    void this.chapel?.ctx.close().catch(() => {});
  }
}
