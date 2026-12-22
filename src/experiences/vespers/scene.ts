import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  FogExp2,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  RepeatWrapping,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from "three";
import { Action, type World } from "./bindings";
import { Figure } from "./figure";
import { loadFigures, scenePoint } from "./rig";
import { clamp } from "./forge";
import { Cathedral } from "./cathedral";
import { weathering } from "./materials";
import { Film } from "./film";
import { Mist } from "./mist";
import { Magic } from "./magic";

export async function loadTextures() {
  const loader = new TextureLoader();
  const [sky, stone, models, masonry, relief, choir, brocade] = await Promise.all([
    loader.loadAsync("/vespers/sky.webp"),
    loader.loadAsync("/vespers/stone.webp"),
    loadFigures(),
    loader.loadAsync("/vespers/masonry.webp"),
    loader.loadAsync("/vespers/relief.webp"),
    loader.loadAsync("/vespers/choir.webp"),
    loader.loadAsync("/vespers/brocade.webp"),
  ]);
  sky.colorSpace = stone.colorSpace = SRGBColorSpace;
  sky.mapping = EquirectangularReflectionMapping;
  stone.anisotropy = 8;
  masonry.colorSpace = choir.colorSpace = brocade.colorSpace = SRGBColorSpace;
  choir.anisotropy = brocade.anisotropy = 4;
  for (const map of [masonry, relief]) {
    map.anisotropy = 4;
    map.wrapS = map.wrapT = RepeatWrapping;
  }
  return { sky, stone, models, masonry, relief, choir, brocade };
}

const heroPoint = new Vector3();
const enemyPoint = new Vector3();
const axis = new Vector3(),
  offset = new Vector3(),
  look = new Vector3();
const cool = new Color(0x505b69),
  red = new Color(0x824737);
const up = new Vector3(0, 1, 0);

export class Arena {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(56, 16 / 9, 3, 18000);
  readonly renderer;
  readonly boss;
  private knight;
  private mage;
  private sun = new DirectionalLight(0xffd5a5, 3.38);
  private rim = new DirectionalLight(0xc3dbff, 2.38);
  private half = new HemisphereLight(0xdfecff, 0x898087, 1.18);
  private eye = new PointLight(0xff440c, 0, 417, 1.65);
  private magic = new PointLight(0x54ceff, 0, 380, 1.61);
  private focus = new Vector3();
  private yaw = 0;
  private initial = true;
  private fog = new FogExp2(0x505b69, 0.000394);
  private textures;
  readonly cathedral;
  readonly fx;
  private film;
  private fogBank;

