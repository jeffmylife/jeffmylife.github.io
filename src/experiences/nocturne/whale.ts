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
import { clamp, mix, tau } from "../vespers/forge";
import { mirrorLayer, type Lighting } from "./lighting";
import { air } from "./surfaces";

// Head to tail: position, half width, half height, centre height.
const hull = [
  [0, 0.007, 0.005, -0.014],
  [0.012, 0.028, 0.018, -0.013],
  [0.045, 0.047, 0.034, -0.01],
  [0.1, 0.06, 0.046, -0.007],
  [0.17, 0.074, 0.064, -0.006],
  [0.25, 0.084, 0.077, -0.005],
  [0.34, 0.088, 0.082, -0.002],
  [0.44, 0.083, 0.078, 0.001],
  [0.55, 0.069, 0.068, 0.004],
  [0.66, 0.051, 0.055, 0.007],
  [0.77, 0.032, 0.041, 0.009],
  [0.86, 0.018, 0.029, 0.01],
  [0.93, 0.011, 0.019, 0.01],
  [1, 0.005, 0.006, 0.01],
];
const length = 47;

function profile(s: number) {
  let i = 0;
  while (i < hull.length - 2 && s > hull[i + 1][0]) i++;
  const a = hull[Math.max(0, i - 1)],
    b = hull[i],
    c = hull[i + 1],
    d = hull[Math.min(hull.length - 1, i + 2)];
  const t = (s - b[0]) / (c[0] - b[0]);
  return [1, 2, 3].map(
    (k) =>
      b[k] +
      0.5 *
        t *
        (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k]))),
  );
}

// `skin` is head-to-tail, around the girth, part, and distance along a fin.
function anatomy() {
  const xyz: number[] = [],
    skin: number[] = [],
    faces: number[] = [];
  const rows = 74,
    around = 40;
  for (let j = 0; j <= rows; j++) {
    const s = (j / rows) ** 1.12;
    const [a, b, y] = profile(s);
    for (let i = 0; i <= around; i++) {
      const t = (tau * i) / around;
      const c = Math.cos(t),
        up = Math.sin(t);
      // A broad flat rostrum, a full pleated throat and a keeled tail.
      const throat = up < 0 ? 1 + 0.24 * Math.exp(-(((s - 0.2) / 0.13) ** 2)) : 1 - 0.18 * Math.exp(-s * 13);
      const square = 1 + 0.07 * Math.sin(2 * t) ** 2;
      const pleat =
        up < -0.12 ? 0.018 * Math.cos(t * 44) * clamp((0.52 - s) * 9) * clamp((s - 0.03) * 24) : 0;
      xyz.push(a * c * square, y + b * up * throat * (1 + pleat), s - 0.42);
      skin.push(s, i / around, 0, 0);
      if (j && i) {
        const k = xyz.length / 3 - 1;
        faces.push(k, k - 1, k - around - 2, k, k - around - 2, k - around - 1);
      }
    }
  }
  // Fins are thin lofted blades with a rounded leading edge.
  function fin(points: number[][], part: number, n = 9) {
    const base = xyz.length / 3;
    for (const [j, [x, y, z, chord, thick, s]] of points.entries()) {
      for (let i = 0; i < n; i++) {
        const t = (tau * i) / n;
        const u = Math.cos(t) * 0.5;
        xyz.push(x, y + Math.sin(t) * thick * (0.75 - u * 0.5), z + u * chord);
        skin.push(s, i / n, part, j / (points.length - 1));
        if (j) {
          const a = base + j * n + i,
            b = base + j * n + ((i + 1) % n);
          faces.push(a, b, b - n, a, b - n, a - n);
        }
      }
    }
  }
  for (const side of [-1, 1]) {
    const arm: number[][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const chord = 0.062 * (1 - t * 0.52) * Math.sqrt(1 - t ** 5 * 0.995) * (1 + 0.075 * Math.sin(t * 34));
      arm.push([
        side * (0.03 + 0.271 * t),
        -0.026 - 0.061 * t - 0.03 * t * t,
        -0.155 + 0.02 * t + 0.125 * t * t,
        chord,
        0.0088 * (1 - 0.72 * t),
        0.27,
      ]);
    }
    fin(arm, side);
    const fluke: number[][] = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      fluke.push([
        side * (0.002 + 0.152 * t),
        0.01 + 0.007 * Math.sin(t * 3.1),
        0.557 + 0.012 * t + 0.083 * t ** 2.2,
        mix(0.074, 0.006, t ** 0.92) + 0.018 * Math.sin(t * 3.14),
        0.0067 * (1 - 0.8 * t),
        0.985,
      ]);
    }
    fin(fluke, 2 * side);
  }
  const dorsal: number[][] = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    dorsal.push([0, 0.049 + 0.03 * t, 0.245 + 0.034 * t, 0.063 * (1 - t) + 0.004, 0.0045, 0.67]);
  }
  fin(dorsal, 0, 7);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute("skin", new Float32BufferAttribute(skin, 4));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  // Close the shading seam along the flank.
  const n = geometry.attributes.normal;
  for (let j = 0; j <= rows; j++) {
    const a = j * (around + 1),
      b = a + around;
    const x = n.getX(a) + n.getX(b),
      y = n.getY(a) + n.getY(b),
      z = n.getZ(a) + n.getZ(b),
      l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  return geometry;
}

