import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// What has been found and grown in one square of one land.
export const traces = v.object({
  // By place: how many have woken it, when the first did, and their flame.
  places: v.record(v.string(), v.object({ n: v.number(), first: v.number(), flame: v.number() })),
  blooms: v.array(v.array(v.number())),
  roots: v.array(v.array(v.number())),
});

export default defineSchema({
  regions: defineTable({ land: v.string(), region: v.string(), traces }).index("by_place", [
    "land",
    "region",
  ]),
});
