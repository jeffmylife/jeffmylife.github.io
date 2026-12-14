import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { floatsPerVertex, Hazard, Input, Phase, S, Sound, T } from "../../src/experiences/jello-fps/abi.mjs";

const binary = new WebAssembly.Module(
  readFileSync(new URL("../../public/wasm/jello-fps.wasm", import.meta.url)),
);

function create(gallery = false) {
  const g = new WebAssembly.Instance(binary).exports;
  const memory = g.memory.buffer;
  const s = new Float32Array(memory, g.init(), S.length);
  const t = new Float32Array(memory, g.targetPtr(), T.length * g.targetCount());
  const vertices = new Float32Array(memory, g.vertexPtr(), g.vertexCapacity() * floatsPerVertex);
  const indices = new Uint16Array(memory, g.indexPtr(), g.indexCapacity());
  if (!gallery) g.reset(false);
  function tick(buttons = 0, yaw = 0, pitch = 0) {
    g.step(1 / 60, 0, 0, yaw, pitch, buttons);
  }
  function checkFrame() {
    g.pack();
    assert.equal(g.memory.buffer, memory);
    assert.ok(s.every(Number.isFinite) && t.every(Number.isFinite));
    assert.ok(s[S.vertices] <= g.vertexCapacity() && s[S.end] <= indices.length);
    assert.ok(s[S.shadowsEnd] <= s[S.solidsEnd] && s[S.solidsEnd] <= s[S.end]);
    assert.equal(s[S.end] % 3, 0);
    assert.ok(vertices.subarray(0, s[S.vertices] * floatsPerVertex).every(Number.isFinite));
    assert.ok(indices.subarray(0, s[S.end]).every((i) => i < s[S.vertices]));
  }
  return { g, s, t, vertices, indices, tick, checkFrame };
}

test("freestanding engine has a fixed memory ceiling and a closed, smooth shell", () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const { g, s, vertices, indices, checkFrame } = create();
  assert.equal(g.memory.buffer.byteLength, 2 * 1024 * 1024);
  assert.throws(() => g.memory.grow(1), RangeError);
  checkFrame();
  assert.equal(s[S.nodes], 3 * 125);
  assert.equal(s[S.constraints], 3 * 1006);
  const edges = new Map();
  for (let i = s[S.shadowsEnd]; i < s[S.shadowsEnd] + 768 * 3; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j],
        b = indices[i + ((j + 1) % 3)];
      const edge = Math.min(a, b) * 65536 + Math.max(a, b);
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
      const n = a * floatsPerVertex + 3;
      assert.ok(Math.abs(Math.hypot(vertices[n], vertices[n + 1], vertices[n + 2]) - 1) < 1e-5);
    }
  }
  assert.equal(edges.size, 1152);
  assert.ok([...edges.values()].every((n) => n === 2));
});

test("the city and instrument fit one indexed static stream, with the deck first", () => {
  const { g } = create(true);
  const memory = g.memory.buffer;
  const n = g.staticVertices();
  const room = new Float32Array(memory, g.staticVertexPtr(), n * floatsPerVertex);
  const order = new Uint16Array(memory, g.staticIndexPtr(), g.staticIndices());
  assert.ok(n > 0 && n <= 24576);
  assert.equal(order.length, (n / 4) * 6);
  assert.ok(g.roomEnd() > 6 && g.roomEnd() < order.length);
  assert.equal(g.roomEnd() % 6, 0);
  assert.ok(room.every(Number.isFinite));
  assert.ok(order.every((i) => i < n));
  for (let i = 0; i < 6; i++) {
    const offset = order[i] * floatsPerVertex;
    assert.equal(room[offset + 1], 0);
    assert.equal(room[offset + 6], 10);
  }
});

test("the menu responds to a poke without affecting a new run", () => {
  const { g, t, tick, checkFrame } = create(true);
  const control = create(true);
  assert.equal(g.poke(3, 3), 0);
  assert.equal(g.poke(0, 0), 1);
  for (let i = 0; i < 4; i++) {
    tick();
    control.tick();
  }
  assert.ok(t[T.z] < control.t[T.z] - 0.01);
  checkFrame();
  g.reset(false);
  assert.deepEqual(t, create().t);
  assert.equal(g.poke(0, 0), 0);
});

