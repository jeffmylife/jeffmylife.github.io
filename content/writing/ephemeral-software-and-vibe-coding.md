---
title: "Ephemeral Software Changes What You Audit"
kind: note
date: "2026-12-06"
summary: "When software is generated for an afternoon and discarded by evening, code review stops being the security boundary — interface design becomes it."
topics:
  - agents
  - interfaces
  - programming
featured: false
draft: false
related:
  - research/free-above-sufficient-below
  - writing/from-out-nurture-to-the-action-waist
---

In early 2025, Andrej Karpathy coined "vibe coding" — fully giving in to the vibes, accepting diffs without reading implementations or thinking about architecture. At the time, the debate focused on whether generated code was *good enough* for production.

A year later, the more interesting shift isn't code quality — it's **software lifespan**. An agent can spin up a custom internal dashboard, a migration utility, or a one-off customer ops view in four minutes and throw it away at 5 PM.

That breaks the default assumption of modern application security: that every client of your backend is a long-lived codebase reviewed by engineers before deployment. When clients are ephemeral, you cannot audit the client. You have to audit the **narrow waist** underneath it — the exact observations, idempotency keys, and authorization invariants your service requires before committing an irreversible effect.
