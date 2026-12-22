import {
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  TorusGeometry,
  RingGeometry,
  Vector3,
  type Texture,
} from "three";
import { Action, Move, type Body, type Point, type World } from "./bindings";
import { bell, crown, halo, stole, type Role } from "./armour";
import { headdress, collar } from "./regalia";
import { staff } from "./weapons";
import { finish, scenePoint, Skin, type Figures } from "./rig";
import { embroidery, makeMetal } from "./materials";
import { clamp } from "./forge";
import { patina } from "./patina";
import { Plumes } from "./plumes";

const forward = new Vector3(),
  side = new Vector3(),
  along = new Vector3();
const axis = new Matrix4(),
  tmp = new Vector3(),
  up = new Vector3(0, 1, 0);
const joint = new Object3D();

function orient(obj: Object3D, f: Point) {
  scenePoint(forward, f);
  side.crossVectors(up, forward).normalize();
  obj.quaternion.setFromRotationMatrix(axis.makeBasis(side, up, forward));
}
function segment(obj: Object3D, a: Point, b: Point, face: Point, size: number, len: number) {
  scenePoint(obj.position, a);
  scenePoint(along, b).sub(obj.position);
  obj.scale.set(size, along.length() / len, size);
  along.normalize();
  scenePoint(forward, face);
  side.crossVectors(along, forward).normalize();
  forward.crossVectors(side, along).normalize();
  obj.quaternion.setFromRotationMatrix(axis.makeBasis(side, along, forward));
}
function steel(obj: Object3D, body: Body) {
  scenePoint(obj.position, body.grip);
  scenePoint(along, body.tip).sub(obj.position).normalize();
  scenePoint(side, body.edge);
  forward.crossVectors(side, along).normalize();
  side.crossVectors(along, forward).normalize();
  obj.quaternion.setFromRotationMatrix(axis.makeBasis(side, along, forward));
}

function makeCloak(role: Role, brocade: Texture) {
  const geo = new BufferGeometry();
  const width = 17,
    height = 13;
  const uv = [],
    indices = [];
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const k = i + j * width;
      uv.push(i / (width - 1), 1 - j / (height - 1));
      if (i && j) indices.push(k - width - 1, k - width, k, k - width - 1, k, k - 1);
    }
  geo.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(width * height * 3), 3).setUsage(DynamicDrawUsage),
  );
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const fabric = new Mesh(geo, embroidery(role, brocade));
  fabric.frustumCulled = false;
  fabric.castShadow = fabric.receiveShadow = true;
  return fabric;
}

// Dither only fabric between the eye and the player's torso. Work in
// view space, so the mirror and main pass use their own lines of sight.
// The shadow map and the cloth simulation remain continuous.
function keepPlayerVisible(material: MeshStandardMaterial) {
  const hip = new Vector3(),
    head = new Vector3(),
    guard = new Vector3();
  material.onBeforeCompile = (shader) => {
    shader.uniforms.waist = { value: hip };
    shader.uniforms.helm = { value: head };
    shader.uniforms.guard = { value: guard };
    shader.fragmentShader =
      `
      uniform vec3 waist, helm, guard;
      float behindVeil(vec3 a, vec3 b, vec3 ray) {
        vec3 eye = normalize(ray);
        vec3 an = a - dot(eye, a) * eye;
        vec3 bn = b - dot(eye, b) * eye;
        vec3 line = bn - an;
        float at = clamp(-dot(an, line) / max(dot(line,line), .001),0.,1.);
        float d = length(mix(an,bn,at));
        float ahead = dot(mix(a,b,at) - ray, eye);
        return (1.-smoothstep(19.,58.,d))*smoothstep(2.,38.,ahead);
      }
    ` +
      shader.fragmentShader.replace(
        "#include <alphatest_fragment>",
        `
        #include <alphatest_fragment>
        vec3 h = (viewMatrix * vec4(helm,1.)).xyz;
        vec3 p = (viewMatrix * vec4(waist,1.)).xyz;
        vec3 hands = (viewMatrix * vec4(guard,1.)).xyz;
        float hide = max(behindVeil(p,h,-vViewPosition),behindVeil(h,hands,-vViewPosition));
        float coverage = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if (coverage < hide * .986) discard;
      `,
      );
  };
  return ({ player: p, frame: s }: World) => {
    scenePoint(hip, p.hip);
    scenePoint(head, p.head);
    scenePoint(guard, p.grip);
    if (!s.mage && s.action === Action.roll) {
      side.set(s.rollX, 0, s.rollZ).cross(up).normalize();
      head.sub(hip).applyAxisAngle(side, -p.roll).add(hip);
      guard.sub(hip).applyAxisAngle(side, -p.roll).add(hip);
    }
  };
}

