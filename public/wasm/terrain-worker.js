// The bare land for one tile at a time, worked out away from the game by the
// Blood module in blood/emberwold-core. `rawGrids.ts` is the only one who asks.

let core = null;
let seed = 0;

async function open(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw Error(`${answer.status}`);
  const { instance } = await WebAssembly.instantiate(await answer.arrayBuffer());
  const made = instance.exports;
  made.__wasm_call_ctors?.();
  return made;
}

function grid(c, x, z, step, n) {
  const size = n * n * 8;
  const at = c.blood_alloc(size, 16) >>> 0;
  if (!at) throw Error("No room for a tile");
  try {
    if (c.fill_raw_grid(at, n * n, n, n, x, z, step, seed) !== n * n)
      throw Error("The tile was not filled");
    // The memory may have grown and moved, so look at it afresh every time.
    return new Float32Array(new Float64Array(c.memory.buffer, at, n * n));
  } finally {
    c.blood_free(at, size);
  }
}

self.onmessage = async ({ data: m }) => {
  try {
    if ("wasm" in m) {
      seed = m.seed;
      core = await open(m.wasm);
      self.postMessage({ t: "ready" });
    } else {
      const raw = grid(core, m.x, m.z, m.step, m.n);
      self.postMessage({ t: "grid", id: m.id, raw }, [raw.buffer]);
    }
  } catch {
    // Whoever asked knows how to do without.
    self.postMessage({ t: "failed" });
  }
};
