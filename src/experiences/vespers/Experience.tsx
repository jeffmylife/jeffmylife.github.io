"use client";

import { Button } from "@base-ui/react/button";
import { ArrowLeft, BookOpen, Expand, Minimize, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { bindings, Glyph, Hud, Ornament } from "./Hud";
import type { Device, MenuCommand } from "./input";
import type { Game, Outcome } from "./game";
import type { Graphics } from "./display";
import css from "./game.module.css";

type Screen = "title" | "playing" | "paused" | "over" | "failed";

function time(n: number) {
  return (
    Math.floor(n / 60) + ":" + String(Math.floor(n % 60)).padStart(2, "0") + "." + (Math.floor(n * 10) % 10)
  );
}

function Guide({ mage, device, close }: { mage: boolean; device: Device; close: () => void }) {
  const skills = mage ? ["Cinder", "Frost lance", "Storm"] : ["Heavy cut", "Thrust", "Parry"];
  const touch = device === "touch";
  return (
    <section className={css.guide} aria-label="Combat guide">
      <Button className={css.close} aria-label="Close guide" onClick={close}>
        <X />
      </Button>
      <p className={css.eyebrow}>Combat guide</p>
      <h2>{mage ? "Mage" : "Broadsword"}</h2>
      <div className={css.instructions}>
        <div>
          {bindings.map((row, i) => (
            <div key={row[0]} className={css.binding}>
              <span>{i >= 4 ? skills[i - 4] : row[0]}</span>
              <kbd>{row[touch ? 3 : device === "pad" ? 2 : 1]}</kbd>
            </div>
          ))}
        </div>
        <div className={css.notes}>
          {mage ? (
            <>
              <p>
                Tap <b>Cinder</b> for a quick bolt. Hold and release to spend mana on a fireball.
              </p>
              <p>
                Chill Ilyr with <b>Frost lance</b>. Cast <b>Storm</b> before the frost fades to shatter it for
                extra damage.
              </p>
              <p>
                <b>Blink</b> just before impact to recover mana and stamina.
              </p>
            </>
          ) : (
            <>
              <p>
                Tap twice for a cut and a return stroke. Hold for a <b>heavy cut</b> and release when the
                blade shines. <b>Thrust</b> for a quick opening.
              </p>
              <p>
                <b>Parry</b> as a blow lands, then cut for a riposte. Hold to block at the cost of stamina.
              </p>
              <p>
                Parry flying crescents to send them back. <b>Dodge</b> ground spells and jump low sweeps.
              </p>
            </>
          )}
        </div>
      </div>
      <p className={css.footnote}>
        You face Ilyr automatically. Fill the gold bar under his health to stagger him. Each flask restores 44
        health.
      </p>
      <Button className={css.secondary} onClick={close}>
        <ArrowLeft size={16} /> Back
      </Button>
    </section>
  );
}

export default function AshenVespers({ fullViewport = false }: { fullViewport?: boolean }) {
  const host = useRef<HTMLElement>(null);
  const game = useRef<Game | null>(null);
  const [screen, setScreen] = useState<Screen>("title");
  const [guide, setGuide] = useState(false);
  const [mage, setMage] = useState(false);
  const [run, setRun] = useState<"duel" | "replay" | "practice">("duel");
  const watching = run === "replay";
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [device, setDevice] = useState<Device>("keys");
  const [muted, setMuted] = useState(false);
  const [graphics, setGraphics] = useState<Graphics>("auto");
  const [attempt, setAttempt] = useState(0);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [full, setFull] = useState(false);
  const [expandable, setExpandable] = useState(false);
  const playing = screen === "playing";

  function play() {
    begin(false);
  }
  function begin(watch: boolean) {
    if (!ready || !game.current) return;
    if (screen === "paused") game.current.resume();
    else {
      setRun(watch ? "replay" : "duel");
      game.current.start(mage, watch);
    }
    setScreen("playing");
    setGuide(false);
  }
  function leave() {
    game.current?.exit();
    setRun("duel");
    setScreen("title");
    setGuide(false);
  }
  function mute() {
    game.current?.mute(!muted);
    try {
      localStorage.setItem("vespers.quiet", muted ? "no" : "yes");
    } catch {}
    setMuted(!muted);
  }
  function renderMode(mode: Graphics) {
    game.current?.setGraphics(mode);
    setGraphics(mode);
    try {
      localStorage.setItem("vespers.graphics", mode);
    } catch {}
  }
  function expand() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void host.current?.requestFullscreen?.().catch(() => {});
  }
  function retry() {
    setAttempt((n) => n + 1);
    setReady(false);
    setError("");
    setScreen("title");
  }
  const menu = useEffectEvent((command: MenuCommand) => {
    if (playing) {
      if (command === "pause") game.current?.pause();
      return;
    }
    if (guide && (command === "back" || command === "pause")) {
      setGuide(false);
      return;
    }
    if (command === "back") {
      if (screen === "paused") play();
      if (screen === "over") leave();
      return;
    }
    if (!guide && (command === "left" || command === "right") && screen === "title") {
      setMage(command === "right");
      host.current?.querySelector<HTMLElement>("[data-begin]")?.focus({ preventScroll: true });
      return;
    }
    if (command === "pause" && !guide) {
      play();
      return;
    }
    const buttons = Array.from(
      host.current?.querySelectorAll<HTMLElement>("button:not([disabled]),a") ?? [],
    ).filter((el) => el.offsetWidth && !el.closest("[data-press]"));
    const current = buttons.findIndex((n) => n === document.activeElement);
    if (command === "activate") {
      if (current >= 0) buttons[current].click();
      else if (guide) setGuide(false);
      else play();
    } else if (buttons.length) {
      const step = command === "previous" || command === "left" ? -1 : 1;
      buttons[(current + step + buttons.length) % buttons.length]?.focus();
    }
  });

  const shortcuts = useEffectEvent((e: KeyboardEvent) => {
    if (!fullViewport && !host.current?.contains(document.activeElement)) return;
    if (e.repeat || e.altKey || e.metaKey || e.ctrlKey || e.defaultPrevented) return;
    if (e.code === "KeyM") {
      mute();
      return;
    }
    if (playing) return;
    if (e.code === "Escape" || (e.code === "KeyP" && screen === "paused")) {
      e.preventDefault();
      menu("back");
      return;
    }
    if (guide) return;
    if (e.code === "KeyH") {
      setGuide(true);
      return;
    }
    if (screen === "title" && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
      e.preventDefault();
      menu(e.code === "ArrowRight" ? "right" : "left");
      return;
    }
    if (e.code === "KeyR" && screen === "over") play();
    if (e.code === "Enter" && !(e.target instanceof Element && e.target.closest("button,a"))) {
      e.preventDefault();
      play();
    }
  });
  useEffect(() => {
    const root = host.current!;
    const onKey = (e: KeyboardEvent) => shortcuts(e);
    const onFull = () => setFull(document.fullscreenElement === root);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFull);
    const abort = new AbortController();
    function fail(e: unknown) {
      if (abort.signal.aborted) return;
      setGuide(false);
      setError(
        e instanceof Error ? e.message : "The 3D arena could not load. Check your connection and try again.",
      );
      setScreen("failed");
    }
    void import("./game")
      .then(async ({ openGame }) => {
        if (abort.signal.aborted) return;
        const battle = await openGame(
          root,
          {
            paused: () => setScreen("paused"),
            takeover: () => setRun("practice"),
            menu: (cmd) => menu(cmd),
            device: setDevice,
            finish: (result) => {
              setOutcome(result);
              setScreen("over");
            },
            fail,
          },
          abort.signal,
        );
        if (abort.signal.aborted) {
          battle.dispose();
          return;
        }
        game.current = battle;
        let quiet = false;
        let mode: Graphics = "auto";
        try {
          quiet = localStorage.getItem("vespers.quiet") === "yes";
          const saved = localStorage.getItem("vespers.graphics");
          if (saved === "quality" || saved === "performance") mode = saved;
        } catch {}
        battle.setGraphics(mode);
        setGraphics(mode);
        battle.mute(quiet);
        setMuted(quiet);
        setExpandable(!!document.fullscreenEnabled && !!root.requestFullscreen);
        setReady(true);
      })
      .catch(fail);
    return () => {
      abort.abort();
      game.current?.dispose();
      game.current = null;
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFull);
    };
  }, [attempt]);

  return (
    <section
      ref={host}
      className={css.game}
      aria-label="Ashen Vespers"
      data-ashen=""
      data-full={fullViewport}
      data-mode={screen}
      data-run={run}
      data-device={device}
      data-path={mage ? "mage" : "sword"}
    >
      <canvas key={attempt} tabIndex={-1} aria-label="Ashen Vespers 3D boss fight" />
      <Hud mage={mage} device={device} />
      {(screen === "title" || screen === "failed") && <div className={css.art} aria-hidden="true" />}
      {!playing && <div className={css.scrim} />}
      {playing && watching && (
        <Button className={css.takeover} onClick={() => game.current?.takeControl()}>
          <span>Replay</span> Take control
        </Button>
      )}
      {!guide && (
        <div className={css.top}>
          {fullViewport && !playing && (
            <Link href="/lab" className={css.exit}>
              <ArrowLeft size={17} /> Lab
            </Link>
          )}
          <div className={css.tools}>
            {playing && (
              <Button onClick={() => game.current?.pause()} aria-label="Pause" title="Pause (P)">
                <Pause />
              </Button>
            )}
            <Button
              onClick={mute}
              aria-label={muted ? "Enable sound" : "Mute sound"}
              title={muted ? "Enable sound (M)" : "Mute sound (M)"}
            >
              {muted ? <VolumeX /> : <Volume2 />}
            </Button>
            {expandable && (
              <Button
                onClick={expand}
                aria-label={full ? "Exit full screen" : "Full screen"}
                title="Full screen"
              >
                {full ? <Minimize /> : <Expand />}
              </Button>
            )}
          </div>
        </div>
      )}
      {!guide && screen === "title" && (
        <div className={css.title}>
          <h1 className={css.wordmark}>
            <span>Ashen</span> Vespers
          </h1>
          <Ornament />
          <p className={css.eyebrow}>Choose your path</p>
          <div className={css.paths} role="group" aria-label="Choose your path">
            <Button aria-pressed={!mage} onClick={() => setMage(false)}>
              <Glyph name="sword" />
              Broadsword
            </Button>
            <Button aria-pressed={mage} onClick={() => setMage(true)}>
              <Glyph name="orb" />
              Mage
            </Button>
          </div>
          <p className={css.pathLine} aria-live="polite">
            {mage ? "Weave fire, frost and lightning." : "Time your parry. Commit to the cut."}
          </p>
          <Button className={css.begin} onClick={play} disabled={!ready} data-begin="">
            <span>{!ready ? "Preparing arena…" : "Begin duel"}</span>
          </Button>
          <div className={css.extras}>
            <Button className={css.book} onClick={() => setGuide(true)}>
              <BookOpen /> How to play
            </Button>
            <Button className={css.book} disabled={!ready} onClick={() => begin(true)}>
              <Play /> Watch duel
            </Button>
          </div>
        </div>
      )}
      {!guide && (screen === "paused" || screen === "over") && (
        <div className={css.veil}>
          <div className={css.interlude}>
            <p className={css.eyebrow}>
              {mage ? "Mage" : "Broadsword"} <span>◇</span>{" "}
              {watching
                ? "Replay"
                : run === "practice"
                  ? "Practice"
                  : screen === "paused"
                    ? "Ashen Vespers"
                    : "Phase " + (outcome?.phase === 2 ? "II" : "I")}
            </p>
            <h2>{screen === "paused" ? "Paused" : outcome?.won ? "Saint felled" : "Fallen"}</h2>
            <Ornament />
            {screen === "over" && outcome && (
              <>
                <p className={css.verdict}>
                  {outcome.won
                    ? "The last bell falls silent."
                    : "Ilyr had " + outcome.left + "% health left."}
                </p>
                <div className={css.stats}>
                  <span>
                    {time(outcome.time)} <small>Duel time</small>
                  </span>
                  {mage ? (
                    <span>
                      {outcome.hits} <small>Hits taken</small>
                    </span>
                  ) : (
                    <span>
                      {outcome.deflects} <small>Parries</small>
                    </span>
                  )}
                  <span>
                    {outcome.evades} <small>Perfect evades</small>
                  </span>
                </div>
                <p className={css.tip}>
                  {watching
                    ? "Move or attack during a replay to take control."
                    : run === "practice"
                      ? "Practice runs don’t count toward your best time."
                      : outcome.won
                        ? "Best time on this path  ·  " + time(outcome.best)
                        : outcome.tip}
                </p>
              </>
            )}
            <Button className={css.begin} onClick={play}>
              <span>
                {screen === "paused"
                  ? "Resume"
                  : run !== "duel"
                    ? "Begin duel"
                    : outcome?.won
                      ? "Duel again"
                      : "Try again"}
              </span>
            </Button>
            <div className={css.choices}>
              <Button className={css.secondary} onClick={() => setGuide(true)}>
                Combat guide
              </Button>
              <Button className={css.secondary} onClick={leave}>
                Change path
              </Button>
            </div>
            {screen === "paused" && (
              <div className={css.graphics} role="group" aria-label="Graphics">
                <span>Graphics</span>
                {(["performance", "auto", "quality"] as const).map((mode) => (
                  <Button key={mode} aria-pressed={graphics === mode} onClick={() => renderMode(mode)}>
                    {mode === "performance" ? "Performance" : mode === "quality" ? "Quality" : "Auto"}
                  </Button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
      {guide && (
        <div className={css.veil}>
          <Guide mage={mage} device={device} close={() => setGuide(false)} />
        </div>
      )}
      {screen === "failed" && (
        <div className={css.veil}>
          <div className={css.interlude} role="alert">
            <h2>Interrupted</h2>
            <p className={css.tip}>{error}</p>
            <Button className={css.begin} onClick={retry}>
              <span>Reload arena</span>
            </Button>
          </div>
        </div>
      )}
      <noscript>Enable JavaScript and WebGL 2 to play Ashen Vespers.</noscript>
    </section>
  );
}
