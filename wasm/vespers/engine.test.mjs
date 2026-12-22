import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

// Use the standalone game's ESM bundle path so Node exercises the same
// Three.js implementation as the client without a browser or WebGL context.
const { outputFiles } = await build({
  stdin: {
    resolveDir: fileURLToPath(new URL("../../src/experiences/vespers/", import.meta.url)),
    contents: `
      export * from "./bindings";
      export { Resolution, FrameQueue } from "./display";
      export * from "./replays";
      export { DuelCamera } from "./camera";
      export { PerspectiveCamera, Vector3 } from "three";
    `,
  },
  bundle: true,
  format: "esm",
  write: false,
});
const {
  bind,
  Resolution,
  FrameQueue,
  Presentation,
  Key: K,
  Action,
  Move,
  Cue,
  DuelCamera,
  Replay,
  warmupTicks,
  entranceTicks,
  PerspectiveCamera,
  Vector3,
} = await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
const binary = new WebAssembly.Module(
  readFileSync(new URL("../../public/wasm/vespers.wasm", import.meta.url)),
);

function fight(magic = false, seed = 1123) {
  const world = bind(new WebAssembly.Instance(binary));
  const { wasm, frame: s, events } = world;
  const cues = [];
  wasm.restart(Number(magic), seed);
  wasm.snapshot();
  function tick(mask = 0, x = 0, y = 0) {
    wasm.tick(mask, x, y);
    wasm.snapshot();
    // A one-frame snap at the end of a parried sweep used to fling the
    // bells past the camera. Check every tick, including hitstop and falls.
    const b = world.bells;
    for (let i = 0; i < b.length; i += 3) {
      if (i % 39 === 0) continue;
      const link = Math.hypot(b[i] - b[i - 3], b[i + 1] - b[i - 2], b[i + 2] - b[i - 1]);
      assert.ok(link <= 6 + 2.1 * Math.floor(i / 39) + 0.001, "stretched bell link");
    }
    const count = wasm.consume();
    assert.ok(count * 5 <= events.length);
    for (let n = 0; n < count; n++) cues.push(events[n * 5]);
  }
  function advance(ticks, mask = 0) {
    for (let i = 0; i < ticks; i++) tick(mask);
  }
  function check() {
    assert.equal(wasm.memory.buffer, world.state.buffer);
    for (const part of ["state", "shots", "particles", "cloak", "mantle", "vestments", "bells", "plumes"]) {
      assert.ok(world[part].every(Number.isFinite), part);
    }
    for (const pointer of [wasm.saintRig(), wasm.hero()]) {
      assert.ok(new Float32Array(wasm.memory.buffer, pointer, 62).every(Number.isFinite));
    }
    for (const value of [s.hp, s.mana, s.stamina]) assert.ok(value >= 0 && value <= 100);
    assert.ok(s.bossHP >= 0 && s.bossHP <= s.maxHP);
    assert.ok(Math.hypot(s.x, s.z) <= 938.001);
    for (const [cloth, length] of [
      [world.cloak, 115],
      [world.mantle, 335],
    ]) {
      const row = 17 * 3;
      for (let i = row; i < cloth.length; i += 3) {
        const j = i - row;
        const warp = Math.hypot(
          cloth[i] - cloth[j],
          cloth[i + 1] - cloth[j + 1],
          cloth[i + 2] - cloth[j + 2],
        );
        assert.ok(warp <= (1.056 * length) / 12, "overstretched cloak");
      }
    }
    const skirt = world.vestments;
    assert.equal(skirt.length, 7 * 7 * 12 * 3);
    for (const [panel, length] of [136, 114, 166, 191, 191, 166, 114].entries()) {
      for (let j = 7; j < 84; j++) {
        const i = (84 * panel + j) * 3;
        const span = Math.hypot(
          skirt[i] - skirt[i - 21],
          skirt[i + 1] - skirt[i - 20],
          skirt[i + 2] - skirt[i - 19],
        );
        assert.ok(span <= (length * 1.071) / 11, "stretched robe panel");
        assert.ok(skirt[i + 1] <= 0, "hem went through the terrace");
      }
    }
  }
  return { world, s, wasm, tick, advance, check, cues };
}

