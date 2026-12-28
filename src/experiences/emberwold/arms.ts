import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Scene,
  type Texture,
} from "three";
import { everywhere } from "./build";
import { moves, type Cut } from "./combat";
import { flameCode } from "./fire";
import { common } from "./glsl";
import { clamp, ease, mix, smooth } from "./noise";
import type { Uniforms } from "./surfaces";

// How strongly a blade swung into the picture shrinks with distance.
const lens = 3.2;

// Where the sword hand is and how the blade lies: distance in from the right
// edge and up from the bottom, both in heights of the picture, then its turn
// (up is 0, left is positive), its lean into the distance, and its size.
type Pose = [x: number, y: number, turn: number, tip: number, size: number];
const rest: Pose = [0.29, 0.099, -0.06, 0, 0.98];
const drawnBack: Pose = [0.5, 0.3, -0.34, -0.35, 1.08];
const guarding: Pose = [0.5, 0.3, 0.95, -0.12, 1.12];
// Seconds, then where the sword is by then.
const cuts: Record<Cut, [number, Pose][]> = {
  sweep: [
    [0.09, [0.22, 0.4, -0.8, -0.3, 1.02]],
    [0.17, [0.95, 0.38, 0.75, 0.3, 1.08]],
    [0.25, [1.5, 0.12, 1.62, 0.35, 1.04]],
    [0.33, [1.56, -0.02, 1.78, 0.3, 1]],
    [0.44, [0.95, -0.5, 0.7, 0, 0.98]],
    [0.52, rest],
  ],
  back: [
    [0.07, [1.5, 0.22, 1.62, 0, 1.02]],
    [0.15, [0.95, 0.38, 0.35, 0.35, 1.08]],
    [0.23, [0.36, 0.44, -1.05, 0.2, 1.04]],
    [0.34, [0.2, 0.3, -1.25, 0.1, 1]],
    [0.52, rest],
  ],
  cleave: [
    [0.16, [0.8, 0.74, -0.12, -0.75, 1.08]],
    [0.22, [0.82, 0.78, -0.05, -0.55, 1.1]],
    [0.3, [0.86, 0.26, 0.3, 1, 1.16]],
    [0.36, [0.88, 0.06, 0.34, 1.2, 1.16]],
    [0.52, [0.88, 0.02, 0.32, 1.15, 1.14]],
    [0.82, rest],
  ],
  heavy: [
    [0.1, drawnBack],
    [0.22, [1.05, 0.42, 0.9, 0.35, 1.2]],
    [0.31, [1.66, 0.1, 1.7, 0.4, 1.18]],
    [0.46, [1.7, -0.02, 1.8, 0.35, 1.14]],
    [0.66, [0.95, -0.5, 0.7, 0, 1]],
    [0.84, rest],
  ],
};
const between = (a: Pose, b: Pose, t: number) => a.map((v, i) => mix(v, b[i], t)) as Pose;
// The two ends of the blade, within its picture.
const guard = [0.545, 0.56],
  point = [0.758, 0.02];
const streaks = 18;
const streakFire = new Color();

export interface Swing {
  cut: Cut | null;
  t: number;
  charge: number;
  heat: number;
  guard: boolean;
  // Rolling aside, 0 to 1 to 0.
  step: number;
}

