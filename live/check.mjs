// Plays the live world without a browser (Wire v2).
//   node live/check.mjs rules                  what the server must and must not allow
//   node live/check.mjs crowd 100 15           100 Wire v2 walkers in one valley for 15 s
//   node live/check.mjs crowd 100 15 sparse    100 walkers spread across 20 km
// Run `pnpm live` first. Every walker pretends to come from its own address.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("../src/experiences/emberwold/wire.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
});
const wire = await import(
  "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64")
);

const [, , job = "rules", many = "100", long = "15", mode = "circle"] = process.argv;
const url = process.env.LIVE ?? "ws://localhost:8787/emberwold/live";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let addresses = Math.floor(Math.random() * 1e9);

function packStep({
  slot = 0,
  x,
  z,
  y = null,
  speed = 0,
  heading = 0,
  yaw = 0,
  turn = 0,
  state = 0,
  onGround = y === null,
  age = 0,
}) {
  const knot = { slot, age, x, z, speed, heading, yaw, turn, state, onGround, y: onGround ? null : y };
  const i = wire.tileOfV2(x),
    j = wire.tileOfV2(z);
  const d = wire.packFrameV2({
    kind: wire.framesV2.step,
    people: 0,
    time: 0,
    tiles: [{ i, j, knots: [knot] }],
  });
  return { buffer: d.buffer, knot: wire.unpackFrameV2(d).tiles[0].knots[0] };
}

function flatten(frame, mySlot) {
  const list = [];
  for (const t of frame.tiles) for (const k of t.knots) if (k.slot !== mySlot) list.push(k);
  return { kind: frame.kind, people: frame.people, time: frame.time, list };
}

export async function join(land, { flame = 0, copy, origin = "http://localhost:3000", address, v = 2 } = {}) {
  const q = new URLSearchParams({ v: String(v), land, flame: String(flame) });
  if (copy !== undefined) q.set("with", String(copy));
  const ws = new WebSocket(`${url}?${q}`, {
    headers: { Origin: origin, "CF-Connecting-IP": address ?? `10.0.0.${++addresses}` },
  });
  ws.binaryType = "arraybuffer";
  const me = { ws, said: [], frames: [], flames: new Map(), closed: null, hi: null };
  ws.addEventListener("message", (e) => {
    if (typeof e.data === "string") {
      const m = JSON.parse(e.data);
      if (m.t === "hi") {
        for (const [k, f] of Object.entries(m.flames)) me.flames.set(Number(k), f);
        me.flames.set(m.slot, flame);
      } else if (m.t === "came") me.flames.set(m.slot, m.flame);
      else if (m.t === "gone") me.flames.delete(m.slot);
      me.said.push(m);
    } else {
      const f = wire.unpackFrameV2(new DataView(e.data));
      if (f) me.frames.push(flatten(f, me.hi?.slot ?? -1));
    }
  });
  ws.addEventListener("close", (e) => (me.closed = e.code));
  await new Promise((done, fail) => {
    ws.addEventListener("open", done);
    ws.addEventListener("error", () => fail(Error("refused")));
  });
  me.go = (at) => {
    const { buffer, knot } = packStep({ ...at, slot: me.hi?.slot ?? 0 });
    ws.send(buffer);
    return knot;
  };
  me.say = (m) => ws.send(typeof m === "string" ? m : JSON.stringify(m));
  me.heard = async (t, ms = 3000) => {
    for (const end = Date.now() + ms; Date.now() < end; await wait(20)) {
      const i = me.said.findIndex((m) => m.t === t);
      if (i >= 0) return me.said.splice(i, 1)[0];
    }
    return null;
  };
  me.hi = await me.heard("hi");
  return me;
}

