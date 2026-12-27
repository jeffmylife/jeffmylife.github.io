import { Uniform, Vector3, Vector4 } from "three";
import { Forge, gilding, gold, tau, type P, type Pigment } from "../vespers/forge";
import { choir, lights, greatLantern } from "./places";
import { mirrorLayer } from "./lighting";
import { cards } from "./weather";
import { Workshop, brass, front, pale, pi, place, rock, show, slate, trim } from "./workshop";
import type { Vigil } from "./vigil";
import type { Whale } from "./whale";

const iron: Pigment = [0x3d3a3a, 0.72, 0.36];
const pearl: Pigment = [0xcfd6e4, 0.42, 0.34, 0.12];

// A low font holding a star just above the water of its bowl.
function font() {
  const f = new Forge();
  f.shell(
    [
      [-0.05, 0.72, 0.72],
      [0.1, 0.73, 0.73],
      [0.17, 0.52, 0.52],
      [0.28, 0.24, 0.24],
      [0.62, 0.17, 0.17],
      [0.74, 0.27, 0.27],
      [0.92, 0.56, 0.56],
      [1, 0.62, 0.62],
      [1.03, 0.59, 0.59],
      [0.95, 0.5, 0.5],
      [0.9, 0.01, 0.01],
    ],
    pale,
    36,
    12,
    0.05,
  );
  f.band(1.01, 0.62, 0.62, 0.05, gold, 0, 0, 36);
  f.band(0.13, 0.735, 0.735, 0.035, brass, 0, 0, 36);
  for (let i = 0; i < 12; i++) {
    const t = (tau * i) / 12,
      p = (r: number, y: number): P => [Math.sin(t) * r, y, Math.cos(t) * r];
    f.tube([p(0.21, 0.66), p(0.4, 0.8), p(0.61, 0.96)], [0.012, 0.024, 0.01], trim, 5, 6);
  }
  return f;
}

// The road lamp has a shepherd's crook and an open cage for its star.
function crook() {
  const f = new Forge();
  f.shell(
    [
      [-0.03, 0.42, 0.42],
      [0.18, 0.4, 0.4],
      [0.24, 0.24, 0.24],
      [0.46, 0.13, 0.13],
    ],
    rock,
    16,
  );
  f.band(0.2, 0.4, 0.4, 0.05, brass);
  f.tube(
    [
      [0, 0.3, 0],
      [0.02, 1.5, 0],
      [-0.04, 2.6, 0],
      [0.03, 3.12, 0],
      [0.35, 3.42, 0],
      [0.66, 3.25, 0],
      [0.7, 2.98, 0],
    ],
    [0.062, 0.046, 0.041, 0.038, 0.033, 0.026, 0.016],
    iron,
    9,
    34,
  );
  // A vine climbs the post and opens into leaves at the crook.
  const vine = Array.from({ length: 34 }, (_, i): P => {
    const t = i / 33,
      a = t * 21;
    return [0.066 * Math.cos(a), 0.44 + t * 2.62, 0.066 * Math.sin(a)];
  });
  f.tube(vine, [0.016, 0.02, 0.014, 0.006], trim, 5, 150);
  for (let i = 3; i < 33; i += 2) {
    const [x, y, z] = vine[i],
      k = 1.9 + 0.5 * Math.sin(i * 2.4);
    f.oval([x * k, y + 0.05, z * k], [0.055, 0.02, 0.034], trim, [0.5 * Math.sin(i), i * 1.3, 0.6], 7);
  }
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6,
      p = (r: number, y: number): P => [0.7 + r * Math.sin(a), y, r * Math.cos(a)];
    f.tube(
      [p(0.02, 3), p(0.2, 2.88), p(0.235, 2.62), p(0.13, 2.4)],
      [0.01, 0.014, 0.012, 0.008],
      iron,
      5,
      10,
    );
  }
  f.ring([0.7, 2.4, 0], 0.13, 0.016, trim, undefined, 24);
  for (const y of [0.62, 1.5, 2.42]) f.band(y, 0.074, 0.074, 0.05, gold, 0, 0, 12);
  return f;
}

