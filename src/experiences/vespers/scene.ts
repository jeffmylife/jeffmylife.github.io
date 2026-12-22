import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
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
import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { Action, Spell, type World } from "./bindings";
import { DuelCamera } from "./camera";
import { FrameQueue } from "./display";
import { Figure } from "./figure";
import { loadFigures, scenePoint } from "./rig";
import { clamp } from "./forge";
import { Cathedral } from "./cathedral";
import { weathering } from "./materials";
import { Rain } from "./rain";
import { Terrace, turbulence } from "./terrace";
import { Tempest } from "./tempest";
import { Film } from "./film";
import { Mist } from "./mist";
import { Magic } from "./magic";

export async function loadTextures() {
  const loader = new TextureLoader();
  const [north, south, stone, models, masonry, relief, choir, brocade, rose, rime] = await Promise.all([
    loader.loadAsync("/vespers/north.webp"),
    loader.loadAsync("/vespers/south.webp"),
    loader.loadAsync("/vespers/stone.webp"),
    loadFigures(),
    loader.loadAsync("/vespers/masonry.webp"),
    loader.loadAsync("/vespers/relief.webp"),
    loader.loadAsync("/vespers/choir.webp"),
    loader.loadAsync("/vespers/brocade.webp"),
    loader.loadAsync("/vespers/rose.webp"),
    loader.loadAsync("/vespers/rime.webp"),
    MeshoptSimplifier.ready,
  ]);
  north.colorSpace = south.colorSpace = stone.colorSpace = SRGBColorSpace;
  stone.anisotropy = 8;
  rose.colorSpace =
    rime.colorSpace =
    masonry.colorSpace =
    choir.colorSpace =
    brocade.colorSpace =
      SRGBColorSpace;
  choir.anisotropy = brocade.anisotropy = 4;
  for (const map of [masonry, relief]) {
    map.anisotropy = 4;
    map.wrapS = map.wrapT = RepeatWrapping;
  }
  return { north, south, stone, models, masonry, relief, choir, brocade, rose, rime };
}

const axis = new Vector3();
const cool = new Color(0x4a6374),
  red = new Color(0x7b3d32);

export class Arena {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(56, 16 / 9, 3, 18000);
  readonly renderer;
  readonly frames;
  private compactShadows = false;
  private economical = false;
  readonly boss;
  private knight;
  private mage;
  private sun = new DirectionalLight(0xd1ecff, 4.6);
  private rim = new DirectionalLight(0xffd4a8, 1.52);
  private half = new HemisphereLight(0xe1f3ff, 0x77594b, 0.46);
  private eye = new PointLight(0xff440c, 0, 417, 1.65);
  private magic = new PointLight(0x54ceff, 0, 380, 1.61);
  private readonly framing = new DuelCamera();
  private fog = new FogExp2(0x4a6374, 0.000303);
  private readonly weather;
  private elapsed = 0;
  private textures;
  readonly rain;
  readonly terrace;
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
    this.frames = new FrameQueue(context);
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
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = PCFShadowMap;

