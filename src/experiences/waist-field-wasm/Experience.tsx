"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@base-ui/react/button";
import { Toggle } from "@base-ui/react/toggle";
import { ArrowUpRight, Check } from "lucide-react";
import { Sculpture } from "./Sculpture";
import {
  airline,
  caps,
  explain,
  parseStudy,
  result,
  retail,
  studyQuery,
  type Experiment,
} from "./studies";
import { orders } from "./audit.json";

const eyebrow = "font-mono text-[11px] uppercase tracking-wider text-muted";

function subscribe(update: () => void) {
  window.addEventListener("popstate", update);
  window.addEventListener("studychange", update);
  return () => {
    window.removeEventListener("popstate", update);
    window.removeEventListener("studychange", update);
  };
}

function show(next: Experiment) {
  const query = studyQuery(next);
  if (query === window.location.search) return;
  window.history.pushState(null, "", query);
  window.dispatchEvent(new Event("studychange"));
}

function Options({
  label,
  names,
  selected,
  change,
  disabled = false,
}: {
  label: string;
  names: string[];
  selected: number;
  change: (index: number) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-sm border border-rule p-0.5"
    >
      {names.map((name, i) => (
        <Button
          key={name}
          disabled={disabled}
          aria-pressed={selected === i}
          className="cursor-pointer rounded-xs px-3 py-2 text-xs font-medium text-muted hover:text-ink aria-pressed:bg-accent aria-pressed:text-paper disabled:cursor-default disabled:opacity-50 sm:text-sm"
          onClick={() => {
            if (selected !== i) change(i);
          }}
        >
          {name}
        </Button>
      ))}
    </div>
  );
}

