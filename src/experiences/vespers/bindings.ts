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
  const frame = {} as Frame;
  names.forEach((name, index) => {
    Object.defineProperty(frame, name, { enumerable: true, get: () => state[index] });
  });
  return {
    wasm,
    frame,
    state,
    player: skeleton(view(wasm.hero(), 62)),
    saint: skeleton(view(wasm.saintRig(), 62)),
    mantle: view(wasm.mantle(), 17 * 13 * 3),
    cloak: view(wasm.cloak(), 17 * 13 * 3),
    bells: view(wasm.bells(), 3 * 13 * 3),
    plumes: view(wasm.plumes(), 56 * 4),
    shots: view(wasm.shots(), 32 * 10),
    particles: view(wasm.particles(), 768 * 10),
    events: view(wasm.events(), 48 * 5),
  };
}
export type World = ReturnType<typeof bind>;