test("misses spark on solid deck panels but pass through the open skyline", () => {
  const { g, s, tick, checkFrame } = create();
  tick(Input.pulse, 0, 1.32);
  checkFrame();
  const open = s[S.solidsEnd];
  assert.equal(s[S.event], Sound.pulse);
  g.reset(false);
  tick(Input.pulse, 0, -1.32);
  checkFrame();
  assert.equal(s[S.event], Sound.pulse);
  assert.ok(s[S.solidsEnd] > open);
});

test("a local impact dents the near face, displaces other nodes and recovers volume", () => {
  const hit = create(),
    control = create();
  hit.g.pack();
  const shell = hit.indices.slice(hit.s[S.shadowsEnd], hit.s[S.shadowsEnd] + 768 * 3);
  const front = shell[0] * floatsPerVertex;
  let at = front;
  for (const i of shell) {
    const p = i * floatsPerVertex;
    if (hit.vertices[p + 2] > hit.vertices[at + 2]) at = p;
  }
  hit.g.impulse(0, ...hit.vertices.slice(at, at + 3), 0, 0, -25);
  function deformation() {
    for (const scene of [hit, control]) {
      scene.tick();
      scene.g.pack();
    }
    const translation = hit.t[T.z] - control.t[T.z];
    let min = 0,
      max = 0;
    for (const i of shell) {
      const z = i * floatsPerVertex + 2;
      const offset = hit.vertices[z] - control.vertices[z] - translation;
      min = Math.min(min, offset);
      max = Math.max(max, offset);
    }
    return [min, max];
  }
  const [dent] = deformation();
  assert.ok(dent < -0.2);
  let swell = 0;
  for (let i = 0; i < 6; i++) swell = Math.max(swell, deformation()[1]);
  assert.ok(swell > 0.08);
  assert.ok(hit.t[T.vz] < control.t[T.vz]);
  for (let i = 0; i < 15; i++) deformation();
  assert.ok(deformation()[0] > -0.3);
  assert.ok(Math.abs(1 - hit.g.volumeRatio(0)) < 0.02);
});

test("extreme repeated impulses, long frames and floor impacts stay finite", () => {
  const { g, s, t, checkFrame } = create(true);
  for (let i = 0; i < 1200; i++) {
    const angle = i * 1.7;
    const x = Math.cos(angle),
      z = Math.sin(angle);
    g.impulse(0, t[0] + x, t[1], t[2] + z, -1e8 * x, -1e8, -1e8 * z);
    g.step(i % 40 === 0 ? 1000 : 1 / 60, 0, 0, 0, 0, 0);
    assert.ok(Math.abs(1 - g.volumeRatio(0)) < 0.11);
    if (i % 40 === 0) checkFrame();
  }
  assert.equal(s[S.phase], Phase.gallery);
  g.reset(false);
  let falling = false,
    bounced = false;
  for (let i = 0; i < 90; i++) {
    g.step(1 / 120, 0, 0, 0, 0, 0);
    falling ||= t[T.vy] < -1;
    bounced ||= falling && t[T.vy] > 1;
  }
  assert.ok(bounced);
  checkFrame();
});

test("the visible shell, glowing core, empty space and pulse cooldown give distinct outcomes", () => {
  const { g, s, t, tick, checkFrame } = create();
  tick(Input.pulse, Math.PI);
  assert.equal(s[S.event], Sound.pulse);
  assert.equal(t[T.hp], 4);
  assert.equal(s[S.hits], 0);
  g.reset(false);
  tick(Input.pulse, 0.074);
  assert.equal(s[S.event], Sound.pulse | Sound.hit);
  assert.equal(t[T.hp], 3);
  assert.equal(s[S.cores], 0);
  g.reset(false);
  tick(Input.pulse);
  assert.equal(s[S.event], Sound.pulse | Sound.hit | Sound.core);
  assert.equal(t[T.hp], 1);
  tick(Input.pulse);
  assert.equal(t[T.hp], 1);
  assert.equal(s[S.shots], 1);
  for (let i = 0; i < 12; i++) tick(Input.pulse);
  assert.equal(s[S.score], 165);
  assert.equal(s[S.hits], 2);
  assert.equal(s[S.cores], 2);
  assert.equal(s[S.kills], 1);
  assert.equal(t[T.radius], 0);
  checkFrame();
  assert.ok(s[S.vertices] > 2 * 386 + 44 * 10);
});

