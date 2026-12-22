import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  type Group,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipMapLinearFilter,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Plane,
  RepeatWrapping,
  ShaderMaterial,
  Uniform,
  UniformsLib,
  UniformsUtils,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { Cue, type Body, type Point, type World } from "./bindings";
import { clamp, randomSequence } from "./forge";

// A periodic height field at several scales. The height sets which flagstones
// collect rain. Its gradient gives a second, wind-driven capillary wave.
export function turbulence() {
  const size = 256,
    random = randomSequence(6291);
  const heights = new Float32Array(size * size);
  for (let n = 4; n <= size; n *= 2) {
    const source = Float32Array.from({ length: n * n }, random);
    const at = (x: number, y: number) => source[(y % n) * n + (x % n)];
    const weight = 0.52 * Math.pow(n / 4, -0.83);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const u = (x * n) / size,
          v = (y * n) / size,
          a = Math.floor(u),
          b = Math.floor(v);
        let f = u - a,
          g = v - b;
        f = f * f * (3 - 2 * f);
        g = g * g * (3 - 2 * g);
        heights[x + y * size] +=
          ((at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) +
            (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g) *
          weight;
      }
  }
  const data = new Uint8Array(size * size * 4);
  const height = (x: number, y: number) => heights[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const j = (x + y * size) * 4;
      data[j] = 255 * clamp(height(x, y));
      data[j + 1] = 255 * clamp(0.5 + 9 * (height(x + 1, y) - height(x - 1, y)));
      data[j + 2] = 255 * clamp(0.5 + 9 * (height(x, y + 1) - height(x, y - 1)));
      data[j + 3] = 255 * random();
    }
  const field = new DataTexture(data, size, size);
  field.minFilter = LinearMipMapLinearFilter;
  field.magFilter = LinearFilter;
  field.generateMipmaps = true;
  field.wrapS = field.wrapT = RepeatWrapping;
  field.needsUpdate = true;
  return field;
}

