import { Input } from "./abi.mjs";
import { attachGamepad, type PadCommand } from "./gamepad";

const action: Record<string, number> = {
  Digit1: Input.launch,
  Digit2: Input.split,
  Numpad1: Input.launch,
  Numpad2: Input.split,
  KeyE: Input.focus,
  ShiftLeft: Input.focus,
  ShiftRight: Input.focus,
  Space: Input.jump,
  KeyR: Input.retry,
};

export function attachControls(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  pause: () => void,
  toggleMute: () => void,
  showFallback: () => void,
  connected: (present: boolean) => void,
  menu: (command: PadCommand) => void,
) {
  const options = { signal };
  const keys = new Set<string>();
  const pad = root.querySelector<HTMLElement>("[data-stick]")!;
  const cursor = pad.firstElementChild as HTMLElement;
  let active = false,
    locked = false;
  let acquiring = false,
    lockTime = 0;
  let dx = 0,
    dy = 0,
    mouse = 0,
    pressed = 0,
    touchButtons = 0;
  let aimId = -1,
    ax = 0,
    ay = 0,
    stickId = -1,
    sx = 0,
    sy = 0;
  let stickX = 0,
    stickY = 0;
  let sensitivity = 1;
  let horizontal = 0,
    vertical = 0;
  const controller = attachGamepad(signal, () => active, connected, pause, menu);
  const result = { x: 0, z: 0, yaw: 0, pitch: 0, buttons: 0 };

  function start(touch: boolean) {
    active = true;
    canvas.focus({ preventScroll: true });
    if (touch) return;
    if (!canvas.requestPointerLock) return showFallback();
    acquiring = true;
    // Some browsers return void and deliver only the pointerlockerror event.
    try {
      canvas.requestPointerLock()?.catch(() => {
        if (active && acquiring) {
          acquiring = false;
          showFallback();
        }
      });
    } catch {
      acquiring = false;
      showFallback();
    }
  }

  function releaseStick() {
    stickId = -1;
    stickX = stickY = 0;
    cursor.style.removeProperty("transform");
  }

  function stop() {
    active = locked = acquiring = false;
    keys.clear();
    dx = dy = mouse = pressed = touchButtons = 0;
    horizontal = vertical = 0;
    aimId = -1;
    releaseStick();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  signal.addEventListener("abort", stop, { once: true });
  window.addEventListener("blur", pause, options);
  document.addEventListener(
    "pointerlockchange",
    () => {
      const wasLocked = locked;
      locked = document.pointerLockElement === canvas;
      acquiring = false;
      lockTime = performance.now();
      if (!active && locked) document.exitPointerLock();
      if (active && wasLocked && !locked) pause();
    },
    options,
  );
  document.addEventListener(
    "pointerlockerror",
    () => {
      if (active && acquiring) {
        acquiring = false;
        showFallback();
      }
    },
    options,
  );

  window.addEventListener(
    "keydown",
    (event) => {
      if (!active) return;
      const code = event.code;
      if (event.metaKey || event.ctrlKey || code === "Tab") {
        pause();
        return;
      }
      if (event.altKey) return;
      if (code === "Escape" || code === "KeyP") {
        event.preventDefault();
        pause();
        return;
      }
      if (code === "KeyM") {
        if (!event.repeat) toggleMute();
        return;
      }
      if (action[code] || code.startsWith("Arrow") || /^Key[WASD]$/.test(code)) {
        event.preventDefault();
        if (!event.repeat) pressed |= action[code] ?? 0;
        keys.add(code);
      }
    },
    options,
  );
  window.addEventListener("keyup", (e) => keys.delete(e.code), options);

  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), options);
  canvas.addEventListener(
    "mousedown",
    (e) => {
      if (!active) return;
      e.preventDefault();
      const button = e.button === 0 ? Input.launch : e.button === 2 ? Input.split : 0;
      mouse |= button;
      pressed |= button;
    },
    options,
  );
  window.addEventListener(
    "mouseup",
    (e) => {
      if (e.button === 0) mouse &= ~Input.launch;
      if (e.button === 2) mouse &= ~Input.split;
    },
    options,
  );
  document.addEventListener(
    "mousemove",
    (e) => {
      if (!active || acquiring || (!locked && e.target !== canvas)) return;
      // Ignore the synthetic cursor warp some hosts emit when acquiring lock.
      if (locked && performance.now() - lockTime < 120 && Math.abs(e.movementX) + Math.abs(e.movementY) > 240)
        return;
      dx += e.movementX;
      dy += e.movementY;
    },
    options,
  );

  // Independent movement, aiming and tool pointers allow simultaneous taps.
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!active || e.pointerType === "mouse" || aimId !== -1) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      aimId = e.pointerId;
      ax = e.clientX;
      ay = e.clientY;
    },
    options,
  );
  pad.addEventListener(
    "pointerdown",
    (e) => {
      if (!active || stickId !== -1) return;
      pad.setPointerCapture(e.pointerId);
      stickId = e.pointerId;
      const rect = pad.getBoundingClientRect();
      sx = rect.left + rect.width / 2;
      sy = rect.top + rect.height / 2;
      drag(e);
    },
    options,
  );

  function drag(e: PointerEvent) {
    if (!active) return;
    if (e.pointerId === aimId) {
      dx += (e.clientX - ax) * 2;
      dy += (e.clientY - ay) * 2;
      ax = e.clientX;
      ay = e.clientY;
    } else if (e.pointerId === stickId) {
      const x = e.clientX - sx,
        y = e.clientY - sy;
      const scale = 1 / Math.max(34, Math.hypot(x, y));
      stickX = x * scale;
      stickY = y * scale;
      cursor.style.transform = `translate(${stickX * 34}px,${stickY * 34}px)`;
    }
  }
  window.addEventListener("pointermove", drag, options);
  function release(e: PointerEvent) {
    if (e.pointerId === aimId) aimId = -1;
    if (e.pointerId === stickId) releaseStick();
  }
  window.addEventListener("pointerup", release, options);
  window.addEventListener("pointercancel", release, options);
  root.querySelectorAll<HTMLElement>("[data-action]").forEach((button) => {
    const mask = Number(button.dataset.action);
    button.addEventListener(
      "pointerdown",
      (e) => {
        if (!active) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        touchButtons |= mask;
        pressed |= mask;
        // One thumb can steer a shot while the other
        // stays on the movement stick.
        if (aimId === -1 && (mask === Input.launch || mask === Input.split)) {
          aimId = e.pointerId;
          ax = e.clientX;
          ay = e.clientY;
        }
      },
      options,
    );
    button.addEventListener(
      "lostpointercapture",
      (e) => {
        release(e);
        touchButtons &= ~mask;
      },
      options,
    );
  });

  function sample(dt: number) {
    const gamepad = active ? controller() : undefined;
    let held = mouse | touchButtons;
    if (keys.has("Digit1") || keys.has("Numpad1")) held |= Input.launch;
    if (keys.has("Digit2") || keys.has("Numpad2")) held |= Input.split;
    if (keys.has("KeyE") || keys.has("ShiftLeft") || keys.has("ShiftRight")) held |= Input.focus;
    result.buttons = held | pressed | (pressed << 8) | (gamepad?.buttons ?? 0);
    result.x = Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + stickX + (gamepad?.x ?? 0);
    result.z = Number(keys.has("KeyW")) - Number(keys.has("KeyS")) - stickY + (gamepad?.z ?? 0);
    // Brief arrow taps make small corrections. Held arrows accelerate to pan.
    const h = Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"));
    const v = Number(keys.has("ArrowUp")) - Number(keys.has("ArrowDown"));
    horizontal = h * Math.min(1, Math.max(0, h * horizontal) + dt * 3.6);
    vertical = v * Math.min(1, Math.max(0, v * vertical) + dt * 3.6);
    const precision = result.buttons & Input.focus ? 0.65 : 1;
    result.yaw =
      sensitivity * (dx * 0.00215 + dt * precision * (0.41 * h + 1.69 * horizontal + (gamepad?.look ?? 0)));
    result.pitch =
      sensitivity * (-dy * 0.00215 + dt * precision * (0.34 * v + 1.15 * vertical + (gamepad?.tilt ?? 0)));
    dx = dy = pressed = 0;
    return result;
  }
  return {
    start,
    stop,
    sample,
    sensitivity(value: number) {
      sensitivity = value;
    },
  };
}
