---
title: "Multiplayer Agent Authorization"
subtitle: "Revocable disclosure, label lattices, and the Filter's Dilemma"
kind: paper
status: in-progress
date: "2026-12-08"
authors:
  - Jeffrey Lemoine
summary: "Why access control for shared agent workspaces breaks under copyable context, and how free distributive lattices and incremental revocation close the gap."
abstract: "Single-player agents mostly need capability boundaries around irreversible external actions. Multiplayer agents — operating across shared workspaces, CRMs, and team memory — face a second irreversible boundary: disclosure to a human viewer. Once sensitive context enters a prompt or derived artifact, naive filtering either leaks data through side channels or blinds the agent. We analyze the Filter's Dilemma, formalize exact Galois adjoints over label lattices for governed two-tier storage, and examine declassification UX under revocation."
topics:
  - agents
  - authorization
  - formal-methods
  - systems
featured: false
draft: false
bibtex: |
  @misc{lemoine2026multiplayer,
    title   = {Multiplayer Agent Authorization: Revocable Disclosure and Label Lattices},
    author  = {Lemoine, Jeffrey},
    year    = {2026},
    note    = {Working paper, jeffreylemoine.com/research/multiplayer-agent-authorization}
  }
related:
  - research/free-above-sufficient-below
  - projects/the-action-waist
  - writing/from-out-nurture-to-the-action-waist
---

## The second irreversible boundary

In [Free Above, Sufficient Below](ref:research/free-above-sufficient-below), the irreversible boundary is an **external commit**: a refund sent, a record mutated, or an email delivered. In multiplayer software — where multiple people share an AI workspace backed by systems of record — a second boundary becomes equally hard to undo: **disclosure to a human viewer**.

:::definition{title="The Filter's Dilemma"}
When an agent aggregates records spanning different viewers' permissions, filtering *before* reasoning blinds synthesis on shared context, while filtering *after* reasoning fails to prevent subtle inference leaks, denial channels, and persistence taint-laundering.
:::

## Core architecture under investigation

This working paper develops four interacting pieces:

1. **Label propagation via Free Distributive Lattices:** Tracking provenance across derived views and summaries with exact Galois adjoints $(\mathrm{Auth}_t \dashv \mathrm{MaxLabel}_t)$ rather than brittle ad-hoc redaction regexes.
2. **Revocation as incremental view maintenance:** Treating permission changes as stream updates over cached derived state rather than stale snapshots.
3. **Robust declassification UX:** Separating silent denial from explicit, auditable elevation when a viewer asks a question that crosses a permission boundary.
4. **Governed two-tier storage:** Separating canonical records from agent-generated scratchpads and memory so persistence cannot launder taint labels.

:::sidenote{label="Status"}
Working manuscript in active revision alongside the empirical lab curriculum in [The Action Waist](ref:projects/the-action-waist). Public PDF and benchmark code will be linked here once the draft locks.
:::
