import { hashName } from "../src/experiences/emberwold/noise";
import { clean, flames, packLook, unpackLook, wireV2 } from "../src/experiences/emberwold/wire";
import type { Room } from "./room";
import type { Region } from "./region";
import type { Scribe } from "./scribe";
import type { Beacon } from "./beacon";

export { Room } from "./room";
export { Region } from "./region";
export { Scribe } from "./scribe";
export { Beacon } from "./beacon";

export interface Bindings {
  DOOR: RateLimit;
  ROOMS: DurableObjectNamespace<Room>;
  REGIONS: DurableObjectNamespace<Region>;
  SCRIBES: DurableObjectNamespace<Scribe>;
  BEACONS: DurableObjectNamespace<Beacon>;
  // Optional R2 bucket for CDN-cached immutable binary region snapshots (Phase 5).
  SNAPSHOTS?: R2Bucket;
  // Without these two nobody can say what a square held before, so what is left
  // waits in the rooms where it happened.
  CONVEX_URL?: string;
  CONVEX_SECRET?: string;
}

const home = /^https:\/\/(www\.)?jeffreylemoine\.com$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/;
const keyPattern = /^EMBER-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const maxProfileBytes = 128 * 1024;

async function keyHash(key: string): Promise<string> {
  const bytes = new TextEncoder().encode(`emberwold-profile-v1:${key}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function allowedOrigin(request: Request): string | null {
  const origin = request.headers.get("Origin");
  if (origin) return home.test(origin) ? origin : null;
  if (request.headers.get("Sec-Fetch-Site") === "same-origin") return "";
  const referer = request.headers.get("Referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (home.test(refOrigin)) return refOrigin;
    } catch {}
  }
  return null;
}

function profileHeaders(origin: string, extra?: Record<string, string>): HeadersInit {
  return {
    "Cache-Control": "no-store",
    Vary: "Origin",
    ...(origin
      ? {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, X-Traveller-Key",
        }
      : {}),
    ...extra,
  };
}

async function handleProfile(request: Request, env: Bindings): Promise<Response> {
  const origin = allowedOrigin(request);
  if (origin === null) return new Response("Not from here", { status: 403 });
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: profileHeaders(origin) });
  if (!env.SNAPSHOTS) return new Response("Sync unavailable", { status: 503, headers: profileHeaders(origin) });
  const who = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.DOOR.limit({ key: `prof:${who}` })).success)
    return new Response("Too often", { status: 429, headers: profileHeaders(origin) });
  const rawKey = (request.headers.get("X-Traveller-Key") ?? "").trim().toUpperCase();
  if (!keyPattern.test(rawKey)) return new Response("Invalid key", { status: 400, headers: profileHeaders(origin) });
  const objectKey = `profiles/v1/${await keyHash(rawKey)}.json`;
  if (request.method === "GET") {
    const obj = await env.SNAPSHOTS.get(objectKey);
    if (!obj) return new Response(null, { status: 404, headers: profileHeaders(origin) });
    return new Response(obj.body, {
      headers: profileHeaders(origin, { "Content-Type": "application/json" }),
    });
  }
  if (request.method === "PUT") {
    const body = await request.text();
    if (body.length > maxProfileBytes)
      return new Response("Too large", { status: 413, headers: profileHeaders(origin) });
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(body) as Record<string, unknown>;
    } catch {
      return new Response("Invalid JSON", { status: 400, headers: profileHeaders(origin) });
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.worlds !== "object")
      return new Response("Invalid profile", { status: 400, headers: profileHeaders(origin) });
    await env.SNAPSHOTS.put(objectKey, body, {
      httpMetadata: { contentType: "application/json", cacheControl: "no-store" },
    });
    return Response.json({ ok: true, updatedAt: Date.now() }, { headers: profileHeaders(origin) });
  }
  return new Response("Method not allowed", { status: 405, headers: profileHeaders(origin) });
}

// A busy land has many copies, a hundred travellers in each. Nothing keeps a
// list of them, because a list would be one place everybody has to ask. They
// fill in rings instead: copy 0, then 1 and 2, then 3 to 6, and so on, twice
// as many each time. Each door remembers for a moment which ring had room, and
// tells the other doors in its city, so that a crowd does not all try copy 0.
//
// Each part of the world fills copies of its own, near to it. What travellers
// and invitations carry is one number for both, so that a friend from anywhere
// still lands in the same room.
const rings = 20;
const lately = new Map<string, { ring: number; until: number }>();
const geos = ["na", "eu", "apac"] as const;
const parts: Record<string, number> = { NA: 0, SA: 0, EU: 1, AF: 1, AS: 2, OC: 2 };
const room = 8; // for more parts later, without changing the numbers
const code = (geo: number, copy: number) => copy * room + geo;
export const copyOf = (code: number) => ({ geo: code % room, copy: Math.floor(code / room) });

const signpost = (place: string) => `https://emberwold.invalid/ring/${encodeURIComponent(place)}`;
async function pointed(place: string) {
  try {
    const ring = Number(await (await caches.default.match(signpost(place)))?.text());
    return Number.isInteger(ring) && ring > 0 && ring < rings ? ring : 0;
  } catch {
    return 0;
  }
}
const point = (place: string, ring: number) =>
  caches.default
    .put(signpost(place), new Response(String(ring), { headers: { "Cache-Control": "max-age=5" } }))
    .catch(() => {});

async function admit(
  request: Request,
  env: Bindings,
  ctx: ExecutionContext,
  land: string,
  wanted: number,
  look: number,
) {
  const enter = async (geo: number, copy: number, guest: boolean) => {
    const url = new URL(request.url);
    url.searchParams.set("land", land);
    url.searchParams.set("copy", String(code(geo, copy)));
    url.searchParams.set("guest", guest ? "1" : "");
    url.searchParams.set("look", String(look));
    try {
      const answer = await env.ROOMS.getByName(`${land}#v${wireV2}#${geos[geo]}#${copy}`).fetch(
        new Request(url, request),
      );
      return answer.status === 503 ? null : answer;
    } catch (e) {
      // One room in trouble is no reason to turn anybody away.
      console.warn("room did not answer", String(e));
      return null;
    }
  };
  // Somebody who follows an invitation goes where their friend is.
  if (wanted >= 0) {
    const friend = copyOf(wanted),
      answer = await enter(friend.geo, friend.copy, true);
    if (answer) return answer;
  }
  const geo = parts[String(request.cf?.continent)] ?? 0,
    place = `${geos[geo]}:${land}`,
    now = Date.now(),
    known = lately.get(place),
    fresh = !!known && known.until > now,
    first = fresh ? known.ring : await pointed(place);
  let ring = first;
  for (let tries = 0; ring < rings; ring++) {
    const size = 2 ** ring;
    for (let k = 0; k < Math.min(2, size); k++, tries++) {
      const answer = await enter(geo, size - 1 + Math.floor(Math.random() * size), false);
      if (!answer) continue;
      // Never made to last longer by being used, or nobody would ever look
      // again at the rings further in, where places come free.
      if (ring > first || (ring && !fresh))
        lately.set(place, { ring, until: fresh ? known.until : now + 20_000 });
      if (ring > first) ctx.waitUntil(point(place, ring));
      if (lately.size > 500) lately.delete(lately.keys().next().value!);
      return answer;
    }
    if (tries > 24) break;
  }
  return new Response("Every copy of this land is full", { status: 503 });
}

export default {
  async fetch(request, env, ctx) {
    const parsed = new URL(request.url);
    // Cross-device personal profile & saved-lands sync backed by R2 (zero Convex calls).
    if (parsed.pathname.endsWith("/profile")) return handleProfile(request, env);
    // Optional CDN-cached immutable binary region snapshot endpoint (R2 Phase 5).
    if (request.method === "GET" && parsed.pathname.endsWith("/snapshot")) {
      if (!env.SNAPSHOTS) return new Response(null, { status: 404 });
      const land = clean(parsed.searchParams.get("land") ?? "").toLowerCase(),
        r = parsed.searchParams.get("r") ?? "";
      if (!/^-?\d{1,5},-?\d{1,5}$/.test(r)) return new Response("Bad region", { status: 400 });
      const cacheKey = new Request(parsed.toString(), { method: "GET" });
      try {
        const hit = await caches.default.match(cacheKey);
        if (hit) return hit;
      } catch {}
      const obj = await env.SNAPSHOTS.get(`world/v2/${land}/${r}.bin`);
      if (!obj) return new Response(null, { status: 404, headers: { "Cache-Control": "public, max-age=15" } });
      const res = new Response(obj.body, {
        headers: {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "public, max-age=30, stale-while-revalidate=300",
        },
      });
      try {
        ctx.waitUntil(caches.default.put(cacheKey, res.clone()));
      } catch {}
      return res;
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Emberwold", { status: 426, headers: { Upgrade: "websocket" } });
    if (!home.test(request.headers.get("Origin") ?? ""))
      return new Response("Not from here", { status: 403 });
    const who = request.headers.get("CF-Connecting-IP") ?? "local";
    if (!(await env.DOOR.limit({ key: who })).success) return new Response("Too often", { status: 429 });
    const asked = new URL(request.url).searchParams,
      version = Number(asked.get("v") ?? wireV2),
      wanted = Number(asked.get("with") ?? -1),
      flame = Number(asked.get("flame")),
      rawLook = asked.get("look");
    if (version !== wireV2) return new Response("Reload to join this world", { status: 426 });
    if (!Number.isInteger(flame) || flame < 0 || flame >= flames.length)
      return new Response("No such flame", { status: 400 });
    // Normalize character look integer (if provided) so Room always gets a valid 16-bit look.
    const look = rawLook !== null ? packLook({ ...unpackLook(Number(rawLook), flame), flame }) : packLook({ flame, cloak: 0, helm: 0, shiba: 1 });
    const land = clean(asked.get("land") ?? "").toLowerCase();
    const real = Number.isInteger(wanted) && wanted >= 0 && copyOf(wanted).geo < geos.length,
      reachable = real && copyOf(wanted).copy < 2 ** rings;
    return admit(request, env, ctx, land, reachable ? wanted : -1, look);
  },
} satisfies ExportedHandler<Bindings>;

// Only one scribe is needed until a single Convex call can no longer carry a
// minute of changes. Raising this number is all it takes to go further.
const scribes = 1;
export const scribeFor = (env: Bindings, land: string, region: string) =>
  env.SCRIBES.getByName(`scribe ${hashName(land + region) % scribes}`);
