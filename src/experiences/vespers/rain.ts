import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Uniform,
  Vector4,
  type Scene,
  type Texture,
} from "three";
import { randomSequence, tau } from "./forge";
import { Cue } from "./bindings";

// Each ribbon connects two samples of the same drop over an exposure.
// The drops travel in arena space so depth and foreshortening both apply.
const streaks = /* glsl */ `
  attribute vec4 seed;
  attribute vec2 corner;
  varying vec2 st;
  varying vec4 pigment;
  uniform float clock;
  uniform float fire;
  uniform float flash;
  uniform vec4 spray[10];
  uniform float density;
  void main(){
    vec3 pos;
    vec3 velocity;
    float flicker=.72+.28*sin(seed.z*182.46+clock*12.);
    float alpha=0.;
    float width;
    float shutter;
    vec3 col=mix(vec3(.6,.8,1.),vec3(1.,.51,.35),fire);
    if(seed.w<1.) {
      float t=clock*(1.16+seed.w*.67)+seed.z;
      float u=fract(t);
      float gust=sin(clock*2.2+seed.z*14.)*34.;
      velocity=vec3(236.+gust,-994.-seed.w*279.,74.);
      pos=vec3((seed.x-.5)*3120.,(1.-u)*822.,(seed.y-.5)*3120.);
      pos.xz+=velocity.xz*(u-.5);
      shutter=.010+.015*seed.w;
      alpha=(.066+seed.w*.104)*smoothstep(0.,.16,u)*smoothstep(0.,.054,1.-u)*density;
      width=.43+.23*seed.y;
      if(u>.93 && dot(pos.xz,pos.xz)<1030000.){
        float b=(u-.93)/.07;
        pos.y=21.*b*(1.-b)+1.;
        velocity=vec3(163.*cos(seed.x*621.),(1.-b*2.)*384.,137.*sin(seed.y*141.));
        shutter=.014;
        width=.67;
        alpha=.45*(1.-b);
      }
    } else {
      int i=int(seed.w)-1;
      vec4 ring=spray[i];
      float age=ring.z-seed.x*.061;
      float a=seed.y*6.283185;
      float speed=ring.w*(.46+.69*seed.z);
      velocity=vec3(cos(a)*speed,speed*(.39+seed.x*.98),sin(a)*speed);
      pos=vec3(ring.x,1.,ring.y)+velocity*(age+.022);
      pos.y-=490.*age*age;
      velocity.y-=980.*age;
      width=.48+seed.z*.69;
      shutter=.027;
      alpha=age<0.||pos.y<.4||ring.z>1. ? 0. : .68*min(1.,pos.y*.16);
      col+=.19;
    }
    vec4 head=viewMatrix*vec4(pos,1.);
    vec3 motion=mat3(viewMatrix)*velocity;
    vec2 transverse=normalize(vec2(-motion.y,motion.x)+.00001);
    alpha*=smoothstep(82.,250.,-head.z)*(1.-smoothstep(933.,2030.,-head.z));
    head.xyz+=motion*shutter*corner.y;
    head.xy+=transverse*corner.x*max(width,-head.z*.00104);
    gl_Position=projectionMatrix*head;
    st=corner;
    pigment=vec4(col*(1.+flash),alpha*flicker);
  }
`;
const streakColor = /* glsl */ `
  varying vec2 st;
  varying vec4 pigment;
  void main(){
    float light=(1.-abs(st.x))*(1.-st.y*st.y);
    gl_FragColor=vec4(pigment.rgb,pigment.a*light);
  }
`;

