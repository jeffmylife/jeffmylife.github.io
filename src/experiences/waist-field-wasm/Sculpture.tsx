"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@base-ui/react/button";
import { Slider } from "@base-ui/react/slider";
import { type Experiment, result } from "./studies";
import {
  Activity,
  ArrowDown,
  Orbit,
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
  "inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-sm border border-rule bg-paper px-1.5 font-mono text-xs text-ink sm:px-3 transition-colors hover:border-rule-strong hover:bg-surface disabled:opacity-50";
const option =
  "cursor-pointer rounded-sm px-1 max-[365px]:text-[10px] sm:px-2.5 py-1.5 text-xs text-muted hover:text-ink aria-pressed:bg-accent-soft aria-pressed:text-accent";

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

export function Sculpture({ experiment }: { experiment: Experiment }) {
  const { resolved, ambiguous } = result(experiment);
  const gift =
    experiment.population === "orders" && Boolean(experiment.mask & 1);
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
  const { paused, count } = settings;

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
    field.current?.configure(experiment);
  }, [experiment, ready]);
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
    <>
      <figure
        className={
          expanded
            ? "fixed inset-0 z-50 bg-paper"
            : "relative min-h-[clamp(316px,87vw,420px)] sm:min-h-[420px] lg:col-start-2 lg:row-start-1 lg:row-span-3 lg:min-h-[min(72svh,800px)]"
        }
      >
        <canvas
          ref={canvas}
          tabIndex={ready ? 0 : -1}
          aria-label="3D field. Ambiguous cases orbit the waist. Resolved cases descend. Drag or use arrow keys to orbit, hold Shift to pan, use the wheel or plus and minus keys to zoom."
          className={`absolute inset-0 h-full w-full touch-none cursor-grab outline-accent active:cursor-grabbing ${ready ? "" : "invisible"}`}
        />
        {!ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <Plate className="h-3/5 max-w-full" />
            <div
              role="status"
              className="text-center font-mono text-xs text-muted"
            >
              {status === "failed"
                ? "Static illustration · The 3D field needs WebGL2 and WebAssembly. The audit still works."
                : "Preparing the field…"}
            </div>
          </div>
        )}
        {ready && (
          <>
            <div className="absolute inset-x-0 top-0 flex justify-between gap-1 px-1 sm:px-3 sm:pt-2">
              <div
                className="flex items-center rounded-sm border border-rule bg-paper p-0.5 font-mono"
                role="group"
                aria-label="Camera"
              >
                {views.map((name) => (
                  <Button
                    key={name}
                    className={option}
                    aria-pressed={name === view}
                    title={name === "Waist" ? "Waist close-up" : name}
                    onClick={() => {
                      field.current?.view(name);
                      select(name);
                    }}
                  >
                    {name}
                  </Button>
                ))}
              </div>
              <div className="flex gap-1">
                <Button
                  className={button}
                  onClick={() => set({ ...settings, paused: !paused })}
                  aria-label={paused ? "Play" : "Pause"}
                >
                  {paused ? <Play size={14} /> : <Pause size={14} />}
                </Button>
                <Button
                  className={button}
                  disabled={paused}
                  onClick={() => field.current?.pulse()}
                  aria-label="Pulse"
                  title={
                    paused
                      ? "Play to send a pulse"
                      : "Send a wave through the field"
                  }
                >
                  <Activity size={15} />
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
            </div>
            <figcaption className="pointer-events-none absolute inset-x-0 bottom-1 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-medium tabular-nums sm:bottom-2 sm:gap-x-5 sm:text-sm">
              <span className="flex items-center gap-1 bg-paper/90 text-ok">
                <ArrowDown size={16} /> {resolved.toLocaleString("en-US")}{" "}
                decided <span className="hidden sm:inline">· falls through</span>
              </span>
              <span className="flex items-center gap-1 bg-paper/90 text-accent">
                <Orbit size={16} /> {ambiguous.toLocaleString("en-US")}{" "}
                can&apos;t tell{" "}
                <span className="hidden sm:inline">· circles the waist</span>
              </span>
              {gift && (
                <span className="flex items-center gap-2 bg-paper/90 text-signal">
                  <span className="w-5 border-t border-dashed" /> Gift-card
                  option · unused
                </span>
              )}
            </figcaption>
          </>
        )}
      </figure>
      {ready && !expanded && (
        <fieldset className="order-2 grid grid-cols-2 items-center gap-x-5 gap-y-2 border-t border-rule pt-4 sm:grid-cols-[auto_1fr_1fr] lg:col-span-2 lg:grid-cols-[auto_1fr_1fr_auto] lg:gap-x-10">
          <legend className="col-span-full mb-1 font-mono text-[10px] uppercase tracking-wider text-subtle">
            Display only — counts don&apos;t change
          </legend>
          <div className="col-span-2 flex flex-wrap items-center gap-3 sm:col-span-1">
            <span className={small}>Tracers</span>
            <div
              className="flex rounded-sm border border-rule bg-paper p-0.5 font-mono"
              role="group"
              aria-label="Tracer density"
            >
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
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted sm:col-span-3 lg:col-span-1 lg:flex-col lg:items-end">
            <span className="inline-flex items-center gap-1">
              <Rotate3D size={15} /> Drag to orbit · Shift to pan · Scroll to
              zoom
            </span>
            <span className="font-mono tabular-nums">
              WASM {data?.ms.toFixed(2) ?? "—"} ms ·{" "}
              {paused ? "Paused" : (data?.fps ?? "—") + " fps"}
            </span>
          </div>
        </fieldset>
      )}
    </>
  );
}
