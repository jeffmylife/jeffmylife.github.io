---
title: "Multiplayer Agent Authorization"
subtitle: "Who may see what an agent knows, and how to take it back"
kind: paper
status: in-progress
date: "2026-12-08"
authors:
  - Jeffrey Lemoine
summary: "A shared team AI knows more than any one teammate is allowed to see. Filter what it reads and it stops being useful; filter what it says and data leaks. A working paper on labeling every piece of context with who may see it, and on taking access back."
abstract: "Single-player agents mostly need boundaries around irreversible external actions, such as sending money or email. Multiplayer agents, which work across shared workspaces, CRMs, and team memory, face a second irreversible boundary: disclosure to a human viewer. Once sensitive context enters a prompt or a derived artifact, naive filtering either leaks data through side channels or blinds the agent. We analyze this Filter's Dilemma, formalize exact Galois adjoints over label lattices for governed two-tier storage, and examine declassification UX under revocation."
topics:
  - agents
  - authorization
  - formal-methods
  - systems
featured: true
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

## One assistant, one team, different clearances

A sales team shares one AI assistant connected to the CRM, call recordings, and shared notes. The sales manager can see every deal's margin. A rep who started last week can't.

The new rep asks the assistant: *"Why did we lose the Acme deal?"* Suppose the deal was lost because the customer's requested discount fell below the team's margin floor. What should the assistant say?

Both obvious answers fail:

- **Hide the margins from the assistant before it thinks.** It now gives the rep a worse answer than it gives the manager, and it can't reason well about shared documents that mix facts the rep may see with facts they may not.
- **Let it think with everything, then scrub the reply.** The secret can still leak — through a paraphrase, a suspiciously careful refusal ("I can't discuss pricing on that deal"), or a summary saved to shared memory that someone else reads later.

That tension is the subject of this paper.

## A second thing you can't undo

In [Free Above, Sufficient Below](ref:research/free-above-sufficient-below), the step that can't be undone is an **external action**: a refund sent, a record changed, an email delivered. The service must check enough on its own before it commits.

When several people share an AI workspace built on systems of record, a second step becomes just as permanent: **showing something to a person.** You can reverse a database write. You can't make someone forget what they read.

:::definition{title="The Filter's Dilemma"}
When an agent combines records that different viewers are allowed to see, filtering *before* reasoning blinds it on shared context, while filtering *after* reasoning fails to stop subtle inference leaks, denial channels, and taint laundering through saved memory.
:::

## What the paper builds

The working paper develops four pieces that fit together. Each is stated in plain terms first, then in the terms the paper uses.

1. **Every piece of context carries a label saying who may see it.** When the agent combines sources into a summary or a derived view, the summary's label is computed from its inputs, not guessed. *Formally:* label propagation over free distributive lattices, with exact Galois adjoints $(\mathrm{Auth}_t \dashv \mathrm{MaxLabel}_t)$ in place of brittle ad-hoc redaction rules.
2. **Taking access away updates governed derived state.** When someone loses permission, future access is blocked and cached summaries built from what they can no longer see are updated too. *Formally:* revocation as incremental view maintenance, treating permission changes as stream updates over derived state rather than stale snapshots.
3. **Saying "no" without leaking, and saying "yes" on the record.** When a question crosses a permission boundary, the system separates a silent denial from an explicit, audited request for elevated access. *Formally:* robust declassification UX.
4. **The agent's scratchpad isn't the system of record.** Canonical records and agent-written memory live in separate governed tiers so persisted artifacts continue to carry their source labels instead of quietly dropping them. *Formally:* governed two-tier storage, preventing persistence from laundering taint labels.

:::sidenote{label="Status"}
Working manuscript in active revision, alongside the empirical lab work in [The Action Waist](ref:projects/the-action-waist). The public PDF and benchmark code will be linked here once the draft locks.
:::