const vertexShader = /* glsl */ `
  #include <common>
  #include <shadowmap_pars_vertex>
  uniform mat4 mirrorMatrix;
  varying vec3 projected;
  varying vec2 stoneUv;
  varying vec3 world;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position,1.);
    vec4 mvPosition = viewMatrix * worldPosition;
    vec3 transformedNormal = normalMatrix*normal;
    #include <shadowmap_vertex>
    vec4 reflected=mirrorMatrix*worldPosition;
    projected=reflected.xyw;
    stoneUv=uv;
    world=worldPosition.xyz;
    gl_Position=projectionMatrix*mvPosition;
  }
`;
const fragmentShader = /* glsl */ `
  #include <common>
  #include <packing>
  #include <lights_pars_begin>
  #include <shadowmap_pars_fragment>
  #include <shadowmask_pars_fragment>
  varying vec3 projected;
  varying vec2 stoneUv;
  varying vec3 world;
  uniform sampler2D mirrorMap;
  uniform vec2 area;
  uniform sampler2D stone;
  uniform sampler2D detail;
  uniform sampler2D puddles;
  uniform vec4 contacts[6];
  uniform vec4 wake[8];
  uniform vec4 lamp;
  uniform vec4 glint;
  uniform float vTime;
  uniform float blaze;
  uniform float discharge;

  vec2 drops(vec2 uv) {
    vec2 cell=floor(uv);
    vec3 key=fract(cell.xyx*vec3(.1031,.1030,.0973));
    key+=dot(key,key.yzx+33.33);
    vec3 noise=fract((key.xxy+key.yzz)*key.zyx);
    float age=fract(noise.z+vTime*(.88+noise.y));
    vec2 v=fract(uv)-.5-.38*(noise.xy-.5);
    float r=length(v);
    float d=abs(r-age*.31);
    float a=max(0.,1.-d*17.)*(1.-age);
    return v*33.*a*a*sign(r-age*.31);
  }

  void main(){
    vec3 eye=cameraPosition-world;
    float dist=length(eye);
    vec3 V=eye/dist;
    vec2 p=world.xz;
    float r=length(p);
    vec3 base=texture2D(stone,stoneUv).rgb;
    float raised=smoothstep(.015,.13,base.r-base.b*.69);
    vec2 texel=1./vec2(textureSize(stone,0));
    vec2 slope=base.rr-vec2(texture2D(stone,stoneUv+texel*vec2(1.,0.)).r,texture2D(stone,stoneUv-texel*vec2(0.,1.)).r);
    vec4 cracks=texture2D(detail,p*.0029);
    vec4 field=texture2D(puddles,p*.0016);
    vec4 rough=texture2D(puddles,p*.0057);
    vec4 waves=texture2D(puddles,p*vec2(.003,.006)+vTime*vec2(-.042,.024));
    float level=field.r*.64+rough.r*.36+base.r*.32;
    float wet=(1.-smoothstep(.425,.628,level))*(1.-.59*raised);
    vec2 wind=waves.gb-.5+(texture2D(puddles,p*.009-vec2(.048,.033)*vTime).gb-.5)*.47;
    vec2 ripple=drops(p*.029)*.41+drops(p*.047+.23)*.36;
    float footprint=1.;
    for(int i=0;i<6;i++){
      vec2 delta=p-contacts[i].xy;
      float shade=max(0.,1.-dot(delta,delta)*contacts[i].w);
      footprint*=1.-shade*shade*contacts[i].z;
    }
    for(int i=0;i<8;i++){
      vec2 v=p-wake[i].xy;
      float age=wake[i].z;
      if(age>=1.)continue;
      float radius=age*wake[i].w;
      float d=length(v)-radius;
      float attenuation=max(0.,1.-abs(d)*.048)*max(0.,1.-age);
      ripple+=v/(1.+radius)*attenuation*attenuation*sin(d*.63)*5.;
    }
    float shadow=getShadowMask();
    vec2 n=clamp(1.42*slope+(.5-cracks.rg)*.6,vec2(-.36),vec2(.36))*(1.-wet*.87);
    n+=(wind*.029+ripple*.015)*(.3+wet*.7);
    vec3 N=normalize(vec3(n.x,1.,n.y));
    vec3 L=normalize(vec3(.43,.61,-1.));
    vec3 H=normalize(V+L);
    vec3 key=mix(vec3(.7,.9,1.08),vec3(1.36,.44,.21),blaze)*(1.+discharge);
    float gloss=max(0.,dot(H,N));
    float spec=pow(gloss,85.)*.21+pow(gloss,656.)*.5;
    vec3 albedo=mix(base*vec3(.49,.58,.66),base*vec3(1.31,.79,.35),raised);
    vec3 col=albedo*(.23+key*(.32+max(0.,dot(L,N))*shadow)*.83)*(1.-.63*wet);
    col+=key*spec*(.15+raised)*shadow;

    vec2 mirrorUV=projected.xy/projected.z*.5+.5;
    float grazing=1.-max(0.,dot(N,V));
    float fresnel=.105+.89*grazing*grazing*grazing*grazing;
    vec2 dev=n*vec2(.143,.202)+wind*vec2(.006,.009);
    mirrorUV=clamp(mirrorUV+dev,vec2(.004,.017),vec2(.996,.983))*area;
    vec2 blur=vec2(.00072,.012)*(1.-wet*.78)*area;
    vec3 reflected=texture2D(mirrorMap,mirrorUV).rgb*.5;
    reflected+=.25*(texture2D(mirrorMap,mirrorUV+blur).rgb+texture2D(mirrorMap,mirrorUV-blur).rgb);
    col+=reflected*(.13+wet*.87)*fresnel*(.84+.21*shadow);
    // The braziers light the rim even when outside the reflection frustum.
    float angle=atan(p.x,p.y);
    vec2 nearest=vec2(sin((floor(angle*1.90986)+.5)*.523599),cos((floor(angle*1.90986)+.5)*.523599))*1037.;
    vec2 delta=p-nearest;
    float fire=clamp(1.-dot(delta,delta)/76500.,0.,1.);
    col+=vec3(1.,.26,.061)*fire*fire*(.18+.21*rough.r)*(.96+.07*sin(12.*vTime+angle*8.));
    vec3 beam=lamp.xyz-world;
    float falloff=max(0.,1.-dot(beam,beam)/196000.);
    col+=glint.rgb*lamp.w*falloff*falloff*(.15+pow(max(0.,dot(N,normalize(V+normalize(beam)))),92.)*.85);
    col*=footprint*(1.-.46*smoothstep(918.,1046.,r));
    col+=mix(vec3(.022,.035,.049),vec3(.07,.023,.019),blaze)*smoothstep(556.,1960.,dist);
    gl_FragColor=vec4(col,1.);
  }
`;

