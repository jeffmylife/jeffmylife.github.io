import {
  BufferGeometry,
  Camera,
  DepthTexture,
  Matrix4,
  type PerspectiveCamera,
  Vector3,
  Vector4,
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
  uniform vec2 area;
  uniform sampler2D depthMap;
  uniform vec2 clips;
  void main() {
    vec4 light;
    if(scatter){
      light=texture2D(field,vUv)*.227;
      light+=texture2D(field,vUv+stepSize*1.3846)*.316;
      light+=texture2D(field,vUv-stepSize*1.3846)*.316;
      light+=texture2D(field,vUv+stepSize*3.2308)*.0705;
      light+=texture2D(field,vUv-stepSize*3.2308)*.0705;
    } else {
      vec2 o=stepSize*.5*area;
      vec2 uv=clamp(vUv*area,stepSize,area-stepSize);
      vec3 col=.25*(texture2D(field,uv+o).rgb+texture2D(field,uv-o).rgb+
        texture2D(field,uv+o*vec2(1.,-1.)).rgb+texture2D(field,uv-o*vec2(1.,-1.)).rgb);
      float y=dot(col,vec3(.2126,.7152,.0722));
      float z=texture2D(depthMap,uv).r;
      float farMask=smoothstep(clips.y-.0007,clips.y,z);
      float knee=smoothstep(.28,1.12,y);
      light=vec4(min(col,vec3(6.))*knee,farMask*smoothstep(.089,.98,y));
    }
    gl_FragColor=light;
  }
`;
// A second, coarser bloom lobe. The alpha channel holds visible cloud
// light, so the belfries and even the moving crown occlude the shafts.
const shaftsShader = `
  varying vec2 vUv;
  uniform sampler2D field;
  uniform vec3 source;
  uniform vec2 scale;
  void main(){
    vec2 dx=vec2(scale.x,0.),dy=vec2(0.,scale.y);
    vec3 glow=texture2D(field,vUv).rgb*.24;
    glow+=.13*(texture2D(field,vUv+dx).rgb+texture2D(field,vUv-dx).rgb+
               texture2D(field,vUv+dy).rgb+texture2D(field,vUv-dy).rgb);
    glow+=.06*(texture2D(field,vUv+dx+dy).rgb+texture2D(field,vUv-dx+dy).rgb+
               texture2D(field,vUv+dx-dy).rgb+texture2D(field,vUv-dx-dy).rgb);
    float air=0.;
    if(source.z>.001) {
      vec2 toLight=source.xy-vUv;
      for(int i=0;i<15;i++){
        float k=(float(i)+.5)/15.;
        vec2 aperture=vUv+toLight*k*.73;
        vec2 edge=abs(aperture-.5);
        float lit=texture2D(field,aperture).a;
        air+=lit*(1.-smoothstep(.46,.5,max(edge.x,edge.y)))*(1.-.58*k);
      }
      air*=source.z*.094*max(0.,1.-dot(toLight,toLight)*.94);
    }
    gl_FragColor=vec4(glow,air);
  }
`;
const printShader = `
  varying vec2 vUv;
  uniform sampler2D field;
  uniform sampler2D bloom;
  uniform sampler2D veil;
  uniform sampler2D depthMap;
  uniform vec2 clips;
  uniform mat4 reprojection;
  uniform vec2 area;
  uniform float shutter;
  uniform float grit;
  uniform float flare;
  uniform float hurt;
  uniform float blaze;
  // Use the final composite to smooth high-contrast silhouettes. Sampling
  // along the local edge preserves fine lines across the mask and armour
  // without a second multisampled HDR colour/depth buffer or resolve.
  vec3 edgeFilter(vec2 uv,float depth,float background) {
    vec3 center=texture2D(field,uv).rgb;
    vec2 pixel=1./vec2(textureSize(field,0));
    vec2 offset=pixel*(.57+.58*background);
    vec3 luma=vec3(.2126,.7152,.0722);
    vec3 nw=texture2D(field,uv-offset).rgb;
    vec3 ne=texture2D(field,uv+offset*vec2(1.,-1.)).rgb;
    vec3 sw=texture2D(field,uv+offset*vec2(-1.,1.)).rgb;
    vec3 se=texture2D(field,uv+offset).rgb;
    if(area.x < .80) {
      // Upsampling already softens the image. Recover a little local
      // contrast on nearby armour while retaining the soft horizon.
      vec3 delta=center-.25*(nw+ne+sw+se);
      vec3 limit=center*.28+.01;
      return center+clamp(delta,-limit,limit)*(.13-.49*background);
    }
    vec4 y=vec4(dot(nw,luma),dot(ne,luma),dot(sw,luma),dot(se,luma));
    vec4 e=y/(y+vec4(.21));
    vec2 tangent=vec2((e.x+e.y)-(e.z+e.w),(e.y+e.w)-(e.x+e.z));
    float contrast=max(abs(tangent.x),abs(tangent.y));
    vec2 d=pixel*tangent*.75/max(contrast,.035);
    vec3 pair=.5*(texture2D(field,uv-d).rgb+texture2D(field,uv+d).rgb);
    center=mix(center,pair,smoothstep(.037,.27,contrast)*.67);
    center=mix(center,(nw+ne+sw+se)*.25,.082+background*.47);
    if(shutter>.0&&background>.04){
      // Reproject only distant surfaces during an orbit. No prior colour
      // buffer is blended, so neither moving weapon can leave a ghost.
      vec4 prev=reprojection*vec4(vUv*2.-1.,depth*2.-1.,1.);
      vec2 v=(prev.xy/max(.1,prev.w)*.5+.5-vUv)*shutter*area;
      float len=length(v);
      float motion=background*smoothstep(.00056,.0046,len);
      v*=min(1.,.010/max(.0001,len));
      if(motion>.03){
        vec2 bound=max(vec2(0.),min(uv,area-uv)-pixel)*2.;
        v=clamp(v,-bound,bound);
        vec3 blur=texture2D(field,uv-v*.45).rgb+texture2D(field,uv+v*.45).rgb;
        blur+=texture2D(field,uv-v*.1667).rgb+texture2D(field,uv+v*.1667).rgb;
        center=mix(center,blur*.25,.72*motion);
      }
    }
    return center;
  }
  void main() {
    vec2 p=vUv*2.-1.;
    float side=dot(p,p);
    vec2 gutter=1.8/vec2(textureSize(field,0));
    vec2 uv=clamp(vUv*area,gutter,area-gutter);
    float z=texture2D(depthMap,uv).r;
    float background=smoothstep(clips.x,clips.y,z);
    vec3 c=edgeFilter(uv,z,background);
    vec3 b=texture2D(bloom,vUv).rgb;
    vec4 air=texture2D(veil,vUv);
    float light=dot(c,vec3(.2126,.7152,.0722));
    // Split tone the shadows and warm the glass as the second phase opens.
    float sky=smoothstep(.24,1.,vUv.y);
    float edge=1.-.45*smoothstep(.19,1.78,side);
    vec3 cool=mix(vec3(.69,.84,1.04),vec3(1.06,.69,.65),blaze);
    c*=mix(cool,vec3(1.06,.96,.85),smoothstep(.05,.57,light));
    c=c*.93+light*.07;
    c*=.90-.31*sky;
    vec3 scatter=mix(vec3(.22,.37,.48),vec3(.57,.21,.072),blaze);
    c+=b*.106+air.rgb*.058 + flare*vec3(.19,.091,.042);
    c+=scatter*air.a*(.066+.192*background);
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
  private readonly veil;
  private readonly shafts;
  private readonly last = new Matrix4();
  private readonly transform = new Matrix4();
  private readonly direction = new Vector4();
  private readonly clips = new Uniform(new Vector2());
  private readonly area = new Uniform(new Vector2(1, 1));
  private initialized = false;
  private readonly filter;
  private readonly print;
  constructor(private readonly renderer: WebGLRenderer) {
    const geom = new BufferGeometry();
    geom.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const precision = renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined;
    this.main = new WebGLRenderTarget(2, 2, { type: precision, depthTexture: new DepthTexture(2, 2) });
    this.veil = new WebGLRenderTarget(2, 2, { type: precision, depthBuffer: false });
    this.low = new WebGLRenderTarget(2, 2, { type: precision, depthBuffer: false });
    this.blur = new WebGLRenderTarget(2, 2, { type: precision, depthBuffer: false });
    this.filter = new ShaderMaterial({
      uniforms: {
        field: new Uniform(this.main.texture),
        stepSize: new Uniform(new Vector2()),
        scatter: new Uniform(false),
        depthMap: new Uniform(this.main.depthTexture),
        clips: this.clips,
        area: this.area,
      },
      vertexShader,
      fragmentShader: sampleShader,
      toneMapped: false,
      depthWrite: false,
      depthTest: false,
    });
    this.shafts = new ShaderMaterial({
      uniforms: {
        field: new Uniform(this.low.texture),
        source: new Uniform(new Vector3()),
        scale: new Uniform(new Vector2()),
      },
      vertexShader,
      fragmentShader: shaftsShader,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });
    this.print = new ShaderMaterial({
      uniforms: {
        field: new Uniform(this.main.texture),
        bloom: new Uniform(this.low.texture),
        veil: new Uniform(this.veil.texture),
        depthMap: new Uniform(this.main.depthTexture),
        clips: this.clips,
        area: this.area,
        reprojection: new Uniform(this.transform),
        shutter: new Uniform(0),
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
  async prepare(scene: Scene, camera: PerspectiveCamera) {
    // Compile for the actual HDR target, including materials on the far
    // side of the arena that are outside the opening camera's frustum.
    this.renderer.setRenderTarget(this.main);
    try {
      await this.renderer.compileAsync(scene, camera);
      // The first draw also resolves attributes and uploads textures.
      // The target stays at its initial 2 x 2 size until the game opens.
      this.renderer.render(scene, camera);
    } finally {
      this.renderer.setRenderTarget(null);
    }
  }
  resize(w: number, h: number) {
    this.main.setSize(w, h);
    this.low.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.blur.setSize(this.low.width, this.low.height);
    this.veil.setSize(Math.ceil(w / 8), Math.ceil(h / 8));
    this.initialized = false;
  }
  // The expensive scene pass writes a subregion of a persistent HDR
  // target. Its depth and colour are sampled together. Bloom and tone
  // mapping then cover the full display without reallocating GPU storage.
  resolution(scale: number) {
    const { width, height, viewport } = this.main;
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    viewport.set(0, 0, w, h);
    this.area.value.set(w / width, h / height);
  }
  draw(scene: Scene, camera: PerspectiveCamera, s: Frame, flash: number, dt: number) {
    const r = this.renderer;
    r.setRenderTarget(this.main);
    r.render(scene, camera);
    const range = camera.far / (camera.far - camera.near);
    this.clips.value.set(range * (1 - camera.near / 1040), range * (1 - camera.near / 2500));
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

    const v = this.shafts.uniforms;
    const dir = this.direction
      .set(0.14, 0.251, -1, 0)
      .applyMatrix4(camera.matrixWorldInverse)
      .applyMatrix4(camera.projectionMatrix);
    const behind = dir.w < 0.14;
    if (behind) v.source.value.set(0, 0, 0);
    else {
      const x = dir.x / dir.w,
        y = dir.y / dir.w;
      const fade = clamp((1.45 - Math.max(Math.abs(x), Math.abs(y))) * 2.5);
      v.source.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5, fade);
    }
    v.scale.value.set(5.7 / this.low.width, 5.7 / this.low.height);
    this.screen.material = this.shafts;
    r.setRenderTarget(this.veil);
    r.render(this.scene, this.camera);
    const p = this.print.uniforms;
    this.transform.multiplyMatrices(this.last, camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    this.last.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    p.shutter.value = dt > 0 && this.initialized ? Math.min(0.69, 0.0056 / dt) : 0;
    this.initialized = true;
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
    this.veil.dispose();
    this.shafts.dispose();
    this.filter.dispose();
    this.print.dispose();
    this.screen.geometry.dispose();
  }
}
