import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  type BufferGeometry,
  type Scene,
} from "three";
import { ball, bronzeSurface, hoop, rod } from "./bronze";
import { Builder, everywhere } from "./build";
import { seen, type FireShow } from "./fire";
import { common } from "./glsl";
import type { Jobs } from "./jobs";
import type { Clearing, Land } from "./land";
import { Mason, straight, type Box, type Opening, type V } from "./masonry";
import { clamp, ease, mix, smooth } from "./noise";
import type { Fire } from "./places";
import { surface, type Surface, type Uniforms } from "./surfaces";

// Everything is laid out facing -z, in metres from the middle of the floor,
// and turned as one piece to look the way the land looks best.
const wide = 8; // from the middle to the outer walls
const pier = 4.7; // from the middle to the piers of the nave
const half = 14; // from the middle to either end
const bays = 5;
const bay = (half * 2) / bays;
const gallery = 9.9;
const spring = 14; // where the vault leaves its piers
const rise = 8.5; // and how much higher it climbs
const oculus = 1.8;
const stepRise = 0.18;
const stepGoing = 0.46;
const stepCount = 7;
const plinth = stepRise * stepCount;
const front = -half - 1.7;
const mote = new Color(1, 0.84, 0.56);
const pearl = new Color(0.62, 0.8, 1);

// The two curves that cross in every bay of the vault. Each gives the distance
// from the middle at which its arch has reached a height.
const curve = (h: number) => {
  const r = (h * h + rise * rise) / (2 * h);
  return {
    r,
    at: (y: number) => h - (r - Math.sqrt(Math.max(0, r * r - y * y))),
    height: (d: number) => Math.sqrt(Math.max(0, r * r - (r - (h - Math.min(h, Math.abs(d)))) ** 2)),
  };
};
const across = curve(pier);
const along = curve(bay / 2);
const ceiling = (x: number, z: number) => Math.max(across.height(x), along.height(z));

// Pale stone, kept clean by people who are gone, with a little light bounced
// from floor to wall to vault.
function paleStone(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
attribute vec4 face;
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace; varying float vHigh;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vN = mat3(modelMatrix) * normal; vUv = uv; vData = data; vFace = face;
  vHigh = position.y;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec4 vData; varying vec4 vFace; varying float vHigh;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 n = normalize(vN), v = normalize(uEye - vP);
  float d = distance(uEye, vP);
  vec4 big = texture2D(tNoise, vP.xz / 13. + vP.y / 19.);
  vec4 c = skin(vUv * .7, STONE);
  vec3 r = relief(vUv * .7, STONE);
  vec3 t = normalize(abs(n.y) > .9 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), n)), b = cross(n, t);
  vec2 rim = vFace.zw - abs(vFace.xy);
  float chip = .012 + .018 * c.a * big.b;
  vec2 bevel = (1. - smoothstep(vec2(0.), vec2(chip + .012), rim)) * sign(vFace.xy);
  vec3 bump = normalize(n + t * (bevel.x * .7 + r.x * .5) + b * (bevel.y * .7 + r.y * .5));
  float joint = smoothstep(0., .022, min(rim.x, rim.y));
  float grey = dot(c.rgb, vec3(.3, .55, .15));
  vec3 col = mix(vec3(grey), c.rgb, .4) * .62 + .21;
  col *= mix(vec3(.9, .91, .95), vec3(1.1, 1.03, .92), vData.x) * mix(.86, 1.08, big.g);
  // Weather has only found the outside.
  float green = vData.y * (max(n.y, 0.) * 1.1 + .3) + (big.r - .5) * .8;
  float moss = smoothstep(.45, .75, green) * step(.02, vData.y);
  col = mix(col, skin(vUv * 1.3 + .4, MOSS).rgb * .9, moss);
  float ao = vData.z * mix(1., r.z, .45) * mix(.55, 1., joint);
  float polish = smoothstep(.9, 1., n.y) * vData.w;
  Skin s = Skin(col, mix(.84, .38, polish * (.55 + .45 * big.a)), 0., ao, 0., 0., .08);
  vec3 lit = shade(vP, bump, v, s, sunShadow(vP, n, 0.), 1.);
  // Sunlight on the floor warms whatever faces it from above.
  float under = .5 - .5 * n.y;
  lit += col * ao * (uLightCol * max(uLightDir.y, .06) * vec3(.075, .062, .044) + uHorizon * .12) * (.35 + under);
  // At night the lamps fill what they cannot reach.
  lit += col * ao * vec3(.085, .052, .031) * uNight;
  return lit;
}
#endif`,
    { side: DoubleSide },
  );
}

// Glass thin enough that the sky behind it does most of the work.
function glassSurface(shared: Uniforms) {
  return surface(
    shared,
    /* glsl */ `
varying vec3 vP; varying vec2 vUv; varying vec4 vData; varying vec3 vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xyz; vUv = uv; vData = data; vN = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    /* glsl */ `
varying vec3 vP; varying vec2 vUv; varying vec4 vData; varying vec3 vN;
void cut() {}
#ifndef DEPTH
vec3 paint(inout float a) {
  vec3 v = normalize(uEye - vP);
  float wave = texture2D(tNoise, vUv * .9).r, seed = texture2D(tNoise, vUv * 4.).g;
  vec3 dye = pow(vData.rgb, vec3(.8 + wave * .9));
  float lead = smoothstep(0., .035, vData.a);
  float facing = dot(-v, uLightDir);
  vec3 behind = uHorizon * .75 + uZenith * .55 + uGlow * .35 + uLightCol * (.05 + .5 * pow(max(facing, 0.), 5.));
  vec3 lit = dye * behind * (.75 + .5 * seed) * mix(.04, 1., lead) * 1.5;
  // Seen from outside it holds the glow of the lamps.
  return lit + dye * vec3(1., .55, .22) * uNight * .035;
}
#endif`,
    { side: DoubleSide },
  );
}

