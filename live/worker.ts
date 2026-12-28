import { hashName } from "../src/experiences/emberwold/noise";
import { clean, flames } from "../src/experiences/emberwold/wire";
import type { Room } from "./room";
import type { Region } from "./region";
import type { Scribe } from "./scribe";

export { Room } from "./room";
export { Region } from "./region";
export { Scribe } from "./scribe";

export interface Bindings {
  DOOR: RateLimit;
  ROOMS: DurableObjectNamespace<Room>;
  REGIONS: DurableObjectNamespace<Region>;
  SCRIBES: DurableObjectNamespace<Scribe>;
  // Without these two the land is still kept here, and written down later.
  CONVEX_URL?: string;
  CONVEX_SECRET?: string;
}

const home = /^https:\/\/(www\.)?jeffreylemoine\.com$|^http:\/\/(localhost|127\.0\.0\.1):\d+$/;

// A busy land has many copies, a hundred travellers in each. Nothing keeps a
// list of them, because a list would be one place everybody has to ask. They
// fill in rings instead: copy 0, then 1 and 2, then 3 to 6, and so on, twice
// as many each time. Each door remembers for a moment which ring had room.
const rings = 20;
const lately = new Map<string, { ring: number; until: number }>();

async function admit(request: Request, env: Bindings, land: string, wanted: number) {
  const enter = (copy: number, guest: boolean) => {
    const url = new URL(request.url);
    url.searchParams.set("land", land);
    url.searchParams.set("copy", String(copy));
    url.searchParams.set("guest", guest ? "1" : "");
    return env.ROOMS.getByName(`${land}#${copy}`).fetch(new Request(url, request));
  };
  // Somebody who follows an invitation goes where their friend is.
  if (wanted >= 0) {
    const answer = await enter(wanted, true);
    if (answer.status !== 503) return answer;
  }
  const now = Date.now(),
    known = lately.get(land),
    fresh = !!known && known.until > now;
  let ring = fresh ? known.ring : 0;
  for (let tries = 0; ring < rings; ring++) {
    const size = 2 ** ring;
    for (let k = 0; k < Math.min(2, size); k++, tries++) {
      const answer = await enter(size - 1 + Math.floor(Math.random() * size), false);
      if (answer.status !== 503) {
        if (ring && !fresh) lately.set(land, { ring, until: now + 20_000 });
        if (lately.size > 500) lately.delete(lately.keys().next().value!);
        return answer;
      }
    }
    if (tries > 24) break;
  }
  return new Response("Every copy of this land is full", { status: 503 });
}

export default {
  async fetch(request, env) {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket")
      return new Response("Emberwold", { status: 426, headers: { Upgrade: "websocket" } });
    if (!home.test(request.headers.get("Origin") ?? ""))
      return new Response("Not from here", { status: 403 });
    const who = request.headers.get("CF-Connecting-IP") ?? "local";
    if (!(await env.DOOR.limit({ key: who })).success) return new Response("Too often", { status: 429 });
    const asked = new URL(request.url).searchParams,
      wanted = Number(asked.get("with") ?? -1),
      flame = Number(asked.get("flame"));
    if (!Number.isInteger(flame) || flame < 0 || flame >= flames.length)
      return new Response("No such flame", { status: 400 });
    const land = clean(asked.get("land") ?? "").toLowerCase();
    return admit(request, env, land, Number.isInteger(wanted) && wanted < 2 ** rings ? wanted : -1);
  },
} satisfies ExportedHandler<Bindings>;

// Only one scribe is needed until a single Convex call can no longer carry a
// minute of changes. Raising this number is all it takes to go further.
const scribes = 1;
export const scribeFor = (env: Bindings, land: string, region: string) =>
  env.SCRIBES.getByName(`scribe ${hashName(land + region) % scribes}`);