function makeVestments(material: MeshStandardMaterial) {
  const geo = new BufferGeometry();
  const uv = [],
    indices = [];
  for (let panel = 0; panel < 7; panel++) {
    for (let j = 0; j < 12; j++)
      for (let i = 0; i < 7; i++) {
        const n = panel * 84 + j * 7 + i;
        uv.push(i / 6, 1 - j / 11);
        if (i && j) indices.push(n - 8, n - 7, n, n - 8, n, n - 1);
      }
  }
  geo.setAttribute(
    "position",
    new Float32BufferAttribute(new Float32Array(7 * 84 * 3), 3).setUsage(DynamicDrawUsage),
  );
  geo.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const cloth = new Mesh(geo, material);
  cloth.frustumCulled = false;
  cloth.castShadow = cloth.receiveShadow = true;
  return cloth;
}

function drape(fabric: Mesh, points: Float32Array) {
  const attr = fabric.geometry.attributes.position;
  for (let i = 0; i < points.length; i += 3) attr.setXYZ(i / 3, points[i], -points[i + 1], points[i + 2]);
  attr.needsUpdate = true;
  fabric.geometry.computeVertexNormals();
}

function makeChains() {
  const mat = new MeshStandardMaterial({
    color: 0xb5834a,
    metalness: 0.81,
    roughness: 0.36,
    side: DoubleSide,
  });
  const links = new InstancedMesh(new TorusGeometry(1, 0.31, 4, 8), mat, 36);
  links.instanceMatrix.setUsage(DynamicDrawUsage);
  links.frustumCulled = false;
  return links;
}

export class Figure {
  readonly root = new Group();
  private pivot = new Group();
  private rig = new Group();
  readonly material;
  readonly head;
  readonly weapon;
  readonly plumes;
  private stole;
  private skin;
  private halo;
  private chains;
  private bells;
  private cloak;
  private vestments;
  private readonly clearView;

