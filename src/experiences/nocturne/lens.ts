import {
  BufferGeometry,
  Camera,
  DepthTexture,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  NoBlending,
  Scene,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type TextureDataType,
  type WebGLRenderer,
} from "three";

import { scattering } from "./mist";
import type { Lighting } from "./lighting";

const fullscreen = /*glsl*/ `
  varying vec2 st;
  void main(){st=position.xy*.5+.5;gl_Position=vec4(position,1.);}
`;

const diffusion = /*glsl*/ `
  uniform sampler2D field;
  uniform vec2 stride;
  uniform bool threshold;
  varying vec2 st;
  void main(){
    vec3 color=texture2D(field,st).rgb*.227027;
    vec2 a=1.384615*stride, b=3.230769*stride;
    color+=(texture2D(field,st-a).rgb+texture2D(field,st+a).rgb)*.316216;
    color+=(texture2D(field,st-b).rgb+texture2D(field,st+b).rgb)*.070270;
    if(threshold){
      float l=max(color.r,max(color.g,color.b));
      color*=smoothstep(.1,.63,l);
    }
    gl_FragColor=vec4(min(color,vec3(6.)),1.);
  }
`;

const grading = /*glsl*/ `
  uniform sampler2D field, halo, veil, fog;
  uniform float exposure, shade, grain, title, flood, dawn;
  uniform vec2 texel;
  varying vec2 st;
  float luma(vec3 v){return dot(v,vec3(.238,.694,.068));}
  vec3 edges(){
    vec3 c=texture2D(field,st).rgb;
    vec2 r=texel*.62;
    float a=luma(texture2D(field,st+r).rgb);
    float b=luma(texture2D(field,st-r).rgb);
    float k=luma(texture2D(field,st+vec2(-r.x,r.y)).rgb);
    float l=luma(texture2D(field,st+vec2(r.x,-r.y)).rgb);
    float av=(a+k+b+l)*.25;
    float span=max(max(a,b),max(k,l))-min(min(a,b),min(k,l));
    if(span<.024+av*.28)return c;
    vec2 v=vec2(-((a+k)-(b+l)),(a+l)-(b+k));
    vec2 t=texel*clamp(v/(min(abs(v.x),abs(v.y))+av*.22+.02),-2.2,2.2)*.368;
    vec3 low=.5*(texture2D(field,st+t).rgb+texture2D(field,st-t).rgb);
    return mix(c,low,.52);
  }
  vec3 film(vec3 v){
    vec3 curve=v*(2.51*v+.03)/(v*(2.43*v+.59)+.14);
    return clamp(curve,0.,1.);
  }
  void main(){
    vec3 c=edges();
    vec4 air=texture2D(fog,st);
    c=c*(1.-.96*air.a)+air.rgb*.71;
    float l=luma(c);
    c=mix(c,vec3(l),.065);
    vec2 uv=st*2.-1.;
    float vignette=1.-.59*smoothstep(.165,1.93,dot(uv,uv));
    c*=mix(mix(vec3(.8,.9,1.04),vec3(1.06,.985,.93),smoothstep(.04,.56,l)),vec3(1.035,.985,.95),dawn);
    c=mix(c,max(vec3(0.),mix(vec3(dot(c,vec3(.22,.7,.08))),c,1.16)-.012),dawn);
    c+=texture2D(halo,st).rgb*.18+texture2D(veil,st).rgb*mix(.15,.12,dawn);
    c*=mix(1.,.215+.79*smoothstep(.035,.529,st.y),title);
    c+=flood*flood*vec3(2.6,1.72,.92);
    c=film(max(vec3(0.),c*exposure*vignette-.0014));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
    float n=fract(52.982*fract(dot(gl_FragCoord.xy+grain,vec2(.06711056,.00583715))));
    gl_FragColor.rgb=clamp((gl_FragColor.rgb-.163)*1.048+.161+(n-.5)*.011,0.,1.)*shade;
  }
`;

