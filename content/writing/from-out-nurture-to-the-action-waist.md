---
title: "From Out Nurture to the Action Waist"
kind: essay
date: "2026-11-24"
summary: "How building real AI applications — from Supabase RLS friction to Convex capability wrappers to multi-integration enterprise agents — led directly to formal research on interface boundaries."
topics:
  - startups
  - authorization
  - agents
  - ai-engineering
featured: true
draft: false
related:
  - projects/out-nurture
  - research/free-above-sufficient-below
  - research/multiplayer-agent-authorization
---

Most formal security ideas look abstract until you collide with them while shipping actual products. The line of research I now call [The Action Waist](ref:projects/the-action-waist) didn't start in a textbook — it started from three very concrete engineering stages.

## Out Nurture v0: fighting row-level security out of band

When I built the first version of [Out Nurture](ref:projects/out-nurture) — a conversational AI agent that engages leads over text and hands them off once they're ready — I used Postgres with Row-Level Security (RLS) in Supabase.

The conceptual goal was simple: one tenant should never read or mutate another tenant's leads. The operational reality was constant friction. Policies lived in a dashboard separate from application code, drifted silently out of sync during schema iterations, and forced browser-exposed keys to act as the trust boundary.

:::sidenote{label="The early lesson"}
When authorization rules live far from the functions that express business intent, every schema change becomes a silent correctness gamble.
:::

## Out Nurture v1: default-deny capability wrappers

Rebuilding on Convex inverted the default. Instead of exposing tables and bolting policies onto the side, data was hidden by default. Every public query and mutation passed through a single wrapped builder:

```ts
export const authMutation = customMutation(mutation, {
  args: {},
  input: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Unauthenticated");
    return { ctx: { ...ctx, userId: identity.subject }, args: {} };
  },
});
```

Mapping authenticated identity to owned records became a few clear lines per function. For a **single-player** app, capability-style authorization at the backend boundary mostly just worked.

## Multi-integration enterprise AI: where simple boundaries crack

The real inflection point arrived when building an internal GTM AI platform wired into CRMs, call intelligence, and external research APIs. The moment an AI workspace connects multiple systems of record across teams with uneven seat access, two hard tensions surface simultaneously:

1. **Product gravity pulls toward "just make it work"** — giving every user seamless answers across every connected tool.
2. **Governance gravity demands hard guarantees** — preventing data exfiltration, unintended writes, and silent privilege escalation across users who should not see the same records.

Service-level read tokens work briefly as a shortcut, then immediately expose the exact structural problem we study in [Multiplayer Agent Authorization](ref:research/multiplayer-agent-authorization): once an agent blends records across permission boundaries into a shared context, bolt-on prompt rules cannot undo disclosure.

## Why the narrow waist matters now

Today, agents write disposable frontends and glue code faster than any team can review them. That completes the arc:

- **Above the waist**, let humans and agents build freely.
- **At the waist**, enforce the minimal set of observations and authorization invariants that make your promises hold regardless of what sits above it — the core thesis of [Free Above, Sufficient Below](ref:research/free-above-sufficient-below).
