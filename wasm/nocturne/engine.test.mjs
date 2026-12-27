import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";

const here = import.meta.url;
const source = "../../src/experiences/";
const { buildField, places, lights, greatLantern, landmark, bridges, road } = await tsImport(
  source + "nocturne/places.ts",
  here,
);
const { sample, length, stops } = await tsImport(source + "nocturne/guide.ts", here);
const { Walk, arc } = await tsImport(source + "nocturne/walk.ts", here);
const { Vigil } = await tsImport(source + "nocturne/vigil.ts", here);
const { Wake } = await tsImport(source + "nocturne/wake.ts", here);
const { Ascent, ascentLength } = await tsImport(source + "nocturne/ascent.ts", here);
const code = new WebAssembly.Module(readFileSync(new URL("../../public/wasm/nocturne.wasm", here)));
function setup() {
  const instance = new WebAssembly.Instance(code);
  const f = instance.exports;
  buildField(f);
  const walk = new Walk(f);
  return { instance, f, walk };
}

const rest = { forward: 0, strafe: 0, turn: 0, lift: 0, brisk: false };

test("the same file can run offline, with bounded memory and no imports", () => {
  const { f } = setup();
  assert.deepEqual(WebAssembly.Module.imports(code), []);
  assert.equal(f.memory.buffer.byteLength, 1048576);
  assert.throws(() => f.memory.grow(1), RangeError);
});

test("all place views are clear and correctly named", () => {
  const { f } = setup();
  assert.equal(places.length, 8);
  for (const [
    i,
    {
      name,
      view: [x, z],
    },
  ] of places.entries()) {
    assert.ok(f.clearance(x, z) > 0.7, name);
    assert.equal(landmark(x, z), i, name);
  }
  assert.ok(f.clearance(70, 10) < 0);
  assert.ok(f.clearance(-35, -11) < 0);
  assert.ok(f.clearance(0, -58.5) < 0);
  assert.ok(f.clearance(-36.1, -47.82) < 0, "behind the painted wall");
});

test("the camera follows landings, including both ends of sloped bridges", () => {
  const { f } = setup();
  for (const b of bridges)
    for (let i = 0; i <= 200; i++) {
      const t = (b.len * i) / 200;
      const [x, z] = b.at(t);
      // The southern edge of the causeway terminates at the closed gate.
      if (b !== road || t >= 2) assert.ok(f.clearance(x, z) > 0.3);
      if (b === road && t < 1) assert.ok(f.clearance(x, z) < 0);
      assert.ok(Math.abs(f.height(x, z) - b.top(t)) < 0.001);
    }
});

test("the complete guide stays on the path, with continuous gaze and elevation", () => {
  const { f } = setup();
  const visits = new Set();
  let prev = sample(0),
    h = f.height(...prev);
  assert.deepEqual(prev, places[0].view);
  assert.ok(length > 180);
  for (let t = 0; t < length; t += 1 / 120) {
    const now = sample(t);
    const [x, z, angle, pitch] = now;
    const y = f.height(x, z);
    assert.ok(f.clearance(x, z) > 0.33, "clearance at " + t);
    assert.ok(Math.hypot(x - prev[0], z - prev[1]) < 0.023);
    assert.ok(Math.abs(arc(angle - prev[2])) < 0.0035);
    assert.ok(Math.abs(pitch - prev[3]) < 0.0035);
    assert.ok(Math.abs(h - y) < 0.011);
    visits.add(landmark(x, z));
    h = y;
    prev = now;
  }
  assert.equal(visits.size, places.length);
  assert.equal(stops.at(-1).at, length);
});

test("a clicked destination is reachable for every ordered pair of places", () => {
  const { walk, f } = setup();
  for (let i = 0; i < places.length; i++)
    for (const {
      name,
      view: [x, z],
    } of places) {
      walk.place(i);
      assert.deepEqual(walk.destination([x, z]), [x, z]);
      for (let step = 0; step < 3600; step++) {
        walk.advance(step % 3 ? 0.028 : 0.041, rest);
        assert.ok(f.clearance(...walk.view) >= 0);
        if (Math.hypot(walk.view[0] - x, walk.view[1] - z) < 0.08) break;
      }
      assert.ok(Math.hypot(walk.view[0] - x, walk.view[1] - z) < 0.08, places[i].name + " to " + name);
    }
  assert.equal(walk.destination([70, 0]), null);
});

test("a detour from a parapet joins the guide without snapping to a grid cell", () => {
  const { walk, f } = setup();
  for (const side of [-1, 1]) {
    walk.place(0);
    for (let i = 0; i < 164; i++) walk.advance(1 / 60, { ...rest, strafe: side, forward: 1 });
    assert.ok(f.clearance(...walk.view) < 0.01);
    walk.guide();
    for (let i = 0; i < 720; i++) {
      const [x, z] = walk.view;
      walk.advance(1 / 60, rest);
      assert.ok(walk.guided);
      assert.ok(Math.hypot(walk.view[0] - x, walk.view[1] - z) < 0.045);
    }
    assert.ok(walk.view[1] < 22, "continues down the causeway");
  }
});

test("the guide can join from each stop and hands back a stationary view", () => {
  const { walk, f } = setup();
  for (let i = 0; i < places.length; i++) {
    walk.place(i);
    walk.guide();
    for (let j = 0; j < 8900 && walk.guided; j++) {
      const [x, z] = walk.view;
      walk.advance(1 / 34, rest);
      assert.ok(f.clearance(...walk.view) >= 0);
      assert.ok(Math.hypot(walk.view[0] - x, walk.view[1] - z) < 0.15, "jump at " + places[i].name);
    }
    assert.ok(walk.finished);
    const end = walk.view.slice();
    for (let j = 0; j < 50; j++) walk.advance(1 / 45, rest);
    assert.ok(Math.hypot(end[0] - walk.view[0], end[1] - walk.view[1]) < 0.001);
    assert.ok(Math.abs(arc(end[2] - walk.view[2])) < 0.001);
  }
});

