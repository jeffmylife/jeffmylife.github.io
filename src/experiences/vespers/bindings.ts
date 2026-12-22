// The ABI contains only numbers and fixed-length arrays. Named fields in the
// HUD come from the compiled module, so there is no second list of offsets.
export const Key = {
  left: 1,
  right: 2,
  jump: 4,
  dash: 8,
  primary: 16,
  secondary: 32,
  special: 64,
  heal: 128,
  forward: 256,
  back: 512,
} as const;
export const Action = {
  idle: 0,
  charge: 1,
  swing: 2,
  thrust: 3,
  guard: 4,
  ice: 5,
  thunder: 6,
  cast: 7,
  roll: 8,
  hurt: 9,
  mend: 10,
} as const;
export const Move = {
  stalk: 0,
  cleave: 1,
  reap: 2,
  procession: 3,
  vault: 4,
  litany: 5,
  choir: 6,
  stagger: 7,
  ascend: 8,
  returnCut: 9,
} as const;
export const Spell = {
  flame: 0,
  ice: 1,
  lightning: 2,
  shock: 3,
  spear: 4,
  disc: 5,
  reflected: 6,
} as const;
export const Cue = {
  step: 0,
  draw: 1,
  swing: 2,
  stab: 3,
  cast: 4,
  rime: 5,
  storm: 6,
  strike: 7,
  flesh: 8,
  parry: 9,
  brace: 10,
  dodge: 11,
  land: 12,
  jump: 13,
  drink: 14,
  heal: 15,
  tell: 16,
  rush: 17,
  slam: 18,
  wave: 19,
  spear: 20,
  toll: 21,
  stagger: 22,
  change: 23,
  win: 24,
  lose: 25,
  empty: 26,
  focus: 27,
  scrape: 28,
  shatter: 29,
  perfect: 30,
  guardBreak: 31,
} as const;

export type Frame = Readonly<
  Record<
    | "time"
    | "result"
    | "ended"
    | "freeze"
    | "hp"
    | "mana"
    | "stamina"
    | "flasks"
    | "mage"
    | "x"
    | "y"
    | "z"
    | "velocity"
    | "action"
    | "clock"
    | "power"
    | "angle"
    | "omega"
    | "impact"
    | "invulnerable"
    | "recoil"
    | "counter"
    | "rollCD"
    | "rollX"
    | "rollZ"
    | "iceCD"
    | "stormCD"
    | "bossHP"
    | "maxHP"
    | "bx"
    | "by"
    | "bz"
    | "speed"
    | "move"
    | "elapsed"
    | "wind"
    | "strike"
    | "recover"
    | "active"
    | "target"
    | "targetZ"
    | "phase"
    | "blaze"
    | "chill"
    | "flash"
    | "poise"
    | "hits"
    | "wound"
    | "deflects"
    | "evades",
    number
  >
>;

type Engine = {
  memory: WebAssembly.Memory;
  restart(mage: number, seed: number): void;
  entrance(): void;
  tick(mask: number, lateral: number, forward: number): void;
  fields(): number;
  snapshot(): number;
  hero(): number;
  saintRig(): number;
  cloak(): number;
  mantle(): number;
  vestments(): number;
  bells(): number;
  plumes(): number;
  shots(): number;
  particles(): number;
  events(): number;
  consume(): number;
};

export interface Point {
  x: number;
  y: number;
  z: number;
}

function skeleton(view: Float32Array) {
  function point(i: number) {
    return {
      get x() {
        return view[i];
      },
      get y() {
        return view[i + 1];
      },
      get z() {
        return view[i + 2];
      },
    };
  }
  return {
    hip: point(0),
    neck: point(3),
    head: point(6),
    foot: point(9),
    knee: point(12),
    otherFoot: point(15),
    otherKnee: point(18),
    elbow: point(21),
    hand: point(24),
    otherElbow: point(27),
    otherHand: point(30),
    grip: point(33),
    tip: point(36),
    face: point(39),
    chest: point(42),
    shoulder: point(45),
    otherShoulder: point(48),
    rightHip: point(51),
    leftHip: point(54),
    edge: point(57),
    get roll() {
      return view[60];
    },
    get nod() {
      return view[61];
    },
  };
}

