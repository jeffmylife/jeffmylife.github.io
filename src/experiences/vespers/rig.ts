import {
  Bone,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import type { Body, Point } from "./bindings";
import type { Role } from "./armour";
import { clamp } from "./forge";

export async function loadFigures(skipPlayers = false) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [saint, knight, mage, mask, scythe, blade, cloister, minster] = await Promise.all(
    ["saint", "pilgrim", "evoker", "relic", "vesper", "burden", "cloister", "minster"].map(
      async (name) =>
        skipPlayers && ["pilgrim", "evoker"].includes(name)
          ? new Group()
          : (await loader.loadAsync("/vespers/" + name + ".glb")).scene,
    ),
  );
  return { saint, knight, mage, mask, scythe, blade, cloister, minster };
}

export type Figures = Awaited<ReturnType<typeof loadFigures>>;

export function scenePoint(out: Vector3, p: Point) {
  return out.set(p.x, -p.y, p.z);
}

const up = new Vector3(0, 1, 0),
  direction = new Vector3(),
  reference = new Vector3();
const turn = new Quaternion(),
  gaze = new Quaternion(),
  twist = new Quaternion();

function bone(root: Group, name: string) {
  const item = root.getObjectByName(name);
  if (!(item instanceof Bone)) throw new Error("Missing joint " + name);
  return item;
}

// The bind pose is stored in the GLB. Joint targets come from the same
// constraint solver that supplies attack traces to the combat simulation.
class Segment {
  readonly joint;
  private readonly length;
  private readonly rest;

  constructor(group: Group, name: string, end: string) {
    this.joint = bone(group, name);
    this.rest = bone(group, end).position.clone().sub(this.joint.position);
    this.length = this.rest.length();
    this.rest.normalize();
  }

  pose(start: Point, end: Point, facing: Quaternion, size: number) {
    const b = this.joint;
    scenePoint(b.position, start);
    scenePoint(direction, end).sub(b.position);
    const stretch = clamp(direction.length() / this.length / size, 0.87, 1.22);
    reference.copy(this.rest).applyQuaternion(facing);
    turn.setFromUnitVectors(reference, direction.normalize());
    b.quaternion.multiplyQuaternions(turn, facing);
    b.scale.set(size, size * stretch, size);
  }
}

function limb(group: Group, prefix: string) {
  return {
    shoulder: bone(group, prefix + "Shoulder"),
    arm: new Segment(group, prefix + "Arm", prefix + "Glove"),
    forearm: new Segment(group, prefix + "Glove", prefix + "Hand"),
    thigh: new Segment(group, prefix + "Thigh", prefix + "Shin"),
    shin: new Segment(group, prefix + "Shin", prefix + "Boot"),
    foot: bone(group, prefix + "Boot"),
  };
}

export function finish(group: Group, tone: number, metal: number, roughness: number) {
  const surfaces: MeshStandardMaterial[] = [];
  group.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.receiveShadow = node.castShadow = true;
    if (node instanceof SkinnedMesh) node.frustumCulled = false;
    if (!(node.material instanceof MeshStandardMaterial)) return;
    const m = node.material;
    m.color.setHex(tone);
    m.metalness = metal;
    m.roughness = roughness;
    m.side = DoubleSide;
    if (m.map) m.map.anisotropy = 4;
    m.normalScale.setScalar(0.86);
    surfaces.push(m);
  });
  return surfaces;
}

export class Skin {
  private readonly giant;
  private readonly legs;
  private readonly hip;
  private readonly spine;
  private readonly head;
  private readonly limbs;
  private readonly surfaces;

  constructor(
    readonly group: Group,
    role: Role,
  ) {
    this.giant = role === "saint";
    this.legs = this.giant ? 2.27 : 1;
    this.hip = bone(group, "Hip");
    this.spine = new Segment(group, "Chest", "Neck");
    this.head = bone(group, "Head");
    this.limbs = [limb(group, "R"), limb(group, "L")];
    this.surfaces = finish(group, this.giant ? 0xf4e6d7 : 0xf1f0eb, role === "mage" ? 0.2 : 0.58, 0.81);
  }

  pose(b: Body, k: number, glow: Color) {
    const legs = this.legs;
    gaze.setFromAxisAngle(up, Math.atan2(b.face.x, b.face.z));
    twist.setFromAxisAngle(up, Math.atan2(b.chest.x, b.chest.z));
    scenePoint(this.hip.position, b.hip);
    this.hip.quaternion.copy(gaze).slerp(twist, 0.3);
    this.hip.scale.setScalar(legs);
    this.spine.pose(b.hip, b.neck, twist, k);
    scenePoint(this.head.position, b.head);
    this.head.quaternion.copy(gaze);
    this.head.rotateX(b.nod);
    this.head.scale.setScalar(k);

    for (let i = 0; i < 2; i++) {
      const limb = this.limbs[i];
      const foot = i ? b.otherFoot : b.foot;
      const knee = i ? b.otherKnee : b.knee;
      const hip = i ? b.leftHip : b.rightHip;
      const hand = i ? b.otherHand : b.hand;
      const elbow = i ? b.otherElbow : b.elbow;
      const base = i ? b.otherShoulder : b.shoulder;
      limb.thigh.pose(hip, knee, gaze, legs);
      limb.shin.pose(knee, foot, gaze, legs);
      scenePoint(limb.foot.position, foot);
      limb.foot.quaternion.copy(gaze);
      limb.foot.scale.setScalar(legs);
      limb.foot.rotateY(i ? 0.06 : -0.09);
      limb.foot.rotateX(clamp((limb.foot.position.y - legs * 8) / (50 * legs), 0, 0.48));
      limb.arm.pose(base, elbow, twist, k);
      limb.forearm.pose(elbow, hand, twist, k);
      scenePoint(limb.shoulder.position, base);
      limb.shoulder.quaternion.copy(this.spine.joint.quaternion).slerp(limb.arm.joint.quaternion, 0.32);
      limb.shoulder.scale.setScalar(k);
    }
    for (const m of this.surfaces) m.emissive.copy(glow);
  }
}
