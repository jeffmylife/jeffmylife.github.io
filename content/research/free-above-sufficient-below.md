---
title: "Free Above, Sufficient Below"
subtitle: "Testing the interface guarantees of services handed to programs that do not yet exist"
kind: paper
status: preprint
date: "2026-12-01"
authors:
  - Jeffrey Lemoine
summary: "AI agents now build throwaway apps on top of your API, and nobody can review them all. This paper shows how to find what the API must check by itself to keep its promises, and why a refund option nobody uses can still break one."
abstract: "An agent can build a refund dashboard that lives for a single afternoon. Which guarantees can a store make without reviewing the code of every such dashboard? Even displaying a customer record raises a question that a successful sign-in or a tool permission may leave open: which fields may this employee see? A payment service can compute the balance itself. It can check which destinations are eligible. To guarantee that a refund goes where the customer asked, it also needs a trustworthy record of that choice. We give a method for finding the distinctions a service must preserve. It searches the interface for requests that look identical to the decision maker but require different verdicts, then uses traffic to measure how often a better-informed decision is needed. We prove that a new option can change this rate even if nobody uses it, and that two checks can be worthless separately and decisive together. In a controlled study of retail returns, one check resolved all 456 eligible logged requests but left ten eligible destinations unresolved. Changing the promise to honor a specific choice exposed a different ambiguity on 43 of 373 orders. The method lets a team test the guarantees of an interface before handing it to programs that do not yet exist."
topics:
  - agents
  - authorization
  - interfaces
  - formal-methods
featured: true
draft: false
experienceId: action-waist-simulator
bibtex: |
  @article{lemoine2026free,
    title   = {Free Above, Sufficient Below: Interface Guarantees for Ephemeral Software},
    author  = {Lemoine, Jeffrey},
    year    = {2026},
    note    = {Preprint, jeffreylemoine.com/research/free-above-sufficient-below}
  }
related:
  - research/multiplayer-agent-authorization
  - research/fusion-obstructions
  - writing/from-out-nurture-to-the-action-waist
  - projects/the-action-waist
---

## A dashboard that lives for one afternoon

At two in the afternoon, a support lead asks an AI agent for a refund dashboard. Five minutes later it exists: a list of recent orders, a search box, a button labeled **Refund**. By six it has been thrown away. No engineer read it, and no one reviewed a pull request, because there never was one.

That dashboard still moved real money.

Teams often rely on reviewed application code to preserve business rules that their APIs don't enforce independently. Once software is cheap enough to generate for one task and delete by evening, that reliance becomes hard to justify. **Reviewing the code above the API stops working as a practical safety net.** The question moves down a layer: what must the service check *by itself*, so that its promises hold no matter what program is calling it?

:::sidenote{label="Core thesis"}
Let anyone build anything above the interface (*free above*). Make the service underneath see enough to keep every promise on its own (*sufficient below*).
:::

The question shows up for reading data, not only for writing it. Even displaying a customer record raises a question that sign-in and tool-level OAuth scopes leave open: *which fields may this employee see, and in what context?* For actions that can't be undone, such as sending a refund, changing where money goes, or emailing a customer, the stakes are higher. The service can't count on a throwaway screen to remember the rule.

## The idea in plain terms

Call the point where the service decides yes or no the **waist**. At the waist, the service doesn't see the whole story behind a request. It sees what the request carries, plus whatever it can look up itself.

Trouble starts when **two requests look identical at the waist but deserve different answers.** Take two refund requests for the same order, with the same amount and the same destination: a gift card. In the first, the customer asked for a gift card. In the second, the agent chose one on its own. If the service promised to honor the customer's choice, one request should succeed and the other should not, yet the service can't tell them apart. Whatever it answers is wrong for one of them.

The method in this paper finds those pairs. It searches the interface for requests the service can't tell apart but must answer differently. Then it uses benchmark logs to measure how often that gap matters on observed traffic, alongside the reachable space that logs miss. The fix is always the same in kind: give the service one more thing it can check for itself, such as a balance it computes, an eligibility list it owns, or a trustworthy record of what the customer chose.