  private giant;
  private mage;
  private size;
  constructor(role: Role, grain: Texture, models: Figures, brocade: Texture, choir: Texture) {
    this.giant = role === "saint";
    this.mage = role === "mage";
    this.size = this.giant ? 2.36 : 1;
    this.material = makeMetal(grain);
    const mat = this.material.surface;
    this.skin = new Skin(models[role], role);
    patina(models[role], role, grain, this.material.heat);
    this.head = new Group();
    this.stole = (this.giant ? stole() : collar(this.mage)).mesh(mat);
    if (this.giant) {
      finish(models.mask, 0xe1d6bd, 0.091, 0.85);
      patina(models.mask, "bone", grain, this.material.heat);
      this.head.add(crown().mesh(mat), models.mask);
    } else this.head.add(headdress(this.mage).mesh(mat));
    this.weapon = this.mage ? staff().mesh(mat) : this.giant ? models.scythe : models.blade;
    if (this.weapon instanceof Group) {
      finish(this.weapon, 0xfff5e3, 0.65, 0.68);
      patina(this.weapon, this.giant ? "poleaxe" : "burden", grain, this.material.heat);
    }
    this.halo = this.giant ? halo().mesh(mat, false) : null;
    this.plumes = this.giant ? new Plumes(mat) : null;
    if (this.plumes) this.root.add(this.plumes.mesh);
    if (this.halo) {
      const carving = new Mesh(
        new RingGeometry(30.4, 49.25, 144, 12),
        new MeshStandardMaterial({
          map: choir,
          metalness: 0.53,
          roughness: 0.6,
          bumpMap: choir,
          bumpScale: 0.72,
          displacementMap: choir,
          displacementScale: 1.61,
          side: DoubleSide,
          emissiveMap: choir,
          emissive: 0xffb975,
          emissiveIntensity: 0.19,
        }),
      );
      carving.position.z = 0.61;
      this.halo.add(carving);
    }
    this.cloak = makeCloak(role, brocade);
    this.clearView = this.giant ? keepPlayerVisible(this.cloak.material) : null;
    this.vestments = this.giant ? makeVestments(this.cloak.material) : null;
    if (this.vestments) this.root.add(this.vestments);
    this.rig.add(this.head, this.skin.group, this.weapon);
    this.rig.add(this.stole);
    this.chains = this.giant ? makeChains() : null;
    this.bells = this.giant ? [0, 1, 2].map(() => bell().mesh(mat, false)) : [];
    this.pivot.add(this.rig);
    this.root.add(this.pivot, this.cloak);
    if (this.halo && this.chains) this.root.add(this.halo, this.chains, ...this.bells);
  }
  update(w: World, time: number) {
    const s = w.frame,
      b = this.giant ? w.saint : w.player;
    const k = this.size;
    const c = b.chest,
      f = b.face;
    this.root.visible = true;
    const flinch = this.giant ? s.flash : s.recoil;
    const cool = this.giant ? s.chill > 0 : s.invulnerable > 0.09;
    const charging = this.giant
      ? s.wind
        ? clamp(s.elapsed / s.wind) * clamp((s.wind + s.strike - s.elapsed) * 5)
        : 0
      : s.action === Action.charge
        ? s.power
        : 0;
    const transition = this.giant && s.move === Move.ascend;
    this.material.glow.value.setRGB(
      flinch * 0.069,
      flinch * 0.014 + (cool ? 0.008 : 0),
      flinch * 0.006 + (cool ? 0.028 : 0),
    );
    this.material.heat.value = 0.84 + 2.1 * charging + 0.19 * Math.sin(8 * time);
    this.skin.pose(b, k, this.material.glow.value);
    segment(this.stole, b.hip, b.neck, c, k, 45);
    scenePoint(this.stole.position, b.neck);
    scenePoint(this.head.position, b.head);
    orient(this.head, f);
    this.head.scale.setScalar(k);
    this.head.rotateX(b.nod);
    steel(this.weapon, b);
    const evade = !this.giant && s.action === Action.roll;
    if (evade && !this.mage) {
      scenePoint(this.pivot.position, b.hip);
      this.rig.position.copy(this.pivot.position).negate();
      side.set(s.rollX, 0, s.rollZ).cross(up).normalize();
      this.pivot.quaternion.setFromAxisAngle(side, -b.roll);
    } else {
      this.rig.position.setScalar(0);
      this.pivot.position.setScalar(0);
      this.pivot.quaternion.identity();
    }
    if (evade && this.mage) {
      this.material.glow.value.setRGB(0.21, 0.63, 1.22);
      this.pivot.scale.y = 1 - 0.11 * Math.sin((s.clock / 0.41) * Math.PI);
    } else this.pivot.scale.y = 1;

    this.cloak.scale.y = this.pivot.scale.y;
    drape(this.cloak, this.giant ? w.mantle : w.cloak);
    this.clearView?.(w);
    if (this.vestments) drape(this.vestments, w.vestments);
    if (this.halo && this.chains) {
      this.plumes?.pose(w);
      const h = this.halo;
      scenePoint(h.position, b.neck);
      h.position.addScaledVector(scenePoint(forward, f), -48);
      h.position.y += 54 + Math.sin(time * 1.83) * 6 + s.blaze * 9;
      orient(h, f);
      // Integrate the turn over the same normalized phase as the train.
      // A complete revolution avoids snapping back at the end of the toll.
      const coronation = transition ? clamp(s.elapsed / (s.wind + s.strike)) : 0;
      const spin = coronation * coronation * (3 - 2 * coronation);
      h.rotateZ(time * 0.125 + spin * Math.PI * 2);
      h.rotateX(-0.062);
      h.scale.setScalar(2.36 + s.blaze * 0.34 + charging * 0.094 + 0.56 * Math.sin(Math.PI * spin));
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 12; j++) {
          const a = (13 * i + j) * 3;
          joint.position.set(w.bells[a], -w.bells[a + 1], w.bells[a + 2]);
          tmp.set(w.bells[a + 3], -w.bells[a + 4], w.bells[a + 5]);
          along.subVectors(tmp, joint.position);
          joint.scale.set(1.81, along.length() * 0.61, 2.36);
          joint.position.lerp(tmp, 0.5);
          joint.quaternion.setFromUnitVectors(up, along.normalize());
          joint.rotateY(1.23 * j + time * 0.33);
          joint.updateMatrix();
          this.chains.setMatrixAt(i * 12 + j, joint.matrix);
        }
        this.bells[i].position.copy(tmp);
        this.bells[i].quaternion.setFromUnitVectors(up, along.negate());
        this.bells[i].scale.setScalar(i === 1 ? 1.12 : 0.8);
      }
      this.chains.instanceMatrix.needsUpdate = true;
    }
  }
}
