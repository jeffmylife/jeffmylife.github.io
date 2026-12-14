"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Slider } from "@base-ui/react/slider";
import { Toggle } from "@base-ui/react/toggle";
import {
  Activity,
  Check,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Rotate3D,
} from "lucide-react";
import { views, type View } from "./camera";
import { defaults, openField, type Readout } from "./field";
import { Plate } from "./Plate";

const small = "font-mono text-[11px] tracking-wider uppercase text-muted";
const button =
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-sm border border-rule bg-paper px-2 font-mono text-xs text-ink sm:px-3 transition-colors hover:border-rule-strong hover:bg-surface disabled:opacity-50";
const option =
  "cursor-pointer rounded-sm px-2.5 py-1.5 text-xs text-muted hover:text-ink aria-pressed:bg-accent-soft aria-pressed:text-accent";

function Parameter({
  name,
  value,
  change,
}: {
  name: string;
  value: number;
  change: (n: number) => void;
}) {
  return (
    <Slider.Root value={value} onValueChange={change} className="min-w-0">
      <div className="flex items-center justify-between gap-1 max-[370px]:min-h-8">
        <Slider.Label className={small}>{name}</Slider.Label>
        <span className="font-mono text-xs text-accent">{value}%</span>
      </div>
      <Slider.Control className="mt-1 flex h-7 w-full touch-none cursor-pointer items-center">
        <Slider.Track className="h-px w-full bg-rule-strong">
          <Slider.Indicator className="h-0.5 bg-accent" />
          <Slider.Thumb className="size-3 rounded-full border-2 border-paper bg-accent outline outline-accent focus-visible:outline-2 focus-visible:outline-offset-2" />
        </Slider.Track>
      </Slider.Control>
    </Slider.Root>
  );
}

