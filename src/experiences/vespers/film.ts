import {
  BufferGeometry,
  Camera,
  Float32BufferAttribute,
  HalfFloatType,
  Mesh,
  Scene,
  ShaderMaterial,
  Uniform,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from "three";
import type { Frame } from "./bindings";
import { clamp } from "./forge";

// A single full-screen triangle. Only the bright pass and the blur run at
// quarter resolution. The HUD is composited separately at native resolution.
const vertexShader = `
  varying vec2 vUv;
  void main(){
    vUv=position.xy*.5+.5;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const sampleShader = `
  varying vec2 vUv;
  uniform sampler2D field;
  uniform vec2 stepSize;
  uniform bool scatter;
  void main() {
    vec3 light=vec3(0.);
    if(scatter){
      light=texture2D(field,vUv).rgb*.227;
      light+=texture2D(field,vUv+stepSize*1.3846).rgb*.316;
      light+=texture2D(field,vUv-stepSize*1.3846).rgb*.316;
      light+=texture2D(field,vUv+stepSize*3.2308).rgb*.0705;
      light+=texture2D(field,vUv-stepSize*3.2308).rgb*.0705;
    } else {
      vec2 o=stepSize*.5;
      vec3 col=.25*(texture2D(field,vUv+o).rgb+texture2D(field,vUv-o).rgb+
        texture2D(field,vUv+o*vec2(1.,-1.)).rgb+texture2D(field,vUv-o*vec2(1.,-1.)).rgb);
      light=max(vec3(0.),min(col,vec3(5.))-vec3(.67));
    }
    gl_FragColor=vec4(light,1.);
  }
`;
const printShader = `
  varying vec2 vUv;
  uniform sampler2D field;
  uniform sampler2D bloom;
  uniform float grit;
  uniform float flare;
  uniform float hurt;
  uniform float blaze;
  void main() {
    vec2 p=vUv*2.-1.;
    float side=dot(p,p);
    vec3 c=texture2D(field,vUv).rgb;
    vec3 b=texture2D(bloom,vUv).rgb;
    float light=dot(c,vec3(.2126,.7152,.0722));
    // Split tone the shadows and warm the glass as the second phase opens.
    float sky=smoothstep(.24,1.,vUv.y);
    float edge=1.-.45*smoothstep(.19,1.78,side);
    vec3 cool=mix(vec3(.69,.84,1.04),vec3(1.06,.69,.65),blaze);
    c*=mix(cool,vec3(1.06,.96,.85),smoothstep(.05,.57,light));
    c=c*.93+light*.07;
    c*=.90-.31*sky;
    c+=b*.168 + flare*vec3(.35,.19,.09);
    c*=edge;
    c+=vec3(.18,.003,.001)*hurt*smoothstep(.50,1.54,side);
    gl_FragColor=vec4(c,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // A very small amount of dither keeps the dark fog from banding.
    float n=fract(52.982*fract(dot(gl_FragCoord.xy+grit,vec2(.06711056,.00583715))));
    gl_FragColor.rgb=clamp((gl_FragColor.rgb-.18)*1.056+.175+(n-.5)*.015,0.,1.);
  }
`;

export class Film {
  private readonly camera = new Camera();
  private readonly scene = new Scene();
  private readonly screen;
  private readonly main;
  private readonly low;
  private readonly blur;
  private readonly filter;
  private readonly print;
  constructor(private readonly renderer: WebGLRenderer) {
    const geom = new BufferGeometry();
    geom.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const precision = renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined;
    this.main = new WebGLRenderTarget(2, 2, { type: precision, samples: 2 });
    this.low = new WebGLRenderTarget(2, 2, { type: precision, depthBuffer: false });
    this.blur = new WebGLRenderTarget(2, 2, { type: precision, depthBuffer: false });
    this.filter = new ShaderMaterial({
      uniforms: {
        field: new Uniform(this.main.texture),
        stepSize: new Uniform(new Vector2()),
        scatter: new Uniform(false),
      },
      vertexShader,
      fragmentShader: sampleShader,
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
    });
    this.print = new ShaderMaterial({
      uniforms: {
        field: new Uniform(this.main.texture),
        bloom: new Uniform(this.low.texture),
        grit: new Uniform(0),
        flare: new Uniform(0),
        hurt: new Uniform(0),
        blaze: new Uniform(0),
      },
      vertexShader,
      fragmentShader: printShader,
      depthTest: false,
      depthWrite: false,
    });
    this.screen = new Mesh(geom, this.print);
    this.screen.frustumCulled = false;
    this.scene.add(this.screen);
  }
  resize(w: number, h: number, cheap: boolean) {
    if (this.main.samples !== (cheap ? 0 : 2)) {
      this.main.dispose();
      this.main.samples = cheap ? 0 : 2;
    }
    this.main.setSize(w, h);
    this.low.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.blur.setSize(this.low.width, this.low.height);
  }
  draw(scene: Scene, camera: Camera, s: Frame, flash: number) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    this.screen.material = this.filter;
    const f = this.filter.uniforms;
    f.field.value = this.main.texture;
    f.stepSize.value.set(2 / this.main.width, 2 / this.main.height);
    f.scatter.value = false;
    r.setRenderTarget(this.low);
    r.render(this.scene, this.camera);

    f.scatter.value = true;
    f.field.value = this.low.texture;
    f.stepSize.value.set(1.73 / this.low.width, 0);
    r.setRenderTarget(this.blur);
    r.render(this.scene, this.camera);
    f.field.value = this.blur.texture;
    f.stepSize.value.set(0, 1.73 / this.low.height);
    r.setRenderTarget(this.low);
    r.render(this.scene, this.camera);

    const p = this.print.uniforms;
    this.screen.material = this.print;
    p.grit.value = Math.floor(s.time * 22) % 101;
    p.flare.value = flash;
    p.hurt.value = s.recoil + clamp(1 - s.hp / 27) * (0.41 + 0.16 * Math.sin(s.time * 4.2));
    p.blaze.value = s.blaze;
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
  }
  dispose() {
    this.main.dispose();
    this.low.dispose();
    this.blur.dispose();
    this.filter.dispose();
    this.print.dispose();
    this.screen.geometry.dispose();
  }
}