// The player's own arms are photographs, lit live by the world around them.
const vertex =
  common +
  /* glsl */ `
uniform vec4 uAt;      // pivot on screen (clip space), height, width over height
uniform vec2 uPivot;   // pivot within the picture
uniform float uTurn; uniform float uAspect;
uniform float uTip;    // how far the top leans away into the picture
uniform float uSide;
varying vec2 vUv; varying vec2 vAt;
void main() {
  vUv = uv;
  vec2 q = (vec2(uv.x, 1. - uv.y) - vec2(uPivot.x, 1. - uPivot.y)) * vec2(uAt.w, 1.);
  // The wrist gives, so the forearm turns only half as far as the blade.
  vec2 wrist = vec2(.12, -.02), way = vec2(.6, -.8);
  float bent = -uTurn * .56 * uSide * smoothstep(.0, .13, dot(q - wrist, way));
  q = mat2(cos(bent), sin(bent), -sin(bent), cos(bent)) * (q - wrist) + wrist;
  q *= uAt.z;
  float w = 1. + q.y * sin(uTip) / ${lens.toFixed(1)};
  q.y *= cos(uTip);
  float c = cos(uTurn), s = sin(uTurn);
  q = mat2(c, s, -s, c) * q;
  vAt = q;
  gl_Position = vec4(uAt.xy * w + q * vec2(1. / uAspect, 1.), 0., w);
}`;
// `far` is how much of the picture's right and bottom go on past its edges.
const sheet = (far = 1, cells = 1) => {
  const g = new BufferGeometry(),
    at: number[] = [],
    index: number[] = [];
  for (let j = 0; j <= cells; j++)
    for (let i = 0; i <= cells; i++) {
      at.push((i / cells) * far, (1 - j / cells) * far);
      const k = j * (cells + 1) + i;
      if (i < cells && j < cells) index.push(k, k + 1, k + cells + 2, k, k + cells + 2, k + cells + 1);
    }
  g.setAttribute("position", new BufferAttribute(new Float32Array((at.length / 2) * 3), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array(at), 2));
  g.setIndex(index);
  g.boundingSphere = everywhere;
  return g;
};

export class Arms {
  private readonly torch: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly sword: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly flame: Mesh<BufferGeometry, ShaderMaterial>;
  // Where the torch's light sits, relative to the eye, in view space.
  readonly head = new Vector3(-0.42, 0.12, -0.72);
  readonly headOnScreen = new Vector2();
  private swayX = 0;
  private swayY = 0;
  private readonly streak: Mesh<BufferGeometry, ShaderMaterial>;
  // Where the sword is, and where it was when this cut began.
  private pose: Pose = [...rest];
  private from: Pose = [...rest];
  private cut: Cut | null = null;
  private last = 0;
  private up = 0;
  private jolt = 0;
  private place = { x: 0, y: 0, size: 1, across: 1, aspect: 1, turn: 0 };
  private offer = 0;
  raised = 0;