export type Body = ReturnType<typeof skeleton>;

export function bind(instance: WebAssembly.Instance) {
  const wasm = instance.exports as unknown as Engine;
  const buffer = wasm.memory.buffer;
  const view = (start: number, count: number) => new Float32Array(buffer, start, count);
  const names = new TextDecoder()
    .decode(new Uint8Array(buffer, wasm.fields(), 512))
    .split("\0")[0]
    .trim()
    .split(" ");
  wasm.restart(0, 1);
  const state = view(wasm.snapshot(), names.length);
  const playerPose = view(wasm.hero(), 62);
  const saintPose = view(wasm.saintRig(), 62);
  return {
    wasm,
    frame: describe(state, names),
    state,
    playerPose,
    saintPose,
    player: skeleton(playerPose),
    saint: skeleton(saintPose),
    mantle: view(wasm.mantle(), 17 * 13 * 3),
    cloak: view(wasm.cloak(), 17 * 13 * 3),
    vestments: view(wasm.vestments(), 7 * 7 * 12 * 3),
    bells: view(wasm.bells(), 3 * 13 * 3),
    plumes: view(wasm.plumes(), 56 * 4),
    shots: view(wasm.shots(), 32 * 10),
    particles: view(wasm.particles(), 768 * 10),
    events: view(wasm.events(), 48 * 5),
  };
}
export type World = ReturnType<typeof bind>;

function describe(state: Float32Array, names: string[]) {
  const frame = {} as Frame;
  names.forEach((name, index) => {
    Object.defineProperty(frame, name, { enumerable: true, get: () => state[index] });
  });
  return frame;
}

// Smooth over the remainder of a 120 Hz step, including on variable-refresh
// displays. Never write interpolated transforms back to the collision world.
// Continuous data uses two preallocated arrays. Actions, contact flags and
// audio always come immediately from the most recent completed tick.
export class Presentation {
  private readonly output: World;
  private readonly tracks;
  private readonly state;
  private readonly fields;
  private readonly shots;
  private readonly world: World;
  constructor(world: World) {
    this.world = world;
    const names = Object.keys(world.frame);
    const output = { ...world };
    this.state = world.state.slice();
    this.shots = world.shots.slice();
    output.state = world.state.slice();
    output.frame = describe(output.state, names);
    output.shots = world.shots.slice();
    this.fields = ["time", "ended", "x", "y", "z", "bx", "by", "bz", "blaze", "target", "targetZ"].map(
      (name) => names.indexOf(name),
    );
    this.tracks = (
      ["playerPose", "saintPose", "mantle", "vestments", "cloak", "bells", "plumes"] as const
    ).map((key) => {
      const current = world[key];
      const last = current.slice();
      const display = (output[key] = current.slice());
      return { current, last, display };
    });
    output.player = skeleton(output.playerPose);
    output.saint = skeleton(output.saintPose);
    this.output = output;
  }
  capture() {
    for (const { current, last } of this.tracks) last.set(current);
    this.state.set(this.world.state);
    this.shots.set(this.world.shots);
  }
  at(alpha: number) {
    const w = this.world,
      display = this.output;
    for (const { current, last, display: dest } of this.tracks) {
      for (let i = 0; i < dest.length; i++) dest[i] = last[i] + (current[i] - last[i]) * alpha;
    }
    display.state.set(w.state);
    for (const i of this.fields) display.state[i] = this.state[i] + (w.state[i] - this.state[i]) * alpha;
    const shots = w.shots;
    display.shots.set(shots);
    for (let i = 0; i < shots.length; i += 10) {
      if (
        !shots[i + 8] ||
        !this.shots[i + 8] ||
        shots[i] !== this.shots[i] ||
        shots[i + 7] < this.shots[i + 7]
      )
        continue;
      for (let j = i + 1; j <= i + 3; j++)
        display.shots[j] = this.shots[j] + (shots[j] - this.shots[j]) * alpha;
      display.shots[i + 7] = this.shots[i + 7] + (shots[i + 7] - this.shots[i + 7]) * alpha;
    }
    return display;
  }
}
