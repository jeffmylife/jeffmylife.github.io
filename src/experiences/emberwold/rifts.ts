import {
  AddEquation,
  BufferAttribute,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  ShaderMaterial,
  Vector4,
  type BufferGeometry,
  type Scene,
} from "three";
import { ball, rod } from "./bronze";
import { Builder, everywhere } from "./build";
import type { Blow, Clash } from "./combat";
import { seen, type FireShow } from "./fire";
import type { Flora } from "./flora";
import { common } from "./glsl";
import type { Ground } from "./ground";
import type { Jobs } from "./jobs";
import { cell, hill, type Land } from "./land";
import { Mason, ragged, straight, type Box, type V } from "./masonry";
import { chance, clamp, dice, ease, hash, mix, noise, smooth } from "./noise";
import type { Fire } from "./places";
import type { Sanctuary } from "./sanctuary";
import { stoneSurface, surface, type Surface, type Uniforms } from "./surfaces";
import { bits } from "./wire";

// Doors that stand alone in the open. Some of them lead somewhere. Others have
// been forced from the far side, and want closing.
export type DoorKind = "portal" | "rift";
export interface RiftEvent {
  kind: "hit" | "seal";
  // A door's name, or a door's name and the number of one of its stalkers. A
  // stalker's name followed by "!" says that its shadow has been broken, which
  // passes through the live world as it is, and means nothing to older games.
  id: string;
  amount: number;
}
export interface Stand {
  x: number;
  y: number;
  z: number;
  yaw: number;
}
interface Spot extends Stand {
  id: string;
  kind: DoorKind;
}
// Anybody else whose light counts. `Company.others` fits as it is.
interface Friend {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  state: number;
  echo?: boolean;
}
interface Light {
  x: number;
  y: number;
  z: number;
  power: number;
  reach: number;
}
export interface RiftContext {
  player: { x: number; y: number; z: number };
  eye: V;
  dir: V;
  night: number;
  magic: { stage: string; x: number; y: number; z: number; strength: number; torch: number; ride: object | null };
  // Where the torch burns, for its light at close range.
  torch: V;
  company: readonly Friend[];
  // The key that pushes a door is being held.
  pushing: boolean;
  beamActive: boolean;
  // How a blow travelling this way across the ground ends for the player.
  defend(dx: number, dz: number): Clash;
  // The sword is passing through the air in front of them.
  cutting: boolean;
  fires: FireShow;
}
export interface Cleave {
  hits: number;
  // How many of those were staggered, and how many it finished.
  open: number;
  kills: number;
  at: V | null;
}
// What the player is up against: what is left of its shadow and its strength,
// and how much longer it is staggered, all from 0 to 1.
export interface Foe {
  shadow: number;
  strength: number;
  stagger: number;
}
type Answer = { kind: "portal"; to: Stand } | { kind: "rift"; open: number };

const crimson = new Color(1, 0.16, 0.3);
const violet = new Color(0.62, 0.2, 1);
const gold = new Color(1, 0.72, 0.32);
const white = new Color(1, 0.94, 0.8);
const azure = new Color(0.42, 0.74, 1);
const mint = new Color(0.42, 1, 0.76);
const blaze = new Color(1, 0.42, 0.16);
const shot = new Color(1, 0.12, 0.5);
const omen = new Color();
const nearest = 300; // metres at which a door is made
const reach = 2.3; // how near a stalker comes, from the middle of it
const arm = 3.3; // metres from which a door can be pushed
const bare = 0.38; // a stalker with less shadow than this staggers
const reeling = 2.6; // seconds it stays that way
const crit = 1.5; // what a blow is worth then
const dulled = 0.3; // and what it is worth through shadow
// Seconds of warning before each kind of attack.
const warning = { lunge: 0.56, gore: 0.46, orb: 0.78 };
const windup = { lunge: "gather", gore: "gore", orb: "rear" } as const;
const leaping = 0.46; // seconds in the air
// The sort of blow somebody else is taken to have struck.
const byWord: Blow = { damage: 14, breaks: 0.12, push: 3, heavy: false };
const wideOpen = 1.72; // radians
const ajar = 1.02;
const column = 82; // metres of shadow above an open rift

// ---- woodwork

// Axis-aligned boards. The grain runs along the given axis.
class Joiner extends Builder {
  private readonly random;
  constructor(seed: number) {
    super();
    this.random = dice(seed);
  }
  // data: tone of the board, how much paint it kept, what it is made of
  // (0 wood, 1 iron, 2 brass, 3 the keyhole), and how open it lies.
  board(c: V, h: V, grain: 0 | 1 | 2, paint: number, made = 0, ao = 1) {
    const tone = this.random(),
      off = this.random() * 5;
    for (let axis = 0; axis < 3; axis++)
      for (const e of [-1, 1]) {
        const [a, b] = [(axis + 1) % 3, (axis + 2) % 3],
          along = a === grain ? a : b === grain ? b : a,
          other = along === a ? b : a,
          first = this.count;
        for (const [p, q] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const at = [...c] as V,
            n: V = [0, 0, 0];
          n[axis] = e;
          at[axis] += h[axis] * e;
          at[a] += h[a] * p;
          at[b] += h[b] * q;
          this.vertex(
            ...at,
            ...n,
            at[other] + off + axis * 0.37,
            at[along] + off * 3,
            tone,
            paint,
            made,
            ao,
          );
          this.face.push(h[a] * p, h[b] * q, h[a], h[b]);
        }
        this.quad(first, first + 1, first + 2, first + 3);
      }
  }
  // A panel raised in the middle, its edges sloping back to the frame.
  panel(x: number, y: number, hx: number, hy: number, z: number, out: number, paint: number) {
    const tone = this.random(),
      off = this.random() * 5,
      slope = 0.055,
      lift = 0.02 * out,
      ring = (hw: number, hh: number, dz: number): V[] => [
        [x - hw, y - hh, z + dz],
        [x + hw, y - hh, z + dz],
        [x + hw, y + hh, z + dz],
        [x - hw, y + hh, z + dz],
      ],
      low = ring(hx, hy, 0),
      high = ring(hx - slope, hy - slope, lift);
    const put = (p: V[], n: V) => {
      const first = this.count;
      p.forEach((v, i) => {
        this.vertex(...v, ...n, v[0] + off, v[1] + off * 3, tone, paint, 0, 0.94);
        this.face.push(i === 1 || i === 2 ? 0.2 : -0.2, i > 1 ? 0.2 : -0.2, 0.2, 0.2);
      });
      this.quad(first, first + 1, first + 2, first + 3);
    };
    put(high, [0, 0, out]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4,
        side: V = [
          [0, -1, 0],
          [1, 0, 0],
          [0, 1, 0],
          [-1, 0, 0],
        ][i] as V;
      put([low[i], low[j], high[j], high[i]], [side[0] * 0.5, side[1] * 0.5, out * 0.87]);
    }
  }
  // Metal turned on a lathe or drawn into rods has no edges of its own.
  metal(made: number, work: (b: Builder) => void) {
    const first = this.count;
    work(this);
    for (let i = first; i < this.count; i++) {
      this.data.splice(i * 4, 4, 0.5, 0, made, 1);
      this.face.push(0, 0, 9, 9);
    }
  }
}

const doorWide = 0.98;
const doorHigh = 2.18;
// What never moves: posts, a carved head, and planks closing off the back.
function frameShape() {
  const b = new Joiner(77),
    w = doorWide / 2,
    h = doorHigh;
  for (const e of [-1, 1]) {
    b.board([e * (w + 0.085), h / 2 + 0.03, 0], [0.085, h / 2 + 0.03, 0.11], 1, 0.55);
    b.board([e * (w + 0.105), h / 2 + 0.1, -0.125], [0.05, h / 2 - 0.12, 0.022], 1, 0.7);
    b.board([e * (w + 0.1), 0.15, -0.02], [0.12, 0.15, 0.15], 1, 0.45);
    b.board([e * (w + 0.1), h - 0.02, -0.02], [0.118, 0.06, 0.145], 0, 0.6);
    // Small brackets under the head.
    for (let k = 0; k < 3; k++)
      b.board(
        [e * (w + 0.1), h + 0.09 + k * 0.045, -0.115 - k * 0.022],
        [0.055, 0.024, 0.03 + k * 0.022],
        0,
        0.6,
      );
  }
  b.board([0, h + 0.13, 0], [w + 0.19, 0.115, 0.12], 0, 0.6);
  b.board([0, h + 0.115, -0.13], [w - 0.02, 0.045, 0.014], 0, 0.75);
  b.board([0, h + 0.27, -0.01], [w + 0.27, 0.034, 0.19], 0, 0.5);
  b.board([0, h + 0.325, -0.01], [w + 0.31, 0.024, 0.225], 0, 0.45);
  // A low stepped crest, and a rosette in the middle of it.
  for (let k = 0; k < 4; k++)
    b.board([0, h + 0.375 + k * 0.052, 0], [w * (0.92 - k * 0.2), 0.027, 0.075 - k * 0.008], 0, 0.6);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    b.board([Math.sin(a) * 0.066, h + 0.45 + Math.cos(a) * 0.066, -0.088], [0.021, 0.021, 0.02], 1, 0.8);
  }
  b.metal(2, (m) => ball(m, 0, h + 0.45, -0.1, 0.034));
  // From behind it is only an old door that will not open.
  for (let k = 0; k < 6; k++)
    b.board(
      [-w + (k + 0.5) * (doorWide / 6), h / 2, 0.072],
      [doorWide / 12 - 0.003, h / 2, 0.018 + (k % 2) * 0.003],
      1,
      0.4,
    );
  for (const y of [0.36, 1.1, 1.84]) b.board([0, y, 0.105], [w - 0.03, 0.062, 0.016], 0, 0.35);
  for (const y of [0.36, 1.1, 1.84])
    for (const x of [-0.36, -0.12, 0.12, 0.36]) b.metal(1, (m) => ball(m, x, y, 0.122, 0.013));
  // The iron that the leaf hangs from.
  for (const y of [0.36, 1.86])
    b.metal(1, (m) => rod(m, [-w - 0.002, y - 0.075, -0.105], [-w - 0.002, y + 0.075, -0.105], 0.021));
  return b.geometry();
}
// The leaf, measured from its hinge.
function leafShape() {
  const b = new Joiner(78),
    w = doorWide - 0.016,
    h = doorHigh - 0.014,
    t = 0.026,
    stile = 0.066;
  b.board([stile, h / 2, 0], [stile, h / 2, t], 1, 0.75);
  b.board([w - stile, h / 2, 0], [stile, h / 2, t], 1, 0.75);
  const rails: [number, number][] = [
    [0.13, 0.13],
    [0.93, 0.095],
    [1.66, 0.05],
    [h - 0.075, 0.075],
  ];
  for (const [y, hy] of rails) b.board([w / 2, y, 0], [w / 2 - stile * 2, hy, t], 0, 0.75);
  b.board([w / 2, h / 2, 0], [0.045, h / 2 - 0.12, t - 0.002], 1, 0.75);
  for (let k = 0; k < 3; k++) {
    const y0 = rails[k][0] + rails[k][1],
      y1 = rails[k + 1][0] - rails[k + 1][1],
      hx = (w / 2 - 0.045 - stile * 2) / 2;
    for (const x of [stile * 2 + hx, w - stile * 2 - hx]) {
      b.board([x, (y0 + y1) / 2, 0], [hx, (y1 - y0) / 2, 0.007], 1, 0.6, 0, 0.8);
      for (const out of [-1, 1]) {
        b.panel(x, (y0 + y1) / 2, hx - 0.012, (y1 - y0) / 2 - 0.012, out * 0.007, out, 0.7);
        // A thin bead runs round the sinking.
        for (const e of [-1, 1]) {
          b.board([x + e * (hx - 0.006), (y0 + y1) / 2, out * 0.019], [0.007, (y1 - y0) / 2, 0.007], 1, 0.8);
          b.board([x, (e < 0 ? y0 : y1) - e * 0.006, out * 0.019], [hx, 0.007, 0.007], 0, 0.8);
        }
      }
    }
  }
  for (const y of [0.36, 1.86]) {
    b.board([0.2, y, -t - 0.004], [0.2, 0.026, 0.005], 0, 0, 1);
    b.board([0.42, y, -t - 0.004], [0.035, 0.042, 0.005], 0, 0, 1);
    for (const x of [0.07, 0.2, 0.33, 0.42]) b.metal(1, (m) => ball(m, x, y, -t - 0.01, 0.011));
  }
  // A brass plate, a worn knob, and the keyhole that everything looks through.
  const kx = w - stile;
  for (const out of [-1, 1]) {
    b.board([kx, 0.99, out * (t + 0.004)], [0.034, 0.12, 0.005], 1, 0, 2);
    b.metal(2, (m) => {
      rod(m, [kx, 1.045, out * t], [kx, 1.045, out * (t + 0.05)], 0.011);
      ball(m, kx, 1.045, out * (t + 0.066), 0.031);
    });
    b.metal(3, (m) => ball(m, kx, 0.95, out * (t + 0.006), 0.0105));
    b.board([kx, 0.929, out * (t + 0.0085)], [0.0045, 0.018, 0.003], 1, 0, 3);
  }
  return b.geometry();
}

const localVertex = /* glsl */ `
attribute vec4 face;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace; varying vec3 vL;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vData = data; vFace = face; vL = position;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Old boards that somebody painted once, a long time ago.
function woodSurface(shared: Uniforms, own: Uniforms) {
  return surface(
    shared,
    localVertex,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace; varying vec3 vL;
uniform float uKey; uniform float uStain; uniform vec3 uPaint;
void cut() {}
#ifndef DEPTH
float ring(vec2 u) { return texture2D(tNoise, vec2(u.x * 1.7, u.y * .085)).r * .6 + texture2D(tNoise, vec2(u.x * 7.3, u.y * .21)).g * .4; }
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  if (!gl_FrontFacing) n = -n;
  float made = vData.z, glow = mix(1., .3, uNight);
  if (made > 2.5) return mix(vec3(.004), vec3(1., .62, .2) * 9. * glow, clamp(uKey, 0., 1.)) + vec3(1., .8, .5) * max(uKey - 1., 0.) * 6. * glow;
  if (made > .5) {
    float wear = texture2D(tNoise, vP.xy * 2.1 + vP.z).r;
    vec3 col = made > 1.5 ? mix(vec3(.32, .2, .07), vec3(.86, .6, .26), smoothstep(.35, .7, wear)) : mix(vec3(.03, .028, .03), vec3(.13, .075, .045), smoothstep(.45, .75, wear));
    Skin m = Skin(col, made > 1.5 ? .34 + .3 * wear : .6, made > 1.5 ? .9 : .55, 1., 0., 0., .02);
    return shade(vP, n, v, m, sunShadow(vP, n, 0.), 1.);
  }
  vec2 u = vUv * vec2(1., 1.) + vData.x * 7.;
  vec2 rim = vFace.zw - abs(vFace.xy);
  float edge = min(rim.x, rim.y);
  float g = ring(u), e = .004;
  float gx = ring(u + vec2(e, 0.)) - g;
  float crack = smoothstep(.3, .24, g);
  vec3 bareWood = mix(vec3(.13, .085, .055), vec3(.4, .31, .23), smoothstep(.25, .7, g)) * (.8 + .4 * vData.x);
  bareWood = mix(bareWood, vec3(dot(bareWood, vec3(.33))) * vec3(1.05, 1.03, 1.), .45);
  // Paint lifts first where hands and rain have been: edges, cracks, the foot.
  float worn = texture2D(tNoise, vP.xy * .9 + vP.z * .7).g * .55 + texture2D(tNoise, vUv * vec2(3.1, 1.1)).b * .45;
  float kept = vData.y + .06 - smoothstep(.03, 0., edge) * .28 - crack * .3 - smoothstep(.5, 0., vL.y) * .22;
  float coat = smoothstep(worn - .012, worn + .022, kept);
  float lip = coat * (1. - smoothstep(worn + .02, worn + .07, kept));
  vec3 colour = uPaint * (.8 + .3 * worn) * (.93 + .1 * g);
  vec3 col = mix(bareWood * (1. - crack * .6), colour, coat);
  col *= 1. - lip * .25;
  vec3 side = normalize(cross(n, vec3(.02, 1., .03)));
  vec2 bevel = (1. - smoothstep(vec2(0.), vec2(.009), rim)) * sign(vFace.xy);
  vec3 bump = normalize(n - side * gx * mix(9., 2.5, coat) + side * bevel.x * .4 + vec3(0., 1., 0.) * bevel.y * .4);
  float moss = smoothstep(.62, .8, texture2D(tNoise, vP.xz * .8 + vP.y * .3).r + smoothstep(.35, 0., vL.y) * .3 + max(n.y, 0.) * .2);
  col = mix(col, skin(vUv * 1.7, MOSS).rgb * .8, moss * .8);
  Skin s = Skin(col, mix(.9, .62, coat), 0., vData.w * (.55 + .45 * smoothstep(0., .012, edge)), 0., 0., .06);
  vec3 lit = shade(vP, bump, v, s, sunShadow(vP, n, 0.), 1.);
  // Whatever is behind a forced door gets into the wood around it.
  if (uStain > .01) {
    float vein = abs(texture2D(tNoise, vL.xy * .55 + vL.z).r - .5 + (texture2D(tNoise, vL.xy * 1.9).g - .5) * .25);
    float creep = smoothstep(.028, 0., vein) * uStain, dark = smoothstep(.16, 0., vein) * uStain;
    lit *= 1. - dark * .75;
    lit += vec3(1., .05, .22) * creep * (.55 + .45 * sin(uTime * 2.3 - vL.y * 5.)) * 1.5 * glow;
  }
  return lit;
}
#endif`,
    { side: DoubleSide, own },
  );
}

