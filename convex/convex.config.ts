import { defineApp } from "convex/server";
import { v } from "convex/values";

export default defineApp({ env: { SCRIBE_SECRET: v.string() } });
