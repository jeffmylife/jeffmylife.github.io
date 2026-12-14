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
  const warning = voice("triangle"),
    rumble = voice("sine"),
    ping = voice("sine");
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

  function play(events: number, slow: boolean) {
    const now = ctx.currentTime;
    if (focused !== slow) {
      filter.frequency.setTargetAtTime(slow ? 1300 : 16000, now, 0.06);
      focused = slow;
    }
    if (!events) return;
    const pitch = (slow ? 0.55 : 1) * (0.92 + Math.random() * 0.16);
    if (events & Sound.pulse) {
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
    }
    if (events & Sound.seal) {
      chime(now, 382, 1320, 0.28, 0.39);
      harmonic(now + 0.028, 539, 1980, 0.22, 0.42);
    }
    if (events & Sound.glass) {
      chime(now, 1568, 1522, 0.23, 0.41);
      harmonic(now + 0.025, 2349, 2254, 0.15, 0.5);
      bass(now, 167, 38, 0.72, 0.34);
    }
    if (events & Sound.jump) cue(now, 112, 292, 0.13, 0.2);
    if (events & Sound.core) {
      ping(now, 987 * pitch, 1480 * pitch, 0.17, 0.134);
      ping(now + 0.044, 1480 * pitch, 1976 * pitch, 0.12, 0.12);
    }
    if (events & Sound.armor) {
      ping(now, 281, 129, 0.28, 0.15);
      harmonic(now, 1900, 990, 0.09, 0.12);
    }
    if (events & Sound.warning) {
      warning(now, 466, 698, 0.25, 0.2);
      warning(now + 0.24, 466, 932, 0.29, 0.25);
      warning(now + 0.51, 698, 1396, 0.22, 0.26);
    }
    if (events & Sound.sweep) {
      warning(now, 117, 440, 0.27, 0.7);
      warning(now + 0.45, 220, 660, 0.23, 0.63);
    }
    if (events & Sound.impact) {
      rumble(now, 152, 32, 0.91, 0.79);
      hissLevel.gain.cancelScheduledValues(now);
      hissLevel.gain.setValueAtTime(0.22, now);
      hissLevel.gain.exponentialRampToValueAtTime(0.0001, now + 0.49);
    }
    if (events & Sound.dodge) {
      cue(now + 0.025, 740, 1109, 0.16, 0.23);
      cue(now + 0.16, 1109, 1480, 0.12, 0.27);
    }
    if (events & Sound.crown) {
      rumble(now, 97, 39, 0.78, 1.3);
      warning(now + 0.22, 147, 110, 0.43, 0.88);
    }
    if (events & Sound.focus) cue(now, 550, 72, 0.21, 0.43);
    if (events & Sound.breach) {
      cue(now, 204, 82, 0.42, 0.46);
      cue(now + 0.29, 149, 65, 0.36, 0.43);
    }
    if (events & Sound.wave) {
      cue(now, 349.23, 349.23, 0.16, 0.23);
      cue(now + 0.14, 523.25, 523.25, 0.15, 0.4);
    }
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
    finish(clear: boolean) {
      if (muted || !active) return pause();
      active = false;
      score?.set(false, music);
      if (clear) synth?.victory();
      // Let the final chord or breach alarm decay before sleeping the graph.
      tail = window.setTimeout(pause, 940);
    },
    play(events: number, slow: boolean) {
      if (muted) return;
      score?.focus(slow);
      synth?.play(events, slow);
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