// Six nested brass rings hang above the altar, all turning about one star.
class Orrery {
  private readonly rings: {
    mesh: ReturnType<Forge["mesh"]>;
    speed: number;
    axis: Vector3;
  }[] = [];
  constructor(w: Workshop) {
    const { x, y, z } = lights[greatLantern];
    for (let i = 0; i < 6; i++) {
      const r = 1.35 + i * 0.52,
        f = new Forge(),
        thick = 0.034 + 0.009 * i;
      f.ring([0, 0, 0], r, thick, i % 2 ? gold : gilding, front, 128);
      f.ring([0, 0.055 + thick, 0], r, thick * 0.4, trim, front, 128);
      const beads = 12 + i * 4;
      for (let j = 0; j < beads; j++) {
        const a = (tau * j) / beads;
        f.oval(
          [Math.sin(a) * r, 0, Math.cos(a) * r],
          [thick * 1.9, thick * 1.9, thick * 1.9],
          j % 4 ? brass : pearl,
          undefined,
          7,
        );
      }
      // A wandering world on each ring, with its own small moon.
      const s = 0.11 + 0.045 * ((i * 5) % 4);
      f.oval(
        [r, 0, 0],
        [s, s, s],
        [[0x9cc4e8, 0xe9d3a0, 0xd9a48c, 0x8fb7a6, 0xc7bde6, 0xf0e8d8][i], 0.2, 0.4, 0.32],
        undefined,
        18,
      );
      f.ring([r, 0, 0], s * 1.65, 0.012, gilding, [1.2, 0.3, 0], 32);
      const mesh = place(f.mesh(w.stone, false), x, y, z);
      w.scene.add(show(mesh, false, true));
      const tilt = new Vector3(Math.sin(i * 2.1), 0.75 + 0.3 * Math.cos(i), Math.cos(i * 2.1)).normalize();
      this.rings.push({
        mesh,
        speed: (i % 2 ? -1 : 1) * (0.42 - i * 0.045),
        axis: tilt,
      });
      mesh.quaternion.setFromAxisAngle(tilt, i * 1.7);
    }
    const mount = new Forge();
    for (const s of [-1, 1]) {
      mount.tube(
        [
          [s * 5.3, 0.6, -0.6],
          [s * 5.15, 4.2, -0.5],
          [s * 4.72, 8.1, -0.2],
          [s * 4.1, 8.23, 0],
        ],
        [0.2, 0.13, 0.1, 0.05],
        brass,
        9,
        20,
      );
      mount.oval([s * 5.3, 0.7, -0.6], [0.4, 0.22, 0.4], slate);
    }
    mount.ring([0, 8.2, 0], 4.22, 0.07, brass, undefined, 128);
    mount.ring([0, 8.2, 0], 4.42, 0.026, gold, undefined, 128);
    w.add(mount, x, choir, z, 0, true, false);
  }
  turn(dt: number, level: number, joy: number) {
    for (const { mesh, speed, axis } of this.rings)
      mesh.rotateOnWorldAxis(axis, dt * speed * (0.12 + 0.36 * joy + 2.1 * level));
  }
}