## Try it

Pick what the store promises and what it checks. Then watch which returns it can still decide.

::experience{id="action-waist-simulator" width="wide"}

## Making it precise

We model the waist as an **observation map** from the full state of the world to what the decision maker can inspect at commit time. A service promise assigns each state the verdict it should get.

:::definition{title="Observation map and ambiguity"}
Let $S$ be the set of states an interface can reach, $\pi : S \to O$ the observation map, and $V : S \to \{\text{allow}, \text{deny}\}$ the verdict the promise requires. A state $s$ is **ambiguous** if some $s' \in S$ has $\pi(s') = \pi(s)$ but $V(s') \neq V(s)$. Given a workload of requests, the **unresolved rate** is the fraction of its requests that are ambiguous.
:::

Two consequences of this definition are easy to miss, and both show up in benchmark data.

:::theorem{id="thm-reach" title="Reach monotonicity and non-local option effects"}
Adding a new option to an interface can increase the ambiguity rate of existing traffic **even if no request ever selects the new option**, because it enlarges the set of states consistent with an unchanged observation.
:::

Adding an option can make an existing decision harder to verify, even before anyone uses it. In the retail audit below, offering gift-card refunds makes the customer's choice ambiguous on 43 of 373 orders, despite zero logged gift-card refunds.

:::theorem{id="thm-synergy" title="Joint sufficiency of individually worthless checks"}
There exist pairs of observation checks $(c_1, c_2)$ such that neither $c_1$ nor $c_2$ alone resolves any previously ambiguous request in a workload, yet their conjunction $(c_1, c_2)$ resolves the entire workload.
:::

So you can't judge checks one at a time. A check that looks useless in isolation may be exactly what a second check needs. The airline audit shows a milder version of this across reachable combinations outside the logs: 89 payment bundles that neither check settles alone but both settle together.

## Airline bookings the logs never showed

In the airline audit, a booking may use one credit card, one travel certificate, and up to three gift cards. Checking the credit-card and certificate limits resolves all 121 eligible logged calls. In the logs, the gift-card limit never decides anything, so it looks optional.

It isn't. Across the 4,309 eligible payment bundles an agent could submit, the same two checks leave 396 ambiguous. Of those, 307 need only the gift-card check. The other 89 need it together with the certificate check. The logs looked complete, but the reachable space was not.

[Explore The Invisible 396 in the lab](/lab?study=observation&population=logged&checks=CT), then switch from logged calls to reachable bundles without changing the checks.

## Retail returns: a refund option nobody used

The retail study audits delivered orders and benchmark return calls under two different promises:

| What the store promises | What the service checks | Benchmark audit finding |
| --- | --- | --- |
| Refund to an eligible destination | Original-method eligibility check | Resolves all `456` eligible logged calls, while leaving `10` eligible destinations unresolved in the broader destination audit until checked directly |
| Refund to the exact destination the customer chose | Eligible destinations only (gift cards offered, no choice record) | `43 / 373` delivered orders are choice-ambiguous (`416` valid order–destination pairs, `0 / 456` logged gift-card refunds) |
| Refund to the exact destination the customer chose | Eligible destinations + trustworthy choice record | `0 / 373` orders remain ambiguous (`416` valid pairs) |

Every one of the 456 logged returns went back to the original payment method. In [The Ghost Rail](/lab?study=reach&rail=original&choice=off), offer a gift-card destination and watch 43 orders become ambiguous without a single gift-card refund. Then turn on the customer's choice record and watch them resolve.

## What to take away

**Test the guarantees of an interface before you hand it to programs that do not yet exist.** Find the requests your service can't tell apart, check them against the reachable space and not just the logs, and give the service whatever it needs to decide on its own.

The companion paper, [Multiplayer Agent Authorization](ref:research/multiplayer-agent-authorization), applies the same lens to a different irreversible step: showing information to a person. The engineering story behind both is in [From Out Nurture to the Action Waist](ref:writing/from-out-nurture-to-the-action-waist).