// A sheet that fills the doorway, and can only be seen from the front.
function sheetShape() {
  const b = new Builder(),
    w = doorWide / 2,
    v = (x: number, y: number) => b.vertex(x, y, 0.045, 0, 0, -1, x / w, y / doorHigh);
  b.quad(v(w, 0), v(-w, 0), v(-w, doorHigh), v(w, doorHigh));
  return b.geometry();
}
const sheetVertex = /* glsl */ `
varying vec3 vP; varying vec2 vUv; varying vec3 vD;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vUv = uv; vD = transpose(mat3(modelMatrix)) * (w.xyz - uEye);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Another sky. It is looked into, not at: walk past and it turns with you.
function skySheet(shared: Uniforms, own: Uniforms) {
  return surface(
    shared,
    sheetVertex,
    /* glsl */ `
varying vec3 vP; varying vec2 vUv; varying vec3 vD;
void cut() {}
#ifndef DEPTH
float starsAt(vec3 d, float n, float rare) {
  vec3 q = d * n, i = floor(q), f = fract(q) - .5;
  float h = fract(sin(dot(i, vec3(12.99, 78.23, 37.72))) * 43758.5453);
  return step(rare, h) * smoothstep(.34, 0., length(f)) * (.55 + .45 * sin(uTime * (1. + h * 3.) + h * 90.));
}
vec3 paint(inout float a) {
  vec3 d = normalize(vD); d.z = abs(d.z);
  float up = d.y + .1;
  vec3 sky = mix(vec3(1.2, .62, .3), vec3(.36, .42, .86), smoothstep(-.02, .22, up));
  sky = mix(sky, vec3(.045, .085, .34), smoothstep(.12, .6, up));
  float band = pow(1. - abs(dot(d, normalize(vec3(.62, .5, -.42)))), 9.);
  float dust = texture2D(tNoise, d.xy * 1.3 + d.z).r;
  sky += vec3(.55, .42, .8) * band * dust * dust * 1.9 * smoothstep(0., .25, up);
  sky += vec3(1., .95, .85) * (starsAt(d, 90., .982) * 2.2 + starsAt(d, 46., .988) * 3.4) * smoothstep(.02, .3, up);
  vec2 c = d.xz / (abs(up) + .22);
  float cloud = smoothstep(.5, .74, texture2D(tNoise, c * .16 + uTime * .004).r * .65 + texture2D(tNoise, c * .5 - uTime * .006).g * .35);
  sky = mix(sky, mix(vec3(1.3, .74, .5), vec3(.5, .45, .8), smoothstep(0., .4, up)), cloud * .55 * step(0., up) * smoothstep(.75, .1, up));
  // Long grass leans along the edge of that other place.
  float x = atan(d.x, d.z) * 9.;
  float blade = texture2D(tNoise, vec2(x * .55 + sin(uTime * .7 + x) * .004, .3)).a * .055 + texture2D(tNoise, vec2(x * .07, .7)).r * .1 - .1;
  float field = smoothstep(blade + .012, blade - .004, up);
  float deep = clamp(-(up - blade) * 5., 0., 1.);
  sky = mix(sky, mix(vec3(.95, .55, .2), vec3(.09, .1, .08), sqrt(deep)) * (.6 + .7 * texture2D(tNoise, vec2(x * .8, deep * 2.)).g), field);
  // The threshold itself is a skin of light.
  vec2 rim = vec2(1. - abs(vUv.x), min(vUv.y, 1. - vUv.y) * 2.2);
  float shimmer = texture2D(tNoise, vec2(vUv.x * .35, vUv.y * .5 - uTime * .05)).r;
  float edge = exp(-min(rim.x, rim.y) * (6. + shimmer * 9.));
  float ripple = pow(1. - abs(sin((vUv.y * 5. + shimmer * 6. - uTime * .55))), 12.) * .22;
  sky += vec3(1.5, .95, .42) * (edge * 1.5 + ripple);
  return sky * mix(1.15, .32, uNight);
}
#endif`,
    { own },
  );
}
// What leans on the other side of a rift.
function voidSheet(shared: Uniforms, own: Uniforms) {
  return surface(
    shared,
    sheetVertex,
    /* glsl */ `
varying vec3 vP; varying vec2 vUv; varying vec3 vD;
uniform float uOpen;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 d = normalize(vD);
  vec2 p = vec2(vUv.x * .5, vUv.y - .5) + d.xy * .5;
  float r = length(p), turn = atan(p.y, p.x) + .9 / (r + .18) - uTime * .5;
  float flow = texture2D(tNoise, vec2(turn * .159155 * 2., r * .5 + uTime * .11)).r;
  float fine = texture2D(tNoise, vec2(turn * .159155 * 5., r * 1.4 + uTime * .23)).g;
  float line = smoothstep(.07, 0., abs(flow - .5 + (fine - .5) * .3));
  vec3 c = vec3(.012, .002, .014);
  c += mix(vec3(.5, .02, .3), vec3(1.7, .16, .16), smoothstep(.45, .7, fine)) * line * (.5 + 1.3 * exp(-r * 3.));
  c += vec3(1.8, .3, .34) * exp(-r * r * 22.) * (.6 + .4 * sin(uTime * 2.7));
  return c * mix(1.3, .42, uNight) * (.25 + .75 * uOpen);
}
#endif`,
    { own },
  );
}

// ---- smoke and shadow, laid over the finished picture

const smoke = (uniforms: Uniforms, vertex: string, fragment: string) =>
  new ShaderMaterial({
    uniforms,
    vertexShader: common + vertex,
    fragmentShader: common + seen + fragment,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    // Colour is added and what lies behind is dimmed, so smoke can both glow and hide.
    blending: CustomBlending,
    blendEquation: AddEquation,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });

// position: angle round, distance along, and the strand's own number.
function strandShape() {
  const at: number[] = [],
    kind: number[] = [],
    index: number[] = [];
  const add = (type: number, phase: number, size: number, rows: number, sides: number) => {
    const first = at.length / 3;
    for (let i = 0; i <= rows; i++)
      for (let k = 0; k <= sides; k++) {
        at.push((k / sides) * Math.PI * 2, i / rows, phase);
        kind.push(type, size);
      }
    for (let i = 0; i < rows; i++)
      for (let k = 0; k < sides; k++) {
        const a = first + i * (sides + 1) + k;
        index.push(a, a + 1, a + sides + 2, a, a + sides + 2, a + sides + 1);
      }
  };
  add(0, 0, 1, 110, 18);
  add(0, 2.2, 0.5, 90, 12);
  add(0, 4.3, 0.42, 90, 12);
  for (let k = 0; k < 7; k++) add(1, k * 0.9 + 0.3, 0.7 + (k % 3) * 0.25, 26, 7);
  const g = new InstancedBufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute("aKind", new BufferAttribute(new Float32Array(kind), 2));
  g.setIndex(index);
  g.instanceCount = 1;
  g.boundingSphere = everywhere;
  return g;
}
const strandLook = (air: Uniforms, own: Uniforms) =>
  smoke(
    { ...air, ...own },
    /* glsl */ `
attribute vec2 aKind; uniform float uOpen;
varying vec3 vN; varying vec3 vP; varying float vD; varying vec4 vS;
vec3 way(float t) {
  float ph = position.z;
  if (aKind.x < .5) {
    float free = smoothstep(.0, .16, t), th = t * 6.2 + uTime * .16 + ph;
    float r = (.25 + 8.5 * t * t + 1.7 * t) * free;
    vec3 c = vec3(cos(th) * r, 1.1 + ${column.toFixed(1)} * pow(t, 1.5), sin(th) * r - 2.6 * sin(min(t * 9., 3.1416)) * (1. - free * .4));
    c.xz += vec2(sin(t * 13. - uTime * .7 + ph), cos(t * 11. - uTime * .6 + ph)) * .5 * free * (1. + t * 3.);
    c.xz += uWind.xy * t * t * 16.;
    return c;
  }
  float a = ph * 1.1 + sin(uTime * .3 + ph * 3.) * .3, reach = (2.4 + 1.6 * sin(ph * 5.)) * aKind.y;
  vec3 out_ = vec3(sin(a), 0., -abs(cos(a)) * .8 - .25);
  return out_ * reach * t * 1.5 + vec3(sin(t * 8. - uTime * 1.6 + ph) * .28 * t, .5 + .4 * sin(ph * 7.) + sin(t * 5. - uTime * .9 + ph * 2.) * .32 * t + t * t * (1.1 + .9 * sin(ph * 3.)), cos(t * 7. - uTime * 1.3) * .2 * t);
}
void main() {
  float t = position.y;
  vec3 c = way(t), q = normalize(way(t + .012) - c + 1e-5);
  vec3 s = normalize(cross(q, vec3(.31, .12, .94))), b = cross(q, s);
  float r = aKind.x < .5
    ? aKind.y * mix(.26, 7.2, pow(t, .9)) * (1. + .22 * sin(t * 38. - uTime * 2.6 + position.z) * (1. - t))
    : .085 * aKind.y * (1. - t * .85) * (1. + .3 * sin(t * 16. - uTime * 4.));
  r *= .25 + .75 * uOpen;
  vec3 n = s * cos(position.x) + b * sin(position.x);
  vec4 w = modelMatrix * vec4(c + n * r, 1.);
  vN = mat3(modelMatrix) * n; vP = w.xyz;
  vS = vec4(position.x, t, aKind.x, position.z);
  vec4 v = viewMatrix * w;
  vD = -v.z;
  gl_Position = projectionMatrix * v;
}`,
    /* glsl */ `
uniform float uOpen;
varying vec3 vN; varying vec3 vP; varying float vD; varying vec4 vS;
void main() {
  if (uOpen < .005 || vD < .1) discard;
  vec3 v = normalize(uEye - vP);
  float facing = abs(dot(normalize(vN), v)), t = vS.y, round_ = vS.x * .159155;
  float tall = 1. - vS.z;
  float len = mix(3., 11., tall);
  float a1 = texture2D(tNoise, vec2(round_ * 1. + t * .6, t * len * .16 - uTime * .055 + vS.w)).r;
  float a2 = texture2D(tNoise, vec2(round_ * 3. + t * .9, t * len * .42 - uTime * .12)).g;
  float thick = smoothstep(.02, .75, facing) * smoothstep(.22, .62, a1 * .7 + a2 * .42);
  float ends = tall > .5 ? smoothstep(1., .55, t) * smoothstep(0., .015, t) : smoothstep(1., .5, t) * smoothstep(0., .08, t);
  // It lets go from the top as the door closes.
  ends *= smoothstep(uOpen * 1.25 + .02, uOpen * 1.25 - .3, t * tall);
  float a = thick * ends * mix(.95, mix(.34, .86, smoothstep(.02, .12, t)), tall) * visible(vD, mix(.25, 1.6, tall)) * smoothstep(.4, 2.2, vD);
  float line = smoothstep(.032, 0., abs(a1 - .5 + (a2 - .5) * .34)) * (.35 + .65 * facing) * smoothstep(.38, .62, a2);
  float glow = mix(1., .34, uNight);
  vec3 hot = mix(vec3(.42, .03, .34), vec3(1.5, .16, .16), smoothstep(.5, .78, a2) * (1. - t * .6));
  float fold = smoothstep(.35, .75, a1 * .6 + a2 * .4);
  vec3 body = mix(vec3(.012, .005, .016), vec3(.075, .016, .055), fold) + (uHorizon * .13 + uLightCol * .014) * vec3(.62, .34, .52) * (.25 + .75 * (1. - facing)) * (.4 + fold);
  vec3 c = body * glow + hot * line * glow * mix(1.9, 1.15 * exp(-t * 1.6) + .18, tall) + vec3(.6, .05, .2) * glow * (1. - facing) * .07;
  a *= mix(1., .82, smoothstep(200., 900., vD));
  gl_FragColor = vec4(c * a, a);
}`,
  );

// Soft round puffs: mist about a door, or a floor of cloud far below you.
function puffShape(n: number, place: (k: number) => [number, number, number, number]) {
  const g = new InstancedBufferGeometry(),
    from = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) from.set(place(k), k * 4);
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aPuff", new InstancedBufferAttribute(from, 4));
  g.instanceCount = n;
  g.boundingSphere = everywhere;
  return g;
}
const puffLook = (air: Uniforms, own: Uniforms, cloud: boolean) =>
  smoke(
    { ...air, ...own },
    /* glsl */ `
attribute vec4 aPuff; uniform float uOpen;
varying vec2 vUv; varying float vD; varying float vK; varying vec3 vP;
void main() {
  vK = fract(aPuff.x * 7.31 + aPuff.z * 3.17);
  vec3 at = aPuff.xyz;
  ${cloud ? "at.xz += uWind.xy * sin(uTime * .02 + vK * 6.) * 6.;" : "at.xz += vec2(sin(uTime * .21 + vK * 9.), cos(uTime * .17 + vK * 7.)) * .8; at.y += sin(uTime * .3 + vK * 5.) * .15;"}
  vec4 w = modelMatrix * vec4(at, 1.);
  vec4 v = viewMatrix * w;
  v.xy += position.xy * vec2(1., ${cloud ? ".52" : ".55"}) * aPuff.w;
  vUv = position.xy; vD = -v.z; vP = w.xyz;
  gl_Position = projectionMatrix * v;
}`,
    /* glsl */ `
uniform float uOpen;
varying vec2 vUv; varying float vD; varying float vK; varying vec3 vP;
void main() {
  float r = dot(vUv, vUv);
  if (r > 1. || uOpen < .01) discard;
  float n = texture2D(tNoise, vUv * .13 + vK + vec2(uTime * ${cloud ? ".0015" : ".011"}, 0.)).r * .65 + texture2D(tNoise, vUv * .36 + vK * 3. - uTime * ${cloud ? ".001" : ".014"}).g * .35;
  float a = (1. - r) * (1. - r) * smoothstep(${cloud ? ".25, .62" : ".34, .7"}, n + (1. - r) * .16) * visible(vD, ${cloud ? "9." : ".9"}) * smoothstep(${cloud ? "4., 26." : ".5, 3."}, vD) * uOpen;
  ${
    cloud
      ? "vec3 c = uHorizon * .85 + uZenith * .3 + uLightCol * (.1 + .22 * smoothstep(-.6, .8, vUv.y + (n - .5) * 1.5)); a *= .8;"
      : "vec3 c = (vec3(.03, .006, .034) + vec3(.55, .03, .24) * smoothstep(.52, .75, n) * .55) * mix(1., .34, uNight); a *= .6;"
  }
  gl_FragColor = vec4(c * a, a);
}`,
  );

