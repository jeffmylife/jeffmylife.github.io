---
title: "Personal Research OS & Knowledge Base"
kind: project
role: "Architect"
period: "2025 — Ongoing"
status: ongoing
summary: "A local-first, agent-assisted research pipeline turning raw reading, experiments, and notes into a structured wiki, verified manuscripts, and sanitized public publications."
topics:
  - knowledge-base
  - skills
  - agents
  - systems
highlights:
  - "Separates private raw ingestion from a curated Markdown wiki, LaTeX manuscripts, and empirical lab scripts."
  - "Uses explicit reusable Agent Skills for literature sweeps, claim falsification, and citation hygiene."
  - "Enforces a strict one-way sanitized export boundary before anything reaches this public site."
featured: false
order: 3
draft: false
related:
  - skills/research-literature-sweep
  - skills/empirical-kill-test
  - skills/sanitized-public-export
---

## Architecture of the loop

Rather than treating AI as a stateless chat window, my research workflow runs over a local-first Git repository organized into four distinct layers:

1. **Private archive & ingestion:** Raw reading notes, papers, and transcripts kept strictly private and offline from public builds.
2. **Synthesized wiki:** Concept pages with explicit cross-links, literature reviews, and open questions maintained collaboratively with coding agents.
3. **Empirical lab & manuscripts:** Python/SQLite/Lean verification scripts alongside LaTeX papers and interactive HTML explainers.
4. **One-way public publishing:** Only explicitly approved, sanitized artifacts cross into `jeffreylemoine.com` via pull requests and deterministic validation gates (see [Sanitized Public Export](ref:skills/sanitized-public-export)).

All public, reusable workflows from this system live in the [Skills](/skills) catalog.
