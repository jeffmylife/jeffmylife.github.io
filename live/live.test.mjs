// The live world's own code against storage and a Convex made up here, so that
// both can be made to fail. `check.mjs` plays the running world instead.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const bundle = await build({
  entryPoints: [fileURLToPath(new URL("./worker.ts", import.meta.url))],
  bundle: true,
  write: false,
  format: "esm",
  plugins: [
    {
      name: "cloudflare",
      setup(b) {
        b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: "workers", namespace: "stub" }));
        b.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
          contents: "export class DurableObject { constructor(ctx, env) { this.ctx = ctx; this.env = env; } }",
        }));
      },
    },
  ],
});
const url = "data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64");
const { Room, Region, Scribe, Beacon, copyOf, default: worker } = await import(url);

// Storage that outlives the object in front of it, as a real one does.
class Storage {
  rows = new Map();
  due = null;
  writes = 0;
  kv = {
    get: (k) => structuredClone(this.rows.get(k)),
    put: (k, v) => {
      this.writes++;
      this.rows.set(k, structuredClone(v));
    },
    delete: (k) => this.rows.delete(k),
    list: ({ prefix = "", limit = Infinity } = {}) =>
      [...this.rows.keys()]
        .filter((k) => k.startsWith(prefix))
        .sort()
        .slice(0, limit)
        .map((k) => [k, structuredClone(this.rows.get(k))]),
  };
  getAlarm = async () => this.due;
  setAlarm = async (at) => void (this.due = at);
}
class Namespace {
  stores = new Map();
  awake = new Map();
  constructor(Kind, env) {
    Object.assign(this, { Kind, env });
  }
  store(name) {
    if (!this.stores.has(name)) this.stores.set(name, new Storage());
    return this.stores.get(name);
  }
  getByName(name) {
    const ctx = { storage: this.store(name), getWebSockets: () => [] };
    if (!this.awake.has(name)) this.awake.set(name, new this.Kind(ctx, this.env));
    return this.awake.get(name);
  }
  sleep() {
    this.awake.clear();
  }
  // Run the alarm that is due, as if its time had come.
  async ring(name) {
    this.store(name).due = null;
    await this.getByName(name).alarm();
  }
}

let env, convex, asked;
const history = () => ({ places: { "0,0": { n: 40, first: 1000, flame: 3 } }, blooms: [], roots: [] });
const wake = (op) => ({ ...(op && { op }), t: "wake", k: "0,0", flame: 1 });
const works = (value) => async () => Response.json({ status: "success", value });
console.warn = () => {};

beforeEach(() => {
  asked = 0;
  convex = works(null);
  globalThis.fetch = (...a) => (asked++, convex(...a));
  env = { CONVEX_URL: "https://convex.invalid", CONVEX_SECRET: "x" };
  env.REGIONS = new Namespace(Region, env);
  env.SCRIBES = new Namespace(Scribe, env);
  env.ROOMS = new Namespace(Room, env);
  env.BEACONS = new Namespace(Beacon, env);
});
const region = () => env.REGIONS.getByName("land@0,0");
const kept = () => env.REGIONS.store("land@0,0").rows;
const scribe = () => env.SCRIBES.getByName("scribe 0");

test("looking at an untouched square stores nothing, and asks Convex once", async () => {
  for (let k = 0; k < 5; k++) {
    assert.deepEqual(await region().read("land", "0,0"), { places: {}, blooms: [], roots: [] });
    env.REGIONS.sleep();
  }
  assert.equal(kept().size, 0);
  assert.equal(env.REGIONS.store("land@0,0").writes, 0);
  assert.equal(asked, 1);
  assert.equal(await region().add("land", "0,0", [wake("a")]), true);
  assert.equal(kept().get("traces").places["0,0"].n, 1);
});

