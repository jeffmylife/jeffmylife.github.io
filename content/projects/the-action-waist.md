---
title: "The Action Waist"
kind: project
role: "Author & Researcher"
period: "2026 — Ongoing"
status: ongoing
summary: "A research program on one question: when AI agents write software nobody reviews, what must the services underneath check for themselves? Papers, interactive audits, and public benchmark tests."
topics:
  - agents
  - authorization
  - formal-methods
  - interfaces
highlights:
  - "Covers actions that can't be undone (Paper 1), information that can't be unseen (Paper 2), and a math note on how large a local decision conflict can get."
  - "Tests architectural claims against public benchmarks, AgentDojo and tau-bench, with kill tests K1–K6 written down before the results are in."
  - "Includes interactive 3D audits in the lab, built on benchmark data."
featured: true
order: 2
draft: false
related:
  - research/free-above-sufficient-below
  - research/multiplayer-agent-authorization
  - research/fusion-obstructions
  - skills/empirical-kill-test
---

## The question

Agents can now build a checkout page, a refund dashboard, or an internal tool in minutes, use it once, and throw it away. Nobody reviews that code. **The Action Waist** is a research program and book in progress about what has to be true of the services underneath for that to be safe: *what are the smallest guarantees a service must enforce on its own, no matter what program is calling it?*

The name echoes the "narrow waist" of internet architecture: one thin layer that everything above and below has to pass through. Here, the waist is the moment a service decides whether to act.

## Three tracks

1. **Papers and notes.** [Free Above, Sufficient Below](ref:research/free-above-sufficient-below) covers actions that can't be undone, like refunds. [Multiplayer Agent Authorization](ref:research/multiplayer-agent-authorization) covers what a shared AI may show to whom. [How Large Can a Local Decision Conflict Be?](ref:research/fusion-obstructions) is a short math note that came out of the same work.
2. **Kill tests (K1–K6).** Experiments on public benchmarks, designed to *disprove* an architectural claim before it goes into a manuscript. Each one states in advance what result would kill the claim. See the [Empirical Kill-Test Design](ref:skills/empirical-kill-test) skill.
3. **Interactive explainers.** Hands-on models, starting with the 3D audits in the [lab](/lab), that let engineers see for themselves why a missing check or a naive permission filter fails.