const beamCode = {
  vertex: /* glsl */ `
attribute vec4 aFrom;  // where the light comes in, and how wide
attribute vec4 aFace;  // the way that opening faces, and a number of its own
uniform float uFloor;
varying vec3 vB; varying float vD; varying vec4 vK; varying vec3 vP;
void main() {
  vec3 from = (modelMatrix * vec4(aFrom.xyz, 1.)).xyz, face = mat3(modelMatrix) * aFace.xyz;
  float open = max(dot(uLightDir, face), 0.);
  if (open < .02) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float reach = min((from.y - uFloor) / max(uLightDir.y, .05), 34.);
  vec3 side = normalize(cross(uLightDir, uEye - (from - uLightDir * reach * .5)));
  float t = position.y * .5 + .5;
  vec3 p = from + uLightDir * (1.5 - t * (reach + 1.5)) + side * position.x * aFrom.w * (.9 + t * .3);
  vB = vec3(position.x, t, t * reach); vK = vec4(open, aFace.w, reach, 0.); vP = p;
  vec4 v = viewMatrix * vec4(p, 1.);
  vD = -v.z;
  gl_Position = projectionMatrix * v;
}`,
  fragment: /* glsl */ `
varying vec3 vB; varying float vD; varying vec4 vK; varying vec3 vP;
void main() {
  float x = vB.x;
  float body = pow(1. - x * x, 1.6);
  // Leaves, birds and old glass break the light into finer strands.
  float strand = texture2D(tNoise, vec2(x * .16 + vK.y, vB.z * .002 + uTime * .0025)).r;
  float smoke = texture2D(tNoise, vP.xz * .045 + vec2(vP.y * .06 - uTime * .006, uTime * .004)).g;
  float ends = smoothstep(0., .07, vB.y) * smoothstep(1., .72, vB.y);
  vec3 to = normalize(vP - uEye);
  float toward = .4 + 1.5 * pow(max(dot(to, uLightDir), 0.), 4.);
  float a = body * ends * (.25 + 1.5 * smoothstep(.3, .72, strand)) * (.35 + 1.2 * smoke) * smoothstep(.8, 7., vD) * toward * vK.x;
  gl_FragColor = vec4(uLightCol * mix(vec3(1.), vec3(.9, 1.02, 1.2), uNight) * a * mix(.055, .12, uNight) * visible(vD, 2.2), 1.);
}`,
};

// The hall that everybody sets out from. Nobody has to do anything here.
export class Sanctuary {
  readonly boxes: Box[] = [];
  readonly fires: Fire[] = [];
  readonly clearing: Clearing;
  readonly floor: number;
  readonly name = "The Open Hall";
  ready = false;
  private readonly group = new Group();
  private readonly light = new Group();
  private readonly lamps: { mesh: Mesh; x: number; y: number; z: number; drop: number }[] = [];
  private readonly looks: Surface[] = [];
  private readonly trash: { dispose(): void }[] = [];
  private readonly lit = { value: 0 };
  private gone = false;
  private drift = 0;

  constructor(
    private readonly land: Land,
    private readonly scene: Scene,
    private readonly over: Scene,
    private readonly shared: Uniforms,
    air: Uniforms,
    jobs: Jobs,
    private readonly built: (boxes: Box[]) => void,
  ) {
    const c = (this.clearing = land.clearing = this.seat());
    this.floor = c.y + plinth;
    for (const g of [this.group, this.light]) g.rotation.y = c.yaw;
    scene.add(this.group);
    over.add(this.light);
    for (let k = 0; k < 4; k++)
      this.fires.push({ x: c.x, y: this.floor + 6, z: c.z, size: 1.2, level: 0, seed: k * 0.23 + 0.1 });
    this.beams(air);
    jobs.add(
      this.raise(),
      () => -3,
      () => this.gone,
    );
  }

  // As near as possible to where the land would have had you start, without
  // standing in somebody else's ruin or on a cliff.
  private seat(): Clearing {
    const { land } = this,
      b = land.beginning();
    let best = { x: b.x, z: b.z, score: 1e9 };
    for (let n = 0; n < 60 && best.score > 0.5; n++) {
      const r = n * 3.2,
        a = n * 2.4,
        x = b.x + Math.cos(a) * r,
        z = b.z + Math.sin(a) * r,
        h = land.height(x, z);
      let score = n * 0.05 + (h < 8 ? 40 : 0);
      for (const s of land.around(x, z, 190)) {
        const room = s.kind === "cave" ? 150 : s.rim + 34;
        score += Math.max(0, room - Math.hypot(s.x - x, s.z - z)) * 0.6;
      }
      for (let k = 0; k < 6; k++)
        score +=
          Math.max(0, Math.abs(land.height(x + Math.cos(k * 1.05) * 20, z + Math.sin(k * 1.05) * 20) - h) - 9) *
          0.1;
      if (score < best.score) best = { x, z, score };
    }
    const { x, z } = best;
    return { x, z, y: land.height(x, z) + 0.3, yaw: b.yaw, hx: wide + 4, hz: half + 7, rim: 26 };
  }

