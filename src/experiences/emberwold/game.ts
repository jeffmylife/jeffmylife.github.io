import { Color, Quaternion, Vector3 } from "three";
import { FrameQueue, Resolution, type Graphics } from "../vespers/display";
import { Arms } from "./arms";
import { loadArtwork, type Artwork } from "./artwork";
import { Chart } from "./chart";
import { Fighter, type Blow, type Clash, type Cut, type Move } from "./combat";
import { alone, Company, myFlame, tintOf, type Other, type Stance } from "./company";
import { Controls, type Hand } from "./controls";
import { Creatures } from "./creatures";
import { FireShow } from "./fire";
import { Flora } from "./flora";
import { Ground } from "./ground";
import { Hours } from "./hours";
import { Jobs } from "./jobs";
import { kinds, Land, type Site } from "./land";
import { Magic } from "./magic";
import type { V } from "./masonry";
import { clamp, ease, mix, smooth } from "./noise";
import { Places, type Fire, type Looks, type Place } from "./places";
import { Player, type Step } from "./player";
import { Rifts, type Foe } from "./rifts";
import { Roots, type Span } from "./roots";
import {
  forget,
  invite,
  keep,
  loadLook,
  pullProfile,
  pushProfile,
  restore,
  saveLook,
  setTravellerKey,
  syncProfile,
  type Invitation,
  type Saved,
  type SyncResult,
} from "./save";
import { Sanctuary } from "./sanctuary";
import { Shibas } from "./shiba";
import { Sound } from "./sound";
import { Spells, type SpellId } from "./spells";
import { caveSurface, groundSurface, leafSurface, stoneSurface, type Surface, type Uniforms } from "./surfaces";
import { Terrain } from "./terrain";
import { View } from "./view";
import { middle, sameBloom, type Traces } from "./traces";
import { torchOf, Travellers } from "./travellers";
import { bits, clean, cloaks, flames, helms, packEmberCellV2, shibaCoats, type CharacterLook, type Traveller } from "./wire";
import { crossing, doors, lessons, meeting, reading, remembered, shutting, type Lesson } from "./words";

export type { Graphics } from "../vespers/display";
export interface Callbacks {
  pause(): void;
  map(): void;
  sound(): void;
  fullscreen(): void;
  hand(kind: Hand): void;
  // A name and, sometimes, a line of verse below it.
  arrive(title: string, line: string): void;
  woke(count: number, line: string, lesson: Lesson | null): void;
  // How many are in this land, the player among them. None when out of reach.
  people(count: number): void;
  say(line: string, lesson: Lesson | null): void;
  whisper(text: string): void;
  chat(): void;
  state(s: {
    stage: "held" | "out";
    near: boolean;
    hour: number;
    spell: SpellId;
    flying: boolean;
    flight: number;
    rest: number;
    gazeNear: boolean;
    foe: Foe | null;
  }): void;
  error(message: unknown): void;
}
// Sixteen real minutes to a day.
const hoursPerSecond = 24 / (16 * 60);
const start = 16.6;
const warm = new Color(1, 0.52, 0.18);
const cool = new Color(0.36, 1, 0.72);
const moonlight = new Color(0.38, 0.71, 1);
const pale = new Color(1, 0.93, 0.78);
const sunlit: Blow = { damage: 30, breaks: 0.34, push: 5, heavy: true, radiant: true };
const flamePalette = flames.map((_, i) => new Color(tintOf(i)));

// One named land and everything standing on it.
class World {
  readonly land: Land;
  readonly terrain: Terrain;
  readonly flora: Flora;
  readonly places: Places;
  readonly ground: Ground;
  readonly player: Player;
  readonly creatures: Creatures;
  readonly shibas: Shibas;
  readonly magic: Magic;
  readonly sanctuary: Sanctuary;
  readonly rifts: Rifts;
  readonly roots: Roots[] = [];
  readonly woken: Set<string>;
  readonly trail: number[];
  readonly fresh: boolean;
  time: number;
  played: number;
  // Others standing close enough to lend their flame.
  friends = 0;
  ox = 0;
  oz = 0;
  private readonly soil: Surface;
  private readonly looks: Looks;

  constructor(
    readonly name: string,
    private readonly view: View,
    readonly jobs: Jobs,
    art: Artwork,
    light: boolean,
    private readonly clock: () => number,
    air: Uniforms,
  ) {
    const { scene, shared } = view,
      saved = restore(name);
    this.fresh = !saved;
    this.woken = new Set(saved?.woken);
    this.trail = saved?.trail ?? [];
    this.time = saved?.time ?? start;
    this.played = saved?.played ?? 0;
    this.land = new Land(name.toLowerCase());
    this.soil = groundSurface(shared);
    this.looks = {
      stone: stoneSurface(shared),
      ivy: leafSurface(shared, [0, 0, 300, 320]),
      cave: caveSurface(shared),
    };
    // It levels the ground it stands on, so nothing may be planted before it.
    this.sanctuary = new Sanctuary(this.land, scene, view.over, shared, air, jobs, (boxes) =>
      this.ground.bridges.push(...boxes),
    );
    this.terrain = new Terrain(this.land, scene, jobs, this.soil, light ? 1.6 : 2.1);
    this.flora = new Flora(this.land, scene, jobs, shared, view.renderer, light, (x, z, y) =>
      this.sanctuary.bars(x, z) || this.rifts.bars(x, z) || this.places.bars(x, z, y),
    );
    this.places = new Places(
      this.land,
      scene,
      jobs,
      this.looks,
      shared,
      (key) => this.woken.has(key),
      (p) => this.built(p),
      light ? 480 : 700,
    );
    this.ground = new Ground(this.land, this.places, this.flora);
    this.rifts = new Rifts(
      this.land,
      this.ground,
      this.flora,
      this.sanctuary,
      scene,
      view.over,
      shared,
      air,
      jobs,
      new Set(saved?.sealed),
    );
    this.player = new Player(this.ground);
    this.creatures = new Creatures(this.land, this.ground, scene, shared, art.deer);
    this.shibas = new Shibas(this.land, this.ground, scene, shared, art.shiba);
    this.shibas.setCompanionCoat(loadLook().shiba);
    this.magic = new Magic(
      this.land,
      this.ground,
      this.places,
      this.flora,
      this.player,
      (span) => this.bridge(span, false),
      () => this.woken.size,
      () => this.friends,
    );
    const b = this.sanctuary.spawnPoint();
    this.player.x = saved?.x ?? b.x;
    this.player.z = saved?.z ?? b.z;
    this.player.y = saved?.y ?? b.y;
    // A walk kept from before the hall was here may have ended under its floor.
    if (this.sanctuary.contains(this.player.x, this.player.z)) this.player.y = Math.max(this.player.y, b.y);
    this.player.eye = this.player.y + 1.7;
    this.player.yaw = saved?.yaw ?? b.yaw;
    this.player.pitch = saved ? 0 : 0.1;
    for (const [x, y, z, r] of saved?.blooms ?? []) this.flora.blooms.push({ x, y, z, r, born: 0 });
    for (const span of saved?.roots ?? []) this.bridge(span, true);
    this.centre(true);
  }
  private built(p: Place) {
    const { site } = p;
    if (p.garden.length) this.flora.extras.set(site.key, p.garden);
    this.flora.replant(site.x, site.z, site.pad + 12);
  }
  // Flowers and roots that others have grown here.
  plant(p: number[], born: number) {
    const { blooms } = this.flora;
    if (blooms.some((b) => sameBloom([b.x, b.y, b.z], p))) return;
    if (blooms.length > 390) {
      const far = blooms.filter((b) => b.shared).sort((a, b) => this.away(b.x, b.z) - this.away(a.x, a.z))[0];
      if (far) blooms.splice(blooms.indexOf(far), 1);
    }
    this.flora.bloom({ x: p[0], y: p[1], z: p[2], r: 4.6, born, shared: true });
  }
  span(p: number[], grown: boolean) {
    return this.bridge({ a: [p[0], p[1], p[2]], b: [p[3], p[4], p[5]] }, grown, true);
  }
  remember(t: Traces) {
    for (const p of t.roots) this.span(p, true);
    for (const p of t.blooms) this.plant(p, 0);
  }
  private away(x: number, z: number) {
    return Math.hypot(x - this.player.x, z - this.player.z);
  }
  bridge(span: Span, grown: boolean, shared = false) {
    // One way across is enough.
    if (
      this.roots.some(
        (r) =>
          Math.hypot(r.span.b[0] - span.b[0], r.span.b[2] - span.b[2]) < 4 &&
          Math.hypot(r.span.a[0] - span.a[0], r.span.a[2] - span.a[2]) < 6,
      )
    )
      return false;
    const r = new Roots(
      span,
      this.view.scene,
      this.view.shared,
      this.land,
      this.flora,
      grown,
      this.clock(),
      shared,
    );
    r.shift(this.ox, this.oz);
    this.roots.push(r);
    this.ground.bridges.push(...r.boxes);
    if (this.roots.length > 60) {
      // Let go of whichever bridge is furthest away, a stranger's before one's own.
      const far = (o: Roots) => {
        const { a, b } = o.span;
        return this.away(...middle([...a, ...b])) + (o.shared ? 1e7 : 0);
      };
      const old = this.roots.reduce((a, b) => (far(b) > far(a) ? b : a));
      this.roots.splice(this.roots.indexOf(old), 1);
      this.ground.bridges.splice(this.ground.bridges.indexOf(old.boxes[0]), old.boxes.length);
      old.dispose();
    }
    return true;
  }
  // Shaders only keep a few metres of precision far from the middle, so the
  // whole world is drawn relative to a nearby point that follows the player.
  centre(force = false) {
    const { x, z } = this.player;
    if (!force && Math.abs(x - this.ox) < 460 && Math.abs(z - this.oz) < 460) return;
    this.ox = Math.round(x / 512) * 512;
    this.oz = Math.round(z / 512) * 512;
    this.terrain.shift(this.ox, this.oz);
    this.flora.shift(this.ox, this.oz);
    this.places.shift(this.ox, this.oz);
    this.sanctuary.shift(this.ox, this.oz);
    this.rifts.shift(this.ox, this.oz);
    for (const r of this.roots) r.shift(this.ox, this.oz);
    this.view.stale();
  }
  settle(dt: number, time: number) {
    const { x, y, z } = this.player;
    this.rifts.settle(x, z, y);
    this.terrain.update(x, z);
    this.flora.update(x, z);
    this.places.update(x, z, dt, time);
  }
  save() {
    const p = this.player,
      round = (v: number) => Math.round(v * 100) / 100;
    const s: Saved = {
      x: round(p.x),
      y: round(p.y),
      z: round(p.z),
      yaw: round(p.yaw),
      time: this.time,
      woken: [...this.woken],
      blooms: this.flora.blooms
        .filter((b) => !b.shared)
        .slice(-140)
        .map((b) => [b.x, b.y, b.z, b.r].map(round)),
      roots: this.roots.filter((r) => !r.shared).map((r) => r.span),
      trail: this.trail.slice(-3000),
      played: Math.round(this.played),
      sealed: [...this.rifts.sealed],
    };
    keep(this.name, s);
  }
  dispose() {
    this.jobs.clear();
    this.creatures.dispose();
    this.shibas.dispose();
    this.roots.forEach((r) => r.dispose());
    this.rifts.dispose();
    this.sanctuary.dispose();
    this.places.dispose();
    this.flora.dispose();
    this.terrain.dispose();
    for (const l of [this.soil, this.looks.stone, this.looks.ivy, this.looks.cave]) {
      l.look.dispose();
      l.caster.dispose();
    }
  }
}

