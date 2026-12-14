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

test("ray misses empty space, hits the visible surface and respects pulse cooldown", () => {
  const { g, s, t, tick, checkFrame } = create();
  tick(Input.pulse, Math.PI);
  assert.equal(s[S.event], Sound.pulse);
  assert.equal(t[T.hp], 3);
  g.reset(false);
  tick(Input.pulse);
  assert.equal(s[S.event], Sound.pulse | Sound.hit);
  assert.equal(t[T.hp], 2);
  tick(Input.pulse);
  assert.equal(t[T.hp], 2);
  for (let i = 0; i < 17; i++) tick(Input.pulse);
  assert.equal(s[S.score], 100);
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
  assert.ok(s[S.x] < 10 && s[S.z] < 12 && s[S.y] < 1.73);
});

test("inaction breaches the gate, restart is deterministic, and all five waves are beatable", () => {
  const { g, s, t, tick, checkFrame } = create();
  const start = t.slice();
  for (let i = 0; i < 1600 && s[S.phase] === Phase.playing; i++) tick();
  assert.equal(s[S.phase], Phase.breached);
  assert.equal(s[S.integrity], 0);
  g.reset(false);
  assert.deepEqual(t, start);
  assert.equal(s[S.integrity], 5);
  for (let i = 0; i < 5400 && s[S.phase] === Phase.playing; i++) {
    let j = 0;
    while (j < t.length && !t[j + T.radius]) j += T.length;
    if (j === t.length) {
      tick();
    } else {
      const x = t[j] - s[S.x],
        y = t[j + 1] - s[S.y],
        z = t[j + 2] - s[S.z];
      tick(Input.pulse, Math.atan2(x, -z) - s[S.yaw], Math.atan2(y, Math.hypot(x, z)) - s[S.pitch]);
    }
    if (i % 60 === 0) checkFrame();
  }
  assert.equal(s[S.phase], Phase.clear);
  assert.equal(s[S.wave], 5);
  assert.equal(s[S.integrity], 5);
  assert.equal(s[S.kills], 45);
  assert.ok(s[S.score] > 4500);
});