const plane = new Plane(),
  up = new Vector3(0, 1, 0),
  clip = new Vector4(),
  q = new Vector4(),
  direction = new Vector3();

export class Terrace {
  readonly floor;
  private readonly lens = new PerspectiveCamera();
  private readonly reflections: { mesh: Mesh; full: BufferGeometry; mirror: BufferGeometry }[] = [];
  private readonly reflected = new Uniform(new Matrix4());
  private readonly area = new Uniform(new Vector2(1, 1));
  private readonly contacts = Array.from({ length: 6 }, () => new Vector4());
  private readonly rings = Array.from({ length: 8 }, () => new Vector4(0, 0, 2, 0));
  private readonly image;
  private readonly lamp = new Vector4();
  private readonly glint = new Vector4();
  private head = 0;
  private readonly clock = new Uniform(0);
  private readonly phase = new Uniform(0);
  private readonly discharge = new Uniform(0);
  constructor(scene: Scene, renderer: WebGLRenderer, stone: Texture, detail: Texture, field: Texture) {
    this.image = new WebGLRenderTarget(2, 2, {
      type: renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : undefined,
    });
    this.floor = new Mesh(
      new CircleGeometry(1048, 160),
      new ShaderMaterial({
        lights: true,
        uniforms: {
          ...UniformsUtils.clone(UniformsLib.lights),
          mirrorMatrix: this.reflected,
          mirrorMap: new Uniform(this.image.texture),
          area: this.area,
          stone: new Uniform(stone),
          detail: new Uniform(detail),
          puddles: new Uniform(field),
          contacts: new Uniform(this.contacts),
          wake: new Uniform(this.rings),
          vTime: this.clock,
          blaze: this.phase,
          discharge: this.discharge,
          lamp: new Uniform(this.lamp),
          glint: new Uniform(this.glint),
        },
        vertexShader,
        fragmentShader,
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    scene.add(this.floor);
  }
  // Puddles only resolve a few dozen pixels per actor. Build a second
  // index buffer for those silhouettes at load time. Reuse the original
  // vertices, UVs and joint weights so the two poses stay in lockstep.
  reflect(root: Group) {
    root.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || !mesh.layers.test(this.lens.layers)) return;
      const full: BufferGeometry = mesh.geometry;
      const index = full.index;
      if (!index || index.count < 4500) return;
      const p = full.getAttribute("position");
      const xyz = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        xyz[i * 3] = p.getX(i);
        xyz[i * 3 + 1] = p.getY(i);
        xyz[i * 3 + 2] = p.getZ(i);
      }
      const triangles = Math.ceil((index.count / 3) * 0.18);
      const [reduced] = MeshoptSimplifier.simplify(
        new Uint32Array(index.array),
        xyz,
        3,
        3 * triangles,
        0.009,
        ["Permissive", "Prune"],
      );
      if (!reduced.length || reduced.length >= index.count) return;
      const mirror = new BufferGeometry();
      for (const [name, attribute] of Object.entries(full.attributes)) mirror.setAttribute(name, attribute);
      mirror.setIndex(new BufferAttribute(p.count <= 65535 ? new Uint16Array(reduced) : reduced, 1));
      this.reflections.push({ mesh, full, mirror });
    });
  }
  resize(width: number, height: number, cheap: boolean) {
    const scale = Math.min(cheap ? 0.29 : 0.44, (cheap ? 352 : 664) / Math.max(width, height));
    this.image.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  }
  resolution(scale: number) {
    const { width, height, viewport } = this.image;
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    viewport.set(0, 0, w, h);
    this.area.value.set(w / width, h / height);
  }
  reset() {
    for (const ring of this.rings) ring.z = 2;
  }
  disturb(kind: number, x: number, z: number, amount: number) {
    const impact = kind === Cue.slam || kind === Cue.wave || kind === Cue.storm;
    if (
      kind !== Cue.step &&
      !impact &&
      kind !== Cue.land &&
      kind !== Cue.dodge &&
      kind !== Cue.spear &&
      kind !== Cue.scrape
    )
      return;
    const ring = this.rings[this.head++ % this.rings.length];
    ring.set(x, z, 0, impact ? 346 : kind === Cue.step ? 64 + amount * 62 : 137);
  }
  private shade(body: Body, index: number, size: number, altitude: number) {
    const foot = (p: Point, i: number) => {
      const weight = clamp(1 + (p.y / size + 8) / 26);
      this.contacts[i].set(
        p.x + body.face.x * 5 * size,
        p.z + body.face.z * 5 * size,
        0.87 * weight,
        1 / (size * 31) ** 2,
      );
    };
    foot(body.foot, index);
    foot(body.otherFoot, index + 1);
    this.contacts[index + 2].set(
      body.hip.x,
      body.hip.z,
      0.52 * clamp(1 + altitude / (size * 156)),
      1 / (size * 86) ** 2,
    );
  }
  draw(
    renderer: WebGLRenderer,
    scene: Scene,
    view: PerspectiveCamera,
    w: World,
    t: number,
    dt: number,
    lightning: number,
  ) {
    const s = w.frame;
    this.shade(w.player, 0, 1, s.y);
    this.shade(w.saint, 3, 2.36, s.by);
    for (const ring of this.rings) ring.z = Math.min(2, ring.z + dt);
    this.clock.value = t;
    this.phase.value = s.blaze;
    this.discharge.value = lightning;
    const tip = w.saint.tip;
    const heat = s.wind ? clamp(s.elapsed / s.wind) * clamp((s.wind + s.strike - s.elapsed) * 4) : 0;
    this.lamp.set(tip.x, -tip.y, tip.z, heat * 0.84);
    this.glint.set(1, 0.14, 0.029, 1);

    // Reflect the camera through the waterline, then move its near clipping
    // plane onto the surface. Otherwise the piers BELOW the terrace obscure
    // the reflected actors as the camera approaches the edge.
    const mirror = this.lens;
    mirror.position.copy(view.position).reflect(up);
    view.getWorldDirection(direction);
    mirror.lookAt(direction.reflect(up).add(mirror.position));
    mirror.updateMatrixWorld();
    const projection = mirror.projectionMatrix.copy(view.projectionMatrix);
    this.reflected.value.multiplyMatrices(projection, mirror.matrixWorldInverse);
    const e = projection.elements;
    plane.set(up, 0).applyMatrix4(mirror.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q.set(Math.sign(clip.x) / e[0], Math.sign(clip.y) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    mirror.projectionMatrixInverse.copy(projection).invert();
    // Only the reflection pass omits the paving.
    this.floor.visible = false;
    for (const part of this.reflections) part.mesh.geometry = part.mirror;
    try {
      renderer.setRenderTarget(this.image);
      renderer.render(scene, mirror);
    } finally {
      for (const part of this.reflections) part.mesh.geometry = part.full;
      this.floor.visible = true;
    }
  }
  dispose() {
    for (const part of this.reflections) part.mirror.dispose();
    this.image.dispose();
  }
}
