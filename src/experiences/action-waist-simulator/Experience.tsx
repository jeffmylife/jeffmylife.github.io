"use client";

import { useState } from "react";
import { motion, MotionConfig } from "motion/react";
import audit from "../waist-field-wasm/audit.json";

type RetailMask = 0 | 1 | 3;

const MODES: Array<{
  mask: RetailMask;
  label: string;
  short: string;
}> = [
  { mask: 0, label: "Original method only", short: "orig" },
  { mask: 1, label: "Offer gift-card refunds", short: "orig + gift" },
  { mask: 3, label: "Record customer choice", short: "orig + gift + choice" },
];

export function ActionWaistSimulator() {
  const [mask, setMask] = useState<RetailMask>(0);

  const { total, calls, giftCalls } = audit.orders;
  const ambiguousOrders = audit.orders.ambiguous[mask];
  const validPairs = audit.orders.pairs[mask];
  const allDecided = ambiguousOrders === 0;
  const giftOffered = (mask & 1) === 1;
  const choiceRecorded = (mask & 2) === 2;

  return (
    <MotionConfig reducedMotion="user">
      <div className="my-8 rounded-md border border-rule bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule pb-4">
          <div>
            <div className="font-mono text-[11px] uppercase tracking-wider text-subtle">
              Interactive audit · τ-bench retail returns
            </div>
            <h4 className="!mt-1 !mb-0 font-serif text-lg font-semibold normal-case tracking-normal text-ink">
              What happens when a store adds a refund option nobody uses?
            </h4>
          </div>
          <span
            className={`rounded-sm border px-2 py-0.5 font-mono text-[11px] uppercase tracking-wider ${
              allDecided
                ? "border-ok/30 bg-ok-soft text-ok"
                : "border-signal/30 bg-signal-soft text-signal"
            }`}
          >
            {allDecided ? "All decided" : "Ambiguous"}
          </span>
        </div>

        {/* Configuration selector */}
        <div className="mt-4">
          <div className="mb-2 font-mono text-xs text-muted">
            Interface configuration (promise: honor the customer&apos;s exact choice):
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {MODES.map((item, idx) => {
              const active = mask === item.mask;
              return (
                <button
                  key={item.mask}
                  type="button"
                  onClick={() => setMask(item.mask)}
                  aria-pressed={active}
                  className={`rounded border p-3 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-accent bg-surface-raised"
                      : "border-rule bg-paper opacity-80 hover:opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                      Step {idx + 1}
                    </span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        active ? "bg-accent" : "bg-rule-strong"
                      }`}
                    />
                  </div>
                  <div className="mt-1 font-sans text-xs font-medium text-ink">
                    {item.label}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Architectural diagram */}
        <div className="mt-5 rounded border border-rule bg-paper p-4">
          <div className="grid items-center gap-3 text-center sm:grid-cols-[1fr_auto_1.25fr_auto_1fr]">
            <div className="rounded border border-dashed border-rule-strong bg-surface/60 px-3 py-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Free Above
              </div>
              <div className="mt-0.5 font-serif text-sm font-medium text-ink">
                Agent-built screen
              </div>
              <div className="mt-0.5 font-sans text-[11px] text-muted">
                Nobody reviews it
              </div>
            </div>

            <div className="font-mono text-xs text-subtle">→</div>

            <motion.div
              layout
              className={`rounded border px-3 py-2.5 transition-colors ${
                allDecided
                  ? "border-ok/50 bg-ok-soft/60"
                  : "border-signal/50 bg-signal-soft/60"
              }`}
            >
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Sufficient Below
              </div>
              <div className="mt-0.5 font-serif text-sm font-semibold text-ink">
                The waist
              </div>
              <div className="mt-1 flex justify-center gap-1.5 font-mono text-[10px]">
                <span className="text-ok">orig</span>
                <span className="text-rule-strong">·</span>
                <span className={giftOffered ? "text-accent" : "text-subtle line-through"}>
                  gift
                </span>
                <span className="text-rule-strong">·</span>
                <span className={choiceRecorded ? "text-ok" : "text-subtle line-through"}>
                  choice
                </span>
              </div>
            </motion.div>

            <div className="font-mono text-xs text-subtle">→</div>

            <div className="rounded border border-rule bg-surface px-3 py-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-subtle">
                Can&apos;t be undone
              </div>
              <div className="mt-0.5 font-serif text-sm font-medium text-ink">
                Refund sent
              </div>
              <div className="mt-0.5 font-sans text-[11px] text-muted">
                Money moves
              </div>
            </div>
          </div>
        </div>

        {/* Measured audit metrics directly from audit.json */}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <MetricCard
            label="Orders with unclear choice"
            value={`${ambiguousOrders} / ${total}`}
            ok={ambiguousOrders === 0}
          />
          <MetricCard
            label="Valid order–destination pairs"
            value={`${validPairs}`}
            ok={true}
          />
          <MetricCard
            label="Logged gift-card refunds"
            value={`${giftCalls} / ${calls}`}
            ok={true}
          />
        </div>

        <p className="!mb-0 mt-4 font-sans text-xs leading-relaxed text-muted">
          {mask === 0
            ? "With only the original payment method eligible, every one of the 373 delivered orders has a single valid destination. All 456 benchmark return calls went back to the original method."
            : mask === 1
              ? "Offering gift-card refunds expands the valid pairs from 373 to 416. Even though 0 of 456 logged calls used a gift card, 43 orders belong to customers who have a gift card on file, so the service can no longer tell which destination the customer asked for."
              : "Adding a trustworthy record of the customer's choice settles all 43 orders without removing the gift-card option. No screen built above the waist, reviewed or not, can redirect those refunds."}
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
