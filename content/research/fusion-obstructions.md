---
title: "How Large Can a Local Decision Conflict Be?"
subtitle: "A short math note, seeking references"
kind: working-note
status: seeking-feedback
date: "2026-12-13"
authors:
  - Jeffrey Lemoine
summary: "A yes/no rule sees only part of each request. How many records can a minimal contradiction need? For rules that test one input at a time in a fixed order with early exits, the largest possible bounds follow the Fibonacci numbers. For every other rule there is no limit. Looking for prior work."
abstract: "Suppose a yes/no rule is only ever seen through local observations, and you collect records that cannot all be right. How many records can a minimal contradiction need? Fix a nonconstant Boolean function $f$ of $m$ essential inputs. When rows share local observation names per coordinate, how large can a minimally unsatisfiable conflict family be? We show that the supremum $H(f)$ is finite if and only if $f$ is a unate cascade (nested canalyzing function), give an exact signed recurrence with largest finite bound $F_{m+2}$, and note an exact weight identity $H = 1 + \\min W$ within this class."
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

## The question in plain terms

A rule takes several yes/no inputs and returns a yes/no verdict. You never see the inputs themselves. For each request you see only a *name* for what each input was, like a claim ticket, plus the verdict. Two requests that share a name in the same position saw the same value there. Names in different positions are unrelated.

Sometimes a pile of these records can't all be right: no way of filling in the hidden values makes every verdict come out correctly. Call that a **conflict**. Call it **minimal** if every record in the pile is necessary — dropping any single record makes the contradiction go away. Its size tells you how many records you can be forced to examine *together* before an inconsistency appears.

How large can a minimal conflict get?

- **For rules that test one input at a time in a fixed order, with one answer at each step ending the decision immediately**, minimal conflicts have a finite bound. Across all such rules with 1, 2, 3, 4, or 5 essential inputs, the largest possible bounds are 2, 3, 5, 8, and 13 — the Fibonacci numbers (individual rules in the class can have smaller bounds).
- **For every other rule** (majority vote, for example), there is no limit. Minimal conflicts can be as large as you like.

This connects to [Free Above, Sufficient Below](ref:research/free-above-sufficient-below), where a service sees only part of each request. Here the question is how many partial views it can take, at most, to expose an inconsistency.

:::callout{title="Question for readers"}
Is the signed extremal formula below, or its weight identity, already known or an immediate specialization of a published result? I am looking for counterexamples and references, not claiming priority. If you recognize a precursor, reach out on [X](https://x.com/jeffreylemoine) or GitHub.
:::

## Model

Fix a nonconstant Boolean function $f$ of $m$ essential inputs. A row $(v_1, \ldots, v_m; b)$ requires

$$
f(x_{1,v_1}, \ldots, x_{m,v_m}) = b.
$$

A local observation name $v_i$ may be reused across rows, but variables in different coordinates are independent. Both output signs occur in the signature. Take finite row families of arbitrary size. A family is **critical** (a minimal conflict, in the language above) if it is unsatisfiable, yet becomes satisfiable after deleting any single row. Write $H(f)$ for the supremum of critical sizes.

:::sidenote{label="Notation"}
The first $m$ entries of each row are symbolic *observation names*, not assigned truth values. Reusing a name forces equality on that coordinate.
:::

## Main claim

:::claim{id="claim-unate" title="Exact finiteness and signed recurrence"}
$H(f)$ is finite if and only if $f$ is a **unate cascade** (nested canalyzing function). For these functions, a single critical family simultaneously attains the maximum numbers $(p, n)$ of positive and negative rows. Starting at $(1, 1)$ for a literal, prepending fresh oriented literals transforms the counts by:

$$
z \wedge g : (p, n) \mapsto (p + n,\, n), \qquad z \vee g : (p, n) \mapsto (p,\, p + n).
$$

Thus $H(f) = p + n$, and the largest finite bound at arity $m$ is the Fibonacci number $F_{m+2}$ (with $F_1 = F_2 = 1$), since alternating updates retain the larger component at every step.
:::

For example, the rule "approve if both $x$ and $y$, or if $z$", written $(x \wedge y) \vee z$, has bound $H = 5$, attained by these five rows:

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