test("freestanding ABI, fixed memory, skippable entrance and deterministic restart", () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const { wasm, world, s, check, advance } = fight();
  assert.equal(wasm.memory.buffer.byteLength, 1024 ** 2);
  assert.throws(() => wasm.memory.grow(1), RangeError);
  const run = () => {
    for (let i = 0; i < 278; i++) wasm.entrance();
    wasm.snapshot();
    assert.equal(s.time, 0);
    assert.equal(s.elapsed, 0);
    assert.equal(s.move, Move.stalk);
    assert.equal(s.hp, 100);
    assert.equal(s.bossHP, s.maxHP);
    assert.equal(s.wound, Move.stalk);
    advance(204, K.forward | K.right);
    check();
    return [world.state.slice(), world.mantle.slice(), world.vestments.slice(), world.bells.slice()];
  };
  const a = run();
  wasm.restart(0, 1123);
  assert.deepEqual(run(), a);
});

test("two-handed cut accelerates after release and can only connect once", () => {
  function cut(held) {
    const { s, cues, advance, tick } = fight();
    advance(102, K.forward);
    advance(held, K.primary);
    assert.equal(s.action, Action.charge);
    assert.equal(s.stamina, 79);
    assert.equal(s.bossHP, s.maxHP);
    let peak = 0,
      hit = false;
    for (let t = 0; t < 100; t++) {
      const omega = s.omega;
      tick();
      if (s.action === Action.swing) peak = Math.max(peak, s.omega);
      if (!hit && s.impact) {
        assert.ok(s.omega < omega && s.freeze > 0);
        hit = true;
      }
    }
    assert.equal(cues.filter((c) => c === Cue.strike).length, 1);
    return { damage: s.maxHP - s.bossHP, peak };
  }
  const tap = cut(1),
    charged = cut(83);
  assert.ok(charged.peak > tap.peak);
  assert.ok(charged.damage > tap.damage * 1.8);
});

test("two quick taps queue one return stroke from the other shoulder", () => {
  for (const gap of [12, 31, 60]) {
    const { world, s, tick, advance, cues } = fight();
    advance(116, K.forward);
    const strikes = [];
    const chambers = [];
    let previous = s.action;
    for (let i = 0; i < 139; i++) {
      const before = cues.length;
      tick(i === 0 || i === gap ? K.primary : 0);
      if (s.action === Action.swing && previous !== Action.swing) {
        const { tip, grip, face } = world.player;
        chambers.push((tip.z - grip.z) * face.x - (tip.x - grip.x) * face.z);
      }
      if (cues.slice(before).includes(Cue.strike)) strikes.push(i);
      previous = s.action;
    }
    assert.equal(strikes.length, 2);
    assert.ok(strikes[0] >= 20 && strikes[0] <= 34, "tap timing");
    assert.ok(strikes[1] - strikes[0] < 62, "follow-up missed the link window");
    assert.equal(chambers.length, 2);
    assert.ok(chambers[0] * chambers[1] < 0);
    assert.equal(s.action, Action.idle);
  }
});

test("guard cancels a windup and a buffered roll waits for contact", () => {
  const { s, tick, advance, cues, check } = fight();
  advance(43, K.primary);
  tick(K.special);
  assert.equal(s.action, Action.guard);
  assert.ok(!cues.includes(Cue.swing));
  advance(74, K.forward);
  tick(K.primary);
  advance(20);
  tick(K.right | K.dash);
  assert.equal(s.action, Action.swing);
  advance(22, K.right);
  assert.equal(s.action, Action.roll);
  assert.equal(cues.filter((n) => n === Cue.strike).length, 1);
  for (let i = 0; i < 45; i++) {
    tick();
    if (i % 6 === 0) check();
  }
});

