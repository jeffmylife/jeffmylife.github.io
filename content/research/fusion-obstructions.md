---
title: "How Large Can a Local Decision Conflict Be?"
subtitle: "A short math note, seeking references"
kind: working-note
status: seeking-feedback
date: "2026-12-13"
authors:
  - Jeffrey Lemoine
summary: "When a yes/no rule sees only part of each request, how many requests can contradict each other with no redundant one? For one class of rules the answer is finite and follows the Fibonacci numbers; for every other rule it's unbounded. Looking for prior work."
abstract: "Fix a nonconstant Boolean function $f$ of $m$ essential inputs. When rows share local observation names per coordinate, how large can a minimally unsatisfiable conflict family be? We show that the supremum $H(f)$ is finite if and only if $f$ is a unate cascade (nested canalyzing function), give an exact signed recurrence with largest finite bound $F_{m+2}$, and note an exact weight identity $H = 1 + \\min W$ within this class."
topics:
  - formal-methods
  - combinatorics
  - interfaces
featured: false
draft: false
bibtex: |
  @misc{lemoine2026conflicts,
    title   = {How Large Can a Local Decision Conflict Be?},
    author  = {Lemoine, Jeffrey},
    year    = {2026},
    month   = dec,
    note    = {Research note for comment, jeffreylemoine.com/research/fusion-obstructions}
  }
related:
  - research/free-above-sufficient-below
  - projects/the-action-waist
---

:::callout{title="Question for readers"}
Is the signed extremal formula below, or its weight identity, already known or an immediate specialization of a published result? I am seeking counterexamples and references, not asserting priority. Reach out on [X](https://x.com/jeffreylemoine) or GitHub if you recognize a precursor.
:::

## Model

Fix a nonconstant Boolean function $f$ of $m$ essential inputs. A row $(v_1, \ldots, v_m; b)$ requires

$$
f(x_{1,v_1}, \ldots, x_{m,v_m}) = b.
$$

A local observation name $v_i$ may be reused across rows, but variables in different coordinates are independent. Both output signs occur in the signature. Take finite row families of arbitrary size. A family is **critical** if it is unsatisfiable, yet becomes satisfiable after deleting any single row. Write $H(f)$ for the supremum of critical sizes.

:::sidenote{label="Notation"}
The first $m$ entries of each row are symbolic *observation names*, not assigned truth values — reuse of a name enforces equality on that coordinate.
:::

## Main claim

:::claim{id="claim-unate" title="Exact finiteness and signed recurrence"}
$H(f)$ is finite if and only if $f$ is a **unate cascade** (nested canalyzing function). For these functions, a single critical family simultaneously attains the maximum numbers $(p, n)$ of positive and negative rows. Starting at $(1, 1)$ for a literal, prepending fresh oriented literals transforms the counts by:

$$
z \wedge g : (p, n) \mapsto (p + n,\, n), \qquad z \vee g : (p, n) \mapsto (p,\, p + n).
$$

Thus $H(f) = p + n$, and the largest finite bound at arity $m$ is the Fibonacci number $F_{m+2}$ (with $F_1 = F_2 = 1$), since alternating updates retain the larger component at every step.
:::

For example, for $(x \wedge y) \vee z$, the bound is $H = 5$, attained by the five rows:

$$
(0,0,0;0),\quad (0,1,1;1),\quad (1,0,2;1),\quad (2,2,1;0),\quad (2,2,2;0).
$$

## Sharpness argument

:::proof{title="Inductive construction for outer OR (AND is dual)"}
With an outer $\vee$, negative rows force their $z$-names to be false. Drop positives not sharing any such name and project the remaining rows onto $g$; lift a contradiction using at most one negative guard for each retained positive.

Conversely, give each old positive its own fresh $z$-name and one new negative sharing it, with fresh inner names assigned to make $g$ false; give old negatives a separate $z$-name. Removing a new guard lets that $z$ satisfy the corresponding positive, while the old deletion witnesses handle the rest. Outer $\wedge$ follows by duality.
:::

## Weight identity

Orient the inputs positively. In any nonnegative integer linear-threshold realization with quota $t$ and total weight $W$, we have $t \ge p$ and $W - t + 1 \ge n$, simultaneously attainable.

For outer $\vee$, restricting $z = 0$ preserves the quota $t$, while $z$ alone must weigh at least $t$. Giving $z$ exactly the old minimum quota attains both bounds, and outer $\wedge$ dualizes. Hence, **within the class of unate cascades**:

$$
H(f) = 1 + \min W.
$$

Notably, majority is a threshold rule yet has unbounded $H$.

## Unboundedness sketch

By the one-tolerant power argument of Larose, Loten, and Tardif, a finite bound $h$ yields one Boolean aggregator per coordinate on $N = h + 1$ ballots preserving output $b$ whenever all but at most one input row give $b$. Peeling settling literals until the remaining nonconstant essential core has no canalyzing input value makes unanimity impossible to extend to one-tolerance: inductively, if every aggregator returns $b$ with up to $k$ dissenters, choosing a sensitive edge $(x, y)$ at coordinate $i$ and a witness $z$ with $z_i = x_i$ and $f(z) = f(y)$ forces coordinate $i$ to return $b$ even at $k + 1$ dissenters, contradicting unanimity at $k + 1 = N$.
