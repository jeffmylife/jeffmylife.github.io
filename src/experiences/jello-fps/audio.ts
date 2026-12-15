import { Sound } from "./abi.mjs";
import { createScore, type TrackState } from "./music";

// Distant rain and the higher resonant ticks of drops on the deck. Bake a
// short stereo texture once so the individual drops need no audio nodes.
function makeRain(ctx: AudioContext, bus: AudioNode) {
  const buffer = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate);
  for (let i = 0; i < 2; i++) {
    const channel = buffer.getChannelData(i);
    let wash = 0;
    for (let j = 0; j < channel.length; j++) {
      wash = wash * 0.93 + (Math.random() - 0.5) * 0.025;
      channel[j] = wash;
    }
    for (let j = 0; j < 560; j++) {
      const at = Math.floor(Math.random() * channel.length);
      const f = ((470 + 3300 * Math.random()) * 2 * Math.PI) / ctx.sampleRate;
      let gain = 0.053 * Math.random() ** 3;
      for (let k = 0; k < 800; k++) {
        channel[(at + k) % channel.length] += Math.sin(k * f) * gain;
        gain *= 0.989;
      }
    }
  }
  const rain = ctx.createBufferSource();
  rain.buffer = buffer;
  rain.loop = true;
  rain.connect(bus);
  rain.start();
}