test("a silent Convex never wipes what it holds", async () => {
  const silent = {
    "a network failure": async () => {
      throw Error("gone");
    },
    "a server error": async () => Response.json({ status: "error", errorMessage: "no" }, { status: 500 }),
    "an error inside a good answer": async () => Response.json({ status: "error", errorMessage: "no" }),
    nonsense: works({ places: 4 }),
    "no value at all": async () => Response.json({ status: "success" }),
  };
  for (const [why, answer] of Object.entries(silent)) {
    convex = answer;
    assert.deepEqual(await scribe().recall("land", "0,0"), { status: "unavailable" }, why);
    assert.deepEqual((await region().read("land", "0,0")).places, {}, why);
    assert.equal(await region().add("land", "0,0", [wake("a")]), false, why);
    assert.equal(kept().size, 0, why);
    assert.equal(env.REGIONS.store("land@0,0").due, null, why);
  }
  convex = works(history());
  assert.equal((await region().read("land", "0,0")).places["0,0"].n, 40, "the next look finds it");
  assert.equal(await region().add("land", "0,0", [wake("a")]), true);
  assert.deepEqual(kept().get("traces").places["0,0"], { n: 41, first: 1000, flame: 3 });
});

test("without an address, or past the day's calls, nobody claims a square is empty", async () => {
  env.CONVEX_URL = undefined;
  assert.deepEqual(await scribe().recall("land", "0,0"), { status: "unavailable" });
  env.CONVEX_URL = "https://convex.invalid";
  env.SCRIBES.store("scribe 0").kv.put("asked", { today: Math.floor(Date.now() / 86_400_000), n: 2000 });
  assert.deepEqual(await scribe().recall("land", "0,0"), { status: "unavailable" });
  assert.equal(asked, 0);
});

test("a page on its way to Convex is found before Convex is asked", async () => {
  assert.deepEqual(await scribe().recall("land", "0,0"), { status: "absent" });
  await scribe().record({ land: "land", region: "0,0", traces: history() });
  assert.deepEqual(await scribe().recall("land", "0,0"), { status: "found", traces: history() });
  assert.equal(asked, 1);
});

test("a deed told twice counts once, even after sleeping, and one without a name as before", async () => {
  const count = () => kept().get("traces").places["0,0"].n;
  await region().add("land", "0,0", [wake("a"), wake("a"), wake("b")]);
  assert.equal(count(), 2);
  env.REGIONS.sleep();
  await region().add("land", "0,0", [wake("a"), wake("b")]);
  assert.equal(count(), 2);
  await region().add("land", "0,0", [wake(), wake()]);
  assert.equal(count(), 4);
  for (let k = 0; k < 400; k++) await region().add("land", "0,0", [wake(`more ${k}`)]);
  assert.equal(kept().get("done").length, 256);
  assert.equal(count(), 404);
  // Convex only accepts the fields it knows.
  assert.deepEqual(Object.keys(kept().get("traces")).sort(), ["blooms", "places", "roots"]);
});

const room = () => env.ROOMS.getByName("land#v2#na#0");
const waiting = () => [...env.ROOMS.store("land#v2#na#0").rows.keys()].filter((k) => k.startsWith("left "));
async function leave(n) {
  room().settle("land", 0);
  for (let k = 0; k < n; k++) await room().hold("0,0", wake(), Date.now());
}

test("what is left behind is stored before the room may sleep, and handed on after", async () => {
  await leave(3);
  assert.equal(waiting().length, 3);
  assert.equal(room().timer, null, "nothing holds the room awake");
  const wait = env.ROOMS.store("land#v2#na#0").due - Date.now();
  assert.ok(wait > 1500 && wait <= 2000, `${wait}`);
  env.ROOMS.sleep();
  await env.ROOMS.ring("land#v2#na#0");
  assert.equal(kept().get("traces").places["0,0"].n, 3);
  assert.equal(waiting().length, 0);
  assert.equal(env.ROOMS.store("land#v2#na#0").due, null);
});

test("what a region cannot take yet waits, is still seen, and is not lost", async () => {
  convex = async () => {
    throw Error("gone");
  };
  await leave(2);
  await env.ROOMS.ring("land#v2#na#0");
  assert.equal(waiting().length, 2);
  assert.ok(env.ROOMS.store("land#v2#na#0").due - Date.now() > 4 * 60_000, "and it is not asked again at once");
  env.ROOMS.sleep();
  room();
  assert.equal((await room().region("0,0", Date.now())).places["0,0"].n, 2);
  convex = works(history());
  await env.ROOMS.ring("land#v2#na#0");
  assert.equal(kept().get("traces").places["0,0"].n, 42);
  assert.equal(waiting().length, 0);
});

