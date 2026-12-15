"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@base-ui/react/button";
import { Bindings, Controls, desktop, mobile, gamepad } from "./ControlGuide";
import { LiveHUD } from "./LiveHUD";
import {
  ArrowLeft,
  ArrowUpRight,
  AudioLines,
  CornerDownLeft,
  Grid3x3,
  Medal,
  Shuffle,
  Gamepad2,
  Keyboard,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { boards, number, remix, medal, type RecordBook } from "./boards";
import type { PadCommand } from "./gamepad";
import { FinishTools } from "./FinishTools";
import { readChallenge, goal, verdict, type Challenge } from "./challenge";
import { BoardPicker } from "./BoardPicker";
import { openGame, type Game, type Mode, type Run } from "./game";
import type { TrackState } from "./music";
import css from "./game.module.css";

function seedFor(board: number, shared?: Challenge | null) {
  if (shared?.board === board) return shared.seed;
  return board === remix ? Math.floor(Math.random() * 0xfffffe) + 1 : 1;
}
const progressKey = "soft-breach-trick-shots";
const initial: Run = {
  board: 0,
  score: 0,
  par: 1,
  shots: 0,
  chain: 0,
  pops: 0,
  banks: 0,
  seed: 1,
  canReplay: false,
};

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
  const [result, setResult] = useState<Run>(initial);
  const [pad, setPad] = useState(false);
  const [records, setRecords] = useState<RecordBook>({});
  const [frozen, setFrozen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [selected, setSelected] = useState(0);
  const [resumeBoard, setResumeBoard] = useState(0);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const wins = useRef<RecordBook>({});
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

  const ready = mode === "loading" || mode === "ready";
  const paused = mode === "paused";
  const next = ready ? resumeBoard : paused ? result.board : Math.min(remix, result.board + 1);
  const invite = ready && challenge?.board === next ? challenge : null;
  useEffect(() => {
    const id = choosing ? selected : (invite?.board ?? -1);
    game.current?.inspect(id, seedFor(id, challenge));
  }, [choosing, selected, invite, challenge]);
  function launch(id: number, resume = false, retry = false, controller = false) {
    const shared = ready && challenge?.board === id;
    const seed = resume || retry ? result.seed : seedFor(id, shared ? challenge : null);
    if (!shared && !resume && !retry) setChallenge(null);
    game.current?.start(id, seed, touch || controller, resume);
  }
  function freeze() {
    setFrozen(game.current?.freeze() ?? false);
  }
  function selectBoard(delta: number) {
    const id = (selected + delta + boards.length) % boards.length;
    setSelected(id);
    root.current?.querySelector<HTMLButtonElement>(`[data-board="${id}"]`)?.focus();
  }
  const padMenu = useEffectEvent((command: PadCommand) => {
    if (!fullViewport || mode === "failed" || mode === "loading" || mode === "playing") return;
    if (mode === "replay") {
      if (command === "back") game.current?.exitReplay();
      else if (command === "select") freeze();
      else if (typeof command === "number") game.current?.orbit(command * 0.23, 0);
      return;
    }
    if (settings) {
      if (command === "back" || command === "select") setSettings(false);
      return;
    }
    if (command === "back") {
      if (choosing) setChoosing(false);
      else if (!ready) game.current?.home();
    } else if (command === "select") launch(choosing ? selected : next, !choosing && paused, false, true);
    else if (command === "retry" && !ready && !choosing) launch(result.board, false, true, true);
    else if (command === "boards" || typeof command === "number") {
      if (!choosing) setChoosing(true);
      else if (typeof command === "number") selectBoard(command);
    }
  });

  useEffect(() => {
    const element = root.current!;
    const controller = new AbortController();
    const { signal } = controller;
    function lost() {
      controller.abort();
      game.current = null;
      setMode("failed");
      setChoosing(false);
      setSettings(false);
    }
    function change(next: Mode, run: Run) {
      setMode(next);
      setFrozen(false);
      setSettings(false);
      setFallback(false);
      setResult(run);
      setChoosing(false);
      if (next === "clear") {
        const old = wins.current[run.board];
        if (!old || old.shots > run.shots || (old.shots === run.shots && old.score < run.score)) {
          wins.current = {
            ...wins.current,
            [run.board]: { shots: run.shots, score: run.score, par: run.par },
          };
          setRecords(wins.current);
          try {
            localStorage.setItem(progressKey, JSON.stringify(wins.current));
          } catch {}
        }
        setSelected(Math.min(remix, run.board + 1));
        setResumeBoard(Math.min(remix, run.board + 1));
      } else if (next === "playing") setSelected(run.board);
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
      menu: (command) => padMenu(command),
      toggleMute,
      soundtrack: setTrack,
      fallback: () => setFallback(true),
    })
      .then((session) => {
        if (signal.aborted) return;
        game.current = session;
        setTouch(matchMedia("(pointer: coarse)").matches);
        setCanExpand(document.fullscreenEnabled);
        const shared = fullViewport ? readChallenge(location.hash) : null;
        setChallenge(shared);
        try {
          const value = Number(localStorage.getItem("soft-breach-sensitivity"));
          if (value >= 25 && value <= 250) preferences.current.sensitivity = value;
          const music = localStorage.getItem("soft-breach-music");
          if (music !== null && +music >= 0 && +music <= 100) preferences.current.volume = +music;
          preferences.current.muted = localStorage.getItem("soft-breach-muted") === "true";
          const book = JSON.parse(localStorage.getItem(progressKey) || "{}");
          if (book && typeof book === "object") {
            for (let i = 0; i < remix + 1; i++) {
              const best = book[i];
              if (
                best &&
                Number.isInteger(best.shots) &&
                Number.isInteger(best.par) &&
                Number.isInteger(best.score)
              )
                wins.current[i] = best;
            }
            setRecords(wins.current);
            const first = boards.findIndex((_, i) => !wins.current[i]);
            setSelected(first < 0 ? 0 : first);
            setResumeBoard(first < 0 ? 0 : first);
          }
        } catch {}
        if (shared) {
          setSelected(shared.board);
          setResumeBoard(shared.board);
        }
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
  }, [attempt, toggleMute, fullViewport]);

  useEffect(() => {
    if (!fallback) return;
    const id = window.setTimeout(() => setFallback(false), 4800);
    return () => window.clearTimeout(id);
  }, [fallback]);

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (
      mode === "playing" ||
      mode === "loading" ||
      mode === "failed" ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.repeat
    )
      return;
    if (mode === "replay") {
      if (event.code === "Escape" || event.code === "Enter") game.current?.exitReplay();
      else if (event.code === "Space") {
        event.preventDefault();
        freeze();
      } else if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
        event.preventDefault();
        game.current?.orbit(event.code === "ArrowLeft" ? -0.25 : 0.25, 0);
      }
      return;
    }
    if (event.code === "Escape") {
      setSettings(false);
      setChoosing(false);
      return;
    }
    if (!fullViewport) return;
    if (event.code === "KeyM") toggleMute();
    if (settings) return;
    if (choosing && event.code.startsWith("Arrow")) {
      const delta =
        event.code === "ArrowDown" ? 3 : event.code === "ArrowUp" ? -3 : event.code === "ArrowLeft" ? -1 : 1;
      event.preventDefault();
      selectBoard(delta);
      return;
    }
    if (event.target !== document.body && event.target !== root.current?.querySelector("canvas")) return;
    if (event.code === "KeyV" && mode === "clear" && !choosing) game.current?.watch();
    if (event.code === "KeyR" && !ready && !choosing) launch(result.board, false, true);
    if (event.code === "Enter") {
      event.preventDefault();
      launch(choosing ? selected : next, !choosing && paused);
    }
  });
  useEffect(() => {
    const handle = (event: KeyboardEvent) => shortcut(event);
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, []);
  const live = mode === "playing";
  const failed = mode === "failed";
  const listening = track === "playing" || track === "loading";
  const bindings = pad ? gamepad : touch ? mobile : desktop;
  function preview() {
    if (muted) toggleMute();
    if (volume === 0) music(55);
    game.current?.preview(!listening);
  }
  const enter = () => launch(next, paused);
  const retry = () => launch(result.board, false, true);
  const award = medal(result.shots, result.par);
  const progress = boards.slice(0, remix).reduce((count, _, i) => count + Number(!!records[i]), 0);
  const action =
    mode === "loading"
      ? "Loading…"
      : invite
        ? "Play"
        : paused
          ? "Resume"
          : next === remix
            ? ready
              ? "Play Remix"
              : "New remix"
            : ready
              ? next === 0
                ? "Play"
                : "Continue"
              : "Next board";
  const leave = () => {
    if (settings) setSettings(false);
    else if (choosing) setChoosing(false);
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
      data-screen={choosing ? "boards" : settings ? "controls" : "default"}
    >
      <canvas key={attempt} tabIndex={-1} aria-label="Soft Breach rooftop arena" />
      <LiveHUD pause={() => game.current?.pause()} toggle={toggleMute} muted={muted} pad={pad} />
      {fallback && live && <div className={css.hint}>Mouse unlocked · Arrow keys still work</div>}
      {mode === "clear" && !choosing && <FinishTools result={result} watch={() => game.current?.watch()} />}
      {mode === "replay" && (
        <>
          <div className={css.top}>
            <Button onClick={() => game.current?.exitReplay()}>
              <ArrowLeft />
              Exit replay
            </Button>
            <div className={css.tools}>
              <Button aria-label={frozen ? "Resume replay" : "Pause replay"} onClick={freeze}>
                {frozen ? <Play size={18} /> : <Pause size={18} />}
              </Button>
            </div>
          </div>
          <div className={css.replay}>
            <strong>{frozen ? "Paused" : "Slow motion"}</strong>
            {pad ? "D-pad to orbit · A to pause · B to exit" : "Hold to freeze · Drag to orbit"}
          </div>
        </>
      )}
      {!live && mode !== "replay" && (
        <>
          <div className={css.panel} />
          <div className={css.top}>
            {(ready && !settings && !choosing) || failed ? (
              <Link href="/lab" aria-label="Back to the lab">
                <ArrowLeft />
                Lab
              </Link>
            ) : (
              <Button onClick={leave}>
                <ArrowLeft />
                {settings || choosing ? "Back" : "Main menu"}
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
            ) : choosing ? (
              <BoardPicker
                selected={selected}
                select={setSelected}
                play={launch}
                records={records}
                progress={progress}
                pad={pad}
              />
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
                      {invite ? number(next) + " / " + boards[next].name : "Trick shot arcade"}
                    </div>
                    <Logo />
                    <p className={css.intro}>
                      {invite
                        ? invite.shots
                          ? `Beat ${goal(invite)}. Fewer shots win. Points break ties.`
                          : boards[next].tip
                        : "Pop every jelly in as few shots as you can. Hold to steer the ball. Split it midair."}
                    </p>
                    <Bindings keys={bindings} brief />
                  </>
                ) : (
                  <>
                    <div className={css.kicker}>
                      <span />
                      {number(result.board)} / {boards[result.board].name}
                    </div>
                    <h2 className={css.result}>
                      {paused ? "Paused" : result.shots === 1 ? "One shot!" : "Board clear"}
                    </h2>
                    {paused ? (
                      <>
                        <p className={css.summary}>{boards[result.board].tip}</p>
                        <Bindings keys={bindings} brief />
                      </>
                    ) : (
                      <>
                        <div className={css.medal} data-award={award}>
                          <Medal size={21} />
                          {award} · {result.score.toLocaleString("en-US")} points
                        </div>
                        <div className={css.debrief}>
                          <span>
                            <b>{result.shots}</b>
                            {result.shots === 1 ? "Shot" : "Shots"}
                          </span>
                          <span>
                            <b>×{result.chain}</b>Best chain
                          </span>
                          <span>
                            <b>{result.banks}</b>Bank hits
                          </span>
                        </div>
                        <p className={css.reason}>
                          {verdict(result, challenge) ??
                            (award === "Gold"
                              ? progress === remix
                                ? "All eight boards cleared. Try a fresh Remix."
                                : `${progress} of ${remix} cleared. ${result.pops} jellies popped.`
                              : `Try for gold in ${result.par} ${result.par === 1 ? "shot" : "shots"} or fewer.`)}
                        </p>
                      </>
                    )}
                  </>
                )}
                <div className={css.actions}>
                  <Button
                    className={css.primary}
                    onClick={enter}
                    disabled={mode === "loading"}
                    aria-label={action}
                  >
                    {next === remix && !paused ? (
                      <Shuffle size={17} />
                    ) : (
                      <Play size={15} fill="currentColor" />
                    )}
                    {action}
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
                  {!ready && (
                    <Button className={css.secondary} onClick={retry}>
                      <RotateCcw />
                      Retry
                    </Button>
                  )}
                  <Button
                    className={css.secondary}
                    onClick={() => setChoosing(true)}
                    disabled={mode === "loading"}
                  >
                    {pad ? <kbd>X</kbd> : <Grid3x3 />}Boards
                  </Button>
                  {mode !== "clear" && (
                    <Button className={css.secondary} onClick={() => setSettings(true)}>
                      {pad ? <Gamepad2 /> : touch ? <SlidersHorizontal /> : <Keyboard />}Controls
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
                {ready && !invite && progress > 0 && (
                  <div className={css.best}>
                    {progress} / {remix} cleared · {boards[next].name}
                  </div>
                )}
              </>
            )}
          </div>
          <div className={css.foot}>
            <Link href="/research/free-above-sufficient-below">
              Explore the research <ArrowUpRight size={15} />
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
