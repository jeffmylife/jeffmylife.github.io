import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from "three";
import { randomSequence, tau, type P } from "../vespers/forge";
import { cloudLight } from "./clouds";
import { air } from "./surfaces";
import { type Workshop } from "./workshop";

// The base of every tower is under the same moving bank of mist. Mix in
// cool air with distance and let the nearer buildings emerge in silhouette.
export const cityHaze = /*glsl*/ `
  ${air}
  ${cloudLight}
  uniform sampler2D wisps;
  vec3 throughMist(vec3 stone,vec3 p,float sunlight){
    vec3 ray=p-cameraPosition;
    float dist=length(ray);
    vec3 dir=ray/dist;
    float mu=max(0.,dot(dir,axis));
    float haze=smoothstep(18.,282.,dist);
    vec3 tone=skyColor();
    vec3 lit=mix(tone,mix(mix(vec3(.25,.38,.56),vec3(.58,.42,.42),mood.y),vec3(1.35,.74,.38),dawn),pow(mu,12.)*.77);

    vec2 wind=vec2(2.04,.78)*hour;
    vec2 at=p.xz-dir.xz*min(41.,dist*.17);
    vec4 vapor=texture2D(wisps,(at-wind)*.00537+dir.xz*p.y*.0131);
    vec2 eddy=(at-wind*1.42)*.0131+dir.xz*p.y*.040+vapor.gb*.097;
    float bank=vapor.r*.71+texture2D(wisps,eddy).r*.29;
    float sea=1.-smoothstep(-27.,7.,p.y-67.*(bank-.47));
    float belt=exp(-.073*abs(p.y-77.*(vapor.b-.48)+10.));
    float veil=clamp(.068+mix(.71,.6,dawn)*haze+(.57*sea+.33*belt)*(1.-.75*dawn),0.,1.);
    float silvering=(.22+.91*haze+.29*belt+.47*sea)*(.57+.61*sunlight);
    vec3 mistColor=lit*silvering;
    vec3 c=mix(stone,mistColor,veil);
    c+=lit*bank*(.05+.44*belt)*(.43+sunlight)*(1.-.8*dawn);
    // Roofs dissolve softly into the ocean of cloud around their feet.
    float shore=1.-smoothstep(-14.,mix(2.,11.,smoothstep(60.,230.,length(p.xz))),p.y+16.*(bank-.5));
    vec3 foam=mix(vec3(.05,.078,.12),mix(vec3(.4,.33,.5),vec3(1.4,.8,.5),pow(mu,3.)),dawn);
    return mix(c,foam,shore*.92);
  }
`;

const district = /*glsl*/ `
  ${cityHaze}
  uniform sampler2D brick;
  varying vec3 p;
  varying vec2 face;
  varying float keep;
  float spark(vec2 id){
    vec3 q=fract(id.xyx*vec3(.1427,.1471,.0973));
    q+=dot(q,q.yxz+37.2);
    return fract((q.x+q.y)*q.z);
  }
  void main(){
    vec3 n=normalize(cross(dFdx(p),dFdy(p)));
    float sunlit=cloudsAbove(p);
    float cells=spark(floor(face)+keep);
    vec2 u=fract(face)-.5;
    vec2 width=max(vec2(.025),fwidth(face));
    vec2 slit=vec2(.067,.284)-vec2(max(0.,u.y-.11)*.31,0.);
    vec2 aperture=1.-smoothstep(slit-width*.49,slit+width*.5,abs(u));
    float windowLight=aperture.x*aperture.y*step(mix(.952,.69,joy),cells)*step(.001,keep);
    windowLight*=smoothstep(-16.,-4.,p.y)*(.84+.16*sin(2.2*hour+cells*145.));
    float variation=.16+4.6*y709(texture2D(brick,face*.45).rgb);
    float rib=smoothstep(.344,.469,abs(u.x));
    vec3 colour=mix(mix(silver,vec3(1.,.7,.55),mood.y),vec3(17.,9.6,5.2),dawn);
    vec3 stone=mix(vec3(.0015,.0035,.006),vec3(.035,.031,.06),dawn)+colour*max(0.,dot(n,source))*(.006+.013*sunlit);
    stone*=variation*(.69+.51*rib);
    stone+=vec3(1.9,.86,.28)*windowLight*(1.-.7*dawn);
    gl_FragColor=vec4(throughMist(stone,p,sunlit),1.);
  }
`;