test("sealing freezes all motion, then a pulse shatters the rigid prism for a bonus", () => {
  const { s, t, tick, checkFrame } = create();
  tick(Input.seal);
  assert.ok(t[T.seal] > 2);
  assert.equal(s[S.nodes], 250);
  const frozen = t.slice(0, 3);
  for (let i = 0; i < 20; i++) tick();
  assert.deepEqual(t.slice(0, 3), frozen);
  checkFrame();
  tick(Input.pulse);
  assert.ok(s[S.event] & Sound.glass);
  assert.ok(s[S.score] >= 175);
  assert.ok(s[S.seal] < 1);
  checkFrame();
});

test("a sealed target can resolve on its own and the beam recharges", () => {
  const { t, s, tick, checkFrame } = create();
  tick(Input.seal);
  for (let i = 0; i < 132; i++) tick();
  assert.equal(t[T.radius], 0);
  assert.equal(s[S.score], 75);
  assert.equal(s[S.remaining], 4);
  assert.equal(s[S.integrity], 5);
  for (let i = 0; i < 30; i++) tick();
  assert.equal(s[S.seal], 1);
  checkFrame();
});

test("focus dilates the world, leaves movement responsive and recharges after depletion", () => {
  const { g, s, tick } = create();
  for (let i = 0; i < 60; i++) g.step(1 / 60, 1, 0, 0, 0, Input.focus);
  assert.ok(Math.abs(s[S.time] - 0.24) < 0.01);
  assert.ok(s[S.x] > 6);
  for (let i = 0; i < 132; i++) tick(Input.focus);
  assert.equal(s[S.exhausted], 1);
  assert.equal(s[S.focusing], 0);
  for (let i = 0; i < 180; i++) tick();
  assert.equal(s[S.exhausted], 0);
  tick(Input.jump);
  assert.ok(s[S.y] > 1.75);
  for (let i = 0; i < 60; i++) g.step(1 / 60, 1, -1, 0, 0, 0);
  assert.ok(s[S.x] < 10 && s[S.z] < 12 && Math.abs(s[S.y] - (1.72 + 1.55)) < 0.001);
});

test("practice allows looking and moving with no countdown until a trigger is pressed", () => {
  const { g, s, t } = create();
  const start = t.slice();
  for (let i = 0; i < 600; i++) g.step(1 / 60, 1, 0, 0.001, 0, Input.practice);
  assert.deepEqual(t, start);
  assert.equal(s[S.time], 0);
  assert.ok(s[S.yaw] > 0.5 && s[S.x] > 7);
  g.step(1 / 60, 0, 0, 0, 0, Input.practice | Input.seal);
  assert.ok(s[S.time] > 0 && s[S.shots] === 1);
});

test("pylons block the player and the outer banks raise and lower the eye smoothly", () => {
  const { g, s } = create();
  const move = (x, z, frames) => {
    for (let i = 0; i < frames; i++) g.step(1 / 60, x, z, 0, 0, Input.practice);
  };
  move(-1, 0, 30);
  move(0, 1, 115);
  assert.ok(Math.abs(s[S.z] + 2.2) < 0.02);
  move(-1, 0, 46);
  assert.ok(s[S.y] > 3.2);
  move(0, 1, 30);
  assert.ok(s[S.z] < -5);
  move(1, 0, 70);
  assert.ok(Math.abs(s[S.y] - 1.72) < 0.01);
});

