import { Key as K } from "./bindings";

export type Device = "keys" | "touch" | "pad";
const keys: Record<string, number> = {
  KeyA: K.left,
  ArrowLeft: K.left,
  KeyD: K.right,
  ArrowRight: K.right,
  KeyW: K.forward,
  ArrowUp: K.forward,
  KeyS: K.back,
  ArrowDown: K.back,
  KeyJ: K.primary,
  KeyK: K.secondary,
  KeyE: K.secondary,
  KeyL: K.special,
  KeyQ: K.special,
  KeyF: K.heal,
  Space: K.dash,
  ShiftLeft: K.jump,
  ShiftRight: K.jump,
};

export type MenuCommand = "activate" | "next" | "previous" | "back" | "pause" | "left" | "right";

export class Input {
  private keys = new Set<string>();
  private fingers = new Map<number, number>();
  private stick = -1;
  private originX = 0;
  private originY = 0;
  private reach = 1;
  private thumb;
  private queued = 0;
  private lastSample = 0;
  private secondaryDown = -Infinity;
  private pad = 0;
  private suppressed = 0;
  private padEnabled = typeof navigator.getGamepads === "function";
  private menu = 0;
  private keyboard = 0;
  private pointer = 0;
  private touchX = 0;
  private touchY = 0;
  private padX = 0;
  private padY = 0;
  private readonly signal = new AbortController();
  private readonly active;
  private readonly onDevice;
  private readonly onMenu;
  private readonly skip;
  device: Device = window.matchMedia("(pointer: coarse)").matches ? "touch" : "keys";

