"use client";

import { Button } from "@base-ui/react/button";
import {
  ArrowLeft,
  Compass,
  Download,
  Expand,
  Footprints,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { Game, Quality } from "./game";
import { greatLantern, lights, places } from "./places";
import css from "./night.module.css";

type Screen = "title" | "walk" | "menu" | "error";
const qualities: Record<Quality, string> = { auto: "Auto", smooth: "Smooth", detail: "High detail" };
const brightness = [
  { name: "Dark", value: 0.72 },
  { name: "Default", value: 1 },
  { name: "Brighter", value: 1.56 },
];

function Lantern() {
  return (
    <svg className={css.crest} viewBox="0 0 180 56" fill="none" stroke="currentColor" aria-hidden="true">
      <path d="M8 30H60M120 30h52" strokeWidth=".8" />
      <circle cx="66" cy="30" r="1.7" fill="currentColor" stroke="none" />
      <circle cx="114" cy="30" r="1.7" fill="currentColor" stroke="none" />
      <path d="M90 3v7m-7 0h14m-14 38h14m-7 0v6" />
      <path d="M83 10C72 16 72 42 83 48M97 10c11 6 11 32 0 38M90 10v7m0 24v7" />
      <path d="M90 20c5 6 6 9 6 12a6 6 0 0 1-12 0c0-3 1-6 6-12Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Nocturne({ fullViewport = false }: { fullViewport?: boolean }) {
  const host = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Game | null>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>("title");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [guided, setGuided] = useState(false);
  const [place, setPlace] = useState(0);
  const [caption, setCaption] = useState({ key: 0, value: "", line: "" });
  const [woken, setWoken] = useState(0);
  const [flying, setFlying] = useState(false);
  const [hint, setHint] = useState(false);
  const [awake, setAwake] = useState(true);
  const [muted, setMuted] = useState(false);
  const [quality, setQuality] = useState<Quality>("auto");
  const [light, setLight] = useState(1);
  const [full, setFull] = useState(false);
  const [expandable, setExpandable] = useState(false);
  const [offline, setOffline] = useState(false);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const idle = useRef(0),
    help = useRef(0);
  const walking = screen === "walk";

  function activity(force = false) {
    setAwake(true);
    window.clearTimeout(idle.current);
    idle.current = window.setTimeout(() => setAwake(false), force ? 4450 : 2270);
  }
  function flashHint() {
    setHint(true);
    window.clearTimeout(help.current);
    help.current = window.setTimeout(() => setHint(false), 5800);
  }
  function enter(watch: boolean) {
    if (!ready || !engine.current) return;
    setScreen("walk");
    engine.current.enter(watch);
    activity(true);
    flashHint();
  }
  function resume() {
    setScreen("walk");
    engine.current?.resume();
    activity(true);
  }
  function jump(index: number) {
    setScreen("walk");
    engine.current?.jump(index);
    activity(true);
    setHint(false);
  }
  function toggleGuide() {
    if (screen === "menu") resume();
    engine.current?.setGuide(!guided);
    activity(true);
    flashHint();
  }
  function mute() {
    const next = !muted;
    setMuted(next);
    engine.current?.mute(next);
    activity();
  }
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void host.current?.requestFullscreen?.().catch(() => {});
  }
  function settings(q: Quality, b: number) {
    setQuality(q);
    setLight(b);
    engine.current?.settings(q, brightness[b].value);
  }
  function announce(value: string, line = "") {
    setCaption((prev) => ({ key: prev.key + 1, value, line }));
  }
  function restart() {
    setWoken(0);
    setScreen("walk");
    engine.current?.restart();
    activity(true);
    flashHint();
  }
  const arrive = useEffectEvent((index: number) => {
    setPlace(index);
    const left = lights.length - 1 - woken;
    const waiting = index === greatLantern && left > 0;
    announce(
      places[index].name,
      waiting ? `It will wake after ${left === 1 ? "one more light" : `${left} more lights`}.` : "",
    );
  });
  const shortcut = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || walking) return;
    if (!fullViewport && !host.current?.contains(document.activeElement)) return;
    if (e.code === "KeyM") mute();
    if (e.code === "KeyF" && expandable) fullscreen();
    if (e.code === "Escape" && screen === "menu") {
      e.preventDefault();
      resume();
      return;
    }
    if (e.target instanceof Element && e.target.closest("button,a")) return;
    if (screen === "title" && ready && (e.code === "Enter" || e.code === "Space")) {
      e.preventDefault();
      enter(e.code === "Space");
    }
  });
  const soundKey = useEffectEvent(() => mute());
  const fullKey = useEffectEvent(() => fullscreen());
  const syncMute = useEffectEvent((game: Game) => game.mute(muted));

  useEffect(() => {
    if (screen === "menu") resumeButton.current?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    const abort = new AbortController();
    const surface = canvas.current!;
    const onKey = (e: KeyboardEvent) => shortcut(e);
    const onFull = () => setFull(document.fullscreenElement === host.current);
    document.addEventListener("fullscreenchange", onFull);
    window.addEventListener("keydown", onKey);
    function fail(e: unknown) {
      if (abort.signal.aborted) return;
      setError(
        e instanceof Error ? e.message : "The walk couldn’t load. Check the connection and try again.",
      );
      setScreen("error");
    }
    void import("./game")
      .then(async ({ load }) => {
        if (abort.signal.aborted) return;
        const walk = await load(
          surface,
          {
            pause: () => setScreen("menu"),
            guide: (on, finished) => {
              setGuided(on);
              if (finished) activity(true);
            },
            location: (index) => arrive(index),
            woke: (light, count) => {
              setWoken(count);
              announce("", lights[light].line);
            },
            flight: (on, landed) => {
              setFlying(on);
              if (landed) {
                setPlace(0);
                announce("Good morning", "The ruins are yours to wander.");
                activity(true);
              }
            },
            activity: () => activity(),
            sound: () => soundKey(),
            full: () => fullKey(),
            error: fail,
          },
          abort.signal,
        );
        if (abort.signal.aborted) {
          walk.dispose();
          return;
        }
        engine.current = walk;
        syncMute(walk);
        setOffline(location.protocol === "file:");
        setExpandable(!!document.fullscreenEnabled && typeof host.current?.requestFullscreen === "function");
        // Warm the menu only after the scene has its textures. Opening
        // Places then needs no round trip, even on the first visit.
        setThumbs(
          places.map((_, i) => {
            const image = new Image();
            image.decoding = "async";
            image.fetchPriority = "low";
            image.src = walk.thumbnail(i);
            return image.src;
          }),
        );
        setReady(true);
      })
      .catch(fail);
    return () => {
      abort.abort();
      engine.current?.dispose();
      engine.current = null;
      window.clearTimeout(idle.current);
      window.clearTimeout(help.current);
      document.removeEventListener("fullscreenchange", onFull);
      window.removeEventListener("keydown", onKey);
    };
  }, [attempt]);

  return (
    <section
      className={css.game}
      ref={host}
      data-ashen=""
      data-full={fullViewport}
      data-mode={screen}
      data-awake={awake}
      data-flying={flying}
      aria-label="Nocturne, a walk from night into morning"
    >
      <canvas
        key={attempt}
        ref={canvas}
        tabIndex={walking ? 0 : -1}
        aria-label="3D walk. Click the path or use W A S D to move. Drag or scroll to look. Space toggles the guide. Escape opens the menu."
      />
      {screen === "title" && (
        <div className={css.title} data-ready={ready}>
          <div className={css.wordmark}>
            <Lantern />
            <p className={css.kicker}>Ashen Vespers</p>
            <h1>Nocturne</h1>
            {!ready ? (
              <p className={css.loading} role="status">
                Lighting the way…
              </p>
            ) : (
              <div className={css.start}>
                <Button className={css.mainButton} onClick={() => enter(false)}>
                  <Compass size={17} />
                  Explore
                </Button>
                <Button className={css.altButton} onClick={() => enter(true)}>
                  <Play size={15} />
                  Guided walk
                </Button>
              </div>
            )}
          </div>
          {ready && (
            <p className={css.bottomLine}>Eight lights are asleep in the ruins. Walk close to wake them.</p>
          )}
        </div>
      )}
      {walking && (
        <>
          <div className={css.arrival} key={caption.key} aria-live="polite">
            {caption.value && <span>{caption.value}</span>}
            {caption.line && <em>{caption.line}</em>}
          </div>
          {!flying && (
            <div className={css.lights} role="img" aria-label={`${woken} of ${lights.length} lights awake`}>
              {lights.map((_, i) => (
                <i key={i} data-lit={i < woken} />
              ))}
            </div>
          )}
          {flying && (
            <div className={css.skip}>
              <span className={css.desktop}>Press any key to land</span>
              <span className={css.touch}>Tap to land</span>
            </div>
          )}
          {hint && !flying && (
            <div className={css.hint}>
              <span className={css.desktop}>
                {guided
                  ? "Move or drag to take over · Space to stop"
                  : "Click or use W A S D to walk · Drag or scroll to look · Follow the small star"}
              </span>
              <span className={css.touch}>
                {guided ? "Drag to take over" : "Tap to walk · Drag to look · Follow the star"}
              </span>
            </div>
          )}
        </>
      )}
      {screen === "menu" && (
        <div className={css.overlay}>
          <div className={css.menu}>
            <p className={css.kicker}>Nocturne</p>
            <h2>Places</h2>
            <div className={css.places}>
              {places.map(({ name }, i) => (
                <Button
                  key={name}
                  className={css.place}
                  aria-current={i === place ? "location" : undefined}
                  onClick={() => jump(i)}
                >
                  <span style={{ backgroundImage: `url("${thumbs[i]}")` }} />
                  {name}
                </Button>
              ))}
            </div>
            <div className={css.options}>
              <div role="group" aria-label="Graphics">
                <strong>Graphics</strong>
                {(Object.keys(qualities) as Quality[]).map((key) => (
                  <Button key={key} aria-pressed={key === quality} onClick={() => settings(key, light)}>
                    {qualities[key]}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Brightness">
                <strong>Light</strong>
                {brightness.map(({ name }, i) => (
                  <Button key={name} aria-pressed={i === light} onClick={() => settings(quality, i)}>
                    {name}
                  </Button>
                ))}
              </div>
            </div>
            <div className={css.instructions}>
              <span className={css.desktop}>
                Click to walk or use W A S D. Drag or scroll to look. Use the arrow keys to walk and turn.
                Hold Shift to walk faster.
              </span>
              <span className={css.touch}>
                Tap a path to walk. Drag on the left to move and on the right to look.
              </span>
            </div>
            <div className={css.start}>
              <Button ref={resumeButton} className={css.mainButton} onClick={resume}>
                Resume
              </Button>
              <Button className={css.altButton} onClick={toggleGuide}>
                {guided ? (
                  <>
                    <Footprints size={16} />
                    Walk freely
                  </>
                ) : (
                  <>
                    <Play size={15} />
                    Guided walk
                  </>
                )}
              </Button>
              {woken > 0 && (
                <Button className={css.altButton} onClick={restart}>
                  <RotateCcw size={15} />
                  Begin again
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {screen === "error" && (
        <div className={css.error} role="alert">
          <Lantern />
          <h2>Nocturne</h2>
          <p>{error}</p>
          <Button
            className={css.mainButton}
            onClick={() => {
              setAttempt((n) => n + 1);
              setReady(false);
              setScreen("title");
              setMuted(false);
              setWoken(0);
              setFlying(false);
              setLight(1);
              setQuality("auto");
            }}
          >
            Try again
          </Button>
        </div>
      )}
      <div className={css.top} onPointerEnter={() => activity()} onFocus={() => activity(true)}>
        {!walking && !offline && fullViewport && (
          <Link href="/lab" className={css.back}>
            <ArrowLeft size={17} />
            Lab
          </Link>
        )}
        <div className={css.controls}>
          {!walking && !offline && ready && (
            <a
              href="/nocturne.html"
              className={css.download}
              download="nocturne.html"
              aria-label="Download for offline play"
              title="Download for offline play"
            >
              <Download />
            </a>
          )}
          {walking && !flying && (
            <Button
              onClick={toggleGuide}
              aria-label={guided ? "Stop guided walk" : "Start guided walk"}
              title="Toggle guided walk (Space)"
            >
              {guided ? <Pause /> : <Play />}
            </Button>
          )}
          <Button
            onClick={mute}
            aria-label={muted ? "Unmute" : "Mute"}
            title={muted ? "Unmute (M)" : "Mute (M)"}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </Button>
          {expandable && (
            <Button
              onClick={fullscreen}
              aria-label={full ? "Exit fullscreen" : "Fullscreen"}
              title="Toggle fullscreen (F)"
            >
              {full ? <Minimize /> : <Expand />}
            </Button>
          )}
          {walking && (
            <Button
              className={css.pause}
              onClick={() => engine.current?.pause()}
              aria-label="Places and settings"
              title="Places and settings (Esc)"
            >
              <Compass />
              <span>Places</span>
            </Button>
          )}
          {screen === "menu" && (
            <Button onClick={resume} aria-label="Close menu">
              <X />
            </Button>
          )}
        </div>
      </div>
      <noscript>This walk requires JavaScript and WebGL 2.</noscript>
    </section>
  );
}