test("a mark stays at the original position, spends one bar on a hit and rewards a dodge", () => {
  for (const move of [0, 1]) {
    const { g, s, tick, checkFrame } = create();
    for (let i = 0; i < 210 && s[S.hazard] === Hazard.calm; i++) tick();
    assert.equal(s[S.hazard], Hazard.mark);
    const x = s[S.markX];
    for (let i = 0; i < 45; i++) g.step(1 / 60, move, 0, 0, 0, 0);
    assert.equal(s[S.markX], x);
    assert.equal(s[S.danger], 1 - move);
    checkFrame();
    for (let i = 0; i < 100 && s[S.hazard] === Hazard.mark; i++) tick();
    assert.equal(s[S.hazard], Hazard.discharge);
    assert.equal(s[S.dodges], move);
    assert.ok(s[S.event] & Sound.impact);
    assert.ok(s[S.event] & (move ? Sound.dodge : Sound.breach));
    assert.equal(s[S.integrity], 4 + move);
    checkFrame();
  }
});

test("inaction breaches the gate and restart clears the combat state deterministically", () => {
  const { g, s, t, tick } = create();
  const start = t.slice();
  for (let i = 0; i < 1600 && s[S.phase] === Phase.playing; i++) tick();
  assert.equal(s[S.phase], Phase.breached);
  assert.equal(s[S.integrity], 0);
  g.reset(false);
  assert.deepEqual(t, start);
  assert.equal(s[S.integrity], 5);
  assert.equal(s[S.dodges] + s[S.shots] + s[S.cores] + s[S.time] + s[S.score], 0);
});

// Closed-loop player using only the exported observations and normal input
// bits. Prioritize runners. Aiming at a hidden core still hits solid cover.
function combatFrame({ g, s, t }, move = true) {
  let nearest = -Infinity,
    selected = -1;
  for (let j = 0; j < t.length; j += T.length) {
    if (!t[j + T.radius]) continue;
    const priority = t[j + T.z] - (t[j + T.color] === 0 ? 6 : 0);
    if (priority > nearest) {
      selected = j;
      nearest = priority;
    }
  }
  let yaw = s[S.yaw],
    pitch = s[S.pitch],
    buttons = 0;
  if (selected >= 0) {
    const x = t[selected + T.coreX] - s[S.x],
      y = t[selected + T.coreY] - s[S.y],
      z = t[selected + T.coreZ] - s[S.z];
    yaw = Math.atan2(x, -z);
    pitch = Math.atan2(y, Math.hypot(x, z));
    buttons = Input.pulse;
  }
  let direction = 0;
  if (move && s[S.danger]) {
    if (s[S.hazard] === Hazard.mark && s[S.clock] < s[S.duration] - 0.35) direction = s[S.markX] > 0 ? -1 : 1;
    if (s[S.hazard] === Hazard.sweep && s[S.arrival] >= 0 && s[S.arrival] < 0.32) buttons |= Input.jump;
  }
  g.step(
    1 / 60,
    direction * Math.cos(yaw),
    direction * Math.sin(yaw),
    yaw - s[S.yaw],
    pitch - s[S.pitch],
    buttons,
  );
}
function firstSweep() {
  const sim = create();
  for (let i = 0; i < 3600 && sim.s[S.hazard] !== Hazard.sweep; i++) combatFrame(sim);
  assert.equal(sim.s[S.hazard], Hazard.sweep);
  assert.equal(sim.s[S.danger], 1);
  return sim;
}

test("climbing a side lane clears the sweep without a jump", () => {
  const { g, s } = firstSweep();
  const before = s[S.dodges];
  const side = s[S.x] < 0 ? -1 : 1;
  for (let i = 0; i < 300 && s[S.arrival] >= 0; i++) {
    g.step(1 / 60, side * Math.cos(s[S.yaw]), side * Math.sin(s[S.yaw]), 0, 0, 0);
    assert.equal(s[S.event] & Sound.jump, 0);
    if (Math.abs(s[S.x]) > 7.45) assert.equal(s[S.danger], 0);
  }
  assert.ok(s[S.y] > 3.2);
  assert.equal(s[S.dodges], before + 1);
  assert.ok(s[S.event] & Sound.dodge);
});