test("adaptive rendering keeps the display size fixed and only recovers after stable delivery", () => {
  const auto = new Resolution();
  const size = auto.size(1512, 945, 2, false);
  assert.deepEqual(size, { width: 1837, height: 1148, compact: false });
  auto.sample(0.045);
  for (let n = 1; n < 32; n++) auto.sample(1 / 60);
  assert.equal(auto.scale, 1);
  for (let n = 0; n < 20; n++) auto.sample(1 / 30);
  assert.equal(auto.scale, 0.65);
  assert.deepEqual(auto.size(1512, 945, 2, false), size);
  for (let n = 0; n < 191; n++) auto.sample(1 / 60);
  assert.equal(auto.scale, 0.65);
  assert.ok(auto.sample(1 / 60));
  assert.ok(auto.scale > 0.65 && auto.scale < 1);

  const fast = new Resolution("performance"),
    quality = new Resolution("quality");
  assert.ok(fast.size(1512, 945, 2, false).width < size.width);
  assert.ok(quality.size(1512, 945, 2, false).width > size.width);
  assert.ok(auto.size(390, 844, 3, true).compact);
  for (let n = 0; n < 90; n++) quality.sample(1 / 30);
  assert.equal(quality.scale, 1);
});

test("a full GPU queue never waits on the CPU or holds the screen indefinitely", () => {
  const marks = new Set();
  let busy = true;
  const queue = new FrameQueue({
    SYNC_GPU_COMMANDS_COMPLETE: 1,
    TIMEOUT_EXPIRED: 2,
    fenceSync() {
      const mark = {};
      marks.add(mark);
      return mark;
    },
    clientWaitSync(mark, flags, timeout) {
      assert.ok(marks.has(mark));
      assert.equal(flags, 0);
      assert.equal(timeout, 0);
      return busy ? 2 : 3;
    },
    deleteSync(mark) {
      assert.ok(marks.delete(mark));
    },
  });
  for (let n = 0; n < 3; n++) {
    assert.ok(queue.ready(0.016));
    queue.submitted();
  }
  assert.equal(queue.ready(0.016), false);
  assert.ok(queue.ready(0.1));
  queue.submitted();
  busy = false;
  assert.ok(queue.ready(0.016));
  queue.clear();
  assert.equal(marks.size, 0);
});

test("display interpolation never touches the collision rig or delays the action state", () => {
  const { world, advance, tick } = fight();
  advance(78, K.forward);
  const camera = new Presentation(world);
  const z = world.frame.z,
    tip = world.player.tip.y;
  camera.capture();
  tick(K.forward | K.secondary);
  const state = world.state.slice(),
    pose = world.playerPose.slice(),
    cloth = world.cloak.slice();
  const half = camera.at(0.5);
  assert.equal(half.frame.action, Action.thrust);
  assert.ok(Math.abs(half.frame.z - (z + world.frame.z) / 2) < 0.0001);
  assert.ok(Math.abs(half.player.tip.y - (tip + world.player.tip.y) / 2) < 0.0001);
  assert.deepEqual(world.state, state);
  assert.deepEqual(world.playerPose, pose);
  assert.deepEqual(world.cloak, cloth);
});

test("a crossing roll changes shoulders without whipping the view or losing the leap", () => {
  const { world, s, tick, wasm } = fight(false, 512);
  const lens = new DuelCamera();
  const view = new PerspectiveCamera(55, 16 / 10, 3, 18000);
  const prior = new Vector3();
  const look = new Vector3();
  const projected = new Vector3();
  for (let i = 0; i < warmupTicks; i++) wasm.entrance();
  wasm.snapshot();
  let crossed = false,
    leapt = false;
  for (let i = 0; i < 900; i++) {
    tick(K.forward | (i % 112 === 83 ? K.dash : 0));
    if (i % 2 === 0) continue;
    lens.follow(view, world, 1 / 60, false, 0, false, 0);
    view.getWorldDirection(look);
    if (i > 1) assert.ok(look.angleTo(prior) < 0.06, "camera snapped during pass");
    prior.copy(look);
    const { hip } = world.player;
    const { neck } = world.saint;
    projected.set(hip.x, -hip.y, hip.z).project(view);
    if (projected.x > 0.1) crossed = true;
    assert.ok(Math.abs(projected.x) < 0.8 && Math.abs(projected.y) < 0.95, "lost player");
    if (s.move === Move.vault && s.by < -120) leapt = true;
    projected.set(neck.x, -neck.y + 150, neck.z).project(view);
    assert.ok(projected.y < 1, "lost the crown");
  }
  assert.ok(crossed && leapt);
});