// Emit the side faces of tapering shafts directly. Each wall has its
// own horizontal coordinates for the lancets. Caps end at a ridge or tip.
class Silhouette {
  private xyz: number[] = [];
  private coords: number[] = [];
  private corner(p: P, u: number, lit: number) {
    this.xyz.push(...p);
    this.coords.push(u, p[1] * 0.626, lit);
  }
  private panel(a: P, b: P, c: P, d: P, lit: number) {
    const u = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) * 0.86));
    this.corner(a, 0, lit);
    this.corner(b, u, lit);
    this.corner(c, u, lit);
    this.corner(c, u, lit);
    this.corner(d, 0, lit);
    this.corner(a, 0, lit);
  }

  private point(
    x: number,
    z: number,
    r: number,
    start: number,
    crown: number,
    tip: number,
    rotation: number,
  ) {
    // Buttresses continue up the masonry and end in slender finials.
    const apex: P = [x, tip, z];
    const p = (i: number, y: number, k: number): P => [
      x + k * Math.cos(rotation + (i * tau) / 4),
      y,
      z + k * Math.sin(rotation + (i * tau) / 4),
    ];
    for (let i = 0; i < 4; i++) {
      const a = p(i, crown, r),
        b = p(i + 1, crown, r);
      this.panel(p(i, start, r * 1.36), p(i + 1, start, r * 1.36), b, a, 0);
      this.corner(a, 0, 0);
      this.corner(b, 1, 0);
      this.corner(apex, 0.5, 0);
    }
  }
  spire(
    x: number,
    z: number,
    r: number,
    roof: number,
    tip: number,
    rotation: number,
    lit: number,
    ornate = false,
    base = -57,
  ) {
    const n = ornate ? 8 : 4;
    const point = (i: number, k: number, h: number): P => {
      const a = rotation + (i * tau) / n;
      return [x + k * r * Math.sin(a), h, z + k * r * Math.cos(a)];
    };
    const pattern = Math.floor(lit * 17);
    const buttress = ornate || r > 1.67;
    const flat = !ornate && r > 1 && pattern % 4 === 0;
    const peak: P = [x, tip, z];
    const height = tip - roof;
    for (let i = 0; i < n; i++) {
      const a = point(i, 1, roof),
        b = point(i + 1, 1, roof);
      this.panel(point(i, 1.095, base), point(i + 1, 1.095, base), b, a, lit + i);
      const band = (k: number, y: number, w: number, h: number) => {
        this.panel(point(i, k, y), point(i + 1, k, y), point(i + 1, w, h), point(i, w, h), 0);
      };
      if (buttress || flat) {
        band(1.2, roof - r * 0.17, 1.16, roof + 0.12 * r);
        const fraction = flat ? 0.36 : i % 2 === 0 ? 0.53 : 0.29;
        const cap = roof + height * fraction;
        this.point(
          a[0],
          a[2],
          r * (ornate ? 0.121 : 0.156),
          roof - r * 3,
          cap - height * 0.22,
          cap,
          rotation,
        );
      }
      if (flat) {
        band(0.92, roof, 0.91, roof + 0.18 * r);
        continue;
      }
      let from = a,
        to = b;
      if (buttress) {
        const y = roof + height * (ornate ? 0.34 : 0.25);
        band(1, roof, 0.47, y);
        from = point(i, 0.47, y);
        to = point(i + 1, 0.47, y);
        if (ornate) {
          band(1.1, roof - 1.2 * r, 1.08, roof - 1.1 * r);
          band(0.47, y, 0.37, y + height * 0.15);
          band(0.41, y + height * 0.15, 0.32, y + height * 0.19);
          from = point(i, 0.32, y + height * 0.19);
          to = point(i + 1, 0.32, y + height * 0.19);
        }
      }
      this.corner(from, 0, 0);
      this.corner(to, 1, 0);
      this.corner(peak, 0.5, 0);
    }
  }
  arcade(x: number, z: number, h: number, d: number, rot: number, spans: number) {
    const point = (along: number, y: number): P => [x + Math.cos(rot) * along, y, z + Math.sin(rot) * along];
    const curve = (t: number) => {
      const f = Math.abs(2 * t - 1);
      return h - 0.94 - d * 1.22 * (1 - Math.sqrt(1 - f) * (1 + 0.124 * f));
    };
    for (let k = 0; k <= spans; k++) {
      const along = k * d;
      const [u, , v] = point(along, h);
      const pinnacle = k === spans || k % 3 === 0;
      this.point(u, v, d * (pinnacle ? 0.113 : 0.076), -57, h + 0.57, h + (pinnacle ? 5.72 : 2.15), rot);
      if (k === spans) break;
      for (let j = 0; j < 12; j++) {
        const u = j / 12,
          v = (j + 1) / 12;
        const a = along + u * d,
          b = along + v * d;
        this.panel(point(a, curve(u)), point(b, curve(v)), point(b, h), point(a, h), 0);
        if (j % 2 === 0) this.panel(point(a, h), point(b, h), point(b, h + 0.31), point(a, h + 0.31), 0);
      }
    }
  }
  geometry() {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute("course", new Float32BufferAttribute(this.coords, 3));
    return geometry;
  }
}

