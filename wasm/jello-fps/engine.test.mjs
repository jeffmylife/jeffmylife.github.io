import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { floatsPerVertex, Input, Phase, S, Sound, T } from "../../src/experiences/jello-fps/abi.mjs";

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
  if (!gallery) g.reset(false, 0, 1);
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
  function aim(x, y, z, buttons = Input.launch) {
    const dx = x - s[S.x],
      dy = y - s[S.y],
      dz = z - s[S.z];
    tick(buttons, Math.atan2(dx, -dz) - s[S.yaw], Math.atan2(dy, Math.hypot(dx, dz)) - s[S.pitch]);
  }
  function advance(frames, buttons = 0) {
    let events = 0;
    for (let i = 0; i < frames; i++) {
      tick(buttons);
      events |= s[S.event];
    }
    return events;
  }
  return { g, s, t, vertices, indices, tick, aim, advance, checkFrame };
}

test("freestanding engine has a fixed memory ceiling and a closed, smooth shell", () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const { g, s, vertices, indices, checkFrame } = create();
  assert.equal(g.memory.buffer.byteLength, 2 * 1024 * 1024);
  assert.throws(() => g.memory.grow(1), RangeError);
  checkFrame();
  assert.equal(s[S.nodes], 9 * 125);
  assert.equal(s[S.constraints], 9 * 1006);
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
  assert.ok(n > 0 && n <= 22528);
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
  g.reset(false, 0, 1);
  assert.deepEqual(t, create().t);
  assert.equal(g.poke(0, 0), 0);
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
  checkFrame();
});

test("walking the bank, jumping and aiming stay responsive while time is slowed", () => {
  const { g, s, checkFrame } = create();
  const normal = create();
  for (let frame = 0; frame < 68; frame++) {
    g.step(1 / 60, 1, 0, 0, 0, Input.focus);
    normal.g.step(1 / 60, 1, 0, 0, 0, 0);
  }
  assert.equal(s[S.x], normal.s[S.x]);
  assert.ok(s[S.x] > 7.45);
  assert.ok(Math.abs(s[S.y] - 3.27) < 0.01);
  assert.ok(s[S.time] < normal.s[S.time] * 0.21);
  g.step(1 / 60, 0, 0, 0.2, -0.1, Input.focus | Input.jump);
  assert.ok(s[S.event] & Sound.jump);
  assert.ok(s[S.yaw] > 0.19);
  assert.ok(s[S.y] > 3.3);
  checkFrame();
});

test("waiting or holding an input never costs a life or fires a second ball", () => {
  const { g, s, tick, advance, checkFrame } = create();
  g.reset(false, 4, 1);
  advance(720);
  assert.equal(s[S.phase], Phase.playing);
  assert.equal(s[S.remaining], 12);
  assert.equal(s[S.shots], 0);
  tick(Input.split);
  assert.equal(s[S.event], Sound.empty);
  assert.equal(s[S.splits], 0);
  advance(400, Input.launch);
  assert.equal(s[S.shots], 1);
  assert.equal(s[S.flight], 0);
  assert.equal(s[S.guiding], 0);
  tick(Input.launch | (Input.launch << 8));
  assert.equal(s[S.shots], 2);
  checkFrame();
});

test("holding steers a live ball, releasing preserves its tangent when the camera turns", () => {
  const { g, s, tick, advance } = create();
  g.reset(false, 1, 1);
  advance(12, Input.launch);
  assert.equal(s[S.guiding], 1);
  tick(Input.launch, 0.21, 0.06);
  advance(8, Input.launch);
  const x = s[S.ballX];
  assert.ok(x > 0.55);
  tick(0, -0.4);
  assert.equal(s[S.guiding], 0);
  assert.ok(s[S.yaw] < 0 && s[S.ballX] > x);
  advance(3);
  assert.ok(s[S.ballX] > x + 0.48);
  assert.equal(s[S.shots], 1);
});

