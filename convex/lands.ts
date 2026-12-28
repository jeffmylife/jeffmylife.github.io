import { v } from "convex/values";
import { env, mutation, query } from "./_generated/server";
import { traces } from "./schema";

// The lasting record of Emberwold. Players never call this. Only the scribe
// in live/scribe.ts does, once a minute at most, however many are playing.
function onlyScribe(secret: string) {
  if (!secret || secret !== env.SCRIBE_SECRET) throw new Error("Not the scribe");
}
const page = { land: v.string(), region: v.string() };

export const save = mutation({
  args: { secret: v.string(), pages: v.array(v.object({ ...page, traces })) },
  returns: v.null(),
  handler: async ({ db }, { secret, pages }) => {
    onlyScribe(secret);
    for (const p of pages) {
      const known = await db
        .query("regions")
        .withIndex("by_place", (q) => q.eq("land", p.land).eq("region", p.region))
        .unique();
      if (known) await db.replace("regions", known._id, p);
      else await db.insert("regions", p);
    }
    return null;
  },
});

export const recall = query({
  args: { secret: v.string(), ...page },
  returns: v.union(traces, v.null()),
  handler: async ({ db }, { secret, land, region }) => {
    onlyScribe(secret);
    const known = await db
      .query("regions")
      .withIndex("by_place", (q) => q.eq("land", land).eq("region", region))
      .unique();
    return known?.traces ?? null;
  },
});