    const scene = this.scene,
      sun = this.sun;
    this.weather = new Tempest(scene, assets.north, assets.south);
    scene.environmentIntensity = 0.72;
    scene.fog = this.fog;
    this.rim.position.set(-1140, 553, 520);
    sun.position.set(645, 919, -1440);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1280, 1280);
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
    const field = turbulence();
    this.camera.layers.enable(1);
    this.rain = new Rain(scene, field);
    this.terrace = new Terrace(scene, renderer, assets.stone, assets.relief, field);
    this.textures = [
      assets.rime,
      assets.brocade,
      assets.rose,
      field,
      assets.north,
      assets.south,
      this.weather.probe,
      assets.stone,
      grain,
    ];
    this.cathedral = new Cathedral(scene, assets, grain);
    this.boss = new Figure("saint", grain, assets.models, assets.brocade, assets.choir);
    this.knight = new Figure("knight", grain, assets.models, assets.brocade, assets.choir);
    this.mage = new Figure("mage", grain, assets.models, assets.rime, assets.choir);
    this.fx = new Magic(scene, field);
    this.film = new Film(renderer);
    this.fogBank = new Mist(scene, field);
    scene.add(this.boss.root, this.knight.root, this.mage.root);
    for (const figure of [this.boss, this.knight, this.mage]) this.terrace.reflect(figure.root);
  }

  prepare() {
    // Warm the side behind the player as well. The reverse view includes
    // the stained glass first seen when dodging Ilyr's charge.
    this.camera.position.set(0, 200, -600);
    this.camera.lookAt(0, 200, 0);
    return this.film.prepare(this.scene, this.camera);
  }
  reset() {
    this.terrace.reset();
    this.rain.reset();
    this.framing.reset();
  }
  resize(width: number, height: number, cheap = false) {
    const canvas = this.renderer.domElement;
    if (canvas.width !== width || canvas.height !== height) this.renderer.setSize(width, height, false);
    this.economical = cheap;
    this.film.resize(width, height);
    this.terrace.resize(width, height, cheap);
    const shadowSize = cheap ? 768 : 1280;
    if (this.sun.shadow.mapSize.x !== shadowSize) {
      this.sun.shadow.mapSize.set(shadowSize, shadowSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }
  resolution(scale: number) {
    this.film.resolution(scale);
    this.terrace.resolution(scale);
    this.compactShadows = this.economical || scale < 0.8;
  }
  render(w: World, dt: number, touch = false, intro = 0, steady = false) {
    this.elapsed += dt;
    const s = w.frame,
      t = this.elapsed;
    this.framing.follow(this.camera, w, dt, touch, intro, steady, this.fx.shake);
    const player = s.mage ? this.mage : this.knight;
    (s.mage ? this.knight : this.mage).root.visible = false;
    this.boss.update(w, t);
    player.update(w, t);
    const heat = s.wind ? clamp(s.elapsed / s.wind) * clamp((s.wind + s.strike - s.elapsed) * 3) : 0;
    const sky = s.blaze;
    this.fog.color.copy(cool).lerp(red, sky);
    const lightning = steady ? 0 : this.fx.flash * 1.34;
    this.weather.illuminate(t, sky, lightning);
    this.rain.update(t, dt, sky, lightning, steady);
    this.sun.color.setRGB(0.65 + 0.35 * sky, 0.87 - 0.53 * sky, 1 - 0.86 * sky);
    this.sun.intensity = 5.3 + lightning * 4.8;
    this.eye.position.copy(this.boss.head.position);
    scenePoint(axis, w.saint.face);
    this.eye.position.addScaledVector(axis, 63);
    this.eye.intensity = 84 + 636 * heat + sky * 402;
    scenePoint(this.magic.position, w.player.tip);
    const charge = s.action === Action.charge ? s.power : 0;
    this.magic.color.setHex(s.mage && s.action !== Action.charge ? 0x47beff : 0xff7429);
    this.magic.intensity = (s.mage ? 569 : 0) + charge * 1740;
    if (s.mage) {
      // Reuse the staff light for the brightest cast in flight. It travels
      // with the spell, lighting the ground and the facets of the target.
      for (let i = 0; i < w.shots.length; i += 10) {
        const a = w.shots;
        if (!a[i + 8] || a[i] > Spell.lightning) continue;
        const storm = a[i] === Spell.lightning;
        const intensity = storm ? 2250 + 7100 * (a[i + 7] / a[i + 8]) ** 3 : 1860 + 2370 * a[i + 9];
        if (intensity < this.magic.intensity) continue;
        this.magic.position.set(a[i + 1], -a[i + 2] + (storm ? 190 : 0), a[i + 3]);
        this.magic.color.setHex(storm ? 0xb589ff : a[i] === Spell.ice ? 0x41cdff : 0xff5b14);
        this.magic.intensity = intensity;
      }
    }
    this.cathedral.update(this.camera, t, w);
    this.fx.draw(w, this.camera, this.boss, this.cathedral.fires, dt);
    this.fogBank.update(t, sky);
    // Draw one shadow map. Under load the puddle pass supplies its
    // lighter silhouettes. The player's camera always gets the full mesh.
    this.renderer.shadowMap.needsUpdate = this.compactShadows;
    this.terrace.draw(this.renderer, this.scene, this.camera, w, t, dt, lightning);
    this.renderer.shadowMap.needsUpdate = !this.compactShadows;
    this.film.draw(this.scene, this.camera, s, steady ? 0 : this.fx.flash, steady ? 0 : dt);
  }
  dispose() {
    this.frames.clear();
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
    this.terrace.dispose();
    this.film.dispose();
    this.sun.shadow.dispose();
    this.renderer.dispose();
  }
}
