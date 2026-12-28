import {
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type WebGLRenderer,
} from "three";
import { loadBodies, type Bodies } from "./bodies";
import { fbm, noise } from "./noise";

export interface Artwork {
  skin: DataArrayTexture;
  relief: DataArrayTexture;
  leaf: DataArrayTexture;
  noise: DataTexture;
  torch: Texture;
  sword: Texture;
  deer: Bodies;
  wanderer: Bodies;
  shiba: Bodies;
}

async function picture(name: string, cancel: AbortSignal) {
  const response = await fetch(`/emberwold/${name}.webp`, { signal: cancel });
  if (!response.ok) throw Error("Some of the artwork didn’t load. Check your connection and try again.");
  return createImageBitmap(await response.blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
}
function pixels(image: ImageBitmap, size: number, layer: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const tile = image.width / 4;
  g.drawImage(image, (layer % 4) * tile, (layer >> 2) * tile, tile, tile, 0, 0, size, size);
  return g.getImageData(0, 0, size, size).data;
}
function stack(data: Uint8Array<ArrayBuffer>, size: number, colour: boolean, repeat: boolean, sharp: number) {
  const t = new DataArrayTexture(data, size, size, 8);
  if (colour) t.colorSpace = SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = sharp;
  t.needsUpdate = true;
  return t;
}
const pause = () => new Promise((done) => setTimeout(done));

export async function loadArtwork(
  renderer: WebGLRenderer,
  light: boolean,
  cancel: AbortSignal,
): Promise<Artwork> {
  const [[skins, leaves, torch, sword], wanderer, shiba, deer] = await Promise.all([
    Promise.all(["skins", "leaves", "torch-arm", "sword-arm"].map((name) => picture(name, cancel))),
    loadBodies("wanderer", cancel),
    loadBodies("shiba", cancel),
    loadBodies("deer", cancel),
  ]);
  const size = light ? 512 : 1024,
    fine = 512,
    sharp = Math.min(light ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  const colour = new Uint8Array(size * size * 4 * 8),
    bump = new Uint8Array(fine * fine * 4 * 8),
    leaf = new Uint8Array(size * size * 4 * 8);
  // Broad and fine relief are both read out of the photographs.
  const reach = [2.6, 1.7, 2.4, 3.1, 3.4, 1.7, 1.1, 3];
  for (let k = 0; k < 8; k++) {
    leaf.set(pixels(leaves, size, k), size * size * 4 * k);
    const c = pixels(skins, size, k),
      at = size * size * 4 * k;
    colour.set(c, at);
    let low = 0;
    for (let i = 0; i < c.length; i += 64) low += c[i] * 0.3 + c[i + 1] * 0.59 + c[i + 2] * 0.11;
    low /= c.length / 64;
    for (let i = 0; i < size * size; i++) {
      const v = c[i * 4] * 0.3 + c[i * 4 + 1] * 0.59 + c[i * 4 + 2] * 0.11;
      colour[at + i * 4 + 3] = Math.max(0, Math.min(255, 128 + (v - low) * 1.35));
    }
    const s = pixels(skins, fine, k),
      n = fine,
      h = new Float32Array(n * n),
      soft = new Float32Array(n * n),
      temp = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) h[i] = (s[i * 4] * 0.3 + s[i * 4 + 1] * 0.59 + s[i * 4 + 2] * 0.11) / 255;
    // A running blur separates broad hollows from fine grain.
    const r = 7;
    for (const [from, to, dx, dy] of [
      [h, temp, 1, 0],
      [temp, soft, 0, 1],
    ] as const)
      for (let a = 0; a < n; a++) {
        let sum = 0;
        const at = (b: number) => from[dx ? a * n + ((b + n) & (n - 1)) : ((b + n) & (n - 1)) * n + a * dy];
        for (let b = -r; b <= r; b++) sum += at(b);
        for (let b = 0; b < n; b++) {
          to[dx ? a * n + b : b * n + a] = sum / (2 * r + 1);
          sum += at(b + r + 1) - at(b - r);
        }
      }
    const get = (x: number, y: number) => {
      const i = ((y + n) & (n - 1)) * n + ((x + n) & (n - 1));
      return h[i] * 0.55 + soft[i] * 1.5;
    };
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4 + n * n * 4 * k,
          q = y * n + x;
        const gx = (get(x - 1, y) - get(x + 1, y)) * reach[k] * 1.6,
          gy = (get(x, y - 1) - get(x, y + 1)) * reach[k] * 1.6,
          l = Math.hypot(gx, gy, 1);
        bump[i] = (gx / l) * 127 + 128;
        bump[i + 1] = (gy / l) * 127 + 128;
        bump[i + 2] = Math.max(40, Math.min(255, 205 + (h[q] - soft[q]) * 620 + (soft[q] - low / 255) * 300));
        bump[i + 3] = 255;
      }
    await pause();
    cancel.throwIfAborted();
  }
  const arm = (image: ImageBitmap) => {
    const t = new Texture(image);
    t.colorSpace = SRGBColorSpace;
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return {
    skin: stack(colour, size, true, true, sharp),
    relief: stack(bump, fine, false, true, sharp),
    leaf: stack(leaf, size, true, false, sharp),
    noise: clouds(),
    torch: arm(torch),
    sword: arm(sword),
    wanderer,
    shiba,
    deer,
  };
}

// Four channels of soft noise that wrap, used for wind, mist, wear and cloud.
function clouds() {
  const n = 256,
    data = new Uint8Array(n * n * 4);
  const wrap = (x: number, y: number, k: number, f: number) => {
    const u = x / n,
      v = y / n,
      at = (a: number, b: number) =>
        k === 3 ? noise(a * f, b * f, 900) * 0.6 : fbm(a * f, b * f, 700 + k * 9, 5);
    const a = u * u * (3 - 2 * u),
      b = v * v * (3 - 2 * v);
    return (
      (at(u, v) * (1 - a) + at(u - 1, v) * a) * (1 - b) + (at(u, v - 1) * (1 - a) + at(u - 1, v - 1) * a) * b
    );
  };
  for (let k = 0; k < 4; k++) {
    const values = new Float32Array(n * n);
    let low = 1e9,
      high = -1e9;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const v = wrap(x, y, k, [5, 7, 9, 23][k]);
        values[y * n + x] = v;
        low = Math.min(low, v);
        high = Math.max(high, v);
      }
    for (let i = 0; i < n * n; i++) data[i * 4 + k] = ((values[i] - low) / (high - low)) * 255;
  }
  const t = new DataTexture(data, n, n);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
