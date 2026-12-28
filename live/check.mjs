// Plays the live world without a browser.
//   node live/check.mjs rules            what the server must and must not allow
//   node live/check.mjs crowd 100 20     100 walkers in one land for 20 seconds
// Run `pnpm live` first. Every walker pretends to come from its own address.
import assert from "node:assert/strict";

const [, , job = "rules", many = "100", long = "15"] = process.argv;
const url = process.env.LIVE ?? "ws://localhost:8787/emberwold/live";
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let addresses = Math.floor(Math.random() * 1e9);

function pack({ x, y = 20, z, state = 0, hour = 12 }) {
  const d = new DataView(new ArrayBuffer(32));
  d.setFloat32(4, hour, true);
  d.setUint8(11, state);
  d.setFloat32(12, x, true);
  d.setFloat32(16, y, true);
  d.setFloat32(20, z, true);
  return d.buffer;
}
function unpack(buffer) {
  const d = new DataView(buffer),
    list = [];
  for (let o = 8; o < d.byteLength; o += 24)
    list.push({
      id: d.getUint16(o, true),
      flame: d.getUint8(o + 2),
      x: d.getFloat32(o + 4, true),
      z: d.getFloat32(o + 12, true),
    });
  return { kind: d.getUint8(0), people: d.getUint16(2, true), hour: d.getFloat32(4, true), list };
}
export async function join(land, { flame = 0, copy, origin = "http://localhost:3000", address } = {}) {
  const q = new URLSearchParams({ land, flame });
  if (copy !== undefined) q.set("with", copy);
  const ws = new WebSocket(`${url}?${q}`, {
    headers: { Origin: origin, "CF-Connecting-IP": address ?? `10.0.0.${++addresses}` },
  });
  ws.binaryType = "arraybuffer";
  const me = { ws, said: [], frames: [], closed: null };
  ws.addEventListener("message", (e) => {
    if (typeof e.data === "string") me.said.push(JSON.parse(e.data));
    else me.frames.push(unpack(e.data));
  });
  ws.addEventListener("close", (e) => (me.closed = e.code));
  await new Promise((done, fail) => {
    ws.addEventListener("open", done);
    ws.addEventListener("error", () => fail(Error("refused")));
  });
  me.go = (at) => ws.send(pack(at));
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
    b.go({ x: 40, z: 0 });
    await wait(500);
    assert.deepEqual(
      a.frames.at(-1).list.map((p) => [p.id, p.flame, p.x]),
      [[b.hi.id, 3, 40]],
    );
    assert.equal(b.frames.at(-1).list[0].id, a.hi.id);
    assert.equal(a.frames.at(-1).people, 2);
    b.ws.close();
    assert.equal((await a.heard("gone")).id, b.hi.id);
  },
  async "far away torches are not sent, until someone jumps there"(land) {
    const a = await join(land),
      b = await join(land);
    a.go({ x: 0, z: 0 });
    b.go({ x: 9000, z: 0 });
    await wait(500);
    assert.equal(a.frames.length, 0);
    a.say({ t: "all" });
    await wait(300);
    assert.equal(a.frames.at(-1).kind, 2);
    assert.equal(a.frames.at(-1).list[0].x, 9000);
    a.go({ x: 8900, z: 0 });
    await wait(500);
    assert.equal(a.frames.at(-1).kind, 1);
    assert.equal(a.frames.at(-1).list[0].x, 9000);
  },
  async "wrong origins, flames and plain requests are refused"(land) {
    await assert.rejects(join(land, { origin: "https://example.com" }));
    await assert.rejects(join(land, { flame: 9 }));
    assert.equal((await fetch(url.replace("ws", "http"))).status, 426);
  },
  async "nonsense is ignored and floods are cut off"(land) {
    const a = await join(land),
      b = await join(land);
    a.go({ x: 0, z: 0 });
    b.go({ x: 5, z: 0 });
    await wait(400);
    const before = b.frames.length;
    a.go({ x: NaN, z: 0 });
    a.go({ x: 1e30, z: 0 });
    a.ws.send(new ArrayBuffer(7));
    a.say("{");
    a.say({ t: "wake", k: "__proto__" });
    a.say({ t: "wake", k: "999,999" });
    a.say({ t: "bloom", p: [1, 2] });
    a.say({ t: "root", p: [0, 900, 0, 50, 900, 0] });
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
    // Ask the server itself where places are, by trying the ones close by.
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
  async "the first to come sets the hour, and one of two can only half hurry"(land) {
    const a = await join(land);
    assert.equal(a.hi.hour, null);
    a.go({ x: 0, z: 0, hour: 5 });
    await wait(100);
    const b = await join(land);
    assert.ok(Math.abs(b.hi.hour - 5) < 0.1);
    b.go({ x: 1, z: 0, hour: 20 });
    await wait(300);
    const now = () => a.frames.at(-1).hour;
    assert.ok(Math.abs(now() - 5) < 0.2, "someone who is not hurrying cannot move the sun");
    b.go({ x: 1, z: 0, hour: 16, state: 8 });
    await wait(300);
    assert.ok(now() > 5.2 && now() < 7.9, "nor can anyone leap ahead");
    assert.ok(Math.abs(b.frames.at(-1).hour - now()) < 0.05, "and whoever turns it hears how far it went");
    b.go({ x: 1, z: 0, hour: now() + 0.8, state: 8 });
    const before = now();
    await wait(300);
    assert.ok(Math.abs(now() - before - 0.8) < 0.2);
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
    assert.deepEqual(
      a.frames.at(-1).list.map((p) => [p.id, p.flame, p.x]),
      [[b.hi.id, 5, 10]],
    );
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
    land = `crowd ${Math.random().toString(36).slice(2, 7)}`,
    people = [],
    copies = {};
  const t0 = performance.now();
  for (let i = 0; i < n; i += 25)
    people.push(...(await Promise.all(Array.from({ length: Math.min(25, n - i) }, () => join(land)))));
  for (const p of people) copies[p.hi.copy] = (copies[p.hi.copy] ?? 0) + 1;
  console.log(`${n} joined in ${Math.round(performance.now() - t0)} ms, copies`, JSON.stringify(copies));
  // Everyone walks in circles in one valley, four times a second.
  const lags = [],
    sent = new Map();
  let bytes = 0,
    frames = 0;
  for (const p of people)
    p.ws.addEventListener("message", (e) => {
      if (typeof e.data === "string") return;
      frames++;
      bytes += e.data.byteLength;
      for (const o of unpack(e.data).list) {
        const at = sent.get(`${p.hi.copy} ${o.id}`)?.get(Math.round(o.x * 100));
        if (at) lags.push(performance.now() - at);
      }
      p.frames.length = 0;
    });
  const timers = people.map((p, i) => {
    const log = new Map();
    sent.set(`${p.hi.copy} ${p.hi.id}`, log);
    let k = 0;
    return setInterval(() => {
      const a = i + k++ * 0.02,
        x = Math.fround(Math.cos(a) * (20 + i));
      log.set(Math.round(x * 100), performance.now());
      p.go({ x, z: Math.sin(a) * (20 + i) });
    }, 250);
  });
  await wait(Number(long) * 1000);
  timers.forEach(clearInterval);
  lags.sort((a, b) => a - b);
  const pick = (q) => Math.round(lags[Math.floor(lags.length * q)]);
  console.log({
    dropped: people.filter((p) => p.closed !== null).length,
    framesEachSecond: +(frames / n / long).toFixed(1),
    kilobytesEachSecond: +(bytes / n / long / 1000).toFixed(1),
    lagMs: { middle: pick(0.5), p99: pick(0.99), worst: pick(0.99999) },
    movesSeen: lags.length,
  });
  process.exit(0);
}
await (job === "crowd" ? throng() : rules());