const starVertex = /*glsl*/ `
  attribute vec4 home;
  uniform float hour, lit[8];
  varying vec2 at;
  varying vec3 tone;
  varying float bright;
  void main(){
    int id=int(home.w+.5);
    float on=id<8?lit[id]:0.;
    vec3 p=home.xyz;
    p.y+=.055*sin(hour*1.1+home.w*2.);
    float ember=.33+.13*sin(hour*1.7+home.w*4.);
    float size=mix(1.25,id==5?15.:id==0?3.6:id==2||id==3?9.:5.4,on);
    bright=mix(ember,1.,on);
    tone=mix(vec3(.34,.62,1.1),vec3(1.25,.84,.42),on);
    if(id==5)size=max(size,3.4);
    vec4 eye=viewMatrix*vec4(p,1.);
    float d=length(eye.xyz);
    bright*=smoothstep(.35,2.2,d);
    eye.xyz*=max(.2,1.-.4/d);
    at=position.xy*2.;
    eye.xy+=position.xy*size;
    gl_Position=projectionMatrix*eye;
  }
`;
const starFragment = /*glsl*/ `
  varying vec2 at;
  varying vec3 tone;
  varying float bright;
  uniform float hour;
  void main(){
    float d=length(at);
    if(d>1.)discard;
    float a=atan(at.y,at.x);
    float core=exp(-d*d*620.)*4.2+exp(-d*30.)*1.25;
    float glow=exp(-d*7.5)*.19;
    vec2 q=abs(at);
    float cross_=exp(-min(q.x,q.y)*170.)*exp(-max(q.x,q.y)*7.5)*.85;
    float rays=pow(.5+.5*cos(a*9.+hour*.13),14.)*exp(-d*11.)*.35;
    vec3 c=tone*(glow+cross_+rays)+mix(tone,vec3(1.3,1.22,1.08),.72)*core;
    gl_FragColor=vec4(c*bright*(1.-smoothstep(.72,1.,d)),1.);
  }
`;

export class Lamps {
  private readonly orrery;
  // Head of the travelling star in xyz, its strength in w.
  private readonly comet = new Uniform(new Vector4(0, -100, 0, 0));
  private readonly trail: Vector3[] = Array.from({ length: 40 }, () => new Vector3(0, -100, 0));
  private readonly path = new Uniform(this.trail);
  private readonly guide = new Uniform(new Vector4(0, -100, 0, 0));
  private arrived = true;
  private readonly head = new Vector3();
  private readonly aim = new Vector3();

  constructor(w: Workshop) {
    this.orrery = new Orrery(w);
    const road = lights[0];
    w.add(crook(), road.x + 0.68, 0, road.z, pi, true);
    w.lighting.map.contact(road.x + 0.68, road.z, 0.95);
    for (const i of [1, 4]) {
      const { x, z, y } = lights[i];
      const base = y - 1.62;
      w.add(font(), x, base, z, 0, true);
      w.lighting.map.contact(x, z, 1.5);
    }
    const home = new Float32Array(lights.flatMap(({ x, y, z }, i) => [x, y + (i === 0 ? 0.36 : 0), z, i]));
    const stars = cards(lights.length, { home }, w.lighting.uniforms, starVertex, starFragment);
    stars.layers.enable(mirrorLayer);
    w.scene.add(stars);

    const order = Float32Array.from({ length: 40 * 5 }, (_, i) => i);
    const comet = cards(
      order.length,
      { order },
      { ...w.lighting.uniforms, comet: this.comet, path: this.path },
      /*glsl*/ `
      attribute float order;
      uniform vec4 comet;
      uniform vec3 path[40];
      uniform float hour;
      varying vec2 at;
      varying vec3 tone;
      void main(){
        int k=int(mod(order,40.));
        float strand=floor(order/40.), age=mod(order,40.)/40.;
        float h=fract(sin(order*78.23)*4358.5);
        vec3 p=path[k];
        vec3 drift=vec3(sin(order*2.4+hour*3.),cos(order*1.7+hour*2.1),sin(order*3.1-hour*2.));
        p+=drift*age*(strand<.5?.1:1.5);
        vec4 eye=viewMatrix*vec4(p,1.);
        float d=length(eye.xyz);
        float size=(strand<.5?mix(1.5,.35,age):mix(.32,.08,age))*(1.+d*.034);
        if(order<.5)size*=2.7;
        eye.xy+=position.xy*size;
        at=position.xy*2.;
        tone=mix(vec3(1.7,1.2,.66),vec3(.28,.5,1.1),age)*(1.-age)*comet.w*(strand<.5?.42:h*1.5);
        gl_Position=comet.w<.001?vec4(2.,2.,2.,1.):projectionMatrix*eye;
      }
    `,
      /*glsl*/ `
      varying vec2 at;varying vec3 tone;
      void main(){float d=dot(at,at);gl_FragColor=vec4(tone*(exp(-d*34.)*2.6+exp(-d*5.)*.4*(1.-min(1.,d))),1.);}
    `,
    );
    comet.layers.enable(mirrorLayer);
    w.scene.add(comet);

    const spark = Float32Array.from({ length: 9 }, (_, i) => i);
    const guide = cards(
      9,
      { spark },
      { ...w.lighting.uniforms, guide: this.guide },
      /*glsl*/ `
      attribute float spark;
      uniform vec4 guide;
      uniform float hour;
      varying vec2 at;
      varying float power;
      void main(){
        float t=hour*1.35-spark*.085;
        vec3 p=guide.xyz+vec3(.34*sin(t*1.7),.16*sin(t*2.3),.34*cos(t*1.3));
        vec4 eye=viewMatrix*vec4(p,1.);
        eye.xy+=position.xy*(spark<.5?.62:.16-.012*spark);
        at=position.xy*2.;
        power=guide.w*(spark<.5?1.:.5-.05*spark);
        gl_Position=guide.w<.002?vec4(2.,2.,2.,1.):projectionMatrix*eye;
      }
    `,
      /*glsl*/ `
      varying vec2 at;varying float power;
      void main(){float d=dot(at,at);
        gl_FragColor=vec4((vec3(1.5,1.32,1.)*exp(-d*150.)*3.+vec3(.5,.72,1.2)*exp(-d*9.)*.2*(1.-min(1.,d)))*power,1.);}
    `,
    );
    guide.layers.enable(mirrorLayer);
    w.scene.add(guide);
  }

