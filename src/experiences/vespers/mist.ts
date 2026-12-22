import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Uniform,
  Vector3,
  type Scene,
  type Texture,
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
  uniform sampler2D field;
  void main(){
    vec2 uv=vec2(height.x*.00051,at.y*.00102)-vec2(.023,.009)*t;
    float v=texture2D(field,uv).r*.76+texture2D(field,uv*2.12+t*.054).r*.24;
    v=smoothstep(.23,.68,v);
    float high=height.y;
    float d=distance(at,cameraPosition);
    float a=(1.-smoothstep(0.,.59+v*.49,high))*smoothstep(118.,853.,d);
    vec3 tint=mix(vec3(.064,.126,.158),vec3(.192,.062,.039),red);
    float fire=smoothstep(.17,.88,dot(normalize(at.xz),normalize(vec2(-.48,-1.))));
    tint+=fire*mix(vec3(.046,.095,.12),vec3(.25,.071,.03),red)*(.65+v*.52);
    gl_FragColor=vec4(tint,a*(.18+.63*v)*(.34+.56*smoothstep(1100.,2090.,length(at.xz))));
  }
`;

// A set of nested, wind-sheared banks of smoke below and above the plaza.
// Being in the scene, they occlude the bases of the distant buildings.
export class Mist {
  private readonly time = new Uniform(0);
  private readonly red = new Uniform(0);
  constructor(scene: Scene, field: Texture) {
    const material = new ShaderMaterial({
      uniforms: { t: this.time, red: this.red, field: new Uniform(field) },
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
      if (i > 0) cloud.layers.set(1);
      scene.add(cloud);
    }
  }
  update(t: number, blaze: number) {
    this.time.value = t;
    this.red.value = blaze;
  }
}
