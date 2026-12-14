"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@base-ui/react/button";
import { Slider } from "@base-ui/react/slider";
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  ChevronRight,
  CornerDownLeft,
  Crosshair,
  Diamond,
  Focus,
  Gamepad2,
  Keyboard,
  Maximize,
  Minimize,
  MoveUp,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Input } from "./abi.mjs";
import { openGame, type Game, type Mode, type Run } from "./game";
import type { TrackState } from "./music";
import css from "./game.module.css";

const desktop = [
  ["Aim", "Mouse / Arrows"],
  ["Fire", "Left click / 1"],
  ["Move", "W A S D"],
  ["Seal", "Right click / 2"],
  ["Jump", "Space"],
  ["Hold to slow time", "Shift / E"],
  ["Pause", "Esc / P"],
  ["Mute", "M"],
];
const mobile = [
  ["Aim", "Swipe"],
  ["Fire", "Hold crosshair"],
  ["Move", "Left stick"],
  ["Seal", "Diamond"],
  ["Jump", "Up arrow"],
  ["Slow time", "Hold focus"],
];
const gamepad = [
  ["Aim", "Right stick"],
  ["Fire", "RT / R2"],
  ["Move", "Left stick / D-pad"],
  ["Seal", "LT / L2"],
  ["Jump", "A / Cross"],
  ["Hold to slow time", "LB / L1"],
  ["Pause or resume", "Start"],
];