function Controls({ population, mask }: Experiment) {
  if (population === "orders") {
    return (
      <div className="divide-y divide-rule text-sm">
        {["Offer gift-card refunds", "Record the customer’s choice"].map((label, i) => (
          <div
            className="flex items-center justify-between gap-3 py-2"
            key={label}
          >
            {label}
            <Options
              label={label}
              names={["Off", "On"]}
              selected={Number(Boolean(mask & (1 << i)))}
              disabled={i === 1 && mask === 0}
              change={(on) =>
                show({ population, mask: i === 0 ? on : 1 + 2 * on })
              }
            />
          </div>
        ))}
        <div className="flex flex-wrap justify-between gap-1 pt-3 text-xs tabular-nums text-muted">
          <span>{orders.pairs[mask]} valid refund destinations</span>
          <span className="font-medium text-signal">
            {orders.giftCalls} of {orders.calls} past refunds used a gift card
          </span>
        </div>
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm">Show</span>
        <Options
          label="Show"
          names={["Past bookings", "All possible"]}
          selected={Number(population === "reachable")}
          change={(i) => show({ population: i ? "reachable" : "logged", mask })}
        />
      </div>
      <fieldset className="mt-3 border-t border-rule pt-3">
        <legend className="sr-only">
          Payment limits checked before booking
        </legend>
        <div className={eyebrow}>What the airline checks before booking</div>
        {caps.map((label, i) => {
          const bit = 1 << i;
          const enabled = Boolean(mask & bit);
          return (
            <Toggle
              key={label}
              pressed={enabled}
              onPressedChange={() => show({ population, mask: mask ^ bit })}
              className="flex min-h-9 w-full cursor-pointer items-center gap-3 text-sm text-muted hover:text-accent aria-pressed:text-ink"
            >
              <span
                className={`grid size-4 place-items-center rounded-xs border ${enabled ? "border-accent bg-accent text-paper" : "border-rule-strong"}`}
              >
                {enabled && <Check size={12} strokeWidth={3} />}
              </span>
              {label}
            </Toggle>
          );
        })}
      </fieldset>
    </>
  );
}

export function WaistField() {
  const query = useSyncExternalStore(
    subscribe,
    () => window.location.search,
    () => "",
  );
  const experiment = parseStudy(new URLSearchParams(query));
  const { population, mask } = experiment;
  const returns = population === "orders";
  const steps = returns ? retail : airline;
  const { ambiguous, total, unit } = result(experiment);
  return (
    <section
      className="mx-auto max-w-[1440px] px-4 pb-4 pt-3 sm:px-8 sm:pt-5 lg:px-12"
      aria-label="Interactive audit"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rule pb-3 sm:pb-4">
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs uppercase tracking-wider text-signal">
            Lab
          </span>
          <span className="h-px w-6 bg-signal" />
          <Link
            href="/research/free-above-sufficient-below"
            className="inline-flex items-center gap-1 font-serif italic text-accent hover:underline"
          >
            From the paper: Free Above, Sufficient Below <ArrowUpRight size={15} />
          </Link>
        </div>
        <Options
          label="Study"
          names={["01  Airline bookings", "02  Retail returns"]}
          selected={Number(returns)}
          change={(i) => show(i ? retail[0] : airline[0])}
        />
      </div>
      <div className="border-b border-rule py-3.5 sm:py-4">
        <div className="flex flex-col gap-1.5 lg:flex-row lg:items-baseline lg:gap-8">
          <h1 className="shrink-0 font-serif text-lg font-semibold tracking-tight text-ink">
            The Action Waist
          </h1>
          <p className="max-w-4xl text-sm leading-relaxed text-muted">
            An AI agent can write its own checkout screen in minutes, and nobody
            will review that code. The service underneath has to judge every
            request itself at the narrow point where a request becomes a real
            action — the <em className="text-ink">waist</em>. Each strand is one
            request: strands the service can decide fall through in green;
            strands it can&apos;t tell apart from a bad request circle the waist.
          </p>
        </div>
      </div>
      <div className="grid gap-y-3 pt-3 sm:gap-y-4 sm:pt-5 lg:grid-cols-[minmax(23rem,34%)_1fr] lg:grid-rows-[auto_auto_1fr_auto] lg:gap-x-8 xl:gap-x-14">
        <div>
          <div className={eyebrow}>
            {returns
              ? "A refund option nobody used"
              : "Airline bookings the logs never showed"}
          </div>
          <h2 className="mt-1 font-serif text-4xl font-semibold leading-none tracking-tight sm:text-5xl lg:text-[clamp(2.5rem,3.5vw,3.25rem)]">
            {returns ? "The Ghost Rail" : "The Invisible 396"}
          </h2>
          <p className="mt-2 max-w-lg font-serif text-base leading-snug text-muted sm:mt-3 sm:text-lg">
            {returns
              ? "Can a refund option nobody uses make the customer’s choice harder to verify?"
              : "Do the checks that worked for past bookings cover every payment combination an agent could submit?"}
          </p>
          <div
            className="mt-3 grid grid-cols-3 gap-1.5 sm:mt-5"
            role="group"
            aria-label="Guided steps"
          >
            {steps.map((step, i) => (
              <Button
                key={step.name}
                aria-pressed={
                  population === step.population && mask === step.mask
                }
                onClick={() => show(step)}
                className="flex min-h-12 cursor-pointer items-center gap-1.5 rounded-lg border border-rule px-2 text-left text-xs font-medium leading-tight text-muted transition-colors hover:border-accent aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent"
              >
                <span className="grid size-5 shrink-0 place-items-center rounded-full border border-current font-mono text-[11px]">
                  {i + 1}
                </span>
                {step.name}
              </Button>
            ))}
          </div>
        </div>

        <div
          role="status"
          aria-atomic="true"
          className="rounded-sm border border-rule bg-surface/60 p-3 sm:p-4 lg:col-start-1 lg:row-start-2"
        >
          <h3 className={eyebrow}>What you are seeing</h3>
          <div className="my-1 flex flex-wrap items-baseline gap-x-2 gap-y-1 sm:my-2">
            <strong
              className={`whitespace-nowrap font-serif text-2xl font-semibold tracking-tight tabular-nums sm:text-4xl ${ambiguous ? "text-signal" : "text-ok"}`}
            >
              {ambiguous.toLocaleString("en-US")} /{" "}
              {total.toLocaleString("en-US")}
            </strong>
            <span className="text-xs sm:text-sm font-medium text-muted">
              {unit}
            </span>
          </div>
          <p className="text-sm leading-normal sm:leading-relaxed">
            {explain(experiment)}
          </p>
        </div>
        <div className="order-1 lg:order-none lg:col-start-1 lg:row-start-3">
          <Controls {...experiment} />
        </div>
        <Sculpture experiment={experiment} />
      </div>
    </section>
  );
}
