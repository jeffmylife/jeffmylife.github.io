import {
  DirectionalLight,
  Fog,
  HalfFloatType,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Scene,
  Texture,
  UnsignedByteType,
  WebGLRenderer,
} from "three";
import { vaultedLight } from "../vespers/tempest";
import { type Art } from "./art";
import type { Pose } from "./ascent";
import { Detail } from "./detail";
import { flora, meadow } from "./flora";
import { cloudSea } from "./sea";
import { Lamps } from "./lamps";
import { Lighting } from "./lighting";
import { Vigil } from "./vigil";
import { Wake } from "./wake";
import { Whale } from "./whale";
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
import { buildField, type Walkfield, type View } from "./places";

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
  readonly wake = new Wake();
  readonly vigil;
  readonly whale;
  readonly lamps;
  readonly flowers;
  cheap = false;
  private readonly probe = vaultedLight();
  exposure = 0.79;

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
    const light = (this.lighting = new Lighting(art, type, this.wake));
    this.clouds = new Clouds(renderer, light, type);
    heavens(scene, this.clouds, light);
    this.camera.layers.enable(1);
    const sun = new DirectionalLight(0xe0eaff, 3.85),
      rim = new DirectionalLight(0xffc79a, 1.82);
    sun.position.set(5, 7, -8);
    rim.position.set(-7, 6, 4);
    scene.add(sun, rim, new HemisphereLight(0xd6eaff, 0x785346, 0.47));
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
    cloudSea(w);
    meadow(w);
    this.flowers = flora(w, this.field);
    this.lamps = new Lamps(w);
    w.finish();
    this.vigil = new Vigil(light, this.wake);
    this.whale = new Whale(scene, light);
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

  // Returns true when a woken star joins the whale.
  draw(view: View, t: number, dt: number, fade = 1, pose?: Pose) {
    const [x, z, yaw, pitch] = view,
      h = this.field.height(x, z);
    const { camera, renderer, workshop: w, scene, lighting, vigil, whale } = this;
    vigil.update(dt);
    whale.update(t, dt, 0.16 + 0.84 * vigil.joy, Number(!!pose));
    const joined = this.lamps.update(dt, vigil, whale);
    if (joined) whale.receive(t);
    if (pose) {
      camera.position.copy(pose.position);
      camera.rotation.order = "YXZ";
      camera.lookAt(pose.target);
    } else {
      camera.position.set(x, h + 1.635, z);
      camera.rotation.set(pitch, -yaw, 0, "YXZ");
    }
    camera.updateMatrixWorld();
    const { x: cx, z: cz } = camera.position;
    const mirror = lighting.update(t, camera, h, Number(!!pose));
    for (const step of w.updates) step(t);
    for (const r of w.ranges) r.mesh.visible = (cx - r.x) ** 2 + (cz - r.z) ** 2 < r.max * r.max;
    this.clouds.draw(renderer, camera);
    if (mirror) {
      this.detail.reflect(cx, cz, this.cheap);
      renderer.setRenderTarget(lighting.reflections);
      renderer.render(scene, lighting.mirror);
    }
    this.detail.update(cx, cz, this.cheap);
    this.lens.draw(scene, camera, t, this.exposure * (1 - 0.13 * lighting.uniforms.dawn.value), fade);
    return joined;
  }

  dispose() {
    this.detail.dispose();
    const used = new Set<Texture>([this.probe, this.wake.texture]);
    for (const value of Object.values(this.art)) if (value instanceof Texture) used.add(value);
    this.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.geometry.dispose();
      for (const m of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const value of Object.values(m)) if (value instanceof Texture) used.add(value);
        m.dispose();
      }
      if (node instanceof InstancedMesh) node.dispose();
    });
    used.forEach((t) => t.dispose());
    this.clouds.dispose();
    this.lens.dispose();
    this.lighting.dispose();
    this.renderer.dispose();
  }
}
