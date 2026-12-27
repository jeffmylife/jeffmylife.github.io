import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type Scene,
  type Texture,
} from "three";
import { everywhere } from "./build";
import { flameCode } from "./fire";
import { common } from "./glsl";
import { clamp, ease, mix, smooth } from "./noise";
import type { Uniforms } from "./surfaces";

// The player's own arms are photographs, lit live by the world around them.
const vertex =
  common +
  /* glsl */ `
uniform vec4 uAt;      // pivot on screen (clip space), height, width over height
uniform vec2 uPivot;   // pivot within the picture
uniform float uTurn; uniform float uAspect;
varying vec2 vUv; varying vec2 vAt;
void main() {
  vUv = uv;
  vec2 q = (vec2(uv.x, 1. - uv.y) - vec2(uPivot.x, 1. - uPivot.y)) * vec2(uAt.w, 1.) * uAt.z;
  float c = cos(uTurn), s = sin(uTurn);
  q = mat2(c, s, -s, c) * q;
  vAt = q;
  gl_Position = vec4(uAt.xy + q * vec2(1. / uAspect, 1.), 0., 1.);
}`;
const sheet = () => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(12), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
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
  private swing = 1;
  private offer = 0;
  private drawn = 0;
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
          uBlade: { value: 0 },
          uSide: { value: 0 },
        },
        vertexShader: vertex,
        fragmentShader:
          common +
          /* glsl */ `
uniform sampler2D tArm; uniform vec3 uSky, uKey, uKeyDir, uFire, uWisp, uWispDir; uniform vec2 uFireAt; uniform float uBlade, uSide, uTurn;
varying vec2 vUv; varying vec2 vAt;
void main() {
  vec4 c = texture2D(tArm, vUv);
  if (c.a < .01) discard;
  // The outline, blurred, tells which way each part curves away.
  vec2 e = vec2(.022, .015);
  float round_ = 0.;
  vec2 g = vec2(0.);
  for (float l = 3.; l < 6.; l++) {
    vec2 k = e * (l - 1.7);
    g += vec2(textureLod(tArm, vUv - vec2(k.x, 0.), l).a - textureLod(tArm, vUv + vec2(k.x, 0.), l).a, textureLod(tArm, vUv + vec2(0., k.y), l).a - textureLod(tArm, vUv - vec2(0., k.y), l).a);
  }
  vec2 px = vec2(1. / 1024., 1. / 1536.) * 2.;
  vec3 w = vec3(.3, .59, .11);
  vec2 fine = vec2(dot(textureLod(tArm, vUv - vec2(px.x, 0.), 1.).rgb - textureLod(tArm, vUv + vec2(px.x, 0.), 1.).rgb, w), dot(textureLod(tArm, vUv + vec2(0., px.y), 1.).rgb - textureLod(tArm, vUv - vec2(0., px.y), 1.).rgb, w));
  vec3 n = normalize(vec3(-g * .62 + fine * 2.6, .72));
  float steel = uSide * smoothstep(.1, .02, max(abs(c.r - c.g), abs(c.g - c.b))) * smoothstep(.6, .4, vUv.y);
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
  if (uBlade > .001) {
    // Fire drawn onto the steel licks upwards along both edges.
    float blade = steel * smoothstep(.58, .5, vUv.y);
    float t = uTime * .9;
    float f = texture2D(tNoise, vec2(vUv.x * 1.6, vUv.y * .7 + t * .5)).g;
    float front = smoothstep(.0, .12, vUv.y - (.58 - uBlade * .72));
    col += mix(vec3(1., .55, .14), vec3(.2, .9, .62), smoothstep(.35, .65, f)) * blade * front * smoothstep(.4, .8, f) * 2.6;
  }
  gl_FragColor = vec4(col, c.a);
}`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new Mesh(sheet(), m);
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
  }
  readonly lit;

  strike() {
    if (this.swing >= 0.62) this.swing = 0;
  }
  get striking() {
    return this.swing < 1;
  }
  throwing() {
    this.offer = 1;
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
      blade: number;
      hidden: boolean;
    },
  ) {
    this.raised = ease(this.raised, s.hidden ? 0 : 1, s.hidden ? 9 : 3.4, dt);
    this.swayX = ease(this.swayX, clamp(s.turnX * 0.55, -0.12, 0.12), 9, dt);
    this.swayY = ease(this.swayY, clamp(s.turnY * 0.5, -0.09, 0.09), 9, dt);
    this.offer = ease(this.offer, 0, 4.5, dt);
    this.swing = Math.min(1, this.swing + dt / 0.55);
    this.drawn = ease(this.drawn, s.blade, 5, dt);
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
      ty = -1 + 0.24 * size + stepY + breath + this.swayY + s.bob * 0.25 - down + reach;
    t.uAt.value.set(tx, ty, size, 2 / 3);
    t.uTurn.value = -0.03 - this.swayX * 0.5 + stepX * 1.4 - this.offer * 0.1;
    // A cut runs from the right shoulder down across to the left.
    const k = this.swing,
      wind = smooth(0, 0.2, k) * smooth(0.5, 0.2, k),
      cut = smooth(0.18, 0.48, k) * smooth(1, 0.62, k);
    const sx =
        1 +
        tuck -
        (0.29 * size) / aspect +
        this.swayX * 0.65 -
        stepX +
        wind * 0.12 -
        cut * (0.5 + 0.35 / aspect),
      sy =
        -1 +
        0.13 * size -
        stepY * 0.7 +
        breath * 0.7 +
        this.swayY -
        0.05 +
        s.bob * 0.3 -
        down +
        wind * 0.16 -
        cut * 0.06;
    w.uAt.value.set(sx, sy, size * 0.98, 2 / 3);
    w.uTurn.value = -0.06 - this.swayX * 0.5 - stepX - wind * 0.32 + cut * 1.35;
    w.uBlade.value = this.drawn;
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
  dispose() {
    for (const m of [this.torch, this.sword, this.flame]) {
      this.over.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
