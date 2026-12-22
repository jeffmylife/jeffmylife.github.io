import { DefaultLoadingManager } from "three";
import { Action, bind, Cue, Move, Presentation, type Frame, type World } from "./bindings";
import { AudioScene } from "./audio";
import { Input, type Device, type MenuCommand } from "./input";
import { Arena, loadTextures } from "./scene";
import { clamp } from "./forge";
import { entranceTicks, Replay, warmupTicks } from "./replays";

export type Outcome = {
  won: boolean;
  time: number;
  left: number;
  phase: number;
  best: number;
  hits: number;
  evades: number;
  deflects: number;
  tip: string;
};
export type Events = {
  device: (kind: Device) => void;
  menu: (command: MenuCommand) => void;
  paused: () => void;
  takeover: () => void;
  finish: (result: Outcome) => void;
  fail: (error: Error) => void;
};

const advice: Record<number, string> = {
  [Move.cleave]: "Step to the side as the scythe comes down. Strike while it’s buried.",
  [Move.reap]: "Jump the low sweep or roll through it. In the second phase, wait for the return cut.",
  [Move.procession]: "When the charge lane stops tracking you, dodge across it.",
  [Move.vault]: "Leave the landing seal, then jump the expanding ring.",
  [Move.litany]: "Keep moving across the seals. The last spear falls after the casting ends.",
  [Move.choir]: "Roll through the crescents. A timed sword parry sends one back.",
  [Move.ascend]: "Jump the expanding wave as it reaches you. It passes through a sword guard.",
  [Move.returnCut]: "The second sweep comes back from the other side. Save stamina for it.",
};

function finish(s: Frame, practice: boolean): Outcome {
  const won = s.result === 1;
  let best = 0;
  const id = "vespers.fastest." + (s.mage ? "mage" : "sword");
  try {
    best = Number(localStorage.getItem(id)) || 0;
    if (won && !practice && (!best || best > s.time)) {
      best = s.time;
      localStorage.setItem(id, String(best));
    }
  } catch {
    /* Storage may be disabled on a borrowed device. */
  }
  return {
    won,
    time: s.time,
    phase: s.phase,
    best: best || s.time,
    deflects: s.deflects,
    evades: s.evades,
    hits: s.hits,
    left: Math.ceil((s.bossHP / s.maxHP) * 100),
    tip: advice[s.wound] ?? "Let the blow pass before you commit. The longest recovery follows a leap.",
  };
}

// The action bars are ordinary labelled HTML. Update their fills in place,
// keeping per-frame combat out of React's render cycle.
function meters(root: HTMLElement) {
  const one = (sel: string) => root.querySelector<HTMLElement>(sel)!;
  const bar = (name: string) => {
    const fill = one('[data-meter="' + name + '"]');
    let previous = -1;
    return (value: number) => {
      const rounded = Math.round(clamp(value) * 1000);
      if (previous !== rounded) fill.style.transform = "scaleX(" + rounded / 1000 + ")";
      previous = rounded;
    };
  };
  const health = bar("hp"),
    stamina = bar("stamina"),
    mana = bar("mana"),
    boss = bar("boss"),
    poise = bar("poise"),
    charge = bar("charge");
  const life = one("[data-life]"),
    flask = one("[data-flasks]"),
    subtitle = one("[data-epithet]"),
    callout = one("[data-callout]");
  const feedback = one("[data-damage]"),
    trail = bar("trail");
  const controls = Array.from(root.querySelectorAll<HTMLElement>("[data-command]"));
  let loss = 0,
    linger = 0,
    old = 1,
    msg = "",
    duration = 0;
  function label(node: HTMLElement, s: string) {
    if (node.textContent !== s) node.textContent = s;
  }
  function say(text: string, time: number) {
    msg = text;
    duration = time;
  }
  return {
    reset() {
      loss = linger = duration = 0;
      old = 1;
    },
    cue(n: number, amount: number) {
      if (n === Cue.strike) {
        loss += Math.round(Math.abs(amount));
        linger = 1.15;
      } else if (n === Cue.perfect) say("Perfect evade", 0.68);
      else if (n === Cue.shatter) say("Shatter", 0.76);
      else if (n === Cue.parry) say("Parry  ·  Riposte", 1.25);
      else if (n === Cue.guardBreak) say("Guard broken", 0.78);
      else if (n === Cue.heal) say("Restored", 0.65);
      else if (n === Cue.stagger) say("Stance broken", 1.3);
    },
    paint(s: Frame, dt: number) {
      const hp = s.bossHP / s.maxHP;
      health(s.hp / 100);
      stamina(s.stamina / 100);
      mana(s.mana / 100);
      boss(hp);
      poise(s.poise);
      charge(s.action === Action.charge ? s.power : 0);
      old = Math.max(hp, old - dt * (linger > 0.91 ? 0 : 0.21));
      trail(old);
      label(life, String(Math.ceil(s.hp)));
      label(flask, String(s.flasks));
      label(subtitle, s.phase === 1 ? "the Hollow Saint" : "the Choir of Ash");
      if (linger > 0) linger -= dt;
      else loss = 0;
      label(feedback, loss ? String(loss) : "");
      duration = Math.max(0, duration - dt);
      label(
        callout,
        duration > 0
          ? msg
          : s.action === Action.mend
            ? "Mending"
            : s.move === Move.stagger
              ? "Stance broken"
              : "",
      );
      if (root.dataset.phase !== String(s.phase)) root.dataset.phase = String(s.phase);
      if (root.dataset.charging !== String(s.action === Action.charge))
        root.dataset.charging = String(s.action === Action.charge);
      if (root.dataset.guarding !== String(s.action === Action.guard))
        root.dataset.guarding = String(s.action === Action.guard);
      for (const el of controls) {
        const cmd = el.dataset.command;
        const cd =
          cmd === "dash" ? s.rollCD : cmd === "secondary" ? s.iceCD : cmd === "special" ? s.stormCD : 0;
        const empty =
          cmd === "heal"
            ? s.flasks === 0
            : cmd === "dash"
              ? s.stamina < 25
              : cmd === "secondary"
                ? s.mage
                  ? s.mana < 19
                  : s.stamina < 15
                : cmd === "special"
                  ? s.mage
                    ? s.mana < 34
                    : s.stamina < 7
                  : cmd === "primary"
                    ? !s.mage && s.stamina < 21
                    : false;
        const status =
          cd > 0 ? "cooling" : empty ? "empty" : cmd === "special" && s.counter > 0 ? "counter" : "ready";
        if (el.dataset.state !== status) el.dataset.state = status;
        const countdown = cd > 0 ? String(Math.ceil(cd)) : "";
        if (el.dataset.timer !== countdown) el.dataset.timer = countdown;
      }
    },
  };
}

