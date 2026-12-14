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

// Only poll when a standard pad is present. During play, sample its state
// on the input frame. Menus can sleep entirely with reduced motion enabled.
export function attachGamepad(
  signal: AbortSignal,
  playing: () => boolean,
  changed: (present: boolean) => void,
  pause: () => void,
  confirm: () => void,
) {
  let index = -1;
  let timer = 0;
  let wasStart = false,
    wasA = false;
  const pad = { x: 0, z: 0, look: 0, tilt: 0, buttons: 0 };
  function sample() {
    if (index < 0 || document.hidden) return;
    const device = devices()?.[index];
    if (!device?.connected) {
      disconnect();
      return;
    }
    const start = down(device, 9),
      a = down(device, 0);
    const select = start && !wasStart,
      jump = a && !wasA;
    wasA = a;
    wasStart = start;
    if (!playing()) {
      if ((select || jump) && document.hasFocus()) confirm();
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
      (down(device, 7) || down(device, 2) ? Input.pulse : 0) |
      (down(device, 6) || down(device, 1) ? Input.seal : 0) |
      (down(device, 4) ? Input.focus : 0) |
      (jump ? Input.jump : 0);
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
    wasA = wasStart = false;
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
