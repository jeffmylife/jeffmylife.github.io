---
title: "Out Nurture"
kind: company
role: "Co-founder & Engineer"
period: "2024 — Present"
status: active
summary: "Conversational AI and automated workflow infrastructure for outbound lead engagement, qualification, and marketing pipelines."
url: "https://outnurture.com"
topics:
  - startups
  - gtm
  - agents
  - ai-engineering
highlights:
  - "Built conversational SMS/email agents that engage cold inbound leads with context-aware follow-up and handoff."
  - "Migrated backend from Supabase RLS to Convex capability-wrapped mutations for crisp multi-tenant isolation."
  - "Directly inspired ongoing research into narrow-waist authorization for agentic workflows."
featured: true
order: 1
draft: false
related:
  - writing/from-out-nurture-to-the-action-waist
  - research/free-above-sufficient-below
---

## What Out Nurture does

[Out Nurture](https://outnurture.com) started from a simple observation working with real estate and local service teams: getting online leads is only half the problem. Cold leads require patient, personalized, diligent follow-up — the exact two traits (patience with rejection and per-lead research) that burn out human operators and fail under canned drip campaigns.

Out Nurture automates those conversations with an AI agent that responds to each lead's actual inquiry, follows up intelligently over time, and hands off warm, qualified conversations to a human once they are ready.

## Engineering lessons

Building and operating Out Nurture across two full architecture iterations taught me most of what I care about in AI systems today:

- **Default-deny backend boundaries beat bolted-on policies.** Moving from externalized RLS rules to typed, identity-wrapped Convex functions turned authorization from a source of bugs into a few readable lines per endpoint.
- **Conversation state is a workflow problem, not just a prompt problem.** Timing, idempotency, handoff triggers, and CRM synchronization matter far more in production than clever system prompts.

For the full engineering arc from Out Nurture to my formal research, see [From Out Nurture to the Action Waist](ref:writing/from-out-nurture-to-the-action-waist).