  constructor(
    private readonly over: Scene,
    shared: Uniforms,
    torch: Texture,
    sword: Texture,
  ) {
    const lit = {
      uSky: { value: new Color() },
      uKey: { value: new Color() },
      uKeyDir: { value: new Vector3(0, 1, 0) },
      uFire: { value: new Color() },
      uWisp: { value: new Color() },
      uWispDir: { value: new Vector3(0, 0, -1) },
      uFireAt: { value: new Vector2() },
    };
    this.lit = lit;
    const arm = (picture: Texture, pivot: [number, number]) => {
      const m = new ShaderMaterial({
        uniforms: {
          ...shared,
          ...lit,
          tArm: { value: picture },
          uAt: { value: new Vector4() },
          uPivot: { value: new Vector2(...pivot) },
          uTurn: { value: 0 },
          uAspect: { value: 1 },
          uTip: { value: 0 },
          uHeat: { value: 0 },
          uSide: { value: 0 },
        },
        vertexShader: vertex,
        fragmentShader:
          common +
          /* glsl */ `
uniform sampler2D tArm; uniform vec3 uSky, uKey, uKeyDir, uFire, uWisp, uWispDir; uniform vec2 uFireAt; uniform float uHeat, uSide, uTurn;
varying vec2 vUv; varying vec2 vAt;
void main() {
  vec2 at = vUv;
  if (uSide > .5 && max(at.x, at.y) > .995) {
    // The sleeve goes on past the edge of its photograph, folded back and forth
    // along the lines its two sides make.
    vec2 a = vec2(.413, .627), d = at - a, k = d * vec2(2., 3.);
    if (d.x <= 0. || d.y <= 0. || k.x < k.y * .36 || k.y < k.x * .76) discard;
    float r = max(d.x / (.995 - a.x), d.y / (.995 - a.y));
    at = a + d / r * (.78 + abs(mod(r - 1., .44) - .22));
  }
  vec4 c = texture2D(tArm, at);
  if (c.a < .01) discard;
  // The outline, blurred, tells which way each part curves away.
  vec2 e = vec2(.022, .015);
  float round_ = 0.;
  vec2 g = vec2(0.);
  for (float l = 3.; l < 6.; l++) {
    vec2 k = e * (l - 1.7);
    g += vec2(textureLod(tArm, at - vec2(k.x, 0.), l).a - textureLod(tArm, at + vec2(k.x, 0.), l).a, textureLod(tArm, at + vec2(0., k.y), l).a - textureLod(tArm, at - vec2(0., k.y), l).a);
  }
  vec2 px = vec2(1. / 1024., 1. / 1536.) * 2.;
  vec3 w = vec3(.3, .59, .11);
  vec2 fine = vec2(dot(textureLod(tArm, at - vec2(px.x, 0.), 1.).rgb - textureLod(tArm, at + vec2(px.x, 0.), 1.).rgb, w), dot(textureLod(tArm, at + vec2(0., px.y), 1.).rgb - textureLod(tArm, at - vec2(0., px.y), 1.).rgb, w));
  vec3 n = normalize(vec3(-g * .62 + fine * 2.6, .72));
  float steel = uSide * smoothstep(.1, .02, max(abs(c.r - c.g), abs(c.g - c.b))) * smoothstep(.6, .4, at.y);
  vec3 light = uSky * (.62 + .38 * n.y);
  light += uKey * clamp((dot(n, uKeyDir) + .2) / 1.2, 0., 1.);
  vec2 to = uFireAt - vAt;
  float d = length(to);
  vec3 l = normalize(vec3(to, .34));
  light += uFire * clamp((dot(n, l) + .28) / 1.28, 0., 1.) / (.22 + d * d * 1.25);
  light += uWisp * clamp((dot(n, uWispDir) + .35) / 1.35, 0., 1.);
  vec3 col = c.rgb * light;
  vec3 h = normalize(l + vec3(0., 0., 1.)), hk = normalize(uKeyDir + vec3(0., 0., 1.));
  float shine = mix(.05, 1.5, steel), hard = mix(14., 46., steel);
  col += (uFire / (.3 + d * d * 1.3) * pow(max(dot(n, h), 0.), hard) + uKey * pow(max(dot(n, hk), 0.), hard)) * shine * c.rgb * 2.4;
  if (uHeat > .002) {
    // Heat runs up the steel: sparks crawl along it, and its edges go first.
    float blade = steel * smoothstep(.58, .5, at.y), up = (.58 - at.y) / .56;
    float f = texture2D(tNoise, vec2(at.x * 1.6, at.y * .7 + uTime * .5)).g;
    float crawl = smoothstep(.62, .74, texture2D(tNoise, vec2(at.x * 5., at.y * 2.1 + uTime * .8)).b) * (.4 + .6 * sin(uTime * 23. + at.y * 60.));
    float front = smoothstep(.0, .22, uHeat * 1.25 - up);
    float rim = smoothstep(.95, .35, textureLod(tArm, at, 4.).a);
    vec3 hot = mix(vec3(1., .24, .03), vec3(1., .5, .14), uHeat * uHeat);
    col += hot * blade * front * uHeat * (smoothstep(.4, .85, f) * .3 + rim * .5 + max(crawl, 0.) * 1.8 + .06);
  }
  gl_FragColor = vec4(col, c.a);
}`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new Mesh(picture === sword ? sheet(2.8, 54) : sheet(), m);
      mesh.frustumCulled = false;
      over.add(mesh);
      return mesh;
    };
    this.torch = arm(torch, [0.42, 0.72]);
    this.sword = arm(sword, [0.5, 0.75]);
    this.sword.material.uniforms.uSide.value = 1;
    this.torch.renderOrder = 10;
    this.sword.renderOrder = 12;
    const m = new ShaderMaterial({
      uniforms: {
        ...shared,
        uAt: { value: new Vector4() },
        uAspect: { value: 1 },
        uTurn: { value: 0 },
        uLevel: { value: 1 },
        uMagic: { value: 0 },
        uLean: { value: new Vector2() },
      },
      vertexShader:
        common +
        /* glsl */ `
uniform vec4 uAt; uniform float uAspect; varying vec2 vUv;
void main() {
  vUv = vec2(uv.x * 2. - 1., 1. - uv.y);
  gl_Position = vec4(uAt.xy + vec2(vUv.x * uAt.w / uAspect, vUv.y) * uAt.z, 0., 1.);
}`,
      fragmentShader:
        common +
        flameCode +
        /* glsl */ `
uniform float uLevel; uniform float uMagic; uniform vec2 uLean; varying vec2 vUv;
void main() {
  vec2 p = vUv;
  p.x += uLean.x * p.y * p.y;
  float body;
  vec3 c = burning(vec2(p.x * 1.05, p.y), .31, uMagic, 1., body);
  // Soft light held in the smoke around it.
  float r = length(vec2(vUv.x * .8, (vUv.y - .22) * 1.1));
  c += mix(vec3(1., .42, .12), vec3(.2, .9, .6), uMagic) * exp(-r * 5.5) * .34 * uLevel * smoothstep(1., .6, r) * smoothstep(0., .2, vUv.y);
  float l = .25 + .75 * uLevel;
  gl_FragColor = vec4(c * l, body * .4 * l);
}`,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: 5,
      blendSrc: 201,
      blendDst: 205,
    });
    this.flame = new Mesh(sheet(), m);
    this.flame.frustumCulled = false;
    this.flame.renderOrder = 11;
    over.add(this.flame);

    // Light left hanging where the edge has just been.
    const g = new BufferGeometry(),
      index: number[] = [],
      along = new Float32Array(streaks * 4);
    for (let i = 0; i < streaks; i++) {
      along.set([i / (streaks - 1), 0, i / (streaks - 1), 1], i * 4);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2);
    }
    g.setAttribute("position", new BufferAttribute(new Float32Array(streaks * 6), 3).setUsage(DynamicDrawUsage));
    g.setAttribute("uv", new BufferAttribute(along, 2));
    g.setIndex(index);
    g.boundingSphere = everywhere;
    this.streak = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: { ...shared, uHeat: { value: 0 }, uLight: { value: new Color() }, uForce: { value: 0 } },
        vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.); }`,
        fragmentShader:
          common +
          /* glsl */ `
uniform float uHeat, uForce; uniform vec3 uLight; varying vec2 vUv;
void main() {
  // vUv: how long ago, and how far up the blade.
  float n = texture2D(tNoise, vec2(vUv.x * .35, vUv.y * 1.7)).r;
  float a = pow(1. - vUv.x, 2.2) * smoothstep(.1, .95, vUv.y) * smoothstep(1., .97, vUv.y) * smoothstep(.25, .8, n);
  float edge = smoothstep(.86, .97, vUv.y) * smoothstep(1., .985, vUv.y) * pow(1. - vUv.x, 1.3);
  vec3 c = mix(uLight * .5, vec3(1., .36, .07), uHeat);
  gl_FragColor = vec4(c * (a * .3 + edge * .75) * uForce, 0.);
}`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
        premultipliedAlpha: true,
        blending: 5,
        blendSrc: 201,
        blendDst: 205,
      }),
    );
    this.streak.frustumCulled = false;
    this.streak.renderOrder = 11.5;
    over.add(this.streak);
  }
  readonly lit;

  throwing() {
    this.offer = 1;
  }
  // Something has met the blade.
  knock(amount: number) {
    this.jolt = Math.max(this.jolt, amount);
  }

  // Where the sword is at a moment of a cut.
  private during(cut: Cut, t: number): Pose {
    let t0 = 0,
      a = this.from;
    for (const [t1, b] of cuts[cut]) {
      if (t < t1) return between(a, b, smooth(t0, t1, t));
      [t0, a] = [t1, b];
    }
    return a;
  }
  // From a pose to the screen, with the same sums as the vertex shader.
  private put(p: Pose) {
    const { size, across, aspect, x, y, turn } = this.place;
    return {
      x: x - ((rest[0] + (p[0] - rest[0]) * across) * size) / aspect,
      y: y + p[1] * size,
      turn: p[2] + turn,
      tip: p[3],
      size: p[4] * size,
    };
  }
  // A point of the blade on screen, from 0 at the guard to 1 at the tip.
  private spot(p: Pose, along: number): [number, number] {
    const at = this.put(p),
      u = mix(guard[0], point[0], along),
      v = mix(guard[1], point[1], along),
      qx = (u - 0.5) * (2 / 3) * at.size,
      qy = (0.75 - v) * at.size,
      w = 1 + (qy * Math.sin(at.tip)) / lens,
      y = qy * Math.cos(at.tip),
      c = Math.cos(at.turn),
      s = Math.sin(at.turn);
    return [at.x + (qx * c - y * s) / this.place.aspect / w, at.y + (qx * s + y * c) / w];
  }
  edge(along: number) {
    return this.spot(this.pose, along);
  }

  update(
    dt: number,
    time: number,
    aspect: number,
    s: {
      turnX: number;
      turnY: number;
      phase: number;
      walk: number;
      bob: number;
      swim: boolean;
      climb: boolean;
      level: number;
      magic: number;
      swing: Swing;
      hidden: boolean;
    },
  ) {
    this.raised = ease(this.raised, s.hidden ? 0 : 1, s.hidden ? 9 : 3.4, dt);
    this.swayX = ease(this.swayX, clamp(s.turnX * 0.55, -0.12, 0.12), 9, dt);
    this.swayY = ease(this.swayY, clamp(s.turnY * 0.5, -0.09, 0.09), 9, dt);
    this.offer = ease(this.offer, 0, 4.5, dt);
    this.jolt = ease(this.jolt, 0, 11, dt);
    const { swing } = s;
    this.up = ease(this.up, swing.guard ? 1 : 0, swing.guard ? 30 : 12, dt);
    if (swing.cut && (swing.cut !== this.cut || swing.t < this.last)) this.from = [...this.pose];
    this.cut = swing.cut;
    this.last = swing.t;
    if (swing.cut) {
      this.pose = this.during(swing.cut, swing.t);
      if (swing.charge > 0) {
        // Held back, it trembles.
        const held = between(this.pose, drawnBack, smooth(0, 1, swing.charge));
        held[0] += Math.sin(time * 47) * 0.004 * swing.charge;
        held[1] += Math.sin(time * 39) * 0.005 * swing.charge;
        this.pose = held;
      }
    } else {
      const to = between(rest, guarding, this.up);
      this.pose = this.pose.map((v, i) => ease(v, to[i], swing.guard ? 34 : 13, dt)) as Pose;
    }
    const a = s.phase * Math.PI * 2,
      stepX = Math.sin(a) * 0.02 * s.walk,
      stepY = Math.abs(Math.cos(a)) * -0.03 * s.walk;
    const breath = Math.sin(time * 1.25) * 0.007,
      down = (1 - this.raised) * 1.5 + (s.climb ? 0.34 : 0) + (s.swim ? 0.12 : 0);
    // Tall phone screens hold the arms smaller and closer to the corners.
    const wide = smooth(0.42, 1.35, aspect),
      size = mix(0.72, 1.62, wide),
      tuck = (1 - wide) * 0.2;
    const t = this.torch.material.uniforms,
      w = this.sword.material.uniforms;
    const reach = this.offer * 0.13;
    const tx = -1 - tuck + (0.262 * size) / aspect + this.swayX * 0.8 + stepX - reach * 0.1,
      ty = -1 + 0.24 * size + stepY + breath + this.swayY + s.bob * 0.25 - down + reach - this.up * 0.12 - swing.step * 0.16 - swing.charge * 0.05;
    t.uAt.value.set(tx, ty, size, 2 / 3);
    t.uTurn.value = -0.03 - this.swayX * 0.5 + stepX * 1.4 - this.offer * 0.1;
    // Everything that sways the hand moves whatever pose the sword is in.
    this.place = {
      x: 1 + tuck + this.swayX * 0.65 - stepX + this.jolt * 0.07,
      y: -1 - stepY * 0.7 + breath * 0.7 + this.swayY + s.bob * 0.3 - down - swing.step * 0.2 + this.jolt * 0.05,
      size,
      across: Math.min(1, (2 * aspect) / size / 2.2),
      aspect,
      turn: -this.swayX * 0.5 - stepX - this.jolt * 0.2,
    };
    const hand = this.put(this.pose),
      sx = hand.x,
      sy = hand.y;
    w.uAt.value.set(sx, sy, hand.size, 2 / 3);
    w.uTurn.value = hand.turn;
    w.uTip.value = hand.tip;
    w.uHeat.value = ease(w.uHeat.value, swing.heat, swing.heat > w.uHeat.value ? 30 : 7, dt);
    this.trail(swing, w.uHeat.value);
    for (const u of [t, w, this.flame.material.uniforms]) u.uAspect.value = aspect;

    // The wick sits at (607, 184) in a 1024 by 1536 picture.
    const c = Math.cos(t.uTurn.value),
      n = Math.sin(t.uTurn.value),
      qx = (607 / 1024 - 0.42) * (2 / 3) * size,
      qy = (0.72 - 232 / 1536) * size;
    const hx = tx + (qx * c - qy * n) / aspect,
      hy = ty + qx * n + qy * c;
    this.headOnScreen.set(hx, hy);
    const f = this.flame.material.uniforms;
    f.uAt.value.set(hx, hy, size * 0.37 * (0.22 + 0.78 * s.level), 0.52);
    f.uLevel.value = s.level;
    f.uMagic.value = s.magic;
    f.uLean.value.x = ease(f.uLean.value.x, clamp(s.turnX * 7 + stepX * 4, -0.8, 0.8), 6, dt);
    // Both arms measure the fire from their own wrists.
    const torchFire = new Vector2(qx * c - qy * n, qx * n + qy * c + 0.09 * size);
    t.uFireAt = { value: torchFire };
    w.uFireAt = { value: new Vector2((hx - sx) * aspect, hy - sy + 0.09 * size) };
    this.torch.visible = this.sword.visible = this.raised > 0.02;
    this.flame.visible = this.raised > 0.02 && s.level > 0.02;
  }
  // The streak is worked out from the cut itself, so it is as smooth on a slow
  // machine as on a fast one.
  private trail(swing: Swing, heat: number) {
    const u = this.streak.material.uniforms,
      { cut, t } = swing;
    let far = 0;
    if (cut && !swing.charge) {
      const at = this.streak.geometry.attributes.position as BufferAttribute,
        gap = 0.075 / streaks;
      for (let i = 0; i < streaks; i++) {
        const p = this.during(cut, Math.max(0, t - i * gap)),
          a = this.spot(p, 0.12),
          b = this.spot(p, 1);
        at.setXYZ(i * 2, a[0], a[1], 0);
        at.setXYZ(i * 2 + 1, b[0], b[1], 0);
        if (i === streaks - 1) {
          const q = this.spot(this.pose, 1);
          far = Math.hypot((b[0] - q[0]) * this.place.aspect, b[1] - q[1]);
        }
      }
      at.needsUpdate = true;
    }
    // Only a fast blade leaves one, and only on its way through.
    u.uForce.value = cut ? smooth(0.5, 1.5, far) * smooth(moves[cut].lands + 0.2, moves[cut].lands + 0.08, t) * smooth(moves[cut].wind, moves[cut].wind + 0.05, t) : 0;
    u.uHeat.value = clamp(heat * 1.1);
    (u.uLight.value as Color)
      .copy(this.lit.uSky.value)
      .multiplyScalar(0.8)
      .add(this.lit.uKey.value)
      .add(streakFire.copy(this.lit.uFire.value).multiplyScalar(0.32));
    this.streak.visible = u.uForce.value > 0.01 && this.raised > 0.5;
  }
  dispose() {
    for (const m of [this.torch, this.sword, this.flame, this.streak]) {
      this.over.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
