import { CanvasTexture, DoubleSide, LinearMipmapLinearFilter, RepeatWrapping, type IUniform } from "three";
import { Builder } from "./build";
import { dice } from "./noise";
import { surface, type Uniforms } from "./surfaces";

// An alphabet nobody can read any more: one stave with a few strokes each.
let sheet: CanvasTexture | null = null;
function letters() {
  if (sheet) return sheet;
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 64;
  const g = canvas.getContext("2d")!,
    random = dice(406);
  g.fillStyle = "#000";
  g.fillRect(0, 0, 2048, 64);
  g.strokeStyle = "#fff";
  g.lineWidth = 3.8;
  g.lineCap = "square";
  for (let k = 0; k < 32; k++) {
    const x = k * 64 + 22 + random() * 20,
      side = random() < 0.5 ? 1 : -1;
    g.beginPath();
    g.moveTo(x, 10);
    g.lineTo(x, 54);
    const marks = 1 + Math.floor(random() * 3);
    for (let m = 0; m < marks; m++) {
      const y = 12 + ((m + random() * 0.6) / marks) * 30,
        reach = side * (random() < 0.25 ? -1 : 1) * (11 + random() * 6),
        fall = (random() < 0.7 ? 1 : -1) * (7 + random() * 7);
      g.moveTo(x, y);
      g.lineTo(x + reach, y + fall);
      if (random() < 0.12) g.lineTo(x, y + fall * 2);
    }
    g.stroke();
  }
  sheet = new CanvasTexture(canvas);
  sheet.wrapS = RepeatWrapping;
  sheet.minFilter = LinearMipmapLinearFilter;
  sheet.anisotropy = 4;
  return sheet;
}

export function bronzeSurface(shared: Uniforms, awake: IUniform<number>) {
  return surface(
    shared,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vData = data;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData;
uniform sampler2D tRunes; uniform float uAwake;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  vec2 u = vUv * vec2(1., .9);
  vec4 c = skin(u, BRONZE); vec3 r = relief(u, BRONZE);
  vec3 t = normalize(cross(vec3(.13, 1., .07), n)), b = cross(n, t);
  float green = smoothstep(.0, .09, c.g - c.r);
  // Letters are cut into the band marked by the builder.
  float cutIn = vData.x > .5 ? texture2D(tRunes, vec2(vUv.x / 26., vData.y)).r * smoothstep(0., .08, vData.y) * smoothstep(1., .92, vData.y) : 0.;
  vec3 bump = emboss(n, t, b, r.xy, 1.1);
  float worn = smoothstep(.45, .7, texture2D(tNoise, vP.xz / 5. + vP.y / 7.).r);
  vec3 col = mix(c.rgb * vec3(1.35, 1.05, .74) * 1.25, c.rgb * vec3(.9, 1.1, 1.), green);
  float moss = smoothstep(.55, .8, n.y * .6 + texture2D(tNoise, vP.xz / 3.7).g * .6) * (1. - uAwake * .8) * vData.w;
  col = mix(col, skin(u * 1.4, MOSS).rgb * .8, moss);
  col *= 1. - cutIn * .75;
  Skin s = Skin(col, mix(mix(.42, .6, worn), .9, max(green, moss)), mix(.85, .05, max(green * .8, moss)), mix(1., r.z, .5) * vData.z, 0., 0., .02);
  vec3 lit = shade(vP, bump, v, s, sunShadow(vP, n, 0.), 1.);
  // Waking runs round the band letter by letter.
  float at = fract(vUv.x / 26. * .5), run = smoothstep(at * .75, at * .75 + .2, uAwake);
  float pulse = .75 + .25 * sin(uTime * .9 - vUv.x * .7);
  lit += mix(vec3(1., .62, .22), vec3(.32, 1., .72), smoothstep(.3, .8, run + .2 * sin(vUv.x * 2.))) * cutIn * run * pulse * 3.2;
  return lit;
}
#endif`,
    { side: DoubleSide, own: { uAwake: awake, tRunes: { value: letters() } } },
  );
}

// A band of metal with raised rims, and room for letters between them.
export function hoop(radius: number, wide: number, deep: number, letters = true) {
  const b = new Builder(),
    turns = Math.max(48, Math.round(radius * 18));
  const w = wide / 2,
    d = deep / 2,
    lip = Math.min(0.09, wide * 0.14);
  // Outline of the band: distance outwards, height, and letter position.
  const outline: [number, number, number][] = [
    [d, -w, -1],
    [d, -w + lip, -1],
    [d - 0.04, -w + lip * 1.4, 0],
    [d - 0.04, w - lip * 1.4, 1],
    [d, w - lip, -1],
    [d, w, -1],
    [-d, w, -1],
    [-d, w - lip, -1],
    [-d + 0.04, w - lip * 1.4, 1],
    [-d + 0.04, -w + lip * 1.4, 0],
    [-d, -w + lip, -1],
    [-d, -w, -1],
  ];
  for (let k = 0; k < outline.length; k++) {
    const p = outline[k],
      q = outline[(k + 1) % outline.length];
    const dx = q[0] - p[0],
      dy = q[1] - p[1],
      l = Math.hypot(dx, dy),
      no = dy / l,
      ny = -dx / l,
      band = letters && p[2] >= 0 && q[2] >= 0 && p[2] !== q[2];
    const first = b.count;
    for (let i = 0; i <= turns; i++) {
      const a = (i / turns) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a);
      for (const e of [p, q]) {
        const r = radius + e[0];
        b.vertex(
          c * r,
          e[1],
          s * r,
          c * no,
          ny,
          s * no,
          a * radius,
          e[1] + e[0],
          band ? 1 : 0,
          band ? e[2] : 0,
          1,
          1,
        );
      }
    }
    for (let i = 0; i < turns; i++) {
      const o = first + i * 2;
      b.quad(o, o + 1, o + 3, o + 2);
    }
  }
  return b;
}
export function ball(b: Builder, x: number, y: number, z: number, r: number) {
  const first = b.count,
    n = 14;
  for (let q = 0; q <= n; q++)
    for (let p = 0; p <= n * 2; p++) {
      const e = (q / n) * Math.PI,
        a = (p / (n * 2)) * Math.PI * 2;
      const nx = Math.sin(e) * Math.cos(a),
        ny = Math.cos(e),
        nz = Math.sin(e) * Math.sin(a);
      b.vertex(x + nx * r, y + ny * r, z + nz * r, nx, ny, nz, (p / n) * 2 * r, (q / n) * 3 * r, 0, 0, 1, 1);
    }
  for (let q = 0; q < n; q++)
    for (let p = 0; p < n * 2; p++) {
      const o = first + q * (n * 2 + 1) + p;
      b.quad(o, o + 1, o + n * 2 + 2, o + n * 2 + 1);
    }
}
export function rod(b: Builder, from: [number, number, number], to: [number, number, number], r: number) {
  b.tube([from, to], () => r, 8, { data: [0, 0, 1, 1] });
}