  // From the middle of the floor to the world.
  private out(x: number, z: number): [number, number] {
    const { x: cx, z: cz, yaw } = this.clearing,
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    return [cx + x * c + z * s, cz - x * s + z * c];
  }
  private local(x: number, z: number): [number, number] {
    const { x: cx, z: cz, yaw } = this.clearing,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      dx = x - cx,
      dz = z - cz;
    return [dx * c - dz * s, dx * s + dz * c];
  }
  // Under the roof, or on the steps.
  contains(x: number, z: number, margin = 0) {
    const [u, v] = this.local(x, z);
    return Math.abs(u) < wide + 1.7 + margin && v > front - margin && v < half + 1.2 + margin;
  }
  // Whether plants must keep clear of a spot.
  bars(x: number, z: number) {
    const [u, v] = this.local(x, z);
    return (
      Math.abs(u) < wide + 2.6 &&
      v > front - stepCount * stepGoing - 0.5 &&
      v < half + 1.8 &&
      (v > front || Math.abs(u) < 9)
    );
  }
  spawnPoint() {
    const [x, z] = this.out(0, 10.4);
    return { x, y: this.floor, z, yaw: this.clearing.yaw };
  }
  // The top of the front steps, and which way they face.
  get porch() {
    const [x, z] = this.out(0, front);
    return { x, y: this.floor, z, yaw: this.clearing.yaw };
  }

  private add(g: BufferGeometry, look: Surface, layers: number[]) {
    const mesh = new Mesh(g, look.look);
    if (layers.length) mesh.userData.caster = look.caster;
    for (const l of layers) mesh.layers.enable(l);
    mesh.position.y = this.floor;
    this.group.add(mesh);
    this.trash.push(g);
    if (!this.looks.includes(look)) this.looks.push(look);
    return mesh;
  }

  private *raise(): Generator<void, void, void> {
    const stone = paleStone(this.shared);
    const finish = (m: Mason) => {
      for (const b of m.boxes) {
        const [x, z] = this.out(b.x, b.z);
        this.boxes.push({ ...b, x, z, yaw: b.yaw + this.clearing.yaw, y0: b.y0 + this.floor, y1: b.y1 + this.floor });
      }
      this.add(m.geometry(), stone, [1, 2]);
    };
    // Heights below are measured from the floor.
    let m = new Mason(811);
    this.ground(m);
    finish(m);
    yield;
    for (const e of [-1, 1]) {
      m = new Mason(820 + e);
      this.aisle(m, e);
      finish(m);
      yield;
    }
    m = new Mason(830);
    this.gable(m, front + 1.7, true);
    finish(m);
    yield;
    m = new Mason(831);
    this.gable(m, half, false);
    this.rose(m);
    finish(m);
    yield;
    for (let k = 0; k < bays; k++) {
      m = new Mason(840 + k);
      this.vault(m, -half + bay * (k + 0.5));
      finish(m);
      yield;
    }
    this.hangLamps();
    if (this.gone) return;
    this.ready = true;
    this.built(this.boxes);
  }

  // A pale platform, and broad steps down to the hillside.
  private ground(m: Mason) {
    const side = wide + 1.7,
      back = half + 1.2,
      deep = plinth + 3;
    m.boxes.push({
      x: 0,
      z: (front + back) / 2,
      yaw: 0,
      hx: side,
      hz: (back - front) / 2,
      y0: -deep - 3,
      y1: 0,
    });
    const nx = 14,
      nz = 22,
      w = (side * 2) / nx,
      l = (back - front) / nz;
    for (let q = 0; q < nz; q++)
      for (let p = 0; p < nx; p++) {
        const shift = (q & 1) * w * 0.5,
          x = -side + (p + 0.5) * w + shift,
          cut = p === nx - 1 && shift ? shift : 0;
        m.block(
          [x - cut / 2, -0.12, front + (q + 0.5) * l],
          [w / 2 - cut / 2 - 0.004, 0.12, l / 2 - 0.004],
          [1, 0, 0],
          [0, 1, 0],
          0,
          1,
          "ue",
        );
        if (p === 0 && shift)
          m.block(
            [-side + shift / 2, -0.12, front + (q + 0.5) * l],
            [shift / 2 - 0.004, 0.12, l / 2 - 0.004],
            [1, 0, 0],
            [0, 1, 0],
            0,
            1,
            "ue",
          );
      }
    const before = m.boxes.length;
    for (const [x, z, yaw, length] of [
      [-side, front, 0, side * 2],
      [-side, back, 0, side * 2],
      [-side, front, -Math.PI / 2, back - front],
      [side, front, -Math.PI / 2, back - front],
    ])
      m.wall({
        line: straight(x, z, yaw),
        length,
        y0: -deep,
        top: () => deep - 0.02,
        thick: 0.5,
        course: 0.4,
        moss: 0.18,
      });
    m.boxes.length = before;
    m.steps(0, front - stepCount * stepGoing + 0.2, 0, -plinth, stepCount, 14, stepRise, stepGoing, 0.12);
    // Low walls hold the steps on either side.
    for (const e of [-1, 1]) {
      for (let k = 0; k < 4; k++)
        m.slab(e * 7.75, -plinth + 0.2, front - 0.42 - k * 0.84, 0.62, plinth + 0.42, 0.41, 0, 0.2, 0.95);
      m.slab(e * 7.75, 0.62, front - 3.2, 0.78, 0.13, 0.78, 0, 0.1, 1);
    }
    // Worn stones carry on down the hill for a little way.
    for (let k = 0; k < 9; k++)
      for (const e of [-1, 0, 1]) {
        if (m.roll() < 0.06 + k * 0.055) continue;
        const x = e * 1.5 + (m.roll() - 0.5) * 0.25,
          z = front - stepCount * stepGoing - 0.9 - k * 1.15 + (m.roll() - 0.5) * 0.16,
          y = this.land.height(...this.out(x, z)) - this.floor;
        m.slab(x, y - 0.16, z, 0.7, 0.24, 0.5, (m.roll() - 0.5) * 0.12, 0.3, 0.95);
      }
  }

