---
title: "Ephemeral Software Changes What You Audit"
kind: note
date: "2026-12-06"
summary: "When software is generated for an afternoon and deleted by evening, reviewing its code can no longer be what keeps you safe. The service underneath must enforce the rules itself."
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

In early 2025, Andrej Karpathy coined "vibe coding": giving in to the vibes, accepting the model's changes without reading them, and not thinking much about architecture. At the time, the argument was about quality. Was generated code *good enough* to ship?

A year later, the bigger change isn't quality. It's **lifespan**. An agent can build a custom internal dashboard, a one-off migration script, or a customer-ops view in four minutes, and someone deletes it at 5 p.m.

That breaks a habit most engineering teams quietly lean on: assuming every client that calls your backend is a long-lived codebase that an engineer reviewed before it shipped. When the callers last an afternoon, you can't review them all.

So you review what sits underneath them instead, the **narrow waist** every one of those programs has to pass through. Concretely: what does the service check for itself before it does something that can't be undone? Which facts does it compute on its own instead of trusting the caller? Which idempotency keys stop a retry from refunding twice? Which permission rules hold no matter who wrote the button?

Get those right and the code above can be as disposable as you like. [Free Above, Sufficient Below](ref:research/free-above-sufficient-below) turns that into a method you can test.
