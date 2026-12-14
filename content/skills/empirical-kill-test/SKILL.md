---
name: empirical-kill-test
title: "Empirical Kill-Test Design"
description: "Design a small, falsifiable public-benchmark experiment with an explicit kill criterion before building a larger system or paper around an architectural claim."
category: research
version: "1.0.0"
updated: "2026-12-13"
tags:
  - formal-methods
  - systems
  - skills
featured: true
draft: false
---

## When to use

Use this skill before investing weeks into a manuscript, framework, or architectural claim. Its job is to try hard to **falsify** your thesis on public benchmarks with clear pass/partial/kill verdicts.

## Procedure

1. **State the claim in one testable sentence.** Avoid vague claims like "improves safety" — specify a measurable rate (verdict flip rate, unresolved request count, false-deny rate, or defect detection rate).
2. **Choose a public target.** Use reproducible public schemas, open benchmarks (e.g., AgentDojo, tau-bench, SQLite workloads), or synthetic adversarial suites so results can be published without proprietary leakage.
3. **Pre-register the kill criterion before running code.** Write down the exact threshold at which you will demote, narrow, or kill the claim.
4. **Audit the harness itself.** Check for hardcoded constants, ambiguous test pairs, or baseline strawmen before trusting a headline number.
5. **Record a blunt verdict (`PASS`, `PARTIAL`, `UNPROVED`, `KILL`)** alongside exact counts and caveats.

## Output schema

```markdown
| Test | Public target | Measurement | Kill criterion | Verdict |
| --- | --- | --- | --- | --- |
| K-N | Benchmark / script | Metric | Threshold to drop claim | PASS / PARTIAL / KILL |
```
