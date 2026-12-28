import { cell, type Kind, type Land, type Site } from "./land";
import { tintOf, type Company } from "./company";
import { chance, clamp, smooth } from "./noise";
import type { Traveller } from "./wire";

const chunk = 64; // map pixels in one painted square
const metres = 4; // land covered by one map pixel
export const sight = 420; // how far around the walked path the map is known

export interface ChartState {
  x: number;
  z: number;
  yaw: number;
  trail: number[];
  woken: Set<string>;
  company: Company | null;
}

// The map in the menu. It is painted straight from the land, only where the
// player has been, a few squares at a time.
export class Chart {
  private readonly tiles = new Map<string, { image: HTMLCanvasElement; born: number }>();
  private readonly g;
  private readonly layer = document.createElement("canvas");
  private readonly mask = document.createElement("canvas");
  private readonly blob = document.createElement("canvas");
  private readonly events = new AbortController();
  private readonly size;
  private frame = 0;
  private w = 1;
  private h = 1;
  private zoom = 2.4; // screen pixels to one map pixel
  private cx: number;
  private cz: number;
  private over: Site | Traveller | null = null;
  private readonly unwatch: (() => void) | undefined;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly land: Land,
    private readonly state: ChartState,
    private readonly pick: (s: Site) => void,
    private readonly hover: (s: Site | null, known: boolean) => void,
    private readonly meet: (who: Traveller, going: boolean) => void,
  ) {
    this.g = canvas.getContext("2d")!;
    this.cx = state.x;
    this.cz = state.z;
    const r = 128,
      q = this.blob.getContext("2d")!;
    this.blob.width = this.blob.height = r * 2;
    const f = q.createRadialGradient(r, r, r * 0.45, r, r, r);
    f.addColorStop(0, "#000");
    f.addColorStop(1, "transparent");
    q.fillStyle = f;
    q.fillRect(0, 0, r * 2, r * 2);
    this.size = new ResizeObserver(() => {
      const d = Math.min(2, window.devicePixelRatio || 1);
      this.w = canvas.clientWidth;
      this.h = canvas.clientHeight;
      for (const c of [canvas, this.layer]) {
        c.width = this.w * d;
        c.height = this.h * d;
        c.getContext("2d")!.setTransform(d, 0, 0, d, 0, 0);
      }
      this.mask.width = this.w;
      this.mask.height = this.h;
      this.ask();
    });
    this.size.observe(canvas);
    this.unwatch = state.company?.watch(() => this.ask());
    this.listen();
  }

  private listen() {
    const { canvas } = this,
      { signal } = this.events,
      down = new Map<number, [number, number]>();
    let moved = 0,
      spread = 0;
    const at = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top] as const;
    };
    const gap = () => {
      const [a, b] = [...down.values()];
      return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
    };
    canvas.addEventListener(
      "pointerdown",
      (e) => {
        down.set(e.pointerId, [e.clientX, e.clientY]);
        moved = 0;
        spread = gap();
        canvas.setPointerCapture(e.pointerId);
      },
      { signal },
    );
    canvas.addEventListener(
      "pointermove",
      (e) => {
        const was = down.get(e.pointerId);
        if (!was) {
          const who = this.someone(...at(e), 20),
            s = who ? null : this.find(...at(e), 26);
          if ((who ?? s) !== this.over) {
            this.over = who ?? s;
            canvas.style.cursor = who || (s && this.state.woken.has(s.key)) ? "pointer" : "";
            if (who) this.meet(who, false);
            else this.hover(s, !!s && this.known(s.x, s.z));
          }
          return;
        }
        down.set(e.pointerId, [e.clientX, e.clientY]);
        const k = metres / this.zoom / down.size;
        this.cx -= (e.clientX - was[0]) * k;
        this.cz -= (e.clientY - was[1]) * k;
        moved += Math.hypot(e.clientX - was[0], e.clientY - was[1]);
        if (down.size === 2) {
          const now = gap();
          if (spread) this.scale(now / spread);
          spread = now;
        }
        this.ask();
      },
      { signal },
    );
    for (const name of ["pointerup", "pointercancel"] as const)
      canvas.addEventListener(
        name,
        (e) => {
          down.delete(e.pointerId);
          if (name === "pointerup" && moved < 7) {
            const who = this.someone(...at(e), 26);
            if (who) return this.meet(who, true);
            const s = this.find(...at(e), 34);
            this.hover(s, !!s && this.known(s.x, s.z));
            if (s && this.state.woken.has(s.key)) this.pick(s);
          }
        },
        { signal },
      );
    canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.scale(Math.exp(-clamp(e.deltaY, -90, 90) * 0.004));
        this.ask();
      },
      { signal, passive: false },
    );
    canvas.addEventListener(
      "keydown",
      (e) => {
        const move: Record<string, [number, number]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        if (move[e.key]) {
          this.cx += move[e.key][0] * 90;
          this.cz += move[e.key][1] * 90;
        } else if (e.key === "+" || e.key === "=") this.scale(1.25);
        else if (e.key === "-") this.scale(0.8);
        else return;
        e.preventDefault();
        this.ask();
      },
      { signal },
    );
  }
  private scale(by: number) {
    this.zoom = clamp(this.zoom * by, 0.55, 4);
  }
  private known(x: number, z: number) {
    const { trail, x: px, z: pz } = this.state;
    if (Math.hypot(x - px, z - pz) < sight * 0.86) return true;
    for (let i = 0; i < trail.length; i += 2)
      if (Math.hypot(trail[i] - x, trail[i + 1] - z) < sight * 0.86) return true;
    return false;
  }
  private someone(sx: number, sy: number, near: number) {
    const [x, z] = this.under(sx, sy),
      far = (p: Traveller) => Math.hypot(p.x - x, p.z - z);
    let best: Traveller | null = null;
    for (const p of this.state.company?.everyone ?? []) if (!best || far(p) < far(best)) best = p;
    return best && far(best) < (near * metres) / this.zoom ? best : null;
  }
  private under(sx: number, sy: number) {
    return [
      this.cx + ((sx - this.w / 2) * metres) / this.zoom,
      this.cz + ((sy - this.h / 2) * metres) / this.zoom,
    ] as const;
  }
  private find(sx: number, sy: number, near: number) {
    const [x, z] = this.under(sx, sy),
      r = (near * metres) / this.zoom;
    let best: Site | null = null,
      d = r;
    for (const s of this.land.around(x, z, r)) {
      const q = Math.hypot(s.x - x, s.z - z);
      if (q < d && this.known(s.x, s.z)) [best, d] = [s, q];
    }
    return best;
  }
  private ask() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private paint(i: number, j: number) {
    const c = document.createElement("canvas");
    c.width = c.height = chunk;
    const q = c.getContext("2d")!,
      image = q.createImageData(chunk, chunk),
      d = image.data,
      n = chunk + 1,
      land = this.land,
      heights = new Float32Array(n * n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++)
        heights[y * n + x] = land.height((i * chunk + x) * metres, (j * chunk + y) * metres);
    const trails = land.trailsNear((i + 0.5) * chunk * metres, (j + 0.5) * chunk * metres, chunk * metres);
    for (let y = 0; y < chunk; y++)
      for (let x = 0; x < chunk; x++) {
        const X = i * chunk + x,
          Y = j * chunk + y,
          h = heights[y * n + x],
          slope = heights[y * n + x + 1] - h + (heights[(y + 1) * n + x] - h);
        const light = 1 + clamp(slope * -0.13, -0.55, 0.75),
          k = (y * chunk + x) * 4;
        let r, g, b;
        if (h < 0) {
          const t = smooth(-7, 0, h);
          [r, g, b] = [30 + 34 * t, 78 + 50 * t, 98 + 42 * t];
        } else {
          const t = smooth(18, 120, h),
            wood = land.wood(X * metres, Y * metres, h),
            shade = (1 - wood * (chance(X >> 1, Y >> 1, 11) < 0.5 ? 0.6 : 0.42)) * light;
          [r, g, b] = [(82 + 92 * t) * shade, (112 + 56 * t) * shade, (72 + 82 * t) * shade];
          if (h < 1) [r, g, b] = [150, 156, 126];
          const path = trails.length ? land.path(X * metres, Y * metres, 8, trails) : 9;
          if (path < 5) [r, g, b] = [206, 186, 142];
        }
        d[k] = r;
        d[k + 1] = g;
        d[k + 2] = b;
        d[k + 3] = 255;
      }
    q.putImageData(image, 0, 0);
    return c;
  }

  private draw = () => {
    this.frame = 0;
    const { g, w, h, state: s, zoom } = this,
      q = this.layer.getContext("2d")!,
      m = this.mask.getContext("2d")!,
      now = performance.now();
    const k = zoom / metres,
      ox = w / 2 - this.cx * k,
      oz = h / 2 - this.cz * k,
      side = chunk * zoom,
      reach = sight * k;
    let more = false;
    g.fillStyle = "#070b0e";
    g.fillRect(0, 0, w, h);
    q.clearRect(0, 0, w, h);
    const wait: [number, number, number, string][] = [];
    for (let j = Math.floor(-oz / side); j <= Math.floor((h - oz) / side); j++)
      for (let i = Math.floor(-ox / side); i <= Math.floor((w - ox) / side); i++) {
        const key = i + "," + j,
          tile = this.tiles.get(key);
        if (tile) {
          q.globalAlpha = Math.min(1, (now - tile.born) / 320 + 0.05);
          if (q.globalAlpha < 1) more = true;
          const x = Math.round(ox + i * side),
            y = Math.round(oz + j * side);
          q.drawImage(
            tile.image,
            x,
            y,
            Math.round(ox + (i + 1) * side) - x,
            Math.round(oz + (j + 1) * side) - y,
          );
        } else {
          const mx = (i + 0.5) * chunk * metres,
            mz = (j + 0.5) * chunk * metres,
            r = sight + chunk * metres * 0.71;
          let near = Math.hypot(mx - s.x, mz - s.z) < r;
          for (let t = 0; !near && t < s.trail.length; t += 2)
            near = Math.hypot(s.trail[t] - mx, s.trail[t + 1] - mz) < r;
          if (near) wait.push([Math.hypot(mx - this.cx, mz - this.cz), i, j, key]);
        }
      }
    q.globalAlpha = 1;
    wait.sort((a, b) => a[0] - b[0]);
    for (const [, i, j, key] of wait) {
      more = true;
      if (performance.now() - now > 13) break;
      this.tiles.set(key, { image: this.paint(i, j), born: now });
    }
    m.clearRect(0, 0, w, h);
    const clear = (x: number, z: number) => {
      const X = ox + x * k,
        Y = oz + z * k;
      if (X > -reach && Y > -reach && X < w + reach && Y < h + reach)
        m.drawImage(this.blob, X - reach, Y - reach, reach * 2, reach * 2);
    };
    for (let t = 0; t < s.trail.length; t += 2) clear(s.trail[t], s.trail[t + 1]);
    clear(s.x, s.z);
    q.globalCompositeOperation = "destination-in";
    q.drawImage(this.mask, 0, 0, w, h);
    q.globalCompositeOperation = "source-over";
    g.drawImage(this.layer, 0, 0, w, h);
    const px = ox + s.x * k,
      pz = oz + s.z * k,
      f = g.createRadialGradient(px, pz, 0, px, pz, 90);
    f.addColorStop(0, "rgba(255,170,80,.36)");
    f.addColorStop(1, "rgba(255,150,70,0)");
    g.fillStyle = f;
    g.fillRect(px - 90, pz - 90, 180, 180);

    const font = getComputedStyle(this.canvas).fontFamily;
    g.textAlign = "center";
    for (const site of this.land.around(this.cx, this.cz, Math.hypot(w, h) / 2 / k + cell)) {
      const x = ox + site.x * k,
        y = oz + site.z * k;
      if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
      if (!this.known(site.x, site.z)) {
        // Something is out there. It shows as an ember until you go and see.
        if (Math.hypot(site.x - s.x, site.z - s.z) > 1150) continue;
        g.fillStyle = "rgba(255,190,110,.13)";
        g.beginPath();
        g.arc(x, y, 9, 0, 7);
        g.fill();
        g.fillStyle = "#ffc988";
        g.beginPath();
        g.arc(x, y, 2.4, 0, 7);
        g.fill();
        continue;
      }
      const lit = s.woken.has(site.key);
      this.icon(site.kind, x, y, lit);
      if (zoom < 0.9 && !lit) continue;
      g.font = `${lit ? 14 : 13}px ${font}`;
      g.lineWidth = 3.4;
      g.strokeStyle = "rgba(4,8,10,.88)";
      g.strokeText(site.name, x, y + 29);
      g.fillStyle = lit ? "#c9f7e6" : "#f4ead8";
      g.fillText(site.name, x, y + 29);
    }
    for (const o of s.company?.everyone ?? []) {
      const x = ox + o.x * k,
        y = oz + o.z * k,
        colour = tintOf(o.flame);
      if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue;
      const halo = g.createRadialGradient(x, y, 0, x, y, 26);
      halo.addColorStop(0, colour + "88");
      halo.addColorStop(1, colour + "00");
      g.fillStyle = halo;
      g.fillRect(x - 26, y - 26, 52, 52);
      g.beginPath();
      g.arc(x, y, 4.6, 0, 7);
      g.fillStyle = colour;
      g.fill();
      g.lineWidth = 1.6;
      g.strokeStyle = "#fff8ea";
      g.stroke();
    }
    g.save();
    g.translate(px, pz);
    g.rotate(-s.yaw);
    g.beginPath();
    g.moveTo(0, -10);
    g.lineTo(6.5, 7);
    g.lineTo(0, 3.5);
    g.lineTo(-6.5, 7);
    g.closePath();
    g.fillStyle = "#ff9d3f";
    g.fill();
    g.lineWidth = 1.8;
    g.strokeStyle = "#fff2dc";
    g.stroke();
    g.restore();
    if (more) this.ask();
  };
  private icon(kind: Kind, x: number, y: number, lit: boolean) {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.lineWidth = 1.7;
    g.lineJoin = "round";
    if (lit) {
      const f = g.createRadialGradient(0, 0, 4, 0, 0, 30);
      f.addColorStop(0, "rgba(143,240,210,.42)");
      f.addColorStop(1, "rgba(143,240,210,0)");
      g.fillStyle = f;
      g.fillRect(-30, -30, 60, 60);
    }
    g.beginPath();
    g.arc(0, 0, 13, 0, 7);
    g.fillStyle = "rgba(6,10,12,.84)";
    g.fill();
    g.strokeStyle = lit ? "#8ff0d2" : "#ffd7a0";
    g.beginPath();
    if (kind === "castle") {
      g.moveTo(-7, 6);
      for (const [a, b] of [
        [-7, -5],
        [-4, -5],
        [-4, -1],
        [-2, -1],
        [-2, -7],
        [2, -7],
        [2, -1],
        [4, -1],
        [4, -5],
        [7, -5],
        [7, 6],
      ])
        g.lineTo(a, b);
      g.closePath();
    } else if (kind === "tower") {
      g.moveTo(-3.5, 7);
      for (const [a, b] of [
        [-3, -3],
        [0, -8],
        [3, -3],
        [3.5, 7],
      ])
        g.lineTo(a, b);
      g.closePath();
    } else if (kind === "cave") {
      g.moveTo(-7, 6);
      g.quadraticCurveTo(-7, -7, 0, -7);
      g.quadraticCurveTo(7, -7, 7, 6);
      g.moveTo(-3, 6);
      g.quadraticCurveTo(-3, -1, 0, -1);
      g.quadraticCurveTo(3, -1, 3, 6);
    } else if (kind === "ring") {
      g.arc(0, 0, 7, 0, 7);
      g.moveTo(5.4, 4.5);
      g.ellipse(0, 0, 7, 2.7, 0.7, 0, 7);
    } else
      for (const b of [-4, 0, 4]) {
        g.moveTo(-7, b);
        g.quadraticCurveTo(-3.5, b - 4, 0, b);
        g.quadraticCurveTo(3.5, b + 4, 7, b);
      }
    g.stroke();
    g.restore();
  }
  dispose() {
    this.unwatch?.();
    this.events.abort();
    this.size.disconnect();
    cancelAnimationFrame(this.frame);
  }
}
