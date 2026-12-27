import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  type IUniform,
} from "three";
import { randomSequence, tau } from "../vespers/forge";
import { mirrorLayer } from "./lighting";

import type { Workshop } from "./workshop";

export function cards(
  count: number,
  attributes: Record<string, Float32Array>,
  uniforms: Record<string, IUniform>,
  vertexShader: string,
  fragmentShader: string,
) {
  const quad = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  for (const [name, data] of Object.entries(attributes)) {
    geo.setAttribute(name, new InstancedBufferAttribute(data, data.length / count));
  }
  geo.instanceCount = count;
  const mat = new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    depthWrite: false,
    transparent: true,
    blending: AdditiveBlending,
  });
  const obj = new Mesh(geo, mat);
  obj.frustumCulled = false;
  obj.renderOrder = 12;
  return obj;
}

// One draw for all the fire basins. The two frequencies convect at
// different speeds so the outer amber envelope peels off the white core.
function torches(w: Workshop) {
  const lights = w.lamps;
  const origin = new Float32Array(lights.length * 4),
    kind = new Float32Array(lights.length);
  lights.forEach(({ x, y, z, scale, tone }, i) => {
    origin.set([x, y, z, scale], i * 4);
    kind[i] = tone;
  });
  const fire = cards(
    lights.length,
    { origin, kind },
    w.lighting.uniforms,
    /*glsl*/ `
    attribute vec4 origin;
    attribute float kind;
    varying vec2 loc;
    varying float phase, fade, type;
    void main(){
      vec4 eye=viewMatrix*vec4(origin.xyz,1.);
      float d=length(eye.xyz);
      float size=origin.w;
      fade=1.-smoothstep(31.,99.,d);
      phase=dot(origin.xyz,vec3(1.13,.33,.93));
      type=kind;
      loc=position.xy*3.8+vec2(0.,.32);
      eye.xy+=loc*size;
      gl_Position=projectionMatrix*eye;
    }
  `,
    /*glsl*/ `
    varying vec2 loc;
    varying float phase, fade, type;
    uniform float hour;
    uniform sampler2D noise;
    void main(){
      float t=hour*.78+phase;
      vec2 p=loc*vec2(1.06,1.36+.18*sin(phase));
      p.x+=.089*sin(phase+hour*3.)*p.y;
      float y=max(0.,p.y);
      p.x-=.11*y*y+.074*sin(6.4*t-5.9*y)*y;
      float r=length(p-vec2(0.,.21));
      float halo=.178*exp(-r*3.03)+.023*exp(-r*1.78);
      vec3 color=vec3(1.,.251,.043)*halo;
      if(r<1.45&&p.y>-.17){
        vec2 uv=p*vec2(.38,.27)+vec2(phase,-t*.63);
        float v=texture2D(noise,uv).r;
        float small=texture2D(noise,uv*2.63+vec2(.48,t*.32)).r;
        float warp=(small-.5)*.53+(v-.5)*.91;
        float billow=abs(p.x+warp*(.21+y*.46));
        float h=1.-y*(.921+.093*sin(t*6.+phase))+.24*sin(25.*p.x-3.1*y+t*3.)*y;
        float tongue=h-billow*2.65+warp*(1.07+1.28*y);
        float burn=smoothstep(-.082,.035,p.y);
        float mantle=smoothstep(-.23,.16,tongue);
        vec3 c=mix(vec3(1.13,.083,.007),vec3(3.8,.98,.078),smoothstep(.1,.59,tongue));
        c+=vec3(3.52,3.93,1.57)*smoothstep(.54,1.0,tongue);
        color+=mantle*c*burn;
      }
      color*=.94+.06*sin(8.*t+phase);
      color=mix(color,color.bgr*vec3(.73,1.,1.27),type);
      gl_FragColor=vec4(color*fade,1.);
    }
  `,
  );
  fire.layers.enable(mirrorLayer);
  w.scene.add(fire);
}

