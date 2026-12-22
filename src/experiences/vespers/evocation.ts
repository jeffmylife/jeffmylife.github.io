import {
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  OctahedronGeometry,
  ShaderMaterial,
  Uniform,
  Vector3,
  DynamicDrawUsage,
  type Texture,
  type Scene,
} from "three";
import { Action, Cue, Spell, type Point, type World } from "./bindings";
import { clamp, tau } from "./forge";
import { scenePoint } from "./rig";
import { brassLight, coldLight, emberLight, silverLight, stormLight, type Radiance } from "./radiance";

// Solid, depth-writing spell cores. The surface moves in local coordinates,
// keeping the cooler crust attached as the ball turns and the staff moves.
const vertexShader = `
  varying vec3 surface;
  varying vec3 eye;
  varying vec3 outward;
  void main(){
    vec4 v=modelViewMatrix*instanceMatrix*vec4(position,1.);
    surface=position;
    eye=-v.xyz;
    outward=mat3(modelViewMatrix*instanceMatrix)*position;
    gl_Position=projectionMatrix*v;
  }
`;
const fragmentShader = `
  uniform float time;
  uniform sampler2D field;
  varying vec3 surface;
  varying vec3 eye;
  varying vec3 outward;
  void main(){
    vec3 n=normalize(surface);
    float edge=1.-clamp(dot(normalize(eye),normalize(outward)),0.,1.);
    vec2 uv=n.xy*.41+vec2(.17,.47)*n.z;
    float flow=texture2D(field,uv*.71+vec2(.13,-.24)*time).r;
    float crust=texture2D(field,uv*.94+vec2(flow*.57,-.41*time)).r;
    float grains=texture2D(field,uv*3.46+flow*.38-time*.173).r;
    float heat=clamp((crust*.76+grains*.24-.267)*2.91,0.,1.);
    float fissure=1.-smoothstep(.008,.061,abs(crust+grains*.37-.64));
    vec3 coal=mix(vec3(.018,.001,.0001),vec3(2.3,.229,.009),heat*heat);
    vec3 liquid=mix(vec3(1.78,.088,.006),vec3(5.71,2.42,.36),grains);
    vec3 c=mix(coal,liquid,clamp(fissure+edge*edge,0.,1.));
    gl_FragColor=vec4(c,1.);
  }
`;

const pivot = new Object3D(),
  origin = new Vector3(),
  target = new Vector3(),
  axis = new Vector3(),
  vertical = new Vector3(0, 1, 0);

