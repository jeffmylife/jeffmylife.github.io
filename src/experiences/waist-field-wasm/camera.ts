export const views = ["Overview", "Waist", "Top-down"] as const;
export type View = (typeof views)[number];

const clamp = (n: number, low: number, high: number) =>
  Math.max(low, Math.min(high, n));

// Camera-space offsets keep panning and pointer picking in the same coordinate system.
export function createCamera(canvas: HTMLCanvasElement, onManual: () => void) {
  const initial = { yaw: 0.4, pitch: 0.24, zoom: 1, x: 0, y: 0.18 };
  const target = { ...initial };
  const pose = { ...initial };
  const keys = Object.keys(pose) as (keyof typeof pose)[];
  const right = new Float32Array(3);
  const up = new Float32Array(3);
  const eye = new Float32Array(3);
  const magnet = new Float32Array(3);
  let mouseX = 0,
    mouseY = 0,
    force = 0,
    over = false;
  let lastMove = -Infinity;
  let width = 1,
    height = 1,
    unit = 1;
  const pointers = new Map<number, PointerEvent>();
  const events = new AbortController();
  const signal = events.signal;

  function manual() {
    lastMove = performance.now();
    onManual();
  }
  function pan(dx: number, dy: number) {
    target.x = clamp(target.x + dx / unit, -2.6, 2.6);
    target.y = clamp(target.y - dy / unit, -2.2, 2.2);
  }
  function orbit(dx: number, dy: number) {
    target.yaw -= dx * 0.007;
    target.pitch = clamp(target.pitch + dy * 0.006, -1.57, 1.57);
  }
  function zoom(factor: number) {
    target.zoom = clamp(target.zoom * factor, 0.62, 4.8);
  }
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, event);
      over = true;
      mouseX = event.offsetX;
      mouseY = event.offsetY;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      over = true;
      mouseX = event.offsetX;
      mouseY = event.offsetY;
      const prev = pointers.get(event.pointerId);
      if (!prev) return;
      manual();
      const dx = event.clientX - prev.clientX;
      const dy = event.clientY - prev.clientY;
      pointers.set(event.pointerId, event);
      if (pointers.size > 1) {
        const other = Array.from(pointers.values()).find(
          (p) => p.pointerId !== event.pointerId,
        )!;
        const distance = (p: PointerEvent) =>
          Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY);
        zoom(distance(event) / Math.max(1, distance(prev)));
        pan(dx / 2, dy / 2);
      } else if (event.shiftKey || event.buttons === 2) {
        pan(dx, dy);
      } else {
        orbit(dx, dy);
      }
    },
    { signal },
  );
  canvas.addEventListener(
    "lostpointercapture",
    (event) => {
      pointers.delete(event.pointerId);
      if (event.pointerType !== "mouse") over = false;
    },
    { signal },
  );
  canvas.addEventListener(
    "pointerleave",
    () => {
      over = false;
    },
    { signal },
  );
  canvas.addEventListener("contextmenu", (event) => event.preventDefault(), {
    signal,
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      manual();
      zoom(Math.exp(-event.deltaY * (event.deltaMode ? 0.04 : 0.0015)));
    },
    { signal, passive: false },
  );
  canvas.addEventListener(
    "keydown",
    (event) => {
      const dx =
        Number(event.key === "ArrowRight") - Number(event.key === "ArrowLeft");
      const dy =
        Number(event.key === "ArrowDown") - Number(event.key === "ArrowUp");
      if (event.key === "+" || event.key === "=") zoom(1.15);
      else if (event.key === "-") zoom(1 / 1.15);
      else if (dx || dy) {
        if (event.shiftKey) pan(dx * 16, dy * 16);
        else orbit(dx * 20, dy * 20);
      } else return;
      event.preventDefault();
      manual();
    },
    { signal },
  );

  return {
    pose,
    right,
    up,
    eye,
    magnet,
    dispose() {
      events.abort();
    },
    resize(w: number, h: number) {
      width = w;
      height = h;
    },
    view(name: View) {
      Object.assign(target, initial);
      target.yaw +=
        Math.round((pose.yaw - target.yaw) / (2 * Math.PI)) * (2 * Math.PI);
      if (name !== "Overview") target.y = 0;
      if (name === "Waist") target.zoom = 2.45;
      if (name === "Top-down") {
        target.pitch = Math.PI / 2;
        target.zoom = 0.81;
      }
      lastMove = performance.now();
    },
    update(dt: number, now: number, running: boolean, reduced: boolean) {
      if (running && !reduced && !pointers.size && now - lastMove > 4500)
        target.yaw += dt * 0.043;
      const damping = reduced ? 1 : 1 - Math.exp(-dt * 9);
      let moving = false;
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        const delta = target[k] - pose[k];
        if (Math.abs(delta) < 0.0001) pose[k] = target[k];
        else {
          pose[k] += delta * damping;
          moving = true;
        }
      }
      const a = Math.cos(pose.yaw),
        b = Math.sin(pose.yaw);
      const c = Math.cos(pose.pitch),
        d = Math.sin(pose.pitch);
      right[0] = a;
      right[2] = -b;
      up[0] = -b * d;
      up[1] = c;
      up[2] = -a * d;
      eye[0] = b * c;
      eye[1] = d;
      eye[2] = a * c;
      unit = Math.min(width / 6.35, height / 5.86) * pose.zoom;
      const mx = (mouseX - width / 2) / unit - pose.x;
      const my = (height / 2 - mouseY) / unit - pose.y;
      for (let i = 0; i < 3; i++) magnet[i] = mx * right[i] + my * up[i];
      force +=
        ((over && running ? (pointers.size ? 1.6 : 0.95) : 0) - force) *
        damping;
      return moving;
    },
    get pull() {
      return force;
    },
    get scaleX() {
      return (2 * unit) / width;
    },
    get scaleY() {
      return (2 * unit) / height;
    },
  };
}