function Bindings({ keys, brief = false }: { keys: string[][]; brief?: boolean }) {
  return (
    <dl className={brief ? css.quick : undefined} aria-label="How to play">
      {(brief ? keys.slice(0, 4) : keys).map(([name, key]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>
            <kbd>{key}</kbd>
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Controls({
  keys,
  sensitivity,
  change,
  volume,
  music,
}: {
  keys: string[][];
  sensitivity: number;
  change(value: number): void;
  volume: number;
  music(value: number): void;
}) {
  return (
    <div className={css.guide}>
      <h2>Controls</h2>
      <Bindings keys={keys} />
      <p>
        Hit the glowing core for triple damage. Seal a blob, then shoot the glass to shatter nearby targets.
        {keys === mobile && " Drag the fire button to aim as you shoot."}
      </p>
      <p>
        Leave pink circles before lightning strikes. Jump the amber sweep or take a side ramp. Hit the Crown’s
        moving core or seal it and shoot the glass.
      </p>
      <Slider.Root min={25} max={250} step={5} value={sensitivity} onValueChange={change}>
        <div className={css.sliderLabel}>
          <Slider.Label>Aim sensitivity</Slider.Label>
          <span>{(sensitivity / 100).toFixed(2)}×</span>
        </div>
        <Slider.Control className={css.slider}>
          <Slider.Track className={css.track}>
            <Slider.Indicator />
          </Slider.Track>
          <Slider.Thumb className={css.thumb} aria-label="Aim sensitivity" />
        </Slider.Control>
      </Slider.Root>
      <Slider.Root min={0} max={100} step={5} value={volume} onValueChange={music}>
        <div className={css.sliderLabel}>
          <Slider.Label>Music volume</Slider.Label>
          <span>{volume ? `${volume}%` : "Off"}</span>
        </div>
        <Slider.Control className={css.slider}>
          <Slider.Track className={css.track}>
            <Slider.Indicator />
          </Slider.Track>
          <Slider.Thumb className={css.thumb} aria-label="Music volume" />
        </Slider.Control>
      </Slider.Root>
    </div>
  );
}

function LiveHUD({
  pause,
  toggle,
  muted,
  pad,
}: {
  pause(): void;
  toggle(): void;
  muted: boolean;
  pad: boolean;
}) {
  return (
    <div className={css.hud}>
      <div className={css.scoreboard}>
        <div>
          <span>Score</span>
          <strong data-hud="score">00000</strong>
        </div>
        <div>
          <span>Wave</span>
          <strong>
            <b data-hud="wave">01</b>
            <small> / 05</small>
          </strong>
        </div>
        <div className={css.remaining}>
          <span>Left</span>
          <strong data-hud="remaining">5</strong>
        </div>
        <div>
          <span>
            Gate <b className={css.detail}>integrity</b>
          </span>
          <div className={css.integrity} role="img" aria-label="Gate integrity 5 of 5" data-hud="integrity">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      </div>
      <div className={css.gameTools}>
        <Button aria-label={muted ? "Unmute (M)" : "Mute (M)"} onClick={toggle}>
          {muted ? <VolumeX /> : <Volume2 />}
        </Button>
        <Button aria-label="Pause game" onClick={pause}>
          <Pause size={16} fill="currentColor" />
          <span>{pad ? "Start" : "Esc"}</span>
        </Button>
      </div>
      <div className={css.reticle} data-hud="reticle" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
        <b />
      </div>
      <div className={css.notice} data-hud="message" role="status" />
      <canvas width={204} height={242} aria-label="Arena radar" className={css.radar} data-hud="radar" />
      <div className={css.boss} data-hud="boss" hidden>
        <span>Crown · Hit core</span>
        <div>
          <i data-hud="bossMeter" />
        </div>
      </div>
      <div className={css.incoming} data-hud="incoming" hidden>
        <strong data-hud="order" role="status" />
        <span data-hud="countdown" />
        <i data-hud="timer" />
      </div>
      <div className={css.lesson} data-hud="lesson" hidden />
      <div className={css.reward}>
        <strong data-hud="points" hidden />
        <span data-hud="streak" hidden />
      </div>
      <div className={css.critical} data-hud="critical" hidden>
        Core ×3
      </div>
      <div className={css.warning} data-hud="danger" hidden>
        <ChevronRight size={36} />
      </div>
      <div className={css.charges}>
        <div>
          <Focus />
          Focus <kbd>{pad ? "LB" : "Shift"}</kbd>
          <span>
            <i data-hud="focus" />
          </span>
        </div>
        <div>
          <Diamond />
          Seal <kbd>{pad ? "LT" : "RMB / 2"}</kbd>
          <span>
            <i data-hud="seal" />
          </span>
        </div>
      </div>
      <div className={css.touch}>
        <div className={css.stick} data-stick>
          <i />
        </div>
        <Button data-action={Input.jump} aria-label="Jump">
          <MoveUp />
        </Button>
        <Button data-action={Input.focus} aria-label="Hold to focus">
          <Focus />
        </Button>
        <Button data-action={Input.seal} aria-label="Seal">
          <Diamond />
        </Button>
        <Button data-action={Input.pulse} aria-label="Kinetic pulse">
          <Crosshair />
        </Button>
      </div>
    </div>
  );
}

function Logo() {
  return (
    <h1 className={css.title}>
      <span>
        Soft
        <svg viewBox="0 0 88 76" fill="currentColor" aria-hidden="true">
          <path d="M0 0h16l24 38-24 38H0l24-38zm24 0h16l24 38-24 38H24l24-38zm24 0h16l24 38-24 38H48l24-38z" />
        </svg>
      </span>
      <span>Breach</span>
    </h1>
  );
}

export default function SoftBreach({ fullViewport = false }: { fullViewport?: boolean }) {
  const root = useRef<HTMLElement>(null);
  const game = useRef<Game | null>(null);
  const [mode, setMode] = useState<Mode>("loading");
  const [settings, setSettings] = useState(false);
  const [muted, setMuted] = useState(false);
  const [track, setTrack] = useState<TrackState>("idle");
  const [volume, setVolume] = useState(55);
  const [sensitivity, setSensitivity] = useState(100);
  const [touch, setTouch] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [canExpand, setCanExpand] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Run>({
    score: 0,
    wave: 1,
    kills: 0,
    accuracy: 0,
    cores: 0,
    dodges: 0,
    cause: 0,
  });
  const [pad, setPad] = useState(false);
  const [best, setBest] = useState(0);
  const preferences = useRef({ muted: false, sensitivity: 100, volume: 55 });
  const toggleMute = useCallback(() => {
    const value = !preferences.current.muted;
    preferences.current.muted = value;
    setMuted(value);
    game.current?.mute(value);
    try {
      localStorage.setItem("soft-breach-muted", String(value));
    } catch {}
  }, []);
  function changeSensitivity(value: number) {
    preferences.current.sensitivity = value;
    setSensitivity(value);
    game.current?.sensitivity(value / 100);
    try {
      localStorage.setItem("soft-breach-sensitivity", String(value));
    } catch {}
  }
  function music(value: number) {
    preferences.current.volume = value;
    setVolume(value);
    game.current?.music(value / 100);
    try {
      localStorage.setItem("soft-breach-music", String(value));
    } catch {}
  }

  const confirm = useEffectEvent(() => {
    if (!fullViewport || mode === "failed" || mode === "loading" || mode === "playing") return;
    if (settings) setSettings(false);
    else game.current?.start(mode !== "paused", true);
  });

  useEffect(() => {
    const element = root.current!;
    const controller = new AbortController();
    const { signal } = controller;
    function lost() {
      controller.abort();
      game.current = null;
      setMode("failed");
      setSettings(false);
    }
    function change(next: Mode, run: Run) {
      setMode(next);
      setSettings(false);
      setFallback(false);
      setResult(run);
      const { score } = run;
      if (next === "clear" || next === "breached") {
        setBest((current) => Math.max(current, score));
        try {
          if (score > Number(localStorage.getItem("soft-breach-best"))) {
            localStorage.setItem("soft-breach-best", String(score));
          }
        } catch {}
      }
    }
    document.addEventListener(
      "fullscreenchange",
      () => {
        setExpanded(document.fullscreenElement === element);
      },
      { signal },
    );
    openGame(element, signal, {
      change,
      lost,
      controller: setPad,
      confirm: () => confirm(),
      toggleMute,
      soundtrack: setTrack,
      fallback: () => setFallback(true),
    })
      .then((session) => {
        if (signal.aborted) return;
        game.current = session;
        setTouch(matchMedia("(pointer: coarse)").matches);
        setCanExpand(document.fullscreenEnabled);
        try {
          const value = Number(localStorage.getItem("soft-breach-sensitivity"));
          if (value >= 25 && value <= 250) preferences.current.sensitivity = value;
          const music = localStorage.getItem("soft-breach-music");
          if (music !== null && +music >= 0 && +music <= 100) preferences.current.volume = +music;
          preferences.current.muted = localStorage.getItem("soft-breach-muted") === "true";
          setBest(Number(localStorage.getItem("soft-breach-best")) || 0);
        } catch {}
        const prefs = preferences.current;
        setSensitivity(prefs.sensitivity);
        setMuted(prefs.muted);
        setVolume(prefs.volume);
        setTrack("idle");
        session.music(prefs.volume / 100);
        session.mute(prefs.muted);
        session.sensitivity(prefs.sensitivity / 100);
        setMode("ready");
      })
      .catch(() => {
        if (!signal.aborted) lost();
      });
    return () => {
      controller.abort();
      game.current = null;
    };
  }, [attempt, toggleMute]);

  useEffect(() => {
    if (!fallback) return;
    const id = window.setTimeout(() => setFallback(false), 4800);
    return () => window.clearTimeout(id);
  }, [fallback]);

  useEffect(() => {
    if (mode === "playing" || mode === "loading" || mode === "failed") return;
    function shortcut(event: KeyboardEvent) {
      if (event.code === "Escape" && settings) setSettings(false);
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.code === "KeyM" && !event.repeat && fullViewport) toggleMute();
      if (event.target !== document.body && event.target !== root.current?.querySelector("canvas")) return;
      if (event.code === "Enter" && !event.repeat && !settings && fullViewport) {
        event.preventDefault();
        game.current?.start(mode !== "paused", touch);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [mode, settings, fullViewport, touch, toggleMute]);

  const ready = mode === "ready" || mode === "loading";
  const live = mode === "playing";
  const paused = mode === "paused";
  const failed = mode === "failed";
  const listening = track === "playing" || track === "loading";
  const bindings = pad ? gamepad : touch ? mobile : desktop;
  function preview() {
    if (muted) toggleMute();
    if (volume === 0) music(55);
    game.current?.preview(!listening);
  }
  const enter = () => game.current?.start(!paused, touch);
  const leave = () => {
    if (settings) setSettings(false);
    else game.current?.home();
  };
  return (
    <section
      ref={root}
      className={`${css.game} dark`}
      aria-label="Soft Breach"
      data-full={fullViewport}
      data-mode={mode}
      data-touch={touch}
      data-controller={pad}
    >
      <canvas key={attempt} tabIndex={-1} aria-label="Soft Breach rooftop arena" />
      <LiveHUD pause={() => game.current?.pause()} toggle={toggleMute} muted={muted} pad={pad} />
      {fallback && live && <div className={css.hint}>Free cursor · Move the mouse or use arrows to aim</div>}
      {!live && (
        <>
          <div className={css.panel} />
          <div className={css.top}>
            {(ready && !settings) || failed ? (
              <Link href="/lab" aria-label="Back to the lab">
                <ArrowLeft />
                Lab
              </Link>
            ) : (
              <Button onClick={leave}>
                <ArrowLeft />
                {settings ? "Back" : "Main menu"}
              </Button>
            )}
            <div className={css.tools}>
              <Button onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} title="Sound (M)">
                {muted ? <VolumeX /> : <Volume2 />}
              </Button>
              {canExpand && (
                <Button
                  aria-label={expanded ? "Exit fullscreen" : "Fullscreen"}
                  onClick={() => {
                    const request = expanded ? document.exitFullscreen() : root.current?.requestFullscreen();
                    request?.catch(() => setCanExpand(false));
                  }}
                >
                  {expanded ? <Minimize /> : <Maximize />}
                </Button>
              )}
            </div>
          </div>
          <div className={css.menu}>
            {failed ? (
              <div className={css.failure}>
                <Logo />
                <p>
                  This arena needs WebGL2 and WebAssembly. Check that graphics acceleration is enabled, or try
                  again in another browser.
                </p>
                <Button
                  className={css.primary}
                  onClick={() => {
                    setMode("loading");
                    setAttempt((i) => i + 1);
                  }}
                >
                  <RotateCcw size={17} />
                  Retry
                </Button>
              </div>
            ) : settings ? (
              <>
                <Controls
                  keys={bindings}
                  sensitivity={sensitivity}
                  change={changeSensitivity}
                  volume={volume}
                  music={music}
                />
                <Button className={css.primary} onClick={leave}>
                  <X size={17} />
                  Done
                </Button>
              </>
            ) : (
              <>
                {ready ? (
                  <>
                    <div className={css.kicker}>
                      <span />
                      Soft-body FPS
                    </div>
                    <Logo />
                    <p className={css.intro}>
                      Defend the Commit Gate for five waves. Hit glowing cores for triple damage.
                    </p>
                    <Bindings keys={bindings} brief />
                  </>
                ) : (
                  <>
                    <div className={css.kicker}>
                      <span />
                      Soft Breach · Wave {result.wave} / 5
                    </div>
                    <h2 className={css.result}>
                      {paused ? "Paused" : mode === "clear" ? "Gate held" : "Gate breached"}
                    </h2>
                    <p className={css.summary}>
                      {result.score.toLocaleString("en-US")} points · {result.kills} stopped
                    </p>
                    {paused ? (
                      <Bindings keys={bindings} brief />
                    ) : (
                      <div className={css.debrief}>
                        <span>
                          <b>{result.accuracy}%</b> Accuracy
                        </span>
                        <span>
                          <b>{result.cores}</b> Core hits
                        </span>
                        <span>
                          <b>{result.dodges}</b> Dodges
                        </span>
                      </div>
                    )}
                    {mode === "breached" && (
                      <p className={css.reason}>
                        {result.cause === 1
                          ? "Lightning hit you. Move outside the pink circle before it closes."
                          : result.cause === 2
                            ? "The sweep hit you. Jump or use the high lanes on either side."
                            : result.cause === 3
                              ? "The Crown reached the gate. Seal it, then shoot the glass to break its armor."
                              : "A payload slipped through. Slow time to catch the fast ones."}
                      </p>
                    )}
                  </>
                )}
                <div className={css.actions}>
                  <Button
                    className={css.primary}
                    onClick={enter}
                    disabled={mode === "loading"}
                    aria-label={ready ? "Enter arena" : paused ? "Resume" : "Play again"}
                  >
                    <Play size={16} fill="currentColor" />
                    {mode === "loading"
                      ? "Loading…"
                      : ready
                        ? "Enter arena"
                        : paused
                          ? "Resume"
                          : "Play again"}
                    {pad && fullViewport ? (
                      <kbd>A</kbd>
                    ) : (
                      !touch &&
                      fullViewport && (
                        <kbd>
                          <CornerDownLeft size={14} />
                        </kbd>
                      )
                    )}
                  </Button>
                  <Button className={css.secondary} onClick={() => setSettings(true)}>
                    {pad ? <Gamepad2 /> : touch ? <SlidersHorizontal /> : <Keyboard />}Controls
                  </Button>
                  {paused && (
                    <Button className={css.secondary} onClick={() => game.current?.start(true, touch)}>
                      <RotateCcw />
                      Restart
                    </Button>
                  )}
                </div>
                {ready && (
                  <Button
                    className={css.trackButton}
                    onClick={preview}
                    disabled={mode === "loading"}
                    aria-label={listening ? "Pause Rain Protocol" : "Play Rain Protocol"}
                  >
                    {listening ? <Pause size={16} /> : <AudioLines size={18} />}
                    <strong>Rain Protocol</strong>
                    <span>
                      {track === "unavailable"
                        ? "Retry music"
                        : track === "loading"
                          ? "Loading…"
                          : listening
                            ? "Playing"
                            : "Synthwave"}
                    </span>
                  </Button>
                )}
                {best > 0 && !paused && (
                  <div className={css.best}>Best score · {best.toLocaleString("en-US")}</div>
                )}
              </>
            )}
          </div>
          <div className={css.foot}>
            <Link href="/research/free-above-sufficient-below">
              The research behind the game <ArrowUpRight size={15} />
            </Link>
          </div>
        </>
      )}
      <div className={css.stats} data-hud="stats" hidden>
        <span>
          <i />
          WASM <b data-hud="cost" /> ms
        </span>
        <span>
          <b data-hud="nodes" /> vertices
        </span>
        <span>
          <b data-hud="constraints" /> constraints
        </span>
        <span>
          <b data-hud="fps" /> FPS
        </span>
      </div>
      <noscript>Enable JavaScript to play Soft Breach.</noscript>
    </section>
  );
}