test("a glancing miss stays clear, a direct hit deforms before a nine-jelly chain", () => {
  const { g, s, t, tick, advance, checkFrame } = create();
  tick(Input.launch, 1.38);
  advance(21);
  assert.equal(s[S.pops], 0);
  assert.equal(s[S.impact], 0);
  g.reset(false, 0, 1);
  tick(Input.launch);
  assert.equal(s[S.event], Sound.launch);
  for (let i = 0; i < 40 && !t[T.fuse]; i++) tick();
  assert.ok(t[T.fuse] > 0);
  assert.equal(s[S.pops], 0);
  assert.ok(s[S.event] & Sound.hit);
  checkFrame();
  const events = advance(65);
  assert.ok(events & Sound.gold);
  assert.ok(events & Sound.finale);
  assert.equal(s[S.bestChain], 9);
  assert.equal(s[S.score], 4500);
  assert.equal(s[S.phase], Phase.clear);
  assert.equal(s[S.remaining], 0);
  assert.equal(s[S.shots], 1);
  assert.equal(s[S.flight], 0);
  checkFrame();
});

test("reflecting a shot off the deck carries its bonus through a full chain", () => {
  const { s, aim, advance } = create();
  aim(0, -2.75, -1);
  const events = advance(100);
  assert.ok(events & Sound.bank);
  assert.equal(s[S.banks], 9);
  assert.equal(s[S.score], 4500 + 9 * 150);
  assert.equal(s[S.phase], Phase.clear);
});

test("Starburst telegraphs all eight catches and a split spends the ball exactly once", () => {
  const { g, s, tick, advance, checkFrame } = create();
  g.reset(false, 1, 1);
  tick(Input.launch);
  let available = 0;
  for (let i = 0; i < 50; i++) {
    tick();
    if (s[S.near] === 8) available++;
    if (available === 8) break;
  }
  assert.equal(available, 8);
  tick(Input.split);
  assert.ok(s[S.event] & Sound.split);
  assert.equal(s[S.flight], 0);
  assert.equal(s[S.near], 0);
  checkFrame();
  advance(5);
  tick(Input.split);
  assert.ok(s[S.event] & Sound.empty);
  advance(60);
  assert.equal(s[S.splits], 1);
  assert.equal(s[S.shots], 1);
  assert.equal(s[S.bestChain], 8);
  assert.equal(s[S.phase], Phase.clear);
  checkFrame();
});

test("a remote wire lights its partner, and either portal mark sweeps its own row", () => {
  const { g, s, t, aim, advance, checkFrame } = create();
  g.reset(false, 2, 1);
  assert.equal(t[T.linked], 1);
  assert.equal(t[T.length + T.linked], 0);
  aim(t[T.x], t[T.y], t[T.z]);
  assert.ok(advance(59) & Sound.linked);
  assert.equal(t[T.radius], 0);
  assert.equal(t[T.length + T.radius], 0);
  checkFrame();
  g.reset(false, 3, 1);
  for (const [height, pops] of [
    [2.95, 5],
    [4.77, 10],
  ]) {
    aim(-3.55, height, -0.88);
    const events = advance(92);
    assert.ok(events & Sound.portal);
    assert.equal(s[S.pops], pops);
    assert.equal(s[S.banks], pops);
    checkFrame();
  }
  assert.equal(s[S.phase], Phase.clear);
  assert.equal(s[S.shots], 2);
});

test("pink bumpers reach different sides of the court", () => {
  const { g, s, tick, aim, advance } = create();
  g.reset(false, 5, 1);
  tick(Input.launch);
  assert.ok(advance(80) & Sound.bumper);
  assert.equal(s[S.pops], 2);
  for (const x of [-3.71, 3.71]) {
    aim(x, 4.93, -5.62);
    assert.ok(advance(86) & Sound.bumper);
  }
  assert.equal(s[S.pops], 10);
  assert.equal(s[S.shots], 3);
  assert.equal(s[S.phase], Phase.clear);
});

