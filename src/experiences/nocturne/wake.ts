import { DataTexture, LinearFilter } from "three";
import { clamp } from "../vespers/forge";

const size = 256,
  scale = size / 128;

// The ground remembers the player. Red is what has grown and stays, green
// is the light left by a recent step, blue is the glow of a woken lantern.
// Stone, moss and flowers all read this one map of the island.
export class Wake {
  private readonly data = new Uint8Array(size * size * 4);
  readonly texture = new DataTexture(this.data, size, size);
  private readonly fresh = new Float32Array(size * size);
  private x = 1e3;
  private z = 1e3;
  private clock = 0;
  private dirty = true;

  constructor() {
    this.texture.minFilter = this.texture.magFilter = LinearFilter;
  }
  private each(x: number, z: number, r: number, paint: (texel: number, u: number) => void) {
    const cx = (x + 64) * scale - 0.5,
      cz = (z + 70) * scale - 0.5,
      s = r * scale;
    for (let j = Math.max(0, Math.ceil(cz - s)); j <= Math.min(size - 1, cz + s); j++)
      for (let i = Math.max(0, Math.ceil(cx - s)); i <= Math.min(size - 1, cx + s); i++) {
        const u = Math.hypot(i - cx, j - cz) / s;
        if (u < 1) paint(i + j * size, u);
      }
    this.dirty = true;
  }
  grow(x: number, z: number, r: number, light = 1) {
    this.each(x, z, r, (i, u) => {
      const k = clamp((1 - u) * 2.1);
      this.data[i * 4] = Math.max(this.data[i * 4], 255 * k);
      this.fresh[i] = Math.max(this.fresh[i], k * light);
    });
  }
  glow(x: number, z: number, r: number, power: number) {
    this.each(x, z, r, (i, u) => {
      this.data[i * 4 + 2] = Math.max(this.data[i * 4 + 2], 255 * power * (1 - u) ** 2);
    });
  }
  // A step every 30 cm. A jump to another place leaves no line between.
  walk(x: number, z: number) {
    const d = Math.hypot(x - this.x, z - this.z);
    if (d < 0.3) return;
    this.x = x;
    this.z = z;
    this.grow(x, z, 2.35);
  }
  update(dt: number) {
    this.clock += dt;
    if (this.clock < 0.04) return;
    const decay = Math.exp(-this.clock * 0.42);
    this.clock = 0;
    for (let i = 0; i < this.fresh.length; i++) {
      const v = this.fresh[i];
      if (!v) continue;
      this.fresh[i] = v < 0.005 ? 0 : v * decay;
      this.data[i * 4 + 1] = 255 * this.fresh[i];
      this.dirty = true;
    }
    if (this.dirty) this.texture.needsUpdate = true;
    this.dirty = false;
  }
  clear() {
    this.data.fill(0);
    this.fresh.fill(0);
    this.x = this.z = 1e3;
    this.dirty = true;
  }
}
