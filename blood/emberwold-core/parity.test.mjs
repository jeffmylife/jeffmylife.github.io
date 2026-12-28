// Holds the Blood module to the TypeScript it stands in for. The file tested is
// the one the site serves, so it fails if either side changes without the other.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tsImport } from "tsx/esm/api";

const here = import.meta.url;
const source = "../../src/experiences/emberwold/";
const { Land } = await tsImport(source + "land.ts", here);
const { dice } = await tsImport(source + "noise.ts", here);
const wire = await tsImport(source + "wire.ts", here);
const snapshot = await tsImport(source + "snapshot.ts", here);

const code = new WebAssembly.Module(readFileSync(new URL("../../public/wasm/emberwold-core.wasm", here)));
const core = new WebAssembly.Instance(code).exports;
core.__wasm_call_ctors?.();
const room = (bytes) => core.blood_alloc(bytes, 16) >>> 0;

test("the module asks for nothing and is small", () => {
  assert.deepEqual(WebAssembly.Module.imports(code), []);
  assert.ok(readFileSync(new URL("../../public/wasm/emberwold-core.wasm", here)).length < 16_384);
});

test("the land is the same to the last bit, near and very far away", () => {
  const random = dice(41);
  let n = 0;
  for (const name of ["Hollowmere", "Ember Vale", "x", "Ünder the høll", ""]) {
    const land = new Land(name);
    for (const reach of [300, 20_000, 5_000_000])
      for (let k = 0; k < 4000; k++, n++) {
        const x = (random() - 0.5) * 2 * reach,
          z = (random() - 0.5) * 2 * reach;
        assert.ok(Object.is(core.raw_height(x, z, land.seed), land.raw(x, z)), `${name} at ${x}, ${z}`);
      }
  }
  assert.equal(n, 60_000);
});

test("tiles as the game asks for them give the same heights as asking the land", () => {
  const land = new Land("Hollowmere"),
    n = 37,
    at = room(n * n * 8);
  let worst = 0,
    points = 0;
  for (const size of [32, 64, 128, 512, 2048])
    for (const [i, j] of [
      [0, 0],
      [-3, 2],
      [11, -7],
    ]) {
      const step = size / 32,
        x0 = i * size - 2 * step,
        z0 = j * size - 2 * step;
      assert.equal(core.fill_raw_grid(at, n * n, n, n, x0, z0, step, land.seed), n * n);
      const exact = new Float64Array(core.memory.buffer, at, n * n),
        raw = new Float32Array(exact);
      for (let z = 0; z < n; z++)
        for (let x = 0; x < n; x++, points++) {
          const px = i * size + (x - 2) * step,
            pz = j * size + (z - 2) * step;
          assert.ok(Object.is(exact[z * n + x], land.raw(px, pz)));
          const off = Math.abs(land.height(px, pz, raw[z * n + x]) - land.height(px, pz));
          worst = Math.max(worst, off);
        }
    }
  assert.ok(points > 10_000);
  // What passing the tile as 32 bit numbers costs, in metres.
  assert.ok(worst < 1e-5, `${worst}`);
  assert.equal(core.fill_raw_grid(at, n, n, n, 0, 0, 1, 1), 0, "a tile that does not fit is refused");
  core.blood_free(at, n * n * 8);
});

const bytes = room(12),
  numbers = room(11 * 8);
const pack = (k, i, j) => {
  const size = core.pack_knot(
    bytes,
    12,
    i,
    j,
    k.slot,
    k.age,
    k.x,
    k.z,
    k.speed,
    k.heading,
    k.yaw,
    k.turn,
    k.state,
    Number(k.onGround) + (k.y === null ? 0 : 2),
    k.y ?? 0,
  );
  return Buffer.from(core.memory.buffer.slice(bytes, bytes + size)).toString("hex");
};
const unpack = (size, i, j) => {
  assert.equal(core.unpack_knot(bytes, size, i, j, numbers, 11), size);
  const [slot, age, x, z, speed, heading, yaw, turn, state, flags, y] = new Float64Array(
    core.memory.buffer,
    numbers,
    11,
  );
  const onGround = !!(flags & 1);
  return { slot, age, x, z, speed, heading, yaw, turn, state, onGround, y: flags & 2 ? y : null };
};
function knots(count, seed) {
  const random = dice(seed),
    some = (reach) => (random() - 0.5) * 2 * reach;
  return Array.from({ length: count }, (_, n) => ({
    slot: Math.floor(random() * 1024),
    age: random() * 1300 - 100,
    x: some(n % 3 ? 5000 : 5_000_000),
    z: some(n % 3 ? 5000 : 5_000_000),
    speed: random() * 9,
    heading: some(20),
    yaw: some(20),
    turn: some(4.5),
    state: Math.floor(random() * 16),
    onGround: random() < 0.6,
    y: random() < 0.6 ? some(600) : null,
  }));
}
const strange = [NaN, Infinity, -Infinity, -0, 1e300, -1e300, 255.995, -0.001, Math.PI * 2, -Math.PI * 2].map(
  (v) => ({
    slot: 1023,
    age: v,
    x: 0,
    z: 0,
    speed: v,
    heading: v,
    yaw: v,
    turn: v,
    state: 15,
    onGround: false,
    y: v,
  }),
);

