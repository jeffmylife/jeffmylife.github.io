import {
  BufferGeometry,
  Camera,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix3,
  Euler,
  Matrix4,
  Mesh,
  NoBlending,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Uniform,
  Vector2,
  Vector3,
  WebGL3DRenderTarget,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type TextureDataType,
  type WebGLRenderer,
} from "three";
import type { Lighting } from "./lighting";

const triangle = /*glsl*/ `
  varying vec2 uv0;
  void main(){
    uv0=position.xy*.5+.5;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

// Bake one periodic 3D noise field per context. The coarse billows,
// fine erosion and two slower variations occupy separate channels.
const seeds = /*glsl*/ `
  varying vec2 uv0;
  uniform float slice;
  vec3 hash3(vec3 p){
    p=fract(p*vec3(.1031,.1030,.0973));
    p+=dot(p,p.yxz+33.33);
    return fract((p.xxy+p.yxx)*p.zyx);
  }
  float cell(vec3 p,float n){
    vec3 q=floor(p*n),f=fract(p*n);
    float d=1.2;
    for(int z=-1;z<=1;z++)
    for(int y=-1;y<=1;y++)
    for(int x=-1;x<=1;x++){
      vec3 a=vec3(float(x),float(y),float(z));
      vec3 v=a+.08+.84*hash3(mod(q+a,n))-f;
      d=min(d,dot(v,v));
    }
    return 1.-sqrt(d);
  }
  float value(vec3 p,float n){
    vec3 q=floor(p*n),f=fract(p*n);
    vec3 j=mod(q+1.,n);
    q=mod(q,n);
    f=f*f*(3.-2.*f);
    vec4 lo=vec4(hash3(q).x,hash3(vec3(j.x,q.yz)).x,
                 hash3(vec3(q.x,j.y,q.z)).x,hash3(vec3(j.xy,q.z)).x);
    vec4 hi=vec4(hash3(vec3(q.xy,j.z)).x,hash3(vec3(j.x,q.y,j.z)).x,
                 hash3(vec3(q.x,j.yz)).x,hash3(j).x);
    vec4 s=mix(lo,hi,f.z);
    return mix(mix(s.x,s.y,f.x),mix(s.z,s.w,f.x),f.y);
  }
  void main(){
    vec3 p=vec3(uv0,slice);
    float v=value(p,4.)*.56+value(p,8.)*.27+value(p,16.)*.12+value(p,32.)*.05;
    float a=cell(p,5.),b=cell(p,10.),c=cell(p,20.),d=cell(p,40.);
    float large=.49*a+.29*b+.15*c+.07*d;
    float edge=.53*b+.3*c+.17*d;
    gl_FragColor=vec4(v,large,edge,value(p,7.));
  }
`;

// A high-frequency basis for the thin streamers below the rain clouds.
// Fold a periodic velocity field back into itself to form wind-sheared edges.
const filaments = /*glsl*/ `
  precision highp sampler3D;
  uniform sampler3D billows;
  varying vec2 uv0;
  vec4 strand(vec2 p,float t){
    return textureLod(billows,vec3(p,t),0.)-.5;
  }
  void main(){
    vec2 p=uv0;
    vec4 a=strand(p,.886);
    p+=a.ra*.097;
    vec4 b=strand(p*2.,.472);
    p+=b.ar*.049;
    vec4 c=strand(p*4.,.14);
    p+=c.ra*.018;
    vec4 d=strand(p*8.,.774);
    p+=d.ar*.006;
    vec4 e=strand(p*16.,.24);
    vec4 f=strand(p*32.,.521);
    vec4 v=a*.56+b*.36+c*.255+d*.181+e*.115+f*.079;
    float r=.5+dot(v,vec4(.55,.53,.17,.28));
    gl_FragColor=vec4(r,.5+v.ga,.5+v.b);
  }
`;

// Keep the wind in metres per second. Temporal reprojection and the
// projected shadows must follow the same air as the density samples.
const wind = new Vector2(6.76, 2.09);
const atmosphere = /*glsl*/ `
  const vec3 axis=normalize(vec3(.464,.371,-1.));
  const vec3 source=normalize(vec3(.46,.693,-1.));
  const vec2 prevailing=vec2(${wind.x},${wind.y});
  const float worldRadius=1800., middle=272.;
  const vec3 southPole=vec3(0.,-worldRadius,0.);
  float shell(vec3 origin,vec3 ray,float height){
    vec3 p=origin-southPole;
    float k=dot(p,ray);
    return sqrt(max(0.,k*k-dot(p,p)+(worldRadius+height)*(worldRadius+height)))-k;
  }