  constructor(
    root: HTMLElement,
    active: () => boolean,
    onDevice: (d: Device) => void,
    onMenu: (cmd: MenuCommand) => void,
    skip: () => boolean,
  ) {
    this.thumb = root.querySelector<HTMLElement>("[data-thumb]")!;
    this.active = active;
    this.onDevice = onDevice;
    this.onMenu = onMenu;
    this.skip = skip;
    const opts = { signal: this.signal.signal };
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.defaultPrevented || !this.active() || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.code === "Escape" || e.code === "KeyP") {
          e.preventDefault();
          if (!e.repeat) this.onMenu("pause");
          return;
        }
        const bit = keys[e.code];
        if (!bit && e.code !== "Enter") return;
        e.preventDefault();
        this.use("keys");
        if (e.repeat) return;
        if (this.skip() && (bit === K.dash || !bit)) return;
        if (!bit) return;
        this.keys.add(e.code);
        this.queued |= bit;
        this.keyboard |= bit;
      },
      opts,
    );
    window.addEventListener(
      "keyup",
      (e) => {
        if (!this.keys.delete(e.code)) return;
        this.keyboard = 0;
        for (const code of this.keys) this.keyboard |= keys[code];
      },
      opts,
    );
    root.addEventListener(
      "contextmenu",
      (e) => {
        if (!this.active()) return;
        e.preventDefault();
        // Some trackpads send only a contextmenu for a two-finger tap.
        // When a normal secondary press arrived first, count it just once.
        if (
          e.target instanceof HTMLCanvasElement &&
          this.device === "keys" &&
          !(this.pointer & K.secondary) &&
          e.timeStamp - this.secondaryDown > 400
        ) {
          this.skip();
          this.queued |= K.secondary;
        }
      },
      opts,
    );
    root.addEventListener(
      "pointerdown",
      (e) => {
        if (!(e.target instanceof Element)) return;
        if (e.pointerType === "touch") this.use("touch");
        if (!this.active()) return;
        const action = e.target.closest<HTMLElement>("[data-press]");
        const stick = e.target.closest<HTMLElement>("[data-stick]");
        const mouse = e.pointerType === "mouse";
        if (!action && !stick && !e.target.matches("canvas")) return;
        if (mouse) this.use("keys");
        e.preventDefault();
        if (this.skip() && !mouse && !stick && !action) return;
        // Touch controls stay hidden during playback until Take control.
        if (!mouse && root.dataset.run === "replay") return;
        if (
          stick ||
          (!mouse && !action && e.clientX < root.getBoundingClientRect().left + root.clientWidth * 0.45)
        ) {
          if (this.stick !== -1) return;
          this.stick = e.pointerId;
          const rect = this.thumb.parentElement!.getBoundingClientRect();
          this.reach = rect.width * 0.43;
          this.originX = rect.left + rect.width / 2;
          this.originY = rect.top + rect.height / 2;
          this.moveStick(e);
        } else {
          const bit = action
            ? Number(action.dataset.press)
            : e.button === 2 || (mouse && e.ctrlKey)
              ? K.secondary
              : e.button === 1
                ? K.special
                : K.primary;
          if (mouse && bit === K.secondary) this.secondaryDown = e.timeStamp;
          this.fingers.set(e.pointerId, bit);
          this.pointer |= bit;
          this.queued |= bit;
        }
        root.setPointerCapture(e.pointerId);
      },
      opts,
    );
    root.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerId === this.stick) this.moveStick(e);
      },
      opts,
    );
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.stick) this.resetStick();
      if (this.fingers.delete(e.pointerId)) {
        this.pointer = 0;
        for (const value of this.fingers.values()) this.pointer |= value;
      }
    };
    for (const name of ["pointercancel", "pointerup", "lostpointercapture"] as const)
      root.addEventListener(name, up, opts);
  }

  private use(device: Device) {
    if (this.device === device) return;
    this.device = device;
    this.onDevice(device);
  }
  private moveStick(e: PointerEvent) {
    const x = e.clientX - this.originX,
      y = e.clientY - this.originY;
    const r = Math.max(this.reach, Math.hypot(x, y), 1);
    this.touchX = x / r;
    this.touchY = -y / r;
    this.thumb.style.transform = "translate(" + (x / r) * this.reach + "px," + (y / r) * this.reach + "px)";
  }
  private resetStick() {
    this.stick = -1;
    this.touchX = this.touchY = 0;
    this.thumb.style.transform = "";
  }
  pollPad() {
    if (!this.padEnabled) return;
    let pad;
    try {
      pad = navigator.getGamepads().find((g) => g?.connected && g.mapping === "standard");
    } catch {
      // Browsers can deny the Gamepad API in an embedded game.
      this.padEnabled = false;
      this.menu = this.suppressed = this.pad = this.padX = this.padY = 0;
      return;
    }
    if (!pad) {
      if (this.device === "pad") this.use(window.matchMedia("(pointer: coarse)").matches ? "touch" : "keys");
      this.menu = this.suppressed = this.pad = this.padX = this.padY = 0;
      return;
    }
    const key = (i: number) => !!pad.buttons[i]?.pressed;
    const x = pad.axes[0] || 0,
      y = pad.axes[1] || 0;
    const d = Math.hypot(x, y);
    const radius = d < 0.16 ? 0 : Math.min(1, (d - 0.16) / 0.84) / d;
    this.padX = x * radius;
    this.padY = -y * radius;
    const menu =
      +key(0) |
      (+key(1) << 1) |
      (+key(9) << 2) |
      (+(key(12) || y < -0.58) << 3) |
      (+(key(13) || y > 0.58) << 4) |
      (+(key(14) || x < -0.58) << 5) |
      (+(key(15) || x > 0.58) << 6);
    const fresh = menu & ~this.menu;
    this.menu = menu;
    const held =
      (+key(7) * K.primary) |
      (+(key(5) || key(2)) * K.secondary) |
      (+key(4) * K.special) |
      (+key(0) * K.dash) |
      (+key(1) * K.jump) |
      (+key(3) * K.heal);
    if (fresh || held || radius > 0) this.use("pad");
    // An A press to enter a fight, resume it, or skip the introduction
    // shouldn't spend the first roll. Require the button to be released.
    this.suppressed &= held;
    if (this.active()) {
      const pressed = held & ~this.suppressed & ~this.pad;
      if (fresh & 4) this.onMenu("pause");
      else if (pressed && this.skip()) this.suppressed |= pressed;
      else this.queued |= pressed;
    } else {
      this.suppressed = held;
      if (fresh)
        this.onMenu(
          fresh & 4
            ? "pause"
            : fresh & 1
              ? "activate"
              : fresh & 2
                ? "back"
                : fresh & 8
                  ? "previous"
                  : fresh & 16
                    ? "next"
                    : fresh & 32
                      ? "left"
                      : "right",
        );
    }
    this.pad = held & ~this.suppressed;
  }
  get lateral() {
    return this.touchX + this.padX;
  }
  get forward() {
    return this.touchY + this.padY;
  }
  sample() {
    const mask = this.keyboard | this.pointer | this.pad | this.queued;
    // Preserve a release edge if another click landed between two physics
    // samples. Otherwise two quick taps could look like one held charge.
    this.queued &= this.lastSample;
    this.lastSample = mask & ~this.queued;
    return this.lastSample;
  }
  clear() {
    this.keys.clear();
    this.fingers.clear();
    this.keyboard = this.pointer = this.pad = this.queued = this.lastSample = this.padX = this.padY = 0;
    this.secondaryDown = -Infinity;
    this.resetStick();
  }
  dispose() {
    this.signal.abort();
  }
}