export async function load(canvas: HTMLCanvasElement, name: string, on: Callbacks, cancel: AbortSignal) {
  const light = matchMedia("(pointer: coarse)").matches;
  let view: View;
  try {
    view = new View(canvas, new Hours(), light);
  } catch {
    throw Error("This browser can’t draw the world. Turn on hardware acceleration, or try another browser.");
  }
  try {
    const art = await loadArtwork(view.renderer, light, cancel);
    cancel.throwIfAborted();
    view.art = art;
    const game = new Game(canvas, view, art, name, light, on);
    await game.prepare(cancel);
    cancel.throwIfAborted();
    return game;
  } catch (e) {
    view.dispose();
    throw e;
  }
}

export class Game {
  world!: World;
  private readonly controls;
  private readonly sound = new Sound();
  private readonly fires;
  private readonly spells;
  private readonly travellers;
  private company: Company | null = null;
  private met = false;
  private called = -9;
  private readonly arms;
  private readonly jobs = new Jobs();
  private readonly frames;
  private readonly size;
  private readonly events = new AbortController();
  private readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  private resolution = new Resolution("auto");
  private mode: "title" | "walk" | "paused" = "title";
  private chatting = false;
  private muted = false;
  private hidden = false;
  private frame = 0;
  private last = 0;
  private age = 0;
  private veil = 1;
  private veilTo = 0;
  private hurry = 0;
  private turnX = 0;
  private turnY = 0;
  private inside = 0;
  private cover = 0;
  private flood = 0.3;
  private bright = 0;
  private flicker = 1;
  private place = "";
  private saved = 0;
  private lastCloudSync = 0;
  private cloudPushTimer = 0;
  private told = 0;
  private lastState = "";
  private readonly fighter = new Fighter();
  // Seconds left in which a blow holds the whole world still.
  private hold = 0;
  // What a blow does to the head: up, left, and to one side.
  private readonly kick: V = [0, 0, 0];
  private readonly wished = { forward: 0, side: 0 };
  private lean = 0;
  private dead = false;
  private readonly eye: V = [0, 0, 0];
  private readonly dir: V = [0, 0, -1];
  private readonly head: V = [0, 0, 0];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly view: View,
    private readonly art: Artwork,
    name: string,
    private readonly light: boolean,
    private readonly on: Callbacks,
  ) {
    this.fires = new FireShow(view.over, view.shared);
    this.spells = new Spells(view.over);
    this.travellers = new Travellers(
      view.scene,
      view.over,
      view.shared,
      this.fires.uniforms,
      view.emberTex,
      view.emberOrigin,
      art.wanderer,
    );
    this.arms = new Arms(view.over, view.shared, art.torch, art.sword);
    this.frames = new FrameQueue(view.renderer.getContext() as WebGL2RenderingContext);
    this.raise(name);
    this.controls = new Controls(canvas, {
      playing: () => this.mode === "walk" && !this.hidden && !this.chatting,
      look: (x, y) => {
        this.world.player.look(x, y);
        this.turnX += x;
        this.turnY += y;
      },
      flame: (x, y) => this.flame(x, y),
      use: () => this.use(),
      recall: () => this.world.magic.recall(),
      sword: (down) => this.sword(down),
      guard: (down) => this.guard(down),
      dodge: () => this.dodge(),
      drop: () => this.fighter.drop(),
      hail: () => this.hail(),
      spell: (idx) => this.selectSpell(idx as SpellId),
      chat: () => this.openChat(),
      pause: () => this.open("menu"),
      map: () => this.open("map"),
      sound: on.sound,
      fullscreen: on.fullscreen,
      hand: on.hand,
    });
    this.arm();
    const { signal } = this.events;
    canvas.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        this.stop();
        on.error(
          Error("The browser took back its graphics memory. Your walk is saved. Try again to carry on."),
        );
      },
      { signal },
    );
    document.addEventListener(
      "visibilitychange",
      () => {
        this.last = 0;
        this.hidden = document.hidden;
        if (this.hidden) this.keep();
        this.controls.release();
        this.sound.play(!this.hidden && !this.muted && this.mode === "walk");
      },
      { signal },
    );
    window.addEventListener("pagehide", () => this.keep(), { signal });
    this.size = new ResizeObserver(() => this.resize());
    this.size.observe(canvas);
    this.resize();
  }

  private raise(name: string) {
    this.part();
    this.world?.dispose();
    const w = (this.world = new World(name, this.view, this.jobs, this.art, this.light, () => this.age, this.fires.uniforms));
    const { magic: m, player, creatures, rifts } = w;
    m.onThrow = (flight) => {
      this.arms.throwing();
      this.sound.now?.throw();
      this.company?.flameFlight(flight);
    };
    m.onHome = () => this.sound.now?.home();
    m.onLand = (x, z) => {
      creatures.startle(x, z);
      rifts.applyLightPulse(m.x, m.y, m.z, 5.5, 0.55, this.fires);
    };
    m.onRide = () => this.sound.now?.ride();
    m.onGrow = (kind, at) => {
      this.sound.now?.grow(kind === "roots");
      this.company?.grow(kind === "roots" ? "root" : "bloom", at);
    };
    m.onWake = (p) => {
      this.company?.wake(p.site.key);
      this.wake(p);
    };
    player.onStep = (kind, weight) => {
      const s = this.sound.now;
      if (!s) return;
      if (kind === "land" || kind === "splash") s.land(weight, kind === "splash");
      else if (kind === "step") s.step(this.footing(), weight);
      else s.step(this.footing(), 0.6);
    };
    rifts.onPortal = (from, to) => this.cross(from, to);
    rifts.onSeal = () => {
      this.sound.now?.shut();
      player.bob -= 0.12;
      w.shibas.excite(player.x, player.z);
      this.on.arrive(...shutting);
      this.keep();
    };
    rifts.onBanish = () => this.sound.now?.release();
    rifts.onLunge = () => this.sound.now?.lunge();
    rifts.onTell = (kind, long, at) => this.sound.now?.tell(kind, long, this.panOf(at));
    rifts.onOrb = (at, back) => {
      if (back) {
        this.sound.now?.parry();
        this.impact(0.05, 0.02, 0, 0.02);
      } else this.sound.now?.orb(this.panOf(at));
    };
    rifts.onStagger = () => this.sound.now?.shatter();
    rifts.onRam = () => {
      this.sound.now?.bite(true, true);
      this.impact(0.05, -0.03, 0, 0);
    };
    rifts.onClash = (how, dx, dz) => this.clash(how, dx, dz);
    rifts.onMeet = (kind) => this.on.say("", doors[kind]);
    rifts.onEvent = (e) => this.company?.riftEvent(e.kind, e.id, e.amount);
    creatures.onCall = (kind) => kind === "stag" && this.sound.now?.stag();
    this.place = "";
    this.bright = 0;
  }

  // ---- other people

  // Let others in, and be seen by them.
  join(invitation: Invitation | null = null) {
    this.part();
    if (alone()) return;
    const w = this.world;
    this.company = new Company(w.name, invitation?.copy ?? -1, w.land, () => this.stance(), {
      people: (n) => this.on.people(n),
      hail: (o) => this.hailed(o),
      traces: (t) => w.remember(t),
      bloom: (p) => w.plant(p, this.age),
      root: (p) => {
        if (w.span(p, false)) this.sound.now?.grow(true);
      },
      wake: (key, flame) => this.witness(key, flame),
      field: (f) => this.view.setEmberField(f.originX, f.originZ, w.ox, w.oz, f.cells, flamePalette),
      whisper: (text) => this.on.whisper(text),
      rift: (ev) => w.rifts.applyRemoteEvent(ev, this.fires),
    });
    if (typeof window !== "undefined" && new URLSearchParams(location.search).get("bench") === "1") {
      // Synthetic crowd harness for local/headless GPU LOD benchmarking (never active for normal visitors).
      (window as unknown as Record<string, unknown>).__emberwoldBench = (count = 1000, fieldCrowd = 10_000) => {
        const c = this.company;
        if (!c) return 0;
        const { player: p } = this.world,
          now = performance.now();
        for (let i = 0; i < Math.min(count, 950); i++) {
          const closeShowcase = count <= 8;
          const fx = -Math.sin(p.yaw),
            fz = -Math.cos(p.yaw),
            rx = Math.cos(p.yaw),
            rz = -Math.sin(p.yaw);
          const a = (i / Math.min(count, 950)) * Math.PI * 2,
            dist = 35 + ((i * 19.7) % 920),
            x = closeShowcase ? p.x + fx * (6.2 + (i % 2) * 1.8) + rx * ((i - (count - 1) / 2) * 2.1) : p.x + Math.cos(a) * dist,
            z = closeShowcase ? p.z + fz * (6.2 + (i % 2) * 1.8) + rz * ((i - (count - 1) / 2) * 2.1) : p.z + Math.sin(a) * dist,
            y = this.world.land.height(x, z),
            yaw = closeShowcase ? p.yaw + Math.PI * 0.85 : a + Math.PI,
            slot = 10 + i;
          c.others.set(slot, {
            id: slot,
            flame: i % flames.length,
            look: {
              flame: i % flames.length,
              cloak: i % cloaks.length,
              helm: i % helms.length,
              shiba: (i % (shibaCoats.length - 1)) + 1,
            },
            hailAt: closeShowcase && i === 0 ? now : -9e9,
            state: closeShowcase && i === 1 ? bits.strike : 0,
            x,
            y,
            z,
            yaw,
            fx: x,
            fy: y + 1.5,
            fz: z,
            knots: [
              {
                knot: {
                  slot,
                  age: 0,
                  x,
                  z,
                  speed: closeShowcase ? 2.4 : 3.5,
                  heading: closeShowcase ? yaw : a + Math.PI * 0.5,
                  yaw,
                  turn: closeShowcase ? 0.05 : 0.25,
                  state: closeShowcase && i === 1 ? bits.strike : 0,
                  onGround: true,
                  y: null,
                },
                when: now,
              },
            ],
            delay: 250,
            lateness: 50,
            jitter: 10,
            ex: 0,
            ey: 0,
            ez: 0,
            lit: 1,
            speed: 3.5,
            leaving: false,
            version: 1,
            flight: null,
            from: null,
          });
        }
        const cells = new Uint8Array(1024),
          ox = Math.floor(p.x / 512) * 4 - 16,
          oz = Math.floor(p.z / 512) * 4 - 16;
        // Put a glowing 10,000-player bonfire gathering 600 m ahead of the player's gaze!
        const fx = -Math.sin(p.yaw),
          fz = -Math.cos(p.yaw);
        for (let k = 0; k < 28; k++) {
          const d = 320 + k * 55,
            spread = (k % 5) - 2;
          const wx = p.x + fx * d + -fz * spread * 128,
            wz = p.z + fz * d + fx * spread * 128;
          const rx = Math.floor(wx / 128) - ox,
            rz = Math.floor(wz / 128) - oz;
          if (rx >= 0 && rx < 32 && rz >= 0 && rz < 32)
            cells[rz * 32 + rx] = packEmberCellV2(Math.max(10, Math.round(fieldCrowd / (1 + k * 2))), k % 7);
        }
        this.view.setEmberField(ox, oz, this.world.ox, this.world.oz, cells, flamePalette);
        c.emberField = { people: fieldCrowd, time: 0, originX: ox, originZ: oz, cells };
        return c.others.size;
      };
    }
  }
  private part() {
    this.company?.dispose();
    this.company = null;
    this.on.people(0);
  }
  get sharing() {
    return !alone();
  }
  share(on: boolean) {
    alone(!on);
    if (on) this.join();
    else this.part();
  }
  get flameColor() {
    return this.company?.flame ?? myFlame();
  }
  get characterLook(): CharacterLook {
    return loadLook();
  }
  setCharacterLook(next: Partial<CharacterLook>): CharacterLook {
    const saved = saveLook(next);
    this.world.shibas.setCompanionCoat(saved.shiba);
    if (!alone() && this.company) {
      const copy = this.company.copy;
      this.join(copy >= 0 ? { land: this.world.name, copy, x: this.world.player.x, z: this.world.player.z } : null);
    }
    clearTimeout(this.cloudPushTimer);
    this.cloudPushTimer = window.setTimeout(() => {
      if (!this.dead) void pushProfile();
    }, 1500);
    return saved;
  }
  setFlameColor(next: number) {
    return this.setCharacterLook({ flame: next }).flame;
  }
  async syncCloud(newKey?: string): Promise<SyncResult> {
    this.keep(false);
    let keyToUse: string | undefined;
    if (newKey !== undefined) {
      const valid = setTravellerKey(newKey);
      if (!valid)
        return {
          ok: false,
          key: "",
          lands: 0,
          pulled: false,
          pushed: false,
          error: "Key must look like EMBER-XXXX-XXXX",
        };
      keyToUse = valid;
    }
    const res = await syncProfile(keyToUse, newKey !== undefined);
    if (res.ok && !this.dead) {
      const look = loadLook();
      this.world.shibas.setCompanionCoat(look.shiba);
      const merged = restore(this.world.name);
      if (merged) {
        for (const k of merged.woken) this.world.woken.add(k);
      }
      if (res.look && !alone() && this.company) {
        const copy = this.company.copy;
        this.join(copy >= 0 ? { land: this.world.name, copy, x: this.world.player.x, z: this.world.player.z } : null);
      }
      this.lastCloudSync = performance.now();
    }
    return res;
  }
  async pullCloudQuiet() {
    const res = await pullProfile();
    if (!this.dead && res.ok) {
      const look = loadLook();
      this.world.shibas.setCompanionCoat(look.shiba);
      const merged = restore(this.world.name);
      if (merged) for (const k of merged.woken) this.world.woken.add(k);
    }
    return res;
  }
  private stance(): Stance {
    const { player: p, magic, time } = this.world,
      out = magic.stage !== "held",
      [fx, fy, fz] = out ? [magic.x, magic.y, magic.z] : torchOf(p, p.swimming);
    return {
      x: p.x,
      y: Math.max(p.y, p.swimming ? -1.2 : -1e9),
      z: p.z,
      vx: p.vx,
      vz: p.vz,
      // Others put whoever is on the ground on the bare land, so a floor is said aloud.
      onGround: Math.abs(p.y - this.world.land.height(p.x, p.z)) < 0.25 && p.onGround && !p.swimming && !p.climbing && !magic.ride,
      yaw: p.yaw,
      fx,
      fy,
      fz,
      hour: time % 24,
      state:
        (out ? bits.out : 0) |
        (p.swimming ? bits.swim : 0) |
        (this.fighter.striking ? bits.strike : 0) |
        (this.hurry > 0.02 ? bits.hurry : 0),
    };
  }
  // Somebody else has woken a place. Stand close enough and it wakes for you too.
  private witness(key: string, flame: number) {
    const w = this.world,
      p = w.places.list.get(key);
    if (!p?.ready || p.awake) return;
    if (Math.hypot(p.site.x - w.player.x, p.site.z - w.player.z) > Math.max(90, p.site.pad + 60)) return;
    p.wake();
    this.fires.burst(p.heart.x, p.heart.y, p.heart.z, 90, 3.4, new Color(tintOf(flame)));
    this.wake(p);
  }
  hail() {
    if (this.age - this.called < 1.2) return;
    this.called = this.age;
    this.arms.throwing();
    const [x, y, z] = this.head;
    this.flare(x, y, z, warm);
    this.sound.now?.hail(this.company?.flame ?? 0, 1);
    this.company?.hail();
    this.world.shibas.excite(this.world.player.x, this.world.player.z);
  }
  private hailed(o: Other) {
    const { player: p } = this.world,
      [x, y, z] = torchOf(o),
      d = Math.hypot(x - p.x, z - p.z),
      side = ((x - p.x) * Math.cos(p.yaw) - (z - p.z) * Math.sin(p.yaw)) / Math.max(d, 1);
    this.flare(x, y, z, new Color(tintOf(o.flame)));
    this.sound.now?.hail(o.flame, 0.25 + 0.75 * smooth(500, 10, d), side * 0.8);
  }
  // A call is a handful of light thrown straight up, to be seen over the trees.
  private flare(x: number, y: number, z: number, colour: Color) {
    this.fires.burst(x, y, z, 24, 1.6, colour, 6);
    for (let i = 0; i < 46; i++)
      this.fires.spark(
        x,
        y + i * 0.05,
        z,
        (Math.random() - 0.5) * 1.6,
        7 + Math.random() * 26,
        (Math.random() - 0.5) * 1.6,
        1.4 + Math.random() * 1.7,
        0.05 + Math.random() * 0.05,
        colour,
        7,
        0.4,
      );
  }
  invitation() {
    const { name, player: p } = this.world;
    return invite({ land: name, copy: this.company?.copy ?? -1, x: p.x, z: p.z });
  }
  // Make the ground you will stand on before showing it.
  async prepare(cancel?: AbortSignal) {
    const w = this.world,
      end = performance.now() + 9000;
    do {
      w.settle(0, this.age);
      this.jobs.run(24);
      await new Promise((done) => setTimeout(done));
      cancel?.throwIfAborted();
      if (this.dead) return;
    } while (this.jobs.waiting && performance.now() < end);
    w.settle(0, this.age);
    // Draw once unseen, so every shader is ready before the first real frame.
    this.look();
    this.paint(0.016);
    // Loading is slow for its own reasons and says nothing about the picture.
    this.last = 0;
    this.resolution = new Resolution(this.resolution.mode);
    this.resize();
    if (!this.frame) this.frame = requestAnimationFrame(this.loop);
  }

  private resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    if (!w || !h || this.dead) return;
    const { width, height } = this.resolution.size(w, h, window.devicePixelRatio, this.light);
    this.view.resize(width, height);
    this.view.scale(this.resolution.scale);
    this.last = 0;
    if (this.mode !== "walk" && this.frame) this.paint(0);
  }
  settings(graphics: Graphics, brightness: number, sensitivity: number) {
    this.view.brightness = brightness;
    this.controls.sensitivity = sensitivity;
    if (graphics !== this.resolution.mode) this.resolution = new Resolution(graphics);
    this.resize();
  }

  // ---- what the player can do

  private aimAt(x?: number, y?: number): V {
    const d = new Vector3(x ?? 0, y ?? 0, 0.5)
      .unproject(this.view.camera)
      .sub(this.view.camera.position)
      .normalize();
    return [d.x, d.y, d.z];
  }
  selectSpell(id: SpellId) {
    const safe = (clamp(Math.floor(id), 0, 4) as SpellId);
    this.spells.select(safe);
    this.lastState = "";
  }
  // True when another live traveller is close (<=28 m) and meets your gaze.
  canWhisper(): boolean {
    const others = this.company?.others;
    if (!others) return false;
    const { eye, dir } = this;
    for (const o of others.values()) {
      if (o.echo || o.leaving || o.lit < 0.35) continue;
      const dx = o.x - eye[0],
        dy = o.y + 1.4 - eye[1],
        dz = o.z - eye[2],
        d = Math.hypot(dx, dy, dz);
      if (d > 28) continue;
      if (d < 7) return true;
      const dot = (dx * dir[0] + dy * dir[1] + dz * dir[2]) / d;
      if (dot > 0.62) return true;
    }
    return false;
  }
  openChat() {
    if (this.mode !== "walk" || this.chatting) return;
    this.chatting = true;
    this.controls.release();
    this.on.chat();
  }
  closeChat() {
    this.chatting = false;
  }
  sendWhisper(raw: string): { ok: boolean; reason?: string } {
    const text = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 80);
    if (!text) return { ok: false };
    if (!this.canWhisper()) return { ok: false, reason: "Look toward someone nearby to speak quietly." };
    this.company?.whisper(text);
    this.on.whisper(text);
    return { ok: true };
  }
  flame(x?: number, y?: number) {
    const { magic, player, woken } = this.world;
    this.look();
    const power = Math.min(woken.size, 8);
    const chosen = this.spells.selected;
    if (chosen === 1) {
      // Gale Ascent: soar freely into the sky!
      const on = player.toggleFlight();
      if (on) {
        this.spells.burstGale(player.x, player.y, player.z, this.fires);
        this.sound.now?.ride();
      }
      return;
    }
    if (chosen === 2) {
      // Sunblade Cleave: blazing solar crescent that chops trees & cleaves shadows!
      const d = this.aimAt(x, y);
      if (this.spells.castSunblade(this.eye, d, player.yaw, player.pitch, power, this.fires)) {
        this.fighter.flourish("heavy");
        this.sound.now?.sword("heavy");
        this.sound.now?.throw();
        this.impact(0, 0, 0.022, -0.02);
      }
      return;
    }
    if (chosen === 3) {
      // Starfall Nova: radiant pillar & expanding shockwave of light!
      if (this.spells.castNova([player.x, player.y, player.z], power, this.fires)) {
        this.arms.throwing();
        this.sound.now?.hail(this.company?.flame ?? 0, 1);
        this.world.rifts.applyLightPulse(player.x, player.y + 1, player.z, 18 + power * 2.5, 1, this.fires);
      }
      return;
    }
    if (chosen === 4) {
      // Sanctuary Beam: focused beam of light forward!
      const d = this.aimAt(x, y);
      if (this.spells.castBeam(this.head, d, power, this.fires)) {
        this.arms.throwing();
        this.sound.now?.throw();
      }
      return;
    }
    // 0: Ember Flight — send flame anywhere (including skyward or at stalkers) and ride vertically.
    if (magic.stage === "held") {
      const dir = this.aimAt(x, y),
        wide = x === undefined ? 0.13 : 0.2;
      magic.cast(this.head, this.eye, dir, wide, this.world.rifts.mark(this.eye, dir, wide, magic.reach));
    } else magic.follow();
  }
  // Go through the door in front of you, or push on it. Failing that, cast the selected spell.
  use() {
    const { player: p, rifts } = this.world;
    if (!rifts.tryInteract(p.x, p.y, p.z)) this.flame();
  }
  private cross(from: V, to: { x: number; y: number; z: number; yaw: number }) {
    const w = this.world,
      p = w.player,
      up = to.y > from[1];
    this.fires.burst(from[0], from[1] + 1.2, from[2], 60, 2.4, warm, 7);
    w.magic.reset();
    p.put(to.x, to.z, to.y);
    p.yaw = to.yaw;
    p.pitch = 0;
    w.centre();
    w.settle(0, this.age);
    this.veil = 1;
    this.fires.burst(to.x, to.y + 1.3, to.z, 130, 3, warm, 7);
    this.sound.now?.cross();
    const [title, line] = crossing[up ? "out" : "back"];
    this.on.arrive(title, line);
  }
  // ---- fighting

  private arm() {
    const f = this.fighter;
    f.onSwing = (cut) => this.sound.now?.sword(cut);
    f.onLand = (cut, move) => this.struck(cut, move);
    f.onReady = () => this.sound.now?.ready();
    f.onGuard = () => {
      const m = this.world.magic;
      if (m.stage === "held") m.torch = Math.min(m.torch, 0.8);
    };
    f.onStep = () => this.quickstep();
  }
  // Which ear something is heard in.
  private panOf(at: V) {
    const { player: p } = this.world,
      dx = at[0] - p.x,
      dz = at[2] - p.z;
    return ((dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / Math.max(1, Math.hypot(dx, dz))) * 0.7;
  }
  // The weight of a blow: the world stops for a moment and the head is thrown.
  private impact(hold: number, up: number, left: number, roll: number) {
    if (this.still) return;
    this.hold = Math.max(this.hold, hold);
    this.kick[0] += up;
    this.kick[1] += left;
    this.kick[2] += roll;
  }
  sword(down: boolean) {
    this.fighter.swing(down);
  }
  guard(down: boolean) {
    this.fighter.guard(down);
  }
  dodge() {
    if (this.world.player.sure && !this.world.magic.ride) this.fighter.evade();
  }
  private quickstep() {
    const { player: p } = this.world,
      { forward, side } = this.wished,
      l = Math.hypot(forward, side),
      // With nowhere in mind, straight back.
      f = l > 0.2 ? forward / l : -1,
      s = l > 0.2 ? side / l : 0,
      sin = Math.sin(p.yaw),
      cos = Math.cos(p.yaw),
      x = -sin * f + cos * s,
      z = -cos * f - sin * s;
    p.dash(x, z);
    this.lean = s;
    this.sound.now?.dash();
    for (let i = 0; i < 34; i++) {
      const w = (Math.random() - 0.5) * 0.9,
        back = 1 + Math.random() * 4;
      this.fires.spark(
        p.x - z * w,
        p.y + 0.06 + Math.random() * 0.3,
        p.z + x * w,
        x * (6 - back) + (Math.random() - 0.5),
        0.5 + Math.random() * 1.3,
        z * (6 - back) + (Math.random() - 0.5),
        0.5 + Math.random() * 0.9,
        0.016 + Math.random() * 0.022,
        warm,
        5,
        0.6,
      );
    }
  }
  // Sparks struck off the sword itself. This near the eye they have to be small.
  private spray(at: V, count: number, speed: number, colour: Color) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.283,
        v = speed * (0.25 + Math.random() ** 2),
        out = Math.random() * 1.2;
      this.fires.spark(
        at[0],
        at[1],
        at[2],
        Math.cos(a) * v + this.dir[0] * out,
        Math.random() * v * 0.9 - v * 0.15,
        Math.sin(a) * v + this.dir[2] * out,
        0.25 + Math.random() * 0.6,
        0.004 + Math.random() * 0.009,
        colour,
        11,
        0.5,
      );
    }
  }
  // An attack has arrived. How it ends was settled by the fighter.
  private clash(how: Clash, dx: number, dz: number) {
    const { player: p, magic: m } = this.world,
      s = this.sound.now,
      [ex, ey, ez] = this.eye,
      at: V = [ex + this.dir[0] * 1.15, ey + this.dir[1] * 1.15 - 0.08, ez + this.dir[2] * 1.15];
    if (how === "slip") return;
    if (how === "parry") {
      this.spray(at, 120, 7, warm);
      this.spray(at, 50, 3.5, pale);
      this.arms.knock(0.7);
      this.impact(0.065, 0.03, -0.012, 0.035);
      s?.parry();
      return;
    }
    if (how === "block") {
      this.spray(at, 38, 4, pale);
      this.arms.knock(1);
      this.impact(0.03, 0.02, 0, 0.012);
      p.shove(dx * 6, dz * 6);
      if (m.stage === "held") m.torch = Math.min(m.torch, 0.55);
      s?.block();
      return;
    }
    // A shove and a guttering torch, and nothing worse than that.
    if (m.ride) return;
    p.vx = dx * 7.5;
    p.vz = dz * 7.5;
    p.vy = 2.2;
    p.onGround = false;
    p.bob -= 0.2;
    p.climbing = null;
    if (m.stage === "held") m.torch = 0.12;
    this.impact(0.045, 0.05, 0.02, 0.06);
    s?.land(0.8, false);
    s?.bite(false, true);
  }
  private struck(cut: Cut, move: Move) {
    const { player: p, rifts } = this.world,
      s = this.sound.now;
    // The feet follow a blow, but not into the thing it is meant for.
    if (p.sure && !rifts.foeWithin(p.x, p.z, 2.7)) p.shove(this.dir[0] * move.step, this.dir[2] * move.step);
    // Thrown the way the blade is going.
    const [up, left, roll] = { sweep: [0, 0.012, -0.012], back: [0, -0.012, 0.012], cleave: [-0.034, 0, 0], heavy: [-0.008, 0.024, -0.026] }[cut],
      hit = rifts.cleaveArc(this.eye, this.dir, move.reach, move.wide, move, this.fires);
    if (hit.hits) {
      s?.bite(hit.open > 0, move.heavy);
      this.impact(hit.kills ? 0.07 : move.heavy ? 0.06 : hit.open ? 0.04 : 0, up * 1.5, left * 1.5, roll * 1.5);
      this.arms.knock(move.heavy ? 0.35 : 0.2);
      p.bob -= move.heavy ? 0.07 : 0.03;
      return;
    }
    this.impact(0, up * 0.5, left * 0.5, roll * 0.5);
    const h = this.world.ground.ray(...this.eye, ...this.dir, cut === "heavy" ? 2.8 : 2.3);
    if (h.missed || h.water) return;
    const box = Math.abs(h.y - this.world.land.height(h.x, h.z)) > 0.3;
    if (box || move.heavy)
      this.fires.burst(h.x + h.nx * 0.05, h.y + 0.05, h.z + h.nz * 0.05, move.heavy ? 34 : 14, move.heavy ? 2.6 : 1.6, warm, 6);
    s?.strike(box);
    p.bob -= 0.03;
  }
  // Sparks shed by a blade that is being held back.
  private shed(dt: number) {
    const { charge } = this.fighter;
    if (charge < 0.05 || Math.random() > dt * 70 * charge) return;
    const { camera } = this.view,
      [x, y] = this.arms.edge(Math.random() ** 0.7),
      d = new Vector3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    this.fires.spark(
      this.eye[0] + d.x * 0.9,
      this.eye[1] + d.y * 0.9,
      this.eye[2] + d.z * 0.9,
      (Math.random() - 0.5) * 0.7 + this.world.player.vx,
      0.3 + Math.random() * 0.9,
      (Math.random() - 0.5) * 0.7 + this.world.player.vz,
      0.3 + Math.random() * 0.4,
      0.004 + Math.random() * 0.006,
      Math.random() < 0.7 ? warm : pale,
      8,
      0.6,
    );
  }
  press(button: "jump" | "hours", down: boolean) {
    this.controls.press(button, down);
  }
  private wake(p: Place) {
    const w = this.world;
    if (w.woken.has(p.site.key)) return;
    const n = w.woken.add(p.site.key).size;
    this.sound.now?.wake(n, p.site.kind);
    this.world.shibas.excite(w.player.x, w.player.z);
    this.on.woke(n, reading(n - 1), lessons[n] ?? null);
    this.keep();
  }
  private footing(): Step {
    const { player: p, land, ground } = this.world;
    if (p.y < -0.12) return "water";
    if (
      this.world.roots.some((r) =>
        r.boxes.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 1.3 && Math.abs(b.y1 - p.y) < 0.4),
      )
    )
      return "wood";
    if (ground.hollow(p.x, p.y + 0.8, p.z) || Math.abs(p.y - land.height(p.x, p.z)) > 0.12) return "stone";
    return this.cover > 0.35 ? "leaves" : "earth";
  }

  // ---- modes

  enter() {
    this.mode = "walk";
    this.chatting = false;
    this.controls.release();
    this.last = 0;
    this.canvas.focus({ preventScroll: true });
    this.controls.capture();
    this.sound.play(!this.muted);
  }
  open(what: "menu" | "map") {
    this.stop();
    if (what === "map") this.on.map();
    else this.on.pause();
  }
  private stop() {
    if (this.mode !== "walk") return;
    this.mode = "paused";
    this.chatting = false;
    this.controls.release();
    this.sound.play(false);
    this.keep();
  }
  // Leave for a different land.
  async travel(name: string) {
    if (clean(name).toLowerCase() === this.world.name.toLowerCase()) return;
    this.world.save();
    this.raise(clean(name));
    await this.prepare();
    this.veil = 1;
  }
  async restart() {
    const { name } = this.world;
    forget(name);
    this.raise(name);
    await this.prepare();
    this.veil = 1;
    this.join();
  }
  // Arrive beside somebody, wherever in the land they are.
  async land(x: number, z: number) {
    const { player, magic, ground, land, sanctuary } = this.world;
    this.veil = 1;
    magic.reset();
    const a = Math.random() * Math.PI * 2,
      px = x + Math.sin(a) * 5,
      pz = z + Math.cos(a) * 5,
      y = Math.max(land.height(px, pz), -1.2);
    player.put(px, pz, y);
    player.yaw = a;
    player.pitch = 0;
    this.world.centre();
    await this.prepare();
    player.put(px, pz, ground.floor(px, pz, y + (sanctuary.contains(px, pz) ? 3 : 1)));
    this.veil = 1;
  }
  // Step out of the map beside a place that is awake.
  async visit(site: Site) {
    const { player, magic, ground, land } = this.world;
    this.veil = 1;
    magic.reset();
    const dx = site.door.x - site.x,
      dz = site.door.z - site.z,
      l = Math.hypot(dx, dz),
      far = site.kind === "cave" ? 88 : site.pad + 9;
    const a = l > 1 ? Math.atan2(dx, dz) : site.yaw;
    let best: V = [site.x, 0, site.z],
      score = -1e9;
    for (let k = 0; k < 12; k++) {
      const b = a + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5,
        x = site.x + Math.sin(b) * far,
        z = site.z + Math.cos(b) * far,
        h = land.height(x, z),
        s = (h > 0.2 ? 4 : 0) - k * 0.2 - Math.abs(h - site.y) * 0.1;
      if (s > score) [best, score] = [[x, Math.max(h, -1.2), z], s];
    }
    player.put(best[0], best[2], best[1]);
    player.yaw = Math.atan2(best[0] - site.x, best[2] - site.z);
    player.pitch = 0;
    this.world.centre();
    await this.prepare();
    player.put(best[0], best[2], ground.floor(best[0], best[2], best[1] + 3));
    this.veil = 1;
  }
  chart(
    canvas: HTMLCanvasElement,
    pick: (s: Site) => void,
    hover: (s: Site | null, known: boolean) => void,
    meet: (who: Traveller, going: boolean) => void,
  ) {
    const { land, player, trail, woken } = this.world;
    const state = { x: player.x, z: player.z, yaw: player.yaw, trail, woken, company: this.company };
    return new Chart(canvas, land, state, pick, hover, meet);
  }
  get summary() {
    const { trail, woken, name } = this.world;
    let walked = 0;
    for (let i = 2; i < trail.length; i += 2)
      walked += Math.hypot(trail[i] - trail[i - 2], trail[i + 1] - trail[i - 1]);
    return { name, woken: woken.size, walked, fresh: this.world.fresh && !woken.size && trail.length < 8 };
  }
  mute(value: boolean) {
    this.muted = value;
    if (this.mode === "walk") this.sound.play(!value);
  }
  private keep(cloud = true) {
    if (this.mode === "title" && this.world.fresh) return;
    this.world.save();
    this.saved = this.age;
    const now = performance.now();
    if (cloud && now - this.lastCloudSync > 30_000) {
      this.lastCloudSync = now;
      void pushProfile();
    }
  }

  // ---- every frame

  private look() {
    const { player: p, ox, oz } = this.world,
      { camera } = this.view,
      s = p.sway;
    const calm = this.still ? 0 : 1,
      a = s.phase * Math.PI * 2,
      title = this.mode === "title" && !this.still;
    const up = p.eye + p.bob + Math.abs(Math.sin(a)) * 0.045 * s.amount * calm,
      side = Math.sin(a) * 0.022 * s.amount * calm;
    const yaw = p.yaw + (title ? Math.sin(this.age * 0.07) * 0.09 : 0);
    camera.position.set(p.x - ox + Math.cos(yaw) * side, up, p.z - oz - Math.sin(yaw) * side);
    const lean = p.climbing ? Math.sin(p.climbing.t * Math.PI) * 0.05 : 0;
    const [thrown, left, roll] = this.kick,
      step = this.fighter.stepping < 0 || this.still ? 0 : Math.sin(this.fighter.stepping * Math.PI);
    camera.rotation.set(
      p.pitch - lean * 1.5 + thrown - (this.lean ? 0 : step * 0.02),
      yaw + left,
      -side * 0.12 + lean + roll - step * this.lean * 0.045,
      "YXZ",
    );
    camera.updateMatrixWorld();
    this.eye[0] = camera.position.x + ox;
    this.eye[1] = up;
    this.eye[2] = camera.position.z + oz;
    const d = camera.getWorldDirection(new Vector3());
    [this.dir[0], this.dir[1], this.dir[2]] = [d.x, d.y, d.z];
    // The torch hangs in front of the left hand, wherever the screen shows it.
    const h = new Vector3(this.arms.headOnScreen.x, this.arms.headOnScreen.y + 0.1, 0.5)
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    this.head[0] = this.eye[0] + h.x * 0.95;
    this.head[1] = this.eye[1] + h.y * 0.95;
    this.head[2] = this.eye[2] + h.z * 0.95;
  }

  private advance(dt: number) {
    const w = this.world,
      { player: p, magic, creatures } = w;
    const wish = this.controls.read(dt);
    const hours = wish.hours && w.woken.size >= 3;
    this.hurry = ease(this.hurry, hours ? 1 : 0, hours ? 2.2 : 4, dt);
    // The sky is shared: it turns as fast as the share of people asking it to.
    const share =
      this.company && this.company.people > 1 ? Math.max(1, this.company.hurriers) / this.company.people : 1;
    w.time += dt * hoursPerSecond * (1 + 480 * share * this.hurry * this.hurry);
    if (this.company && this.hurry < 0.02) w.time = this.company.turn(w.time, dt);
    w.played += dt;
    this.wished.forward = wish.forward;
    this.wished.side = wish.side;
    this.fighter.update(dt);
    p.pace = this.fighter.pace;
    if (!magic.ride) p.update(dt, wish);
    // Nobody should ever fall out of the world.
    if (p.y < w.land.height(p.x, p.z) - 2.5 && !w.ground.hollow(p.x, p.y + 0.5, p.z))
      p.put(p.x, p.z, w.land.height(p.x, p.z) + 0.1);
    w.centre();
    if (this.company?.emberField) {
      const f = this.company.emberField;
      this.view.shiftEmberField(f.originX, f.originZ, w.ox, w.oz);
    }
    this.look();
    magic.update(dt, this.age, this.head, this.fires);
    if (magic.ride || magic.rush > 0.5) this.look();
    for (const r of w.roots) r.update(dt);
    this.shed(dt);

    this.keepCompany();
    w.rifts.update(dt, this.age, {
      player: p,
      eye: this.eye,
      dir: this.dir,
      night: this.view.hours.night,
      magic,
      torch: this.head,
      company: [...(this.company?.others.values() ?? [])],
      pushing: wish.push,
      beamActive: this.spells.beamActive,
      // A guard covers the front, and a rider on the flame is not there to be hit.
      defend: (dx, dz) =>
        magic.ride ? "slip" : this.fighter.defend(dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw) > 0.05),
      cutting: this.fighter.cutting,
      fires: this.fires,
    });
    // Close beside a sleeping heart, the flame goes by itself.
    let near = false;
    for (const q of w.places.list.values()) {
      if (q.awake || !q.ready) continue;
      const d = Math.hypot(q.heart.x - p.x, q.heart.y - p.y - 1, q.heart.z - p.z);
      if (d < 2.5) magic.offer(this.head, q);
      if (d < magic.reach) near = true;
    }
    const t = w.trail,
      n = t.length;
    if (!n || Math.hypot(t[n - 2] - p.x, t[n - 1] - p.z) > 70) t.push(Math.round(p.x), Math.round(p.z));

    const site = w.land.siteAt(p.x, p.z),
      d = Math.hypot(site.x - p.x, site.z - p.z),
      ring = site.kind === "cave" ? 92 : site.pad + 26;
    if (d < ring && this.place !== site.key) {
      this.place = site.key;
      const mine = w.woken.has(site.key),
        before = remembered(this.company?.places.get(site.key), mine);
      this.on.arrive(
        site.name,
        [mine ? "" : `${kinds[site.kind].label}${before && "."}`, before].join(" ").trim(),
      );
    } else if (d > ring + 60 && this.place === site.key) this.place = "";

    const surroundings = {
      x: p.x,
      y: p.y,
      z: p.z,
      yaw: p.yaw,
      speed: p.speed,
      sword: this.fighter.striking,
      night: this.view.hours.night,
      wood: this.cover,
      inside: this.inside,
      ox: w.ox,
      oz: w.oz,
      flame: magic.stage === "resting" ? magic : null,
      asleep: (key: string) => !w.woken.has(key),
      lead: w.played > 20,
    };
    creatures.update(dt, this.age, surroundings, this.fires);
    w.shibas.update(dt, this.age, surroundings, this.company, this.fires);
    if (this.age - this.told > 0.12) {
      this.told = this.age;
      const s = {
          stage: magic.stage === "held" ? ("held" as const) : ("out" as const),
          near,
          hour: Math.floor(w.time % 24),
          spell: this.spells.selected,
          flying: p.flying || p.gliding,
          flight: Math.round(p.flight * 20) / 20,
          rest: Math.round(magic.restRemaining * 20) / 20,
          gazeNear: this.canWhisper(),
          foe: w.rifts.foe(this.eye, this.dir),
        },
        f = s.foe,
        fight = f ? [f.shadow, f.strength, f.stagger].map((v) => Math.round(v * 25)).join() : "",
        key = `${s.stage}${s.near}${s.hour}${s.spell}${s.flying}${s.flight}${s.rest}${s.gazeNear}${fight}`;
      if (key !== this.lastState) this.on.state(s);
      this.lastState = key;
      let hum = 0;
      for (const q of w.places.list.values())
        if (q.awake) hum = Math.max(hum, smooth(70, 6, Math.hypot(q.site.x - p.x, q.site.z - p.z)) * q.level);
      this.sound.now?.update({
        night: this.view.hours.night,
        wood: this.cover,
        inside: this.inside,
        hum,
        hurry: this.hurry,
      });
    }
    if (this.age - this.saved > 12) this.keep();
  }

  private keepCompany() {
    const w = this.world,
      { player: p } = w;
    let near = Infinity;
    w.friends = 0;
    for (const o of this.company?.others.values() ?? []) {
      if (o.echo) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z);
      if (d < 25) w.friends++;
      near = Math.min(near, d);
    }
    // On a first walk, the lessons about walking come first.
    if (near < 140 && !this.met && (!w.fresh || w.played > 32)) {
      this.met = true;
      this.on.say("", meeting);
    }
  }

  private paint(dt: number) {
    const { world: w, view, age } = this,
      { player: p, magic, ox, oz } = w,
      { shared: S, hours, gaze } = view;
    hours.set(w.time);
    // What surrounds the player decides how the air and the eye behave.
    const cave = w.ground.hollow(p.x, p.eye - 0.2, p.z),
      deep = cave ? smooth(74, 46, Math.hypot(p.x - cave.site.x, p.z - cave.site.z)) : 0,
      wood = p.y > w.land.height(p.x, p.z) + 40 ? 0 : w.land.wood(p.x, p.z),
      site = w.land.siteAt(p.x, p.z);
    const soon = dt || 99;
    this.inside = ease(this.inside, deep, 2.6, soon);
    this.cover = ease(this.cover, wood * (1 - deep), 0.9, soon);
    this.flood = ease(
      this.flood,
      clamp(
        (site.kind === "valley" ? smooth(190, 60, Math.hypot(site.x - p.x, site.z - p.z)) * 0.8 : 0) +
          0.2 +
          hours.night * 0.25,
      ),
      0.7,
      soon,
    );
    gaze.cover = this.cover * 0.9;
    gaze.inside = this.inside;
    gaze.flood = this.flood;
    const level = mix(
      hours.level * (1 - this.cover * 0.55),
      0.04 + 0.05 * smooth(24, 8, cave ? Math.hypot(p.x - cave.site.x, p.z - cave.site.z) : 99) * hours.level,
      this.inside,
    );
    this.bright = this.bright ? ease(this.bright, level, level > this.bright ? 1.5 : 0.75, soon) : level;
    gaze.exposure = 0.78 / Math.max(this.bright, 0.014) ** 0.37;

    this.flicker = 0.86 + 0.09 * Math.sin(age * 11.3) * Math.sin(age * 7.1) + 0.05 * Math.sin(age * 23.7);
    const held = magic.torch * (this.mode === "title" ? 0 : this.arms.raised),
      wet = p.swimming ? 0.55 : 1;
    S.uTorch.value.set(this.head[0] - ox, this.head[1], this.head[2] - oz, 7.5 * held * this.flicker * wet);
    S.uFlame.value.set(magic.x - ox, magic.y, magic.z - oz, magic.strength);

    w.sanctuary.update(dt, age, hours.night, this.fires, p);
    const fires: (Fire & { d: number })[] = [],
      glints: Parameters<FireShow["update"]>[5] = [];
    // A negative level casts light without drawing a flame. Let the
    // guide's glow reach the grass and nearby trunks as night falls.
    const guide = w.creatures.guide;
    if (guide && hours.night > 0) {
      const { x, y, z } = guide.animal,
        d = Math.hypot(x - p.x, z - p.z);
      if (d < 38)
        fires.push({
          x, y: y + 0.9, z, d,
          size: 0.65,
          tint: moonlight,
          level: -0.19 * hours.night * guide.fade * smooth(38, 25, d),
        });
    }
    const reach = (f: Fire) => Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z);
    if (w.sanctuary.ready)
      for (const f of w.sanctuary.fires) if (reach(f) < 260) fires.push({ ...f, d: reach(f) });
    for (const f of w.rifts.fires) fires.push({ ...f, d: reach(f) });
    glints.push(...w.rifts.glints);
    for (const q of w.places.list.values()) {
      if (!q.ready) continue;
      const far = Math.hypot(q.site.x - p.x, q.site.z - p.z);
      if (far < 320)
        for (const f of q.fires)
          if (f.level > 0.02) fires.push({ ...f, d: Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) });
      const breath = 0.62 + 0.38 * Math.sin(age * 1.5 + (q.site.seed % 6));
      const { heart } = q;
      if (!q.awake) {
        const d = Math.hypot(heart.x - p.x, heart.y - p.y, heart.z - p.z);
        glints.push({
          x: heart.x,
          y: heart.y + 0.12,
          z: heart.z,
          size: 0.55,
          colour: warm,
          level: 1.15 * breath * (0.5 + hours.night * 0.5),
        });
        if (d < 40)
          fires.push({
            x: heart.x,
            y: heart.y + 0.25,
            z: heart.z,
            size: 0.5 + breath * 0.25,
            level: -0.12 * breath,
            d,
          });
      }
      // A lamp over the doorway tells of the light inside the hill.
      if (q.cave) {
        const s = Math.sin(q.site.yaw),
          c = Math.cos(q.site.yaw);
        glints.push({
          x: q.site.x - s * 72,
          y: q.site.y + 4.4,
          z: q.site.z - c * 72,
          size: 0.5,
          colour: q.awake ? cool : warm,
          level: (q.awake ? 1 : 1.1 * breath) * (0.5 + hours.night * 0.5) * (1 - this.inside),
        });
      }
    }
    if (magic.stage !== "held")
      glints.push({
        x: magic.x,
        y: magic.y,
        z: magic.z,
        size: 0.62,
        colour: cool,
        level: clamp(magic.strength / 15) * 0.95,
      });
    this.company?.update(dt);
    w.shibas.draw(p, age, ox, oz);
    const eye = { x: this.eye[0], y: this.eye[1], z: this.eye[2] };
    this.travellers.update(
      dt,
      age,
      this.company,
      eye,
      hours.night,
      ox,
      oz,
      this.fires,
      fires,
      glints,
      !!this.company?.emberField,
    );
    this.spells.update(
      this.mode === "walk" ? dt : 0,
      age,
      ox,
      oz,
      this.head,
      this.dir,
      p,
      w.flora,
      this.fires,
      fires,
      () => this.sound.now?.strike(true),
      (at, dir, radius, met) => {
        w.rifts.deflect(at, radius, this.fires);
        const cut = w.rifts.cleaveArc(at, dir, radius, Math.PI, sunlit, this.fires, met);
        if (!cut.hits) return;
        this.sound.now?.bite(cut.open > 0, true);
        this.impact(cut.kills ? 0.07 : 0.05, -0.012, 0, 0);
      },
    );
    fires.sort((a, b) => a.d - b.d);
    for (let i = 0; i < 6; i++) {
      const f = fires[i],
        at = S.uLamps.value[i],
        col = S.uLampCol.value[i] as Color;
      if (!f) {
        at.set(0, 0, 0, 0);
        continue;
      }
      const flick = 0.92 + 0.08 * Math.sin(age * 9 + i * 2.1),
        asleep = f.level < 0,
        power = Math.abs(f.level);
      at.set(f.x - ox, f.y + f.size * 0.4, f.z - oz, f.reach ?? (asleep ? 8 : 18 + f.size * 14));
      if (f.tint) col.copy(f.tint);
      else col.setRGB(1, 0.5, 0.18);
      col.multiplyScalar(power * f.size * (asleep ? 13 : 21) * flick);
    }
    if (dt && Math.random() < dt * 14)
      for (const f of fires.slice(0, 3))
        if (f.level > 0.3 && f.d < 40)
          this.fires.spark(
            f.x + (Math.random() - 0.5) * 0.3,
            f.y + 0.4,
            f.z + (Math.random() - 0.5) * 0.3,
            0,
            0.8,
            0,
            1.2 + Math.random() * 1.6,
            0.014,
            warm,
            5,
          );
    this.fires.uniforms.tDepth.value = view.depth;
    this.fires.uniforms.uPixels.value.copy(view.pixels);
    this.fires.trail(magic.trail, eye, ox, oz, 0.26);
    this.fires.update(dt, age, ox, oz, fires, glints);

    // Light the arms with whatever reaches the player.
    const l = this.arms.lit,
      back = new Quaternion().setFromRotationMatrix(view.camera.matrixWorld).invert(),
      open = (1 - this.cover * 0.6) * (1 - this.inside * 0.96);
    l.uSky.value.setRGB(0, 0, 0).add(hours.zenith).multiplyScalar(1.5);
    l.uSky.value.r = (l.uSky.value.r + hours.horizon.r * 0.55) * open;
    l.uSky.value.g = (l.uSky.value.g + hours.horizon.g * 0.55) * open;
    l.uSky.value.b = (l.uSky.value.b + hours.horizon.b * 0.55) * open;
    l.uKey.value.copy(hours.lightCol).multiplyScalar(0.55 * (1 - this.cover * 0.85) * (1 - this.inside));
    l.uKeyDir.value.copy(hours.light).applyQuaternion(back);
    l.uFire.value.copy(S.uTorchCol.value).multiplyScalar(1.7 * held * this.flicker * wet);
    const fx = magic.x - this.eye[0],
      fy = magic.y - this.eye[1],
      fz = magic.z - this.eye[2],
      f2 = fx * fx + fy * fy + fz * fz;
    l.uWisp.value.copy(S.uFlameCol.value).multiplyScalar((magic.strength * 1.1) / (2.4 + f2));
    l.uWispDir.value.set(fx, fy, fz).normalize().applyQuaternion(back);
    this.arms.update(dt, age, view.camera.aspect, {
      turnX: dt ? (this.turnX / dt) * 0.03 : 0,
      turnY: dt ? (this.turnY / dt) * 0.03 : 0,
      phase: p.sway.phase,
      walk: this.still ? 0 : p.sway.amount,
      bob: p.bob,
      swim: p.swimming,
      climb: !!p.climbing,
      level: magic.torch * wet,
      magic: magic.charm * 0.85,
      swing: {
        cut: this.fighter.cut,
        t: this.fighter.t,
        charge: this.fighter.charge,
        heat: this.fighter.heat,
        guard: this.fighter.guarding,
        step: this.fighter.stepping < 0 ? 0 : Math.sin(this.fighter.stepping * Math.PI),
      },
      hidden: this.mode === "title",
    });
    this.turnX = this.turnY = 0;
    view.torchLit =
      held > 0.05 && (hours.night > 0.02 || this.inside > 0.05 || this.cover > 0.2 || !this.light);
    S.uTorchShadow.value = view.torchLit ? 1 : 0;
    if (dt) this.veil = ease(this.veil, this.veilTo, 1.9, dt);
    view.render(age, this.still ? 0 : magic.rush, this.veil < 0.004 ? 0 : this.veil);
  }

  private loop = (now: number) => {
    if (this.dead) return;
    this.frame = requestAnimationFrame(this.loop);
    if (this.hidden || this.mode === "paused") {
      this.last = 0;
      return;
    }
    const elapsed = this.last ? Math.max(0, (now - this.last) / 1000) : 1 / 60;
    // The title only needs a gentle thirty frames a second.
    if (this.mode === "title" && this.last && elapsed < 0.031) return;
    if (!this.frames.ready(elapsed)) return;
    this.last = now;
    const real = Math.min(elapsed, 0.07);
    // A held moment still creeps, since nothing here expects time to stop.
    const dt = this.hold > 0 ? real * 0.04 : real;
    this.hold = Math.max(0, this.hold - real);
    for (let i = 0; i < 3; i++) this.kick[i] = ease(this.kick[i], 0, 13, real);
    this.age += dt;
    if (this.mode === "walk") {
      if (this.resolution.sample(elapsed)) this.view.scale(this.resolution.scale);
      this.advance(dt);
    } else this.look();
    this.world.settle(dt, this.company?.sharedTime ?? this.age);
    this.jobs.run(this.light ? 2.4 : 3.2);
    this.paint(dt);
    this.frames.submitted();
  };

  dispose() {
    if (this.dead) return;
    this.keep();
    this.dead = true;
    clearTimeout(this.cloudPushTimer);
    cancelAnimationFrame(this.frame);
    this.events.abort();
    this.size.disconnect();
    this.controls.dispose();
    this.sound.dispose();
    this.frames.clear();
    this.company?.dispose();
    this.world.dispose();
    this.spells.dispose();
    this.travellers.dispose();
    this.fires.dispose();
    this.arms.dispose();
    this.view.dispose();
  }
}
