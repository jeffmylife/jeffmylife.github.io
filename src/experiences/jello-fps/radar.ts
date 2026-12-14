import { Hazard, S, T } from "./abi.mjs";

const colors = [
  "rgb(255 199 62)",
  "rgb(255 81 83)",
  "rgb(30 244 194)",
  "rgb(165 133 255)",
  "rgb(168 240 255)",
];
const tau = Math.PI * 2;

// Keep intake at the top and gate at the bottom. Heading and sight cone
// rotate with the camera. Arena coordinates are identical to the physics.
export function createRadar(canvas: HTMLCanvasElement, state: Float32Array, targets: Float32Array) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const c = ctx;
  c.setTransform(8, 0, 0, 8, 102, 133);
  c.lineWidth = 0.16;
  return function paint() {
    c.clearRect(-13, -17, 26, 31);
    c.fillStyle = "rgb(138 205 237 / 15%)";
    c.fillRect(-10, -15, 5.05, 27);
    c.fillRect(4.95, -15, 5.05, 27);
    c.strokeStyle = "rgb(161 215 239 / 60%)";
    c.strokeRect(-10, -15, 20, 27);
    c.fillStyle = "rgb(156 190 205 / 82%)";
    c.fillRect(-4.76, -4.86, 1.72, 2.32);
    c.fillRect(3.04, -7.26, 1.72, 2.32);
    c.fillStyle = colors[2];
    c.fillRect(-10, 9.5, 20, 0.24);
    if (state[S.hazard] === Hazard.mark) {
      c.beginPath();
      c.arc(state[S.markX], state[S.markZ], state[S.radius], 0, tau);
      c.fillStyle = "rgb(255 50 96 / 35%)";
      c.fill();
      c.strokeStyle = colors[1];
      c.stroke();
    } else if (state[S.hazard] === Hazard.sweep) {
      c.fillStyle = colors[0];
      c.fillRect(-6.04, state[S.markZ], 12.08, 0.39);
    }
    const x = state[S.x],
      z = state[S.z],
      angle = state[S.yaw] - Math.PI / 2;
    c.beginPath();
    c.moveTo(x, z);
    c.arc(x, z, 6.6, angle - 0.77, angle + 0.77);
    c.fillStyle = "rgb(212 235 255 / 19%)";
    c.fill();
    for (let i = 0; i < targets.length; i += T.length) {
      const r = targets[i + T.radius];
      if (r <= 0) continue;
      c.beginPath();
      c.arc(targets[i], targets[i + T.z], 0.5 + r * 0.29, 0, tau);
      c.fillStyle = colors[targets[i + T.seal] ? 4 : targets[i + T.color]];
      c.fill();
    }
    c.beginPath();
    c.moveTo(x + 1.57 * Math.cos(angle), z + 1.57 * Math.sin(angle));
    c.lineTo(x + Math.cos(angle + 2.39), z + Math.sin(angle + 2.39));
    c.lineTo(x + Math.cos(angle - 2.39), z + Math.sin(angle - 2.39));
    c.closePath();
    c.fillStyle = "white";
    c.fill();
  };
}