test("both write the same bytes for a knot, and read the same knot back", () => {
  for (const k of [...knots(20_000, 5), ...strange]) {
    const i = wire.tileOfV2(k.x),
      j = wire.tileOfV2(k.z),
      d = new DataView(new ArrayBuffer(12)),
      size = wire.packKnotV2(d, 0, k);
    assert.equal(size, wire.knotSizeOfV2(k));
    assert.equal(pack(k, i, j), Buffer.from(d.buffer, 0, size).toString("hex"), JSON.stringify(k));
    assert.deepEqual(unpack(size, i, j), wire.unpackKnotV2(d, 0, i, j));
  }
});

test("the layout is the one written down", () => {
  // Each field alone, all ones, against the table in wire.ts.
  const none = {
    slot: 0,
    age: 0,
    x: 0,
    z: 0,
    speed: 0,
    heading: 0,
    yaw: 0,
    turn: -4,
    state: 0,
    onGround: false,
    y: null,
  };
  const step = (Math.PI * 2) / 256;
  const at = (k) => {
    const d = new DataView(new ArrayBuffer(12));
    wire.packKnotV2(d, 0, { ...none, ...k }, 0, 0);
    return d.getBigUint64(0, true) | (BigInt(d.getUint16(8, true)) << 64n);
  };
  const empty = at({});
  assert.equal(empty, 1n << 68n);
  const field = (from, wide) => ((1n << BigInt(wide)) - 1n) << BigInt(from);
  const table = [
    [{ slot: 1023 }, 0, 10],
    [{ age: 1016 }, 10, 7],
    [{ x: 16383 / 64 }, 17, 14],
    [{ z: 16383 / 64 }, 31, 14],
    [{ speed: 127 / 16 }, 45, 7],
    [{ heading: 255 * step }, 52, 8],
    [{ yaw: 255 * step }, 60, 8],
    [{ turn: 4 }, 68, 5],
    [{ state: 15 }, 73, 4],
    [{ onGround: true }, 77, 1],
    [{ y: 0 }, 78, 1],
  ];
  for (const [k, from, wide] of table)
    assert.equal(at(k), "turn" in k ? field(from, wide) : empty | field(from, wide), JSON.stringify(k));
});

test("both carry a knot to the same place", () => {
  const random = dice(9),
    out = room(48);
  let worst = 0;
  for (const k of [...knots(20_000, 6)])
    for (const turn of [0, 1e-6, k.turn]) {
      const seconds = random() * 2 - 0.2,
        near = { ...k, x: k.x % 5000, z: k.z % 5000, turn },
        want = wire.predictKnotV2(near, seconds);
      assert.equal(
        core.predict_knot(out, 6, near.x, near.z, near.speed, near.heading, near.yaw, turn, seconds),
        6,
      );
      const got = new Float64Array(core.memory.buffer, out, 6);
      [want.x, want.z, want.heading, want.yaw, want.vx, want.vz].forEach(
        (v, q) => (worst = Math.max(worst, Math.abs(v - got[q]))),
      );
    }
  assert.ok(worst < 1e-9, `${worst}`);
});