test("each In Bloom parent becomes exactly four buds with one gold center", () => {
  const { g, s, t, aim, tick, advance, checkFrame } = create();
  g.reset(false, 6, 1);
  aim(-3.48, 3.6, -2);
  for (let i = 0; i < 65 && !(s[S.event] & Sound.buds); i++) tick();
  assert.ok(s[S.event] & Sound.buds);
  assert.equal(s[S.remaining], 6);
  const colors = [];
  for (let i = 0; i < t.length; i += T.length) {
    if (t[i + T.radius] > 0.7 && t[i + T.radius] < 0.75) colors.push(t[i + T.kind]);
  }
  assert.deepEqual(colors.sort(), [0, 1, 1, 1]);
  advance(24);
  checkFrame();
  g.reset(false, 6, 1);
  tick(Input.launch);
  advance(31);
  tick(Input.split);
  let peak = 0;
  for (let i = 0; i < 90; i++) {
    tick();
    peak = Math.max(peak, s[S.remaining]);
    assert.ok(s[S.remaining] + s[S.pops] <= 15);
    if (i % 9 === 0) checkFrame();
  }
  assert.equal(peak, 12);
  assert.equal(s[S.remaining] + s[S.pops], 15);
});

test("Eclipse pulls an off-center shot inward and leaves ordinary boards unchanged", () => {
  const { g, s, aim, advance } = create();
  function through(id) {
    g.reset(false, id, 1);
    aim(2.3, 4.43, -5.15);
    advance(39);
    return s[S.ballX];
  }
  const straight = through(1);
  assert.ok(straight > 2);
  assert.ok(through(7) < straight - 0.6);
  assert.equal(through(1), straight);
});

test("Remix retries exactly the same layout, a different seed changes it", () => {
  const { g, s, t, advance } = create();
  const simulate = (seed) => {
    g.reset(false, 8, seed);
    advance(45);
    assert.equal(s[S.seed], seed);
    return t.slice();
  };
  const layout = simulate(55461);
  assert.notDeepEqual(simulate(55462), layout);
  assert.deepEqual(simulate(55461), layout);
});

test("a replay reproduces the score, drops and mesh and can be abandoned without affecting the result", () => {
  const { g, s, t, tick, advance, vertices, indices, checkFrame } = create();
  g.reset(false, 1, 1);
  assert.equal(g.rewind(), 0);
  advance(14);
  tick(Input.launch, 1.9, 0);
  advance(18);
  const previous = s.slice();
  function shot(watch) {
    tick(Input.launch, -1.9, 0);
    for (let i = 0; i < 95; i++) {
      tick(i === 36 ? Input.split : 0);
      if (watch && i % 4 === 0) g.observe(3, 6, 7, -0.3, -0.2);
    }
    checkFrame();
    return {
      state: s.slice(),
      targets: t.slice(),
      vertices: vertices.slice(0, s[S.vertices] * floatsPerVertex),
      indices: indices.slice(0, s[S.end]),
    };
  }
  const end = shot(false);
  assert.equal(s[S.phase], Phase.clear);
  assert.equal(g.rewind(), 1);
  assert.equal(s[S.shots], previous[S.shots]);
  assert.equal(s[S.time], previous[S.time]);
  assert.deepEqual(shot(true), end);
  g.endView();
  assert.equal(g.rewind(), 1);
  tick(Input.launch, 0.35);
  g.observe(2, 3, 4, 0, 0);
  assert.equal(s[S.x], 2);
  g.endView();
  checkFrame();
  assert.deepEqual(s, end.state);
  assert.deepEqual(vertices.slice(0, end.vertices.length), end.vertices);
  g.reset(false, 5, 1);
  assert.equal(g.rewind(), 0);
});

test("all eight boards and a seeded Remix can earn gold using only the normal launch and split controls", () => {
  const { g, s, tick, aim, checkFrame } = create();
  // Each entry is an optional world-space sight point followed by the
  // frame at which to split. No target edits or special solver paths.
  const solutions = [
    [[null]],
    [[null, 38]],
    [[null, 37], [[-5.6, 6.8, -1.53]]],
    [[[-3.55, 2.95, -0.88]], [[-3.55, 4.77, -0.88]]],
    [[null, 37], [[-0.73, 5.9, 0.31], 23], [[-5.85, 2.6, -7.92]]],
    [[[-3.71, 4.93, -5.62]], [[3.71, 4.93, -5.62]]],
    [
      [null, 32],
      [[-1.76, 4, -1.18], 25],
      [[1.8, 6.2, -7.7], 42],
    ],
    [[null, 37]],
    [
      [null, 37],
      [[6, 2.1, -2.72], 31],
      [[4.73, 4.23, -10.44], 48],
    ],
  ];
  const counts = [9, 8, 10, 10, 12, 10, 15, 12, 12];
  for (const [board, route] of solutions.entries()) {
    g.reset(false, board, 88109);
    assert.equal(s[S.board], board);
    for (const [point, split] of route) {
      if (point) aim(...point);
      else tick(Input.launch);
      for (let i = 1; i < 98; i++) tick(i === split ? Input.split : 0);
      checkFrame();
    }
    assert.equal(s[S.pops], counts[board], `Board ${board + 1} pop count`);
    assert.equal(s[S.phase], Phase.clear);
    assert.ok(s[S.shots] <= s[S.par]);
    assert.equal(s[S.nodes], 0);
    assert.equal(s[S.constraints], 0);
  }
});

