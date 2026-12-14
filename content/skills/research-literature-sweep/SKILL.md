---
name: research-literature-sweep
title: "Anti-Scooping Literature Sweep"
description: "Before you lock a paper's claims or terminology, search adjacent fields for prior work that already proves your result under another name, and record what you found."
category: research
version: "1.0.0"
updated: "2026-12-13"
tags:
  - research
  - knowledge-base
  - skills
featured: true
draft: false
---

## When to use

Use this when you have a promising thesis, theorem, or systems mechanism and need to know whether it is new, already known under different terminology, or partly covered by a recent preprint.

## Procedure

1. **Restate the claim without your own vocabulary.** Drop project-specific names and metaphors. Rewrite the core claim in three neighboring fields' terms, for example databases, programming languages and security, and distributed systems.
2. **Search three bands:**
   - **Foundations:** classic results, roughly 1975–2015.
   - **Recent work:** the last 18 months of arXiv preprints, workshops, and ACM/IEEE security and systems venues.
   - **Production systems and RFCs:** deployed systems that solved the problem in practice without publishing a paper.
3. **Classify each close hit:**
   - **Direct precursor:** proves the same result under another name. Cite it and re-scope your claim now.
   - **Partial overlap:** solves a narrower special case. Write down exactly where your result goes further.
   - **Counterexample or negative result:** forces you to narrow or kill the claim.
4. **Save a dated record of the sweep.** List the exact queries, paper identifiers (arXiv ID or DOI), and every re-scoping decision, so later sessions don't reopen questions you already settled.

## Guardrails

- Never cite from memory. Check every title, author list, and identifier against the primary source.
- A painful counterexample found early is worth more than a fragile framing defended late.