const tests = {
  async "two people see each other move, and nobody sees themselves"(land) {
    const a = await join(land, { flame: 1 }),
      b = await join(land, { flame: 3 });
    a.go({ x: 0, z: 0 });
    b.go({ x: 40, z: 0, speed: 4, heading: 0.5 });
    await wait(500);
    const seen = a.frames.at(-1).list;
    assert.equal(seen.length, 1);
    assert.equal(seen[0].slot, b.hi.slot);
    assert.equal(a.flames.get(b.hi.slot), 3);
    assert.ok(Math.abs(seen[0].x - 40) < 0.05);
    assert.equal(b.frames.at(-1).list[0].slot, a.hi.slot);
    assert.equal(a.frames.at(-1).people, 2);
    b.ws.close();
    assert.equal((await a.heard("gone")).slot, b.hi.slot);
  },

  async "far away torches are hidden until map/jump, and stationary torches appear on entry"(land) {
    const a = await join(land),
      b = await join(land);
    a.go({ x: 0, z: 0 });
    b.go({ x: 9000, z: 0 });
    await wait(500);
    assert.equal(a.frames.length, 0);
    a.say({ t: "all" });
    await wait(300);
    assert.equal(a.frames.at(-1).kind, wire.framesV2.far);
    assert.ok(Math.abs(a.frames.at(-1).list[0].x - 9000) < 0.05);
    // B stays completely stationary while A jumps right next to B.
    a.go({ x: 8900, z: 0 });
    await wait(500);
    assert.equal(a.frames.at(-1).kind, wire.framesV2.near);
    assert.equal(a.frames.at(-1).list[0].slot, b.hi.slot);
    assert.ok(Math.abs(a.frames.at(-1).list[0].x - 9000) < 0.05);
  },

  async "wrong origins, old protocol versions, bad flames and plain requests are refused"(land) {
    await assert.rejects(join(land, { origin: "https://example.com" }));
    await assert.rejects(join(land, { flame: 9 }));
    await assert.rejects(join(land, { v: 1 }));
    assert.equal((await fetch(url.replace("ws", "http"))).status, 426);
  },

  async "nonsense is ignored and floods are cut off"(land) {
    const a = await join(land),
      b = await join(land);
    a.go({ x: 0, z: 0 });
    b.go({ x: 5, z: 0 });
    await wait(400);
    const before = b.frames.length;
    a.ws.send(new ArrayBuffer(7));
    a.ws.send(new ArrayBuffer(32)); // old v1 frame size
    a.say("{");
    a.say({ t: "wake", k: "__proto__" });
    a.say({ t: "wake", k: "999,999" });
    a.say({ t: "bloom", p: [1, 2] });
    a.say({ t: "root", p: [0, 900, 0, 50, 900, 0] });
    a.say({ t: "flame", from: [0, 0, 0], to: [9000, 0, 0], curl: 1, duration: 500 });
    await wait(600);
    assert.equal(b.frames.length, before);
    assert.equal(b.said.filter((m) => m.t !== "came").length, 0);
    for (let i = 0; i < 300; i++) a.go({ x: 1, z: 1 });
    await wait(700);
    assert.equal(a.closed, 1008);
    assert.equal(b.closed, null);
  },

  async "what one leaves, the next one finds"(land) {
    const a = await join(land, { flame: 2 });
    let found = null;
    for (let i = -1; i <= 1 && !found; i++) {
      a.go({ x: (i + 0.5) * 440, z: 220 });
      const b = await join(land);
      b.go({ x: (i + 0.5) * 440, z: 220 });
      await wait(150);
      a.say({ t: "wake", k: `${i},0` });
      found = await b.heard("wake", 600);
      b.ws.close();
    }
    assert.ok(found);
    assert.equal(found.flame, 2);
    a.ws.close();
    await wait(2600);
    const c = await join(land),
      region = `${Math.floor(Number(found.k.split(",")[0]) / 4)},0`;
    c.go({ x: 0, z: 0 });
    c.say({ t: "look", r: region });
    const { traces } = await c.heard("region");
    assert.equal(traces.places[found.k].n, 1);
    assert.equal(traces.places[found.k].flame, 2);
    assert.ok(Math.abs(Date.now() / 1000 - traces.places[found.k].first) < 10);
  },

  async "event-driven sky advances smoothly and halves speed with one of two hurriers"(land) {
    const a = await join(land);
    assert.equal(a.hi.sky, null);
    a.say({ t: "hour", hour: 5 });
    a.go({ x: 0, z: 0 });
    await wait(100);
    const b = await join(land);
    assert.ok(b.hi.sky && Math.abs(b.hi.sky.hour0 - 5) < 0.05);
    assert.equal(b.hi.sky.hurriers, 0);
    assert.ok(Math.abs(b.hi.sky.rate - wire.hourRateV2) < 1e-9);
    // B hurries alone among 2 people -> half boost (1 + 240).
    b.go({ x: 1, z: 0, state: wire.bits.hurry });
    const sky1 = await a.heard("sky");
    assert.ok(await b.heard("sky"));
    assert.ok(sky1);
    assert.equal(sky1.hurriers, 1);
    const expectedHalf = wire.hourRateV2 * (1 + wire.hurryBoostV2 * 0.5);
    assert.ok(Math.abs(sky1.rate - expectedHalf) < 1e-6);
    // Both hurry -> full boost (1 + 480).
    a.go({ x: 0, z: 0, state: wire.bits.hurry });
    const sky2 = await b.heard("sky");
    assert.equal(sky2.hurriers, 2);
    const expectedFull = wire.hourRateV2 * (1 + wire.hurryBoostV2);
    assert.ok(Math.abs(sky2.rate - expectedFull) < 1e-6);
    // Neither hurries -> back to calm base rate.
    a.go({ x: 0, z: 0, state: 0 });
    b.go({ x: 1, z: 0, state: 0 });
    await wait(150);
    const lastSky = a.said.filter((m) => m.t === "sky").at(-1);
    assert.equal(lastSky.hurriers, 0);
    assert.ok(Math.abs(lastSky.rate - wire.hourRateV2) < 1e-9);
  },

  async "flame flights relay once deterministically to nearby watchers"(land) {
    const a = await join(land),
      b = await join(land);
    a.go({ x: 10, z: 10 });
    b.go({ x: 30, z: 10 });
    await wait(250);
    a.say({ t: "flame", from: [10, 20, 10], to: [25, 22, 18], curl: -1, duration: 850 });
    const ev = await b.heard("flame");
    assert.ok(ev);
    assert.equal(ev.slot, a.hi.slot);
    assert.equal(ev.curl, -1);
    assert.equal(ev.duration, 850);
    assert.deepEqual(ev.to, [25, 22, 18]);
  },

  async "a sleeping room remembers who is in it"(land) {
    const a = await join(land, { flame: 4 }),
      b = await join(land, { flame: 5 });
    a.go({ x: 3, z: 0 });
    b.go({ x: 9, z: 0 });
    // Rooms fall asleep after ten quiet seconds.
    await wait(14_000);
    a.frames.length = 0;
    b.go({ x: 10, z: 0 });
    await wait(600);
    const found = a.frames.at(-1).list.find((p) => p.slot === b.hi.slot);
    assert.ok(found);
    assert.equal(a.flames.get(b.hi.slot), 5);
    assert.ok(Math.abs(found.x - 10) < 0.05);
    assert.equal(a.frames.at(-1).people, 2);
  },

  async "one address cannot open endless doors"(land) {
    let refused = 0;
    for (let i = 0; i < 26; i++) await join(land, { address: "10.9.9.9" }).catch(() => refused++);
    assert.ok(refused >= 4, `${refused} refused`);
  },
};

