---
title: "Personal Research OS & Knowledge Base"
kind: project
role: "Architect"
period: "2025 — Ongoing"
status: ongoing
summary: "A local-first, agent-assisted research setup that turns raw reading, experiments, and notes into a linked wiki, checked manuscripts, and carefully cleaned public posts."
topics:
  - knowledge-base
  - skills
  - agents
  - systems
highlights:
  - "Keeps private raw material apart from a curated Markdown wiki, LaTeX manuscripts, and experiment scripts."
  - "Runs repeatable Agent Skills for literature sweeps, trying to disprove claims, and citation hygiene."
  - "Publishes only through a one-way, reviewed export, so nothing private reaches this site by accident."
featured: false
order: 3
draft: false
related:
  - skills/research-literature-sweep
  - skills/empirical-kill-test
  - skills/sanitized-public-export
---

## How it works

Most people use AI for research as a chat window that forgets everything. I run mine over a local Git repository instead, so notes, sources, and decisions build up over time. It has four layers:

1. **Private archive.** Raw reading notes, papers, and transcripts. These stay private and are never part of a public build.
2. **Wiki.** Concept pages, literature reviews, and open questions, cross-linked and maintained together with coding agents.
3. **Lab and manuscripts.** Python, SQLite, and Lean scripts that check claims, next to the LaTeX papers and interactive explainers they support.
4. **Public export.** Only pieces I explicitly approve, cleaned of private context, cross into `jeffreylemoine.com`, through a pull request and automated checks. See [Sanitized Public Export](ref:skills/sanitized-public-export).

The reusable workflows from this system are published in the [Skills](/skills) catalog.