test("rapid launches, simultaneous trails, repeated resets and changing frame rates stay in the fixed pools", () => {
  const { g, s, t, checkFrame } = create();
  for (let board = 0; board < 9; board++) {
    g.reset(false, board, 0xffffff - board);
    for (let i = 0; i < 180; i++) {
      const input =
        (i % 6 === 0 ? Input.launch : 0) |
        (i % 22 === 7 ? Input.split : 0) |
        (i % 30 < 3 ? Input.focus : 0) |
        (i % 53 === 0 ? Input.jump : 0);
      g.step(
        [1 / 144, 1 / 60, 0.09, 1 / 120][i % 4],
        Math.sin(i * 0.11),
        Math.cos(i * 0.13),
        0.097,
        0.041 * Math.cos(i * 0.06),
        input,
      );
      if (i % 10 === 0) checkFrame();
      assert.ok(s[S.pops] <= 15 && s[S.remaining] <= 12);
      for (let j = 0; j < 12; j++)
        if (t[j * T.length + T.radius]) {
          const ratio = g.volumeRatio(j);
          assert.ok(ratio > 0.75 && ratio < 1.22, `board ${board} frame ${i} body ${j} ratio ${ratio}`);
        }
    }
    checkFrame();
  }
});

test("previewing multiple boards preserves a paused shot and its exact retry seed", () => {
  const { g, s, t, tick, advance, checkFrame } = create();
  g.reset(false, 8, 1871);
  tick(Input.launch);
  advance(16);
  checkFrame();
  const state = s.slice(),
    bodies = t.slice();
  for (let i = 0; i < 9; i++) {
    g.preview(i, 7884);
    advance(32);
    assert.equal(s[S.board], i);
    assert.equal(g.rewind(), 0);
    g.observe(0, 2, 10, 0, 0.13);
    assert.equal(s[S.z], 10);
  }
  g.endView();
  checkFrame();
  assert.deepEqual(s, state);
  assert.deepEqual(t, bodies);
  tick();
  assert.notEqual(s[S.ballZ], state[S.ballZ]);
});

test("a jump or a side lane charges a wider split and keeps the bonus on every child", () => {
  const { g, s, tick, advance } = create();
  const normal = create();
  tick(Input.jump);
  assert.equal(s[S.boosted], 1);
  tick(Input.launch);
  assert.ok(s[S.event] & Sound.boost);
  normal.tick();
  normal.tick(Input.launch);
  advance(15);
  normal.advance(15);
  assert.ok(s[S.near] > normal.s[S.near]);
  advance(90);
  assert.equal(s[S.pops], 9);
  assert.equal(s[S.score], 4500 + 9 * 100);
  assert.equal(s[S.reward], Sound.boost);
  g.reset(false, 1, 1);
  for (let i = 0; i < 69; i++) g.step(1 / 60, 1, 0, 0, 0, 0);
  assert.ok(s[S.x] > 7.45);
  assert.equal(s[S.boosted], 1);
  tick(Input.launch);
  assert.ok(s[S.event] & Sound.boost);
  for (let i = 0; i < 50; i++) g.step(1 / 60, -1, 0, 0, 0, 0);
  assert.ok(s[S.x] < 4.95);
  assert.equal(s[S.boosted], 1);
  tick(Input.split);
  assert.equal(s[S.boosted], 0);
});