// A single HDR view and two small separable glow kernels. No camera
// reprojection, motion blur or time history on a change of direction.
export class Lens {
  readonly image;
  private readonly half;
  private readonly diffuse;
  private readonly long;
  private readonly mist;
  private readonly drift;
  private readonly blur;
  readonly finish;
  private readonly pass = new Scene();
  private readonly eye = new Camera();
  private readonly triangle;
  constructor(
    private renderer: WebGLRenderer,
    type: TextureDataType,
    light: Lighting,
  ) {
    const buffer = () => new WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.image = new WebGLRenderTarget(4, 4, { type, depthTexture: new DepthTexture(4, 4) });
    this.mist = buffer();
    this.drift = new ShaderMaterial({
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
      vertexShader: fullscreen,
      fragmentShader: scattering,
      uniforms: {
        ...light.uniforms,
        depth: new Uniform(this.image.depthTexture),
        inverseClip: new Uniform(new Matrix4()),
        cameraWorld: new Uniform(new Matrix4()),
      },
    });
    this.half = buffer();
    this.diffuse = buffer();
    this.long = buffer();
    this.blur = new ShaderMaterial({
      vertexShader: fullscreen,
      fragmentShader: diffusion,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      uniforms: {
        field: new Uniform(this.image.texture),
        stride: new Uniform(new Vector2()),
        threshold: new Uniform(true),
      },
    });
    this.finish = new ShaderMaterial({
      vertexShader: fullscreen,
      fragmentShader: grading,
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
      uniforms: {
        field: new Uniform(this.image.texture),
        texel: new Uniform(new Vector2()),
        fog: new Uniform(this.mist.texture),
        halo: new Uniform(this.diffuse.texture),
        veil: new Uniform(this.long.texture),
        title: new Uniform(0),
        flood: new Uniform(0),
        dawn: light.uniforms.dawn,
        exposure: new Uniform(0.91),
        grain: new Uniform(0),
        shade: new Uniform(1),
      },
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.triangle = new Mesh(g, this.finish);
    this.triangle.frustumCulled = false;
    this.pass.add(this.triangle);
  }

  resize(w: number, h: number) {
    this.image.setSize(w, h);
    this.mist.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.half.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.diffuse.setSize(this.half.width, this.half.height);
    this.long.setSize(Math.ceil(w / 8), Math.ceil(h / 8));
    this.finish.uniforms.texel.value.set(1 / w, 1 / h);
  }

  draw(scene: Scene, camera: PerspectiveCamera, time: number, exposure: number, fade: number) {
    const r = this.renderer,
      b = this.blur.uniforms;
    r.setRenderTarget(this.image);
    r.render(scene, camera);
    this.triangle.material = this.drift;
    this.drift.uniforms.inverseClip.value.copy(camera.projectionMatrixInverse);
    this.drift.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    r.setRenderTarget(this.mist);
    r.render(this.pass, this.eye);
    this.triangle.material = this.blur;
    b.threshold.value = true;
    b.field.value = this.image.texture;
    b.stride.value.set(0.86 / this.half.width, 0);
    r.setRenderTarget(this.half);
    r.render(this.pass, this.eye);
    b.threshold.value = false;
    b.field.value = this.half.texture;
    b.stride.value.set(0, 0.86 / this.half.height);
    r.setRenderTarget(this.diffuse);
    r.render(this.pass, this.eye);
    b.field.value = this.diffuse.texture;
    b.stride.value.set(3.49 / this.half.width, 0);
    r.setRenderTarget(this.half);
    r.render(this.pass, this.eye);
    b.field.value = this.half.texture;
    b.stride.value.set(0, 3.49 / this.half.height);
    r.setRenderTarget(this.long);
    r.render(this.pass, this.eye);
    this.triangle.material = this.finish;
    this.finish.uniforms.grain.value = Math.floor(time * 19) % 80;
    this.finish.uniforms.shade.value = fade;
    this.finish.uniforms.exposure.value = exposure;
    r.setRenderTarget(null);
    r.render(this.pass, this.eye);
  }
  dispose() {
    for (const obj of [
      this.image,
      this.half,
      this.diffuse,
      this.long,
      this.mist,
      this.drift,
      this.blur,
      this.finish,
      this.triangle.geometry,
    ])
      obj.dispose();
  }
}
