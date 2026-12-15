import { Phase, S, Sound, T } from "./abi.mjs";
import type { Simulation } from "./engine";

const stride = 6;
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

// Only the last shot survives. A fixed input tape preserves the exact frame
// boundaries (including hitstop and focus) and costs nothing on the network.
export function createReplay(
  { wasm, state: s, targets }: Simulation,
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
) {
  const tape = new Float32Array(8192 * stride);
  let end = 0,
    cursor = 0,
    clock = 0,
    length = 0,
    start = 0,
    duration = 0;
  let active = false,
    overflow = false;
  let tx = 0,
    ty = 0,
    tz = 0,
    distance = 0,
    side = 1;
  let orbit = 0,
    tilt = 0,
    drag = -1,
    x = 0,
    y = 0;
  let frozen = false;

  function reset() {
    end = 0;
    overflow = false;
  }

  function record(dt: number, move: number, forward: number, yaw: number, pitch: number, buttons: number) {
    if (s[S.event] & Sound.launch) {
      reset();
    }
    if (!end && !(s[S.event] & Sound.launch)) return;
    if (end === tape.length) {
      overflow = true;
      return;
    }
    tape[end++] = dt;
    tape[end++] = move;
    tape[end++] = forward;
    tape[end++] = yaw;
    tape[end++] = pitch;
    tape[end++] = buttons;
  }

  function available() {
    return end > 0 && !overflow && s[S.phase] === Phase.clear;
  }
  function begin() {
    const last = s[S.time];
    if (!available() || !wasm.rewind()) return false;
    active = true;
    frozen = false;
    cursor = clock = orbit = tilt = 0;
    drag = -1;
    start = s[S.time];
    length = Math.max(0.1, last - start);
    duration = clamp(length * 2.65, 3.2, 6.6);

    // Frame the targets that were still alive at launch. Use the roomier
    // side of the court, then let the viewer take over at any moment.
    let lowX = Infinity,
      lowY = Infinity,
      lowZ = Infinity;
    let highX = -Infinity,
      highY = -Infinity,
      highZ = -Infinity;
    for (let i = 0; i < targets.length; i += T.length) {
      const r = targets[i + T.radius];
      if (!r) continue;
      const x = targets[i + T.x],
        y = targets[i + T.y],
        z = targets[i + T.z];
      lowX = Math.min(lowX, x - r);
      highX = Math.max(highX, x + r);
      lowY = Math.min(lowY, y - r);
      highY = Math.max(highY, y + r);
      lowZ = Math.min(lowZ, z - r);
      highZ = Math.max(highZ, z + r);
    }
    tx = (lowX + highX) * 0.5;
    ty = (lowY + highY) * 0.5;
    tz = (lowZ + highZ) * 0.5;
    distance = clamp(0.77 * Math.max(highX - lowX, highZ - lowZ) + 2.5, 5.3, 13);
    side = tx >= 0 ? 1 : -1;
    canvas.focus({ preventScroll: true });
    return true;
  }

  function move(angle: number, height: number) {
    orbit += angle;
    tilt = clamp(tilt + height, -0.76, 0.94);
  }
  function update(dt: number, reduced: boolean) {
    if (!frozen && drag === -1) clock = Math.min(duration, clock + dt);
    const progress = clock / duration;
    const goal = start + length * progress;
    // Playing back at simulation speed would repeat the player's manual
    // slowdowns. Sample visual time instead and keep the impact beats.
    let sounds = 0;
    while (cursor < end && (s[S.time] < goal || progress >= 1)) {
      wasm.step(
        tape[cursor],
        tape[cursor + 1],
        tape[cursor + 2],
        tape[cursor + 3],
        tape[cursor + 4],
        tape[cursor + 5],
      );
      sounds |= s[S.event];
      cursor += stride;
    }
    const a = orbit + side * (0.74 + (reduced ? 0 : (progress - 0.5) * 0.59));
    const elevation = 0.31 + tilt;
    const d = Math.cos(elevation) * distance;
    const fromX = clamp(tx - d * Math.sin(a), -9.28, 9.28);
    const fromY = clamp(ty + distance * Math.sin(elevation), 2.02, 9.53);
    const fromZ = clamp(tz + d * Math.cos(a), -14.6, 11.4);
    const yaw = Math.atan2(tx - fromX, fromZ - tz);
    const pitch = Math.atan2(ty - fromY, Math.hypot(fromX - tx, fromZ - tz));
    wasm.observe(fromX, fromY, fromZ, yaw, pitch);
    return sounds;
  }
  function stop() {
    active = false;
    if (drag !== -1 && canvas.hasPointerCapture(drag)) canvas.releasePointerCapture(drag);
    drag = -1;
    wasm.endView();
  }
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      if (!active || drag !== -1 || e.button !== 0) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drag = e.pointerId;
      x = e.clientX;
      y = e.clientY;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (e) => {
      if (drag !== e.pointerId) return;
      move((x - e.clientX) * 0.008, (e.clientY - y) * 0.006);
      x = e.clientX;
      y = e.clientY;
    },
    { signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (e) => {
      if (e.pointerId === drag) drag = -1;
    },
    { signal },
  );
  return {
    reset,
    record,
    available,
    begin,
    update,
    stop,
    move,
    freeze() {
      frozen = !frozen;
      return frozen;
    },
    ended: () => clock >= duration,
  };
}
