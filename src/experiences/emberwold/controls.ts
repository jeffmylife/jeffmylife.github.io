import type { Wish } from "./player";

export type Hand = "mouse" | "touch" | "pad";
export interface Commands {
  playing(): boolean;
  look(dx: number, dy: number): void;
  // A place on the screen from -1 to 1, or the middle when left out.
  flame(x?: number, y?: number): void;
  // Lean on whatever is close at hand, or else send the flame.
  use(): void;
  recall(): void;
  // Pressing starts a cut, and letting go looses one that was held back.
  sword(down: boolean): void;
  guard(down: boolean): void;
  dodge(): void;
  // Whatever was being held has been let go without meaning anything by it.
  drop(): void;
  hail(): void;
  spell(index: number): void;
  chat(): void;
  pause(): void;
  map(): void;
  sound(): void;
  fullscreen(): void;
  hand(kind: Hand): void;
}
const keys = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
  "Space",
  "KeyT",
];
type Finger = {
  x: number;
  y: number;
  sx: number;
  sy: number;
  at: number;
  dragged: boolean;
  stick: boolean;
  touch: boolean;
};
const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);

export class Controls {
  private readonly events = new AbortController();
  private readonly held = new Set<string>();
  private readonly fingers = new Map<number, Finger>();
  private readonly buttons = new Set<string>();
  private readonly wish: Wish & { hours: boolean; push: boolean } = {
    forward: 0,
    side: 0,
    run: false,
    jump: false,
    hours: false,
    push: false,
  };
  private pad: boolean[] = [];
  private padRun = false;
  private unlocked = -1e9;
  private settled = 0;
  sensitivity = 1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly on: Commands,
  ) {
    const { signal } = this.events;
    window.addEventListener(
      "keydown",
      (e) => {
        if (!on.playing() || e.isComposing || e.defaultPrevented) return;
        if (e.altKey || e.metaKey || e.ctrlKey) {
          // Clear held movement keys whenever modifier shortcuts (e.g. Cmd+Tab / Ctrl+Tab) fire.
          this.held.clear();
          on.drop();
          return;
        }
        if (e.target instanceof HTMLElement && e.target.closest("button, input") && e.code === "Space")
          return;
        if (keys.includes(e.code)) {
          e.preventDefault();
          on.hand("mouse");
          this.held.add(e.code);
          return;
        }
        if (e.repeat) return;
        if (e.code === "KeyE") this.held.add(e.code);
        const act: Record<string, () => void> = {
          Escape: () => this.pause(),
          KeyM: () => this.free(() => on.map()),
          Tab: () => this.free(() => on.map()),
          KeyE: () => on.use(),
          KeyQ: () => on.recall(),
          KeyF: () => on.sword(true),
          KeyR: () => on.guard(true),
          KeyC: () => on.dodge(),
          KeyV: () => on.dodge(),
          KeyH: () => on.hail(),
          KeyN: () => on.sound(),
          KeyG: () => on.fullscreen(),
          Enter: () => this.free(() => on.chat()),
          Slash: () => this.free(() => on.chat()),
          Digit1: () => on.spell(0),
          Digit2: () => on.spell(1),
          Digit3: () => on.spell(2),
          Digit4: () => on.spell(3),
          Digit5: () => on.spell(4),
        };
        if (!act[e.code]) return;
        e.preventDefault();
        act[e.code]();
      },
      { signal },
    );
    window.addEventListener(
      "keyup",
      (e) => {
        this.held.delete(e.code);
        if (e.code === "KeyF") on.sword(false);
        else if (e.code === "KeyR") on.guard(false);
      },
      { signal },
    );
    // Pointer events only tell of the first button down and the last one up, and
    // the sword is often swung while another is held.
    canvas.addEventListener(
      "mousedown",
      (e) => {
        if (e.button !== 2 || !on.playing()) return;
        on.hand("mouse");
        on.sword(true);
      },
      { signal },
    );
    window.addEventListener("mouseup", (e) => e.button === 2 && on.sword(false), { signal });
    window.addEventListener("blur", () => this.release(), { signal });
    window.addEventListener("focus", () => this.release(), { signal });
    window.addEventListener("pagehide", () => this.release(), { signal });
    document.addEventListener("visibilitychange", () => this.release(), { signal });
    document.addEventListener(
      "pointerlockchange",
      () => {
        this.settled = 0;
        if (this.locked) return;
        this.unlocked = performance.now();
        // The browser keeps the Escape key for itself while the mouse is held.
        if (on.playing()) this.pause();
      },
      { signal },
    );
    document.addEventListener(
      "mousemove",
      (e) => {
        if (!this.locked || !on.playing()) return;
        // Some browsers report a wild jump just after the mouse is captured.
        if (this.settled++ < 2 || Math.abs(e.movementX) > 420 || Math.abs(e.movementY) > 420) return;
        on.hand("mouse");
        on.look(e.movementX * 0.0021 * this.sensitivity, e.movementY * 0.0021 * this.sensitivity);
      },
      { signal },
    );
    canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!on.playing() || e.ctrlKey) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : 1,
          cap = (v: number) => Math.max(-120, Math.min(120, v * unit));
        on.look(cap(e.deltaX) * 0.0022 * this.sensitivity, cap(e.deltaY) * 0.0018 * this.sensitivity);
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (!on.playing()) return;
        canvas.focus({ preventScroll: true });
        const touch = e.pointerType === "touch";
        on.hand(touch ? "touch" : "mouse");
        if (this.locked) {
          if (e.button === 0) on.flame();
          else if (e.button === 1) on.recall();
          return;
        }
        if (e.button !== 0) return;
        const r = canvas.getBoundingClientRect(),
          stick =
            touch && e.clientX < r.left + r.width * 0.44 && ![...this.fingers.values()].some((f) => f.stick);
        this.fingers.set(e.pointerId, {
          x: e.clientX,
          y: e.clientY,
          sx: e.clientX,
          sy: e.clientY,
          at: performance.now(),
          dragged: false,
          stick,
          touch,
        });
        canvas.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        const f = this.fingers.get(e.pointerId);
        if (!f || !on.playing()) return;
        if (!f.dragged && Math.hypot(e.clientX - f.sx, e.clientY - f.sy) < (f.touch ? 9 : 4)) return;
        f.dragged = true;
        if (!f.stick) {
          const rate = f.touch ? 0.0052 : 0.0036;
          on.look((e.clientX - f.x) * rate * this.sensitivity, (e.clientY - f.y) * rate * this.sensitivity);
        }
        f.x = e.clientX;
        f.y = e.clientY;
      },
      { signal },
    );
    const lift = (e: PointerEvent) => {
      const f = this.fingers.get(e.pointerId);
      if (!f) return;
      this.fingers.delete(e.pointerId);
      if (e.type !== "pointerup" || f.dragged || !on.playing() || performance.now() - f.at > 520) return;
      const r = canvas.getBoundingClientRect();
      on.flame(((f.x - r.left) / r.width) * 2 - 1, 1 - ((f.y - r.top) / r.height) * 2);
      if (!f.touch) this.capture();
    };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      canvas.addEventListener(name, lift, { signal });
  }

  get locked() {
    return document.pointerLockElement === this.canvas;
  }
  // Hold the mouse so that looking around never runs out of room.
  capture() {
    if (this.locked || matchMedia("(pointer: coarse)").matches || !this.canvas.requestPointerLock) return;
    const ask = () => {
      if (!this.on.playing()) return;
      try {
        // Browsers refuse a capture that follows a release too closely.
        const answer = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        answer?.catch?.(() => {});
      } catch {}
    };
    const wait = 1300 - (performance.now() - this.unlocked);
    if (wait > 0) setTimeout(ask, wait);
    else ask();
  }
  private free(then: () => void) {
    this.release();
    then();
    if (this.locked) document.exitPointerLock();
  }
  private pause() {
    this.free(() => this.on.pause());
  }
  press(button: string, down: boolean) {
    if (down) this.buttons.add(button);
    else this.buttons.delete(button);
  }
  // Where the thumb rests, for drawing the stick.
  get stick() {
    for (const f of this.fingers.values()) if (f.stick) return f;
    return null;
  }

  read(dt: number) {
    const w = this.wish;
    if (!document.hasFocus() || document.hidden) {
      if (this.held.size || this.buttons.size || this.fingers.size) this.release();
      w.forward = 0;
      w.side = 0;
      w.run = false;
      w.jump = false;
      w.hours = false;
      w.push = false;
      return w;
    }
    const key = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
    w.forward = key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown");
    w.side = key("KeyD") - key("KeyA");
    w.run = !!key("ShiftLeft", "ShiftRight");
    w.jump = !!key("Space") || this.buttons.has("jump");
    w.hours = !!key("KeyT") || this.buttons.has("hours");
    w.push = !!key("KeyE");
    const turn = key("ArrowRight") - key("ArrowLeft");
    if (turn) this.on.look(turn * dt * 2.1, 0);
    const f = this.stick;
    if (f?.dragged) {
      const x = (f.x - f.sx) / 58,
        y = (f.sy - f.y) / 58,
        l = Math.hypot(x, y);
      w.side += x / Math.max(1, l);
      w.forward += y / Math.max(1, l);
      // Pushing past the rim breaks into a run.
      if (l > 1.45) w.run = true;
    }
    this.readPad(dt);
    return w;
  }
  private readPad(dt: number) {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.axes.length >= 4);
    if (!pad) return;
    const w = this.wish,
      on = this.on,
      down = (i: number) => (pad.buttons[i]?.value ?? 0) > 0.35;
    const lx = dead(pad.axes[0]),
      ly = dead(pad.axes[1]),
      rx = dead(pad.axes[2]),
      ry = dead(pad.axes[3]);
    if (lx || ly || rx || ry || pad.buttons.some((b) => b.pressed)) on.hand("pad");
    w.side += lx;
    w.forward -= ly;
    if (rx || ry)
      on.look(
        rx * Math.abs(rx) * dt * 3.3 * this.sensitivity,
        ry * Math.abs(ry) * dt * 2.4 * this.sensitivity,
      );
    const now = [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12].reduce<boolean[]>(
        (list, i) => ((list[i] = down(i)), list),
        [],
      ),
      hit = (i: number) => now[i] && !this.pad[i],
      left = (i: number) => !now[i] && !!this.pad[i];
    if (Math.hypot(lx, ly) < 0.3) this.padRun = false;
    if (hit(10)) this.padRun = !this.padRun;
    w.run ||= this.padRun;
    w.jump ||= now[0];
    w.hours ||= down(6);
    const casts = hit(7) || hit(5),
      strikes = hit(2),
      looses = left(2),
      guards = hit(4),
      lowers = left(4),
      steps = hit(11),
      back = hit(1),
      call = hit(12),
      map = hit(8) || hit(3),
      stop = hit(9);
    this.pad = now;
    w.push ||= now[7] || now[5];
    if (casts) on.use();
    if (strikes) on.sword(true);
    if (looses) on.sword(false);
    if (guards) on.guard(true);
    if (lowers) on.guard(false);
    if (steps) on.dodge();
    if (back) on.recall();
    if (call) on.hail();
    if (map) this.free(() => on.map());
    else if (stop) this.pause();
  }
  release() {
    this.held.clear();
    this.fingers.clear();
    this.buttons.clear();
    this.on.drop();
  }
  dispose() {
    this.events.abort();
    this.release();
    if (this.locked) document.exitPointerLock();
  }
}
