import {
  Color,
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
  Sphere,
  Vector3,
} from "three";
import { randomSequence, tau } from "../vespers/forge";
import { field, islands, orchard, bridges, type Walkfield } from "./places";
import { air } from "./surfaces";
import type { Workshop } from "./workshop";

const shared = /*glsl*/ `
  ${air}
  uniform sampler2D trail, irradiance;
  uniform vec4 ring;
  uniform vec3 sunrise;
  vec4 memory(vec2 at){return textureLod(trail,(at+vec2(64.,70.))/128.,0.);}
  float gust(vec2 at){
    return textureLod(noise,at*.021-hour*vec2(.031,.013),0.).r*1.25+
           .35*textureLod(noise,at*.078-hour*vec2(.066,.04),0.).g-.62;
  }
  vec3 lamplight(vec2 at,vec4 woken){
    float hot=textureLod(irradiance,(at+vec2(64.,70.))/128.,0.).r;
    vec3 c=vec3(.13,.2,.31)*(1.-.35*indoors)+vec3(1.5,.62,.2)*hot*hot*1.7;
    c+=vec3(1.5,.92,.42)*woken.b*woken.b*.8;
    return c+dawn*vec3(1.15,.74,.5);
  }
`;

// One small plant: six petals around a stamen, a stem and three leaves.
function bloom() {
  const xyz: number[] = [],
    kind: number[] = [],
    index: number[] = [];
  function strip(points: number[][], k: number) {
    const a = xyz.length / 3;
    for (const [x, y, z, along] of points) {
      xyz.push(x, y, z);
      kind.push(k, along);
    }
    index.push(a, a + 1, a + 2, a, a + 2, a + 3);
  }
  for (let i = 0; i < 6; i++) {
    const t = (tau * i) / 6,
      s = Math.sin(t),
      c = Math.cos(t);
    const p = (r: number, side: number, y: number, along: number) => [
      s * r + c * side,
      1 + y,
      c * r - s * side,
      along,
    ];
    strip([p(0.03, 0, 0, 0), p(0.3, 0.17, 0.1, 0.6), p(0.52, 0, 0.13, 1), p(0.3, -0.17, 0.1, 0.6)], 1);
  }
  strip(
    [
      [-0.07, 1.03, 0, 1],
      [0, 1.03, -0.07, 1],
      [0.07, 1.03, 0, 1],
      [0, 1.03, 0.07, 1],
    ],
    2,
  );
  strip(
    [
      [-0.018, 0, 0, 0],
      [0.018, 0, 0, 0],
      [0.012, 1, 0, 1],
      [-0.012, 1, 0, 1],
    ],
    0,
  );
  for (let i = 0; i < 3; i++) {
    const t = 1 + (tau * i) / 3,
      s = Math.sin(t),
      c = Math.cos(t);
    strip(
      [
        [0, 0, 0, 0],
        [s * 0.3 + c * 0.07, 0.3, c * 0.3 - s * 0.07, 0.6],
        [s * 0.66, 0.42, c * 0.66, 1],
        [s * 0.3 - c * 0.07, 0.3, c * 0.3 + s * 0.07, 0.6],
      ],
      0,
    );
  }
  return { xyz, kind, index };
}

const palettes = {
  road: [0xf4f0ff, 0xaec8ff, 0xffe3b0, 0xc9b6ff],
  court: [0xeef6ff, 0x9fd6ff, 0xfff2cf, 0xb7bcff],
  grove: [0xd6f1ff, 0x86d9ff, 0xfffbe8, 0x9db8ff],
  field: [0xffd37a, 0xff9f7d, 0xfff0cf, 0xf7b3c4],
  nave: [0xffe7b8, 0xd8ccff, 0xffffff, 0xffc99a],
};

