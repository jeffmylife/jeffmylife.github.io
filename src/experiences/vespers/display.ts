// Keep the output size stable while the scene and reflection passes
// independently use a smaller region of their allocated render targets.
const profiles = {
  performance: { desktop: 1_080_000, touch: 730_000, minScale: 0.58, maxRatio: 1.65 },
  auto: { desktop: 2_110_000, touch: 1_150_000, minScale: 0.65, maxRatio: 1.65 },
  quality: { desktop: 3_600_000, touch: 1_780_000, minScale: 1, maxRatio: 2 },
};
export type Graphics = keyof typeof profiles;

export class Resolution {
  private smoothWindows = 0;
  private slow = 0;
  private samples = 0;
  scale = 1;

  constructor(readonly mode: Graphics = "auto") {}

  size(w: number, h: number, deviceRatio: number, touch: boolean) {
    const profile = profiles[this.mode];
    const pixels = touch ? profile.touch : profile.desktop;
    const ratio = Math.min(deviceRatio || 1, profile.maxRatio, Math.sqrt(pixels / (w * h)));
    const compact = this.mode === "performance" || (touch && this.mode === "auto");
    return { width: Math.round(w * ratio), height: Math.round(h * ratio), compact };
  }
  sample(elapsed: number) {
    const floor = profiles[this.mode].minScale;
    if (floor === 1 || elapsed <= 0) return false;
    this.slow += elapsed > 0.024 ? 1 : 0;
    this.samples++;
    const sustained = this.slow >= 5 && this.slow * 2 >= this.samples;
    if (this.samples < 32 && !sustained) return false;
    const before = this.scale;
    // Shed work quickly on consecutive misses. Recover detail gradually
    // so one slow frame does not make the image pulse.
    this.smoothWindows = this.slow < 2 ? this.smoothWindows + 1 : 0;
    if (this.slow >= 5) {
      const reduction = sustained || this.slow > 8 ? 0.15 : 0.08;
      this.scale = Math.max(floor, this.scale - reduction);
    } else if (this.smoothWindows >= 6 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.065);
      this.smoothWindows = 0;
    }
    this.samples = this.slow = 0;
    return before !== this.scale;
  }
}

// A saturated GPU can otherwise show several old frames after a parry.
// Poll the oldest outstanding draw without blocking the input or simulation.
export class FrameQueue {
  private pending: WebGLSync[] = [];

  constructor(private readonly gl: WebGL2RenderingContext) {}

  ready(elapsed: number) {
    const { gl, pending } = this;
    if (pending.length < 3) return true;
    // Fail open if a driver keeps reporting a pending fence.
    if (elapsed < 0.1 && gl.clientWaitSync(pending[0], 0, 0) === gl.TIMEOUT_EXPIRED) return false;
    gl.deleteSync(pending.shift()!);
    return true;
  }
  submitted() {
    const mark = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (mark) this.pending.push(mark);
  }
  clear() {
    for (const mark of this.pending) this.gl.deleteSync(mark);
    this.pending.length = 0;
  }
}