// ---- stalkers

// A smooth body through oval rings: centre, half width, half height.
function loft(
  b: Builder,
  rings: [V, number, number][],
  sides: number,
  data: (i: number, y: number, z: number) => [number, number, number, number],
) {
  const first = b.count,
    n = rings.length;
  rings.forEach(([c, w, h], i) => {
    const p = rings[Math.max(0, i - 1)][0],
      q = rings[Math.min(n - 1, i + 1)][0],
      l = Math.hypot(q[1] - p[1], q[2] - p[2]) || 1,
      ty = (q[1] - p[1]) / l,
      tz = (q[2] - p[2]) / l;
    for (let k = 0; k <= sides; k++) {
      const a = (k / sides) * Math.PI * 2,
        u = Math.cos(a) * h,
        y = c[1] + u * tz,
        z = c[2] - u * ty;
      b.vertex(c[0] + Math.sin(a) * w, y, z, 0, 1, 0, k / sides, i / n, ...data(i, y, z));
    }
  });
  for (let i = 0; i < n - 1; i++)
    for (let k = 0; k < sides; k++) {
      const a = first + i * (sides + 1) + k;
      b.quad(a, a + sides + 1, a + sides + 2, a + 1);
    }
  b.smoothFrom(first, sides);
}
// Gaunt and long in the leg, with bare branches for a crown. It looks along -z.
// data: part (0 body, 1 neck and head, 2 to 5 legs), how far along that part,
// how readily it frays into smoke, and what it is: 0.2 a rib, 0.3 a branch, 1 an eye.
function stalkerShape() {
  const b = new Builder(),
    random = dice(4107);
  loft(
    b,
    [
      [[0, 1.16, 1.02], 0.01, 0.01],
      [[0, 1.2, 0.95], 0.08, 0.1],
      [[0, 1.27, 0.76], 0.15, 0.17],
      [[0, 1.26, 0.52], 0.135, 0.15],
      [[0, 1.31, 0.26], 0.105, 0.115],
      [[0, 1.35, 0], 0.145, 0.175],
      [[0, 1.42, -0.26], 0.205, 0.265],
      [[0, 1.46, -0.5], 0.21, 0.3],
      [[0, 1.5, -0.7], 0.18, 0.28],
      [[0, 1.5, -0.86], 0.1, 0.16],
      [[0, 1.48, -0.94], 0.01, 0.02],
    ],
    18,
    (_, y) => [0, 0, smooth(1.35, 1.75, y) * 0.8 + 0.12, 0],
  );
  // Ribs press through the skin.
  for (const e of [-1, 1])
    for (let k = 0; k < 6; k++) {
      const z = -0.6 + k * 0.145,
        wide = 0.2 - Math.abs(k - 1.4) * 0.018,
        line: V[] = [];
      for (let i = 0; i <= 8; i++) {
        const a = 0.35 + (i / 8) * 2.2;
        line.push([e * Math.sin(a) * wide, 1.44 - k * 0.018 + Math.cos(a) * 0.255, z + i * 0.017]);
      }
      b.tube(line, (t) => 0.019 * Math.sin(0.25 + t * 2.7), 6, { data: [0, 0, 0.1, 0.2] });
    }
  loft(
    b,
    [
      [[0, 1.5, -0.62], 0.13, 0.22],
      [[0, 1.6, -0.86], 0.115, 0.175],
      [[0, 1.66, -1.06], 0.088, 0.125],
      [[0, 1.66, -1.24], 0.07, 0.098],
      [[0, 1.62, -1.38], 0.062, 0.08],
    ],
    14,
    (i) => [1, i / 4, 0.5, 0],
  );
  loft(
    b,
    [
      [[0, 1.65, -1.27], 0.02, 0.02],
      [[0, 1.665, -1.31], 0.105, 0.1],
      [[0, 1.645, -1.4], 0.128, 0.115],
      [[0, 1.6, -1.5], 0.104, 0.095],
      [[0, 1.54, -1.62], 0.066, 0.066],
      [[0, 1.485, -1.74], 0.053, 0.05],
      [[0, 1.465, -1.8], 0.014, 0.018],
    ],
    14,
    (i) => [1, 1, i < 2 ? 0.4 : 0.08, 0],
  );
  // A long jaw hangs a little open.
  loft(
    b,
    [
      [[0, 1.555, -1.4], 0.055, 0.03],
      [[0, 1.49, -1.55], 0.042, 0.026],
      [[0, 1.43, -1.64], 0.03, 0.018],
      [[0, 1.4, -1.71], 0.006, 0.006],
    ],
    9,
    () => [1, 1, 0.1, 0],
  );
  for (const e of [-1, 1]) {
    ball(b, e * 0.093, 1.645, -1.475, 0.026);
    for (let i = b.count - 29 * 15; i < b.count; i++) b.data.splice(i * 4, 4, 1, 1, 0, 1);
    // Branches, not horns: they fork like something that once had leaves.
    const twig = (from: V, way: V, length: number, r: number, depth: number) => {
      const line: V[] = [from];
      let d = [...way] as V;
      for (let i = 1; i <= 5; i++) {
        const last = line[i - 1],
          s = length / 5;
        d = [d[0] + (random() - 0.5) * 0.34, d[1] + 0.1 + (random() - 0.5) * 0.3, d[2] + (random() - 0.5) * 0.34];
        const l = Math.hypot(...d);
        line.push([last[0] + (d[0] / l) * s, last[1] + (d[1] / l) * s, last[2] + (d[2] / l) * s]);
      }
      b.tube(line, (t) => r * (1 - t * 0.82), depth ? 6 : 8, { data: [1, 1, 0.25 + depth * 0.25, 0.3] });
      if (depth < 2)
        for (const k of depth ? [3] : [2, 3, 4])
          twig(
            line[k],
            [d[0] + e * (random() * 1.1 - 0.3), d[1] + 0.3, d[2] + (random() - 0.6) * 1.6],
            length * (0.5 + random() * 0.2),
            r * 0.55,
            depth + 1,
          );
    };
    twig([e * 0.05, 1.72, -1.34], [e * 0.75, 0.75, 0.5], 0.78, 0.026, 0);
  }
  // Ragged blades stand along the back and stream away behind it.
  for (let k = 0; k < 34; k++) {
    const u = k / 33,
      z = mix(-1.15, 0.95, u),
      y = 1.62 + 0.2 * Math.sin(clamp((z + 1.2) / 1) * 2.6) * smooth(0.6, -0.4, z) - smooth(-0.3, 0.6, z) * 0.24,
      x = (random() - 0.5) * 0.14,
      h = 0.16 + random() * 0.26 * smooth(1.1, -0.5, z) + 0.1,
      part = z < -0.85 ? 1 : 0,
      along = part ? clamp((-0.62 - z) / 0.76) : 0,
      first = b.count;
    for (const [px, py, pz, s] of [
      [x - 0.035, y - 0.1, z - 0.05, 0.2],
      [x + 0.035, y - 0.1, z + 0.03, 0.2],
      [x * 1.6, y + h * 0.6, z + h * 0.65, 0.7],
      [x * 2, y + h, z + h * 1.5, 1],
    ])
      b.vertex(px, py, pz, x > 0 ? 0.8 : -0.8, 0.5, 0, 0, 0, part, along, s, 0);
    b.index.push(first, first + 1, first + 2, first, first + 2, first + 3, first + 1, first + 3, first + 2);
  }
  for (const [leg, x, z, hind] of [
    [2, -0.17, -0.6, 0],
    [3, 0.17, -0.6, 0],
    [4, -0.13, 0.72, 1],
    [5, 0.13, 0.72, 1],
  ]) {
    const e = Math.sign(x);
    const rings: [V, number, number][] = hind
      ? [
          [[x * 0.7, 1.34, z], 0.06, 0.14],
          [[x, 1.14, z - 0.02], 0.085, 0.14],
          [[x * 1.15, 0.92, z - 0.1], 0.056, 0.078],
          [[x * 1.2, 0.78, z - 0.08], 0.036, 0.044],
          [[x * 1.2, 0.62, z + 0.06], 0.027, 0.032],
          [[x * 1.2, 0.5, z + 0.15], 0.031, 0.036],
          [[x * 1.2, 0.3, z + 0.1], 0.02, 0.022],
          [[x * 1.25, 0.1, z + 0.02], 0.024, 0.028],
          [[x * 1.25, 0.03, z - 0.06], 0.03, 0.04],
          [[x * 1.25, 0, z - 0.17], 0.006, 0.006],
        ]
      : [
          [[x * 0.8, 1.52, z + 0.02], 0.05, 0.13],
          [[x * 1.05, 1.32, z], 0.075, 0.125],
          [[x * 1.25, 1.06, z + 0.05], 0.05, 0.064],
          [[x * 1.35, 0.84, z + 0.07], 0.034, 0.04],
          [[x * 1.35, 0.74, z + 0.04], 0.036, 0.04],
          [[x * 1.35, 0.48, z], 0.023, 0.026],
          [[x * 1.35, 0.2, z - 0.02], 0.021, 0.024],
          [[x * 1.35, 0.07, z - 0.05], 0.028, 0.034],
          [[x * 1.4, 0.03, z - 0.13], 0.03, 0.03],
          [[x * 1.4, 0, z - 0.25], 0.006, 0.006],
        ];
    loft(b, rings, 10, (_, y) => [leg, clamp((1.3 - y) / 1.3), smooth(0.5, 0, y) * 0.55 + 0.05, 0]);
    // Long toes, spread on the ground.
    for (const s of [-1, 1])
      b.tube(
        [
          [x * 1.35, 0.05, z - (hind ? 0.02 : 0.1)],
          [x * 1.35 + s * 0.05 + e * 0.01, 0.045, z - (hind ? 0.1 : 0.18)],
          [x * 1.35 + s * 0.075, 0, z - (hind ? 0.18 : 0.27)],
        ],
        (t) => 0.016 * (1 - t * 0.85),
        6,
        { data: [leg, 1, 0.3, 0] },
      );
  }
  return b.geometry();
}

const stride = /* glsl */ `
uniform vec4 uPose;  // stride, how fast it goes, how low it crouches, how far it leaps
uniform vec4 uForm;  // how much of it is here, its shadow, a flash when struck, its own number
mat2 spun(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void move(inout vec3 p, inout vec3 n) {
  float part = data.x, go = uPose.y, low = uPose.z, leap = uPose.w;
  if (part > 1.5) {
    bool hind = part > 3.5;
    float t = (uPose.x + (part < 2.5 ? 0. : part < 3.5 ? .5 : part < 4.5 ? .75 : .25)) * 6.2832;
    float swing = sin(t) * .55 * min(go * 1.6, 1.) * (1. - leap), lift = max(cos(t), 0.) * .8 * min(go * 1.6, 1.);
    vec2 knee = hind ? vec2(.5, .85) : vec2(.78, -.55), hip = hind ? vec2(1.2, .7) : vec2(1.35, -.6);
    mat2 k = spun((hind ? -1. : 1.) * (lift + low * .75 + leap * .35) * smoothstep(.07, -.07, p.y - knee.x));
    p.yz = k * (p.yz - knee) + knee; n.yz = k * n.yz;
    float high = smoothstep(0., .25, data.y);
    mat2 h = spun((swing + (hind ? low * .5 : -low * .55) + leap * (hind ? 1.05 : -1.25)) * high);
    p.yz = h * (p.yz - hip) + hip; n.yz = h * n.yz;
  } else if (part > .5) {
    float nod = sin(uPose.x * 12.566) * .06 * go + sin(uTime * 1.3 + uForm.w * 9.) * .05;
    mat2 k = spun((nod + .16 - low * .5 + leap * .32) * data.y);
    vec2 base = vec2(1.52, -.66);
    p.yz = k * (p.yz - base) + base; n.yz = k * n.yz;
    p.x += sin(uTime * .7 + uForm.w * 20.) * .09 * data.y * (1. - low);
  }
  p.y -= low * .3 * (part > 1.5 ? smoothstep(.2, 1.2, p.y) : 1.);
  p.y += sin(uPose.x * 12.566) * .025 * go;
  // Its edges never hold still.
  float w = texture2D(tNoise, vec2(p.z * .5 + uForm.w, p.y * .6 - uTime * .35)).r - .4;
  float fray = data.z * (.35 + .65 * uForm.y);
  p += vec3((w - .1) * .16, max(w, 0.) * .3, .14 + w * .5) * fray * fray;
}
`;
function stalkerSurface(shared: Uniforms, own: Uniforms) {
  return surface(
    shared,
    /* glsl */ `${stride}
varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vO; varying vec4 vData;
void main() {
  vec3 p = position, n = normal;
  move(p, n);
  vL = position; vO = normal; vData = data;
  vec4 w = modelMatrix * vec4(p, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
uniform vec4 uForm;
varying vec3 vP; varying vec3 vN; varying vec3 vL; varying vec3 vO; varying vec4 vData;
float burnt() { return texture2D(tNoise, vL.zy * .45 + vL.x * .3 + uForm.w).r * .6 + texture2D(tNoise, vL.zy * 1.3 + vL.x).g * .4; }
void cut() { if (uForm.x < .995 && burnt() > uForm.x * .8 + .1) discard; }
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  if (dot(n, v) < 0.) n = -n;
  float bareness = 1. - uForm.y, glow = mix(1., .34, uNight);
  float show = smoothstep(.35, .8, bareness);
  if (vData.w > .5) return mix(vec3(1.9, .16, .3), vec3(2.4, 1.2, .4), show) * 3.2 * glow * uForm.x;
  // Seen from in front, its marks run across it instead of along.
  vec2 q = mix(vL.zy * .5 + vL.x * .37, vL.xy * 1.05 + vL.z * .16, smoothstep(.45, .8, abs(normalize(vO).z))) + uForm.w * 3.;
  float n1 = texture2D(tNoise, q).r, n2 = texture2D(tNoise, q * 2.7 + .3).g, ash = texture2D(tNoise, q * 9.).b;
  n = normalize(n + (vec3(n2, ash, n1) - .5) * .7);
  float line = abs(n1 - .5 + (n2 - .5) * .42);
  float crack = smoothstep(mix(.012, .034, show), 0., line);
  float ember = smoothstep(mix(.04, .17, show), 0., line);
  Skin s = Skin(mix(vec3(.011, .009, .014), vec3(.05, .032, .03), ash * show), .74 - .2 * n2, 0., .4 + .6 * smoothstep(0., .5, vL.y), 0., 0., .1);
  vec3 lit = shade(vP, n, v, s, sunShadow(vP, n, 0.), 1.);
  // However bright the light on it, it stays the colour of coal.
  lit /= 1. + 5. * max(lit.r, max(lit.g, lit.b));
  float beat = .7 + .3 * pow(.5 + .5 * sin(uTime * mix(2.6, 6.5, show) + uForm.w * 9.), 3.);
  vec3 cold = vec3(.75, .04, .4), hot = mix(vec3(1.5, .16, .06), vec3(2.2, 1.15, .36), smoothstep(.55, 1., bareness * beat));
  lit += mix(cold * .55, hot * 1.5, show) * crack * beat * glow;
  lit += mix(cold * .025, hot * .32, show) * ember * beat * glow;
  // The heart shows through once there is nothing left to hide it.
  vec3 h = vL - vec3(0., 1.42, -.5);
  float core = exp(-dot(h * vec3(1.2, 1., .8), h) * 26.) * step(vData.x, 1.5);
  // It burns behind the ribs, not on them.
  core *= (vData.w > .1 ? .12 : 1.) * (.3 + 1.1 * smoothstep(.3, .7, n2 * .6 + ash * .4));
  lit += mix(vec3(.3, .01, .1), vec3(3.4, 1.35, .36), show) * core * beat * glow * (.35 + show * 1.7);
  float rim = pow(1. - max(dot(n, v), 0.), 3.);
  lit += mix(vec3(.34, .07, .5), vec3(1., .3, .08), show) * rim * .4 * glow;
  lit += vec3(1.6, 1., .45) * uForm.z * (.07 + rim * .9) * glow;
  if (uForm.x < .995) lit += vec3(3., 1.3, .4) * smoothstep(.1, 0., uForm.x * .8 + .1 - burnt()) * glow;
  return lit;
}
#endif`,
    { side: DoubleSide, own },
  );
}
// The shadow it wears, which light burns away.
const cloakLook = (air: Uniforms, own: Uniforms) =>
  smoke(
    { ...air, ...own },
    /* glsl */ `attribute vec4 data;\n${stride}
varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vD;
void main() {
  vec3 p = position, n = normal;
  move(p, n);
  vL = position;
  float puff = texture2D(tNoise, position.zy * .4 + vec2(uTime * .05, -uTime * .12) + uForm.w).r;
  // Thin things wear less of it.
  float wear = data.y > .7 ? .4 : 1.;
  if (data.x > 1.5) wear = mix(.75, .16, smoothstep(0., .45, data.y));
  else if (data.w > .25 && data.w < .5) wear = .1;
  p += n * (.03 + .16 * puff) * uForm.y * wear + vec3(0., .06, .16) * puff * uForm.y * wear;
  vec4 w = modelMatrix * vec4(p, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * n;
  vec4 v = viewMatrix * w;
  vD = -v.z;
  gl_Position = projectionMatrix * v;
}`,
    /* glsl */ `
uniform vec4 uForm;
varying vec3 vN; varying vec3 vP; varying vec3 vL; varying float vD;
void main() {
  float facing = abs(dot(normalize(vN), normalize(uEye - vP)));
  float n = texture2D(tNoise, vL.zy * .7 + vec2(uTime * .06, -uTime * .19) + vL.x * .4).r * .6 + texture2D(tNoise, vL.zy * 1.9 - vec2(0., uTime * .3)).g * .4;
  float hold = uForm.y * uForm.x;
  float a = smoothstep(.05, .7, facing) * smoothstep(.78 - hold * .5, .95 - hold * .3, n + facing * .2) * visible(vD - .35, .3) * smoothstep(.02, .3, hold) * .62;
  // Where it is being burnt off, its edge runs gold.
  float edge = smoothstep(.03, 0., abs(n - (.86 - hold * .42))) * (1. - uForm.y) * smoothstep(0., .1, uForm.y);
  float glow = mix(1., .34, uNight);
  vec3 c = vec3(.014, .006, .02) + vec3(.4, .05, .5) * pow(1. - facing, 2.) * .22 * glow * glow;
  gl_FragColor = vec4(c * a + vec3(1.9, .72, .18) * edge * glow * .55 * visible(vD - .35, .3) * uForm.x, a);
}`,
  );

