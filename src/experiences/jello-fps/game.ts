import { Input, Phase, S, Sound } from "./abi.mjs";
import { createAudio } from "./audio";
import { attachControls } from "./controls";
import { loadEngine } from "./engine";
import type { PadCommand } from "./gamepad";
import { attachHUD } from "./hud";
import type { TrackState } from "./music";
import { createReplay } from "./replay";
import { createRenderer } from "./renderer";

export type Mode = "loading" | "ready" | "playing" | "paused" | "clear" | "replay" | "failed";

export type Run = {
  score: number;
  board: number;
  shots: number;
  chain: number;
  pops: number;
  banks: number;
  par: number;
  seed: number;
  canReplay: boolean;
};

interface Hooks {
  change(mode: Mode, run: Run): void;
  controller(connected: boolean): void;
  menu(command: PadCommand): void;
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
  const replay = createReplay(sim, canvas, signal);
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
    hooks.menu,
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
  let previewId = -1;
  function inspect(board: number, seed = 1) {
    if (mode === "playing" || mode === "replay" || previewId === board) return;
    previewId = board;
    if (board < 0) wasm.endView();
    else wasm.preview(board, seed);
    schedule();
  }
  let width = 0,
    height = 0;
  let muted = false;
  function change(next: Mode) {
    mode = next;
    hooks.change(mode, {
      score: s[S.score],
      board: s[S.board],
      shots: s[S.shots],
      chain: s[S.bestChain],
      pops: s[S.pops],
      banks: s[S.banks],
      par: s[S.par],
      seed: s[S.seed],
      canReplay: replay.available(),
    });
  }
  function exitReplay() {
    if (mode !== "replay") return;
    replay.stop();
    audio.pause();
    change("clear");
    schedule();
  }
  function pause() {
    if (mode === "replay") return exitReplay();
    audio.pause();
    if (mode !== "playing") return;
    controls.stop();
    change("paused");
    schedule();
  }
  function reset(board: number, seed: number) {
    replay.reset();
    wasm.reset(false, board, seed);
    audio.play(Sound.start, false);
    hud.update(performance.now(), true);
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
    const watching = mode === "replay";
    const browsing = previewId >= 0;
    const moving =
      live || watching || ((mode === "ready" || browsing) && (!motion.matches || now < pokeUntil));
    // Leave high-refresh displays at their native tempo in a run. Limit
    // the idle gallery to 60 Hz and let a reduced-motion gallery sleep.
    if (!live && !watching && moving && gap < 15) {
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
    if (watching) {
      const sounds = replay.update(dt, motion.matches);
      if (sounds) audio.play(sounds, true, s[S.chain], s[S.pops]);
      renderer.draw(dt, portrait, motion.matches, 0, 0, true);
      if (replay.ended()) exitReplay();
      else request = requestAnimationFrame(frame);
      return;
    }
    if (browsing) {
      if (moving) wasm.step(dt * 0.72, 0, 0, 0, 0, 0);
      const side = motion.matches ? 0 : Math.sin(s[S.time] * 0.46) * 1.2;
      wasm.observe(side, 2.62, 10.65, -Math.atan2(side, 15.25), 0.096);
      renderer.draw(dt, portrait, motion.matches, 0, 0, true, true);
      if (moving) request = requestAnimationFrame(frame);
      return;
    }
    const input = controls.sample(dt);
    if (live && mode !== "playing") return; // Controller paused or disconnected.
    if (moving) {
      const start = performance.now();
      if (live && input.buttons & Input.retry) reset(s[S.board], s[S.seed]);
      else {
        wasm.step(dt, input.x, input.z, input.yaw, input.pitch, input.buttons);
        if (live) replay.record(dt, input.x, input.z, input.yaw, input.pitch, input.buttons);
      }
      elapsed += performance.now() - start;
      frames++;
      if (live) audio.play(s[S.event], !!s[S.focusing], s[S.chain], s[S.pops]);
    }
    hud.update(now);
    wasm.pack();
    renderer.draw(dt, portrait, motion.matches, input.yaw, input.pitch);
    if (live && s[S.phase] === Phase.clear && s[S.finish] <= 0) {
      controls.stop();
      audio.finish();
      change("clear");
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
      if (mode !== "ready" || previewId >= 0 || event.button !== 0) return;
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
    inspect,
    exitReplay,
    orbit: replay.move,
    freeze: replay.freeze,
    watch() {
      if (mode !== "clear" || !replay.available()) return;
      change("replay");
      replay.begin();
      if (!muted) audio.start();
      hud.stats(0, 0);
      schedule();
    },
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
    start(board: number, seed: number, touch: boolean, resume = false) {
      if (mode === "playing" || mode === "replay") return;
      if (!muted) audio.start();
      if (previewId === board) seed = s[S.seed];
      inspect(-1);
      if (!resume || mode !== "paused") reset(board, seed);
      else hud.update(performance.now(), true);
      change("playing");
      controls.start(touch);
      schedule();
    },
    home() {
      controls.stop();
      audio.pause();
      inspect(-1);
      wasm.reset(true, 0, 1);
      change("ready");
      schedule();
    },
  };
}

export type Game = Awaited<ReturnType<typeof openGame>>;