test("the guide yields to walking, dragging or choosing a destination", () => {
  const { walk } = setup();
  walk.guide();
  walk.advance(0.017, { ...rest, forward: 1 });
  assert.equal(walk.guided, false);
  walk.guide();
  walk.look(0.458, -0.42);
  for (let i = 0; i < 60; i++) walk.advance(1 / 60, rest);
  assert.equal(walk.guided, false);
  assert.ok(Math.abs(walk.view[2] - 0.425) < 0.001);
  walk.guide();
  walk.destination([1, 31]);
  assert.equal(walk.guided, false);
  assert.ok(walk.view.every(Number.isFinite));
});

test("travel and look response are consistent across variable refresh rates", () => {
  const steps = [];
  for (const fps of [30, 60, 90, 120, 144]) {
    const { walk } = setup();
    walk.look(0.117, 0.705);
    for (let i = 0; i < 3 * fps; i++) walk.advance(1 / fps, { ...rest, forward: 1 });
    for (let i = 0; i < fps; i++) walk.advance(1 / fps, rest);
    assert.ok(Math.abs(walk.view[2] - 0.084) < 0.001);
    assert.ok(Math.abs(walk.view[3] - 0.827) < 0.001);
    steps.push(walk.distance);
  }
  assert.ok(Math.max(...steps) - Math.min(...steps) < 0.013);
});

test("a long diagonal input slides along a parapet and cannot fall over the edge", () => {
  const { walk, f } = setup();
  const slide = { ...rest, strafe: 1, forward: 1, brisk: true };
  for (let i = 0; i < 100; i++) {
    walk.advance(1 / 24, slide);
    assert.ok(f.clearance(...walk.view) >= 0);
  }
  assert.ok(walk.view[1] < 24);
  walk.look(-5, 22);
  for (let i = 0; i < 900; i++) {
    walk.advance(i % 11 === 0 ? 0.24 : 1 / 31, { ...slide, turn: 1 });
    assert.ok(f.clearance(...walk.view) >= 0);
    assert.ok(walk.view[3] <= 1.32);
  }
});

// The two uniform classes a vigil writes to, without a renderer.
function vigil() {
  const vector = () => ({ x: 0, z: 0, w: 0, set() {}, normalize() {} });
  const uniforms = {
    ring: { value: vector() },
    sunrise: { value: { set: () => vector() } },
    lit: { value: new Float32Array(lights.length) },
    dawn: { value: 0 },
    joy: { value: 0 },
  };
  return { uniforms, vigil: new Vigil({ uniforms }, new Wake()) };
}

test("the guide wakes every light and ends with the great lantern", () => {
  const { vigil: v } = vigil();
  const order = [];
  for (let t = 0; t < length; t += 1 / 20) {
    const [x, z] = sample(t);
    const moment = v.visit(x, z);
    if (moment) order.push(moment.light);
    v.update(1 / 20);
  }
  assert.equal(new Set(order).size, lights.length, "woke " + order);
  assert.equal(order.at(-1), greatLantern);
  assert.ok(v.complete);
});

test("each light can be reached by following the guide star, in any order", () => {
  for (let start = 0; start < places.length; start++) {
    const { walk, f } = setup();
    const { vigil: v, uniforms } = vigil();
    walk.place(start);
    for (let i = 0; i < 9 && !v.complete; i++) {
      const goal = v.next(walk.view[0], walk.view[1]);
      assert.ok(v.count === lights.length - 1 || goal !== greatLantern);
      const { stand } = lights[goal];
      assert.ok(f.clearance(...stand) > 0.25, "stand " + goal);
      walk.destination(stand);
      const before = v.count;
      for (let j = 0; j < 3000 && v.count === before; j++) {
        const [x, z] = walk.advance(1 / 30, rest);
        v.visit(x, z);
        v.update(1 / 30);
        const ahead = walk.ahead(stand, 5.4);
        if (j % 90 === 0) assert.ok(ahead.every(Number.isFinite) && f.clearance(...ahead) > -0.05);
      }
      assert.ok(v.count > before, "light " + goal + " from " + places[start].name);
    }
    assert.ok(v.complete);
    v.morning(true);
    v.update(0.1);
    assert.equal(uniforms.dawn.value, 1);
    v.reset();
    v.update(0.1);
    assert.equal(uniforms.dawn.value, 0);
    assert.equal(v.count, 0);
  }
});

test("the last flight is smooth and lands exactly where the walk resumes", () => {
  const flight = new Ascent();
  const whale = { position: { x: 0, y: 55, z: 0 }, heading: { x: 0, y: 0, z: 0 } };
  let last,
    angle = 0;
  for (let t = 0; t < ascentLength + 0.1; t += 1 / 60) {
    angle += 0.0009;
    whale.position.x = Math.sin(angle) * 80;
    whale.position.z = -28 - Math.cos(angle) * 80;
    whale.heading.x = Math.cos(angle);
    whale.heading.z = Math.sin(angle);
    flight.update(1 / 60, whale);
    const { position } = flight.pose;
    if (last) assert.ok(position.distanceTo(last) < 1.4, "speed at " + t);
    last = position.clone();
    if (t < 30) assert.ok(position.y > 38);
  }
  const [x, z] = places[0].view;
  assert.ok(Math.hypot(last.x - x, last.z - z) < 0.01);
  assert.ok(Math.abs(last.y - 1.635) < 0.01);
});
