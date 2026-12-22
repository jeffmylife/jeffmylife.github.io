import { Cue, Move, type Frame } from "./bindings";
import { clamp, randomSequence } from "./forge";

type Voice = "sine" | "triangle" | "bow" | "choir" | "horn";

// Instruments share a single room response. The attack of a bell, air through
// the nave, and the grit of a blade all use the same seeded noise recording.
class Chapel {
  readonly ctx = new AudioContext({ latencyHint: "interactive" });
  private readonly out = this.ctx.createGain();
  private readonly dry = this.ctx.createGain();
  private readonly noise;
  private readonly bow;
  private readonly choir;
  private readonly horn;
  private cutSide = 1;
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
    this.choir = wave([0, 1, 0.27, 0.21, 0.38, 0.46, 0.15, 0.031, 0.04, 0.01, 0.005, 0.024, 0.017, 0.02]);
    this.horn = wave([0, 0.63, 0.92, 1, 0.72, 0.41, 0.26, 0.18, 0.11, 0.064, 0.031, 0.023, 0.009]);
    this.weather();
  }

  // Decorrelate the showers on either side of the stereo field. Much
  // slower pressure changes move the wind below the orchestral voices.
  private weather() {
    const c = this.ctx;
    for (const side of [-1, 1]) {
      const src = c.createBufferSource(),
        rain = c.createBiquadFilter(),
        wind = c.createBiquadFilter();
      const wet = c.createGain(),
        low = c.createGain(),
        pan = c.createStereoPanner();
      src.buffer = this.noise;
      src.playbackRate.value = 1 + side * 0.093;
      src.loop = true;
      pan.pan.value = side * 0.78;
      rain.type = "bandpass";
      rain.frequency.value = 3120 + 827 * side;
      rain.Q.value = 0.54;
      wet.gain.value = 0.036;
      wind.type = "lowpass";
      wind.frequency.value = 167;
      wind.Q.value = 2.9;
      low.gain.value = 0.38;
      const pulse = c.createOscillator(),
        pressure = c.createGain();
      pulse.frequency.value = side > 0 ? 0.128 : 0.079;
      pressure.gain.value = 112;
      pulse.connect(pressure).connect(wind.frequency);
      src.connect(rain).connect(wet).connect(pan);
      src.connect(wind).connect(low).connect(pan);
      pan.connect(this.out);
      src.start(0, this.random() * 2);
      pulse.start();
    }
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
    if (voice === "bow" || voice === "choir" || voice === "horn") osc.setPeriodicWave(this[voice]);
    else osc.type = voice;
    osc.frequency.setValueAtTime(freq, t);
    if (end !== freq) osc.frequency.exponentialRampToValueAtTime(end, t + life * 0.86);
    this.route(
      osc,
      volume,
      t,
      attack,
      life,
      pan,
      life > 2 && (voice === "bow" || voice === "choir" || voice === "horn"),
    );
    osc.start(t);
    osc.stop(t + life + 0.01);
  }

  private route(
    source: AudioNode,
    gain: number,
    t: number,
    attack: number,
    life: number,
    pan: number,
    sustain = false,
  ) {
    const c = this.ctx,
      env = c.createGain();
    env.gain.setValueAtTime(0.00001, t);
    env.gain.linearRampToValueAtTime(gain, t + attack);
    if (sustain) {
      env.gain.exponentialRampToValueAtTime(gain * 0.67, t + life * 0.47);
      env.gain.exponentialRampToValueAtTime(gain * 0.071, t + life * 0.86);
    }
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

  // Each impact excites the same inharmonic resonances. A bite against
  // plate damps the high modes, while a parry lets both blades ring.
  private steel(weight: number, pan: number, ringing: boolean) {
    const first = (ringing ? 378 : 202) * (0.955 + 0.087 * this.random());
    const tones = [1, 1.68, 2.527, 3.87, 5.134, 7.62, 10.71, 13.43];
    for (let i = 0; i < tones.length; i++) {
      const freq = first * tones[i];
      const tail = (ringing ? 1.87 : 0.59) / (1 + 0.18 * i);
      this.tone(
        freq,
        (weight * 0.066) / (1 + 0.26 * i),
        tail,
        "sine",
        0.0017,
        freq * 0.997,
        0.0021 * this.random(),
        pan,
      );
      if (i === 1 || i === 3)
        this.tone(freq * 1.006, weight * 0.036, tail * 0.76, "sine", 0.003, freq * 1.003, 0.006, -pan * 0.6);
    }
    this.air(7640, 1210, 0.48 * weight, 0.136, 0.001, pan);
    this.air(1770, 374, 0.72 * weight, 0.22, 0.009, pan, 0.017, 0.93);
    this.air(3560, 792, 0.16 * weight, 0.41, 0.008, -pan, 0.069 + this.random() * 0.027, 1.7);
  }
  private blade(amount: number, pan: number) {
    const giant = amount === 2;
    const weight = giant ? 1.4 : 0.69 + 0.42 * amount;
    const side = giant ? pan : this.cutSide * 0.31;
    if (!giant) this.cutSide *= -1;
    const lift = giant ? 0.1 : 0.063;
    this.air(260, 1390, 0.516 * weight, 0.263, lift, side, 0, 0.56);
    this.air(1610, 89, 0.751 * weight, 0.41, 0.038, -side, lift, 0.88);
    this.air(258, 34, 1.07 * weight, 0.76, 0.041, -side * 0.39, lift + 0.027);
    this.tone(112, 0.15 * weight, 0.56, "sine", 0.07, 39, lift, pan);
    if (giant) this.air(690, 66, 0.48, 1.27, 0.083, pan, 0.064, 2.37);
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
    this.cutSide = -1;
    if (!this.muted) {
      this.bell(117, 1.05);
      this.air(111, 47, 0.65, 3.78, 0.42, -0.38, 0.18);
      this.air(246, 65, 0.56, 2.8, 0.21, 0.73, 0.86);
    }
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
          n === 1 ? 0.163 : 0.032,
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
        this.tone(root * note + d * 0.67, 0.023, span * 8.8, "choir", span * 1.64, root * note, 0, 0.58 * d);
      }
      if (beat % 8 === 4 || fierce) {
        for (const n of [1.495, 2.003, 3.001]) {
          this.tone(
            root * n,
            0.029,
            span * 5.9,
            "horn",
            span * 0.98,
            root * n * 1.003,
            0.05,
            n < 2 ? -0.58 : 0.46,
          );
        }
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
        this.air(3970 + this.random() * 1670, 728, 0.169 * amount, 0.331, 0.013, p, 0.01);
        break;
      case Cue.jump:
      case Cue.dodge:
        this.air(1084, 85, 0.31, 0.52, 0.064, p);
        if (amount === 1 && kind === Cue.dodge) this.air(6300, 1060, 0.37, 0.651, 0.058, p, 0, 2.4);
        break;
      case Cue.draw:
        if (amount === 2) this.air(330, 1760, 0.21, 0.56, 0.18, p, 0, 5.7);
        else this.scrape(0.39, p);
        break;
      case Cue.scrape:
        this.scrape(0.67, p);
        this.air(471, 81, 0.51, 0.31, 0.006, p);
        break;
      case Cue.stab:
        this.air(590, 1890, 0.37, 0.24, 0.052, p);
        this.air(1424, 153, 0.55, 0.31, 0.031, p, 0.079);
        this.scrape(0.36, p);
        break;
      case Cue.swing:
        this.blade(amount, p);
        break;
      case Cue.rush:
        this.air(108, 913, 1.14, 0.71, 0.21, p);
        this.air(1187, 41, 1.07, 1.13, 0.11, -p, 0.31);
        break;
      case Cue.strike:
      case Cue.brace:
      case Cue.guardBreak: {
        const gain = kind === Cue.strike ? clamp(Math.abs(amount) / 105, 0.51, 1.12) : 0.83;
        if (amount >= 0) this.steel(gain, p, kind === Cue.brace);
        else this.air(6770, 1020, 0.68, 0.34, 0.007, p);
        this.drum(gain);
        if (kind === Cue.guardBreak) this.scrape(1.29, p);
        break;
      }
      case Cue.flesh:
        this.drum(0.98);
        this.air(2400, 181, 0.34, 0.48, 0.003, p);
        this.tone(63, 0.22, 1.15, "bow", 0.001, 29);
        break;
      case Cue.cast:
        this.air(824, 95, 0.64, 0.87, 0.037, p);
        this.air(211, 57, 0.69 + amount * 0.46, 0.81, 0.039, p);
        this.tone(91 + amount * 18, 0.114, 0.59, "bow", 0.048, 52);
        break;
      case Cue.rime:
      case Cue.shatter:
      case Cue.spear:
        for (let j = 0; j < 9; j++) {
          const f = (581 + this.random() * 1606) * (j % 3 === 0 ? 1.93 : 1);
          this.tone(
            f,
            0.036,
            0.76,
            "sine",
            0.003,
            f * 0.997,
            j * 0.012,
            clamp(p + this.random() - 0.5, -1, 1),
          );
        }
        this.air(5327, 827, 0.44, 0.49, 0.023, p);
        break;
      case Cue.storm:
      case Cue.slam:
      case Cue.change:
        this.drum(1.17);
        this.drum(0.6, 0.118);
        this.air(3540, 69, 0.81, 1.51, 0.006, p);
        this.air(209, 59, 0.75, 2.37, 0.13, -p);
        if (kind === Cue.change) {
          this.bell(98, 1.5);
          this.tone(73.42, 0.095, 3.4, "horn", 0.126, 73.31, 0.05, 0.58);
          this.tone(110.01, 0.064, 3.3, "horn", 0.13, 109.86, 0.12, -0.63);
        }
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
        this.steel(0.92, p, true);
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
