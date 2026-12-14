---
name: research-literature-sweep
title: "Anti-Scooping Literature Sweep"
description: "Run a structured prior-art and anti-scooping sweep across adjacent fields before locking a paper's claims or terminology."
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

Invoke this skill whenever you have a promising thesis, theorem, or systems mechanism and want to verify whether it is genuinely novel, already established under different terminology, or partially scooped by recent preprints.

## Procedure

1. **Decompose the claim into primitives.** Strip away your working terminology (e.g., project-specific metaphors) and rewrite the core claim in three neighboring vocabularies (e.g., databases, programming languages/security, distributed systems).
2. **Search across three bands:**
   - **Foundational literature** (classic theorems, 1975–2015)
   - **Recent workshops & preprints** (last 18 months on arXiv, ACM/IEEE security & systems venues)
   - **Production implementations & RFCs** (deployed systems that solved the problem pragmatically without publishing a paper)
3. **Classify every closest hit:**
   - **Direct precursor:** Proves the same result under another name — cite and re-scope immediately.
   - **Partial overlap:** Solves a narrower special case — document the exact separation.
   - **Counterexample / negative result:** Forces a kill or narrowing of the claim.
4. **Emit a dated sweep artifact.** Record exact search queries, paper identifiers (arXiv ID / DOI), and explicit re-scoping decisions so future sessions never re-litigate closed literature questions.

## Guardrails

- Never invent or extrapolate citations from memory; verify every title, author list, and identifier against primary sources.
- Prefer finding a painful counterexample early over defending a fragile framing.
