import {
  BackSide,
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  Mesh,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  Uniform,
  type Scene,
  type Texture,
} from "three";
import { tau } from "./forge";

// The panorama and the specular probe have different dynamic ranges. On
// steel we need the sky to reflect like a luminous slit between black
// masonry, including individual windows brighter than display white.
export function vaultedLight() {
  const w = 384,
    h = 192;
  const data = new Uint16Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const t = ((j + 0.5) / h - 0.5) * Math.PI;
    const y = Math.sin(t);
    const c = Math.cos(t);
    for (let i = 0; i < w; i++) {
      const offset = (j * w + i) * 4;
      const a = ((i + 0.5) / w - 0.5) * tau;
      const x = c * Math.cos(a),
        z = c * Math.sin(a);
      const overhead = Math.max(0, y) ** 1.7;
      const cut = Math.max(0, 1 - Math.abs(x * 0.79 + z * 0.43 - 0.1) * 4.8);
      const window = Math.max(0, Math.cos(a * 23 + 0.7)) ** 6;
      const ray = Math.max(0, 0.25 * x + 0.44 * y - 0.862 * z) ** 90;
      const gaps = Math.max(0, 1 - Math.abs(y - 0.26) * 4);
      const hot = Math.max(0, Math.cos(12 * a + 1.2)) ** 12 * Math.max(0, 1 - Math.abs(y - 0.019) * 9);
      const sky = 0.037 + overhead * (0.13 + 1.6 * cut) + gaps * (0.16 + 1.42 * window);
      data[offset] = DataUtils.toHalfFloat(sky * 0.67 + hot * 5.4 + ray * 12);
      data[offset + 1] = DataUtils.toHalfFloat(sky * 0.87 + hot * 1.6 + ray * 14);
      data[offset + 2] = DataUtils.toHalfFloat(sky * 1.08 + hot * 0.34 + ray * 17);
      data[offset + 3] = 0x3c00;
    }
  }
  const probe = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  probe.mapping = EquirectangularReflectionMapping;
  probe.needsUpdate = true;
  return probe;
}

const skyVertex = /* glsl */ `
  varying vec3 ray;
  void main() {
    ray = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * ray,1.);
    gl_Position = p.xyww;
  }
`;

const skyFragment = /* glsl */ `
  varying vec3 ray;
  uniform sampler2D north;
  uniform sampler2D south;
  uniform float blaze;
  uniform float discharge;
  uniform float clock;
  void main() {
    vec3 dir=normalize(ray);
    // Each picture covers a little more than half the horizon. Use
    // unwrapped derivatives at the join so no vertical mip seam appears.
    float a=atan(dir.x,-dir.z)+.38;
    a-=6.2831853*floor((a+3.14159265)*.159154943);
    float b=a-sign(a)*3.14159265;
    float h=asin(dir.y);
    vec2 front=vec2(.50+.294*a,.36+h*1.08);
    vec2 rear=vec2(.50+.294*b,.48+h*1.08);
    vec2 dx=dFdx(front),dy=dFdy(front);
    vec3 cloud=textureGrad(north,front,dx,dy).rgb;
    vec3 city=textureGrad(south,rear,dFdx(rear),dFdy(rear)).rgb;
    vec3 c=mix(cloud,city,smoothstep(1.46,1.68,abs(a)));
    float l=dot(c,vec3(.26,.63,.11));
    c=mix(c,vec3(l),.38);
    c*=vec3(.76,.89,1.12);
    // The night burns outward from the breach at the second toll.
    vec3 fire=vec3(1.45,.314,.122)*l+vec3(1.12,.63,.27)*l*l;
    c=mix(c,fire,blaze*.88);
    c*=1.08+discharge*1.15;
    c+=l*l*vec3(1.08,1.14,1.2)*(.91+discharge*.6);
    c*=1.-smoothstep(.46,.62,h);
    c+=vec3(.003,.008,.016);
    float horizon=1.-smoothstep(-.32,-.065,h);
    c=mix(c,mix(vec3(.028,.052,.068),vec3(.086,.029,.022),blaze),horizon);

    // A black sun, a narrow incandescent photosphere and a larger
    // anisotropic corona. All three sit at infinity behind the real spires.
    vec3 light=normalize(vec3(.14,.251,-1.));
    float r=length(dir-light);
    if(r<.4) {
      float phi=atan(dir.y-light.y,dir.x-light.x);
      float rad=.085;
      float spines=sin(phi*17.+clock*.33)*sin(phi*23.-clock*.25);
      float haze=exp(-max(0.,r-rad)*(19.+4.*spines));
      float d=abs(r-rad);
      vec3 sun=mix(vec3(1.09,.9,.69),vec3(1.25,.22,.056),blaze);
      c+=sun*haze*.37;
      float edge=smoothstep(rad-.00092,rad+.00092,r);
      vec3 dark=vec3(.002,.003,.006)+.018*c;
      float occlusion=clamp(.2-l*.4,0.,.18);
      c=mix(dark,c,max(edge,occlusion));
      c+=sun*(.86+.24*spines)*(1.23*exp(-d*283.)+3.8*exp(-d*851.));
      c+=sun*pow(max(0.,cos(phi+2.47)),70.)*exp(-d*94.)*3.6;
    }
    gl_FragColor=vec4(c,1.);
  }
`;

export class Tempest {
  readonly probe = vaultedLight();
  private readonly blaze = new Uniform(0);
  private readonly discharge = new Uniform(0);
  private readonly clock = new Uniform(0);
  constructor(scene: Scene, north: Texture, south: Texture) {
    const sky = new Mesh(
      new SphereGeometry(1, 48, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
        uniforms: {
          north: new Uniform(north),
          south: new Uniform(south),
          blaze: this.blaze,
          discharge: this.discharge,
          clock: this.clock,
        },
      }),
    );
    sky.frustumCulled = false;
    sky.renderOrder = 2;
    scene.add(sky);
    scene.environment = this.probe;
  }
  illuminate(t: number, fire: number, lightning: number) {
    this.clock.value = t;
    this.blaze.value = fire;
    this.discharge.value = lightning;
  }
}