interface Stalker {
  key: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  hp: number;
  shadow: number;
  form: number;
  mood: "prowl" | "stalk" | "gather" | "leap" | "gore" | "rear" | "rest" | "reel" | "stagger" | "gone";
  until: number;
  // What it means to do next, and how far into the warning of it it is.
  plan: "lunge" | "orb";
  omen: number;
  // How far back it rears, or how far it has sunk to its knees.
  tilt: number;
  // A beam has hold of it.
  snare: number;
  // For a while after a stagger, light does less.
  wary: number;
  // It will not flinch again before this time.
  steady: number;
  // How long somebody has stood right against it.
  crowded: number;
  wait: number;
  struck: boolean;
  side: number;
  pace: number;
  phase: number;
  low: number;
  leap: number;
  flash: number;
  // How long since any light fell on it.
  dark: number;
  mesh: Mesh;
  cloak: Mesh;
  pose: Vector4;
  shape: Vector4;
  look: Surface;
}

// One of them is attacking, or about to.
const committed = (s: Stalker) =>
  s.mood === "gather" || s.mood === "leap" || s.mood === "gore" || s.mood === "rear";

// ---- one door

class Door {
  readonly group = new Group();
  readonly haze = new Group();
  readonly leaf: Mesh;
  readonly boxes: Box[] = [];
  readonly stalkers: Stalker[] = [];
  readonly key = { value: 0 };
  readonly stain = { value: 0 };
  readonly mist = { value: 0 };
  readonly looks: Surface[] = [];
  readonly trash: { dispose(): void }[] = [];
  open: number;
  sealed = false;
  // The leaf as it hangs now, and how fast it is moving.
  angle: number;
  spin = 0;
  shut = true;
  // Since it was last pushed, and how much of that nobody has been told.
  idle = 9;
  owed = 0;
  helpers = 0;
  // They take turns. The next may start at this time.
  lull = 0;
  // A traveller who has just stepped out must step away before stepping back.
  armed = true;
  met: boolean;

  constructor(
    readonly spot: Spot,
    readonly leads: Stand | null,
    shapes: Shapes,
    shared: Uniforms,
    air: Uniforms,
    sealed: boolean,
  ) {
    const { kind, x, y, z, yaw } = spot,
      rift = kind === "rift";
    this.sealed = sealed;
    this.met = spot.id.endsWith(":back");
    this.open = sealed ? 0 : 1;
    this.angle = sealed ? 0 : rift ? wideOpen : ajar;
    this.shut = sealed;
    this.key.value = rift ? 0 : 0.8;
    this.group.rotation.y = this.haze.rotation.y = yaw;
    const wood = woodSurface(shared, {
      uKey: this.key,
      uStain: this.stain,
      uPaint: { value: rift ? new Color(0.5, 0.5, 0.47) : new Color(0.42, 0.58, 0.62) },
    });
    this.looks.push(wood);
    const put = (g: BufferGeometry, look: Surface, layers: number[]) => {
      const mesh = new Mesh(g, look.look);
      if (layers.length) mesh.userData.caster = look.caster;
      for (const l of layers) mesh.layers.enable(l);
      this.group.add(mesh);
      return mesh;
    };
    put(shapes.frame, wood, [1, 2]);
    put(shapes.step, shapes.stone, [1]);
    this.leaf = put(shapes.leaf, wood, [1, 2]);
    this.leaf.position.set(-doorWide / 2 + 0.008, 0.007, -0.078);
    if (!sealed) {
      const sheet = rift ? voidSheet(shared, { uOpen: this.mist }) : skySheet(shared, {});
      this.looks.push(sheet);
      put(shapes.sheet, sheet, []);
    }
    if (rift && !sealed) {
      this.mist.value = 1;
      this.stain.value = 1;
      const own = { uOpen: this.mist };
      for (const [g, look] of [
        [shapes.puffs, puffLook(air, own, false)],
        [shapes.strands, strandLook(air, own)],
      ] as const) {
        const mesh = new Mesh(g, look);
        mesh.frustumCulled = false;
        mesh.renderOrder = -1;
        this.haze.add(mesh);
        this.trash.push(look);
      }
    }
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    const box = (bx: number, bz: number, hx: number, hz: number, y0: number, y1: number) =>
      this.boxes.push({ x: x + bx * c + bz * s, z: z - bx * s + bz * c, yaw, hx, hz, y0: y + y0, y1: y + y1 });
    for (const e of [-1, 1]) box(e * (doorWide / 2 + 0.1), 0, 0.12, 0.15, -0.5, doorHigh + 0.3);
    box(0, 0.09, doorWide / 2, 0.04, -0.5, doorHigh);
    box(0, 0, doorWide / 2 + 0.25, 0.2, doorHigh + 0.02, doorHigh + 0.36);
    box(0, -0.25, 1.05, 0.85, -1.2, 0);
  }
  // From the world to the doorway: across it, and out in front of it.
  local(x: number, z: number): [number, number] {
    const { spot } = this,
      c = Math.cos(spot.yaw),
      s = Math.sin(spot.yaw),
      dx = x - spot.x,
      dz = z - spot.z;
    return [dx * c - dz * s, -(dx * s + dz * c)];
  }
  before(d: number, side = 0): [number, number] {
    const { x, z, yaw } = this.spot;
    return [x - Math.sin(yaw) * d + Math.cos(yaw) * side, z - Math.cos(yaw) * d - Math.sin(yaw) * side];
  }
  get awake() {
    return this.spot.kind === "rift" && !this.sealed;
  }
  get alive() {
    return this.stalkers.filter((s) => s.mood !== "gone").length;
  }
}
// Something waiting to be told to everybody else, at once if it is `soon`.
interface Word extends RiftEvent {
  since: number;
  soon: boolean;
}
// A knot of shadow thrown from a distance, until somebody throws it back.
interface Orb {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  door: Door;
  from: Stalker;
  prey: { x: number; y: number; z: number };
  back: boolean;
}
interface Shapes {
  frame: BufferGeometry;
  leaf: BufferGeometry;
  sheet: BufferGeometry;
  step: BufferGeometry;
  strands: BufferGeometry;
  puffs: BufferGeometry;
  stalker: BufferGeometry;
  stone: Surface;
}

// A ruined arch on a scrap of ground that never came down.
interface Perch {
  group: Group;
  haze: Group;
  boxes: Box[];
  fire: Fire;
  fade: { value: number };
  key: string;
  gone: boolean;
  trash: { dispose(): void }[];
}

export class Rifts {
  // Light from the doors and from whatever has come through them.
  readonly fires: Fire[] = [];
  readonly glints: { x: number; y: number; z: number; size: number; colour: Color; level: number }[] = [];
  private readonly doors = new Map<string, Door>();
  private readonly perches = new Map<string, Perch>();
  private readonly spots = new Map<string, Spot | null>();
  private readonly shapes: Shapes;
  private readonly first: Spot[];
  private lastX = 1e9;
  private lastZ = 1e9;
  private lastY = 1e9;
  private ox = 0;
  private oz = 0;
  private age = 0;
  // Once others report their own blows, there is no need to guess at them.
  private told = false;
  private readonly swung = new WeakMap<Friend, boolean>();
  private readonly orbs: Orb[] = [];
  // Whatever each ride on the flame has already run into.
  private readonly rammed = new WeakMap<object, Set<Stalker>>();
  // The land passes on only so many words a minute from each of us, so blows
  // are added up here and sent when there is room for them.
  private readonly outbox = new Map<string, Word>();
  private words = 5;

  // For the game to pass on to everybody else in the land.
  onEvent: (e: RiftEvent) => void = () => {};
  onPortal: (from: V, to: Stand) => void = () => {};
  onSeal: (at: Stand) => void = () => {};
  onBanish: (at: V, left: number) => void = () => {};
  // An attack has reached the player, travelling this way.
  onClash: (how: Clash, dx: number, dz: number) => void = () => {};
  // One of them is about to attack, and then does.
  onTell: (kind: "lunge" | "gore" | "orb", long: number, at: V) => void = () => {};
  onLunge: (at: V) => void = () => {};
  onOrb: (at: V, back: boolean) => void = () => {};
  onStagger: (at: V) => void = () => {};
  onRam: (at: V) => void = () => {};
  onMeet: (kind: DoorKind) => void = () => {};

  constructor(
    private readonly land: Land,
    private readonly ground: Ground,
    private readonly flora: Flora,
    private readonly sanctuary: Sanctuary,
    private readonly scene: Scene,
    private readonly over: Scene,
    private readonly shared: Uniforms,
    private readonly air: Uniforms,
    private readonly jobs: Jobs,
    readonly sealed: Set<string>,
  ) {
    const step = new Mason(31);
    for (const [px, pz, w, d] of [
      [-0.52, -0.62, 0.5, 0.42],
      [0.52, -0.64, 0.52, 0.4],
      [0, 0.06, 1.05, 0.27],
    ])
      step.slab(px, -0.33, pz, w, 0.33, d, (step.roll() - 0.5) * 0.02, 0.35, 0.95, false);
    const random = dice(812);
    this.shapes = {
      frame: frameShape(),
      leaf: leafShape(),
      sheet: sheetShape(),
      step: step.geometry(),
      strands: strandShape(),
      puffs: puffShape(26, () => {
        const a = random() * 6.283,
          d = 0.4 + random() ** 0.7 * 7;
        return [Math.sin(a) * d, 0.25 + random() * 0.7, Math.cos(a) * d - 1.6, 1.3 + random() * 2.1];
      }),
      stalker: stalkerShape(),
      stone: stoneSurface(shared),
    };
    this.first = this.beginnings();
    land.view = [sanctuary.porch, this.first[0]];
  }

  // ---- where they stand

  // How good a spot is for a door. Below zero, it is no use at all.
  private suits(x: number, z: number) {
    const { land } = this,
      y = land.height(x, z);
    if (y < 1.2) return -1;
    const d = 2,
      slope = Math.hypot(
        land.height(x + d, z) - land.height(x - d, z),
        land.height(x, z + d) - land.height(x, z - d),
      ) / (2 * d);
    if (slope > 0.42) return -1;
    const site = land.siteAt(x, z),
      room = site.kind === "cave" ? hill.radius + 22 : site.pad + 12;
    if (Math.hypot(site.x - x, site.z - z) < room || this.sanctuary.contains(x, z, 14)) return -1;
    return 3 - slope * 4 - land.wood(x, z, y) * 2.4 - (land.path(x, z, 5) < 3 ? 0.6 : 0);
  }
  private stand(id: string, kind: DoorKind, x: number, z: number, yaw: number): Spot {
    // Its step is let into the ground at the highest corner.
    let y = -1e9;
    for (const [a, b] of [
      [0, 0],
      [0.9, 0],
      [-0.9, 0],
      [0, 0.9],
      [0, -0.9],
    ])
      y = Math.max(y, this.land.height(x + a, z + b));
    return { id, kind, x, z, y: y + 0.07, yaw };
  }
  // Two that everybody finds: a rift in plain sight, and a door for the curious.
  private beginnings() {
    const { land } = this,
      p = this.sanctuary.porch,
      found: Spot[] = [];
    const look = (
      id: string,
      kind: DoorKind,
      angles: number[],
      from: number,
      to: number,
      taste: (a: number, r: number, x: number, z: number, y: number) => number,
    ) => {
      let best: Spot | null = null,
        score = -1e9;
      for (const a of angles)
        for (let r = from; r <= to; r += 4.5) {
          const x = p.x - Math.sin(p.yaw + a) * r,
            z = p.z - Math.cos(p.yaw + a) * r,
            fit = this.suits(x, z);
          const s = (fit < 0 ? -30 : fit) + taste(a, r, x, z, land.height(x, z));
          if (s <= score) continue;
          score = s;
          best = this.stand(id, kind, x, z, Math.atan2(x - p.x, z - p.z));
        }
      if (best) found.push(best);
    };
    const range = (n: number, wide: number) => Array.from({ length: n }, (_, k) => ((k / (n - 1)) * 2 - 1) * wide);
    // Whether it can be seen from the top of the steps.
    const hidden = (x: number, z: number, y: number) => {
      let over = 0;
      for (let q = 1; q < 14; q++) {
        const t = q / 14;
        over = Math.max(
          over,
          land.height(mix(p.x, x, t), mix(p.z, z, t)) - mix(p.y + 1.7, y + 1.2, t),
        );
      }
      return over;
    };
    look(
      "first-rift",
      "rift",
      range(15, 0.52),
      54,
      82,
      (a, r, x, z, y) => -Math.min(hidden(x, z, y), 6) * 1.6 - Math.abs(Math.abs(a) - 0.24) * 5 - r * 0.012,
    );
    const rift = found[0];
    look("first-door", "portal", range(25, 2.5), 95, 130, (a, r, x, z, y) => {
      let water = 0;
      for (let k = 0; k < 6; k++)
        if (land.height(x + Math.sin(k * 1.05) * 11, z + Math.cos(k * 1.05) * 11) < 0) water = 1;
      return (
        water * 1.3 +
        clamp((y - p.y) / 12) * 1.2 -
        (rift && Math.hypot(rift.x - x, rift.z - z) < 55 ? 8 : 0) -
        Math.abs(a) * 0.35 -
        r * 0.004
      );
    });
    return found;
  }
  // The one door of a square of the world, if it has anywhere to stand.
  private spotOf(i: number, j: number) {
    const key = `${i},${j}`,
      known = this.spots.get(key);
    if (known !== undefined) return known;
    const s = this.land.seed,
      { x: cx, z: cz } = this.sanctuary.clearing;
    let best: Spot | null = null,
      score = 0;
    for (let n = 0; n < 9; n++) {
      const x = (i + 0.06 + 0.88 * chance(i, j, s + 330 + n)) * cell,
        z = (j + 0.06 + 0.88 * chance(i, j, s + 340 + n)) * cell,
        fit = this.suits(x, z);
      if (fit <= score || Math.hypot(x - cx, z - cz) < 230) continue;
      score = fit;
      best = this.stand(
        key,
        chance(i, j, s + 350) < 0.55 ? "rift" : "portal",
        x,
        z,
        chance(i, j, s + 351) * Math.PI * 2,
      );
    }
    this.spots.set(key, best);
    if (this.spots.size > 3000) this.spots.delete(this.spots.keys().next().value!);
    return best;
  }
  private *around(x: number, z: number, reach: number) {
    for (const s of this.first) if (Math.hypot(s.x - x, s.z - z) < reach) yield s;
    for (let j = Math.floor((z - reach) / cell); j <= Math.floor((z + reach) / cell); j++)
      for (let i = Math.floor((x - reach) / cell); i <= Math.floor((x + reach) / cell); i++) {
        const s = this.spotOf(i, j);
        if (s && Math.hypot(s.x - x, s.z - z) < reach) yield s;
      }
  }
  // Whether plants must keep clear of a spot.
  bars(x: number, z: number) {
    const s = this.spotOf(Math.floor(x / cell), Math.floor(z / cell));
    if (s && Math.hypot(s.x - x, s.z - z) < 1.5) return true;
    return this.first.some((f) => Math.hypot(f.x - x, f.z - z) < 1.5);
  }

