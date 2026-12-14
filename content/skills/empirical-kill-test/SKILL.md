---
name: empirical-kill-test
title: "Empirical Kill-Test Design"
description: "Before you build a system or write a paper around a claim, design one small public-benchmark experiment that could prove it wrong, and write down in advance what result would kill it."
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

Use this before you spend weeks on a manuscript, a framework, or an architectural claim. The goal is to try hard to **prove the claim wrong** on public data, and to end with a clear verdict: pass, partial, unproved, or kill.

## Procedure

1. **State the claim as one testable sentence.** "Improves safety" is not testable. Name a number you can measure: how often a verdict flips, how many requests stay unresolved, how often a valid request is wrongly denied, or how many defects are caught.
2. **Pick a public target.** Use open benchmarks (for example AgentDojo or tau-bench), public schemas, SQLite workloads, or synthetic adversarial suites, so you can publish the results without exposing anything private.
3. **Write down the kill criterion before running any code.** State the exact threshold at which you will drop, narrow, or demote the claim. Don't move it after you see the numbers.
4. **Audit the harness before trusting the result.** Look for hardcoded constants, test pairs that could go either way, and weak baselines that make anything look good.
5. **Record a blunt verdict (`PASS`, `PARTIAL`, `UNPROVED`, `KILL`)** with exact counts and every caveat.

## Output schema

```markdown
| Test | Public target | Measurement | Kill criterion | Verdict |
| --- | --- | --- | --- | --- |
| K-N | Benchmark / script | Metric | Threshold to drop claim | PASS / PARTIAL / UNPROVED / KILL |
```
