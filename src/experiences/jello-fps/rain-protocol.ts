// Rain Protocol. MIDI pitches from the stereo peaks of all 32 bars of
// the generated track, sampled between kicks on an eighth-note grid.
// prettier-ignore
const lead = [
  68,75,75,63,75,75,65,63, 75,70,65,72,70,65,77,70,
  65,65,68,60,63,60,63,67, 65,65,67,67,63,67,60,65,
  63,72,70,65,63,67,77,63, 70,65,72,60,65,60,60,60,
  72,67,77,67,72,77,65,72, 63,67,63,60,60,60,63,65,
  77,60,65,60,65,65,72,65, 72,65,77,60,77,72,65,72,
  72,65,72,60,72,65,65,72, 65,77,65,60,60,65,77,77,
  72,68,75,75,75,75,68,70, 75,75,75,75,63,68,63,70,
  63,75,63,75,75,75,75,75, 63,75,75,75,75,75,75,75,
  65,65,63,72,60,65,60,72, 65,60,60,60,72,65,77,65,
  65,65,65,65,72,72,60,72, 65,77,65,60,60,72,65,72,
  65,68,63,63,75,68,75,68, 68,63,75,63,70,75,68,63,
  63,63,70,75,63,75,63,75, 75,75,63,75,63,75,75,75,
  65,72,65,72,65,65,65,65, 65,65,65,65,77,77,65,72,
  77,65,65,65,65,65,65,65, 65,65,72,65,65,72,77,72,
  77,68,75,75,75,75,75,63, 75,63,75,63,70,75,63,63,
  75,63,70,63,75,63,75,63, 63,63,70,75,75,75,75,68,
];
const bass = [29, 29, 29, 29, 32, 32, 27, 27];
const pads = [
  [53, 60, 68, 79],
  [56, 63, 70, 72],
  [51, 58, 65, 67],
];
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

// Render the backing once on the browser's audio thread. No sequencer,
// timers or note scheduling are needed during play.
export async function arrange() {
  const beat = 60 / 112;
  const rate = 24000;
  const length = Math.round((lead.length * beat * rate) / 2);
  const ctx = new OfflineAudioContext(2, length, rate);
  const delay = ctx.createDelay();
  const echo = ctx.createGain();
  echo.gain.value = 0.29;
  delay.delayTime.value = beat * 0.75;
  delay.connect(echo).connect(delay);
  echo.connect(ctx.destination);
  const sweep = ctx.createOscillator();
  sweep.frequency.value = 1 / (32 * beat);
  sweep.start();
  function instrument(type: OscillatorType, cutoff: number, pan = 0, cents = 0, attack = 0.004) {
    const wave = ctx.createOscillator();
    wave.type = type;
    wave.detune.value = cents;
    const voice = ctx.createGain();
    voice.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.frequency.value = cutoff;
    if (type === "sawtooth") {
      const depth = ctx.createGain();
      depth.gain.value = cutoff * 0.39;
      sweep.connect(depth).connect(filter.frequency);
    }
    const stereo = ctx.createStereoPanner();
    stereo.pan.value = pan;
    wave.connect(voice).connect(filter).connect(stereo).connect(ctx.destination);
    if (pan) stereo.connect(delay);
    wave.start();
    return (t: number, frequency: number, strength: number, duration: number, end = frequency) => {
      wave.frequency.setValueAtTime(frequency, t);
      if (end !== frequency) wave.frequency.exponentialRampToValueAtTime(end, t + 0.059);
      voice.gain.setValueAtTime(0, t);
      voice.gain.linearRampToValueAtTime(strength, t + attack);
      voice.gain.exponentialRampToValueAtTime(strength * 0.29, t + duration * 0.71);
      voice.gain.linearRampToValueAtTime(0, t + duration);
    };
  }
  const kick = instrument("sine", 1700);
  const snare = instrument("triangle", 2200, -0.12);
  const sub = instrument("sine", 260);
  const saw = instrument("sawtooth", 640, 0, 4);
  const arp = instrument("triangle", 2850, 0.35, 3);
  const arpWide = instrument("sawtooth", 1370, -0.65, -5);
  const chord = pads[0].map((_, i) => instrument("sawtooth", 895, i % 2 ? 0.72 : -0.72, i * 5 - 7, 0.091));
  const drums = ctx.createBuffer(1, length, rate);
  const samples = drums.getChannelData(0);
  let seed = 1706;
  function noise(at: number, gain: number, decay: number) {
    let last = 0;
    for (let i = Math.round(at * rate); gain > 0.0002 && i < length; i++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      samples[i] += gain * (white - 0.64 * last);
      last = white;
      gain *= decay;
    }
  }
  for (let step = 0; step < lead.length; step++) {
    const t = (step * beat) / 2;
    const bar = step < 64 ? 0 : Math.floor(step / 8) % 8;
    const tone = hz(bass[bar]);
    const pitches = pads[bar < 4 ? 0 : bar < 6 ? 1 : 2];
    if (step % 2 === 0) {
      kick(t, 132, 0.61, 0.28, 48);
      noise(t, 0.087, 0.981);
      if (step % 4 === 2) {
        snare(t + 0.009, 223, 0.145, 0.176, 154);
        noise(t, 0.226, 0.9991);
        noise(t + 0.023, 0.089, 0.997);
      }
      for (let i = 0; i < chord.length; i++) chord[i](t + 0.064, hz(pitches[i]), 0.064, beat * 0.85);
    } else {
      noise(t, 0.068, 0.997);
      if (step % 32 >= 29) noise(t + beat / 4, 0.057, 0.995);
    }
    sub(t, tone, step % 2 ? 0.26 : 0.123, beat * 0.49);
    saw(t + 0.018, tone * 2, 0.16, beat * 0.21);
    saw(t + beat / 4 + 0.018, tone * (step % 16 === 15 ? 4 : 2), 0.21, beat * 0.21);
    const strength = (step % 2 ? 0.19 : 0.114) * (step < 64 ? 0.18 + step / 96 : 1);
    arp(t + 0.02, hz(lead[step]), strength, beat * 0.45);
    arpWide(t + 0.026, hz(lead[step]) / 2, strength * 0.47, beat * 0.42);
  }
  const drum = ctx.createBufferSource();
  drum.buffer = drums;
  drum.connect(ctx.destination);
  drum.start();
  const audio = await ctx.startRendering();
  // Taper the first noise transient and delay tail to meet at zero.
  for (let ch = 0; ch < audio.numberOfChannels; ch++) {
    const out = audio.getChannelData(ch);
    for (let i = 0; i < 36; i++) out[i] *= i / 36;
    for (let i = 0; i < 400; i++) out[length - 1 - i] *= i / 400;
  }
  return audio;
}
