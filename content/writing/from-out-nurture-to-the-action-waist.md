---
title: "From Out Nurture to the Action Waist"
kind: essay
date: "2026-11-24"
summary: "How shipping real AI products, from fighting Supabase row-level security to Convex capability wrappers to agents wired into many company systems, turned into formal research on what a service must check for itself."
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

I didn't set out to do research on authorization. I set out to ship products, and the same problem kept showing up in each one, a little harder every time. Eventually it was easier to study the problem directly than to keep patching around it. That study is what I now call [The Action Waist](ref:projects/the-action-waist).

Here is how I got there, in three stages.

## Stage one: rules that lived somewhere else

The first version of [Out Nurture](ref:projects/out-nurture) was an AI agent that texts and emails sales leads, follows up over days or weeks, and hands each conversation to a person once the lead is ready to talk. I built it on Supabase, using Postgres row-level security (RLS) to keep each customer's data separate.

The goal was simple: one customer should never read or change another customer's leads. In practice, keeping that true took constant effort. The security policies lived in a database dashboard, away from the application code. Every time the schema changed, which in an early product is constantly, the policies could fall out of step without anything failing loudly. And because the browser held a database key, those policies were the *only* thing between a user and everyone else's data.

:::sidenote{label="The early lesson"}
When authorization rules live far from the code that expresses what the product is trying to do, every schema change is a quiet bet that nothing broke.
:::

## Stage two: deny by default, check in one place

For the second version I rebuilt on Convex and flipped the default. Nothing was reachable unless a function exposed it, and every public query and mutation went through one wrapper that established who was calling:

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

After that, "can this user touch this record?" took a few readable lines inside the function that touched it. The rule and the business logic sat side by side, so a schema change that broke one was visible in the other. For a **single-player** app, where each user works on their own data, checking capabilities at the backend boundary mostly just worked.

## Stage three: one agent, many systems, many people

The approach stopped being enough when I worked on an internal go-to-market AI platform connected to CRMs, call-recording tools, and outside research APIs. Now one AI workspace was pulling from several systems of record, for teams whose members had different access to each.

Two forces pulled in opposite directions:

1. **The product wants it to just work.** People expect one assistant to answer across every connected tool, without thinking about who can see what.
2. **Governance wants hard guarantees.** No data walking out the door, no writes nobody intended, and no one quietly seeing records they shouldn't, just because a teammate could.

The tempting shortcut is a single service account with broad read access. It works for a while. Then you hit the problem I now study in [Multiplayer Agent Authorization](ref:research/multiplayer-agent-authorization): once the agent mixes records from across permission lines into one context, no instruction in the prompt can take back what it might say next. You can't add the boundary afterwards; it has to be there when the data comes in.

## Why the waist matters now

Then the ground shifted again. Agents started writing the front ends and glue code themselves, faster than any team could review. The screens and scripts calling a service are no longer a few long-lived apps; they're thousands of short-lived ones that nobody reads.

That finishes the arc, and it's the whole thesis of [Free Above, Sufficient Below](ref:research/free-above-sufficient-below):

- **Above the waist**, let people and agents build whatever they want.
- **At the waist**, make the service check for itself the small set of facts that keeps its promises true, no matter what is calling it.

Every stage taught the same lesson at a larger scale: put the rule where the decision happens, and make sure that place can see everything the rule depends on.
