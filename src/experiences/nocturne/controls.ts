import type { Axes, Walk } from "./walk";

export interface Commands {
  playing(): boolean;
  flying(): boolean;
  land(): void;
  activity(): void;
  guide(): void;
  pause(): void;
  sound(): void;
  fullscreen(): void;
  target(x: number, y: number): void;
}

const motion = [
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "KeyQ",
  "KeyE",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
];
const shortcut = ["Space", "Escape", "KeyF", "KeyM"];
type Finger = { id: number; x: number; y: number; sx: number; sy: number; dragged: boolean; pad: boolean };

export class Controls {
  private readonly events = new AbortController();
  private readonly held = new Set<string>();
  private readonly pressed = new Set<string>();
  private finger: Finger | null = null;
  private joystick: Finger | null = null;
  private axis: Axes = { forward: 0, strafe: 0, turn: 0, lift: 0, brisk: false };

  constructor(
    private canvas: HTMLCanvasElement,
    private walk: Walk,
    private commands: Commands,
  ) {
    const signal = this.events.signal;
    const active = (e: KeyboardEvent) => !e.altKey && !e.metaKey && !e.ctrlKey && !e.isComposing;
    window.addEventListener(
      "keydown",
      (e) => {
        if (commands.flying() && active(e) && !e.repeat && !(e.target instanceof HTMLButtonElement)) {
          if (e.code === "KeyM") commands.sound();
          else if (e.code === "KeyF") commands.fullscreen();
          else commands.land();
          e.preventDefault();
          return;
        }
        if (!commands.playing() || !active(e)) return;
        if (!motion.includes(e.code) && !shortcut.includes(e.code)) return;
        if (e.target instanceof HTMLButtonElement && e.code === "Space") return;
        e.preventDefault();
        if (e.repeat) return;
        if (e.code === "Space") commands.guide();
        else if (e.code === "Escape") commands.pause();
        else if (e.code === "KeyF") commands.fullscreen();
        else if (e.code === "KeyM") commands.sound();
        else {
          this.held.add(e.code);
          // A quick tap can start and finish between two display frames.
          this.pressed.add(e.code);
        }
      },
      { signal },
    );
    window.addEventListener("keyup", (e) => this.held.delete(e.code), { signal });
    window.addEventListener("blur", () => this.release(), { signal });
    canvas.addEventListener(
      "wheel",
      (e) => {
        if (!commands.playing() || e.ctrlKey) return;
        e.preventDefault();
        const step = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight * 0.48 : 1;
        const dx = Math.max(-126, Math.min(126, e.deltaX * step)),
          dy = Math.max(-126, Math.min(126, e.deltaY * step));
        if (Math.abs(dx) + Math.abs(dy) > 0.05) walk.look(dx * 0.00272, -dy * 0.00226);
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        if (commands.flying()) commands.land();
        if (!commands.playing() || e.button !== 0) return;
        const x = e.clientX,
          y = e.clientY;
        const rect = canvas.getBoundingClientRect();
        const pad =
          e.pointerType === "touch" && x < rect.left + rect.width * 0.42 && y > rect.top + rect.height * 0.42;
        if (pad ? this.joystick : this.finger) return;
        const state = { id: e.pointerId, x, y, sx: x, sy: y, pad, dragged: false };
        if (pad) this.joystick = state;
        else this.finger = state;
        canvas.setPointerCapture(e.pointerId);
        canvas.focus({ preventScroll: true });
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        if (!commands.playing()) return;
        const f =
          this.finger?.id === e.pointerId
            ? this.finger
            : this.joystick?.id === e.pointerId
              ? this.joystick
              : null;
        if (!f) {
          if (e.pointerType !== "touch") commands.activity();
          return;
        }
        const x = e.clientX,
          y = e.clientY,
          touch = e.pointerType === "touch";
        if (!f.dragged && Math.hypot(x - f.sx, y - f.sy) < (touch ? 7 : 3.5)) return;
        f.dragged = true;
        canvas.dataset.drag = "true";
        if (!f.pad) {
          const rate = (touch ? 2.45 : 2.12) / Math.max(touch ? 320 : 530, Math.min(945, canvas.clientWidth));
          walk.look((x - f.x) * rate, (f.y - y) * rate);
        }
        f.x = x;
        f.y = y;
      },
      { signal },
    );
    const release = (e: PointerEvent) => {
      const f =
        this.finger?.id === e.pointerId
          ? this.finger
          : this.joystick?.id === e.pointerId
            ? this.joystick
            : null;
      if (!f) return;
      if (f.pad) this.joystick = null;
      else this.finger = null;
      canvas.dataset.drag = "false";
      if (e.type === "pointerup" && commands.playing() && !f.dragged) {
        const r = canvas.getBoundingClientRect();
        commands.target((2 * (f.x - r.left)) / r.width - 1, 1 - (2 * (f.y - r.top)) / r.height);
      }
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      canvas.addEventListener(event, release, { signal });
  }

  read() {
    const key = (...codes: string[]) =>
      Number(codes.some((code) => this.held.has(code) || this.pressed.has(code)));
    const j = this.joystick,
      a = this.axis;
    const limit = (v: number) => Math.max(-1, Math.min(1, v / 61));
    a.forward = key("ArrowUp", "KeyW") - key("ArrowDown", "KeyS") + (j?.dragged ? limit(j.sy - j.y) : 0);
    a.strafe = key("KeyD") - key("KeyA") + (j?.dragged ? limit(j.x - j.sx) : 0);
    a.turn = key("ArrowRight") - key("ArrowLeft");
    a.lift = key("KeyE") - key("KeyQ");
    a.brisk = !!key("ShiftLeft", "ShiftRight");
    this.pressed.clear();
    return a;
  }
  release() {
    this.held.clear();
    this.pressed.clear();
    this.finger = this.joystick = null;
    this.canvas.dataset.drag = "false";
  }
  dispose() {
    this.events.abort();
    this.release();
  }
}