  // One side: the arches of the nave, the tall windows, and the gallery above.
  private aisle(m: Mason, e: number) {
    const arches = (width: number, sill: number, head: number, point: number) =>
      Array.from({ length: bays }, (_, k): Opening => ({ u: bay * (k + 0.5), width, sill, spring: head, point }));
    m.wall({
      line: straight(e * pier, -half, -Math.PI / 2),
      length: half * 2,
      y0: 0,
      top: () => gallery - 0.2,
      thick: 0.62,
      openings: arches(4.75, 0, 5.4, 0.8),
      moss: 0,
    });
    for (const o of arches(4.75, 0, 5.4, 0.8))
      lining(m, o, 0.36, (u, y, d): V => [e * pier + d, y, u - half]);
    m.wall({
      line: straight(e * wide, -half, -Math.PI / 2),
      length: half * 2,
      y0: 0,
      top: () => gallery + 0.75,
      thick: 0.8,
      openings: arches(3.7, 0.48, 5.5, 1),
      moss: 0.06,
    });
    for (const o of arches(3.7, 0.48, 5.5, 1))
      lining(m, o, 0.45, (u, y, d): V => [e * wide + d, y, u - half]);
    const mid = (pier + wide) / 2,
      span = wide - pier + 0.5;
    for (let q = 0; q < 20; q++)
      for (let p = 0; p < 3; p++)
        m.block(
          [e * (mid - span / 2 + (p + 0.5) * (span / 3)), gallery - 0.17, -half + (q + 0.5) * 1.4],
          [span / 6 - 0.003, 0.17, 0.697],
          [1, 0, 0],
          [0, 1, 0],
          0,
          0.95,
          "e",
        );
    m.boxes.push({ x: e * mid, z: 0, yaw: 0, hx: span / 2, hz: half, y0: gallery - 0.36, y1: gallery });
    // A light balustrade towards the nave.
    for (let k = 0; k < bays; k++) {
      const z0 = -half + bay * k + 0.6,
        n = 9;
      for (let q = 0; q <= n; q++)
        pipe(
          m,
          [0, 0.3, 0.55, 0.82].map((t): V => [e * pier, gallery + t, z0 + (q / n) * (bay - 1.2)]),
          (t) => 0.062 - 0.02 * Math.sin(t * Math.PI),
          8,
        );
      m.block(
        [e * pier, gallery + 0.88, z0 + (bay - 1.2) / 2],
        [0.14, 0.07, (bay - 1.1) / 2],
        [1, 0, 0],
        [0, 1, 0],
        0,
      );
      m.boxes.push({
        x: e * pier,
        z: z0 + (bay - 1.2) / 2,
        yaw: 0,
        hx: 0.14,
        hz: (bay - 1.1) / 2,
        y0: gallery,
        y1: gallery + 0.95,
      });
    }
    for (let k = 0; k <= bays; k++) {
      const z = -half + bay * k,
        end = k === 0 || k === bays;
      if (!end) {
        m.pier(e * pier, z, 0, spring, 0.5, 0);
        // Slim shafts run unbroken from the floor into the ribs.
        for (const [dx, dz] of [
          [-e * 0.56, 0],
          [0, 0.56],
          [0, -0.56],
        ])
          pipe(
            m,
            [0.5, 1, spring - 0.6].map((y): V => [e * pier + dx, y, z + dz]),
            () => 0.105,
            10,
          );
        // Small ribs carry the gallery.
        m.rib([e * (pier + 0.3), 7, z], [e * (wide - 0.3), 7, z], 2.55, 1, 0.3, 0);
      }
      // Outside, a buttress leans a long arm against the vault.
      const bx = e * (wide + 0.95);
      for (let q = 0; q < 9; q++) {
        const y = q * 1.42 + 0.71,
          deep = 0.86 - Math.floor(q / 3) * 0.14;
        m.slab(bx - e * (0.86 - deep), y, z, deep, 0.71, 0.42, 0, 0.16, mix(0.75, 1, smooth(0, 3, y)));
      }
      const top = 12.78,
        px = e * (wide + 0.55);
      m.slab(px, top + 0.14, z, 0.62, 0.14, 0.54, 0, 0.12);
      pipe(
        m,
        [0, 0.01, 2.7, 3.1, 3.16, 3.4].map((y): V => [px, top + 0.28 + y, z]),
        (t) => [0.48, 0.46, 0.09, 0.05, 0.13, 0.01][Math.round(t * 5)],
        4,
        0.1,
      );
      if (!end)
        arc(
          m,
          Array.from({ length: 11 }, (_, i): V => {
            const t = i / 10;
            return [e * mix(wide + 0.3, pier + 0.42, t), 11.6 + 5.6 * Math.sin(t * 1.35), z];
          }),
          0.25,
          0.21,
        );
    }
  }