test("a whole frame comes back, and a damaged one is refused", () => {
  const tiles = new Map();
  for (const k of knots(300, 12)) {
    const near = { ...k, x: k.x % 1000, z: k.z % 1000 },
      i = wire.tileOfV2(near.x),
      j = wire.tileOfV2(near.z),
      key = `${i},${j}`;
    if (!tiles.has(key)) tiles.set(key, { i, j, knots: [] });
    tiles.get(key).knots.push(near);
  }
  const frame = { kind: wire.framesV2.near, people: 300, time: 0xfffffff0, tiles: [...tiles.values()] },
    d = wire.packFrameV2(frame),
    back = wire.unpackFrameV2(d);
  assert.equal(back.people, 300);
  assert.equal(back.time, 0xfffffff0);
  assert.equal(back.tiles.length, tiles.size);
  // Once rounded, a knot stays as it is however often it is passed on.
  assert.deepEqual(wire.unpackFrameV2(wire.packFrameV2(back)), back);
  back.tiles.forEach((t, n) =>
    t.knots.forEach((k, q) => assert.ok(Math.hypot(k.x - frame.tiles[n].knots[q].x) <= 1 / 128)),
  );
  for (let cut = 0; cut < d.byteLength; cut++)
    assert.equal(wire.unpackFrameV2(new DataView(d.buffer, 0, cut)), null);
  assert.equal(wire.unpackFrameV2(new DataView(new ArrayBuffer(32))), null, "a v1 frame is not v2");
  assert.equal(wire.sinceV2(0xfffffff0, 0x10), 0x20);
});

test("ember field codec and fnv1a snapshot checksum match Blood byte-for-byte", () => {
  const random = dice(314);
  for (const c of [0, 1, 2, 3, 4, 5, 8, 9, 64, 100, 512, 1000, 4096, 8192, 10000, 99999]) {
    for (let flame = 0; flame < 7; flame++) {
      assert.equal(core.pack_cell(c, flame), wire.packEmberCellV2(c, flame));
    }
  }
  const cells = new Uint8Array(1024);
  for (let n = 0; n < 90; n++) {
    const idx = Math.floor(random() * 1024);
    cells[idx] = wire.packEmberCellV2(Math.floor(random() * 12000) + 1, Math.floor(random() * 7));
  }
  const inPtr = room(1024),
    outPtr = room(1024 * 3),
    backPtr = room(1024);
  new Uint8Array(core.memory.buffer, inPtr, 1024).set(cells);
  const written = core.pack_field(outPtr, 1024 * 3, inPtr, 1024);
  assert.ok(written > 0 && written % 3 === 0);
  assert.equal(core.unpack_field(outPtr, written, backPtr, 1024), 1);
  assert.deepEqual(new Uint8Array(core.memory.buffer.slice(backPtr, backPtr + 1024)), cells);

  const frame = wire.packFieldFrameV2({ people: 10000, time: 123456, originX: -16, originZ: 8, cells });
  assert.equal(frame.byteLength, 18 + written);
  assert.deepEqual(
    Buffer.from(frame.buffer, 18, written),
    Buffer.from(core.memory.buffer.slice(outPtr, outPtr + written)),
  );
  const decoded = wire.unpackFieldFrameV2(frame);
  assert.ok(decoded);
  assert.equal(decoded.people, 10000);
  assert.deepEqual(decoded.cells, cells);
  core.blood_free(inPtr, 1024);
  core.blood_free(outPtr, 1024 * 3);
  core.blood_free(backPtr, 1024);

  // Snapshot binary encode/decode + Blood fnv1a checksum parity.
  const snap = {
    revision: 42,
    traces: {
      places: { "1,-2": { n: 7, first: 1700000000, flame: 3 }, "0,0": { n: 1, first: 1700000100, flame: 0 } },
      blooms: [[12.25, 34.5, -56.75, 1700000200]],
      roots: [[1, 2, 3, 10, 2, 15, 1700000300]],
    },
  };
  const encoded = snapshot.encodeSnapshot(snap);
  const payloadPtr = room(encoded.byteLength);
  new Uint8Array(core.memory.buffer, payloadPtr, encoded.byteLength).set(encoded);
  const bloodHash = core.fnv1a(payloadPtr + 18, encoded.byteLength - 18) >>> 0;
  assert.equal(bloodHash, snapshot.fnv1a(encoded.subarray(18)));
  core.blood_free(payloadPtr, encoded.byteLength);
  assert.deepEqual(snapshot.decodeSnapshot(encoded), snap);
  // Corrupting any byte fails checksum verification.
  encoded[encoded.byteLength - 1] ^= 1;
  assert.equal(snapshot.decodeSnapshot(encoded), null);
});