test("an answer lost on the way back does not count anything twice", async () => {
  await leave(250);
  const real = region(),
    add = real.add.bind(real);
  real.add = async (...a) => {
    await add(...a);
    throw Error("lost");
  };
  await env.ROOMS.ring("land#v2#na#0");
  assert.equal(waiting().length, 250);
  delete real.add;
  for (let k = 0; k < 4 && waiting().length; k++) await env.ROOMS.ring("land#v2#na#0");
  assert.equal(waiting().length, 0);
  assert.equal(kept().get("traces").places["0,0"].n, 250);
});

test("waking from sleep never invents an unplaced traveller at the origin, and slots never collide", async () => {
  const ghostSocket = {
    attachment: {
      slot: 7,
      flame: 2,
      placed: false,
      knot: { slot: 7, age: 0, x: 0, z: 0, speed: 0, heading: 0, yaw: 0, turn: 0, state: 0, onGround: true, y: null },
      knotTime: 0,
      heard: Date.now(),
      land: "land",
      copy: 0,
      sky: { t0: 0, hour0: 0, set: false, at: 0 },
    },
    deserializeAttachment() {
      return this.attachment;
    },
    serializeAttachment(v) {
      this.attachment = v;
    },
    send() {},
    close() {},
  };
  const r = new Room({ storage: new Storage(), getWebSockets: () => [ghostSocket] }, env);
  assert.equal(r.players.size, 1);
  assert.equal(r.grid.size, 0, "unplaced traveller is not placed in spatial grid");
  assert.equal(r.slots[7]?.slot, 7);
  // Allocate slots across wraparound without ever returning the occupied slot 7.
  for (let i = 0; i < 1200; i++) {
    const s = r.allocSlot();
    assert.notEqual(s, 7);
    assert.ok(s >= 0 && s < 1024);
  }
});

// ---- the door

let shelf, opened, full;
function door() {
  shelf = new Map();
  opened = [];
  full = () => false;
  globalThis.caches = {
    default: {
      match: async (k) => shelf.get(k)?.clone(),
      put: async (k, v) => void shelf.set(k, v),
    },
  };
  env.DOOR = { limit: async () => ({ success: true }) };
  env.ROOMS = {
    getByName: (name) => ({
      fetch: async (r) => {
        opened.push(name);
        const how = full(name);
        if (how === "broken") throw Error("overloaded");
        return new Response(new URL(r.url).searchParams.get("copy"), { status: how ? 503 : 200 });
      },
    }),
  };
}
async function knock(land, continent, friend, version = 2) {
  const q = new URLSearchParams({
      v: String(version),
      land,
      flame: 0,
      ...(friend !== undefined && { with: friend }),
    }),
    // Upgrade and Origin are names a page may not set, but Cloudflare does.
    headers = new Headers({ Upgrade: "websocket", Origin: "http://localhost:3000" }),
    request = new Request(`http://localhost:8787/emberwold/live?${q}`, { headers });
  if (continent) Object.defineProperty(request, "cf", { value: { continent } });
  const after = [],
    answer = await worker.fetch(request, env, { waitUntil: (p) => after.push(p) });
  await Promise.all(after);
  return { status: answer.status, copy: await answer.text(), room: opened.at(-1) };
}

test("each part of the world has its own rooms, and a friend finds yours from any of them", async () => {
  door();
  for (const [from, part] of [
    [undefined, "na"],
    ["NA", "na"],
    ["SA", "na"],
    ["EU", "eu"],
    ["AF", "eu"],
    ["AS", "apac"],
    ["OC", "apac"],
    ["AN", "na"],
  ])
    assert.equal((await knock("mere", from)).room, `mere#v2#${part}#0`);
  for (const from of ["NA", "EU", "AS"]) {
    full = (name) => !/#(3|4|5|6)$/.test(name);
    const mine = await knock(`busy ${from}`, from);
    assert.equal(mine.status, 200);
    for (const friend of ["NA", "EU", "AS", undefined])
      assert.equal((await knock(`busy ${from}`, friend, mine.copy)).room, mine.room);
  }
  full = () => false;
  assert.deepEqual(copyOf(0), { geo: 0, copy: 0 });
  for (const wrong of ["-1", "3", "1.5", "x", "99999999999"])
    assert.equal((await knock("mere", "EU", wrong)).room, "mere#v2#eu#0");
  assert.equal((await knock("mere", "NA", undefined, 1)).status, 426);
});

