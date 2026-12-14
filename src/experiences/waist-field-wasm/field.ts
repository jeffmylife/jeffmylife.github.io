import { createCamera } from "./camera";
import { createRenderer } from "./renderer";

export const defaults = {
  aperture: 34,
  turbulence: 70,
  checks: 3,
  count: 32000,
  paused: false,
};
export type Readout = {
  fps: number;
  ms: number;
  committed: number;
  held: number;
  rejected: number;
};

interface Engine extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  init(): number;
  stats(): number;
  step(
    dt: number,
    count: number,
    radius: number,
    turbulence: number,
    checks: number,
    burst: number,
    x: number,
    y: number,
    z: number,
    pull: number,
  ): number;
  lineEnd(): number;
}

export async function openField(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  onManual: () => void,
  onReadout: (data: Readout) => void,
  onLost: () => void,
) {
  const response = await fetch("/wasm/waist-field.wasm", { signal });
  if (!response.ok) throw new Error("Field unavailable");
  const { instance } = await WebAssembly.instantiate(
    await response.arrayBuffer(),
  );
  signal.throwIfAborted();
  const wasm = instance.exports as Engine;
  const vertices = new Float32Array(wasm.memory.buffer, wasm.init());
  const counts = new Uint32Array(wasm.memory.buffer, wasm.stats(), 3);
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    depth: false,
  });
  if (!gl) throw new Error("WebGL2 unavailable");
  const renderer = createRenderer(gl, vertices.byteLength);
  const camera = createCamera(canvas, () => {
    onManual();
    invalidate();
  });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let settings = defaults;
  let dirty = true,
    visible = false,
    burst = false;
  let dpr = 1,
    last = 0,
    since = 0,
    frames = 0,
    elapsed = 0,
    request = 0;
  // A paused or reduced-motion scene sleeps until input, resize or a theme
  // change. Camera damping may require a few frames after the last gesture.
  function invalidate() {
    dirty = true;
    if (!request && visible && !document.hidden) {
      last = performance.now();
      request = requestAnimationFrame(frame);
    }
  }

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    dpr = Math.min(
      2.5,
      devicePixelRatio,
      Math.sqrt(5200000 / (width * height)),
    );
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    camera.resize(width, height);
    invalidate();
  }
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  window.addEventListener("resize", resize, { signal });
  const theme = new MutationObserver(() => {
    renderer.theme();
    invalidate();
  });
  theme.observe(document.documentElement, { attributeFilter: ["class"] });

  function frame(now: number) {
    request = 0;
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const { count, checks, aperture, turbulence, paused } = settings;
    const moving = camera.update(dt, now, !paused, motion.matches);
    if (!paused || moving) request = requestAnimationFrame(frame);
    const m = camera.magnet;
    const start = performance.now();
    const end = wasm.step(
      paused ? 0 : dt,
      count,
      0.1 + aperture * 0.0055,
      turbulence / 100,
      checks,
      Number(burst),
      m[0],
      m[1],
      m[2],
      camera.pull,
    );
    elapsed += performance.now() - start;
    frames++;
    renderer.draw(camera, vertices, count, wasm.lineEnd(), end, dpr);
    if (now - since >= 600 || (paused && dirty)) {
      const total = counts[0] + counts[1] + counts[2];
      onReadout({
        fps: paused ? 0 : Math.round((frames * 1000) / (now - since)),
        ms: elapsed / frames,
        committed: (counts[0] * 100) / total,
        held: (counts[1] * 100) / total,
        rejected: (counts[2] * 100) / total,
      });
      since = now;
      frames = elapsed = 0;
    }
    dirty = burst = false;
  }

  function schedule() {
    cancelAnimationFrame(request);
    request = 0;
    if (!visible || document.hidden) return;
    since = last = performance.now();
    frames = elapsed = 0;
    request = requestAnimationFrame(frame);
  }
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  visibility.observe(canvas);
  document.addEventListener("visibilitychange", schedule, { signal });
  canvas.addEventListener("webglcontextlost", onLost, { signal });
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(request);
      camera.dispose();
      visibility.disconnect();
      size.disconnect();
      theme.disconnect();
      renderer.dispose();
    },
    { once: true },
  );

  return {
    view(name: Parameters<typeof camera.view>[0]) {
      camera.view(name);
      invalidate();
    },
    pulse() {
      burst = true;
    },
    set(next: typeof defaults) {
      if (settings.paused !== next.paused) schedule();
      settings = next;
      invalidate();
    },
  };
}