test("the jump cue accounts for early jumps, forward movement and focus running out", () => {
  for (const run of ["early", "forward", "focus"]) {
    const { g, s } = firstSweep();
    const focus = run === "focus" ? Input.focus : 0;
    const speed = run === "forward" ? 1 : 0;
    const before = s[S.arrival];
    let jumped = false;
    for (let i = 0; i < 420 && s[S.arrival] >= 0; i++) {
      const jump = s[S.arrival] <= 0.45 || (i === 0 && run === "early");
      g.step(
        1 / 60,
        -speed * Math.sin(s[S.yaw]),
        speed * Math.cos(s[S.yaw]),
        0,
        0,
        focus | (jump ? Input.jump : 0),
      );
      if (i === 12) {
        if (run === "early") {
          assert.ok(s[S.y] > 2.5);
          assert.equal(s[S.danger], 1);
        } else if (run === "focus") assert.ok(s[S.arrival] > before + 1);
        else assert.ok(s[S.arrival] < before - 0.6);
      }
      if (s[S.event] & Sound.jump && i > 0) {
        jumped = true;
        assert.equal(s[S.danger], 0);
      }
    }
    assert.ok(jumped);
    assert.ok(s[S.event] & Sound.dodge);
  }
});

test("perfect aim without moving loses to the storm", () => {
  const sim = create();
  const { s } = sim;
  for (let i = 0; i < 5400 && s[S.phase] === Phase.playing; i++) combatFrame(sim, false);
  assert.ok(s[S.kills] > 10 && s[S.wave] >= 2);
  assert.equal(s[S.phase], Phase.breached);
  assert.equal(s[S.dodges], 0);
  assert.notEqual(s[S.lastDamage], 0);
});

test("jumping and strafing let a player clear the five waves with every gate bar intact", () => {
  const sim = create();
  const { s, checkFrame } = sim;
  let jumps = 0,
    marks = 0,
    sweeps = 0,
    crown = false;
  for (let i = 0; i < 7200 && s[S.phase] === Phase.playing; i++) {
    combatFrame(sim);
    if (s[S.event] & Sound.warning) marks++;
    if (s[S.event] & Sound.sweep) sweeps++;
    if (s[S.event] & Sound.jump) jumps++;
    if (s[S.crown] > 0) crown = true;
    if (i % 45 === 0 || s[S.event] & Sound.impact) checkFrame();
  }
  assert.ok(jumps > 0 && marks > 0 && sweeps > 0 && crown);
  assert.equal(s[S.dodges], marks + sweeps);
  assert.equal(s[S.phase], Phase.clear);
  assert.equal(s[S.wave], 5);
  assert.equal(s[S.integrity], 5);
  assert.equal(s[S.kills], 55);
  assert.ok(s[S.cores] > 20 && s[S.score] > 4500);
});

test("the Crown deflects shell hits, has a moving weak point and survives a seal combo", () => {
  const sim = create();
  const { s, g, t, checkFrame } = sim;
  for (let i = 0; i < 5700 && !s[S.crown] && s[S.phase] === Phase.playing; i++) combatFrame(sim);
  assert.equal(s[S.crown], 1);
  const first = t[T.coreX];
  for (let i = 0; i < 26; i++) sim.tick();
  assert.notEqual(t[T.coreX], first);
  function shoot(x, y, z, mode) {
    const dx = x - s[S.x],
      dy = y - s[S.y],
      dz = z - s[S.z];
    g.step(
      1 / 60,
      0,
      0,
      Math.atan2(dx, -dz) - s[S.yaw],
      Math.atan2(dy, Math.hypot(dx, dz)) - s[S.pitch],
      mode,
    );
  }
  shoot(t[T.x] - 0.93, t[T.y], t[T.z], Input.pulse);
  assert.ok(s[S.event] & Sound.armor);
  assert.equal(s[S.crown], 1);
  for (let i = 0; i < 12; i++) sim.tick();
  shoot(t[T.coreX], t[T.coreY], t[T.coreZ], Input.pulse);
  assert.ok(s[S.event] & Sound.core);
  const before = s[S.crown];
  assert.ok(before < 1);
  shoot(t[T.x], t[T.y], t[T.z], Input.seal);
  assert.ok(t[T.seal] > 0);
  checkFrame();
  for (let i = 0; i < 15; i++) sim.tick();
  shoot(t[T.x], t[T.y], t[T.z], Input.pulse);
  assert.ok(s[S.event] & Sound.glass);
  assert.ok(s[S.crown] < before && s[S.crown] > 0);
  checkFrame();
});