test("a room in trouble turns nobody away, and other doors learn where there is room", async () => {
  door();
  full = (name) => (/#0$/.test(name) ? "broken" : /#(1|2)$/.test(name));
  assert.equal((await knock("fair", "EU")).status, 200);
  assert.ok(opened.length >= 4);
  assert.deepEqual([...shelf.keys()], ["https://emberwold.invalid/ring/eu%3Afair"]);
  assert.equal(shelf.values().next().value.headers.get("Cache-Control"), "max-age=5");
  // Another door, which has never heard of this land.
  opened = [];
  const other = await import(url + "#other");
  worker.fetch = other.default.fetch;
  await knock("fair", "EU");
  assert.equal(opened.length, 1);
  full = () => "broken";
  assert.equal((await knock("fair", "NA")).status, 503);
});

test("Beacon merges crowd cells across copies and drops departed copies", async () => {
  const b = env.BEACONS.getByName("hollowmere");
  const r1 = await b.report(0, 80, [
    [1, 2, 50, 1],
    [3, 4, 30, 2],
  ]);
  assert.equal(r1.landPeople, 80);
  assert.equal(r1.copies, 1);
  const r2 = await b.report(8, 120, [
    [1, 2, 70, 3], // same cell, different flame -> mixed gold (6)
    [5, 6, 50, 4],
  ]);
  assert.equal(r2.landPeople, 200);
  assert.equal(r2.copies, 2);
  const byKey = new Map(r2.cells.map(([x, z, n, f]) => [`${x},${z}`, { n, f }]));
  assert.deepEqual(byKey.get("1,2"), { n: 120, f: 6 });
  assert.deepEqual(byKey.get("3,4"), { n: 30, f: 2 });
  assert.deepEqual(byKey.get("5,6"), { n: 50, f: 4 });
  const r3 = await b.report(8, 0, []);
  assert.equal(r3.landPeople, 80);
  assert.equal(r3.copies, 1);
});

test("Region echoes stay strictly in SQLite, never call Convex, and cap at 8 trails", async () => {
  const makeTrail = (flame, x0) => ({
    flame,
    knots: Array.from({ length: 5 }, (_, i) => ({
      dt: 1500,
      k: {
        slot: 0,
        age: 0,
        x: x0 + i * 5,
        z: 0,
        speed: 3.5,
        heading: 0,
        yaw: 0,
        turn: 0,
        state: 0,
        onGround: true,
        y: null,
      },
    })),
  });
  assert.deepEqual(await region().readEchoes(), []);
  assert.equal(env.REGIONS.store("land@0,0").writes, 0);
  for (let i = 0; i < 12; i++) await region().recordEcho(makeTrail(i % 6, i * 10));
  const saved = await region().readEchoes();
  assert.equal(saved.length, 8);
  assert.equal(saved[0].knots[0].k.x, 40);
  assert.equal(asked, 0, "echoes never touch Convex");
  assert.equal(env.REGIONS.store("land@0,0").due, null, "echoes never arm the Convex scribe alarm");
});

test("optional R2 snapshot binding publishes verifiable binary snapshots on alarm", async () => {
  const bucket = new Map();
  env.SNAPSHOTS = {
    put: async (k, v) => void bucket.set(k, v),
    get: async (k) => (bucket.has(k) ? { body: bucket.get(k) } : null),
  };
  await region().add("land", "0,0", [wake("snap-1")]);
  await env.REGIONS.ring("land@0,0");
  const raw = bucket.get("world/v2/land/0,0.bin");
  assert.ok(raw instanceof Uint8Array && raw.byteLength > 18);
  const req = new Request("http://localhost:8787/emberwold/live/snapshot?land=land&r=0,0");
  const res = await worker.fetch(req, env, { waitUntil: () => {} });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Content-Type"), "application/octet-stream");
  assert.match(res.headers.get("Cache-Control") ?? "", /max-age=30/);
});

test("cross-device R2 profile sync validates origin & key, round-trips saves, and never touches Convex", async () => {
  door();
  const bucket = new Map();
  env.SNAPSHOTS = {
    put: async (k, v) => void bucket.set(k, v),
    get: async (k) => (bucket.has(k) ? { body: bucket.get(k) } : null),
  };
  const ctx = { waitUntil: () => {} };
  // Foreign origin blocked
  const badOrigin = await worker.fetch(
    new Request("https://jeffreylemoine.com/emberwold/live/profile", {
      method: "GET",
      headers: { Origin: "https://evil.example", "X-Traveller-Key": "EMBER-ABCD-2345" },
    }),
    env,
    ctx,
  );
  assert.equal(badOrigin.status, 403);
  // Malformed key rejected
  const badKey = await worker.fetch(
    new Request("https://jeffreylemoine.com/emberwold/live/profile", {
      method: "GET",
      headers: { Origin: "https://jeffreylemoine.com", "X-Traveller-Key": "bad" },
    }),
    env,
    ctx,
  );
  assert.equal(badKey.status, 400);
  // Preflight OPTIONS allowed for localhost dev
  const pre = await worker.fetch(
    new Request("http://localhost:8787/emberwold/live/profile", {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:3000" },
    }),
    env,
    ctx,
  );
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("Access-Control-Allow-Origin"), "http://localhost:3000");
  // Unknown key returns 404
  const miss = await worker.fetch(
    new Request("https://jeffreylemoine.com/emberwold/live/profile", {
      method: "GET",
      headers: { "Sec-Fetch-Site": "same-origin", "X-Traveller-Key": "EMBER-ABCD-2345" },
    }),
    env,
    ctx,
  );
  assert.equal(miss.status, 404);
  // PUT stores profile in R2 under SHA-256 key (not raw key)
  const payload = {
    look: { flame: 2, cloak: 3, helm: 2, shiba: 1 },
    worlds: { hollowmere: { x: 1, y: 2, z: 3, yaw: 0, time: 12, woken: ["0,0"], blooms: [], roots: [], trail: [], played: 42 } },
    updatedAt: Date.now(),
  };
  const putRes = await worker.fetch(
    new Request("https://jeffreylemoine.com/emberwold/live/profile", {
      method: "PUT",
      headers: {
        Origin: "https://jeffreylemoine.com",
        "Content-Type": "application/json",
        "X-Traveller-Key": "EMBER-ABCD-2345",
      },
      body: JSON.stringify(payload),
    }),
    env,
    ctx,
  );
  assert.equal(putRes.status, 200);
  const storedKey = [...bucket.keys()][0];
  assert.ok(storedKey.startsWith("profiles/v1/") && !storedKey.includes("EMBER-ABCD-2345"));
  // GET retrieves exact saved profile with no-store
  const getRes = await worker.fetch(
    new Request("https://jeffreylemoine.com/emberwold/live/profile", {
      method: "GET",
      headers: { "Sec-Fetch-Site": "same-origin", "X-Traveller-Key": "EMBER-ABCD-2345" },
    }),
    env,
    ctx,
  );
  assert.equal(getRes.status, 200);
  assert.equal(getRes.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await getRes.json(), payload);
  assert.equal(asked, 0, "profile sync never touches Convex");
});