`;

// Project the view point along the light onto the ground. More of the
// cloud shadow map's texels are spent near the player than at the horizon.
const transmission = /*glsl*/ `
  uniform sampler2D skyShadow;
  uniform vec2 shadowDrift;
  float cloudsAbove(vec3 p){
    vec2 foot=p.xz-p.y*source.xz/source.y-shadowDrift;
    return textureLod(skyShadow,.5+.5*foot/(abs(foot)+146.),0.).r;
  }
`;
export const cloudLight = atmosphere + transmission;

const shape = /*glsl*/ `
  ${atmosphere}
  precision highp sampler3D;
  uniform sampler3D billows;
  uniform float hour;
  const float base=206., ceiling=389.;
  float density(vec3 p,float fine){
    float h=(length(p-southPole)-worldRadius-base)/(ceiling-base);
    if(h<=0.||h>=1.)return 0.;
    vec3 drift=vec3(prevailing.x,0.,prevailing.y)*hour;
    vec3 q=p-drift;
    q.x-=h*32.;
    vec4 large=textureLod(billows,q*vec3(.00069,.00177,.00076)+vec3(.44,.74,.23),0.);
    float pattern=.61*large.r+.39*large.g;
    float farSide=smoothstep(138.,420.,length(p.xz));
    vec3 ray=normalize(p-vec3(0.,0.,11.));
    // A tear in the upper deck frames the moon. Wind shears
    // wisps across the opening, below the faster, colder cloud tops.
    float gap=length((ray-axis)*vec3(1.04,.78,1.));
    float cover=.469+.185*(1.-farSide)+.177*(1.-smoothstep(.075,.33,gap));
    // The western wind tears through the clouds over the orchard.
    cover+=.081*smoothstep(.13,.88,-ray.x)*smoothstep(.17,.42,ray.y);
    float depth=pattern-cover-.225*pow(abs(2.*h-1.),2.25);
    if(depth<-.108)return 0.;
    if(fine>.0){
      vec3 eddy=(p-drift*1.14)*.0034+vec3(.02,-hour*.0029,.7);
      vec4 small=textureLod(billows,eddy,0.);
      depth+=(small.g-.48)*.28+(small.r-.5)*.192;
      depth+=(small.b-.48)*.072;
    }
    return smoothstep(-.005,.098,depth);
  }
`;

const shadow = /*glsl*/ `
  ${shape}
  varying vec2 uv0;
  void main(){
    vec2 q=uv0*2.-1.;
    vec2 foot=146.*q/max(vec2(.06),1.-abs(q));
    vec3 p=vec3(foot.x,0.,foot.y);
    float start=shell(p,source,base);
    float distance=shell(p,source,ceiling)-start;
    float sum=0.;
    for(int i=0;i<18;i++){
      float t=start+distance*((float(i)+.5)/18.);
      sum+=density(p+t*source,1.);
      if(sum>5.)break;
    }
    float light=exp(-sum*distance*.0021);
    light=mix(light,.29,smoothstep(.75,.94,max(abs(q.x),abs(q.y))));
    gl_FragColor=vec4(vec3(light),1.);
  }
`;

const opticalDepth = /*glsl*/ `
  ${shape}
  ${transmission}
  varying vec2 uv0;
  uniform mat4 unproject;
  uniform vec3 eye;
  uniform int count;
  uniform vec2 offset;
  void main(){
    vec3 ray=normalize((unproject*vec4((uv0+offset)*2.-1.,1.,1.)).xyz);
    if(ray.y<.001){gl_FragColor=vec4(0.);return;}
    float entry=shell(eye,ray,base);
    float ds=(shell(eye,ray,ceiling)-entry)/float(count);
    float t=entry+ds*.5;
    // Integrate crepuscular light here so the much larger sky and
    // the reflected view each need only a single lookup.
    float shafts=0.;
    if(dot(ray,source)>.36){
      for(int i=0;i<16;i++){
        float f=(float(i)+.5)/16.;
        shafts+=cloudsAbove(eye+ray*(36.+f*475.));
      }
    }
    float through=1.,sunlight=0.,edge=0.;
    for(int j=0;j<48;j++){
      if(j>=count || through<.012)break;
      vec3 p=eye+ray*t;
      float mass=density(p,1.);
      if(mass>.001){
        float shade=.41*density(p+source*9.,1.)+.34*density(p+source*29.,0.)+.25*density(p+source*85.,0.);
        float alpha=1.-exp(-mass*.131*ds);
        float weight=through*alpha;
        float direct=exp(-shade*7.3);
        sunlight+=weight*direct;
        edge+=weight*exp(-shade*11.6)*exp(-2.4*mass);
        through*=1.-alpha;
      }
      t+=ds;
    }
    gl_FragColor=vec4(sunlight,shafts/16.,edge,1.-through);
  }