// Stable world-space noise and wrapped shafts keep the rain from swimming
// with the camera when the trackpad changes direction.
function rainfall(w: Workshop) {
  const random = randomSequence(16367);
  const seed = new Float32Array(4 * 1610);
  for (let i = 0; i < seed.length; i++) seed[i] = random();
  const drops = cards(
    seed.length / 4,
    { seed },
    w.lighting.uniforms,
    /*glsl*/ `
    attribute vec4 seed;
    uniform float hour, indoors, joy, dawn;
    uniform vec3 mood;
    uniform sampler2D irradiance;
    varying vec2 v;
    varying vec3 tint;
    void main(){
      vec3 volume=vec3(29.,17.,29.);
      float v0=seed.w+.685;
      vec3 wind=vec3(1.36+.24*sin(hour*.75+seed.x*4.),-9.44,.74);
      vec3 home=seed.xyz*volume+vec3(1.61,-9.44,.74)*hour*v0;
      vec3 p=mod(home-cameraPosition+.5*volume,volume)-.5*volume;
      p.x+=.18*sin(hour*.69+seed.y*6.);
      vec3 world=p+cameraPosition;
      float radius=length(p);
      float fade=smoothstep(.75,3.,radius)*(1.-smoothstep(8.,14.,radius));
      float splash=smoothstep(-2.,.16,world.y);
      float lamp=texture2D(irradiance,(world.xz+vec2(64.,70.))/128.).r;
      float roof=smoothstep(24.,26.,-world.z)*(1.-smoothstep(10.,12.,abs(world.x)));
      float visible=fade*splash*(1.-roof)*(1.-indoors*.96)*(1.-mood.y)*(1.-joy)*(1.-dawn)*.8;
      tint=(vec3(.053,.101,.158)+vec3(.4,.12,.024)*lamp)*(visible*seed.w);
      vec4 eye=viewMatrix*vec4(world+.026*v0*wind*position.y,1.);
      eye.x+=position.x*(.0052+.00072*radius);
      v=uv;
      gl_Position=projectionMatrix*eye;
    }
  `,
    /*glsl*/ `
    varying vec2 v;varying vec3 tint;
    void main(){
      float shape=(1.-abs(2.*v.x-1.))*sin(v.y*3.14159265);
      gl_FragColor=vec4(tint*shape,1.);
    }
  `,
  );
  w.scene.add(drops);
}

function motes(w: Workshop) {
  const random = randomSequence(144012);
  const homes: number[] = [],
    styles: number[] = [];
  function colony(x: number, y: number, z: number, r: number, h: number, n: number, kind: number) {
    for (let j = 0; j < n; j++) {
      const a = tau * random(),
        dist = r * Math.sqrt(random());
      homes.push(x + dist * Math.cos(a), y, z + dist * Math.sin(a), h);
      styles.push(random(), random(), random(), kind);
    }
  }
  for (const f of w.lamps) colony(f.x, f.y, f.z, 0.38 * f.scale, 1.65 * f.scale, Math.round(8 * f.scale), 0);
  colony(-35, -0.83, -11, 11.7, 7.46, 485, 1);
  colony(35, 1.64, -11, 14.4, 11.23, 850, 2);
  colony(0, 3.32, -56.9, 7.66, 13.4, 520, 3);
  colony(0, 3.2, -39, 9, 9.2, 320, 3);
  colony(35, 3.24, -40, 8.25, 9, 146, 3);
  colony(-35, 3.24, -40, 8.25, 6, 123, 3);
  const dots = cards(
    homes.length / 4,
    { home: new Float32Array(homes), seed: new Float32Array(styles) },
    w.lighting.uniforms,
    /*glsl*/ `
    attribute vec4 home,seed;
    uniform float hour;
    varying vec2 v;
    varying vec3 glow;
    void main(){
      float t=hour;
      float phase=seed.x*37.;
      float u=fract(seed.x+t*(.47+1.29*seed.z)/home.w);
      vec3 p=home.xyz;
      p.y+=u*home.w;
      float r=seed.w==0.?.23:1.;
      p.x+=r*(sin(phase+t*1.39)*.66+u*u*2.5);
      p.z+=r*.89*sin(t*.78+seed.z*35.+phase);
      vec3 c=vec3(2.93,.58,.08);
      float pulse=.56+.44*sin(phase+t*4.4);
      float radius=.012+.021*seed.y;
      if(seed.w==1.){
        c=mix(vec3(.23,2.39,4.25),vec3(4.42,2.78,.96),step(.58,seed.z));
        p.y=home.y+home.w*(seed.x*seed.x*.86+.079)+.35*sin(phase+t*1.11);
        p.x+=.64*sin(phase+t*.74);
        pulse=.54+.41*sin(phase+t*2.7);
        radius*=1.67;
        u=.54;
      }else if(seed.w==2.){
        c=mix(vec3(3.6,2.3,.7),vec3(1.7,2.7,1.3),step(.7,seed.z));
        p.x+=2.2*u;
      }else if(seed.w==3.){
        c=mix(vec3(1.44,1.93,3.24),vec3(3.32,1.35,.32),seed.z);
        pulse*=.65;
      }
      vec4 eye=viewMatrix*vec4(p,1.);
      float d=length(eye.xyz);
      float k=smoothstep(.24,1.89,d)*(1.-smoothstep(16.,52.,d));
      glow=c*k*pulse*smoothstep(.0,.19,u)*(1.-smoothstep(.56,1.,u));
      eye.xy+=position.xy*max(radius*4.,d*.004)*step(.0001,k);
      v=2.*uv-1.;
      gl_Position=projectionMatrix*eye;
    }
  `,
    /*glsl*/ `
    varying vec2 v; varying vec3 glow;
    void main(){float d=dot(v,v);float k=exp(-d*47.)+.129*exp(-d*4.);
      gl_FragColor=vec4(glow*k,1.);}
  `,
  );
  dots.layers.enable(mirrorLayer);
  w.scene.add(dots);
}

export function weather(w: Workshop) {
  torches(w);
  motes(w);
  rainfall(w);
}