test("anonymous proximity whispers omit sender identity and stay within 30 m without touching storage", async () => {
  const makeSock = (slot, x, z) => {
    const sent = [];
    return {
      sent,
      attachment: {
        slot,
        flame: 0,
        look: 0,
        placed: true,
        knot: { slot, age: 0, x, z, speed: 0, heading: 0, yaw: 0, turn: 0, state: 0, onGround: true, y: null },
        knotTime: Date.now(),
        heard: Date.now(),
        land: "land",
        copy: 0,
        sky: { t0: 0, hour0: 0, set: false, at: 0 },
      },
      deserializeAttachment() {
        return this.attachment;
      },
      serializeAttachment(v) {
        this.attachment = v;
      },
      send(msg) {
        sent.push(msg);
      },
      close() {},
    };
  };
  const speaker = makeSock(1, 0, 0),
    near = makeSock(2, 12, 0),
    far = makeSock(3, 80, 0);
  const store = new Storage();
  const r = new Room({ storage: store, getWebSockets: () => [speaker, near, far] }, env);
  await r.act(speaker, r.players.get(speaker), JSON.stringify({ t: "say", text: "  hello from the mist\n" }), Date.now());
  assert.equal(near.sent.length, 1);
  const heard = JSON.parse(near.sent[0]);
  assert.deepEqual(heard, { t: "say", text: "hello from the mist" });
  assert.equal("slot" in heard, false, "whisper carries zero sender identity");
  assert.equal(far.sent.length, 0, "far traveller does not hear whisper");
  assert.equal(store.writes, 0, "whispers are never persisted");
});
