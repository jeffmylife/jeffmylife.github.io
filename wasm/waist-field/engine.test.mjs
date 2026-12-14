import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import benchmark from "../../src/experiences/waist-field-wasm/audit.json" with { type: "json" };

const bytes = readFileSync(
  new URL("../../public/wasm/waist-field.wasm", import.meta.url),
);
const binary = new WebAssembly.Module(bytes);

function create() {
  const engine = new WebAssembly.Instance(binary).exports;
  const start = engine.init();
  const memory = engine.memory.buffer;
  function audit(population, mask) {
    const address = engine.configure(population, mask);
    return [...new Uint32Array(memory, address, 6)];
  }
  return { engine, start, memory, audit };
}

test("bundles.json · all 16 mixed counts match the published figures and the lab", () => {
  const { audit } = create();
  for (const [population, { total, ambiguous }] of [
    benchmark.logged,
    benchmark.reachable,
  ].entries()) {
    // Numeric mask order: none, C, T, CT, G, CG, TG, CTG.
    assert.equal(total, population ? 4309 : 121);
    assert.equal(ambiguous.length, 8);
    for (const [mask, expected] of ambiguous.entries()) {
      const joint = population && (mask & 6) !== 6 ? 89 : 0;
      assert.deepEqual(audit(population, mask), [
        total,
        expected,
        joint,
        0,
        0,
        0,
      ]);
    }
  }
  const [, mixed, joint] = audit(1, 3);
  assert.deepEqual([mixed, mixed - joint, joint], [396, 307, 89]);
});

test("reach.json · the empty gift-card rail creates ambiguity until choice is recorded", () => {
  const { engine, audit, memory, start } = create();
  const { total, ambiguous, pairs, calls, giftCalls } = benchmark.orders;
  let originalLines;
  for (const mask of [0, 1, 3, 2]) {
    const result = audit(2, mask);
    assert.deepEqual(result, [
      373,
      mask === 1 ? 43 : 0,
      0,
      mask & 1 ? 416 : 373,
      456,
      0,
    ]);
    assert.deepEqual(result, [
      total,
      ambiguous[mask],
      0,
      pairs[mask],
      calls,
      giftCalls,
    ]);
    engine.step(0, 32000, 0.3, 0.7, true, false, 0, 0, 0, 0);
    originalLines ??= engine.lineEnd();
    assert.equal(engine.lineEnd() > originalLines, Boolean(mask & 1));
    const vertices = new Float32Array(memory, start, 32000 * 6);
    // Below the orbit only green (original-method) points can appear.
    for (let i = 0; i < vertices.length; i += 6) {
      if (vertices[i + 1] < -0.6) assert.equal(vertices[i + 3], 1);
    }
  }
});

test("standalone engine emits finite geometry at every density without changing the audit or growing memory", () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const { engine, memory, start } = create();
  for (const count of [12000, 32000, 64000]) {
    for (const population of [0, 1, 2]) {
      for (let i = 0; i < (population === 2 ? 4 : 8); i++) {
        const address = engine.configure(population, i);
        const live = new Uint32Array(memory, address, 6);
        const before = [...live];
        const end = engine.step(
          1 / 60,
          count,
          i % 2 ? 0.65 : 0.1,
          i % 2,
          false,
          i === 0,
          0.2,
          1,
          0,
          1,
        );
        const lines = engine.lineEnd();
        assert.ok(count < lines && lines < end);
        assert.equal((lines - count) % 2, 0);
        assert.equal((end - lines) % 3, 0);
        assert.equal(engine.memory.buffer, memory);
        assert.ok(
          new Float32Array(memory, start, end * 6).every(Number.isFinite),
        );
        assert.deepEqual([...live], before);
      }
    }
  }
});

test("paused CT reveals two braids and G returns both to the resolved rails", () => {
  const { engine, start, memory, audit } = create();
  function braids(population, mask) {
    audit(population, mask);
    engine.step(0, 32000, 0.3, 0, true, false, 0, 0, 0, 0);
    const points = new Float32Array(memory, start, 32000 * 6);
    const inks = new Set();
    for (let i = 0; i < points.length; i += 6) {
      if (points[i + 1] < 0 && points[i + 3] !== 1) inks.add(points[i + 3]);
    }
    return [...inks].sort();
  }
  assert.deepEqual(braids(0, 3), []);
  assert.deepEqual(braids(1, 3), [0, 2]);
  assert.deepEqual(braids(1, 7), []);
});