export class Whale {
  readonly position = new Vector3();
  readonly heading = new Vector3(1, 0, 0);
  private readonly pulse = new Uniform(-1);
  private readonly bend = new Uniform(0);
  private readonly wave = new Uniform(0);
  private readonly awake = new Uniform(0);
  private readonly mesh;
  private angle = -0.92;
  private pulseAt = -10;
  private stroke = 0;

  constructor(scene: Scene, lighting: Lighting) {
    const material = new ShaderMaterial({
      transparent: true,
      side: DoubleSide,
      uniforms: {
        ...lighting.uniforms,
        pulse: this.pulse,
        bend: this.bend,
        wave: this.wave,
        awake: this.awake,
      },
      vertexShader: /*glsl*/ `
        attribute vec4 skin;
        uniform float bend, wave;
        varying vec3 p, n;
        varying vec4 body;
        void lean(inout vec3 v,inout vec3 m,vec3 pivot,float a,bool vertical){
          float c=cos(a), s=sin(a);
          v-=pivot;
          if(vertical){v.yz=mat2(c,s,-s,c)*v.yz;m.yz=mat2(c,s,-s,c)*m.yz;}
          else{v.xy=mat2(c,s,-s,c)*v.xy;m.xy=mat2(c,s,-s,c)*m.xy;}
          v+=pivot;
        }
        void main(){
          vec3 v=position, m=normal;
          float part=skin.z, along=skin.w, s=skin.x;
          body=skin;
          float beat=wave;
          if(abs(part)==1.){
            // The long arms scull late behind the body, tip last.
            float a=sign(part)*(.13+.29*sin(beat-1.2-along*1.15)*(.35+.65*along));
            lean(v,m,vec3(.062*sign(part),-.03,v.z),a,false);
          }
          if(abs(part)==2.) lean(v,m,vec3(0.,.01,.55),.46*sin(beat-3.55-along*.5),true);
          // A travelling wave deepens toward the flukes.
          float reach=smoothstep(.2,1.,s);
          float ph=beat-s*2.9;
          v.y+=(.052*reach*reach+.006)*sin(ph);
          float slope=(.104*reach*1.25*sin(ph)-2.9*.052*reach*reach*cos(ph));
          m.z-=m.y*slope;
          float turn=(s-.42)*bend;
          float c=cos(turn), q=sin(turn);
          v.x+=(1.-c)/bend;
          m.xz=mat2(c,-q,q,c)*m.xz;
          vec4 w=modelMatrix*vec4(v,1.);
          p=w.xyz;
          n=normalize(mat3(modelMatrix)*m);
          gl_Position=projectionMatrix*viewMatrix*w;
        }
      `,
      fragmentShader: /*glsl*/ `
        ${air}
        uniform float awake, pulse;
        uniform vec3 sunrise;
        varying vec3 p, n;
        varying vec4 body;
        float hash(vec2 v){vec3 a=fract(v.xyx*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
        // Fixed stars in the hide. A few are large and named.
        vec3 constellation(vec2 at,float rows,float threshold,float size){
          vec2 cell=floor(at), f=fract(at);
          float k=hash(cell);
          if(k<threshold)return vec3(0.);
          vec2 o=.5+.3*sin(vec2(37.,71.)*k);
          float d=length(f-o)/size;
          float beat=.62+.38*sin(hour*(.8+k*2.6)+k*91.);
          float core=exp(-d*d*9.)*2.6+exp(-d*2.6)*.23;
          return core*beat*mix(vec3(.62,.86,1.35),vec3(1.5,1.12,.66),step(.72,fract(k*17.)));
        }
        void main(){
          vec3 N=normalize(n);
          vec3 ray=p-cameraPosition;
          float dist=length(ray);
          vec3 V=-ray/dist;
          if(dot(N,V)<0.)N=-N;
          float rim=pow(1.-max(0.,dot(N,V)),2.3);
          float s=body.x, a=body.y;
          float trunk=1.-step(.5,abs(body.z));
          float under=trunk*smoothstep(-.1,-.62,sin(a*6.2831853));
          vec4 silk=texture2D(noise,vec2(s*1.6-hour*.007,a*1.3)+.04*body.w);
          vec4 fine=texture2D(noise,vec2(s*4.7,a*3.1+hour*.004));
          float cloud=smoothstep(.38,.82,silk.r*.7+fine.g*.42);
          vec3 night=mix(vec3(.006,.017,.046),vec3(.013,.052,.098),.5+.5*N.y);
          vec3 milk=mix(vec3(.05,.29,.47),vec3(.33,.2,.52),smoothstep(.2,.75,fine.b+.35*s-.1));
          vec3 c=night+milk*cloud*(.1+.62*awake);
          float pleats=under*smoothstep(.55,.4,s)*smoothstep(.02,.08,s);
          float groove=pow(.5+.5*cos(a*6.2831853*44.),3.);
          c=mix(c,vec3(.1,.21,.32)*(.45+.8*awake)*(.52+.72*groove),pleats*.85);
          vec2 hide=vec2(s*52.,a*26.);
          vec3 lights=constellation(hide,26.,.79,.37)+.5*constellation(hide*2.13+7.,55.,.68,.42);
          if(trunk<.5)lights=constellation(vec2(body.w*13.,a*5.)+3.,5.,.7,.4);
          c+=lights*(.42+1.05*awake)*(1.-pleats*.8);
          c+=vec3(.3,.66,1.12)*rim*(.24+.95*awake);
          // The moon silvers the back. In the morning the sun takes over.
          float back=max(0.,dot(N,normalize(vec3(.42,.74,-.52))));
          c+=vec3(.12,.18,.27)*back*back*(.6+.5*awake);
          float day=max(0.,dot(N,sunrise)*.72+.28);
          vec3 pearl=mix(vec3(.2,.2,.34),vec3(.055,.11,.27),smoothstep(-.6,.5,N.y))*(.5+.9*silk.r);
          pearl=mix(pearl,vec3(.62,.5,.52)*(.5+.6*groove),pleats*.8);
          pearl+=vec3(1.6,.74,.3)*pow(day,4.)*.62+vec3(1.7,.92,.56)*rim*rim*.9;
          c=mix(c,pearl+lights*.75+.4*milk*cloud,dawn*.86);
          // Each star that joins runs once from head to tail.
          float sweep=exp(-pow((s-pulse)*9.,2.));
          c+=vec3(2.4,1.72,.86)*sweep*(.22+.9*rim+lights*.6);
          // A small, kind eye, low behind the corner of the mouth.
          vec2 eye=vec2((s-.148)*47.,min(abs(a-.968),abs(a-.532))*24.);
          float iris=length(eye);
          if(trunk>.5){
            c*=1.-.86*(1.-smoothstep(.3,.46,iris));
            c+=vec3(1.5,1.24,.8)*smoothstep(.115,.03,length(eye-vec2(.08,.06)))*(1.+awake);
            c+=vec3(.5,.72,.95)*.3*(1.-smoothstep(.03,.09,abs(iris-.42)));
          }
          float f=clamp(extinction(dist)*.34,0.,.55);
          c=mix(c,skyColor()*1.1,f);
          float solid=mix(.5,.97,max(awake,dawn));
          gl_FragColor=vec4(c,clamp(solid+rim*.45+dot(lights,vec3(.3)),0.,1.));
        }
      `,
    });
    this.mesh = new Mesh(anatomy(), material);
    this.mesh.scale.setScalar(length);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(mirrorLayer);
    this.mesh.renderOrder = 7;
    this.mesh.rotation.order = "YXZ";
    scene.add(this.mesh);
  }

