import { Input } from "./abi.mjs";

function deadzone(value = 0) {
  const r = Math.max(0, Math.abs(value) - 0.15) / 0.85;
  return Math.sign(value) * Math.min(1, r);
}
function down(pad: Gamepad, index: number) {
  const button = pad.buttons[index];
  return !!button && (button.pressed || button.value > 0.35);
}
function devices() {
  try {
    return navigator.getGamepads?.();
  } catch {
    // Embedded pages can deny the gamepad permission.
    return undefined;
  }
}

export type PadCommand = "select" | "back" | "boards" | "retry" | 1 | -1 | 3 | -3;

// Only poll when a standard pad is present. During play, sample its state
// on the input frame. Menus can sleep entirely with reduced motion enabled.
export function attachGamepad(
  signal: AbortSignal,
  playing: () => boolean,
  changed: (present: boolean) => void,
  pause: () => void,
  menu: (command: PadCommand) => void,
) {
  let index = -1;
  let timer = 0;
  let previous = 0;
  const pad = { x: 0, z: 0, look: 0, tilt: 0, buttons: 0 };
  function sample() {
    if (index < 0 || document.hidden) return;
    const device = devices()?.[index];
    if (!device?.connected) {
      disconnect();
      return;
    }
    // D-pad repeats are deliberately ignored in menus. Track all edges even
    // while playing so a held button never activates the next screen.
    let held = 0;
    for (let i = 0; i < 16; i++) if (down(device, i)) held |= 1 << i;
    const pressed = held & ~previous;
    previous = held;
    const select = pressed & (1 << 9),
      jump = pressed & 1,
      retry = pressed & 8;
    if (!playing()) {
      if (!document.hasFocus() || !pressed) return;
      if (pressed & 2) menu("back");
      else if (pressed & 4) menu("boards");
      else if (retry) menu("retry");
      else if (select || jump) menu("select");
      else if (pressed & (1 << 12)) menu(-3);
      else if (pressed & (1 << 13)) menu(3);
      else if (pressed & (1 << 14)) menu(-1);
      else if (pressed & (1 << 15)) menu(1);
      return;
    }
    if (select) {
      pause();
      return;
    }
    pad.x = deadzone(device.axes[0]) + Number(down(device, 15)) - Number(down(device, 14));
    pad.z = -deadzone(device.axes[1]) + Number(down(device, 12)) - Number(down(device, 13));
    const x = deadzone(device.axes[2]),
      y = deadzone(device.axes[3]);
    pad.look = x * (0.52 + 2.12 * Math.abs(x));
    pad.tilt = -y * (0.44 + 1.45 * Math.abs(y));
    pad.buttons =
      (down(device, 7) || down(device, 2) ? Input.launch : 0) |
      (down(device, 6) || down(device, 1) ? Input.split : 0) |
      (down(device, 4) ? Input.focus : 0) |
      (jump ? Input.jump : 0) |
      (retry ? Input.retry : 0);
    return pad;
  }
  function connect(device: Gamepad) {
    if (index >= 0 || device.mapping !== "standard" || !device.connected) return;
    index = device.index;
    changed(true);
    timer = window.setInterval(() => {
      if (!playing()) sample();
    }, 50);
  }
  function disconnect() {
    if (index < 0) return;
    index = -1;
    previous = 0;
    window.clearInterval(timer);
    if (playing()) pause();
    changed(false);
  }
  window.addEventListener("gamepadconnected", (e) => connect(e.gamepad), { signal });
  window.addEventListener(
    "gamepaddisconnected",
    (e) => {
      if (e.gamepad.index === index) disconnect();
    },
    { signal },
  );
  signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });
  for (const device of devices() ?? []) if (device) connect(device);
  return sample;
}