// Seeds wait in the paving all over the island. They open only where the
// ground has been woken, a moment after the footstep has passed.
export function flora(w: Workshop, ground: Walkfield) {
  const random = randomSequence(90121);
  const { xyz, kind, index } = bloom();
  const position = new Float32BufferAttribute(xyz, 3),
    part = new Float32BufferAttribute(kind, 2);
  const beds = new Map<string, { anchor: number[]; tint: number[] }>();
  const color = new Color();
  const patch = (x: number, z: number) =>
    Math.sin(x * 0.83 + 1.7 * Math.sin(z * 0.41)) + Math.sin(z * 0.97 + 1.3 * Math.sin(x * 0.53));

  function sow(x: number, z: number) {
    const margin = ground.clearance(x, z);
    if (margin < -0.44) return;
    const grove = Math.hypot(x - orchard.x, z - orchard.z),
      meadow = Math.hypot(x - field.x, z - field.z);
    if (grove < 8.8 || meadow < 11.4) return;
    const inside = z < -26 && Math.abs(x) < 11;
    // Thick along the parapets, scattered through the open paving.
    const chance = (margin < 0.62 ? 0.95 : margin < 1.35 ? 0.4 : 0.105) * (0.48 + 0.33 * patch(x, z));
    if (random() > chance * (inside ? 0.8 : 1)) return;
    const palette = inside
      ? palettes.nave
      : grove < 26
        ? palettes.grove
        : meadow < 26
          ? palettes.field
          : z < 13
            ? palettes.court
            : palettes.road;
    const key = Math.floor(x / 15) + "," + Math.floor(z / 15);
    let bed = beds.get(key);
    if (!bed) beds.set(key, (bed = { anchor: [], tint: [] }));
    const size = 0.115 + 0.17 * random() ** 1.6;
    bed.anchor.push(x, ground.height(x, z) - 0.03, z, size);
    const drift = Math.floor((patch(x * 0.6, z * 0.6) + 2 + random() * 1.4) * 1.1) % 4;
    color.setHex(palette[Math.max(0, drift)]);
    bed.tint.push(color.r, color.g, color.b, random());
  }
  for (const { x, z, r } of islands)
    for (let i = 0; i < r * r * 26; i++) {
      const a = tau * random(),
        d = (r - 0.3) * Math.sqrt(random());
      sow(x + d * Math.sin(a), z + d * Math.cos(a));
    }
  for (const b of bridges)
    for (let i = 0; i < b.len * b.w * 11; i++) sow(...b.at(b.len * random(), b.w * (random() - 0.5)));
  for (let i = 0; i < 6200; i++) sow(21 * (random() - 0.5), -26.5 - 34 * random());

  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: w.lighting.uniforms,
    vertexShader: /*glsl*/ `
      ${shared}
      attribute vec2 part;
      attribute vec4 anchor, tint;
      varying vec3 light;
      void main(){
        vec4 woken=memory(anchor.xz);
        float grown=smoothstep(.12+.5*tint.a,.42+.5*tint.a,woken.r);
        float open=smoothstep(.35,1.,grown);
        float size=anchor.w*grown*(1.+.42*sin(grown*3.14159));
        float turn=tint.a*41.;
        vec3 v=position;
        if(part.x>.5){
          // Petals begin folded around the bud, then fall outward.
          v.y=1.+(v.y-1.)*open+(1.-open)*length(v.xz)*.9;
          v.xz*=.16+.84*open;
        }
        v.xz=mat2(cos(turn),-sin(turn),sin(turn),cos(turn))*v.xz;
        v.y*=1.1+.9*fract(tint.a*7.3);
        vec3 p=anchor.xyz+v*size;
        float breeze=gust(anchor.xz);
        p.xz+=vec2(.82,.3)*breeze*v.y*v.y*size*.32;
        vec2 away=p.xz-cameraPosition.xz;
        p.xz+=away/max(.2,length(away))*.13*v.y*size*4.*(1.-smoothstep(.25,.95,length(away)));
        vec3 lit=lamplight(anchor.xz,woken);
        vec3 leaf=mix(vec3(.018,.06,.04),vec3(.06,.18,.09),part.y);
        vec3 petal=tint.rgb*mix(.42,1.,part.y);
        vec3 c=part.x<.5?leaf*(lit*1.6+.1):petal*lit*1.15;
        // Newly opened flowers hold the light that woke them.
        float held=.17+1.7*woken.g*woken.g+.12*sin(hour*1.3+tint.a*60.);
        held+=1.5*exp(-abs(length(anchor.xz-ring.xy)-ring.z)*.8)*ring.w;
        if(part.x>.5&&part.x<1.5)c+=petal*held*(.35+.85*part.y)*(1.-.55*dawn);
        if(part.x>1.5)c+=vec3(1.9,1.12,.36)*(.45+held);
        light=haze(c,p);
        gl_Position=grown<.004?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /*glsl*/ `
      varying vec3 light;
      void main(){gl_FragColor=vec4(light,1.);}
    `,
  });
  let count = 0;
  for (const { anchor, tint } of beds.values()) {
    const g = new InstancedBufferGeometry();
    g.setAttribute("position", position);
    g.setAttribute("part", part);
    g.setIndex(index);
    g.setAttribute("anchor", new InstancedBufferAttribute(new Float32Array(anchor), 4));
    g.setAttribute("tint", new InstancedBufferAttribute(new Float32Array(tint), 4));
    const n = (g.instanceCount = anchor.length / 4);
    count += n;
    const mid = new Vector3();
    for (let i = 0; i < n; i++) mid.add(new Vector3(anchor[i * 4], anchor[i * 4 + 1], anchor[i * 4 + 2]));
    mid.divideScalar(n);
    g.boundingSphere = new Sphere(mid, 12.5);
    const mesh = new Mesh(g, material);
    w.scene.add(mesh);
    w.keep(mesh, mid.x, mid.z, 41);
  }
  return count;
}

// A deep meadow of single curved blades. The wind crosses it in long
// visible waves and the stems part around whoever is walking through.
export function meadow(w: Workshop) {
  const { x, z, h } = field,
    random = randomSequence(55117);
  const xyz: number[] = [],
    index: number[] = [];
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const t = i / steps,
      half = 1 - t * t * 0.72;
    xyz.push(-half, t, 0, half, t, 0);
    if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  }
  xyz.push(0, 1, 0);
  index.push(2 * steps - 2, 2 * steps - 1, 2 * steps);
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: w.lighting.uniforms,
    vertexShader: /*glsl*/ `
      ${shared}
      attribute vec4 anchor, lean;
      varying vec3 light;
      void main(){
        float t=position.y;
        vec2 dir=vec2(sin(lean.x),cos(lean.x));
        vec4 woken=memory(anchor.xz);
        float tall=anchor.w*(.74+.42*woken.r);
        float wind=gust(anchor.xz);
        vec2 sway=dir*lean.y+vec2(.93,.36)*(wind*.95+.1+.07*sin(hour*3.1+lean.z*40.));
        vec2 away=anchor.xz-cameraPosition.xz;
        float near=1.-smoothstep(.3,1.5,length(away));
        sway+=away/max(.15,length(away))*near*1.15;
        float k=t*t;
        vec3 p=anchor.xyz;
        p.xz+=sway*k*tall*.74;
        p.y+=t*tall*(1.-.24*dot(sway,sway)*t)*(1.-.45*near);
        p.xz+=vec2(dir.y,-dir.x)*position.x*(.0095+.007*lean.z)*(1.+.02*length(away));
        vec3 lit=lamplight(anchor.xz,woken);
        vec3 root=vec3(.018,.028,.02), tip=mix(vec3(.42,.31,.13),vec3(.62,.5,.24),lean.z);
        tip=mix(tip,vec3(.16,.27,.15),step(.72,fract(lean.z*9.)));
        vec3 c=mix(root,tip,t*sqrt(t));
        // Backlit tips brighten as each wave of wind lays them over.
        vec3 view=normalize(p-cameraPosition);
        float through=pow(max(0.,dot(view,normalize(vec3(.42,.15,-.8)))),3.);
        float crest=smoothstep(.02,.42,wind)*t;
        vec3 sky=mix(vec3(.34,.34,.52),vec3(1.9,1.12,.55),max(dawn,.42));
        c*=lit*1.3+sky*(.18+.85*through+.55*crest);
        c+=vec3(1.35,.78,.24)*t*t*(.24*woken.g+.9*exp(-abs(length(anchor.xz-ring.xy)-ring.z)*.8)*ring.w);
        light=haze(c,p);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /*glsl*/ `
      varying vec3 light;
      void main(){gl_FragColor=vec4(light,1.);}
    `,
  });
  // Quadrants let the frustum drop the part of the field behind you.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      const anchor: number[] = [],
        lean: number[] = [];
      for (let i = 0; i < 9400; i++) {
        const u = sx * random() * 12.3,
          v = sz * random() * 12.3,
          r = Math.hypot(u, v);
        if (r > 12.25 || r < 1.5) continue;
        // A trodden line crosses the meadow and circles the sword.
        const path = Math.min(Math.abs(v + u * 0.31), v < 0 ? Math.abs(u) : 9, Math.abs(r - 4.9) + 0.2);
        if (path < 0.62 && random() < 0.86) continue;
        const edge = Math.min(1, 0.4 + path * 0.42);
        anchor.push(x + u, h - 0.05, z + v, (0.36 + random() * 0.55) * edge);
        lean.push(random() * tau, 0.12 + random() * 0.5, random(), 0);
      }
      const g = new InstancedBufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(xyz, 3));
      g.setIndex(index);
      g.setAttribute("anchor", new InstancedBufferAttribute(new Float32Array(anchor), 4));
      g.setAttribute("lean", new InstancedBufferAttribute(new Float32Array(lean), 4));
      g.instanceCount = anchor.length / 4;
      g.boundingSphere = new Sphere(new Vector3(x + sx * 6, h + 0.5, z + sz * 6), 9.6);
      const mesh = new Mesh(g, material);
      w.scene.add(mesh);
      w.keep(mesh, x + sx * 6, z + sz * 6, 50);
    }
}