  // Begin the flight on the far side of the island, turning north.
  launch() {
    this.angle = 0.36;
  }
  receive(t: number) {
    this.pulseAt = t;
  }

  // Loose circles over the ruins, always banked into the turn. `lift`
  // carries it up through the clouds for the flight into morning.
  update(t: number, dt: number, light: number, flying: number) {
    const radius = mix(97, 68, flying),
      speed = mix(3.9, 8.6, flying);
    this.angle += (dt * speed) / radius;
    const a = this.angle;
    const y = mix(49 + 7 * Math.sin(a * 1.7 + 0.8), 55 + 5 * Math.sin(a * 1.3), flying);
    this.heading.set(-Math.sin(a), 0, Math.cos(a));
    this.position.set(Math.cos(a) * radius, y, -28 + Math.sin(a) * radius);
    this.stroke += dt * mix(0.92, 1.32, flying);
    this.wave.value = this.stroke;
    this.awake.value = light;
    this.bend.value = length / radius;
    const sweep = (t - this.pulseAt) / 2.6;
    this.pulse.value = sweep >= 0 && sweep < 1.3 ? sweep * 1.12 - 0.1 : -3;
    const m = this.mesh;
    m.position.copy(this.position);
    m.position.y += 0.9 * Math.sin(this.stroke);
    m.rotation.y = Math.atan2(-this.heading.x, -this.heading.z);
    m.rotation.x = 0.045 * Math.sin(this.stroke - 0.8) + 0.05 * Math.cos(a * 1.7 + 0.8);
    m.rotation.z = -0.24;
  }
}