// Keep a small synth graph alive for a run. Voices are retriggered by
// scheduling AudioParams, with no buffer or node construction on a hit.
function synthesizer(ctx: AudioContext) {
  const master = ctx.createGain();
  master.gain.value = 0.38;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 16000;
  filter.connect(master).connect(ctx.destination);
  makeRain(ctx, filter);

  function voice(type: OscillatorType) {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    oscillator.type = type;
    oscillator.connect(gain).connect(filter);
    oscillator.start();
    return (time: number, start: number, end: number, volume: number, duration: number) => {
      oscillator.frequency.cancelScheduledValues(time);
      oscillator.frequency.setValueAtTime(start, time);
      oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
      gain.gain.cancelScheduledValues(time);
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(volume, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
      gain.gain.setValueAtTime(0, time + duration + 0.001);
    };
  }

  const pulse = voice("triangle"),
    bass = voice("sine");
  const splash = voice("sine"),
    bubble = voice("sine");
  const chime = voice("sine"),
    harmonic = voice("sine");
  const cue = voice("triangle");
  const rumble = voice("sine"),
    ping = voice("sine");
  // A short F minor pentatonic run fits the backing. Stagger simultaneous
  // pops so a cascade is heard as an ascending arpeggio rather than a click.
  const tones = [
    349.23, 415.3, 466.16, 523.25, 622.25, 698.46, 830.61, 932.33, 1046.5, 1244.51, 1396.91, 1661.22, 1864.66,
    2093,
  ];
  const notes = Array.from({ length: 8 }, () => voice("sine"));
  let nextNote = 0,
    index = 0,
    previousPops = 0;
  const hiss = ctx.createBufferSource();
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  hiss.buffer = noise;
  hiss.loop = true;
  const hissLevel = ctx.createGain();
  hissLevel.gain.value = 0;
  const hissFilter = ctx.createBiquadFilter();
  hissFilter.type = "bandpass";
  hissFilter.frequency.value = 2800;
  hiss.connect(hissFilter).connect(hissLevel).connect(filter);
  hiss.start();
  let focused = false;

  function play(events: number, slow: boolean, chain = 0, pops = 0) {
    const now = ctx.currentTime;
    if (focused !== slow) {
      filter.frequency.setTargetAtTime(slow ? 1300 : 16000, now, 0.06);
      focused = slow;
    }
    if (!events) return;
    if (events & Sound.start) {
      nextNote = now;
      previousPops = 0;
      for (const note of notes) note(now, 440, 440, 0.0001, 0.002);
    }
    const pitch = (slow ? 0.55 : 1) * (0.92 + Math.random() * 0.16);
    if (events & Sound.launch) {
      pulse(now, 665, 58, 0.38, 0.106);
      bass(now, 161, 40, 0.57, 0.145);
      hissLevel.gain.cancelScheduledValues(now);
      hissLevel.gain.setValueAtTime(0.2, now);
      hissLevel.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    }
    if (events & Sound.hit) {
      splash(now + 0.012, 125 * pitch, 487 * pitch, 0.44, 0.105);
      bubble(now + 0.046, 278 * pitch, 144 * pitch, 0.42, 0.146);
    }
    if (events & Sound.pop) {
      splash(now + 0.012, 537 * pitch, 48 * pitch, 0.64, 0.211);
      bubble(now + 0.04, 221 * pitch, 895 * pitch, 0.44, 0.13);
      bubble(now + 0.115, 147 * pitch, 590 * pitch, 0.36, 0.13);
      const added = Math.max(1, pops - previousPops);
      previousPops = pops;
      for (let k = added; k > 0; k--) {
        const freq = tones[Math.min(tones.length - 1, Math.max(0, chain - k))];
        const when = Math.max(now, nextNote);
        notes[index](when, freq * 1.012, freq, 0.24, 0.37);
        index = (index + 1) % notes.length;
        nextNote = when + 0.046;
      }
    }
    if (events & Sound.split) {
      chime(now, 311, 1128, 0.29, 0.32);
      harmonic(now + 0.03, 466, 1661, 0.2, 0.37);
      rumble(now, 125, 34, 0.71, 0.32);
    }
    if (events & Sound.boost) harmonic(now, 523.25, 1567.98, 0.24, 0.38);
    if (events & Sound.jump) cue(now, 112, 292, 0.13, 0.2);
    if (events & Sound.bank) ping(now, 830, 698, 0.18, 0.16);
    if (events & Sound.gold) {
      rumble(now, 161, 35, 0.77, 0.45);
      hissLevel.gain.cancelScheduledValues(now);
      hissLevel.gain.setValueAtTime(0.12, now);
      hissLevel.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    }
    if (events & (Sound.buds | Sound.linked)) harmonic(now, 2093, 523, 0.14, 0.24);
    if (events & Sound.portal) {
      cue(now, 176, 1661, 0.16, 0.22);
      ping(now + 0.07, 524, 1046, 0.14, 0.28);
    }
    if (events & Sound.focus) cue(now, 550, 104, 0.13, 0.32);
    if (events & Sound.start) cue(now, 261.63, 523.25, 0.1, 0.19);
  }
  function victory() {
    const now = ctx.currentTime;
    chime(now, 349.23, 349.23, 0.24, 0.65);
    harmonic(now + 0.11, 523.25, 523.25, 0.23, 0.61);
    cue(now + 0.23, 698.46, 698.46, 0.18, 0.61);
  }
  return { master, filter, play, victory };
}

export function createAudio(signal: AbortSignal, report: (state: TrackState) => void) {
  let ctx: AudioContext | undefined;
  let synth: ReturnType<typeof synthesizer> | undefined;
  let score: ReturnType<typeof createScore> | undefined;
  let muted = false,
    active = false,
    music = 0.55;
  let tail = 0;
  function start() {
    window.clearTimeout(tail);
    if (muted || !window.AudioContext) {
      if (!muted) report("unavailable");
      return;
    }
    try {
      if (!ctx) {
        ctx = new AudioContext();
        synth = synthesizer(ctx);
        score = createScore(ctx, synth.filter, signal, report);
      }
      active = true;
      if (ctx.state !== "running")
        void ctx.resume().catch(() => {
          if (!signal.aborted && active) report("unavailable");
        });
      score?.set(true, music);
    } catch {
      report("unavailable");
    }
  }
  function pause() {
    window.clearTimeout(tail);
    active = false;
    synth?.play(0, false);
    score?.focus(false);
    score?.set(false, music);
    if (ctx && ctx.state !== "closed") void ctx.suspend().catch(() => {});
  }
  return {
    start,
    pause,
    finish() {
      if (muted || !active) return pause();
      active = false;
      score?.set(false, music);
      synth?.victory();
      // Let the final chord decay before sleeping the graph.
      tail = window.setTimeout(pause, 940);
    },
    play(events: number, slow: boolean, chain = 0, pops = 0) {
      if (muted) return;
      score?.focus(slow);
      synth?.play(events, slow, chain, pops);
    },
    mute(value: boolean) {
      muted = value;
      if (ctx && synth) synth.master.gain.setTargetAtTime(value ? 0 : 0.38, ctx.currentTime, 0.012);
    },
    music(value: number) {
      music = value;
      score?.set(active && !muted, music);
    },
    dispose() {
      window.clearTimeout(tail);
      if (ctx) void ctx.close().catch(() => {});
    },
  };
}