async function rules() {
  let failed = 0;
  await Promise.all(
    Object.entries(tests).map(async ([name, test], i) => {
      try {
        await test(`check ${i} ${Math.random().toString(36).slice(2, 8)}`);
        console.log("ok  ", name);
      } catch (e) {
        failed++;
        console.log("FAIL", name, "\n    ", e.message.split("\n").slice(0, 6).join("\n     "));
      }
    }),
  );
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
}

async function throng() {
  const n = Number(many),
    dur = Number(long),
    land = `crowd ${Math.random().toString(36).slice(2, 7)}`,
    people = [],
    copies = {};
  const t0 = performance.now();
  for (let i = 0; i < n; i += 25)
    people.push(...(await Promise.all(Array.from({ length: Math.min(25, n - i) }, () => join(land)))));
  for (const p of people) copies[p.hi.copy] = (copies[p.hi.copy] ?? 0) + 1;
  console.log(`${n} joined in ${Math.round(performance.now() - t0)} ms, copies`, JSON.stringify(copies));

  const lags = [],
    sentLog = new Map();
  let bytesIn = 0,
    framesIn = 0,
    sendsOut = 0;
  for (const p of people) {
    p.ws.addEventListener("message", (e) => {
      if (typeof e.data === "string") return;
      framesIn++;
      bytesIn += e.data.byteLength;
      const f = wire.unpackFrameV2(new DataView(e.data));
      if (!f) return;
      const now = performance.now();
      for (const tile of f.tiles) {
        for (const k of tile.knots) {
          if (k.slot === p.hi.slot) continue;
          const stamp = sentLog.get(`${p.hi.copy}:${k.slot}`);
          if (stamp && Math.hypot(k.x - stamp.x, k.z - stamp.z) < 0.05) {
            lags.push(now - stamp.at);
          }
        }
      }
      p.frames.length = 0;
    });
  }

  // Real Wire v2 prediction-error gated walkers: steady circular walk (4.1 m/s).
  const walkSpeed = 4.1;
  const timers = people.map((p, i) => {
    const cx = mode === "sparse" ? (i % 10) * 2400 : 0,
      cz = mode === "sparse" ? Math.floor(i / 10) * 2400 : 0,
      radius = 25 + (i % 40) * 2.5,
      omega = walkSpeed / radius, // rad/s
      startAngle = (i * 2.39996) % (Math.PI * 2),
      tStart = performance.now();
    let sentKnot = null,
      sentAt = 0;
    return setInterval(() => {
      const now = performance.now(),
        t = (now - tStart) / 1000,
        a = startAngle + omega * t,
        x = cx + Math.cos(a) * radius,
        z = cz + Math.sin(a) * radius,
        vx = -Math.sin(a) * radius * omega,
        vz = Math.cos(a) * radius * omega,
        heading = Math.atan2(-vx, -vz);
      let shouldSend = !sentKnot;
      if (sentKnot) {
        const since = now - sentAt,
          pred = wire.predictKnotV2(sentKnot, since / 1000),
          err = Math.hypot(x - pred.x, z - pred.z);
        if (err > 0.14 || since >= 5000) shouldSend = true;
      }
      if (!shouldSend) return;
      sentKnot = p.go({ x, z, speed: walkSpeed, heading, yaw: heading, turn: -omega, onGround: true });
      sentAt = now;
      sendsOut++;
      sentLog.set(`${p.hi.copy}:${p.hi.slot}`, { x: sentKnot.x, z: sentKnot.z, at: now });
    }, 50);
  });

  await wait(dur * 1000);
  timers.forEach(clearInterval);
  lags.sort((a, b) => a - b);
  const pick = (q) => (lags.length ? Math.round(lags[Math.min(lags.length - 1, Math.floor(lags.length * q))]) : 0);
  console.log({
    mode,
    dropped: people.filter((p) => p.closed !== null).length,
    sendsPerPlayerSec: +(sendsOut / n / dur).toFixed(2),
    framesEachSecond: +(framesIn / n / dur).toFixed(1),
    kilobytesEachSecond: +(bytesIn / n / dur / 1000).toFixed(2),
    lagMs: { p50: pick(0.5), p95: pick(0.95), p99: pick(0.99) },
    matchesMeasured: lags.length,
  });
  process.exit(0);
}

await (job === "crowd" ? throng() : rules());