  // The guide star waits a few paces ahead, never further than the lamp.
  lead(x: number, y: number, z: number, strength: number, dt: number) {
    const g = this.guide.value;
    if (g.y < -50) g.set(x, y, z, 0);
    const k = 1 - Math.exp(-dt * 1.35);
    g.x += (x - g.x) * k;
    g.y += (y - g.y) * k;
    g.z += (z - g.z) * k;
    g.w += (strength - g.w) * (1 - Math.exp(-dt * 1.9));
  }

  // Returns true on the frame the star reaches the whale.
  update(dt: number, vigil: Vigil, whale: Whale) {
    this.orrery.turn(dt, vigil.levels[greatLantern], vigil.joy);
    const start = 0.55,
      travel = 4.4;
    const t = (vigil.since - start) / travel;
    const c = this.comet.value;
    if (vigil.latest < 0 || t < 0 || t > 1.5) {
      c.w = 0;
      if (vigil.latest >= 0 && t < 0) {
        this.arrived = false;
        for (const p of this.trail) p.copy(vigil.origin);
      }
      return false;
    }
    const k = Math.min(1, t),
      e = k * k * (3 - 2 * k);
    this.aim.copy(whale.position).addScaledVector(whale.heading, 15);
    this.head.lerpVectors(vigil.origin, this.aim, e);
    this.head.y += Math.sin(k * Math.PI) * 9;
    this.head.x += Math.sin(k * 9) * (1 - k) * k * 7;
    this.head.z += Math.cos(k * 8) * (1 - k) * k * 7;
    for (let i = this.trail.length - 1; i > 0; i--)
      this.trail[i].lerp(this.trail[i - 1], 1 - Math.exp(-dt * 34));
    this.trail[0].copy(this.head);
    c.w = k < 1 ? Math.min(1, t * 9) : Math.max(0, 1 - (t - 1) * 2.4);
    if (k === 1 && !this.arrived) return (this.arrived = true);
    return false;
  }
}