`;

// Refresh one ray in each 3x3 group. Carry the other samples along
// the wind and reproject the previous sky with the new camera angle.
// This history contains optical properties only, never scene geometry.
const resolve = /*glsl*/ `
  varying vec2 uv0;
  uniform sampler2D now,history;
  uniform mat4 unproject, previous;
  ${atmosphere}
  uniform vec3 eye,travel;
  uniform vec2 offset, tile;
  uniform bool restart;
  void main(){
    if(restart){gl_FragColor=texture2D(now,uv0);return;}
    vec3 ray=normalize((unproject*vec4(uv0*2.-1.,1.,1.)).xyz);
    float distance=shell(eye,ray,middle);
    vec4 q=previous*vec4(ray*distance+travel,0.);
    vec2 oldUV=.5+.5*q.xy/max(.0001,q.w);
    vec2 at=uv0-offset;
    vec2 border=min(oldUV,1.-oldUV);
    float valid=smoothstep(.001,.018,min(border.x,border.y))*step(.001,q.w);
    vec4 current=texture2D(now,at);
    vec4 last=texture2D(history,oldUV);
    vec2 delta=fract(at*tile)-.5;
    float stamp=1.-step(.03,dot(delta,delta));
    gl_FragColor=mix(current,last,(.962-.705*stamp)*valid);
  }