export class Evocation {
  private readonly embers;
  private readonly crystals;
  private readonly clock = new Uniform(0);
  private shards = 0;
  private cores = 0;
  private breakAge = 1;
  private readonly impact = new Vector3();
  constructor(scene: Scene, field: Texture) {
    this.embers = new InstancedMesh(
      new IcosahedronGeometry(1, 3),
      new ShaderMaterial({
        uniforms: { time: this.clock, field: new Uniform(field) },
        vertexShader,
        fragmentShader,
      }),
      12,
    );
    this.crystals = new InstancedMesh(
      new OctahedronGeometry(1),
      new MeshStandardMaterial({
        color: 0x81cde8,
        metalness: 0.46,
        roughness: 0.17,
        emissive: 0x0b70be,
        emissiveIntensity: 0.41,
        flatShading: true,
      }),
      160,
    );
    for (const mesh of [this.embers, this.crystals]) {
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
  }
  reset() {
    this.breakAge = 1;
  }
  emit(cue: number, x: number, y: number, z: number) {
    if (cue !== Cue.shatter) return;
    this.impact.set(x, -y, z);
    this.breakAge = 0;
  }
  private crystal(x: number, y: number, z: number, dir: Vector3, r: number, len: number) {
    if (this.shards >= 160) return;
    pivot.position.set(x, y, z);
    pivot.quaternion.setFromUnitVectors(vertical, dir.normalize());
    pivot.scale.set(r, len, r * 0.77);
    pivot.updateMatrix();
    this.crystals.setMatrixAt(this.shards++, pivot.matrix);
  }
  private fire(g: Radiance, x: number, y: number, z: number, size: number, t: number) {
    if (this.cores >= 12) return;
    pivot.position.set(x, y, z);
    pivot.rotation.set(t * 2.81, t * 3.471, -t * 1.15);
    pivot.scale.setScalar(size);
    pivot.updateMatrix();
    this.embers.setMatrixAt(this.cores++, pivot.matrix);
    g.glow(x, y, z, size * 4.2, emberLight, 0.82);
    g.glow(x, y + size * 0.83, z, size * 2.3, emberLight, 0.87, size * 3.6, 8);
    for (let i = 0; i < 26; i++) {
      const angle = i * 2.4 + t * 8;
      const h = (i * 0.23 + t * 1.84) % 1;
      const r = size * (1.04 + 0.77 * h);
      g.glow(
        x + Math.cos(angle) * r,
        y + size * 2 * h,
        z + Math.sin(angle) * r,
        1.81 + h * 2.27,
        brassLight,
        1 - h,
        5.38,
      );
    }
  }
  private rime(p: Point, r: number, n: number, height: number, power: number, t: number, g: Radiance) {
    scenePoint(origin, p);
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n + height;
      const k = 1 + 0.37 * Math.sin(i * 36.9);
      const dx = Math.cos(a),
        dz = Math.sin(a);
      const x = origin.x + dx * r,
        y = origin.y + 9 * Math.sin(i * 18),
        z = origin.z + dz * r;
      axis.set(dx * k, -0.8 + Math.cos(i * 40) * 0.55, dz * k);
      this.crystal(x, y, z, axis, 6.1 * power * k, height * k * power);
      if (i % 3 === 0) g.glow(x, y, z, 19 + 3 * Math.sin(t * 16 + i), coldLight, 0.67 * power);
    }
    g.glow(origin.x, origin.y, origin.z, r * 3.6, coldLight, 0.51 * power);
  }
  draw(w: World, dt: number, g: Radiance) {
    const s = w.frame,
      time = s.time + s.ended,
      b = w.saint;
    this.clock.value = time;
    this.shards = this.cores = 0;
    this.breakAge += dt;
    if (s.mage && s.action === Action.charge && s.power > 0.1) {
      scenePoint(origin, w.player.grip).lerp(scenePoint(target, w.player.tip), 0.89);
      this.fire(g, origin.x, origin.y, origin.z, 4 + s.power * 15, time);
    }
    if (s.chill > 0 && s.result !== 1) {
      const power = clamp(s.chill * 3.9) * clamp((1.989 - s.chill) * 9);
      this.rime(b.shoulder, 27, 11, 22, power, time, g);
      this.rime(b.otherShoulder, 29, 13, 24, power, time, g);
      this.rime(b.knee, 18, 9, 17, power, time, g);
      this.rime(b.otherKnee, 19, 8, 21, power, time, g);
      this.rime(b.hip, 36, 13, 23, power, time, g);
    }
    if (this.breakAge < 0.78) {
      const t = this.breakAge;
      for (let i = 0; i < 67; i++) {
        const a = i * 2.4,
          speed = 191 + Math.sin(i * 16.83) * 138;
        const x = this.impact.x + Math.sin(a) * t * speed,
          z = this.impact.z + Math.cos(a) * t * speed;
        const y = this.impact.y + (Math.cos(35 * i) * 253 + 114) * t - 669 * t * t;
        if (y < 2) continue;
        const size = (1 - t / 0.78) * (1 + 0.56 * Math.sin(2 * i));
        this.crystal(
          x,
          y,
          z,
          axis.set(Math.cos(a + 19 * t), Math.sin(t * 17.8 + i), Math.sin(a)),
          size * 4.3,
          size * 17,
        );
        g.glow(x, y, z, 13 * size, coldLight, size * 0.71);
      }
    }
    const shots = w.shots;
    for (let i = 0; i < shots.length; i += 10) {
      if (!shots[i + 8]) continue;
      const which = shots[i],
        x = shots[i + 1],
        y = -shots[i + 2],
        z = shots[i + 3],
        age = shots[i + 7];
      if (which === Spell.flame) this.fire(g, x, y, z, 10 + shots[i + 9] * 19, time);
      if (which === Spell.ice) {
        axis.set(shots[i + 4], -shots[i + 5], shots[i + 6]);
        this.crystal(x, y, z, axis, 10, 48);
        for (let j = 0; j < 9; j++) {
          const u = 2.4 * j + age * 15;
          const r = 15 + 5 * Math.cos(11 * j),
            d = 36 + 18 * Math.sin(j * 7.3);
          this.crystal(
            x - axis.x * d - axis.z * r * Math.cos(u),
            y - axis.y * d + r * Math.sin(u),
            z - axis.z * d + axis.x * r * Math.cos(u),
            axis,
            4.8,
            31,
          );
        }
      }
    }
    if (s.mage && s.action === Action.roll) {
      const f = clamp(s.clock / 0.406),
        veil = Math.sin(f * Math.PI);
      for (let i = 0; i < 13; i++) {
        const angle = i * 2.39996;
        const d = (58 + 116 * veil) * (1 + 0.26 * Math.sin(i * 21));
        const dx = s.rollZ * Math.cos(angle) * 31,
          dz = -s.rollX * Math.cos(angle) * 31;
        const height = 58 - s.y + Math.sin(angle) * 42;
        origin.set(s.x + dx, height, s.z + dz);
        target.set(s.x + dx * 0.72 - s.rollX * d, height * 0.83, s.z + dz * 0.72 - s.rollZ * d);
        g.line(origin, target, 5.3, i % 3 ? coldLight : stormLight, 0.55 * veil, 0, true);
        if (i % 2 === 0) g.line(origin, target, 1.16, silverLight, 0.46 * veil, 0.09);
      }
    }
    this.embers.count = this.cores;
    this.crystals.count = this.shards;
    this.embers.instanceMatrix.needsUpdate = this.cores > 0;
    this.crystals.instanceMatrix.needsUpdate = this.shards > 0;
  }
}
