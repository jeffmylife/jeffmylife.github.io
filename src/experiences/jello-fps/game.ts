import { Input, Phase, S, Sound } from "./abi.mjs";
import { createAudio } from "./audio";
import { attachControls } from "./controls";
import { loadEngine } from "./engine";
import { attachHUD } from "./hud";
import type { TrackState } from "./music";
import { createRenderer } from "./renderer";

export type Mode = "loading" | "ready" | "playing" | "paused" | "breached" | "clear" | "failed";

export type Run = {
  score: number;
  wave: number;
  kills: number;
  accuracy: number;
  cores: number;
  dodges: number;
  cause: number;
};

interface Hooks {
  change(mode: Mode, run: Run): void;
  controller(connected: boolean): void;
  confirm(): void;
  toggleMute(): void;
  soundtrack(state: TrackState): void;
  fallback(): void;
  lost(): void;
}

export async function openGame(root: HTMLElement, signal: AbortSignal, hooks: Hooks) {
  const canvas = root.querySelector("canvas")!;
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  if (!gl) throw new Error("WebGL2 unavailable");
  const sim = await loadEngine(signal);
  const { wasm, state: s } = sim;
  const renderer = createRenderer(gl, sim);
  const hud = attachHUD(root, sim);
  const audio = createAudio(signal, (state) => {
    if (state === "unavailable" && mode === "ready") audio.pause();
    hooks.soundtrack(state);
  });
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const controls = attachControls(
    root,
    canvas,
    signal,
    pause,
    hooks.toggleMute,
    hooks.fallback,
    hooks.controller,
    hooks.confirm,
  );
  let mode: Mode = "ready";
  let visible = false,
    portrait = false,
    request = 0,
    then = 0;
  let frames = 0,
    since = 0,
    elapsed = 0,
    quality = 1,
    slow = 0;
  let pokeUntil = 0;
  let width = 0,
    height = 0;
  let muted = false;
  function change(next: Mode) {
    mode = next;
    hooks.change(mode, {
      score: s[S.score],
      wave: s[S.wave],
      kills: s[S.kills],
      accuracy: Math.round((100 * s[S.hits]) / Math.max(1, s[S.shots])),
      cores: s[S.cores],
      dodges: s[S.dodges],
      cause: s[S.lastDamage],
    });
  }
  function pause() {
    audio.pause();
    if (mode !== "playing") return;
    controls.stop();
    change("paused");
    schedule();
  }
  function schedule() {
    cancelAnimationFrame(request);
    request = 0;
    if (!visible || document.hidden || signal.aborted) return;
    then = since = performance.now();
    frames = elapsed = 0;
    request = requestAnimationFrame(frame);
  }
  function dimensions() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w === 0 || h === 0) return;
    portrait = w / h < 0.98;
    // Cap total fill cost on Retina and 4K displays. Lower it further when
    // a sustained GPU bottleneck would otherwise shorten the simulation.
    const dpr = Math.min(2, Math.max(1.25, devicePixelRatio), Math.sqrt(2400000 / (w * h))) * quality;
    const x = Math.max(1, Math.round(w * dpr)),
      y = Math.max(1, Math.round(h * dpr));
    if (width === x && height === y) return;
    canvas.width = width = x;
    canvas.height = height = y;
    renderer.resize();
  }
  function resize() {
    dimensions();
    schedule();
  }
  function theme() {
    renderer.theme(document.documentElement.classList.contains("dark"));
    schedule();
  }

  function frame(now: number) {
    request = 0;
    const gap = now - then;
    const live = mode === "playing";
    const moving = live || (mode === "ready" && (!motion.matches || now < pokeUntil));
    // Leave high-refresh displays at their native tempo in a run. Limit
    // the idle gallery to 60 Hz and let a reduced-motion gallery sleep.
    if (!live && moving && gap < 15) {
      request = requestAnimationFrame(frame);
      return;
    }
    const dt = Math.max(0, Math.min(0.1, gap / 1000));
    if (gap > 250) {
      // A backgrounded WebView can throttle callbacks even while "visible".
      since = now;
      frames = elapsed = 0;
    }
    then = now;
    const input = controls.sample(dt);
    if (live && mode !== "playing") return; // Controller paused or disconnected.
    if (moving) {
      const start = performance.now();
      const practice = live && !s[S.shots] ? Input.practice : 0;
      wasm.step(dt, input.x, input.z, input.yaw, input.pitch, input.buttons | practice);
      elapsed += performance.now() - start;
      frames++;
      if (live) audio.play(s[S.event], !!s[S.focusing]);
    }
    hud.update(now);
    wasm.pack();
    renderer.draw(dt, portrait, motion.matches, input.yaw, input.pitch);
    if (live && s[S.phase] !== Phase.playing) {
      controls.stop();
      audio.finish(s[S.phase] === Phase.clear);
      change(s[S.phase] === Phase.clear ? "clear" : "breached");
      return;
    }
    if (now - since >= 600 || !moving) {
      const fps = Math.round((1000 * frames) / Math.max(1, now - since));
      hud.stats(fps, frames ? elapsed / frames : 0);
      if (live) {
        slow = fps < 48 ? slow + 1 : 0;
        if (slow >= 2 && quality > 0.55) {
          quality = Math.max(0.55, quality * 0.8);
          dimensions();
          slow = 0;
        }
      }
      since = now;
      frames = elapsed = 0;
    }
    if (moving) request = requestAnimationFrame(frame);
  }

  const sizeObserver = new ResizeObserver(resize);
  const themeObserver = new MutationObserver(theme);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) pause();
    schedule();
  });
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(request);
      sizeObserver.disconnect();
      themeObserver.disconnect();
      visibility.disconnect();
      audio.dispose();
      renderer.dispose();
    },
    { once: true },
  );
  window.addEventListener("resize", resize, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) pause();
      schedule();
    },
    { signal },
  );
  motion.addEventListener("change", schedule, { signal });
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (mode !== "ready" || event.button !== 0) return;
      if (!renderer.poke(event.offsetX / canvas.clientWidth, event.offsetY / canvas.clientHeight)) return;
      pokeUntil = performance.now() + 950;
      if (!request) schedule();
    },
    { signal },
  );
  canvas.addEventListener(
    "webglcontextlost",
    (event) => {
      event.preventDefault();
      hooks.lost();
    },
    { signal },
  );
  sizeObserver.observe(canvas);
  themeObserver.observe(document.documentElement, { attributeFilter: ["class"] });
  visibility.observe(canvas);
  theme();
  dimensions();
  return {
    pause,
    sensitivity: controls.sensitivity,
    music(value: number) {
      audio.music(value);
      if (mode === "ready" && value === 0) audio.pause();
    },
    preview(value: boolean) {
      if (mode !== "ready") return;
      if (value) audio.start();
      else audio.pause();
    },
    mute(value: boolean) {
      muted = value;
      audio.mute(value);
      if (value && mode !== "playing") audio.pause();
      if (!value && mode === "playing") audio.start();
    },
    start(restart: boolean, touch: boolean) {
      if (mode === "playing") return;
      if (restart || mode !== "paused") wasm.reset(false);
      hud.update(performance.now(), true);
      change("playing");
      controls.start(touch);
      if (!muted) audio.start();
      if (restart) audio.play(Sound.wave, false);
      schedule();
    },
    home() {
      controls.stop();
      audio.pause();
      wasm.reset(true);
      change("ready");
      schedule();
    },
  };
}

export type Game = Awaited<ReturnType<typeof openGame>>;