function Legend({ data }: { data: Readout | null }) {
  return (
    <dl className="flex justify-between gap-3 font-mono text-xs tabular-nums lg:flex lg:flex-col lg:w-44 lg:gap-2.5">
      {(["Committed", "Held", "Rejected"] as const).map((name, index) => {
        const value = data && [data.committed, data.held, data.rejected][index];
        return (
          <div
            key={name}
            className="flex flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between"
          >
            <dt className="flex items-center gap-2 text-muted">
              <span
                className={`size-2 ${["rounded-full bg-ok", "rotate-45 bg-accent", "bg-signal"][index]}`}
              />
              {name}
            </dt>
            <dd>{value == null ? "—" : value.toFixed(1) + "%"}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function WaistField() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<Awaited<ReturnType<typeof openField>> | null>(null);
  const [settings, set] = useState(defaults);
  const [view, select] = useState<View | null>("Overview");
  const [expanded, expand] = useState(false);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [data, report] = useState<Readout | null>(null);
  const ready = status === "ready";
  const { paused, count, checks } = settings;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function preference() {
      set((prev) => ({ ...prev, paused: motion.matches }));
    }
    function failed() {
      if (signal.aborted) return;
      controller.abort();
      expand(false);
      setStatus("failed");
    }
    motion.addEventListener("change", preference, { signal });
    openField(canvas.current!, signal, () => select(null), report, failed)
      .then((engine) => {
        if (signal.aborted) return;
        field.current = engine;
        preference();
        setStatus("ready");
      })
      .catch(failed);
    return () => {
      controller.abort();
      field.current = null;
    };
  }, []);
  useEffect(() => {
    field.current?.set(settings);
  }, [settings, ready]);
  useEffect(() => {
    if (!expanded) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") expand(false);
    }
    window.addEventListener("keydown", escape);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", escape);
    };
  }, [expanded]);

  return (
    <section
      aria-label="The Action Waist, interactive 3D field"
      className={`border-b border-rule bg-paper ${expanded ? "fixed inset-0 z-50 overflow-hidden" : "relative"}`}
    >
      <div
        className={`relative mx-auto flex flex-col px-5 pb-5 pt-6 sm:px-8 lg:px-12 lg:pt-10 ${expanded ? "min-h-dvh" : "max-w-[1680px] lg:min-h-[calc(100svh-3.5rem)]"}`}
      >
        <div
          className={`pointer-events-none z-10 flex justify-between gap-3 ${expanded ? "absolute right-5 top-5" : "lg:absolute lg:inset-x-12 lg:top-10"}`}
        >
          <div hidden={expanded}>
            <div className="flex items-center gap-2 whitespace-nowrap font-mono text-[10px] uppercase tracking-wider text-signal sm:gap-3 sm:text-[11px] sm:tracking-widest">
              Lab <span className="h-px w-4 bg-signal sm:w-7" /> 01 / 3D field
            </div>
            <div className="mt-3 font-serif text-[clamp(1.45rem,7vw,1.875rem)] font-semibold leading-[0.99] tracking-tight sm:text-4xl lg:mt-5 lg:max-w-[5.4em] lg:text-[clamp(2.5rem,4vw,4.5rem)]">
              The Action Waist
            </div>
          </div>
          {status !== "failed" && (
            <div className="pointer-events-auto flex h-fit items-center gap-1.5">
              <Button
                className={button}
                disabled={!ready}
                onClick={() => set({ ...settings, paused: !paused })}
                aria-label={paused ? "Play" : "Pause"}
              >
                {paused ? <Play size={14} /> : <Pause size={14} />}
                <span className="hidden sm:inline">
                  {paused ? "Play" : "Pause"}
                </span>
              </Button>
              <Button
                className={button}
                disabled={!ready || paused}
                onClick={() => field.current?.pulse()}
                aria-label="Pulse"
                title={
                  paused
                    ? "Play to send a pulse"
                    : "Send a wave through the field"
                }
              >
                <Activity size={15} />
                <span className="hidden sm:inline">Pulse</span>
              </Button>
              <Button
                className={button}
                onClick={() => expand(!expanded)}
                aria-label={
                  expanded ? "Exit full viewport" : "Expand to full viewport"
                }
              >
                {expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
              </Button>
            </div>
          )}
        </div>
        <div
          className={
            expanded
              ? "absolute inset-0"
              : "relative min-h-[min(91vw,55svh)] grow lg:-mt-8 lg:min-h-[490px]"
          }
        >
          <canvas
            ref={canvas}
            tabIndex={ready ? 0 : -1}
            aria-label="Particle field. Drag or use arrow keys to orbit, hold Shift to pan, use the wheel or plus and minus keys to zoom."
            className={`absolute left-1/2 top-0 h-full ${expanded ? "w-full" : "w-[calc(100%+2.5rem)] sm:w-full"} -translate-x-1/2 touch-none cursor-grab outline-accent active:cursor-grabbing ${ready ? "" : "invisible"}`}
          />
          {!ready && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
              <Plate className="h-3/5 max-w-full" />
              <div
                role="status"
                className="text-center font-mono text-xs text-muted"
              >
                {status === "failed"
                  ? "Static study · The live field requires WebGL2 and WebAssembly."
                  : "Preparing the field…"}
              </div>
            </div>
          )}
          {ready && !expanded && view === "Overview" && (
            <div className="pointer-events-none hidden lg:block">
              {["Free above", "Observation boundary", "Sufficient below"].map(
                (label, i) => (
                  <div
                    key={label}
                    style={{ top: 21 + i * 29 + "%" }}
                    className="absolute right-0 flex w-[18%] -translate-y-1/2 items-center gap-3"
                  >
                    <span
                      className={`absolute right-full mr-3 h-px bg-rule-strong before:absolute before:-top-0.5 before:left-0 before:size-[5px] before:rounded-full before:bg-current ${["w-[24%] text-accent", "w-[78%] text-signal", "w-[36%] text-ok"][i]}`}
                    />
                    <span className="font-serif text-lg italic leading-tight text-muted">
                      {label}
                    </span>
                  </div>
                ),
              )}
            </div>
          )}
          {ready && !expanded && (
            <div className="pointer-events-none absolute bottom-[9%] left-0 hidden lg:block">
              <div className={`mb-3 border-b border-rule pb-2 ${small}`}>
                At the boundary
              </div>
              <Legend data={data} />
            </div>
          )}
        </div>
        {status !== "failed" && (
          <>
            <div
              className={
                expanded
                  ? "absolute bottom-5 left-1/2 -translate-x-1/2 bg-paper"
                  : "relative mb-4 grid items-center gap-4 lg:grid-cols-[1fr_auto_1fr]"
              }
            >
              <div className="flex flex-wrap items-center justify-center gap-3 sm:justify-between lg:contents">
                <div
                  className={
                    expanded
                      ? "hidden"
                      : "flex w-fit items-center gap-2 rounded-full border border-rule px-3 py-1.5 font-mono text-[11px] tabular-nums text-muted"
                  }
                >
                  <span
                    className={`size-1.5 rounded-full ${paused ? "bg-signal" : "bg-ok"}`}
                  />
                  WASM {data?.ms.toFixed(2) ?? "—"} ms{" "}
                  <span className="text-rule-strong">/</span>{" "}
                  {paused ? "Paused" : (data?.fps ?? "—") + " fps"}{" "}
                  <span className="text-rule-strong">/</span> {count / 1000}k
                </div>
                <div
                  className="flex items-center rounded-sm border border-rule p-0.5 font-mono"
                  role="group"
                  aria-label="Camera"
                >
                  {views.map((name) => (
                    <Button
                      key={name}
                      className={option}
                      aria-pressed={name === view}
                      title={name === "Waist" ? "Waist close-up" : name}
                      disabled={!ready}
                      onClick={() => {
                        field.current?.view(name);
                        select(name);
                      }}
                    >
                      {name}
                    </Button>
                  ))}
                </div>
              </div>
              <div
                className={
                  expanded
                    ? "hidden"
                    : "hidden items-center justify-end gap-2 text-xs text-muted lg:flex"
                }
              >
                <Rotate3D size={16} /> Drag to orbit · Shift to pan · Scroll to
                zoom
              </div>
              <div className={expanded ? "hidden" : "lg:hidden"}>
                <Legend data={data} />
              </div>
            </div>
            <fieldset
              disabled={!ready}
              className={
                expanded
                  ? "hidden"
                  : "grid grid-cols-2 items-center gap-x-4 gap-y-3 rounded-sm border border-rule bg-surface/50 p-3 sm:p-4 lg:grid-cols-[1fr_1fr_auto_auto] lg:gap-x-6 lg:px-6"
              }
            >
              <legend className="sr-only">Simulation controls</legend>
              <Parameter
                name="Waist aperture"
                value={settings.aperture}
                change={(aperture) => set({ ...settings, aperture })}
              />
              <Parameter
                name="Turbulence"
                value={settings.turbulence}
                change={(turbulence) => set({ ...settings, turbulence })}
              />
              <div className="col-span-2 lg:col-span-1 lg:border-l lg:border-rule lg:pl-6">
                <div className={small}>Observation checks</div>
                <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-2 sm:gap-x-4">
                  {["Balance", "Eligibility", "Signed choice"].map(
                    (name, i) => {
                      const bit = 1 << i;
                      return (
                        <Toggle
                          key={name}
                          pressed={Boolean(checks & bit)}
                          onPressedChange={() =>
                            set({ ...settings, checks: checks ^ bit })
                          }
                          className="flex h-7 cursor-pointer items-center gap-1 text-[11px] sm:gap-1.5 sm:text-xs text-muted aria-pressed:text-ink"
                        >
                          <span
                            className={`grid size-4 place-items-center rounded-xs border ${checks & bit ? "border-accent bg-accent text-paper" : "border-rule-strong bg-paper"}`}
                          >
                            {Boolean(checks & bit) && (
                              <Check size={12} strokeWidth={2.5} />
                            )}
                          </span>
                          {name}
                        </Toggle>
                      );
                    },
                  )}
                </div>
              </div>
              <div className="col-span-2 flex items-center gap-3 lg:col-span-1 lg:block lg:border-l lg:border-rule lg:pl-6">
                <div className={small}>Particles</div>
                <div className="mt-1 flex w-fit rounded-sm border border-rule bg-paper p-0.5 font-mono">
                  {[12000, 32000, 64000].map((n) => (
                    <Button
                      key={n}
                      className={option}
                      aria-pressed={count === n}
                      onClick={() => set({ ...settings, count: n })}
                    >
                      {n / 1000}k
                    </Button>
                  ))}
                </div>
              </div>
            </fieldset>
          </>
        )}
      </div>
    </section>
  );
}
