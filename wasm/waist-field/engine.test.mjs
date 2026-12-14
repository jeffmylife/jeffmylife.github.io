import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const bytes = readFileSync(
  new URL("../../public/wasm/waist-field.wasm", import.meta.url),
);
const binary = new WebAssembly.Module(bytes);

test("standalone engine emits finite point, line and triangle ranges without growing memory", () => {
  assert.deepEqual(WebAssembly.Module.imports(binary), []);
  const engine = new WebAssembly.Instance(binary).exports;
  const start = engine.init();
  const memory = engine.memory.buffer;
  for (const count of [12000, 32000, 64000]) {
    for (let i = 0; i < 8; i++) {
      const end = engine.step(
        1 / 60,
        count,
        i % 2 ? 0.65 : 0.1,
        i % 2,
        i,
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
    }
  }
});

test("rechecking paused particles preserves the cohort and routes missing evidence to review", () => {
  const engine = new WebAssembly.Instance(binary).exports;
  engine.init();
  const split = new Uint32Array(engine.memory.buffer, engine.stats(), 3);
  function inspect(mask) {
    engine.step(0, 32000, 0.3, 0.7, mask, 0, 0, 0, 0, 0);
    return [...split];
  }
  const [committed, held, rejected] = inspect(3);
  assert.ok(committed > 0 && held > 0 && rejected > 0);
  const total = committed + held + rejected;
  assert.deepEqual(inspect(0), [0, total, 0]);
  const [verified, review, denied] = inspect(7);
  assert.equal(review, 0);
  assert.ok(verified > committed && denied > rejected);
  assert.equal(verified + denied, total);
  assert.deepEqual(inspect(3), [committed, held, rejected]);
});
