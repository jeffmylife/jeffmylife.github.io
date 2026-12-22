import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Uniform,
  Vector3,
  type Scene,
} from "three";
import { randomSequence, tau } from "./forge";

const vertexShader = `
  varying vec3 at;
  varying vec2 height;
  void main(){
    at=position;
    height=uv;
    gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
  }
`;
const fragmentShader = `
  varying vec3 at;
  varying vec2 height;
  uniform float t;
  uniform float red;
  float hash(vec2 p){
    vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float noise(vec2 p){
    vec2 cell=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(cell),hash(cell+vec2(1.,0.)),f.x),
      mix(hash(cell+vec2(0.,1.)),hash(cell+vec2(1.,1.)),f.x),f.y);
  }
  void main(){
    vec2 sampleAt=vec2(height.x*.003,at.y*.006)-vec2(.103,.026)*t;
    float v=noise(sampleAt)*.61;
    v+=noise(sampleAt*2.19+t*.041)*.26;
    v+=noise(sampleAt*5.33+t*.095)*.13;
    float high=height.y;
    float d=distance(at,cameraPosition);
    float a=(1.-smoothstep(0.,.59+v*.49,high))*smoothstep(118.,853.,d);
    vec3 tint=mix(vec3(.07,.091,.127),vec3(.27,.077,.032),red);
    float fire=smoothstep(.17,.88,dot(normalize(at.xz),normalize(vec2(-.48,-1.))));
    tint+=fire*vec3(.227,.099,.025)*(.65+v*.52);
    gl_FragColor=vec4(tint,a*(.25+.89*v)*(.4+.57*smoothstep(1100.,2090.,length(at.xz))));
  }
`;

// A set of nested, wind-sheared banks of smoke below and above the plaza.
// Being in the scene, they occlude the bases of the distant buildings.
export class Mist {
  private readonly time = new Uniform(0);
  private readonly red = new Uniform(0);
  constructor(scene: Scene) {
    const material = new ShaderMaterial({
      uniforms: { t: this.time, red: this.red },
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    material.forceSinglePass = true;
    const random = randomSequence(77029);
    for (const [i, r] of [2234, 1601, 1130, 792].entries()) {
      const xyz: number[] = [],
        uv: number[] = [],
        indices: number[] = [];
      const pos = new Vector3();
      for (let j = 0; j <= 100; j++) {
        const t = (j * tau) / 100;
        const low = i === 3 ? -10 : -237,
          high = [947, 675, 370, 76][i] * (0.62 + 0.54 * random());
        pos.set(r * Math.sin(t), low, r * Math.cos(t));
        xyz.push(pos.x, low, pos.z, pos.x * 0.96, high, pos.z * 0.96);
        uv.push(t * r, 0, t * r, 1);
        const n = j * 2;
        if (j) indices.push(n - 2, n - 1, n, n, n - 1, n + 1);
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
      g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
      g.setIndex(indices);
      const cloud = new Mesh(g, material);
      cloud.renderOrder = i + 1;
      scene.add(cloud);
    }
  }
  update(t: number, blaze: number) {
    this.time.value = t;
    this.red.value = blaze;
  }
}
