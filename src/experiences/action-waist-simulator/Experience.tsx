"use client";

import { useState } from "react";
import { motion, MotionConfig } from "motion/react";

type PromiseMode = "eligible-only" | "honor-choice";

interface CheckState {
  balance: boolean;
  eligibility: boolean;
  signedChoice: boolean;
}

export function ActionWaistSimulator() {
  const [promise, setPromise] = useState<PromiseMode>("eligible-only");
  const [checks, setChecks] = useState<CheckState>({
    balance: true,
    eligibility: true,
    signedChoice: false,
  });

  function toggleCheck(key: keyof CheckState) {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Grounded in the controlled retail returns study in "Free Above, Sufficient Below":
  // - Eligibility check resolves all 456 eligible logged requests, leaving 10 eligible destinations unresolved
  //   until the service checks destination eligibility directly.
  // - Strengthening the promise to honor the customer's specific choice exposes 43 / 373 ambiguous orders
  //   unless a trustworthy signed record of that choice crosses the waist.
  const unresolvedLogged = checks.balance && checks.eligibility ? 0 : checks.balance ? 64 : 182;
  const unresolvedDestinations = !checks.eligibility
    ? 10
    : promise === "honor-choice" && !checks.signedChoice
      ? 10
      : 0;
  const ambiguousChoiceOrders =
    promise === "honor-choice"
      ? checks.signedChoice && checks.eligibility && checks.balance
        ? 0
        : checks.eligibility && checks.balance
          ? 43
          : 118
      : checks.eligibility && checks.balance
        ? 0
        : 52;

  const totalGuaranteed =
    unresolvedLogged === 0 &&
    unresolvedDestinations === 0 &&
    ambiguousChoiceOrders === 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="my-8 rounded-md border border-rule bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-subtle">
              Interactive Model · Observation Sufficiency
            </div>
            <h4 className="!mt-1 !mb-0 font-serif text-lg font-semibold normal-case tracking-normal text-ink">
              What the refund waist must observe
            </h4>
          </div>
          <span
            className={`rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${
              totalGuaranteed
                ? "border-ok/30 bg-ok-soft text-ok"
                : "border-signal/30 bg-signal-soft text-signal"
            }`}
          >
            {totalGuaranteed ? "Sufficient" : "Ambiguous"}
          </span>
        </div>

        {/* Promise selector */}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono text-xs text-muted">
            1. Service promise:
          </span>
          <div className="inline-flex rounded border border-rule bg-paper p-0.5 font-sans text-xs">
            <button
              type="button"
              onClick={() => setPromise("eligible-only")}
              className={`rounded-sm px-3 py-1.5 transition-colors cursor-pointer ${
                promise === "eligible-only"
                  ? "bg-surface-raised font-medium text-ink shadow-card"
                  : "text-muted hover:text-ink"
              }`}
            >
              Eligible destination
            </button>
            <button
              type="button"
              onClick={() => setPromise("honor-choice")}
              className={`rounded-sm px-3 py-1.5 transition-colors cursor-pointer ${
                promise === "honor-choice"
                  ? "bg-surface-raised font-medium text-ink shadow-card"
                  : "text-muted hover:text-ink"
              }`}
            >
              Honor customer&apos;s exact choice
            </button>
          </div>
        </div>

        {/* Waist checks */}
        <div className="mt-4">
          <div className="mb-2 font-mono text-xs text-muted">
            2. Distinctions preserved at the narrow waist:
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                {
                  key: "balance",
                  label: "Server-computed balance",
                  detail: "Derives refundable amount from ledger",
                },
                {
                  key: "eligibility",
                  label: "Eligible destinations",
                  detail: "Checks original payment rails",
                },
                {
                  key: "signedChoice",
                  label: "Trusted choice record",
                  detail: "Verifies customer-selected rail",
                },
              ] as const
            ).map((item) => {
              const active = checks[item.key];
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => toggleCheck(item.key)}
                  aria-pressed={active}
                  className={`rounded border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-accent bg-surface-raised"
                      : "border-rule bg-paper opacity-75 hover:opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans text-xs font-medium text-ink">
                      {item.label}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        active ? "bg-accent" : "bg-rule-strong"
                      }`}
                    />
                  </div>
                  <p className="!mb-0 mt-1 font-sans text-[11px] leading-snug text-muted">
                    {item.detail}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Architectural diagram */}
        <div className="mt-5 rounded border border-rule bg-paper p-4">
          <div className="grid items-center gap-3 text-center sm:grid-cols-[1fr_auto_1.2fr_auto_1fr]">
            <div className="rounded border border-dashed border-rule-strong bg-surface/60 px-3 py-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Free Above
              </div>
              <div className="mt-0.5 font-serif text-sm font-medium text-ink">
                Ephemeral UI
              </div>
              <div className="mt-0.5 font-sans text-[11px] text-muted">
                Unreviewed code
              </div>
            </div>

            <div className="font-mono text-xs text-subtle">→</div>

            <motion.div
              layout
              className={`rounded border px-3 py-2.5 transition-colors ${
                totalGuaranteed
                  ? "border-ok/50 bg-ok-soft/60"
                  : "border-signal/50 bg-signal-soft/60"
              }`}
            >
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Sufficient Below
              </div>
              <div className="mt-0.5 font-serif text-sm font-semibold text-ink">
                Action Waist
              </div>
              <div className="mt-1 flex justify-center gap-1.5 font-mono text-[10px]">
                <span className={checks.balance ? "text-ok" : "text-subtle line-through"}>
                  bal
                </span>
                <span className="text-rule-strong">·</span>
                <span className={checks.eligibility ? "text-ok" : "text-subtle line-through"}>
                  elig
                </span>
                <span className="text-rule-strong">·</span>
                <span className={checks.signedChoice ? "text-ok" : "text-subtle line-through"}>
                  choice
                </span>
              </div>
            </motion.div>

            <div className="font-mono text-xs text-subtle">→</div>

            <div className="rounded border border-rule bg-surface px-3 py-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Irreversible
              </div>
              <div className="mt-0.5 font-serif text-sm font-medium text-ink">
                Refund Commit
              </div>
              <div className="mt-0.5 font-sans text-[11px] text-muted">
                Payment rail
              </div>
            </div>
          </div>
        </div>

        {/* Metrics readout */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Unresolved logged requests"
            value={`${unresolvedLogged} / 456`}
            ok={unresolvedLogged === 0}
          />
          <MetricCard
            label="Unresolved destinations"
            value={`${unresolvedDestinations} / 10`}
            ok={unresolvedDestinations === 0}
          />
          <MetricCard
            label={
              promise === "honor-choice"
                ? "Choice-ambiguous orders"
                : "Order-level ambiguity"
            }
            value={`${ambiguousChoiceOrders} / 373`}
            ok={ambiguousChoiceOrders === 0}
          />
        </div>

        <p className="!mb-0 mt-4 font-sans text-xs leading-relaxed text-muted">
          {promise === "eligible-only" && checks.balance && checks.eligibility
            ? "With balance and eligibility checks enforced below the waist, all 456 eligible logged requests resolve without reviewing the UI. Switch the promise to “Honor customer's exact choice” to see how a stronger guarantee re-opens ambiguity on 43 of 373 orders."
            : promise === "honor-choice" && !checks.signedChoice
              ? "Two requests can look identical to the payment service yet disagree on where the customer wanted the refund sent. Adding a trustworthy record of customer choice closes the remaining 43 ambiguous orders."
              : totalGuaranteed
                ? "The waist now observes every distinction required by the active promise. Any unreviewed dashboard above it cannot violate this guarantee."
                : "Removing a required observation lets distinct situations collapse into the same request at the boundary, forcing either review or silent policy failure."}
        </p>
      </div>
    </MotionConfig>
  );
}

function MetricCard({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok: boolean;
}) {
  return (
    <div className="rounded border border-rule bg-paper px-3.5 py-2.5">
      <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
        {label}
      </div>
      <motion.div
        key={value}
        initial={{ opacity: 0.4, y: 2 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={`mt-1 font-mono text-base font-semibold ${
          ok ? "text-ok" : "text-signal"
        }`}
      >
        {value}
      </motion.div>
    </div>
  );
}