  constructor(canvas: HTMLCanvasElement, assets: Awaited<ReturnType<typeof loadTextures>>) {
    const context = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      powerPreference: "high-performance",
    });
    if (!context)
      throw new Error(
        "WebGL 2 is unavailable. Enable hardware acceleration or open the game in another browser.",
      );
    const renderer = (this.renderer = new WebGLRenderer({
      canvas,
      context,
      alpha: false,
      antialias: false,
    }));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;

    const scene = this.scene,
      sun = this.sun;
    scene.background = scene.environment = assets.sky;
    scene.backgroundRotation.y = Math.PI / 2;
    scene.environmentRotation.copy(scene.backgroundRotation);
    scene.backgroundIntensity = 0.72;
    scene.environmentIntensity = 1.08;
    scene.fog = this.fog;
    this.rim.position.set(484, 518, 713);
    sun.position.set(-962, 884, -1510);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1536, 1536);
    Object.assign(sun.shadow.camera, {
      left: -1150,
      right: 1150,
      top: 1150,
      bottom: -1150,
      near: 30,
      far: 4070,
    });
    sun.shadow.normalBias = 0.7;
    sun.shadow.bias = -0.0002;
    sun.shadow.radius = 2;
    scene.add(this.half, this.rim, sun, sun.target, this.eye, this.magic);

    const grain = weathering();
    this.textures = [assets.sky, assets.stone, grain];
    this.cathedral = new Cathedral(scene, assets, grain);
    this.boss = new Figure("saint", grain, assets.models, assets.brocade, assets.choir);
    this.knight = new Figure("knight", grain, assets.models, assets.brocade, assets.choir);
    this.mage = new Figure("mage", grain, assets.models, assets.brocade, assets.choir);
    this.fx = new Magic(scene);
    this.film = new Film(renderer);
    this.fogBank = new Mist(scene);
    scene.add(this.boss.root, this.knight.root, this.mage.root);
  }

  reset() {
    this.initial = true;
  }
  resize(width: number, height: number, cheap = false) {
    this.renderer.setSize(width, height, false);
    this.film.resize(width, height, cheap);
    const shadowSize = cheap ? 768 : 1536;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  private follow(w: World, dt: number, touch: boolean, intro: number) {
    const cam = this.camera,
      s = w.frame;
    heroPoint.set(s.x, 0, s.z);
    enemyPoint.set(s.bx, 0, s.bz);
    const dist = heroPoint.distanceTo(enemyPoint);
    const close = clamp((631 - dist) / 510);
    const angle = Math.atan2(s.x - s.bx, s.z - s.bz);
    if (this.initial) {
      this.yaw = angle;
      this.focus.copy(heroPoint);
      this.initial = false;
    }
    const delta = Math.atan2(Math.sin(angle - this.yaw), Math.cos(angle - this.yaw));
    this.yaw += delta * (1 - Math.exp(-dt * 8.1));
    this.focus.lerp(heroPoint, 1 - Math.exp(-dt * 14.5));
    const tight = clamp((1.28 - cam.aspect) / 0.85);
    const high = clamp(-s.by / 195);
    const z = Math.sin(this.yaw),
      q = Math.cos(this.yaw);
    axis.set(z, 0, q);
    offset.crossVectors(up, axis);
    const melee = clamp((375 - dist) / 266);
    const back = (288 + close * 130 + 93 * high - 105 * melee * melee) * (1 + tight * 0.41);
    const shoulder = (121 + 99 * close + 87 * melee * melee) * (1 - 0.57 * tight);
    cam.position.copy(this.focus).addScaledVector(axis, back).addScaledVector(offset, shoulder);
    cam.position.y = 171 + close * 67 + 0.23 * -s.y + high * 37;
    look.copy(heroPoint).lerp(enemyPoint, 0.77);
    look.y =
      cam.position.y -
      (back + 0.7 * dist) * (0.125 - 0.069 * close + (touch ? 0.041 : 0) - 0.083 * high) -
      s.y * 0.17;
    cam.fov = 51 + 9.5 * close + 6 * tight + 4 * high + (touch ? 5 : 0);
    if (intro > 0) {
      // Begin at the saint's shoulder, then retreat past the player. The
      // entrance has its own clock and never costs a dodge window.
      const u = clamp(intro * 1.21);
      const blend = u * u * (3 - 2 * u);
      axis.set(s.bx + 127 + 113 * (1 - intro), 246, s.bz + 348 + 109 * tight);
      cam.position.lerp(axis, blend);
      scenePoint(axis, w.saint.head);
      axis.y -= 26;
      look.lerp(axis, blend);
      cam.fov += (43 + tight * 24 - cam.fov) * blend;
    }
    cam.lookAt(look);
    cam.updateProjectionMatrix();
  }
  render(w: World, dt: number, touch = false, intro = 0, steady = false) {
    const s = w.frame,
      t = s.time + s.ended;
    this.follow(w, dt, touch, intro);
    const shake = steady ? 0 : this.fx.shake;
    if (shake > 0.08) {
      this.camera.translateX(Math.sin(t * 227) * shake * 0.47);
      this.camera.translateY(Math.cos(t * 159) * shake * 0.35);
    }
    const player = s.mage ? this.mage : this.knight;
    (s.mage ? this.knight : this.mage).root.visible = false;
    this.boss.update(w, t);
    player.update(w, t);
    const heat = s.wind ? clamp(s.elapsed / s.wind) * clamp((s.wind + s.strike - s.elapsed) * 3) : 0;
    const sky = s.blaze;
    this.fog.color.copy(cool).lerp(red, sky);
    this.sun.color.setRGB(1, 0.69 - sky * 0.41, 0.41 - sky * 0.31);
    this.eye.position.copy(this.boss.head.position);
    scenePoint(axis, w.saint.face);
    this.eye.position.addScaledVector(axis, 63);
    this.eye.intensity = 84 + 636 * heat + sky * 402;
    scenePoint(this.magic.position, w.player.tip);
    const charge = s.action === Action.charge ? s.power : 0;
    this.magic.color.setHex(s.mage && s.action !== Action.charge ? 0x47beff : 0xff7429);
    this.magic.intensity = (s.mage ? 569 : 0) + charge * 1740;
    this.cathedral.update(this.camera, t, w);
    this.fx.draw(w, this.camera, this.boss, this.cathedral.fires, dt);
    this.fogBank.update(t, sky);
    this.film.draw(this.scene, this.camera, s, steady ? 0 : this.fx.flash);
  }
  dispose() {
    const used = new Set<Texture>(this.textures);
    this.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const value of Object.values(m)) if (value instanceof Texture) used.add(value);
        m.dispose();
      }
      if (node instanceof SkinnedMesh) node.skeleton.dispose();
      if (node instanceof InstancedMesh) node.dispose();
    });
    used.forEach((t) => t.dispose());
    this.film.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }
}
