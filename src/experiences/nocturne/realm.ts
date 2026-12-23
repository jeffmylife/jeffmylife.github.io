import {
  DirectionalLight,
  Fog,
  Frustum,
  Matrix4,
  Sphere,
  Vector3,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  PointLight,
  Scene,
  SkinnedMesh,
  Texture,
  UnsignedByteType,
  WebGLRenderer,
} from "three";
import { bind } from "../vespers/bindings";
import { Figure } from "../vespers/figure";
import { vaultedLight } from "../vespers/tempest";
import { type Art } from "./art";
import { Detail, SaintDetail } from "./detail";
import { Lighting, smooth } from "./lighting";
import { Workshop } from "./workshop";
import { passages, pavement } from "./passage";
import { horizon } from "./horizon";
import { gardens } from "./gardens";
import { relics } from "./relics";
import { flight } from "./flight";
import { weather } from "./weather";
import { heavens } from "./sky";
import { Clouds } from "./clouds";
import { causeway } from "./causeway";
import { cathedral } from "./choir";
import { Lens } from "./lens";
import { buildField, choir, type Walkfield, type View } from "./places";

export class Realm {
  readonly renderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(57, 1, 0.055, 315);
  readonly field;
  readonly workshop;
  readonly lighting;
  readonly clouds;
  readonly detail;
  readonly lens;
  cheap = false;
  private readonly world;
  private readonly ilyr;
  private readonly nearLight = new PointLight(0xff4818, 130, 18, 1.6);
  private readonly sight = new Frustum();
  private readonly clip = new Matrix4();
  private readonly shrine = new Sphere(new Vector3(0, 8.4, -58.4), 8.22);
  private readonly saintDetail;
  private simulated = 0;
  private gaze = 0;
  private grace = 0.26;
  private readonly probe = vaultedLight();
  exposure = 0.727;

  constructor(
    canvas: HTMLCanvasElement,
    private art: Art,
    wasm: WebAssembly.Instance,
  ) {
    this.field = wasm.exports as unknown as Walkfield;
    buildField(this.field);
    const context = canvas.getContext("webgl2", {
      powerPreference: "high-performance",
      alpha: false,
      antialias: false,
    });
    if (!context)
      throw new Error("This walk needs WebGL 2. Try a browser with hardware acceleration enabled.");
    const renderer = (this.renderer = new WebGLRenderer({ canvas, context, antialias: false, alpha: false }));
    const type = renderer.extensions.has("EXT_color_buffer_float") ? HalfFloatType : UnsignedByteType;
    const scene = this.scene;
    scene.fog = new Fog(0x403747, 14, 62);
    scene.environment = this.probe;
    scene.environmentIntensity = 0.76;
    const light = (this.lighting = new Lighting(art, type));
    this.clouds = new Clouds(renderer, light, type);
    heavens(scene, this.clouds, light);
    this.camera.layers.enable(1);
    const sun = new DirectionalLight(0xe0eaff, 3.85),
      rim = new DirectionalLight(0xffb27a, 1.82);
    sun.position.set(5, 7, -8);
    rim.position.set(-7, 6, 4);
    this.nearLight.position.set(-2, 5.5, -55);
    scene.add(sun, rim, this.nearLight, new HemisphereLight(0xd6eaff, 0x785346, 0.47));
    this.world = bind(wasm);
    this.ilyr = new Figure("saint", art.grain, art.models, art.brocade, art.choir);
    const scale = 0.0235;
    this.ilyr.root.scale.setScalar(scale);
    this.ilyr.root.position.set(0, choir + 0.81, -58.4 + 327 * scale);
    scene.add(this.ilyr.root);
    for (let i = 0; i < 55; i++) this.field.vigil(0.18, 0);
    this.world.wasm.snapshot();
    this.ilyr.update(this.world, 0);
    this.saintDetail = new SaintDetail(this.ilyr.root);

    const w = (this.workshop = new Workshop(scene, art, light));
    causeway(w);
    cathedral(w);
    relics(w);
    gardens(w);
    horizon(w);
    passages(w);
    pavement(w);
    weather(w);
    flight(w);
    w.finish();
    this.lens = new Lens(renderer, type, light);
    light.bake(renderer, scene);
    this.detail = new Detail(scene);
  }

  resize(width: number, height: number, aspect = width / height) {
    this.renderer.setSize(width, height, false);
    this.lens.resize(width, height);
    this.clouds.resize(width, height, this.cheap);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 1 ? 71 : aspect < 1.42 ? 63 : 57;
    this.camera.updateProjectionMatrix();
  }

  async prepare() {
    await this.renderer.compileAsync(this.scene, this.camera);
  }

  draw(view: View, t: number, dt: number, fade = 1) {
    const [x, z, yaw, pitch] = view,
      h = this.field.height(x, z);
    const { camera, renderer, workshop: w, scene, lighting } = this;
    camera.position.set(x, h + 1.635, z);
    camera.rotation.set(pitch, -yaw, 0, "YXZ");
    camera.updateMatrixWorld();
    const mirror = lighting.update(t, camera, h);
    const distance = Math.hypot(x, z + 58.4);
    this.sight.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    const visible =
      this.sight.intersectsSphere(this.shrine) &&
      (Math.abs(x) < 12.12 || Math.abs(x) < 0.26 * (z + 58.4) || Math.abs(z + 40) < 5.16);
    const boss = this.ilyr;
    if (visible) {
      const close = smooth((29 - distance) / 17);
      this.grace +=
        (0.16 + close * (0.79 + 0.04 * Math.sin(t * 0.68)) - this.grace) * (1 - Math.exp(-2.33 * dt));
      this.gaze += (-Math.atan2(x, Math.max(2.7, z + 58.4)) * close - this.gaze) * (1 - Math.exp(-2.72 * dt));
      this.simulated += Math.min(0.059, dt) * (distance > 37 ? 28 : 87);
      if (this.simulated >= 1) {
        while (this.simulated >= 1) {
          this.field.vigil(this.grace, this.gaze);
          this.simulated--;
        }
        this.world.wasm.snapshot();
        boss.update(this.world, t * 0.66);
      }
      this.saintDetail.update(distance, this.cheap);
      boss.root.position.y = choir + 0.96 + 0.165 * Math.sin(t * 1.32);
      this.nearLight.intensity = 94 + 45 * this.grace + 11 * Math.sin(t * 3.09);
    }
    boss.root.visible = visible;
    for (const step of w.updates) step(t);
    for (const r of w.ranges) r.mesh.visible = (x - r.x) ** 2 + (z - r.z) ** 2 < r.max * r.max;
    this.clouds.draw(renderer, camera);
    if (mirror) {
      this.detail.reflect(x, z, this.cheap);
      renderer.setRenderTarget(lighting.reflections);
      renderer.render(scene, lighting.mirror);
    }
    this.detail.update(x, z, this.cheap);
    this.lens.draw(scene, camera, t, this.exposure, fade);
  }

  dispose() {
    this.saintDetail.dispose();
    this.detail.dispose();
    const used = new Set<Texture>([this.probe]);
    for (const value of Object.values(this.art)) if (value instanceof Texture) used.add(value);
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
    this.clouds.dispose();
    this.lens.dispose();
    this.lighting.dispose();
    this.renderer.dispose();
  }
}