test("the same charge can be parried, blocked, evaded, or healed afterward", () => {
  for (const defense of ["parry", "block", "dodge", "none"]) {
    const { advance, tick, s, cues } = fight();
    advance(245);
    assert.equal(s.move, Move.procession);
    for (let i = 0; i < 120 && s.elapsed < s.wind - 0.04; i++) tick(defense === "block" ? K.special : 0);
    advance(23, defense === "none" ? 0 : defense === "dodge" ? K.dash : K.special);
    if (defense === "none") {
      assert.equal(s.hp, 69);
      assert.equal(s.wound, Move.procession);
      advance(55);
      tick(K.heal);
      assert.equal(s.flasks, 2);
      advance(90);
      assert.equal(s.hp, 100);
      assert.equal(s.flasks, 1);
      continue;
    }
    assert.equal(s.hp, 100);
    if (defense === "parry") {
      assert.ok(s.counter > 0);
      assert.equal(s.deflects, 1);
      assert.ok(cues.includes(Cue.parry));
    } else if (defense === "block") {
      assert.ok(cues.includes(Cue.brace));
      assert.ok(s.stamina < 70);
    } else {
      assert.equal(s.evades, 1);
      assert.ok(cues.includes(Cue.perfect));
    }
  }
});

test("the charge stops where it is parried and recoils without finishing its travel", () => {
  const { s, advance, tick } = fight();
  advance(293);
  for (let i = 0; i < 15 && !s.deflects; i++) tick(K.special);
  assert.equal(s.deflects, 1);
  const z = s.bz;
  advance(18);
  assert.ok(s.bz < z && s.bz > z - 20);
  assert.ok(s.hp === 100 && s.counter > 0);
});

test("frost lance chills on contact, storm consumes the chill for a shatter", () => {
  const { s, cues, tick, advance } = fight(true);
  tick(K.secondary);
  assert.ok(s.iceCD > 0);
  assert.equal(s.mana, 81);
  assert.equal(s.chill, 0);
  advance(96);
  assert.ok(s.chill > 0);
  assert.equal(s.maxHP - s.bossHP, 51);
  tick(K.special);
  assert.ok(s.stormCD > 0);
  advance(101);
  assert.ok(cues.includes(Cue.shatter));
  assert.equal(s.chill, 0);
  assert.equal(s.maxHP - s.bossHP, 51 + 144);
});

for (const path of ["broadsword", "mage"]) {
  test(path + " can win both phases through normal controller inputs", () => {
    const magic = path === "mage";
    const recording = new Replay(magic);
    const { s, wasm, tick, cues, advance, check, world } = fight(magic, recording.seed);
    for (let i = 0; i < warmupTicks + entranceTicks; i++) wasm.entrance();
    let highest = 0;
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    for (let i = 0; i < recording.ticks; i++) {
      tick(recording.sample());
      if (s.move === Move.ascend) highest = Math.max(highest, -s.by);
      for (const [rig, max] of [
        [world.player, 53],
        [world.saint, 53 * 2.46],
      ]) {
        assert.ok(distance(rig.shoulder, rig.hand) <= max + 0.01);
        assert.ok(distance(rig.otherShoulder, rig.otherHand) <= max + 0.01);
      }
      assert.ok(s.speed < 2300, "unexpected discontinuity in boss movement");
      if (i % 120 === 0) check();
    }
    assert.equal(s.result, 1);
    assert.equal(s.phase, 2);
    assert.ok(highest > 120 && s.by === 0);
    assert.ok(s.hp > 0);
    assert.equal(s.bossHP, 0);
    assert.ok(cues.includes(Cue.change) && cues.includes(Cue.stagger));
    assert.ok(cues.includes(magic ? Cue.shatter : Cue.parry));
    assert.equal(recording.sample(), 0);
    assert.ok(world.plumes[0] !== world.plumes[17 * 4]);
    const time = s.time;
    advance(210, K.primary);
    check();
    assert.equal(s.time, time);
    assert.ok(s.ended > 1.5);
    assert.equal(cues.filter((c) => c === Cue.win).length, 1);
  });
}

test("holding guard is not an invulnerable strategy", () => {
  const { s, tick, check, cues } = fight();
  for (let i = 0; i < 120 * 47 && !s.result; i++) tick(K.special);
  assert.equal(s.result, 2);
  assert.equal(s.hp, 0);
  assert.equal(cues.filter((c) => c === Cue.lose).length, 1);
  check();
});
