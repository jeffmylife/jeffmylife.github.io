import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
import { blade, mage } from "./replays.mjs";

const {
  bind,
  Key: K,
  Action,
  Move,
  Cue,
} = await tsImport("../../src/experiences/vespers/bindings.ts", import.meta.url);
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
    for (const part of ["state", "shots", "particles", "cloak", "mantle", "bells", "plumes"]) {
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
    return [world.state.slice(), world.mantle.slice(), world.bells.slice()];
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

for (const [path, recording] of [
  ["broadsword", blade],
  ["mage", mage],
]) {
  test(path + " can win both phases through normal controller inputs", () => {
    const { s, wasm, tick, cues, advance, check, world } = fight(recording === mage, recording.seed);
    for (let i = 0; i < 24; i++) wasm.entrance();
    const inputs = new Map(recording.inputs);
    let held = 0;
    for (let i = 0; i < recording.ticks; i++) {
      held = inputs.get(i) ?? held;
      tick(held);
      assert.ok(s.speed < 2300, "unexpected discontinuity in boss movement");
      if (i % 120 === 0) check();
    }
    assert.equal(s.result, 1);
    assert.equal(s.phase, 2);
    assert.ok(s.hp > 0);
    assert.equal(s.bossHP, 0);
    assert.ok(cues.includes(Cue.change) && cues.includes(Cue.stagger));
    assert.ok(cues.includes(recording === mage ? Cue.shatter : Cue.parry));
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
