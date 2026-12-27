import {
  DefaultLoadingManager,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  RingGeometry,
  Vector2,
} from "three";
import { FrameQueue } from "../vespers/display";
import { loadArt } from "./art";
import { Controls } from "./controls";
import { Walk } from "./walk";
import { Realm } from "./realm";
import { Ascent } from "./ascent";
import { landmark, lights, greatLantern, type Point, type View } from "./places";
import { Sound } from "./sound";

export type Quality = "auto" | "smooth" | "detail";
type Callbacks = {
  pause(): void;
  guide(active: boolean, finished: boolean): void;
  location(place: number): void;
  woke(light: number, count: number): void;
  flight(on: boolean, landed: boolean): void;
  activity(): void;
  sound(): void;
  full(): void;
  error(message: unknown): void;
};

export async function load(canvas: HTMLCanvasElement, callbacks: Callbacks, cancel: AbortSignal) {
  const url = DefaultLoadingManager.resolveURL("/wasm/nocturne.wasm");
  const [art, compiled] = await Promise.all([
    loadArt(),
    fetch(url, { signal: cancel }).then(async (r) => {
      if (!r.ok) throw new Error("Couldn’t load the walking engine. Reload to try again.");
      return WebAssembly.instantiate(await r.arrayBuffer());
    }),
  ]);
  cancel.throwIfAborted();
  const realm = new Realm(canvas, art, compiled.instance);
  try {
    await realm.prepare();
    cancel.throwIfAborted();
    return new Game(canvas, realm, callbacks);
  } catch (e) {
    realm.dispose();
    throw e;
  }
}