  // Where a door leads: high over the land, and never anywhere near a cave.
  private perchOf(s: Spot): Stand {
    const h = hash(Math.round(s.x), Math.round(s.z), this.land.seed),
      a = (h % 628) / 100,
      x = s.x + Math.sin(a) * 34,
      z = s.z + Math.cos(a) * 34,
      { x: cx, z: cz } = this.sanctuary.clearing,
      far = Math.hypot(cx - x, cz - z);
    return {
      x,
      z,
      y: Math.max(this.land.height(x, z), 0) + 150 + (h % 40),
      // It looks back to where everybody began, when that is in sight.
      yaw: far < 1500 ? Math.atan2(x - cx, z - cz) : a,
    };
  }

  // ---- making and letting go

  // Bring in the doors around somebody. Called while the land is being made too.
  settle(x: number, z: number, y = 0) {
    if (Math.hypot(x - this.lastX, z - this.lastZ) < 10 && Math.abs(y - this.lastY) < 40) return;
    this.lastX = x;
    this.lastZ = z;
    this.lastY = y;
    for (const s of this.around(x, z, nearest)) {
      if (this.doors.has(s.id)) continue;
      const back = s.kind === "portal" ? this.perchOf(s) : null;
      if (!back) {
        this.admit(new Door(s, null, this.shapes, this.shared, this.air, this.sealed.has(s.id)));
        continue;
      }
      // The other side of it stands at the back of the perch, looking out.
      const other: Spot = {
        id: s.id + ":back",
        kind: "portal",
        x: back.x + Math.sin(back.yaw) * 5,
        z: back.z + Math.cos(back.yaw) * 5,
        y: back.y + 0.05,
        yaw: back.yaw,
      };
      const front = (d: Spot): Stand => ({
        x: d.x - Math.sin(d.yaw) * 1.9,
        y: d.y,
        z: d.z - Math.cos(d.yaw) * 1.9,
        yaw: d.yaw,
      });
      this.admit(new Door(s, front(other), this.shapes, this.shared, this.air, false));
      this.admit(new Door(other, front(s), this.shapes, this.shared, this.air, false));
      const perch: Perch = {
        group: new Group(),
        haze: new Group(),
        boxes: [],
        fire: { x: back.x, y: back.y, z: back.z, size: 0.9, level: 0 },
        fade: { value: 0 },
        key: "perch" + s.id,
        gone: false,
        trash: [],
      };
      this.perches.set(s.id, perch);
      // Standing on it already means it is wanted before anything else.
      this.jobs.add(
        this.raise(perch, back),
        () => (y > back.y - 60 ? -5 : 1),
        () => perch.gone,
      );
    }
    for (const [id, d] of this.doors)
      if (Math.hypot(d.spot.x - x, d.spot.z - z) > nearest + 90) {
        this.dismiss(d);
        const perch = this.perches.get(id);
        if (perch) this.fell(perch, id);
      }
  }
  private admit(d: Door) {
    this.doors.set(d.spot.id, d);
    this.scene.add(d.group);
    this.over.add(d.haze);
    this.place(d);
    this.ground.bridges.push(...d.boxes);
    if (d.awake) this.summon(d);
    this.pose(d, 0);
  }
  private place(d: Door) {
    const { x, y, z } = d.spot;
    d.group.position.set(x - this.ox, y, z - this.oz);
    d.haze.position.copy(d.group.position);
  }
  private unbridge(boxes: Box[]) {
    const { bridges } = this.ground,
      at = boxes.length ? bridges.indexOf(boxes[0]) : -1;
    if (at >= 0) bridges.splice(at, boxes.length);
  }
  private dismiss(d: Door) {
    this.doors.delete(d.spot.id);
    this.scene.remove(d.group);
    this.over.remove(d.haze);
    this.unbridge(d.boxes);
    for (const s of d.stalkers) this.unmake(s);
    d.stalkers.length = 0;
    for (const t of d.trash) t.dispose();
    for (const l of d.looks) {
      l.look.dispose();
      l.caster.dispose();
    }
  }
  private unmake(s: Stalker) {
    this.scene.remove(s.mesh);
    this.over.remove(s.cloak);
    s.look.look.dispose();
    s.look.caster.dispose();
    (s.cloak.material as ShaderMaterial).dispose();
  }
  private fell(p: Perch, id: string) {
    p.gone = true;
    this.perches.delete(id);
    this.scene.remove(p.group);
    this.over.remove(p.haze);
    this.unbridge(p.boxes);
    this.flora.extras.delete(p.key);
    for (const t of p.trash) t.dispose();
  }

  private *raise(p: Perch, at: Stand): Generator<void, void, void> {
    const seed = hash(Math.round(at.x), Math.round(at.z), 5) & 0xffff,
      m = new Mason(seed),
      random = dice(seed + 1),
      r = 8.2;
    // The rock it was torn away with.
    const first = m.tube(
      [-11, -9.4, -7, -4.6, -2.6, -1.2, -0.35, -0.02].map((y): V => [
        noise(y * 0.3, 1.5, seed) * 1.4 * smooth(-1, -8, y),
        y,
        noise(y * 0.3, 7.5, seed) * 1.4 * smooth(-1, -8, y),
      ]),
      (t, a) => {
        const wide = [0.4, 1.7, 3.5, 5.3, 6.9, 7.9, 8.3, 8.05][Math.round(t * 7)];
        return wide * (1 + 0.2 * noise(Math.cos(a) * 1.6 + t * 3, Math.sin(a) * 1.6 + 4, seed) * (1.1 - t * 0.7));
      },
      40,
      { data: [0.35, 0.75, 0.9, 1], around: 14, along: 0.8 },
    );
    m.smoothFrom(first, 40);
    for (let i = first; i < m.count; i++) {
      m.face.push(0, 0, 9, 9);
    }
    // All turf on top.
    const turf = m.count;
    for (let i = 0; i <= 7; i++)
      for (let k = 0; k <= 36; k++) {
        const a = (k / 36) * Math.PI * 2,
          d = (i / 7) * r,
          x = Math.sin(a) * d,
          z = Math.cos(a) * d;
        m.vertex(x, 0.02 * noise(x, z, seed) - 0.02 - (i > 6 ? 0.2 : 0), z, 0, 1, 0, x * 0.5, z * 0.5, 0.35, 1, 0.9, 1);
        m.face.push(0, 0, 9, 9);
      }
    for (let i = 0; i < 7; i++)
      for (let k = 0; k < 36; k++) {
        const a = turf + i * 37 + k;
        m.quad(a, a + 37, a + 38, a + 1);
      }
    for (const a of [0, 0.7854, 1.5708, 2.3562])
      m.boxes.push({ x: 0, z: 0, yaw: a, hx: r * 0.92, hz: r * 0.42, y0: -2.4, y1: 0 });
    yield;
    m.paving(0, -0.2, 0, 2.4, 6.6, () => 0.06, 0.2, seed);
    // One great arch at the edge, with the whole land in it.
    m.wall({
      line: straight(-3.6, -6.1, 0),
      length: 7.2,
      y0: -0.2,
      top: (u) => ragged(8.7, 7.5, seed, 3)(u) - Math.max(0, Math.abs(u - 3.6) - 1.8) * 1.1,
      thick: 1,
      openings: [{ u: 3.6, width: 4, sill: 0, spring: 3.5, point: 0.9 }],
      moss: 0.6,
    });
    yield;
    for (let k = 0; k < 6; k++) {
      const a = 1.15 + (k > 2 ? k + 1.15 : k) * 0.62;
      m.pier(Math.sin(a) * 6.5, -Math.cos(a) * 6.5, -0.05, 1.1 + random() * 3.8, 0.4, 0.6, k % 3 === 1);
    }
    m.rubble(3.6, 1.5, 2.6, 13, () => 0, 0.7);
    m.rubble(-4, -2, 2.2, 10, () => 0, 0.7);
    m.slab(-3.1, 0.4, 2.7, 0.5, 0.46, 0.5, 0.3, 0.4);
    m.slab(-3.1, 0.94, 2.7, 0.66, 0.1, 0.66, 0.3, 0.3);
    if (p.gone) return;
    const mesh = new Mesh(m.geometry(), this.shapes.stone.look);
    mesh.userData.caster = this.shapes.stone.caster;
    mesh.layers.enable(1);
    mesh.layers.enable(2);
    p.group.add(mesh);
    p.trash.push(mesh.geometry);
    const cloud = puffShape(46, (k) => {
        const a = k * 2.4,
          d = 20 + Math.sqrt(k / 46) * 120;
        return [Math.sin(a) * d, -13 - random() * 15, Math.cos(a) * d, 15 + random() * 17 + d * 0.1];
      }),
      look = puffLook(this.air, { uOpen: p.fade }, true),
      sea = new Mesh(cloud, look);
    sea.frustumCulled = false;
    sea.renderOrder = -3;
    p.haze.add(sea);
    p.trash.push(cloud, look);
    const c = Math.cos(at.yaw),
      s = Math.sin(at.yaw),
      out = (x: number, z: number): [number, number] => [at.x + x * c + z * s, at.z - x * s + z * c];
    for (const b of m.boxes) {
      const [x, z] = out(b.x, b.z);
      p.boxes.push({ ...b, x, z, yaw: b.yaw + at.yaw, y0: b.y0 + at.y, y1: b.y1 + at.y });
    }
    const [fx, fz] = out(-3.1, 2.7);
    Object.assign(p.fire, { x: fx, y: at.y + 1.05, z: fz, level: 1 });
    const garden: { kind: "fern" | "flowers" | "bluebells" | "grass"; at: number[] }[] = [];
    for (let k = 0; k < 420; k++) {
      const a = random() * 6.283,
        d = Math.sqrt(random()) * 7.7,
        lx = Math.sin(a) * d,
        lz = Math.cos(a) * d;
      if (Math.abs(lx) < 2.2 && random() < 0.86) continue;
      if (Math.abs(lx) < 1.3 && lz > 3.4) continue;
      const [x, z] = out(lx, lz);
      garden.push({
        kind: (["grass", "grass", "flowers", "bluebells", "grass", "fern"] as const)[Math.floor(random() * 6)],
        at: [x, at.y - 0.03, z, 0.45 + random() * 0.5, random() * 6.283, random(), 0, 0],
      });
    }
    this.flora.extras.set(p.key, garden);
    this.flora.fresh();
    p.group.rotation.y = p.haze.rotation.y = at.yaw;
    p.group.userData.at = p.haze.userData.at = at;
    this.settlePerch(p);
    this.scene.add(p.group);
    this.over.add(p.haze);
    this.ground.bridges.push(...p.boxes);
  }
  private settlePerch(p: Perch) {
    const at = p.group.userData.at as Stand | undefined;
    if (!at) return;
    p.group.position.set(at.x - this.ox, at.y, at.z - this.oz);
    p.haze.position.copy(p.group.position);
  }
  shift(ox: number, oz: number) {
    this.ox = ox;
    this.oz = oz;
    for (const d of this.doors.values()) this.place(d);
    for (const p of this.perches.values()) this.settlePerch(p);
  }

  // ---- stalkers

  private summon(d: Door) {
    const s = this.land.seed & 0xffff,
      n = d.spot.id === "first-rift" ? 2 : 1 + (hash(Math.round(d.spot.x), Math.round(d.spot.z), s) % 3);
    for (let k = 0; k < n; k++) {
      const pose = new Vector4(),
        shape = new Vector4(0, 1, 0, (k * 0.37 + 0.13) % 1),
        own = { uPose: { value: pose }, uForm: { value: shape } },
        look = stalkerSurface(this.shared, own),
        mesh = new Mesh(this.shapes.stalker, look.look),
        cloak = new Mesh(this.shapes.stalker, cloakLook(this.air, own));
      mesh.userData.caster = look.caster;
      mesh.layers.enable(1);
      mesh.frustumCulled = cloak.frustumCulled = false;
      cloak.renderOrder = -1;
      mesh.visible = cloak.visible = false;
      mesh.rotation.order = cloak.rotation.order = "YXZ";
      this.scene.add(mesh);
      this.over.add(cloak);
      const a = d.spot.yaw + Math.PI + (k - (n - 1) / 2) * 1.5,
        x = d.spot.x + Math.sin(a) * 5,
        z = d.spot.z + Math.cos(a) * 5;
      d.stalkers.push({
        key: `${d.spot.id}/${k}`,
        x,
        z,
        y: this.land.height(x, z),
        yaw: a,
        vx: 0,
        vz: 0,
        hp: 100,
        shadow: 1,
        form: 0,
        mood: "prowl",
        until: 0,
        wait: 2.5 + k * 1.7,
        struck: false,
        side: k % 2 ? 1 : -1,
        pace: 0,
        phase: k * 0.31,
        low: 0,
        leap: 0,
        flash: 0,
        plan: k % 2 ? "orb" : "lunge",
        omen: 0,
        tilt: 0,
        snare: 0,
        wary: -9,
        steady: -9,
        crowded: 0,
        dark: 9,
        mesh,
        cloak,
        pose,
        shape,
        look,
      });
    }
  }