  // The wall at either end: the great doorway, or the great window.
  private gable(m: Mason, z: number, open: boolean) {
    const reach = wide + 0.9,
      top = (u: number) => 26.2 - Math.abs(u - reach) * 1.12;
    const openings: Opening[] = open
      ? [
          { u: reach - 6.45, width: 1.9, sill: 0, spring: 5.2, point: 1 },
          { u: reach, width: 7.5, sill: 0, spring: 10.4, point: 0.95 },
          { u: reach + 6.45, width: 1.9, sill: 0, spring: 5.2, point: 1 },
          ...[-1.35, 0, 1.35].map((x): Opening => ({
            u: reach + x,
            width: 0.72,
            sill: 19.2,
            spring: 20.8 - Math.abs(x) * 0.5,
            point: 1,
          })),
        ]
      : [
          ...[-6.45, 6.45].map((x): Opening => ({ u: reach + x, width: 1.7, sill: 2, spring: 5.4, point: 1 })),
          ...[-2.55, 0, 2.55].map((x): Opening => ({
            u: reach + x,
            width: 1.6,
            sill: 1.7,
            spring: x ? 6.2 : 7.2,
            point: 1,
          })),
          { u: reach, width: 7.3, sill: 11.2, spring: 15, point: 0.62 },
        ];
    m.wall({
      line: straight(-reach, z, 0),
      length: reach * 2,
      y0: 0,
      top,
      thick: 1.2,
      openings: openings.sort((a, b) => a.u - b.u || a.sill - b.sill),
      moss: 0.05,
    });
    for (const o of openings) if (o.width > 1) lining(m, o, 0.66, (u, y, d): V => [u - reach, y, z + d]);
    // Coping stones up the slope, and a stone bud where they meet.
    for (const e of [-1, 1])
      arc(
        m,
        Array.from({ length: 15 }, (_, i): V => [e * mix(reach + 0.1, 0, i / 14), top(reach + e * mix(reach, 0, i / 14)) + 0.15, z]),
        0.2,
        0.78,
      );
    pipe(
      m,
      [0, 0.3, 0.8, 1.1, 1.45, 1.9].map((y): V => [0, 26.2 + y, z]),
      (t) => [0.34, 0.2, 0.14, 0.36, 0.3, 0.02][Math.round(t * 5)],
      8,
    );
    if (!open) return;
    // Rounded orders frame the doorway on both faces.
    const h = 3.75,
      r = h * 1.95,
      sweep = Math.acos((r - h) / r);
    for (const f of [-1, 1])
      for (let k = 0; k < 3; k++) {
        const grow = 0.08 + k * 0.27,
          at = z + f * (0.66 - k * 0.02),
          size = 0.115 + k * 0.012;
        for (const e of [-1, 1]) {
          const line: V[] = [
            [e * (h + grow), 0.45, at],
            [e * (h + grow), 5, at],
            [e * (h + grow), 10.4, at],
          ];
          for (let i = 1; i <= 14; i++) {
            const a = (i / 14) * sweep;
            line.push([e * (Math.cos(a) * (r + grow) - (r - h)), 10.4 + Math.sin(a) * (r + grow), at]);
          }
          line[line.length - 1][0] = 0;
          pipe(m, line, () => size, 9);
          m.slab(e * (h + grow), 0.24, at, 0.15, 0.24, 0.17, 0, 0, 1, false);
          m.slab(e * (h + grow), 10.4, at, 0.16, 0.12, 0.17, 0, 0, 1, false);
        }
      }
  }

  // A wheel of coloured glass, high over the far end.
  private rose(m: Mason) {
    const y = 15,
      z = half,
      r = 3.42,
      petals = 12;
    const ring = (radius: number, size: number, deep: number, n: number) =>
      arc(
        m,
        Array.from({ length: n + 1 }, (_, i): V => {
          const a = (i / n) * Math.PI * 2;
          return [Math.sin(a) * radius, y + Math.cos(a) * radius, z];
        }),
        size,
        deep,
      );
    ring(r, 0.19, 0.42, 40);
    ring(0.78, 0.1, 0.26, 18);
    const g = new Builder();
    // Rose, amber and three blues, the way old windows are.
    const dyes: V[] = [
      [0.95, 0.22, 0.2],
      [0.16, 0.36, 0.95],
      [1, 0.62, 0.16],
      [0.12, 0.6, 0.85],
      [0.72, 0.16, 0.5],
      [0.28, 0.3, 0.9],
    ];
    const pane = (a0: number, a1: number, r0: number, r1: number, dye: V) => {
      const n = 5;
      const first = g.count;
      for (let q = 0; q <= n; q++)
        for (let p = 0; p <= n; p++) {
          const a = mix(a0, a1, p / n),
            d = mix(r0, r1, q / n),
            edge = Math.min(Math.min(p, n - p) / n * (a1 - a0) * d, (Math.min(q, n - q) / n) * (r1 - r0));
          g.vertex(Math.sin(a) * d, y + Math.cos(a) * d, z, 0, 0, -1, a * 2, d, ...dye, edge);
        }
      for (let q = 0; q < n; q++)
        for (let p = 0; p < n; p++) {
          const o = first + q * (n + 1) + p;
          g.quad(o, o + 1, o + n + 2, o + n + 1);
        }
    };
    for (let k = 0; k < petals; k++) {
      const a = (k / petals) * Math.PI * 2,
        step = (Math.PI * 2) / petals,
        mid = a + step / 2,
        s = Math.sin(a),
        c = Math.cos(a);
      pipe(m, [[s * 0.8, y + c * 0.8, z], [s * 2, y + c * 2, z], [s * 3.3, y + c * 3.3, z]], () => 0.066, 8);
      // Every petal ends in a small round light.
      const rx = Math.sin(mid) * 2.62,
        ry = y + Math.cos(mid) * 2.62;
      pipe(
        m,
        Array.from({ length: 17 }, (_, i): V => [
          rx + Math.sin((i / 16) * 6.2832) * 0.56,
          ry + Math.cos((i / 16) * 6.2832) * 0.56,
          z,
        ]),
        () => 0.05,
        7,
      );
      pane(a, a + step, 0.84, 1.62, dyes[(k % 2) * 2]);
      pane(a, a + step, 1.62, 2.4, dyes[1 + (k % 3 === 0 ? 4 : (k % 2) * 2)]);
      pane(a, a + step, 2.4, 3.3, dyes[k % 2 ? 3 : 5]);
    }
    for (let k = 0; k < 6; k++) pane((k / 6) * 6.2832, ((k + 1) / 6) * 6.2832, 0.02, 0.76, dyes[k % 2 ? 2 : 0]);
    this.add(g.geometry(), glassSurface(this.shared), []);
  }