export class Game {
  private readonly controls;
  private readonly walk;
  private readonly sound = new Sound();
  private readonly frames;
  private readonly size;
  private readonly events = new AbortController();
  private readonly marker = new Mesh(
    new RingGeometry(0.177, 0.205, 58),
    new MeshBasicMaterial({ color: 0xffd08b, side: DoubleSide, depthWrite: false, transparent: true }),
  );
  private readonly ray = new Raycaster();
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private quality: Quality = "auto";
  private muted = false;
  private playing = false;
  private title = true;
  private curtain = 1;
  private hidden = false;
  private frame = 0;
  private last = 0;
  private age = 0;
  private place = 0;
  private guide = false;
  private markerAt = -8;
  private fade = 1;
  private scale = 1;
  private samples = 0;
  private misses = 0;
  private stable = 0;
  private dead = false;
  private lastChange = 0;
  private candidate = 0;
  private ascent: Ascent | null = null;
  private pending = 0;
  private flood = 0;
  private nextLead = 0;
  private lead: Point | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private realm: Realm,
    private eventsOut: Callbacks,
  ) {
    this.walk = new Walk(realm.field);
    this.frames = new FrameQueue(realm.renderer.getContext() as WebGL2RenderingContext);
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
    realm.scene.add(this.marker);
    this.controls = new Controls(canvas, this.walk, {
      flying: () => this.playing && !!this.ascent,
      land: () => this.land(true),
      playing: () => this.playing && !this.hidden && !this.ascent,
      pause: () => this.pause(),
      guide: () => this.setGuide(!this.walk.guided),
      target: (x, y) => this.point(x, y),
      activity: eventsOut.activity,
      fullscreen: eventsOut.full,
      sound: eventsOut.sound,
    });
    const { signal } = this.events;
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        this.pause();
        eventsOut.error("The browser released its graphics context. Reload the walk to continue.");
      },
      { signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        this.last = 0;
        this.hidden = document.hidden;
        if (this.hidden) this.controls.release();
        if (this.playing) this.sound.play(!this.muted && !this.hidden);
      },
      { signal },
    );
    this.size = new ResizeObserver(() => this.resize());
    this.size.observe(canvas);
    this.resize();
    this.frame = requestAnimationFrame(this.loop);
  }

  thumbnail(index: number) {
    return DefaultLoadingManager.resolveURL("/nocturne/places/" + index + ".webp");
  }
  private resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h || this.dead) return;
    const small = matchMedia("(pointer: coarse)").matches;
    // Keep headroom for the outdoor volume and the reflected view on
    // Retina displays. High detail still takes the full pixel budget.
    const budget =
      this.quality === "smooth"
        ? 920_000
        : this.quality === "detail"
          ? 2_860_000
          : small
            ? 873_000
            : 1_380_000;
    const density = Math.min(window.devicePixelRatio || 1, Math.sqrt(budget / (w * h)), 1.8) * this.scale;
    this.realm.cheap = this.quality === "smooth" || this.scale < 0.87 || small;
    this.realm.resize(Math.max(1, Math.round(w * density)), Math.max(1, Math.round(h * density)), w / h);
    this.last = 0;
    if (!this.playing) this.paint(0);
  }

  private budget(dt: number) {
    if (this.quality !== "auto" || dt <= 0) return;
    this.samples++;
    if (dt > 0.024) this.misses++;
    if (this.samples < 42 && !(this.misses >= 7 && this.misses >= this.samples * 0.68)) return;
    const before = this.scale;
    if (this.misses >= 6) {
      this.scale = Math.max(0.62, this.scale - (this.misses > 12 ? 0.16 : 0.11));
      this.stable = 0;
    } else {
      this.stable = this.misses < 2 ? this.stable + 1 : 0;
      if (this.stable >= 10 && this.scale < 1) {
        this.scale = Math.min(1, this.scale + 0.057);
        this.stable = 0;
      }
    }
    this.samples = this.misses = 0;
    if (before !== this.scale) this.resize();
  }

  private point(x: number, y: number) {
    const { camera, field, workshop } = this.realm;
    this.ray.setFromCamera(new Vector2(x, y), camera);
    const hit = this.ray
      .intersectObjects(workshop.walkable, false)
      .find(({ point: p }) => field.clearance(p.x, p.z) > -1.06);
    let target: Point | undefined;
    if (hit) target = [hit.point.x, hit.point.z];
    else {
      // Tapping a distant arch or the horizon is also a request to walk
      // towards it. Stop at the last clear point on the same path.
      const { direction } = this.ray.ray;
      const size = Math.hypot(direction.x, direction.z);
      if (direction.y > 0.53 || size < 0.01) return;
      for (let i = 0.22; i < 17; i += 0.22) {
        const px = camera.position.x + (i * direction.x) / size,
          pz = camera.position.z + (i * direction.z) / size;
        if (field.clearance(px, pz) < 0.088) break;
        target = [px, pz];
      }
    }
    if (!target) return;
    const end = this.walk.destination(target);
    if (end) {
      this.marker.position.set(end[0], field.height(...end) + 0.092, end[1]);
      this.markerAt = this.age;
    }
  }
  private paint(dt: number) {
    const cursor = this.age - this.markerAt;
    this.marker.visible = cursor < 0.92;
    if (this.marker.visible) {
      this.marker.scale.setScalar(0.91 + cursor * 0.78);
      this.marker.material.opacity = Math.max(0, 0.87 - cursor);
    }
    if (!this.title) this.curtain = this.still ? 0 : Math.max(0, this.curtain - dt * 1.65);
    this.realm.lens.finish.uniforms.title.value = this.curtain;
    this.realm.lens.finish.uniforms.flood.value = this.flood;
    if (this.realm.draw(this.view(), this.age, dt, this.fade, this.ascent?.pose)) this.sound.whale();
  }

  // Let the title breathe. The view leans a little, as if standing there.
  private view(): View {
    const { view } = this.walk;
    if (!this.title || this.still) return view;
    const t = this.age;
    return [
      view[0] + 0.24 * Math.sin(t * 0.13),
      view[1],
      view[2] + 0.05 * Math.sin(t * 0.09),
      view[3] + 0.012 * Math.sin(t * 0.17),
    ];
  }

  private tend(dt: number, [x, z]: View) {
    const { vigil, wake, lamps, field } = this.realm;
    wake.walk(x, z);
    const moment = vigil.visit(x, z);
    if (moment) {
      this.sound.wake(moment.light, moment.count);
      this.eventsOut.woke(moment.light, moment.count);
      this.eventsOut.activity();
      this.nextLead = 0;
      this.lead = null;
      if (moment.light === greatLantern) this.pending = this.walk.guided ? 60 : 8.5;
    }
    if (this.pending) {
      if (!this.walk.guided) this.pending = Math.min(this.pending, this.walk.finished ? 1.8 : 8.5);
      this.pending = Math.max(0.001, this.pending - dt);
      this.flood = Math.max(0, 1 - this.pending / 1.7);
      if (this.pending <= 0.001) this.rise();
    } else this.flood = Math.max(0, this.flood - dt / 2.6);

    this.nextLead -= dt;
    const goal = vigil.next(x, z);
    if (this.nextLead <= 0) {
      this.nextLead = 0.7;
      this.lead = goal < 0 || this.walk.guided ? null : this.walk.ahead(lights[goal].stand, 5.4);
    }
    if (this.lead) {
      const [u, v] = this.lead;
      const far = Math.hypot(u - x, v - z);
      lamps.lead(u, field.height(u, v) + 1.35, v, vigil.since > 5.5 && far > 1.8 ? 1 : 0, dt);
    } else lamps.lead(x, -9, z, 0, dt);
  }

  // Everything is awake. Leave the ground and go and meet the morning.
  private rise() {
    this.pending = 0;
    this.controls.release();
    this.walk.place(0);
    this.realm.vigil.morning(this.still);
    if (this.still) {
      this.place = this.candidate = 0;
      this.eventsOut.flight(false, true);
      return;
    }
    this.ascent = new Ascent();
    this.realm.whale.launch();
    this.sound.morning();
    this.eventsOut.flight(true, false);
  }
  land(early = false) {
    if (!this.ascent) return;
    this.ascent = null;
    this.realm.vigil.morning(early);
    this.last = 0;
    this.place = this.candidate = 0;
    if (early) this.fade = 0.025;
    this.eventsOut.flight(false, true);
    this.canvas.focus({ preventScroll: true });
  }
  restart() {
    this.ascent = null;
    this.pending = this.flood = 0;
    this.lead = null;
    this.realm.vigil.reset();
    this.sound.reset();
    this.jump(0);
  }

  private loop = (now: number) => {
    if (this.dead) return;
    this.frame = requestAnimationFrame(this.loop);
    if (this.hidden || (!this.playing && (!this.title || this.still))) return;
    const elapsed = this.last ? Math.max(0, (now - this.last) * 0.001) : 1 / 60;
    if (this.title && this.last && elapsed < 0.032) return;
    if (!this.frames.ready(elapsed)) return;
    this.last = now;
    const dt = Math.min(elapsed, 0.084);
    this.age += dt;
    if (this.playing) {
      this.budget(elapsed);
      this.fade = Math.min(1, this.fade + dt * 1.8);
      if (this.ascent) {
        this.flood = Math.max(0, this.flood - dt / 2.6);
        if (this.ascent.update(dt, this.realm.whale)) this.land();
        this.sound.update(this.walk, this.realm.vigil, true);
        this.paint(dt);
        this.frames.submitted();
        return;
      }
      const view = this.walk.advance(dt, this.controls.read());
      this.tend(dt, view);
      this.sound.update(this.walk, this.realm.vigil, false);
      if (this.walk.guided !== this.guide) {
        this.guide = this.walk.guided;
        this.eventsOut.guide(this.guide, this.walk.finished);
      }
      const id = landmark(view[0], view[1]);
      if (id !== this.candidate) {
        this.lastChange = this.age;
        this.candidate = id;
      }
      if (id !== this.place && this.age - this.lastChange > 0.61) {
        this.place = id;
        this.eventsOut.location(id);
      }
    }
    this.paint(dt);
    this.frames.submitted();
  };

  private activate() {
    this.title = false;
    this.playing = true;
    this.controls.release();
    this.last = 0;
    this.canvas.focus({ preventScroll: true });
    this.sound.play(!this.muted);
  }
  enter(guide: boolean) {
    this.activate();
    this.eventsOut.location(this.place);
    this.setGuide(guide);
  }
  resume() {
    this.activate();
  }
  jump(place: number) {
    this.ascent = null;
    this.eventsOut.flight(false, false);
    this.walk.place(place);
    this.place = this.candidate = place;
    this.markerAt = -8;
    this.fade = this.still ? 1 : 0.025;
    this.enter(false);
  }
  setGuide(on: boolean) {
    this.controls.release();
    this.markerAt = -8;
    if (on) this.walk.guide();
    else this.walk.stop();
    this.guide = this.walk.guided;
    this.eventsOut.guide(this.guide, false);
    this.canvas.focus({ preventScroll: true });
  }
  pause() {
    this.controls.release();
    this.playing = false;
    this.sound.play(false);
    this.eventsOut.pause();
  }
  mute(value: boolean) {
    this.muted = value;
    if (this.playing) this.sound.play(!value);
  }
  settings(quality: Quality, light: number) {
    this.quality = quality;
    this.scale = 1;
    this.realm.exposure = 0.79 * light;
    this.resize();
  }
  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.events.abort();
    this.frames.clear();
    this.controls.dispose();
    this.sound.dispose();
    this.size.disconnect();
    this.realm.dispose();
  }
}
