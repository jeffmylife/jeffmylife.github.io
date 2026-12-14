---
title: "Out Nurture"
kind: company
role: "Co-founder & Engineer"
period: "2024 — Present"
status: active
summary: "An AI agent that follows up with every sales lead by text and email, figures out who is ready to talk, and hands those conversations to a person."
url: "https://outnurture.com"
topics:
  - startups
  - gtm
  - agents
  - ai-engineering
highlights:
  - "Built SMS and email agents that answer each lead's actual question, follow up over time, and hand off when the lead is ready."
  - "Rebuilt the backend from Supabase row-level security to deny-by-default Convex functions, so each customer's data stays separate by construction."
  - "The authorization problems from building it led directly to my research on what services must check for themselves."
featured: true
order: 1
draft: false
related:
  - writing/from-out-nurture-to-the-action-waist
  - research/free-above-sufficient-below
---

## What Out Nurture does

[Out Nurture](https://outnurture.com) started from something we kept seeing with real estate and local service teams: getting online leads is only half the problem. Most leads aren't ready to buy the day they fill out a form. Turning them into customers takes patient, personal follow-up over weeks: answering the question they actually asked, checking back at the right time, and not giving up after one unanswered text.

People burn out on that work, and canned drip campaigns are easy to ignore. Out Nurture hands it to an AI agent. The agent replies to each lead's actual inquiry, follows up over time, and passes the conversation to a person on the team once the lead is warm and qualified.

## What building it taught me

Building and running Out Nurture through two full architectures taught me most of what I now believe about AI systems:

- **Deny by default beats policies bolted on the side.** Moving from RLS rules kept in a dashboard to typed Convex functions that check identity up front turned authorization from a steady source of bugs into a few readable lines per endpoint.
- **A conversation is a workflow, not a prompt.** In production, timing, retries that don't double-send, handoff triggers, and keeping the CRM in sync matter far more than a clever system prompt.

The full story, from Out Nurture to my research, is in [From Out Nurture to the Action Waist](ref:writing/from-out-nurture-to-the-action-waist).