const step = 1 / 120;
export class Game {
  private readonly meter;
  private readonly presentation;
  private readonly audio = new AudioScene();
  private readonly input;
  private readonly watch;
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private readonly listeners = new AbortController();
  private raf = 0;
  private clock = 0;
  private debt = 0;
  private intro = 0;
  private entered = false;
  private replay: Replay | null = null;
  private practice = false;
  private scale = 1;
  private smoothWindows = 0;
  private slow = 0;
  private samples = 0;
  private active = false;
  private mode: "title" | "paused" | "playing" | "over" = "title";
  private lost = false;
  private disposed = false;

  constructor(
    private readonly root: HTMLElement,
    private readonly world: World,
    private readonly arena: Arena,
    private readonly events: Events,
  ) {
    this.meter = meters(root);
    this.presentation = new Presentation(world);
    this.input = new Input(
      root,
      () => this.active,
      (device) => {
        events.device(device);
        this.resize();
      },
      events.menu,
      () => {
        if (this.intro <= 0) return false;
        this.skipOpening();
        return true;
      },
    );
    events.device(this.input.device);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(root);
    const opts = { signal: this.listeners.signal };
    const pause = () => this.pause();
    window.addEventListener("blur", pause, opts);
    document.addEventListener(
      "visibilitychange",
      () => {
        if (document.hidden) pause();
      },
      opts,
    );
    this.arena.renderer.domElement.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        this.lost = true;
        this.stop();
        events.fail(new Error("The graphics device disconnected. Reload the arena to play again."));
      },
      opts,
    );
    this.resize();
    // Warm the shaders under the title screen, including both character rigs.
    for (const path of [1, 0]) {
      world.wasm.restart(path, 1);
      world.wasm.snapshot();
      arena.reset();
      arena.render(world, 0, this.input.device === "touch");
    }
    this.raf = requestAnimationFrame(this.frame);
  }
  private resize() {
    const w = this.root.clientWidth,
      h = this.root.clientHeight;
    if (!w || !h || this.disposed) return;
    const mobile = this.input.device === "touch";
    const ratio =
      Math.min(window.devicePixelRatio || 1, 1.65, Math.sqrt((mobile ? 1150000 : 2110000) / (w * h))) *
      this.scale;
    this.arena.resize(Math.round(w * ratio), Math.round(h * ratio), this.scale < 0.83 || mobile);
    if (this.mode === "paused" || this.mode === "over") this.draw(0);
  }
  private quality(dt: number) {
    if (dt > 0.12 || dt <= 0) return;
    this.slow += dt > 0.024 ? 1 : 0;
    if (++this.samples < 32 && this.slow < 9) return;
    const before = this.scale;
    // Shed excess pixels during the entrance. Recover detail only after
    // several uninterrupted windows to avoid reallocating on every strike.
    this.smoothWindows = this.slow < 2 ? this.smoothWindows + 1 : 0;
    if (this.slow > 5) this.scale = Math.max(0.56, this.scale - (this.slow > 8 ? 0.14 : 0.08));
    else if (this.smoothWindows >= 11 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.05);
      this.smoothWindows = 0;
    }
    if (before !== this.scale) this.resize();
    this.samples = this.slow = 0;
  }
  private frame = (now: number) => {
    if (this.disposed || this.lost) return;
    this.input.pollPad();
    if (this.active) {
      const elapsed = this.clock === 0 ? step : (now - this.clock) / 1000;
      this.quality(elapsed);
      const dt = clamp(elapsed, 0, 0.1);
      this.clock = now;
      this.debt += dt;
      while (this.debt >= step) {
        if (this.debt < 2 * step) this.presentation.capture();
        this.advance();
        this.debt -= step;
      }
      const s = this.world.frame;
      this.audio.frame(s);
      this.draw(dt);
      if (s.result && s.ended > 1.52) {
        this.stop();
        this.mode = "over";
        this.events.finish(finish(s, this.practice));
      }
    }
    this.raf = requestAnimationFrame(this.frame);
  };
  private skipOpening() {
    // During a replay preserve the same starting pose and seed, even when
    // the camera move is skipped or reduced motion is enabled.
    if (this.replay && this.intro) {
      for (let i = 0; i < this.intro; i++) this.world.wasm.entrance();
      this.world.wasm.snapshot();
      this.presentation.capture();
    }
    this.intro = 0;
    this.root.dataset.entrance = "false";
  }
  takeControl() {
    if (!this.replay || this.world.frame.result) return;
    this.replay = null;
    this.skipOpening();
    this.events.takeover();
  }
  private advance() {
    const { wasm, frame: s, events } = this.world;
    if (this.intro > 0) {
      wasm.entrance();
      wasm.snapshot();
      this.intro--;
      if (!this.intro) this.root.dataset.entrance = "false";
      return;
    }
    const buttons = this.input.sample();
    const x = this.input.lateral,
      z = this.input.forward;
    if (this.replay && (buttons || x || z)) this.takeControl();
    wasm.tick(this.replay?.sample() ?? buttons, x, z);
    wasm.snapshot();
    this.arena.fx.record(this.world);
    const total = wasm.consume() * 5;
    const facing = this.world.player.face;
    for (let i = 0; i < total; i += 5) {
      const n = events[i],
        x = events[i + 1],
        y = events[i + 2],
        z = events[i + 3],
        power = events[i + 4];
      this.arena.fx.emit(n, x, y, z, power);
      this.arena.terrace.disturb(n, x, z, power);
      this.arena.rain.disturb(n, x, z, power);
      this.audio.event(n, power, ((z - s.z) * facing.x - (x - s.x) * facing.z) / 490);
      this.meter.cue(n, power);
    }
  }
  private draw(dt: number) {
    this.arena.render(
      this.presentation.at(this.debt / step),
      dt,
      this.input.device === "touch",
      this.intro / entranceTicks,
      this.reduced.matches,
    );
    this.meter.paint(this.world.frame, dt);
  }
  private stop() {
    this.active = false;
    this.input.clear();
    this.audio.set(false);
    this.clock = this.debt = 0;
  }
  start(mage: boolean, watch = false) {
    this.input.clear();
    this.audio.start();
    this.meter.reset();
    this.replay = watch ? new Replay(mage) : null;
    this.practice = watch;
    this.world.wasm.restart(Number(mage), this.replay?.seed ?? Math.floor(Math.random() * 0xffffffff));
    for (let i = 0; i < warmupTicks; i++) this.world.wasm.entrance();
    this.world.wasm.snapshot();
    this.presentation.capture();
    this.arena.fx.clear();
    this.arena.reset();
    this.intro = this.entered && !watch ? 0 : entranceTicks;
    if (this.reduced.matches) this.skipOpening();
    this.entered = true;
    this.root.dataset.entrance = String(this.intro > 0);
    this.mode = "playing";
    this.active = true;
    this.clock = this.debt = 0;
    this.draw(0);
    this.arena.renderer.domElement.focus({ preventScroll: true });
  }
  pause() {
    if (!this.active) return;
    this.stop();
    this.mode = "paused";
    this.events.paused();
  }
  resume() {
    if (this.mode !== "paused") return;
    this.audio.set(true);
    this.mode = "playing";
    this.active = true;
    this.arena.renderer.domElement.focus({ preventScroll: true });
  }
  exit() {
    this.stop();
    this.replay = null;
    this.mode = "title";
  }
  mute(value: boolean) {
    this.audio.set(this.active, value);
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.listeners.abort();
    this.input.dispose();
    this.watch.disconnect();
    this.audio.dispose();
    this.arena.dispose();
  }
}

async function simulation(signal: AbortSignal) {
  const response = await fetch(DefaultLoadingManager.resolveURL("/wasm/vespers.wasm"), { signal });
  if (!response.ok) throw new Error("The duel could not load. Check your connection and try again.");
  const { instance } = response.headers.get("content-type")?.startsWith("application/wasm")
    ? await WebAssembly.instantiateStreaming(response)
    : await WebAssembly.instantiate(await response.arrayBuffer());
  return bind(instance);
}

export async function openGame(root: HTMLElement, events: Events, signal: AbortSignal) {
  const [world, art] = await Promise.all([simulation(signal), loadTextures()]);
  signal.throwIfAborted();
  const canvas = root.querySelector("canvas")!;
  const arena = new Arena(canvas, art);
  try {
    return new Game(root, world, arena, events);
  } catch (error) {
    arena.dispose();
    throw error;
  }
}
