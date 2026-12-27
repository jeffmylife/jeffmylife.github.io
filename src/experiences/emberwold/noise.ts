export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// Frame-rate independent easing.
export const ease = (from: number, to: number, rate: number, dt: number) =>
  mix(to, from, Math.exp(-rate * dt));

export function hashName(name: string) {
  let h = 2166136261;
  for (const c of name.trim().toLowerCase()) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return h >>> 0;
}
export function hash(x: number, y: number, k: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}
export const chance = (x: number, y: number, k: number) => hash(x, y, k) / 4294967296;

// A small repeatable random sequence.
export function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Gradient noise, roughly -1 to 1, with no repeat distance.
export function noise(x: number, y: number, k: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j;
  const a = u * u * u * (u * (u * 6 - 15) + 10),
    b = v * v * v * (v * (v * 6 - 15) + 10);
  const n00 = slope(hash(i, j, k), u, v),
    n10 = slope(hash(i + 1, j, k), u - 1, v),
    n01 = slope(hash(i, j + 1, k), u, v - 1),
    n11 = slope(hash(i + 1, j + 1, k), u - 1, v - 1);
  return ((n00 + (n10 - n00) * a) * (1 - b) + (n01 + (n11 - n01) * a) * b) * 1.5;
}
function slope(h: number, x: number, y: number) {
  switch (h & 7) {
    case 0:
      return x + 0.414 * y;
    case 1:
      return x - 0.414 * y;
    case 2:
      return -x + 0.414 * y;
    case 3:
      return -x - 0.414 * y;
    case 4:
      return y + 0.414 * x;
    case 5:
      return y - 0.414 * x;
    case 6:
      return -y + 0.414 * x;
    default:
      return -y - 0.414 * x;
  }
}
export function fbm(x: number, y: number, k: number, octaves: number) {
  let sum = 0,
    size = 0.5;
  for (let o = 0; o < octaves; o++) {
    sum += noise(x, y, k + o) * size;
    const px = x;
    x = x * 1.62 + y * 1.18 + 3.1;
    y = y * 1.62 - px * 1.18 + 7.7;
    size *= 0.5;
  }
  return sum;
}
// Pick by weight: the first choice whose limit is above the roll.
export function choose<T>(roll: number, choices: readonly (readonly [limit: number, choice: T])[]): T {
  return (choices.find(([limit]) => roll < limit) ?? choices[choices.length - 1])[1];
}
// Noise in three dimensions, for caves and sculpted stone.
export function noise3(x: number, y: number, z: number, k: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    l = Math.floor(z);
  const u = x - i,
    v = y - j,
    w = z - l;
  const a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v),
    c = w * w * (3 - 2 * w);
  const at = (p: number, q: number, r: number) => chance(i + p + (l + r) * 7919, j + q, k);
  const low = mix(mix(at(0, 0, 0), at(1, 0, 0), a), mix(at(0, 1, 0), at(1, 1, 0), a), b);
  const high = mix(mix(at(0, 0, 1), at(1, 0, 1), a), mix(at(0, 1, 1), at(1, 1, 1), a), b);
  return mix(low, high, c) * 2 - 1;
}
