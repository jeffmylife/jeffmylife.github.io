"use client";

import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import {
  ArrowLeft,
  ArrowUp,
  Expand,
  Flame,
  Map as MapIcon,
  Minimize,
  Pause,
  Shield,
  Shuffle,
  Sun,
  Swords,
  Volume2,
  VolumeX,
  Wind,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { tintOf } from "./company";
import type { Hand } from "./controls";
import type { Game, Graphics } from "./game";
import { kinds, type Site } from "./land";
import type { Foe } from "./rifts";
import {
  invent,
  invited,
  lastWorld,
  listSaved,
  restore,
  travellerKey,
  type Invitation,
  type SavedSummary,
} from "./save";
import { shibaCoatTints } from "./shiba";
import { spellBook, type SpellId } from "./spells";
import { cloakTints } from "./travellers";
import { clean, cloaks, flames, helms, shibaCoats, type CharacterLook, type Traveller } from "./wire";
import { approach, flameName, type Lesson } from "./words";
import css from "./emberwold.module.css";

type Screen = "title" | "walk" | "menu" | "map" | "error";
interface Notice {
  key: number;
  title: string;
  line: string;
  lesson: Lesson | null;
}
const graphics: Record<Graphics, string> = { performance: "Smooth", auto: "Auto", quality: "Sharp" };
const brightness = [
  { name: "Dark", value: 0.78 },
  { name: "Normal", value: 1 },
  { name: "Bright", value: 1.5 },
];
const looking = [
  { name: "Slow", value: 0.6 },
  { name: "Normal", value: 1 },
  { name: "Fast", value: 1.6 },
];
const keys: Record<Hand, [string, string][]> = {
  mouse: [
    ["W A S D", "Walk"],
    ["Shift", "Run"],
    ["Space", "Jump and climb"],
    ["Click or E", "Cast selected spell / follow flame"],
    ["1 – 5", "Switch spell (Flight, Gale, Sunblade, Nova, Beam)"],
    ["Q", "Retract flame early (also auto-returns)"],
    ["Right click or F", "Sword: tap three times for a combo, hold for a heavy cut"],
    ["R", "Guard. Raise it just before a blow lands to parry"],
    ["C or V", "Quickstep dodge, the way you are walking"],
    ["T", "Hurry the hours, once learned"],
    ["H", "Call to other travellers"],
    ["Enter", "Whisper to who meets your gaze"],
    ["M", "Toggle map"],
  ],
  touch: [
    ["Left thumb", "Walk, or push further to run"],
    ["Right thumb", "Look around"],
    ["Tap", "Send the flame, then follow it"],
    ["Arrow button", "Jump and climb"],
    ["Swords button", "Tap for a combo, hold for a heavy cut"],
    ["Shield, wind", "Guard or parry, and dodge, in a fight"],
    ["Sun button", "Hurry the hours, once learned"],
    ["Flame button", "Call to other travellers"],
  ],
  pad: [
    ["Left stick", "Walk, press to run"],
    ["Right stick", "Look around"],
    ["Right trigger", "Send the flame, then follow it"],
    ["B or circle", "Call the flame back"],
    ["A or cross", "Jump and climb"],
    ["X or square", "Sword: tap three times for a combo, hold for a heavy cut"],
    ["Left bumper", "Guard. Raise it just before a blow lands to parry"],
    ["Press right stick", "Quickstep dodge"],
    ["Left trigger", "Hurry the hours, once learned"],
    ["Y or triangle", "Map"],
  ],
};
const first: Record<Hand, string[]> = {
  mouse: [
    "W A S D to walk, Shift to run, Space to climb",
    "Click to send the flame ahead of you",
    "Look for small warm lights. Something is asleep there.",
  ],
  touch: [
    "Left thumb walks, right thumb looks",
    "Tap anywhere to send the flame there",
    "Look for small warm lights. Something is asleep there.",
  ],
  pad: [
    "Left stick walks, A climbs",
    "Right trigger sends the flame ahead of you",
    "Look for small warm lights. Something is asleep there.",
  ],
};

function noticeKind(notice: Notice): "lesson" | "place" | "verse" {
  if (notice.lesson) return "lesson";
  return notice.title ? "place" : "verse";
}
// A lesson, worded for whatever the player is holding.
function lessonText(lesson: Lesson, hand: Hand): string {
  if (hand === "touch") return lesson.touch;
  if (hand === "pad")
    return lesson.mouse
      .replace("click", "pull the trigger")
      .replace("Hold T", "Hold the left trigger")
      .replace("Hold E", "Hold the right trigger")
      .replace("the sword, F", "the sword, X")
      .replace("parry with R", "parry with the left bumper")
      .replace("aside with C", "aside with the right stick pressed")
      .replace("Press H", "Press up on the pad");
  return lesson.mouse;
}
function formatPlayed(seconds: number): string {
  if (seconds < 60) return "<1m";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60),
    m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
// How many others are here, in words short enough for the menu.
function companyText(people: number, sharing: boolean): string {
  if (!sharing) return "You are walking alone.";
  if (people === 0) return "Other travellers are out of reach just now.";
  if (people === 1) return "Nobody else is here yet.";
  return people === 2 ? "One other traveller is here." : `${people - 1} other travellers are here.`;
}
// A thumb button that stays down for as long as it is held.
function Hold({
  label,
  press,
  children,
}: {
  label: string;
  press: (down: boolean) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        press(true);
      }}
      onPointerUp={() => press(false)}
      onPointerCancel={() => press(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

export default function Emberwold({ fullViewport = false }: { fullViewport?: boolean }) {
  const host = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Game | null>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<Screen>("title");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState("");
  const [found, setFound] = useState<number | null>(null);
  const [hand, setHand] = useState<Hand>("mouse");
  const [woken, setWoken] = useState(0);
  const [near, setNear] = useState(false);
  const [away, setAway] = useState(false);
  const [spell, setSpell] = useState<SpellId>(0);
  const [flying, setFlying] = useState(false);
  const [flight, setFlight] = useState(1);
  const [rest, setRest] = useState(0);
  const [gazeNear, setGazeNear] = useState(false);
  const [foe, setFoe] = useState<Foe | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  const [whisper, setWhisper] = useState<{ key: number; text: string } | null>(null);
  const chatInput = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>({ key: 0, title: "", line: "", lesson: null });
  const [tip, setTip] = useState(-1);
  const [muted, setMuted] = useState(false);
  const [quality, setQuality] = useState<Graphics>("auto");
  const [light, setLight] = useState(1);
  const [pace, setPace] = useState(1);
  const [full, setFull] = useState(false);
  const [expandable, setExpandable] = useState(false);
  const [sure, setSure] = useState(false);
  const [spot, setSpot] = useState<{ site: Site; known: boolean; awake: boolean } | null>(null);
  const [people, setPeople] = useState(0);
  const [sharing, setSharing] = useState(true);
  const [look, setLook] = useState<CharacterLook>({ flame: 0, cloak: 0, helm: 0, shiba: 1 });
  const [savedLands, setSavedLands] = useState<SavedSummary[]>([]);
  const [syncKey, setSyncKey] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncNote, setSyncNote] = useState("");
  const [keyCopied, setKeyCopied] = useState(false);
  const [titleSyncOpen, setTitleSyncOpen] = useState(false);
  const [link, setLink] = useState<{ url: string; copied: boolean } | null>(null);
  const [who, setWho] = useState<Traveller | null>(null);
  const invitation = useRef<Invitation | null>(null);
  const greeted = useRef(false);
  const timers = useRef<number[]>([]);
  const walking = screen === "walk";

  function say(title: string, line: string, lesson: Lesson | null = null) {
    setNotice((n) => ({ key: n.key + 1, title, line, lesson }));
  }
  function later(ms: number, then: () => void) {
    timers.current.push(window.setTimeout(then, ms));
  }
  function rename(value: string) {
    setName(value);
    const s = value.trim() ? restore(value) : null;
    setFound(s ? s.woken.length : null);
  }
  async function enter(target?: string) {
    const game = engine.current;
    if (!ready || busy || !game) return;
    const world = clean(target ?? name);
    setName(world);
    setBusy(true);
    // Sound and the mouse may only be taken while a click is being handled.
    setScreen("walk");
    game.enter();
    await game.travel(world);
    // Somebody invited here arrives beside whoever sent the link.
    const asked = invitation.current?.land.toLowerCase() === world.toLowerCase() ? invitation.current : null;
    invitation.current = null;
    if (asked) await game.land(asked.x, asked.z);
    game.join(asked);
    setBusy(false);
    const { fresh, woken: count } = game.summary;
    setWoken(count);
    setSavedLands(listSaved());
    if (fullViewport)
      window.history.replaceState(window.history.state, "", `?world=${encodeURIComponent(world)}`);
    if (!fresh) return;
    [0, 1, 2].forEach((i) => later(1400 + i * 9500, () => setTip(i)));
    later(1400 + 3 * 9500, () => setTip(-1));
  }
  function resume() {
    setSure(false);
    setLink(null);
    setChatOpen(false);
    setChatDraft("");
    setScreen("walk");
    engine.current?.enter();
  }
  function submitWhisper() {
    const game = engine.current;
    const text = chatDraft.trim();
    setChatOpen(false);
    setChatDraft("");
    if (text && game) {
      const res = game.sendWhisper(text);
      if (!res.ok && res.reason) setWhisper((w) => ({ key: (w?.key ?? 0) + 1, text: res.reason! }));
    }
    game?.closeChat();
    game?.enter();
  }
  function mute() {
    engine.current?.mute(!muted);
    setMuted(!muted);
  }
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void host.current?.requestFullscreen?.().catch(() => {});
  }
  function settings(q: Graphics, b: number, p: number) {
    setQuality(q);
    setLight(b);
    setPace(p);
    engine.current?.settings(q, brightness[b].value, looking[p].value);
  }
  async function visit(site: Site) {
    resume();
    await engine.current?.visit(site);
  }
  async function visitSomeone(them: Traveller) {
    resume();
    await engine.current?.land(them.x, them.z);
  }
  function share(on: boolean) {
    setSharing(on);
    setLink(null);
    engine.current?.share(on);
  }
  function updateLook(patch: Partial<CharacterLook>) {
    const saved = engine.current?.setCharacterLook(patch);
    if (saved) setLook(saved);
  }
  async function copySyncKey() {
    if (!syncKey) return;
    const ok = await navigator.clipboard.writeText(syncKey).then(
      () => true,
      () => false,
    );
    setKeyCopied(ok);
    setSyncNote(ok ? "Traveller key copied. Enter it on another device." : `Your key is ${syncKey}`);
  }
  async function runSync(newKey?: string) {
    const game = engine.current;
    if (!game || syncBusy) return;
    setSyncBusy(true);
    setSyncNote(newKey ? "Linking device…" : "Syncing to cloud…");
    const res = await game.syncCloud(newKey);
    setSyncBusy(false);
    if (!res.ok) {
      setSyncNote(res.error ?? "Could not sync right now.");
      return;
    }
    setSyncKey(res.key);
    setLook(game.characterLook);
    setSavedLands(listSaved());
    setWoken(game.summary.woken);
    if (newKey) {
      setLinkInput("");
      const updated = restore(name);
      setFound(updated ? updated.woken.length : null);
      setSyncNote(`Linked ${res.key} (${res.lands} ${res.lands === 1 ? "land" : "lands"}).`);
    } else {
      setSyncNote(`Synced ${res.lands} ${res.lands === 1 ? "land" : "lands"} to cloud.`);
    }
  }
  async function copyInvitation() {
    const url = engine.current?.invitation();
    if (!url) return;
    const copied = await navigator.clipboard.writeText(url).then(
      () => true,
      () => false,
    );
    setLink({ url, copied });
  }
  async function again() {
    // Ask once more before a whole land is forgotten.
    if (!sure) return setSure(true);
    setSure(false);
    setBusy(true);
    await engine.current?.restart();
    setBusy(false);
    setWoken(0);
    setSavedLands(listSaved());
    resume();
  }

  const onArrive = useEffectEvent((title: string, line: string) => say(title, line));
  const onWoke = useEffectEvent((count: number, line: string, lesson: Lesson | null) => {
    setWoken(count);
    setTip(-1);
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    later(2600, () => say("", line));
    if (lesson) later(10800, () => say("", "", lesson));
  });
  const onPeople = useEffectEvent((count: number) => {
    setPeople(count);
    if (count < 2 || greeted.current) return;
    greeted.current = true;
    say("", "Another light is moving through this land.");
  });
  const onSay = useEffectEvent((line: string, lesson: Lesson | null) => say("", line, lesson));
  const onWhisper = useEffectEvent((text: string) =>
    setWhisper((w) => ({ key: (w?.key ?? 0) + 1, text })),
  );
  const onOpenChat = useEffectEvent(() => {
    setChatOpen(true);
    setChatDraft("");
    window.setTimeout(() => chatInput.current?.focus({ preventScroll: true }), 0);
  });
  const onMeet = useEffectEvent((them: Traveller, going: boolean) => {
    if (going) void visitSomeone(them);
    else setWho(them);
  });
  const onSound = useEffectEvent(() => mute());
  const onFull = useEffectEvent(() => fullscreen());
  const onVisit = useEffectEvent((site: Site) => void visit(site));
  const shortcut = useEffectEvent((e: KeyboardEvent) => {
    if (e.repeat || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (chatOpen) {
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setChatOpen(false);
        setChatDraft("");
        engine.current?.closeChat();
        engine.current?.enter();
      }
      return;
    }
    if (walking) return;
    const typing = e.target instanceof HTMLInputElement;
    if (
      (screen === "menu" || screen === "map") &&
      (e.code === "Escape" || (!typing && screen === "map" && (e.code === "KeyM" || e.code === "Tab")))
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      resume();
    } else if (
      screen === "title" &&
      (!fullViewport ? host.current?.contains(document.activeElement) : true) &&
      e.code === "Enter" &&
      !(e.target instanceof Element && e.target.closest("button, a"))
    ) {
      e.preventDefault();
      void enter();
    } else if (!typing && screen === "menu" && e.code === "KeyM") {
      e.preventDefault();
      setScreen("map");
    }
  });

  useEffect(() => {
    if (screen === "menu") resumeButton.current?.focus({ preventScroll: true });
    if (screen !== "map" || !chart.current || !engine.current) return;
    const game = engine.current,
      awake = game.world.woken;
    const map = game.chart(
      chart.current,
      (site) => onVisit(site),
      (site, known) => {
        setWho(null);
        setSpot(site ? { site, known, awake: awake.has(site.key) } : null);
      },
      (them, going) => onMeet(them, going),
    );
    chart.current.focus({ preventScroll: true });
    return () => {
      map.dispose();
      setSpot(null);
      setWho(null);
    };
  }, [screen]);

  useEffect(() => {
    const abort = new AbortController();
    const surface = canvas.current!,
      waiting = timers.current;
    const onKey = (e: KeyboardEvent) => shortcut(e),
      onScreen = () => setFull(document.fullscreenElement === host.current);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onScreen);
    const fail = (e: unknown) => {
      if (abort.signal.aborted) return;
      setError(e instanceof Error ? e.message : "The land didn’t load. Check your connection and try again.");
      setScreen("error");
    };
    void import("./game")
      .then(async ({ load }) => {
        if (abort.signal.aborted) return;
        const world = lastWorld();
        invitation.current = invited();
        rename(world);
        if (matchMedia("(pointer: coarse)").matches) setHand("touch");
        const game = await load(
          surface,
          world,
          {
            pause: () => {
              setSavedLands(listSaved());
              setScreen("menu");
            },
            map: () => setScreen("map"),
            sound: () => onSound(),
            fullscreen: () => onFull(),
            hand: setHand,
            arrive: (title, line) => onArrive(title, line),
            woke: (count, line, lesson) => onWoke(count, line, lesson),
            state: (s) => {
              setNear(s.near);
              setAway(s.stage === "out");
              setSpell(s.spell);
              setFlying(s.flying);
              setFlight(s.flight);
              setRest(s.rest);
              setGazeNear(s.gazeNear);
              setFoe(s.foe);
            },
            people: (count) => onPeople(count),
            say: (line, lesson) => onSay(line, lesson),
            whisper: (text) => onWhisper(text),
            chat: () => onOpenChat(),
            error: fail,
          },
          abort.signal,
        );
        if (abort.signal.aborted) return game.dispose();
        engine.current = game;
        setSharing(game.sharing);
        setLook(game.characterLook);
        setSyncKey(travellerKey());
        setSavedLands(listSaved());
        setExpandable(!!document.fullscreenEnabled && typeof host.current?.requestFullscreen === "function");
        setReady(true);
        void game.pullCloudQuiet().then((res) => {
          if (abort.signal.aborted || !res.ok || !res.pulled) return;
          setLook(game.characterLook);
          setSavedLands(listSaved());
          const updated = restore(world);
          setFound(updated ? updated.woken.length : null);
        });
      })
      .catch(fail);
    return () => {
      abort.abort();
      engine.current?.dispose();
      engine.current = null;
      waiting.forEach((t) => window.clearTimeout(t));
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onScreen);
    };
  }, [attempt]);

  const press = (button: "jump" | "hours", down: boolean) => engine.current?.press(button, down);

  return (
    <section
      className={css.game}
      ref={host}
      data-emberwold=""
      data-full={fullViewport}
      data-mode={screen}
      data-hand={hand}
      aria-label="Emberwold, an endless land to wander"
    >
      <canvas
        key={`world${attempt}`}
        ref={canvas}
        className={css.world}
        tabIndex={walking ? 0 : -1}
        aria-label="First person view. W A S D to walk, the mouse to look, click to send the flame. Escape opens the menu."
      />
      {screen === "title" && (
        <div className={css.title} data-ready={ready}>
          <div className={css.front}>
            <h1>Emberwold</h1>
            <p className={css.pitch}>
              An endless land, half asleep. You have a sword, and a torch that listens.
            </p>
            {ready ? (
              <div className={css.begin}>
                <label className={css.field}>
                  <span>Name of the land</span>
                  <span className={css.box}>
                    <Input
                      value={name}
                      onValueChange={(v) => rename(v)}
                      maxLength={24}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <Button
                      onClick={() => rename(invent())}
                      aria-label="Pick another name"
                      title="Pick another name"
                    >
                      <Shuffle size={17} />
                    </Button>
                  </span>
                </label>
                <Button className={css.main} onClick={() => void enter()} disabled={busy}>
                  {found === null ? "Enter" : "Continue"}
                </Button>
              </div>
            ) : (
              <p className={css.loading} role="status">
                Growing the forest…
              </p>
            )}
            {ready && (
              <p className={css.small}>
                {found === null
                  ? "Every name is a different land. Whoever enters the same name walks in it with you."
                  : found === 0
                    ? "You have walked here before."
                    : `You have woken ${found} ${found === 1 ? "place" : "places"} here.`}
              </p>
            )}
            {ready && savedLands.length > 0 && (
              <div className={css.savedRow} aria-label="Saved lands">
                <span>Saved lands</span>
                {savedLands.slice(0, 6).map((land) => (
                  <Button
                    key={land.name}
                    className={css.savedChip}
                    aria-pressed={land.name.toLowerCase() === clean(name).toLowerCase()}
                    onClick={() => rename(land.name)}
                  >
                    {land.name}
                    {land.woken > 0 && <em>{land.woken}</em>}
                  </Button>
                ))}
              </div>
            )}
            {ready && (
              <div className={css.titleSync}>
                <Button
                  className={css.quiet}
                  onClick={() => setTitleSyncOpen((v) => !v)}
                >
                  {titleSyncOpen ? "Hide cross-device sync" : "Sync saves from another device"}
                </Button>
                {titleSyncOpen && (
                  <div className={css.titleSyncBar}>
                    <Input
                      className={css.keyInput}
                      value={linkInput}
                      onValueChange={(v) => setLinkInput(v.toUpperCase())}
                      placeholder="EMBER-XXXX-XXXX"
                      maxLength={15}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label="Traveller key from another device"
                    />
                    <Button
                      className={css.savedChip}
                      disabled={syncBusy || !linkInput.trim()}
                      onClick={() => void runSync(linkInput)}
                    >
                      {syncBusy ? "Linking…" : "Link key"}
                    </Button>
                    {syncNote && <span className={css.syncMsg}>{syncNote}</span>}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {walking && (
        <>
          {busy && (
            <p className={css.travel} role="status">
              Growing the forest…
            </p>
          )}
          {hand !== "touch" && <i className={css.dot} data-near={near} data-away={away} />}
          {foe && (
            <div className={css.foe} data-open={foe.stagger > 0} aria-hidden="true">
              <i style={{ transform: `scaleX(${foe.stagger || foe.shadow})` }} />
              <b style={{ transform: `scaleX(${foe.strength})` }} />
            </div>
          )}
          <div
            className={css.notice}
            key={`notice${notice.key}`}
            aria-live="polite"
            data-kind={noticeKind(notice)}
          >
            {notice.title && <strong>{notice.title}</strong>}
            {notice.line && <em>{notice.line}</em>}
            {notice.lesson && (
              <>
                <strong>{notice.lesson.title}</strong>
                <span>{lessonText(notice.lesson, hand)}</span>
              </>
            )}
          </div>
          {tip >= 0 && (
            <p className={css.tip} key={`tip${tip}`}>
              {first[hand][tip]}
            </p>
          )}
          {whisper && (
            <p className={css.whisper} key={`w${whisper.key}`} aria-live="polite">
              “{whisper.text}”
            </p>
          )}
          {chatOpen ? (
            <form
              className={css.chatBar}
              onSubmit={(e) => {
                e.preventDefault();
                submitWhisper();
              }}
            >
              <input
                ref={chatInput}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onBlur={() => {
                  if (chatOpen) {
                    setChatOpen(false);
                    setChatDraft("");
                    engine.current?.closeChat();
                  }
                }}
                maxLength={80}
                placeholder={gazeNear ? "Whisper quietly…" : "Look toward someone nearby to whisper…"}
                aria-label="Anonymous proximity whisper"
                autoComplete="off"
              />
            </form>
          ) : (
            <div className={css.spellDock} aria-label="Spells">
              {rest > 0.02 && (
                <div className={css.restHint}>
                  <span>Q retract</span>
                  <i style={{ transform: `scaleX(${rest})` }} />
                </div>
              )}
              {(flying || flight < 0.98) && (
                <div className={css.flightBar} aria-label="Flight spirit">
                  <i style={{ transform: `scaleX(${flight})` }} />
                </div>
              )}
              <div className={css.spellRow}>
                {spellBook.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className={css.spellBtn}
                    data-active={spell === sp.id}
                    onClick={() => engine.current?.selectSpell(sp.id)}
                    title={sp.hint}
                  >
                    <em>{sp.key}</em>
                    <span>{sp.name}</span>
                  </button>
                ))}
              </div>
              {gazeNear && <span className={css.gazeCue}>Enter · whisper</span>}
            </div>
          )}
          {hand === "touch" && (
            <div className={css.thumbs}>
              {woken >= 3 && (
                <Hold label="Hurry the hours" press={(down) => press("hours", down)}>
                  <Sun size={23} />
                </Hold>
              )}
              {people > 1 && (
                <button
                  type="button"
                  aria-label="Call to other travellers"
                  onClick={() => engine.current?.hail()}
                >
                  <Flame size={22} />
                </button>
              )}
              {foe && (
                <>
                  <Hold label="Guard and parry" press={(down) => engine.current?.guard(down)}>
                    <Shield size={22} />
                  </Hold>
                  <button type="button" aria-label="Dodge" onPointerDown={() => engine.current?.dodge()}>
                    <Wind size={22} />
                  </button>
                </>
              )}
              <Hold label="Swing the sword" press={(down) => engine.current?.sword(down)}>
                <Swords size={22} />
              </Hold>
              <Hold label="Jump and climb" press={(down) => press("jump", down)}>
                <ArrowUp size={25} />
              </Hold>
            </div>
          )}
        </>
      )}
      {screen === "map" && (
        <div className={css.map}>
          <canvas
            ref={chart}
            tabIndex={0}
            aria-label="Map of the land you have seen. Drag or use the arrow keys to move, plus and minus to zoom."
          />
          <p className={css.legend} aria-live="polite">
            {who ? (
              <>
                <strong>{flameName(who.flame).replace(/^a/, "A")}</strong>
                <span>Somebody is walking here. Press the light to go to them.</span>
              </>
            ) : spot?.known ? (
              <>
                <strong>{spot.site.name}</strong>
                <span>
                  {spot.awake
                    ? `${kinds[spot.site.kind].label}, awake. Press it to go there.`
                    : approach[spot.site.kind]}
                </span>
              </>
            ) : (
              <>
                <strong>{name}</strong>
                <span>
                  {woken ? "Press a place that glows to go back to it." : "Places you wake will glow here."}
                  {people > 1 && " Press another traveller to join them."}
                </span>
              </>
            )}
          </p>
        </div>
      )}
      {screen === "menu" && (
        <div className={css.overlay}>
          <div className={css.menu}>
            <h2>{name}</h2>
            <p className={css.small}>
              {woken === 0
                ? "Nothing has woken yet."
                : `${woken} ${woken === 1 ? "place is" : "places are"} awake.`}{" "}
              {companyText(people, sharing)}
            </p>
            <div className={css.row}>
              <Button ref={resumeButton} className={css.main} onClick={resume}>
                Resume
              </Button>
              <Button className={css.alt} onClick={() => setScreen("map")}>
                <MapIcon size={17} />
                Map
              </Button>
            </div>
            <dl className={css.keys}>
              {keys[hand].map(([key, what]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
            <div className={css.options}>
              <div role="group" aria-label="Company">
                <strong>Company</strong>
                <Button aria-pressed={sharing} onClick={() => share(true)}>
                  With others
                </Button>
                <Button aria-pressed={!sharing} onClick={() => share(false)}>
                  Alone
                </Button>
              </div>
              <div role="group" aria-label="Picture">
                <strong>Picture</strong>
                {(Object.keys(graphics) as Graphics[]).map((q) => (
                  <Button key={q} aria-pressed={q === quality} onClick={() => settings(q, light, pace)}>
                    {graphics[q]}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Brightness">
                <strong>Brightness</strong>
                {brightness.map((b, i) => (
                  <Button key={b.name} aria-pressed={i === light} onClick={() => settings(quality, i, pace)}>
                    {b.name}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Cloak">
                <strong>Cloak</strong>
                {cloaks.map((label, i) => (
                  <Button
                    key={label}
                    className={css.flamePick}
                    aria-pressed={i === look.cloak}
                    onClick={() => updateLook({ cloak: i })}
                  >
                    <i className={css.swatch} style={{ background: cloakTints[label] }} />
                    {label}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Headgear">
                <strong>Headgear</strong>
                {helms.map((label, i) => (
                  <Button
                    key={label}
                    className={css.flamePick}
                    aria-pressed={i === look.helm}
                    onClick={() => updateLook({ helm: i })}
                  >
                    {label}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Your flame">
                <strong>Your flame</strong>
                {flames.map((label, i) => (
                  <Button
                    key={label}
                    className={css.flamePick}
                    aria-pressed={i === look.flame}
                    onClick={() => updateLook({ flame: i })}
                    title={label[0].toUpperCase() + label.slice(1)}
                  >
                    <i className={css.swatch} style={{ background: tintOf(i) }} />
                    {label}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Shiba companion">
                <strong>Shiba</strong>
                {shibaCoats.map((label, i) => (
                  <Button
                    key={label}
                    className={css.flamePick}
                    aria-pressed={i === look.shiba}
                    onClick={() => updateLook({ shiba: i })}
                  >
                    <i className={css.swatch} style={{ background: shibaCoatTints[label] }} />
                    {label === "black" ? "black & tan" : label}
                  </Button>
                ))}
              </div>
              <div role="group" aria-label="Look speed">
                <strong>Look speed</strong>
                {looking.map((p, i) => (
                  <Button key={p.name} aria-pressed={i === pace} onClick={() => settings(quality, light, i)}>
                    {p.name}
                  </Button>
                ))}
              </div>
            </div>
            {savedLands.length > 0 && (
              <div className={css.journal} aria-label="Saved lands">
                <strong>Saved lands</strong>
                <ul>
                  {savedLands.slice(0, 8).map((land) => {
                    const current = land.name.toLowerCase() === clean(name).toLowerCase();
                    return (
                      <li key={land.name} data-current={current}>
                        <Button
                          className={css.landBtn}
                          disabled={busy || current}
                          onClick={() => void enter(land.name)}
                        >
                          <span>{land.name}</span>
                          <small>
                            {land.woken} woken · {land.blooms} blooms · {land.roots} roots ·{" "}
                            {formatPlayed(land.played)}
                          </small>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <div className={css.syncBox} aria-label="Cross-device sync">
              <strong>Cross-device sync</strong>
              <p className={css.syncHint}>
                Keep your saved lands and traveller look across phone and computer with your key.
              </p>
              <div className={css.syncRow}>
                <code className={css.keyCode}>{syncKey || "…"}</code>
                <Button className={css.savedChip} onClick={() => void copySyncKey()}>
                  {keyCopied ? "Copied" : "Copy key"}
                </Button>
                <Button className={css.savedChip} disabled={syncBusy} onClick={() => void runSync()}>
                  {syncBusy ? "Syncing…" : "Sync now"}
                </Button>
              </div>
              <div className={css.syncRow}>
                <Input
                  className={css.keyInput}
                  value={linkInput}
                  onValueChange={(v) => setLinkInput(v.toUpperCase())}
                  placeholder="Enter key from another device (EMBER-XXXX-XXXX)"
                  maxLength={15}
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Enter traveller key from another device"
                />
                <Button
                  className={css.savedChip}
                  disabled={syncBusy || !linkInput.trim()}
                  onClick={() => void runSync(linkInput)}
                >
                  Link device
                </Button>
              </div>
              {syncNote && <p className={css.syncMsg}>{syncNote}</p>}
            </div>
            {link && !link.copied && <p className={css.link}>{link.url}</p>}
            <div className={css.row}>
              {sharing && (
                <Button className={css.quiet} onClick={() => void copyInvitation()}>
                  {link?.copied ? "Link copied. Send it to someone" : "Invite someone to this spot"}
                </Button>
              )}
              <Button
                className={css.quiet}
                onClick={() => {
                  setSavedLands(listSaved());
                  setScreen("title");
                  rename(name);
                }}
              >
                Another land
              </Button>
              <Button className={css.quiet} onClick={() => void again()} disabled={busy}>
                {sure ? "Sure? Everything you woke here will be forgotten" : "Put this land back to sleep"}
              </Button>
            </div>
          </div>
        </div>
      )}
      {screen === "error" && (
        <div className={css.overlay} role="alert">
          <div className={css.menu}>
            <h2>Emberwold</h2>
            <p>{error}</p>
            <div className={css.row}>
              <Button
                className={css.main}
                onClick={() => {
                  setAttempt((n) => n + 1);
                  setReady(false);
                  setBusy(false);
                  setScreen("title");
                }}
              >
                Try again
              </Button>
            </div>
          </div>
        </div>
      )}
      <div className={css.top}>
        {!walking && fullViewport && screen === "title" && (
          <Link href="/lab" className={css.back}>
            <ArrowLeft size={17} />
            Lab
          </Link>
        )}
        <div className={css.corner}>
          <Button onClick={mute} aria-label={muted ? "Turn sound on" : "Turn sound off"}>
            {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
          </Button>
          {expandable && (
            <Button onClick={fullscreen} aria-label={full ? "Leave full screen" : "Full screen"}>
              {full ? <Minimize size={17} /> : <Expand size={17} />}
            </Button>
          )}
          {walking && (
            <>
              <Button onClick={() => engine.current?.open("map")} aria-label="Map">
                <MapIcon size={17} />
              </Button>
              <Button onClick={() => engine.current?.open("menu")} aria-label="Menu">
                <Pause size={17} />
              </Button>
            </>
          )}
          {(screen === "map" || screen === "menu") && (
            <Button onClick={resume} aria-label="Back to the walk">
              <X size={18} />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