  // Four curved sails of stone, meeting around an open eye.
  private vault(m: Mason, z: number) {
    const half_ = bay / 2,
      thick = 0.26;
    const point = (x: number, dz: number): V => {
      const d = Math.hypot(x, dz);
      if (d < oculus && d > 1e-4) {
        x *= oculus / d;
        dz *= oculus / d;
      }
      return [x, spring + ceiling(x, dz), z + dz];
    };
    // One dressed stone, seen from inside and from out.
    const stone = (p: V[], inward: V, open: number[]) => {
      if (open.every((d) => d < oculus - 0.02)) return;
      const u: V = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]],
        w: V = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
      let n: V = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      let l = Math.hypot(...n);
      if (l < 1e-5) {
        const q: V = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
        n = [u[1] * q[2] - u[2] * q[1], u[2] * q[0] - u[0] * q[2], u[0] * q[1] - u[1] * q[0]];
        l = Math.hypot(...n);
        if (l < 1e-5) return;
      }
      if (n[0] * inward[0] + n[1] * inward[1] + n[2] * inward[2] < 0) l = -l;
      n = [n[0] / l, n[1] / l, n[2] / l];
      const tone = m.roll(),
        ou = m.roll() * 7,
        ov = m.roll() * 7,
        hu = Math.max(Math.hypot(...u), 0.1) / 2,
        hw = Math.max(Math.hypot(...w), 0.1) / 2;
      for (const f of [0, 1]) {
        const first = m.count;
        p.forEach((q, i) => {
          const a = i === 1 || i === 2 ? 1 : -1,
            b = i > 1 ? 1 : -1;
          m.vertex(
            q[0] - n[0] * thick * f,
            q[1] - n[1] * thick * f,
            q[2] - n[2] * thick * f,
            f ? -n[0] : n[0],
            f ? -n[1] : n[1],
            f ? -n[2] : n[2],
            ou + a * hu,
            ov + b * hw,
            tone,
            f * 0.3,
            0.96,
            0,
          );
          m.face.push(a * hu, b * hw, hu, hw);
        });
        m.quad(first, first + 1, first + 2, first + 3);
      }
    };
    const web = (c: typeof across, side: boolean) => {
      const sweep = Math.asin(rise / c.r),
        n = Math.round((sweep * c.r) / 0.5),
        reach = side ? half_ : pier,
        other = side ? along : across;
      const ys = Array.from({ length: n + 1 }, (_, i) => c.r * Math.sin((i / n) * sweep));
      for (const e of [-1, 1])
        for (const f of [-1, 1])
          for (let i = 0; i < n; i++) {
            const [y0, y1] = [ys[i], ys[i + 1]],
              from0 = Math.max(0, other.at(y0)),
              from1 = Math.max(0, other.at(y1)),
              d0 = Math.max(0, c.at(y0)),
              d1 = Math.max(0, c.at(y1)),
              cols = Math.max(1, Math.round((reach - from1) / 0.72));
            for (let k = 0; k < cols; k++) {
              const corner = (d: number, from: number, t: number): [number, number] => {
                const a = mix(from, reach, t);
                return side ? [e * d, f * a] : [e * a, f * d];
              };
              const flat = [
                corner(d0, from0, k / cols),
                corner(d0, from0, (k + 1) / cols),
                corner(d1, from1, (k + 1) / cols),
                corner(d1, from1, k / cols),
              ];
              stone(
                flat.map(([x, dz]) => point(x, dz)),
                side ? [-e, -0.6, 0] : [0, -0.6, -f],
                flat.map(([x, dz]) => Math.hypot(x, dz)),
              );
            }
          }
    };
    web(across, true);
    web(along, false);
    // Ribs along every fold, and heavier arches between the bays.
    for (const e of [-1, 1])
      for (const f of [-1, 1]) {
        const line: V[] = [];
        for (let i = 0; i <= 18; i++) {
          const y = rise * Math.sin((i / 18) * 1.5708),
            x = e * across.at(y),
            dz = f * along.at(y);
          if (Math.hypot(x, dz) < oculus) break;
          line.push([x, spring + y - 0.05, z + dz]);
        }
        pipe(m, line, () => 0.15, 9);
      }
    for (const f of z < -half + bay ? [-1, 1] : [1]) {
      const at = z + f * half_;
      m.rib([-pier, spring + 0.1, at], [pier, spring + 0.1, at], rise - 0.1, 1, 0.5, 0);
      const line: V[] = [];
      for (let i = -16; i <= 16; i++) {
        const y = rise * Math.sin((1 - Math.abs(i) / 16) * 1.5708);
        line.push([(i < 0 ? -1 : 1) * across.at(y), spring + y - 0.36, at]);
      }
      pipe(m, line, () => 0.13, 9);
    }
    for (const e of [-1, 1]) {
      const x = e * pier;
      m.rib([x, spring + 0.1, z - half_], [x, spring + 0.1, z + half_], rise, 1, 0.42, 0);
      // The high windows are open to the air, with one slim shaft in each.
      pipe(m, [[x, gallery + 0.9, z], [x, 13, z], [x, 17.1, z]], () => 0.1, 10);
      m.slab(x, 17.1, z, 0.17, 0.09, 0.17, 0, 0, 1, false);
      for (const f of [-1, 1]) {
        const line: V[] = [];
        for (let i = 0; i <= 12; i++) {
          const t = i / 12,
            w = 1.25;
          line.push([x, 17.1 + 2.3 * Math.sin(t * Math.PI), z + f * (w - Math.cos(t * Math.PI) * w)]);
        }
        pipe(m, line, () => 0.085, 8);
      }
      pipe(
        m,
        Array.from({ length: 21 }, (_, i): V => [
          x,
          20 + Math.cos((i / 20) * 6.2832) * 0.66,
          z + Math.sin((i / 20) * 6.2832) * 0.66,
        ]),
        () => 0.08,
        8,
      );
    }
    // A low drum gathers the edge of the eye.
    const n = 40;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2,
        x = Math.sin(a) * (oculus + 0.1),
        dz = Math.cos(a) * (oculus + 0.1),
        low = Math.min(ceiling(x * 0.96, dz * 0.96), ceiling(x * 1.1, dz * 1.1)) - 0.06,
        high = rise + 0.5;
      m.block(
        [x, spring + (low + high) / 2, z + dz],
        [((oculus + 0.1) * Math.PI) / n + 0.02, (high - low) / 2, 0.17],
        [Math.cos(a), 0, -Math.sin(a)],
        [0, 1, 0],
        0.04,
        0.95,
      );
    }
    pipe(
      m,
      Array.from({ length: 49 }, (_, i): V => {
        const a = (i / 48) * Math.PI * 2,
          x = Math.sin(a) * oculus,
          dz = Math.cos(a) * oculus;
        return [x, spring + ceiling(x, dz) - 0.05, z + dz];
      }),
      () => 0.14,
      9,
    );
  }

  // Four bronze bowls on long chains.
  private hangLamps() {
    const look = bronzeSurface(this.shared, this.lit);
    // The same bronze is let into the floor, below the middle eye of the roof.
    const inlay = new Builder();
    for (const [r, deep] of [
      [3.1, 0.09],
      [2.75, 0.04],
      [1.05, 0.06],
    ])
      join(inlay, hoop(r, 0.016, deep, false));
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2,
        far = k % 2 ? 2.2 : 2.75;
      rod(
        inlay,
        [Math.sin(a) * 1.05, -0.008, Math.cos(a) * 1.05],
        [Math.sin(a) * far, -0.008, Math.cos(a) * far],
        0.018,
      );
    }
    this.add(inlay.geometry(), look, []);
    [
      [-2.3, -8.4],
      [2.3, -8.4],
      [-2.3, 2.8],
      [2.3, 2.8],
    ].forEach(([x, z]) => {
      const top = spring + across.height(x) - 0.4,
        drop = top - 6.2,
        b = hoop(0.62, 0.17, 0.05);
      const bowl: [number, number][] = [
        [0.03, -0.42],
        [0.12, -0.37],
        [0.26, -0.33],
        [0.45, -0.22],
        [0.58, -0.06],
        [0.6, 0.06],
        [0.54, 0.05],
        [0.4, -0.12],
        [0.02, -0.2],
      ];
      const first = b.tube(
        bowl.map(([, y]): V => [0, y, 0]),
        (t) => bowl[Math.round(t * (bowl.length - 1))][0],
        30,
        { data: [0, 0, 1, 0.2], around: 3 },
      );
      b.smoothFrom(first, 30);
      ball(b, 0, -0.5, 0, 0.09);
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * 6.2832,
          c = Math.cos(a) * 0.62,
          s = Math.sin(a) * 0.62;
        rod(b, [c, 0.05, s], [c * 0.06, 2.5, s * 0.06], 0.014);
        ball(b, c, 0.09, s, 0.045);
      }
      ball(b, 0, 2.52, 0, 0.08);
      rod(b, [0, 2.5, 0], [0, drop, 0], 0.017);
      for (let y = 3.4; y < drop - 1; y += 1.6) ball(b, 0, y, 0, 0.038);
      const mesh = this.add(b.geometry(), look, [1, 2]);
      // It swings from the rib, so its middle is up there.
      mesh.geometry.translate(0, -drop, 0);
      mesh.position.set(x, this.floor + top, z);
      this.lamps.push({ mesh, x, y: top, z, drop });
    });
  }

  // One soft sheet of light for each opening that could let the sky in.
  private beams(air: Uniforms) {
    const from: number[] = [],
      face: number[] = [];
    const put = (x: number, y: number, z: number, w: number, nx: number, ny: number, nz: number) => {
      from.push(x, y + this.floor, z, w);
      face.push(nx, ny, nz, (from.length * 0.137) % 1);
    };
    for (let k = 0; k < bays; k++) {
      const z = -half + bay * (k + 0.5);
      put(0, spring + rise, z, oculus * 0.95, 0, 1.5, 0);
      for (const e of [-1, 1]) {
        for (const f of [-1, 1]) put(e * pier, 15.6, z + f * 1.25, 1.05, e * 0.8, 0, 0);
        put(e * wide, 5, z, 1.35, e * 0.75, 0, 0);
      }
    }
    for (const x of [-2.55, 0, 2.55]) put(x, 5, half, 0.72, 0, 0, 0.8);
    put(0, 15, half, 2.6, 0, 0, 0.6);
    put(-1.7, 10, -half, 1.5, 0, 0, -0.7);
    put(1.7, 10, -half, 1.5, 0, 0, -0.7);
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aFrom", new InstancedBufferAttribute(new Float32Array(from), 4));
    g.setAttribute("aFace", new InstancedBufferAttribute(new Float32Array(face), 4));
    g.instanceCount = from.length / 4;
    g.boundingSphere = everywhere;
    const look = new ShaderMaterial({
      uniforms: { ...air, uFloor: { value: this.floor } },
      vertexShader: common + beamCode.vertex,
      fragmentShader: common + seen + beamCode.fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    const mesh = new Mesh(g, look);
    mesh.frustumCulled = false;
    mesh.renderOrder = -2;
    this.light.add(mesh);
    this.trash.push(g, look);
  }

  shift(ox: number, oz: number) {
    const { x, z } = this.clearing;
    this.group.position.set(x - ox, 0, z - oz);
    this.light.position.set(x - ox, 0, z - oz);
  }

  // `player` is whoever is looking, so that dust is only made where it shows.
  update(dt: number, time: number, night: number, fires: FireShow, player: { x: number; y: number; z: number }) {
    const { x, z } = this.clearing,
      near = Math.hypot(player.x - x, player.z - z);
    this.light.visible = this.ready && near < 260;
    if (!this.ready || near > 420) return;
    this.lit.value = ease(this.lit.value, mix(0.4, 0.9, night), 1, dt);
    this.lamps.forEach(({ mesh, x: lx, y, z: lz, drop }, k) => {
      const a = Math.sin(time * 0.43 + k * 1.9) * 0.012,
        b = Math.cos(time * 0.37 + k * 2.7) * 0.01;
      mesh.rotation.set(a, k * 0.7, b, "XZY");
      const [wx, wz] = this.out(lx + Math.sin(b) * drop, lz - Math.sin(a) * drop);
      Object.assign(this.fires[k], {
        x: wx,
        y: this.floor + y - drop - 0.06,
        z: wz,
        level: mix(0.72, 1, night),
      });
    });
    if (near > 40) return;
    // Dust turning over in the light.
    this.drift += dt * 9;
    for (; this.drift > 1; this.drift--) {
      const [px, pz] = this.out((Math.random() * 2 - 1) * 6.5, (Math.random() * 2 - 1) * 13);
      fires.spark(
        px,
        this.floor + 0.6 + Math.random() * 8,
        pz,
        (Math.random() - 0.5) * 0.12,
        0,
        (Math.random() - 0.5) * 0.12,
        5 + Math.random() * 5,
        0.007 + Math.random() * 0.007,
        night > 0.5 ? pearl : mote,
        mix(2.6, 0.5, clamp(night)),
        0.05,
      );
    }
  }
  dispose() {
    this.gone = true;
    this.scene.remove(this.group);
    this.over.remove(this.light);
    for (const t of this.trash) t.dispose();
    for (const l of this.looks) {
      l.look.dispose();
      l.caster.dispose();
    }
  }
}

// A smooth moulding along a line.
function pipe(m: Mason, line: V[], radius: (t: number) => number, sides: number, moss = 0) {
  if (line.length < 2) return;
  const first = m.tube(line, radius, sides, { data: [m.roll(), moss, 0.97, 0], around: 1, along: 1 });
  for (let i = first; i < m.count; i++) m.face.push(0, 0, 9, 9);
}
// Dressed stones that turn the stepped head of an arch into one clean curve.
function lining(m: Mason, o: Opening, deep: number, at: (u: number, y: number, d: number) => V) {
  const h = o.width / 2,
    r = h * (1 + o.point),
    sweep = Math.acos((r - h) / r),
    n = Math.max(4, Math.round((sweep * r) / 0.5)),
    low = Math.max(1, Math.round((o.spring - o.sill) / 1.1)),
    zero = at(0, 0, 0),
    step = at(1, 0, 0),
    dir: V = [step[0] - zero[0], 0, step[2] - zero[2]];
  for (const e of [-1, 1]) {
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * sweep,
        c = Math.cos(a),
        s = Math.sin(a),
        d = r - 0.02,
        p = at(o.u + e * (c * d - (r - h)), o.spring + s * d, 0);
      m.block(
        p,
        [((sweep * r) / n) * 0.5 + 0.01, 0.17, deep],
        [dir[0] * s * -e, c, dir[2] * s * -e],
        [dir[0] * c * e, s, dir[2] * c * e],
        0,
        0.96,
      );
    }
    for (let k = 0; k < low; k++) {
      const l = (o.spring - o.sill) / low;
      m.block(
        at(o.u + e * (h - 0.02), o.sill + (k + 0.5) * l, 0),
        [l / 2 - 0.002, 0.17, deep],
        [0, 1, 0],
        [dir[0] * -e, 0, dir[2] * -e],
        0,
        mix(0.8, 1, smooth(0, 1.6, (k + 0.5) * l)),
      );
    }
  }
}
// Squared stones laid end to end along a line that stays in one upright plane.
function arc(m: Mason, line: V[], size: number, deep: number) {
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i],
      b = line[i + 1],
      d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      l = Math.hypot(...d) || 1,
      t: V = [d[0] / l, d[1] / l, d[2] / l];
    m.block(
      [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      [l / 2 + size * 0.12, size, deep],
      t,
      [-t[1], t[0], 0],
      0.04,
      0.96,
    );
  }
}
// Put one piece of metalwork in with another.
function join(to: Builder, from: Builder) {
  const first = to.count;
  for (const k of ["position", "normal", "uv", "data"] as const) for (const v of from[k]) to[k].push(v);
  for (const i of from.index) to.index.push(first + i);
}
