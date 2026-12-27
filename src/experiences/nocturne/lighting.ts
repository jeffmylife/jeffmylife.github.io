import {
  Data3DTexture,
  DataTexture,
  DepthTexture,
  LinearFilter,
  Matrix4,
  MeshDepthMaterial,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  PerspectiveCamera,
  Uniform,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer,
} from "three";
import { clamp } from "../vespers/forge";
import type { Art } from "./art";
import { bell, field, lights, orchard } from "./places";
import type { Wake } from "./wake";

export const shadowLayer = 3,
  mirrorLayer = 4;
const size = 512;

// Bake ground contact, incident firelight and the direction toward its
// dominant source into one atlas. Sampling costs the same at 300 candles
// as at one, and the specular response still moves with the viewer.
export class LightMap {
  private readonly values = new Float32Array(size * size * 4);
  private readonly source = new Float32Array(size * size);
  private stamp(x: number, z: number, r: number, fn: (i: number, dx: number, dz: number, u: number) => void) {
    const cx = (x + 64) * 4,
      cz = (z + 70) * 4,
      s = r * 4;
    for (let j = Math.max(0, Math.floor(cz - s)); j <= Math.min(size - 1, cz + s); j++) {
      for (let i = Math.max(0, Math.floor(cx - s)); i <= Math.min(size - 1, cx + s); i++) {
        const dx = (cx - i - 0.5) * 0.25,
          dz = (cz - j - 0.5) * 0.25;
        const u = (dx * dx + dz * dz) / (r * r);
        if (u < 1) fn((i + size * j) * 4, dx, dz, u);
      }
    }
  }
  light(x: number, z: number, range: number, power: number) {
    this.stamp(x, z, range, (i, dx, dz, u) => {
      const e = (power * (1 - u) ** 2) / (1 + 17 * u);
      this.values[i] += e;
      if (e > this.source[i / 4]) {
        this.source[i / 4] = e;
        this.values[i + 1] = dx;
        this.values[i + 2] = dz;
      }
    });
  }
  contact(x: number, z: number, r: number, amount = 0.88) {
    this.stamp(x, z, r, (i, _dx, _dz, u) => {
      this.values[i + 3] = Math.max(this.values[i + 3], amount * (1 - u) ** 3);
    });
  }
  bake() {
    const data = new Uint8Array(this.values.length);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 255 * clamp(Math.sqrt(this.values[i] * 0.1667));
      data[i + 1] = 255 * clamp(0.5 + this.values[i + 1] / 16);
      data[i + 2] = 255 * clamp(0.5 + this.values[i + 2] / 16);
      data[i + 3] = 255 * clamp(1 - this.values[i + 3]);
    }
    const tex = new DataTexture(data, size, size);
    tex.minFilter = tex.magFilter = LinearFilter;
    tex.needsUpdate = true;
    return tex;
  }
}

export const smooth = (n: number) => {
  const t = clamp(n);
  return t * t * (3 - 2 * t);
};

export function climate(x: number, z: number) {
  const church = smooth((z * -1 - 21) / 9) * smooth((15 - Math.abs(x)) / 7);
  const choir = church * smooth((-z - 35) / 19);
  const heat = smooth((x - 11) / 25) * smooth((18 - z) / 20) * smooth((z + 50) / 32);
  const grove = smooth((-x - 12) / 22) * smooth((z + 41) / 23);
  return { church, choir, heat, grove };
}