  // Take shadow from it, or strength once there is none. `mine` is told to
  // everybody else.
  private hurt(d: Door, s: Stalker, b: Blow, from: V, mine: boolean, fires: FireShow | null) {
    if (s.mood === "gone" || s.form < 0.4) return 0;
    const open = s.mood === "stagger",
      dx = s.x - from[0],
      dz = s.z - from[2],
      l = Math.hypot(dx, dz) || 1,
      // From behind or from the side, it has nothing to turn a blow with.
      flank = (dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) / l < 0.3,
      dealt = b.damage * (open ? crit : dulled * (flank ? 1.7 : 1));
    s.hp -= dealt;
    s.flash = open || b.heavy ? 0.9 : 0.6;
    const push = b.push * (open && !b.heavy ? 0.35 : 1);
    if (s.mood !== "leap") {
      s.vx = (dx / l) * push;
      s.vz = (dz / l) * push;
    }
    // The last blow is the last one everywhere.
    if (mine) this.tell({ kind: "hit", id: s.key, amount: s.hp <= 0 ? 100 : dealt }, s.hp <= 0);
    if (fires) {
      const y = s.y + 1.3 - s.low * 0.25,
        // Thrown out of the side that was struck.
        x = s.x - (dx / l) * 0.35,
        z = s.z - (dz / l) * 0.35;
      if (open) {
        fires.burst(x, y, z, b.heavy ? 80 : 44, b.heavy ? 5.6 : 4, gold, 9);
        fires.burst(x, y, z, b.heavy ? 26 : 14, 2.4, white, 11);
      } else {
        fires.burst(x, y, z, b.heavy ? 26 : 14, b.heavy ? 3.4 : 2.2, violet, 4);
        fires.burst(x, y, z, b.heavy ? 14 : 7, 2.6, blaze, 7);
      }
    }
    if (s.hp <= 0) this.banish(d, s, fires);
    else if (!open) {
      s.shadow = Math.max(0, s.shadow - b.breaks * (flank ? 1.4 : 1));
      if (s.shadow < bare) this.stagger(s, mine, fires);
      else if (b.heavy ? s.mood !== "leap" : !committed(s) && this.age > s.steady) {
        // Light cuts make it flinch now and then, but never for as long as they
        // keep coming. Once it has made up its mind, only a heavy one puts it off.
        s.mood = "reel";
        s.until = this.age + (b.heavy ? 0.6 : 0.2);
        s.steady = this.age + 1.3;
        if (b.heavy) s.wait = Math.max(s.wait, 1.2);
      }
    }
    if (b.radiant && open) this.shatter(d, s, mine, fires);
    return dealt;
  }
  // Its shadow is broken, and it goes down on its knees with its heart showing.
  private stagger(s: Stalker, mine: boolean, fires: FireShow | null) {
    if (s.mood === "gone") return;
    if (s.mood !== "stagger") {
      fires?.burst(s.x, s.y + 1.35, s.z, 70, 4.6, violet, 5);
      fires?.burst(s.x, s.y + 1.35, s.z, 60, 3.4, gold, 9);
      fires?.burst(s.x, s.y + 1.35, s.z, 18, 1.6, white, 11);
      if (mine) this.tell({ kind: "hit", id: s.key + "!", amount: 1 }, true);
      this.onStagger([s.x, s.y + 1.3, s.z]);
    }
    s.mood = "stagger";
    s.until = this.age + reeling;
    s.shadow = 0;
    s.flash = 0.9;
    s.vx *= 0.3;
    s.vz *= 0.3;
  }
  // Sunlight on the blade carries through an open one and into those beside it.
  private shatter(d: Door, from: Stalker, mine: boolean, fires: FireShow | null) {
    if (fires)
      for (let k = 0; k < 90; k++) {
        const a = (k / 90) * Math.PI * 2,
          v = 8 + Math.random() * 6;
        fires.spark(
          from.x + Math.sin(a) * 0.5,
          from.y + 1.1 + Math.random() * 0.4,
          from.z + Math.cos(a) * 0.5,
          Math.sin(a) * v,
          0.4 + Math.random() * 1.4,
          Math.cos(a) * v,
          0.8 + Math.random() * 0.9,
          0.026 + Math.random() * 0.03,
          k % 3 ? gold : white,
          9,
          0.4,
        );
      }
    for (const s of d.stalkers) {
      const far = Math.hypot(s.x - from.x, s.z - from.z);
      if (s === from || s.mood === "gone" || s.mood === "stagger" || far > 9) continue;
      s.shadow = Math.max(0, s.shadow - 0.66 * (1 - far / 18));
      s.flash = 1;
      if (s.shadow < bare) this.stagger(s, mine, fires);
    }
  }

  // ---- telling the others

  private tell(e: RiftEvent, soon = false) {
    const known = this.outbox.get(e.id);
    if (!known) this.outbox.set(e.id, { ...e, since: this.age, soon });
    else {
      known.amount += e.amount;
      known.soon ||= soon;
    }
  }
  private post(dt: number) {
    this.words = Math.min(5, this.words + dt * 0.55);
    while (this.words >= 1 && this.outbox.size) {
      let next: Word | null = null;
      for (const e of this.outbox.values()) {
        // Light blows wait a moment, in case there are more of them to add.
        if (!e.soon && this.age - e.since < 0.4) continue;
        if (!next || (e.soon && !next.soon)) next = e;
      }
      if (!next) return;
      this.outbox.delete(next.id);
      this.words--;
      this.onEvent({ kind: next.kind, id: next.id, amount: Math.min(next.amount, 100) });
    }
  }
  private banish(d: Door, s: Stalker, fires: FireShow | null) {
    s.mood = "gone";
    s.omen = 0;
    s.hp = 0;
    s.shadow = 0;
    s.flash = 1;
    if (fires) {
      fires.burst(s.x, s.y + 1.25, s.z, 150, 5.4, gold, 8);
      fires.burst(s.x, s.y + 1.25, s.z, 50, 2.6, white, 10);
      for (let k = 0; k < 40; k++)
        fires.spark(
          s.x + (Math.random() - 0.5) * 0.9,
          s.y + 0.4 + Math.random() * 1.6,
          s.z + (Math.random() - 0.5) * 1.6,
          (Math.random() - 0.5) * 0.8,
          1.4 + Math.random() * 3.6,
          (Math.random() - 0.5) * 0.8,
          2 + Math.random() * 2.6,
          0.025 + Math.random() * 0.03,
          gold,
          6,
          0.7,
        );
    }
    this.onBanish([s.x, s.y + 1.2, s.z], d.alive);
  }

  // Everything nearby that burns bright enough to matter to a shadow.
  private lights(c: RiftContext) {
    const list: Light[] = [];
    const { magic: m, torch } = c;
    if (m.stage !== "held" && m.strength > 2)
      list.push({ x: m.x, y: m.y, z: m.z, power: clamp(m.strength / 15), reach: 9 });
    if (m.torch > 0.4) list.push({ x: torch[0], y: torch[1], z: torch[2], power: 0.16 * m.torch, reach: 6.2 });
    for (const o of c.company) {
      if (o.echo) continue;
      const out = o.state & bits.out;
      list.push({ x: o.fx, y: o.fy, z: o.fz, power: out ? 1 : 0.16, reach: out ? 9 : 6.2 });
    }
    return list;
  }

  // Whether the player's beam runs through it.
  private lit(s: Stalker, c: RiftContext) {
    if (!c.beamActive) return false;
    const dx = s.x - c.eye[0],
      dy = s.y + 1.2 - c.eye[1],
      dz = s.z - c.eye[2],
      q = dx * c.dir[0] + dy * c.dir[1] + dz * c.dir[2];
    return q > 0 && q < 26 && Math.hypot(dx - c.dir[0] * q, dy - c.dir[1] * q, dz - c.dir[2] * q) < 1.7;
  }
  private burn(dt: number, s: Stalker, lights: Light[], c: RiftContext) {
    const { fires } = c,
      beam = this.lit(s, c);
    s.snare = ease(s.snare, beam ? 1 : 0, beam ? 12 : 2.5, dt);
    // Light burns its shadow off. In the dark it slowly gathers more.
    let lit = beam ? 1.35 : 0;
    for (const l of lights) {
      const far = Math.hypot(l.x - s.x, l.y - s.y - 1.2, l.z - s.z);
      if (far < l.reach) lit += l.power * (1 - far / l.reach) ** 0.7;
    }
    if (beam && Math.random() < dt * 40) {
      const a = Math.random() * 6.283;
      fires.spark(
        s.x + Math.sin(a) * 0.7,
        s.y + 0.5 + Math.random() * 1.5,
        s.z + Math.cos(a) * 0.7,
        Math.cos(a) * 2.4,
        0.5,
        -Math.sin(a) * 2.4,
        0.5 + Math.random() * 0.4,
        0.02 + Math.random() * 0.02,
        mint,
        7,
        0.2,
      );
    }
    if (s.mood === "stagger") return;
    if (lit > 0.2) {
      s.dark = 0;
      s.shadow = clamp(s.shadow - lit * (this.age < s.wary ? 0.35 : 0.78) * dt);
    } else {
      s.shadow = clamp(s.shadow - lit * 0.4 * dt);
      s.dark += dt;
      if (s.dark > 3) s.shadow = clamp(s.shadow + 0.07 * dt);
    }
    if (s.shadow < bare) this.stagger(s, true, fires);
    else if (Math.random() < lit * dt * 46)
      for (let k = 0; k < 2; k++) {
        const along = Math.random() * 2 - 1.1;
        fires.spark(
          s.x + Math.sin(s.yaw) * along + (Math.random() - 0.5) * 0.4,
          s.y + 0.9 + Math.random() * 0.9,
          s.z + Math.cos(s.yaw) * along + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 1.4,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 1.4,
          0.7 + Math.random() * 1.1,
          0.013 + Math.random() * 0.02,
          Math.random() < 0.5 ? white : gold,
          7,
        );
      }
  }
  // Start an attack, and say so in every way there is.
  private warn(s: Stalker, kind: "lunge" | "gore" | "orb") {
    s.mood = windup[kind];
    s.until = this.age + warning[kind];
    s.struck = false;
    this.onTell(kind, warning[kind], [s.x, s.y + 1.3, s.z]);
  }
  // An attack has reached the player.
  private meet(s: Stalker, c: RiftContext, dx: number, dz: number): Clash {
    const how = c.defend(dx, dz);
    s.struck = true;
    if (how === "parry") {
      s.vx = -dx * 3;
      s.vz = -dz * 3;
      this.stagger(s, true, c.fires);
    } else if (how !== "slip") {
      // It springs off again, rather than land on top of anybody.
      s.vx = -dx * 4;
      s.vz = -dz * 4;
      if (how === "hit") c.fires.burst(c.player.x - dx * 0.6, c.player.y + 1.3, c.player.z - dz * 0.6, 40, 2.4, crimson, 5);
    }
    this.onClash(how, dx, dz);
    return how;
  }
  private rest(d: Door, s: Stalker, long: number) {
    s.mood = "rest";
    s.until = this.age + long;
    s.wait = long + 0.5 + Math.random() * 1.6;
    s.plan = Math.random() < 0.4 ? "orb" : "lunge";
    d.lull = this.age + 0.45 + Math.random() * 0.5;
  }

  private hunt(dt: number, d: Door, s: Stalker, c: RiftContext, lights: Light[], busy: boolean) {
    const { player: p, fires } = c,
      { spot } = d;
    s.flash = ease(s.flash, s.mood === "stagger" ? 0.16 + 0.1 * Math.sin(this.age * 11) : 0, 9, dt);
    if (s.mood === "gone") {
      s.form = Math.max(0, s.form - dt * 1.15);
      return false;
    }
    s.form = Math.min(1, s.form + dt * 0.7);
    this.burn(dt, s, lights, c);
    const slow = 1 - 0.68 * s.snare;
    // In a beam even its anger comes slowly.
    if (s.mood === "gather" || s.mood === "gore" || s.mood === "rear") s.until += dt * 0.5 * s.snare;
    // Whoever is closest, so long as they are near the door and out in the open.
    let prey: { x: number; y: number; z: number } | null = null,
      far = 21;
    for (const q of [p, ...c.company]) {
      if ("echo" in q && q.echo) continue;
      if (Math.hypot(q.x - spot.x, q.z - spot.z) > 29 || Math.abs(q.y - s.y) > 5) continue;
      if (this.sanctuary.contains(q.x, q.z, 5)) continue;
      const g = Math.hypot(q.x - s.x, q.z - s.z);
      if (g < far) [far, prey] = [g, q];
    }
    s.wait -= dt;
    let gx = 0,
      gz = 0,
      pace = 0,
      face = s.yaw,
      low = 0,
      leap = 0,
      tilt = 0,
      warned = 0,
      attacking = false,
      through = false;
    const dx = prey ? prey.x - s.x : 0,
      dz = prey ? prey.z - s.z : 0,
      towards = Math.atan2(-dx, -dz),
      px = p.x - s.x,
      pz = p.z - s.z,
      gap = Math.hypot(px, pz) || 1,
      level = Math.abs(p.y - s.y) < 1.9;
    s.crowded = prey === p && gap < 3.4 ? s.crowded + dt : 0;
    const gore = !busy && s.crowded > 0.45 && this.age > d.lull;
    if (s.mood === "stagger") {
      low = 1;
      tilt = -0.2 + Math.sin(this.age * 5.3) * 0.03;
      if (this.age > s.until) {
        // It pulls what is left of its shadow back around it.
        s.shadow = 0.82;
        s.wary = this.age + 5;
        s.dark = 0;
        s.mood = "rest";
        s.until = this.age + 0.5;
        s.wait = 1 + Math.random();
        fires.burst(s.x, s.y + 1.3, s.z, 40, 2.4, violet, 4);
      }
    } else if (s.mood === "reel") {
      low = 0.75;
      if (prey) face = towards;
      if (this.age > s.until) s.mood = prey ? "stalk" : "prowl";
    } else if (s.mood === "leap") {
      attacking = true;
      leap = Math.sin(clamp((s.until - this.age) / leaping) * Math.PI);
      const l = Math.hypot(s.vx, s.vz) || 1,
        ux = s.vx / l,
        uz = s.vz / l,
        along = px * ux + pz * uz,
        beside = Math.abs(px * uz - pz * ux);
      // It goes where it was aimed. A step to one side is enough.
      if (!s.struck && along > -0.4 && along < reach + 0.25 && beside < 1.05 && level) {
        const how = this.meet(s, c, ux, uz);
        if (how === "slip") through = true;
        else if (how !== "parry") this.rest(d, s, how === "block" ? 1.2 : 1.6);
      } else if (this.age > s.until) this.rest(d, s, 1.9);
      through ||= s.struck;
    } else if (s.mood === "gather") {
      attacking = true;
      warned = clamp(1 - (s.until - this.age) / warning.lunge);
      low = smooth(0, 0.7, warned);
      // It stops following you just before it goes.
      if (prey && warned < 0.9) face = towards;
      if (this.age > s.until) {
        s.mood = "leap";
        s.until = this.age + leaping;
        const l = Math.hypot(dx, dz) || 1,
          // It lands where you were standing, so a step away in any direction is enough.
          v = clamp(l / leaping, 7, 14);
        s.vx = -Math.sin(s.yaw) * v;
        s.vz = -Math.cos(s.yaw) * v;
        this.onLunge([s.x, s.y + 1.2, s.z]);
      }
    } else if (s.mood === "gore") {
      attacking = true;
      warned = clamp(1 - (s.until - this.age) / warning.gore);
      // The head goes down and to one side, and comes up across you.
      const swipe = smooth(0.78, 1, warned);
      low = smooth(0, 0.6, warned) * (1 - swipe);
      leap = swipe * 0.35;
      if (prey) face = towards + s.side * (0.75 * smooth(0, 0.6, warned) - 1.5 * swipe);
      if (this.age > s.until) {
        if (gap < 3.5 && level) {
          // In front of it, and not round behind.
          if (-(px * Math.sin(s.yaw) + pz * Math.cos(s.yaw)) / gap > Math.cos(1.35)) this.meet(s, c, px / gap, pz / gap);
        }
        // Whatever it met, it may have been thrown out of the attack by it.
        if ((s.mood as Stalker["mood"]) === "gore") this.rest(d, s, 1.1);
      }
    } else if (s.mood === "rear") {
      attacking = true;
      warned = clamp(1 - (s.until - this.age) / warning.orb);
      tilt = 0.62 * smooth(0, 0.55, warned) * smooth(1.02, 0.94, warned);
      if (prey) face = towards;
      if (this.age > s.until) {
        if (prey) this.loose(d, s, prey);
        this.rest(d, s, 1);
      }
    } else if (s.mood === "rest") {
      if (prey) {
        [gx, gz, pace] = [-dx, -dz, 1.5];
        face = towards;
      }
      if (gore) this.warn(s, "gore");
      else if (this.age > s.until) s.mood = "prowl";
    } else if (prey) {
      s.mood = "stalk";
      face = towards;
      const l = far || 1,
        ready = s.wait < 0 && !busy && this.age > d.lull,
        ring = ready && s.plan === "lunge" ? 4.4 : 7,
        close = clamp((l - ring) / 2.2, -1, 1);
      let around = 0.95,
        haste = 2.3;
      // They spread out, so that somebody is always at your back.
      for (const o of d.stalkers) {
        if (o === s || o.mood === "gone") continue;
        const a = Math.atan2(-dx, -dz) - Math.atan2(o.x - prey.x, o.z - prey.z),
          off = Math.atan2(Math.sin(a), Math.cos(a));
        if (Math.abs(off) < 1.5) {
          s.side = off < 0 ? -1 : 1;
          haste = 3.4;
          around = 1.3;
        }
      }
      if (ready) [around, haste] = [0.3, 3.6];
      if (l > 11) haste = 4.8;
      gx = (dx / l) * close - (dz / l) * s.side * around;
      gz = (dz / l) * close + (dx / l) * s.side * around;
      pace = haste * slow;
      low = ready ? 0.3 : 0.12;
      if (gore) this.warn(s, "gore");
      else if (ready && s.plan === "orb" && l > 5 && l < 15) this.warn(s, "orb");
      else if (ready && l > 2.9 && l < 6.2) this.warn(s, "lunge");
      if (Math.random() < dt * 0.12) s.side *= -1;
    } else {
      // Nobody about. It walks slow rings round the door.
      s.mood = "prowl";
      const ax = s.x - spot.x,
        az = s.z - spot.z,
        l = Math.hypot(ax, az) || 1,
        ring = 5.4 + (s.shape.w * 10) % 3.5,
        back = clamp((ring - l) / 3, -1, 1);
      gx = (ax / l) * back - (az / l) * s.side;
      gz = (az / l) * back + (ax / l) * s.side;
      pace = l > 14 ? 4 : 1.35;
      face = Math.atan2(-gx, -gz);
    }
    s.omen = warned;
    attacking ||= committed(s);
    const mood = s.mood as Stalker["mood"],
      g = Math.hypot(gx, gz);
    if (mood !== "leap") {
      const grip = mood === "reel" || mood === "stagger" ? 3.4 : 5;
      s.vx = ease(s.vx, g ? (gx / g) * pace : 0, grip, dt);
      s.vz = ease(s.vz, g ? (gz / g) * pace : 0, grip, dt);
    }
    // They keep off each other, off the doorway, and out of the hall.
    if (mood !== "leap")
      for (const o of d.stalkers) {
        if (o === s || o.mood === "gone") continue;
        const ox = s.x - o.x,
          oz = s.z - o.z,
          l = Math.hypot(ox, oz);
        if (l < 3.4 && l > 1e-3) {
          s.vx += (ox / l) * (3.4 - l) * dt * 14;
          s.vz += (oz / l) * (3.4 - l) * dt * 14;
        }
      }
    const next = { x: s.x + s.vx * dt, z: s.z + s.vz * dt },
      ax = next.x - p.x,
      az = next.z - p.z,
      clear = Math.hypot(ax, az);
    // Its head goes a long way in front of it, so it stops short of you, unless
    // you have just let it go by.
    if (!through && mood !== "leap" && clear < reach && clear > 1e-3 && Math.abs(p.y - s.y) < 3) {
      const out = Math.min(reach - clear, dt * 9) / clear;
      next.x += ax * out;
      next.z += az * out;
    }
    if (this.sanctuary.contains(next.x, next.z, 5) || this.land.height(next.x, next.z) < -0.3) s.vx = s.vz = 0;
    else {
      this.ground.push(next, this.land.height(next.x, next.z), 0.55, 0.7);
      s.x = next.x;
      s.z = next.z;
    }
    const speed = Math.hypot(s.vx, s.vz),
      turn = mood === "leap" || mood === "stagger" ? 0 : mood === "gore" ? 15 : 6 * (0.4 + 0.6 * slow);
    s.y = ease(s.y, this.land.height(s.x, s.z), 12, dt);
    s.yaw += Math.atan2(Math.sin(face - s.yaw), Math.cos(face - s.yaw)) * (1 - Math.exp(-turn * dt));
    s.pace = ease(s.pace, clamp(speed / 4), 7, dt);
    s.phase += speed * dt * 0.42;
    s.low = ease(s.low, low, low > s.low ? 13 : 9, dt);
    s.leap = ease(s.leap, leap, 16, dt);
    s.tilt = ease(s.tilt, tilt, 11, dt);
    return attacking;
  }

