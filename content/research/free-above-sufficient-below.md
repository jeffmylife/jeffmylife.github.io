---
title: "Free Above, Sufficient Below"
subtitle: "Testing the interface guarantees of services handed to programs that do not yet exist"
kind: paper
status: preprint
date: "2026-12-01"
authors:
  - Jeffrey Lemoine
summary: "When AI agents build throwaway apps on your API, you can't review them all. A method for finding what the API itself must check to keep its promises, and why a refund option nobody uses can still break one."
abstract: "An agent can build a refund dashboard for a single afternoon. Which guarantees can a store make without reviewing the code of every such dashboard? Even displaying a customer record raises a question that a successful sign-in or a tool permission alone may leave open: which fields may this employee see? A payment service can compute the balance itself. It can check which destinations are eligible. To guarantee that a refund goes where the customer asked, it also needs a trustworthy record of that choice. We give a method for finding the distinctions a service must preserve. It searches the interface for requests that look identical to the decision maker but require different verdicts, then uses traffic to measure how often a better informed decision is needed. We prove that a new option can change this rate even if nobody uses it, and that two checks can be worthless separately and decisive together. In a controlled study of retail returns, one check resolved all 456 eligible logged requests but left ten eligible destinations unresolved. Changing the promise to honor a specific choice exposed a different ambiguity on 43 of 373 orders. The method lets a team test the guarantees of an interface before handing it to programs that do not yet exist."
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

## The problem of software nobody reads

An agent can build a refund dashboard for a single afternoon. Traditional security assumes a human engineer wrote the application, reviewed the pull request, and wired the right checks into the right button. When software becomes cheap enough to generate per-task and throw away by evening, **reviewing the code above the API is no longer a viable security boundary**.

:::sidenote{label="Core thesis"}
Keep the layer above the interface unconstrained ("free above"), and make the observation boundary below it complete enough to enforce every promise on its own ("sufficient below").
:::

Even displaying a customer record raises a question that sign-in or tool-level OAuth scopes leave open: *which fields may this employee see, and under which context?* When an irreversible action occurs — issuing a refund, changing a destination rail, or sending an external message — the backend cannot rely on an ephemeral frontend to remember the rule.

## Interactive model: what the waist must observe

Change what the store promises and what it checks, and watch which returns it can still decide:

::experience{id="action-waist-simulator" width="wide"}

## Main theoretical results

We formalize an interface's enforcement boundary as an **observation map** from rich execution state to what the decision maker can actually inspect at commit time. Ambiguity arises whenever two states look identical to the decision maker yet require different verdicts under the service promise.

:::theorem{id="thm-reach" title="Reach monotonicity and non-local option effects"}
Adding a new option to an interface can increase the ambiguity rate of existing traffic **even if no request ever selects the new option**, because it enlarges the set of states consistent with an unchanged observation.
:::

:::theorem{id="thm-synergy" title="Joint sufficiency of individually worthless checks"}
There exist pairs of observation checks $(c_1, c_2)$ such that neither $c_1$ nor $c_2$ alone reduces the unresolved rate on any request in a workload, yet their conjunction $(c_1, c_2)$ resolves the entire workload.
:::

## Airline bookings beyond the log

In the airline audit, a booking may use one credit card, one certificate and up to three gift cards. Checking the credit-card and certificate limits resolves all 121 eligible logged calls. The same checks leave 396 of 4,309 eligible payment bundles ambiguous across the combinations an agent can submit.

[Explore The Invisible 396 in the lab](/lab?study=observation&population=logged&checks=CT) and switch from logged calls to reachable bundles without changing the checks.

## Controlled study: retail returns

In a controlled replay study over retail return workflows:

| Interface promise | Boundary check | Logged requests unresolved | Edge / order ambiguity |
| --- | --- | --- | --- |
| Eligible destination only | Server balance + eligibility | `0 / 456` | `10` eligible destinations left unresolved without direct rail check |
| Honor customer's exact choice | Without signed choice record | `0 / 456` | `43 / 373` orders ambiguous at commit time |
| Honor customer's exact choice | With trustworthy choice record | `0 / 456` | `0 / 373` orders ambiguous |

All 456 logged returns used the original payment method. In [The Ghost Rail](/lab?study=reach&rail=original&choice=off), offer a gift-card destination and watch 43 orders become ambiguous without a single gift-card call. Then verify the customer’s choice.

The practical takeaway is direct: **test the guarantees of an interface before handing it to programs that do not yet exist.** This work connects directly to [Multiplayer Agent Authorization](ref:research/multiplayer-agent-authorization) on the disclosure boundary and grew out of engineering lessons documented in [From Out Nurture to the Action Waist](ref:writing/from-out-nurture-to-the-action-waist).