export class Lighting {
  readonly map = new LightMap();
  private shadow?: WebGLRenderTarget;
  private lastX = 0;
  private lastZ = 0;
  private footprints = 0;
  readonly uniforms;
  readonly reflections: WebGLRenderTarget;
  readonly mirror = new PerspectiveCamera();
  constructor(art: Art, type: WebGLRenderTarget["texture"]["type"], wake: Wake) {
    this.reflections = new WebGLRenderTarget(464, 290, { type });
    this.mirror.layers.set(mirrorLayer);
    this.uniforms = {
      waves: new Uniform(Array.from({ length: 4 }, () => new Vector3(0, 0, -10))),
      hour: new Uniform(0),
      mood: new Uniform(new Vector3()),
      indoors: new Uniform(0),
      // The state of the night. See Vigil.
      dawn: new Uniform(0),
      joy: new Uniform(0),
      lit: new Uniform(new Float32Array(lights.length)),
      ring: new Uniform(new Vector4()),
      sunrise: new Uniform(new Vector3(0.24, -0.09, -1).normalize()),
      trail: new Uniform(wake.texture),
      lunar: new Uniform(art.moon),
      noise: new Uniform(art.noise),
      relief: new Uniform(art.relief),
      brick: new Uniform(art.masonry),
      paving: new Uniform(art.flagstones),
      stone: new Uniform(art.inlay),
      sunProjection: new Uniform(new Matrix4()),
      shadowDepth: new Uniform<DepthTexture | null>(null),
      irradiance: new Uniform<DataTexture | null>(null),
      reflection: new Uniform(this.reflections.texture),
      billows: new Uniform<Data3DTexture | null>(null),
      wisps: new Uniform<WebGLRenderTarget["texture"] | null>(null),
      skyShadow: new Uniform<WebGLRenderTarget["texture"] | null>(null),
      shadowDrift: new Uniform(new Vector2()),
      toMirror: new Uniform(new Matrix4()),
      waterLevel: new Uniform(0),
      reflectionStrength: new Uniform(0),
    };
  }
  bake(renderer: WebGLRenderer, scene: Scene) {
    const u = this.uniforms;
    u.irradiance.value = this.map.bake();
    // The moon and buildings never move. Cache their depth once.
    const resolution = renderer.capabilities.maxTextureSize >= 4096 ? 3072 : 1536;
    const depthTexture = new DepthTexture(resolution, resolution);
    depthTexture.minFilter = depthTexture.magFilter = NearestFilter;
    const target = (this.shadow = new WebGLRenderTarget(resolution, resolution, { depthTexture }));
    const sun = new OrthographicCamera(-75, 75, 75, -75, 0.2, 270);
    sun.layers.set(shadowLayer);
    sun.position.set(54, 86, -116);
    sun.lookAt(0, 0, -9);
    sun.updateMatrixWorld();
    u.sunProjection.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse);
    const depth = new MeshDepthMaterial({ blending: NoBlending });
    scene.overrideMaterial = depth;
    renderer.setRenderTarget(target);
    renderer.render(scene, sun);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
    depth.dispose();
    u.shadowDepth.value = depthTexture;
  }
  update(time: number, camera: PerspectiveCamera, floor: number, aloft = 0) {
    const { x, y, z } = camera.position;
    const c = climate(x, z),
      u = this.uniforms;
    u.hour.value = time;
    const dx = x - this.lastX,
      dz = z - this.lastZ,
      dist = Math.hypot(dx, dz);
    if (dist > 1.09) {
      // A teleport never leaves an expanding ring across the old view.
      if (dist < 3.5) {
        const side = this.footprints % 2 ? 0.143 : -0.143;
        u.waves.value[this.footprints++ % 4].set(x + (side * dz) / dist, z - (side * dx) / dist, time);
      } else for (const wake of u.waves.value) wake.z = -10;
      this.lastX = x;
      this.lastZ = z;
    }
    u.mood.value.set(c.grove, c.heat, c.choir).multiplyScalar(1 - aloft);
    u.indoors.value = c.church * (1 - aloft);
    // Reflect only the lighting, windows and principal silhouettes on
    // the current landing. Stair treads fade to a rough wet response.
    const h = x < -18 && z > -26 ? orchard.h : x > 18 && z > -26 ? field.h : z < -19 ? bell.h : 0;
    u.waterLevel.value = h;
    u.reflectionStrength.value = aloft ? 0 : smooth(1 - Math.abs(h - floor) / 0.32);
    // With the bottom of the frustum above the horizon the floor is
    // entirely offscreen. This also accounts for the wider portrait lens.
    if (!u.reflectionStrength.value || camera.rotation.x >= (camera.fov * Math.PI) / 360) return false;
    const mirror = this.mirror;
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.position.set(x, 2 * h - y, z);
    mirror.rotation.set(-camera.rotation.x, camera.rotation.y, 0, "YXZ");
    mirror.updateMatrixWorld();
    u.toMirror.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
    return true;
  }
  dispose() {
    this.shadow?.dispose();
    this.uniforms.irradiance.value?.dispose();
    this.reflections.dispose();
  }
}