  // ---- orbs

  private loose(d: Door, s: Stalker, prey: Orb["prey"]) {
    const x = s.x - Math.sin(s.yaw) * 1.5,
      y = s.y + 2.1,
      z = s.z - Math.cos(s.yaw) * 1.5,
      l = Math.hypot(prey.x - x, prey.y + 1.2 - y, prey.z - z) || 1,
      v = 11.5;
    this.orbs.push({
      x,
      y,
      z,
      vx: ((prey.x - x) / l) * v,
      vy: ((prey.y + 1.2 - y) / l) * v,
      vz: ((prey.z - z) / l) * v,
      age: 0,
      door: d,
      from: s,
      prey,
      back: false,
    });
    this.onOrb([x, y, z], false);
  }
  // Send one back the way it came, faster than it arrived.
  private turn(o: Orb, fires: FireShow | null) {
    o.back = true;
    o.age = 0;
    const l = Math.hypot(o.from.x - o.x, o.from.y + 1.3 - o.y, o.from.z - o.z) || 1;
    o.vx = ((o.from.x - o.x) / l) * 24;
    o.vy = ((o.from.y + 1.3 - o.y) / l) * 24;
    o.vz = ((o.from.z - o.z) / l) * 24;
    fires?.burst(o.x, o.y, o.z, 44, 4, gold, 9);
    fires?.burst(o.x, o.y, o.z, 20, 2.6, shot, 7);
    this.onOrb([o.x, o.y, o.z], true);
  }
  // Bat back whatever is in the air around a point.
  deflect(at: V, radius: number, fires: FireShow | null) {
    let n = 0;
    for (const o of this.orbs)
      if (!o.back && Math.hypot(o.x - at[0], o.y - at[1], o.z - at[2]) < radius) {
        this.turn(o, fires);
        n++;
      }
    return n;
  }
  private fly(dt: number, c: RiftContext) {
    const { player: p, fires } = c;
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i],
        to = o.back ? o.from : o.prey;
      o.age += dt;
      let gone = o.age > 3.2 || !this.doors.has(o.door.spot.id) || !o.door.awake;
      const v = Math.hypot(o.vx, o.vy, o.vz) || 1,
        tx = to.x - o.x,
        ty = to.y + 1.2 - o.y,
        tz = to.z - o.z,
        far = Math.hypot(tx, ty, tz) || 1;
      // It leans after you, but not enough to follow a step at the last moment.
      const pull = (o.back ? 9 : far > 4 ? 1.3 : 0) * dt;
      o.vx += ((tx / far) * v - o.vx) * Math.min(1, pull);
      o.vy += ((ty / far) * v - o.vy) * Math.min(1, pull);
      o.vz += ((tz / far) * v - o.vz) * Math.min(1, pull);
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
      if (o.y < this.land.height(o.x, o.z) + 0.1) gone = true;
      if (o.back) {
        if (far < 1.3 && o.from.mood !== "gone") {
          gone = true;
          const at: V = [o.x - o.vx, o.y, o.z - o.vz];
          this.hurt(o.door, o.from, { damage: 30, breaks: 1, push: 5, heavy: true }, at, true, fires);
        }
      } else {
        const px = p.x - o.x,
          py = clamp(o.y, p.y + 0.3, p.y + 1.7) - o.y,
          pz = p.z - o.z,
          near = Math.hypot(px, py, pz),
          ahead = -(px * c.dir[0] + pz * c.dir[2]);
        if (c.cutting && near < 3.4 && ahead > near * 0.35) this.turn(o, fires);
        else if (near < 0.72) {
          const h = Math.hypot(o.vx, o.vz) || 1,
            how = c.defend(o.vx / h, o.vz / h);
          this.onClash(how, o.vx / h, o.vz / h);
          if (how === "parry") this.turn(o, fires);
          else if (how !== "slip") gone = true;
          else o.prey = { x: o.x + o.vx * 9, y: o.y, z: o.z + o.vz * 9 };
        }
      }
      if (gone) {
        fires.burst(o.x, o.y, o.z, 46, 3.2, o.back ? gold : shot, 6);
        this.orbs.splice(i, 1);
        continue;
      }
      const main = o.back ? gold : shot,
        beat = 0.85 + 0.15 * Math.sin(this.age * 31);
      this.glints.push({ x: o.x, y: o.y, z: o.z, size: 1.9 * beat, colour: main, level: 1.5 });
      this.glints.push({ x: o.x, y: o.y, z: o.z, size: 0.85, colour: o.back ? white : violet, level: 2.2 });
      this.fires.push({ x: o.x, y: o.y, z: o.z, size: 1, level: -1.5 * beat, tint: main, reach: 9 });
      for (let k = Math.random() < (dt * 90) % 1 ? Math.ceil(dt * 90) : Math.floor(dt * 90); k > 0; k--) {
        const u = Math.random();
        fires.spark(
          o.x - o.vx * dt * u + (Math.random() - 0.5) * 0.34,
          o.y - o.vy * dt * u + (Math.random() - 0.5) * 0.34,
          o.z - o.vz * dt * u + (Math.random() - 0.5) * 0.34,
          o.vx * 0.12 + (Math.random() - 0.5),
          o.vy * 0.12 + (Math.random() - 0.5),
          o.vz * 0.12 + (Math.random() - 0.5),
          0.35 + Math.random() * 0.5,
          0.03 + Math.random() * 0.04,
          Math.random() < 0.6 ? main : o.back ? white : violet,
          5,
          0.2,
        );
      }
    }
  }
  // Riding the flame straight through one of them.
  private ram(c: RiftContext) {
    const { ride } = c.magic,
      { player: p, fires } = c;
    if (!ride) return;
    let met = this.rammed.get(ride);
    if (!met) this.rammed.set(ride, (met = new Set()));
    for (const d of this.doors.values())
      if (d.awake)
        for (const s of d.stalkers) {
          if (s.mood === "gone" || s.form < 0.4 || met.has(s)) continue;
          if (Math.hypot(s.x - p.x, s.z - p.z) > 2.7 || Math.abs(s.y - p.y) > 3) continue;
          met.add(s);
          const exposed = s.mood === "stagger" || s.shadow < 0.72,
            from: V = [p.x, p.y + 1, p.z];
          fires.burst(s.x, s.y + 1.3, s.z, 90, 5.5, blaze, 9);
          this.onRam([s.x, s.y + 1.3, s.z]);
          this.hurt(d, s, { damage: 22, breaks: exposed ? 1 : 0.35, push: 4, heavy: true }, from, true, fires);
          // One already on its knees stays there for longer.
          if (s.mood === "stagger") s.until = this.age + reeling;
        }
  }

  private show(s: Stalker) {
    const here = s.form > 0.01;
    s.mesh.visible = here;
    s.cloak.visible = here && s.shadow > 0.02;
    if (!here) return;
    // Rearing turns it about its hind feet, and kneeling about its front ones.
    s.mesh.position.set(s.x - this.ox, s.y + s.leap * 0.75 + Math.sin(Math.abs(s.tilt)) * 0.7, s.z - this.oz);
    s.mesh.rotation.set(s.tilt, s.yaw, s.mood === "stagger" ? Math.sin(this.age * 3.1) * 0.05 : 0);
    s.cloak.position.copy(s.mesh.position);
    s.cloak.rotation.copy(s.mesh.rotation);
    s.pose.set(s.phase, s.pace, s.low, s.leap);
    s.shape.set(s.form, s.shadow, s.flash, s.shape.w);
  }

  // ---- closing

  // Lean on a door. It gives far more easily once nothing is holding it, and
  // to several people at once.
  private lean(d: Door, amount: number, mine: boolean) {
    if (!d.awake) return;
    const eased = amount * (d.alive ? 0.3 : 1) * (d.helpers > 1 ? 1.75 : 1);
    d.open = Math.max(0, d.open - eased);
    d.idle = 0;
    if (mine) {
      d.owed += eased;
      if (d.owed > 0.06 || d.open < 0.08) {
        this.tell({ kind: "seal", id: d.spot.id, amount: d.owed }, d.open < 0.08);
        d.owed = 0;
      }
    }
    if (d.open < 0.08) this.seal(d);
  }
  private seal(d: Door) {
    d.open = 0;
    d.sealed = true;
    this.sealed.add(d.spot.id);
    d.spin = -1.5;
  }
  // The moment it meets its frame.
  private slam(d: Door, fires: FireShow) {
    const { x, y, z, yaw } = d.spot,
      [kx, kz] = d.before(0.16, 0.42);
    d.shut = true;
    d.key.value = 5;
    for (const s of d.stalkers) if (s.mood !== "gone") this.banish(d, s, fires);
    fires.burst(kx, y + 0.97, kz, 120, 3.2, gold, 10);
    fires.burst(kx, y + 0.97, kz, 40, 1.4, white, 12);
    for (let k = 0; k < 170; k++) {
      const a = (k / 170) * Math.PI * 2,
        v = 7 + Math.random() * 5;
      fires.spark(
        x + Math.sin(a) * 0.8,
        y + 0.35 + Math.random() * 0.3,
        z + Math.cos(a) * 0.8,
        Math.sin(a) * v,
        0.3 + Math.random() * 0.8,
        Math.cos(a) * v,
        1.3 + Math.random() * 1.6,
        0.02 + Math.random() * 0.028,
        k % 4 ? gold : white,
        7,
        0.5,
      );
    }
    for (let k = 0; k < 70; k++)
      fires.spark(
        x + (Math.random() - 0.5) * 1.2,
        y + Math.random() * 2.4,
        z + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 1.2,
        3 + Math.random() * 15,
        (Math.random() - 0.5) * 1.2,
        1.8 + Math.random() * 2.2,
        0.03 + Math.random() * 0.03,
        gold,
        7,
        0.4,
      );
    this.onSeal({ x, y, z, yaw });
  }

  // ---- what the player and everybody else can do

  // Light let go all at once. Strips shadow, burns what is left bare, and leans on doors.
  applyLightPulse(x: number, y: number, z: number, radius: number, power: number, fires: FireShow | null = null) {
    let hits = 0;
    for (const d of this.doors.values()) {
      if (!d.awake) continue;
      for (const s of d.stalkers) {
        const far = Math.hypot(s.x - x, s.y + 1.2 - y, s.z - z);
        if (s.mood === "gone" || s.form < 0.4 || far > radius) continue;
        const f = power * (1 - (far / radius) * 0.7) * (this.age < s.wary ? 0.45 : 1);
        hits++;
        this.hurt(d, s, { damage: 14 * f, breaks: f, push: 2.4 * f, heavy: false }, [x, y, z], true, fires);
      }
      const far = Math.hypot(d.spot.x - x, d.spot.y + 1 - y, d.spot.z - z);
      if (far < radius) this.lean(d, 0.24 * power * (1 - (far / radius) * 0.6), true);
    }
    // Loose shadow in the air does not survive it.
    for (const o of this.orbs)
      if (!o.back && Math.hypot(o.x - x, o.y - y, o.z - z) < radius) o.age = 9;
    return hits;
  }
  // Everything within reach of a blade, `width` radians to either side of `dir`.
  // Nothing in `spared` is touched, and whatever is touched is added to it.
  cleaveArc(
    origin: V,
    dir: V,
    range: number,
    width: number,
    blow: Blow,
    fires: FireShow | null = null,
    spared: Set<string> | null = null,
  ): Cleave {
    const done: Cleave = { hits: 0, open: 0, kills: 0, at: null };
    for (const d of this.doors.values())
      for (const s of d.stalkers) {
        if (s.mood === "gone" || spared?.has(s.key)) continue;
        const dx = s.x - origin[0],
          dz = s.z - origin[2],
          far = Math.hypot(dx, dz);
        // Measured to its flank, since it is a long animal.
        if (far > range + 0.9 || Math.abs(s.y + 1.2 - origin[1]) > 2.4) continue;
        const off = Math.abs(Math.atan2(dx * dir[2] - dz * dir[0], dx * dir[0] + dz * dir[2]));
        if (far > 1.2 && off > width) continue;
        const open = s.mood === "stagger";
        if (!this.hurt(d, s, blow, origin, true, fires)) continue;
        spared?.add(s.key);
        done.hits++;
        if (open) done.open++;
        if (s.hp <= 0) done.kills++;
        done.at ??= [s.x, s.y + 1.3, s.z];
      }
    return done;
  }
  foeWithin(x: number, z: number, radius: number) {
    for (const d of this.doors.values())
      if (d.awake && d.stalkers.some((s) => s.mood !== "gone" && Math.hypot(s.x - x, s.z - z) < radius)) return true;
    return false;
  }
  // Whichever of them the player is fighting, if any.
  foe(eye: V, dir: V): Foe | null {
    let best = 1e9,
      found: Stalker | null = null;
    for (const d of this.doors.values())
      if (d.awake)
        for (const s of d.stalkers) {
          if (s.mood === "gone" || s.form < 0.4 || Math.abs(s.y - eye[1]) > 6) continue;
          const dx = s.x - eye[0],
            dz = s.z - eye[2],
            far = Math.hypot(dx, dz) || 1,
            ahead = (dx * dir[0] + dz * dir[2]) / far;
          if (far > 13 || far - ahead * 7 > best) continue;
          best = far - ahead * 7;
          found = s;
        }
    if (!found) return null;
    const s = found;
    return {
      shadow: clamp((s.shadow - bare) / (1 - bare)),
      strength: clamp(s.hp / 100),
      stagger: s.mood === "stagger" ? clamp((s.until - this.age) / reeling) : 0,
    };
  }
  // A stalker close to where somebody is looking, for a flame thrown at it.
  mark(eye: V, dir: V, wide: number, range: number): V | null {
    let best = wide,
      found: V | null = null;
    for (const d of this.doors.values())
      for (const s of d.stalkers) {
        if (s.mood === "gone" || s.form < 0.4) continue;
        const dx = s.x - eye[0],
          dy = s.y + 1.3 - eye[1],
          dz = s.z - eye[2],
          far = Math.hypot(dx, dy, dz) || 1;
        if (far > range) continue;
        const off = Math.acos(clamp((dx * dir[0] + dy * dir[1] + dz * dir[2]) / far, -1, 1)) - 0.7 / far;
        if (off > best || this.ground.ray(...eye, dx / far, dy / far, dz / far, far).distance < far - 1.6) continue;
        best = off;
        // It stops just short, and hangs over it.
        const stop = Math.max(far - 1.2, far * 0.5) / far;
        found = [eye[0] + dx * stop, s.y + 2, eye[2] + dz * stop];
      }
    return found;
  }
  // Step through a door that leads somewhere, or put a shoulder to one that should not.
  tryInteract(x: number, y: number, z: number): Answer | null {
    const d = this.within(x, y, z, arm);
    if (!d) return null;
    if (d.leads) {
      if (d.local(x, z)[1] < 0) return null;
      return this.step(d, [x, y, z]);
    }
    if (!d.awake) return null;
    this.lean(d, 0.07, true);
    return { kind: "rift", open: d.open };
  }
  private step(d: Door, from: V): Answer {
    const other = this.doors.get(
      d.spot.id.endsWith(":back") ? d.spot.id.slice(0, -5) : d.spot.id + ":back",
    );
    if (other) other.armed = false;
    d.armed = false;
    this.onPortal(from, d.leads!);
    return { kind: "portal", to: d.leads! };
  }
  private within(x: number, y: number, z: number, reach: number) {
    let best: Door | null = null,
      far = reach;
    for (const d of this.doors.values()) {
      if (Math.abs(d.spot.y - y) > 3.5) continue;
      const g = Math.hypot(d.spot.x - x, d.spot.z - z);
      if (g < far) [far, best] = [g, d];
    }
    return best;
  }
  // A blow or a push that somebody else has made.
  applyRemoteEvent(e: RiftEvent, fires: FireShow | null = null) {
    if (!Number.isFinite(e.amount) || e.amount <= 0) return;
    this.told = true;
    const d = this.doors.get(e.kind === "hit" ? e.id.slice(0, e.id.lastIndexOf("/")) : e.id);
    if (!d?.awake) return;
    if (e.kind === "seal") {
      d.open = Math.max(0, d.open - Math.min(e.amount, 1));
      d.idle = 0;
      if (d.open < 0.08) this.seal(d);
      return;
    }
    const broken = e.id.endsWith("!"),
      s = d.stalkers.find((q) => q.key === (broken ? e.id.slice(0, -1) : e.id));
    if (!s || s.mood === "gone") return;
    // Somebody else has opened it up, for everybody.
    if (broken) return this.stagger(s, false, fires);
    s.hp -= Math.min(e.amount, 100);
    // Whether that breaks it is for them to say.
    if (s.mood !== "stagger") s.shadow = Math.max(bare + 0.02, s.shadow - 0.1);
    s.flash = 1;
    fires?.burst(s.x, s.y + 1.3, s.z, 18, 2.6, gold, 6, true);
    if (s.hp <= 0) this.banish(d, s, fires);
  }

  // ---- every frame

  private pose(d: Door, dt: number) {
    const rift = d.spot.kind === "rift";
    if (d.sealed) {
      if (!d.shut) {
        d.spin -= dt * 26;
        d.angle += d.spin * dt;
      }
      d.angle = Math.max(0, d.angle);
    } else {
      const strain = rift
        ? Math.sin(this.age * 9.1) * Math.sin(this.age * 3.7) * 0.035 * (d.idle < 0.4 ? 2 : 1)
        : Math.sin(this.age * 0.7) * 0.04;
      d.angle = ease(d.angle, rift ? 0.06 + d.open * wideOpen : ajar, 7, dt) + strain * dt * 6;
    }
    d.leaf.rotation.y = d.angle;
  }

  update(dt: number, age: number, c: RiftContext) {
    this.age = age;
    this.fires.length = this.glints.length = 0;
    const { player: p, fires } = c,
      lights = this.lights(c);
    this.settle(p.x, p.z, p.y);
    this.post(dt);
    this.ram(c);
    this.fly(dt, c);
    for (const d of this.doors.values()) {
      const { spot } = d,
        rift = spot.kind === "rift",
        far = Math.hypot(spot.x - p.x, spot.z - p.z),
        level = Math.abs(spot.y - p.y);
      d.idle += dt;
      this.pose(d, dt);
      if (d.sealed && !d.shut && d.angle <= 0) this.slam(d, fires);
      let gleam = 0.8;
      if (rift) gleam = d.sealed ? 0.55 : 0;
      d.key.value = ease(d.key.value, gleam, d.sealed ? 1.1 : 4, dt);
      d.mist.value = ease(d.mist.value, d.awake ? 0.35 + 0.65 * d.open : 0, d.shut ? 1.4 : 3, dt);
      if (d.mist.value < 0.004) d.mist.value = 0;
      d.stain.value = ease(d.stain.value, d.awake ? 1 : 0, 1.2, dt);
      d.haze.visible = d.mist.value > 0;
      if (!rift) this.threshold(d, c, far, level);
      else if (!d.sealed) this.siege(dt, d, c, far, lights);
      if (d.sealed || !d.awake)
        for (const s of d.stalkers) if (s.form > 0) s.form = Math.max(0, s.form - dt * 1.15);
      for (const s of d.stalkers) {
        this.show(s);
        this.shine(s, c);
      }
    }
    for (const q of this.perches.values()) {
      const at = q.group.userData.at as Stand | undefined;
      if (!at) continue;
      const up = smooth(at.y - 70, at.y - 25, p.y);
      q.fade.value = up;
      q.haze.visible = up > 0.01;
      if (Math.abs(p.y - at.y) < 60) this.fires.push(q.fire);
    }
  }
  private threshold(d: Door, c: RiftContext, far: number, level: number) {
    const { x, y } = d.spot,
      { player: p, fires } = c;
    if (far > 120 || level > 60) return;
    const [gx, gz] = d.before(0.55);
    this.fires.push({ x: gx, y: y + 1.1, z: gz, size: 1.1, level: -0.8, tint: gold, reach: 9 });
    this.glints.push({ x: gx, y: y + 1.25, z: gz, size: 1.5, colour: gold, level: 0.5 + c.night * 0.4 });
    if (far < 40 && Math.random() < 0.16) {
      const side = (Math.random() - 0.5) * 0.9,
        [sx, sz] = d.before(0.08, side);
      fires.spark(
        sx,
        y + Math.random() * 2,
        sz,
        (gx - x) * (0.5 + Math.random()),
        0.15 + Math.random() * 0.3,
        (gz - d.spot.z) * (0.5 + Math.random()),
        1.6 + Math.random() * 2,
        0.012 + Math.random() * 0.012,
        Math.random() < 0.7 ? gold : azure,
        5,
        0.4,
      );
    }
    if (far < 26 && level < 6 && !d.met) {
      d.met = true;
      this.onMeet("portal");
    }
    if (far > 1.7 || level > 2) d.armed = true;
    const [side, front] = d.local(p.x, p.z);
    if (d.armed && d.leads && level < 1.4 && Math.abs(side) < 0.62 && front > -0.05 && front < 0.72)
      this.step(d, [p.x, p.y, p.z]);
  }
  private siege(dt: number, d: Door, c: RiftContext, far: number, lights: Light[]) {
    const { spot } = d,
      { player: p, magic: m, fires } = c,
      [gx, gz] = d.before(1.5),
      beat = 0.8 + 0.2 * Math.sin(this.age * 2.7);
    this.fires.push({ x: gx, y: spot.y + 1.2, z: gz, size: 1.5, level: -beat * (0.4 + 0.6 * d.open) * (0.1 + 0.9 * c.night), tint: crimson, reach: 15 });
    this.glints.push({
      x: gx,
      y: spot.y + 1.2,
      z: gz,
      size: 1.7,
      colour: crimson,
      level: (0.55 + c.night * 0.35) * beat,
    });
    if (far > 95) return;
    if (far < 28 && !d.met) {
      d.met = true;
      this.onMeet("rift");
    }
    if (far < 60 && Math.random() < dt * 22) {
      const a = Math.random() * 6.283,
        r = Math.random() * 3;
      fires.spark(
        gx + Math.sin(a) * r,
        spot.y + Math.random() * 1.6,
        gz + Math.cos(a) * r,
        0,
        0.8 + Math.random() * 1.6,
        0,
        1.6 + Math.random() * 2,
        0.012 + Math.random() * 0.016,
        Math.random() < 0.65 ? crimson : violet,
        4,
        1.2,
      );
    }
    let busy = d.stalkers.some(committed);
    for (const s of d.stalkers) busy = this.hunt(dt, d, s, c, lights, busy) || busy;

    // Everybody whose hands or light are on the door.
    const reaching = (x: number, y: number, z: number, r: number) =>
      Math.hypot(x - spot.x, y - spot.y - 1.1, z - spot.z) < r;
    let force = 0,
      others = 0;
    const flame = m.stage === "resting" && reaching(m.x, m.y, m.z, 4.5),
      hands = c.pushing && far < arm && Math.abs(p.y - spot.y) < 2.5;
    let beam = false;
    if (c.beamActive) {
      const dx = spot.x - c.eye[0],
        dy = spot.y + 1.1 - c.eye[1],
        dz = spot.z - c.eye[2],
        l = Math.hypot(dx, dy, dz) || 1;
      beam = l < 26 && (dx * c.dir[0] + dy * c.dir[1] + dz * c.dir[2]) / l > 0.95;
    }
    if (hands) force += 0.21;
    if (flame) force += 0.15;
    if (beam) force += 0.5;
    for (const o of c.company) {
      if (o.echo) continue;
      const lit = !!(o.state & bits.out) && reaching(o.fx, o.fy, o.fz, 4.5);
      if (lit || reaching(o.x, o.y + 1.1, o.z, 2.4)) others++;
      // Until the land passes blows on, take a swing beside a stalker at its word.
      const swing = !!(o.state & bits.strike);
      if (!this.told && swing && !this.swung.get(o))
        for (const s of d.stalkers)
          if (Math.hypot(s.x - o.x, s.z - o.z) < 3.2) this.hurt(d, s, byWord, [o.x, o.y, o.z], false, fires);
      this.swung.set(o, swing);
    }
    d.helpers = others + (force ? 1 : 0);
    if (!this.told) force += others * 0.18;
    if (force) {
      this.lean(d, force * dt, true);
      if (Math.random() < dt * 60) {
        const [ex, ez] = d.before(0.1 + Math.random() * 0.2, 0.5);
        fires.spark(
          ex,
          spot.y + Math.random() * 2.1,
          ez,
          (Math.random() - 0.5) * 2,
          Math.random() * 1.5,
          (Math.random() - 0.5) * 2,
          0.6 + Math.random() * 0.9,
          0.014 + Math.random() * 0.016,
          gold,
          7,
        );
      }
    } else if (d.idle > 1.2) d.open = Math.min(1, d.open + dt * (d.alive ? 0.05 : 0.012));
  }
  private shine(s: Stalker, c: RiftContext) {
    if (s.form < 0.05) return;
    const shown = smooth(0.6, 0.15, s.shadow),
      beat = 0.75 + 0.25 * Math.sin(this.age * 6.5 + s.shape.w * 9);
    if (shown > 0.05)
      this.fires.push({
        x: s.x,
        y: s.y + 1.35,
        z: s.z,
        size: 1,
        level: -shown * beat * s.form * 0.9,
        tint: gold,
        reach: 8,
      });
    // Two eyes, and later a heart, carry further than the rest of it.
    const nx = -Math.sin(s.yaw),
      nz = -Math.cos(s.yaw),
      seenFrom = (c.player.x - s.x) * nx + (c.player.z - s.z) * nz;
    if (seenFrom > 0)
      this.glints.push({
        x: s.x + nx * 1.55,
        y: s.y + 1.6 - s.low * 0.5 + s.leap * 0.75,
        z: s.z + nz * 1.55,
        size: 0.26 + s.low * 0.2,
        colour: crimson,
        level: s.form * (0.5 + s.low * 0.7),
      });
    // The warning: a star between its horns, from crimson to gold as it comes.
    if (s.omen > 0.02 && s.mood !== "stagger") {
      const o = s.omen,
        flash = smooth(0.62, 0.74, o) * smooth(1, 0.8, o),
        up = s.mood === "rear" ? 2.75 : 1.85 - s.low * 0.45,
        ahead = s.mood === "rear" ? 0.75 : 1.4;
      omen.copy(s.mood === "rear" ? shot : crimson).lerp(blaze, s.mood === "rear" ? 0 : smooth(0.35, 0.72, o));
      const at = { x: s.x + nx * ahead, y: s.y + up + s.leap * 0.75, z: s.z + nz * ahead };
      this.glints.push({ ...at, size: 0.6 + o * 0.7 + flash * 1.6, colour: omen.clone(), level: 0.5 + o * 0.6 + flash * 1.1 });
      this.fires.push({ ...at, size: 1, level: -(0.25 + o * 0.35 + flash * 0.5), tint: omen.clone(), reach: 8 });
      if (Math.random() < 0.5) {
        const a = Math.random() * 6.283,
          b = Math.random() * 2 - 1,
          w = 0.9 + Math.random() * 0.5;
        // Drawn in towards it.
        c.fires.spark(
          at.x + Math.cos(a) * w,
          at.y + b * w,
          at.z + Math.sin(a) * w,
          -Math.cos(a) * w * 3.4,
          -b * w * 3.4,
          -Math.sin(a) * w * 3.4,
          0.34,
          0.03,
          omen.clone(),
          7,
          0,
        );
      }
    }
    if (shown > 0.05)
      this.glints.push({
        x: s.x + nx * 0.5,
        y: s.y + 1.42 - s.low * 0.25 + s.leap * 0.75,
        z: s.z + nz * 0.5,
        size: s.mood === "stagger" ? 1.25 : 0.7,
        colour: gold,
        level: shown * beat * s.form * (s.mood === "stagger" ? 1.7 : 0.75),
      });
  }

  dispose() {
    for (const [id, p] of [...this.perches]) this.fell(p, id);
    for (const d of [...this.doors.values()]) this.dismiss(d);
    const { stone, ...shapes } = this.shapes;
    for (const g of Object.values(shapes) as BufferGeometry[]) g.dispose();
    stone.look.dispose();
    stone.caster.dispose();
  }
}