`;

export class Clouds {
  private readonly volume;
  private readonly wisps;
  private readonly field;
  private readonly pair;
  private readonly previous = new Matrix4();
  private readonly offset = new Vector2();
  private readonly travel = new Vector3();
  private readonly tilt = new Euler();
  private readonly blend;
  private phase = 0;
  private last = -1;
  private lastShade = -1;
  private cheap = false;
  private readonly shade;
  private readonly shadows;
  private readonly march;
  private readonly scene = new Scene();
  private readonly eye = new Camera();
  private readonly quad;
  private readonly angles = new Matrix4();
  private readonly projection = new Matrix3();
  private readonly unproject = new Matrix4();
  private readonly cameraPosition = new Vector3();
  readonly uniforms;

  constructor(
    renderer: WebGLRenderer,
    private lighting: Lighting,
    type: TextureDataType,
  ) {
    const resolution = 112;
    const volume = (this.volume = new WebGL3DRenderTarget(resolution, resolution, resolution, {
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
    }));
    volume.texture.wrapR = RepeatWrapping;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const shader = { vertexShader: triangle, depthTest: false, depthWrite: false, blending: NoBlending };
    const slice = new Uniform(0);
    const seed = new ShaderMaterial({ ...shader, uniforms: { slice }, fragmentShader: seeds });
    const quad = (this.quad = new Mesh(geometry, seed));
    quad.frustumCulled = false;
    this.scene.add(quad);
    for (let i = 0; i < resolution; i++) {
      slice.value = (i + 0.5) / resolution;
      renderer.setRenderTarget(volume, i);
      renderer.render(this.scene, this.eye);
    }
    renderer.setRenderTarget(null);
    seed.dispose();
    this.wisps = new WebGLRenderTarget(1024, 1024, {
      depthBuffer: false,
      wrapS: RepeatWrapping,
      wrapT: RepeatWrapping,
      minFilter: LinearMipmapLinearFilter,
      generateMipmaps: true,
    });
    quad.material = new ShaderMaterial({
      ...shader,
      fragmentShader: filaments,
      uniforms: { billows: new Uniform(volume.texture) },
    });
    renderer.setRenderTarget(this.wisps);
    renderer.render(this.scene, this.eye);
    renderer.setRenderTarget(null);
    quad.material.dispose();
    const target = () => new WebGLRenderTarget(4, 4, { type, depthBuffer: false });
    this.field = target();
    this.pair = [target(), target()];
    const weather = { hour: lighting.uniforms.hour, billows: new Uniform(volume.texture) };
    this.shadows = new WebGLRenderTarget(152, 152, { depthBuffer: false });
    lighting.uniforms.billows.value = volume.texture;
    lighting.uniforms.wisps.value = this.wisps.texture;
    lighting.uniforms.skyShadow.value = this.shadows.texture;
    this.shade = new ShaderMaterial({ ...shader, fragmentShader: shadow, uniforms: weather });
    this.march = new ShaderMaterial({
      ...shader,
      fragmentShader: opticalDepth,
      uniforms: {
        ...weather,
        skyShadow: lighting.uniforms.skyShadow,
        shadowDrift: lighting.uniforms.shadowDrift,
        unproject: new Uniform(this.unproject),
        eye: new Uniform(this.cameraPosition),
        count: new Uniform(32),
        offset: new Uniform(this.offset),
      },
    });
    this.blend = new ShaderMaterial({
      ...shader,
      fragmentShader: resolve,
      uniforms: {
        unproject: new Uniform(this.unproject),
        previous: new Uniform(this.previous),
        offset: new Uniform(this.offset),
        eye: new Uniform(this.cameraPosition),
        travel: new Uniform(this.travel),
        restart: new Uniform(false),
        now: new Uniform(this.field.texture),
        history: new Uniform(this.pair[0].texture),
        tile: new Uniform(new Vector2()),
      },
    });
    this.uniforms = { layer: new Uniform(this.field.texture), viewSky: new Uniform(this.projection) };
  }

  resize(w: number, h: number, cheap: boolean) {
    this.cheap = cheap;
    const scale = cheap ? 0.144 : 0.184;
    const width = Math.ceil(w * scale),
      height = Math.ceil(h * scale);
    if (this.last >= 0 && this.field.width === width && this.field.height === height) return;
    this.field.setSize(width, height);
    this.blend.uniforms.tile.value.set(width, height);
    for (const target of this.pair) target.setSize(3 * width, 3 * height);
    this.last = -1;
  }

  draw(renderer: WebGLRenderer, camera: PerspectiveCamera) {
    // The upward-facing frustum contains the visible sky rays for
    // both cameras, even when the player looks down at a reflection.
    this.tilt.copy(camera.rotation);
    this.tilt.x = Math.abs(this.tilt.x);
    this.angles.makeRotationFromEuler(this.tilt);
    this.projection.setFromMatrix4(this.angles).transpose();
    this.unproject.multiplyMatrices(this.angles, camera.projectionMatrixInverse);
    const time = this.lighting.uniforms.hour.value;
    const elapsed = time - this.last;
    this.travel.subVectors(camera.position, this.cameraPosition);
    const initial = this.lastShade < 0;
    const fresh = this.last < 0 || elapsed < 0 || elapsed > 0.22 || this.travel.lengthSq() > 2;
    this.travel.x -= elapsed * wind.x;
    this.travel.z -= elapsed * wind.y;
    this.cameraPosition.copy(camera.position);
    if (fresh || time - this.lastShade >= 0.075) {
      this.quad.material = this.shade;
      renderer.setRenderTarget(this.shadows);
      renderer.render(this.scene, this.eye);
      this.lastShade = time;
    }
    // Advect the light between shadow passes to keep wet highlights smooth.
    this.lighting.uniforms.shadowDrift.value.copy(wind).multiplyScalar(time - this.lastShade);
    const prior = this.pair[this.phase % 2];
    // Nine subpixels visit a new column and row on each frame. Use
    // two cycles so the read and write targets continue to alternate.
    this.phase = (this.phase + 1) % 18;
    const dest = this.pair[this.phase % 2];
    if (fresh) this.offset.set(0, 0);
    else {
      const column = this.phase % 3;
      const row = (column + Math.floor(this.phase / 3)) % 3;
      this.offset.set((column - 1) / (3 * this.field.width), (row - 1) / (3 * this.field.height));
    }
    const interior = this.lighting.uniforms.indoors.value;
    const count = this.cheap ? 18 : 28;
    this.march.uniforms.count.value = Math.round(count * (1 - interior * 0.64));
    this.quad.material = this.march;
    // Resolve the title in full, including when reduced motion holds it
    // still. Seed later jumps and resizes at the normal per-frame cost.
    renderer.setRenderTarget(initial ? dest : this.field);
    renderer.render(this.scene, this.eye);
    if (!initial) {
      this.quad.material = this.blend;
      this.blend.uniforms.restart.value = fresh;
      this.blend.uniforms.history.value = fresh ? this.field.texture : prior.texture;
      renderer.setRenderTarget(dest);
      renderer.render(this.scene, this.eye);
    }
    this.uniforms.layer.value = dest.texture;
    this.previous.multiplyMatrices(camera.projectionMatrix, this.angles.transpose());
    this.last = time;
  }

  dispose() {
    this.wisps.dispose();
    this.blend.dispose();
    for (const target of this.pair) target.dispose();
    this.shadows.dispose();
    this.shade.dispose();
    this.march.dispose();
    this.quad.geometry.dispose();
    this.volume.dispose();
    this.field.dispose();
  }
}
