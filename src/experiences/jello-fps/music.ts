import { arrange } from "./rain-protocol";

export type TrackState = "idle" | "loading" | "playing" | "unavailable";

export function createScore(
  ctx: AudioContext,
  bus: AudioNode,
  signal: AbortSignal,
  report: (state: TrackState) => void,
) {
  const level = ctx.createGain();
  level.gain.value = 0;
  level.connect(bus);
  let source: AudioBufferSourceNode | undefined;
  let loading = false,
    active = false,
    failed = false,
    slow = false;
  let volume = 0;

  function sync() {
    const enabled = active && volume > 0;
    const now = ctx.currentTime;
    level.gain.setTargetAtTime(enabled ? volume * 1.15 : 0, now, 0.063);
    report(!enabled ? "idle" : source ? "playing" : failed ? "unavailable" : "loading");
  }

  async function load() {
    loading = true;
    failed = false;
    try {
      const track = await arrange();
      if (signal.aborted) return;
      source = ctx.createBufferSource();
      source.buffer = track;
      source.loop = true;
      source.playbackRate.value = slow ? 0.77 : 1;
      source.connect(level);
      level.gain.cancelScheduledValues(ctx.currentTime);
      level.gain.setValueAtTime(0, ctx.currentTime);
      source.start();
    } catch {
      failed = true;
    } finally {
      loading = false;
      if (!signal.aborted) sync();
    }
  }

  function set(enabled: boolean, gain: number) {
    active = enabled;
    volume = gain;
    if (active && volume && !source && !loading) void load();
    sync();
  }
  function focus(value: boolean) {
    if (slow === value) return;
    slow = value;
    source?.playbackRate.setTargetAtTime(value ? 0.77 : 1, ctx.currentTime, 0.12);
  }
  return { set, focus };
}