export function skyline(w: Workshop) {
  const random = randomSequence(771214);
  const city = new ShaderMaterial({
    uniforms: w.lighting.uniforms,
    side: DoubleSide,
    vertexShader: /*glsl*/ `
      varying vec3 p;
      varying vec2 face;
      varying float keep;
      attribute vec3 course;
      void main(){
        p=position;
        face=course.xy;
        keep=course.z;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: district,
  });
  const sectors = 8;
  for (let zone = 0; zone < sectors; zone++) {
    const a = new Silhouette();
    for (const [distance, base, reach, count] of [
      [211, 1, 17, 50],
      [167, -6, 25, 40],
      [123, -11, 18, 32],
      [82, -24, 21, 16],
    ]) {
      for (let j = 0; j < count; j++) {
        const phi = (tau * (zone + (j + random() * 0.91) / count)) / sectors;
        const size = 0.46 + random() ** 2 * 2.36;
        const radius = distance + (random() - 0.5) * 23;
        const rise =
          Math.sin(7 * phi + distance) * 5 + Math.cos(11 * phi - distance * 2) * 4 + Math.cos(phi * 3) * 5;
        const roof = base + rise + reach * (random() - 0.46);
        const tip = roof + size * (1.9 + random() * 4.08);
        const x = Math.sin(phi) * radius,
          z = -Math.cos(phi) * radius;
        a.spire(x, z, size, roof, tip, phi, 10 + random() * 611);
        if (size > 1.75 && random() < 0.57) {
          const s = 0.88 + random() * 1.44;
          const r = roof + size * (1 + random());
          a.spire(x + s, z + 1.5, 1.05, r, r + size * 2.71, phi, random() * 578, false, roof - 13);
        }
      }
    }

    // A few vast reliquaries break up the far sawtooth of ordinary roofs.
    for (let j = 0; j < 2; j++) {
      const yaw = (tau * (zone + (j + 0.21 + random() * 0.5) * 0.5)) / sectors;
      const r = 136 + random() * 53;
      const x = r * Math.sin(yaw),
        z = -r * Math.cos(yaw);
      const height = 9 + random() ** 1.6 * 21;
      const size = 2.65 + random() * 2.98;
      a.spire(x, z, size, height, height + size * (j ? 5.26 : 3.72), yaw, random() * 273, true);
      for (let i = 0; i < 11; i++) {
        const angle = yaw + (tau * i) / 11;
        const dist = size * (0.91 + random() * 0.91);
        const cap = height - (i % 2 === 1 ? 0.49 : 0.24) * dist - random() * 13;
        a.spire(
          x + Math.sin(angle) * dist,
          z + Math.cos(angle) * dist,
          dist * 0.162,
          cap,
          cap + 4 + random() * 10,
          angle,
          random() * 488,
          false,
        );
      }
      const rot = yaw + (j ? 2.64 : 0.23);
      const d = 9.25 + random() * 7;
      const spans = 3 + Math.floor(4 * random());
      a.arcade(x, z, height - (j ? 19 : 12), d, rot, spans);
    }
    w.scene.add(new Mesh(a.geometry(), city));
  }
}