// Banks of driven spray skim the windward rim, with brighter plumes in
// front of each of the braziers.
const vaporVertex = /* glsl */ `
  uniform float clock;
  attribute vec2 corner;
  attribute vec4 seed;
  varying vec2 local;
  varying vec3 here;
  varying float amount;
  void main() {
    float age=fract(clock*(.104+.057*seed.z)+seed.w);
    float a=seed.x*6.283185;
    float radius=586.+seed.y*486.;
    vec3 p=vec3(cos(a)*radius,7.+age*32.,sin(a)*radius);
    p.xz+=vec2(344.,45.)*(age-.5);
    vec3 across=vec3(viewMatrix[0].x,0.,viewMatrix[2].x);
    p+=across*corner.x*(155.+seed.z*218.);
    p.y+=corner.y*(52.+68.*seed.y);
    here=p;
    local=corner;
    amount=sin(age*3.1415926)*smoothstep(210.,711.,length(p-cameraPosition));
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }
`;
const vaporColor = /* glsl */ `
  uniform sampler2D eddies;
  uniform float clock;
  uniform float fire;
  uniform float flash;
  varying vec2 local;
  varying vec3 here;
  varying float amount;
  void main(){
    vec2 u=vec2(here.x*.003+here.z*.0021,here.y*.007)-clock*vec2(.154,.038);
    float v=texture2D(eddies,u).r*.72+texture2D(eddies,u*3.61+clock*.071).r*.28;
    float edge=max(0.,1.-dot(local,local));
    float a=amount*smoothstep(.32,.67,v)*edge*edge;
    float firelight=pow(.5-.5*cos(12.*atan(here.x,here.z)),9.)*smoothstep(731.,1014.,length(here.xz));
    vec3 color=mix(vec3(.138,.228,.29),vec3(.36,.107,.055),fire);
    color=mix(color,vec3(.83,.216,.043),firelight);
    gl_FragColor=vec4(color*(1.+flash),a*.32*smoothstep(-5.,22.,here.y));
  }
`;

function quads(n: number, mist: boolean) {
  const field = new BufferGeometry();
  const seeds = [],
    uv = [],
    indices = [];
  const random = randomSequence(mist ? 92811 : 834553);
  for (let i = 0; i < n; i++) {
    const a = random(),
      b = random(),
      c = random(),
      d = mist || i < 5000 ? random() : 1 + ((i - 5000) % 10);
    const j = 4 * i;
    uv.push(-1, -1, 1, -1, 1, 1, -1, 1);
    for (let k = 0; k < 4; k++) seeds.push(a, b, c, d);
    indices.push(j, j + 1, j + 2, j, j + 2, j + 3);
  }
  field.setAttribute("seed", new Float32BufferAttribute(seeds, 4));
  field.setAttribute("corner", new Float32BufferAttribute(uv, 2));
  field.setIndex(indices);
  return field;
}

export class Rain {
  private readonly fire = new Uniform(0);
  private readonly flash = new Uniform(0);
  private readonly clock = new Uniform(0);
  private readonly density = new Uniform(1);
  private readonly falls = Array.from({ length: 10 }, () => new Vector4(0, 0, 2, 0));
  private next = 0;
  constructor(scene: Scene, noise: Texture) {
    const mist = quads(62, true),
      drops = quads(5860, false);
    const materials = [
      new ShaderMaterial({
        uniforms: { clock: this.clock, fire: this.fire, flash: this.flash, eddies: new Uniform(noise) },
        vertexShader: vaporVertex,
        fragmentShader: vaporColor,
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
      }),
      new ShaderMaterial({
        uniforms: {
          clock: this.clock,
          fire: this.fire,
          flash: this.flash,
          density: this.density,
          spray: new Uniform(this.falls),
        },
        vertexShader: streaks,
        fragmentShader: streakColor,
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    ];
    for (const [index, material] of materials.entries()) {
      material.forceSinglePass = true;
      const batch = new Mesh(index ? drops : mist, material);
      batch.frustumCulled = false;
      batch.renderOrder = index ? 8 : 5;
      // Rain falls below the reflection buffer's resolution.
      batch.layers.set(1);
      scene.add(batch);
    }
  }
  reset() {
    for (const splash of this.falls) splash.z = 2;
  }
  disturb(event: number, x: number, z: number, amount: number) {
    const force =
      event === Cue.slam
        ? 367 * amount
        : event === Cue.dodge || event === Cue.land
          ? 199
          : event === Cue.step
            ? 66 + amount * 85
            : event === Cue.spear
              ? 268
              : event === Cue.wave
                ? 442
                : 0;
    if (!force) return;
    const count = force > 300 ? 3 : force > 228 ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count;
      const d = i ? 35 : 0;
      this.falls[this.next++ % 10].set(x + Math.cos(a) * d, z + Math.sin(a) * d, 0, force * (1 - 0.21 * i));
    }
  }
  update(t: number, dt: number, blaze: number, discharge: number, steady: boolean) {
    this.fire.value = blaze;
    this.flash.value = discharge;
    this.clock.value = t;
    this.density.value = steady ? 0.44 : 1;
    for (const splash of this.falls) splash.z = Math.min(2, splash.z + dt);
  }
}
