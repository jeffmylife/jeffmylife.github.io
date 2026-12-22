import { Button } from "@base-ui/react/button";
import { Key } from "./bindings";
import type { Device } from "./input";
import css from "./game.module.css";

type Sigil = "sword" | "orb" | "guard" | "thrust" | "ice" | "bolt" | "jump" | "dash" | "flask" | "fire";

const marks: Record<Sigil, React.ReactNode> = {
  sword: (
    <>
      <path d="m24 2 3.2 7.5L26 33h-4L20.8 9.5zM24 10v20M14 31l6 1 4-2 4 2 6-1 4-3-2 6-9 1-3 2-3-2-9-1-2-6z" />
      <path d="M22.6 36v6L21 44l3 2 3-2-1.6-2v-6M15 12l-1.2 4L10 17l3.8 1 1.2 4 1-4 4-1-4-1zm18-5v8m-4-4h8" />
    </>
  ),
  orb: (
    <>
      <circle cx="24" cy="23" r="14.5" />
      <circle cx="24" cy="23" r="10" strokeDasharray="2 3.2" />
      <path d="M24 1c0 15 4 21 21 22-17 1-21 6-21 23-1-17-4-22-21-23C20 22 23 16 24 1Zm0 14 3.5 8-3.5 8-3.5-8z" />
      <path d="M10 4v8M6 8h8m24 26v8m-4-4h8" />
    </>
  ),
  guard: (
    <>
      <path d="M24 4Q18 10 7 9l1 12Q10 35 24 44q14-9 16-23l1-12Q30 10 24 4ZM11 13l2 12q4 9 11 14 7-5 11-14l2-12q-7 0-13-4-6 4-13 4Z" />
      <path d="m24 12-3 9-7 2 7 2 3 11 3-11 7-2-7-2z" />
    </>
  ),
  thrust: (
    <>
      <path d="m15 30 3 3L38 14l6-10-10 6zm-9-8 8 6 6 6 6 8-6-2-5-6-7 8-3 1 1-4 7-7-6-5zM6 13l14 4M16 5l7 9M29 30l13 6" />
    </>
  ),
  ice: (
    <>
      <path d="M24 1 15 22l9 23 9-23zM24 1v44M15 22l9-6 9 6-9 8zM6 12l6 6 7 22L8 27zm36 0-6 6-7 22 11-13z" />
    </>
  ),
  fire: (
    <>
      <path d="M23 44C3 42 4 24 14 15q0 9 4 9c-2-9 9-11 5-22 15 9 7 18 10 22q4-3 4-9c10 16 3 28-14 29Z" />
      <path d="M23 44c-12-6-5-13-1-19q1 5 3 6c1-4 3-5 3-10 11 14 2 21-5 23Z" />
    </>
  ),
  bolt: <path d="M27 3 9 28h12l-5 17 23-28H26l8-14zM9 9l5 6M8 19l-5-2m33 13 6 3m-10 2 2 6M18 4l1 4" />,
  flask: (
    <>
      <path d="M18 5h12v5H18zm3 5-1 10-8 7c-6 6 0 16 12 16s18-10 12-16l-8-7-1-10M18 16h12M11 29q7-4 13 0 6 3 13 0M24 22v14m-6-8h12" />
    </>
  ),
  jump: <path d="M7 38q17 7 34 0M10 33q14 4 28 0M24 5 11 23l13-7 13 7zM24 17v14M19 23v5m10-5v5" />,
  dash: <path d="M3 38Q19 15 43 8L31 23l9-2-12 14-8 4 8-10q-11 1-25 9ZM9 21l10-4M6 28l6-2M2 16l23-6" />,
};
export function Glyph({ name }: { name: Sigil }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {marks[name]}
    </svg>
  );
}

export function Ornament() {
  return (
    <svg className={css.ornament} viewBox="0 0 340 32" fill="none" aria-hidden="true">
      <g stroke="currentColor">
        <path
          d="M1 16h144m50 0h144M86 19h53l13-8 8 5-8 5-13-8h-23m138 6h-53l-13-8-8 5 8 5 13-8h23"
          opacity=".68"
        />
        <path d="m170 2 4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
        <path
          d="m170 9 2 5 5 2-5 2-2 5-2-5-5-2 5-2zM30 16l8-2 7 2-7 2zm280 0-8-2-7 2 7 2z"
          fill="currentColor"
          stroke="none"
        />
      </g>
    </svg>
  );
}

export const bindings = [
  ["Move", "W A S D", "Left stick", "Left stick"],
  ["Dodge", "Space", "A", "Dodge"],
  ["Jump", "Shift", "B", "Jump"],
  ["Mend", "F", "Y", "Flask"],
  ["Primary", "Left click / J", "RT", "Large sigil"],
  ["Secondary", "Right click / K", "RB", "Upper sigil"],
  ["Special", "Q / L", "LB", "Left sigil"],
] as const;

type Skill = {
  command: "primary" | "secondary" | "special" | "heal" | "dash" | "jump";
  symbol: Sigil;
  name: string;
  key: string;
  pad: string;
};
function skills(mage: boolean): Skill[] {
  return [
    {
      command: "primary",
      symbol: mage ? "fire" : "sword",
      name: mage ? "Cinder" : "Cut",
      key: "J",
      pad: "RT",
    },
    {
      command: "secondary",
      symbol: mage ? "ice" : "thrust",
      name: mage ? "Frost" : "Thrust",
      key: "K",
      pad: "RB",
    },
    {
      command: "special",
      symbol: mage ? "bolt" : "guard",
      name: mage ? "Storm" : "Parry",
      key: "Q",
      pad: "LB",
    },
    { command: "heal", symbol: "flask", name: "Mend", key: "F", pad: "Y" },
    { command: "dash", symbol: "dash", name: mage ? "Blink" : "Roll", key: "Space", pad: "A" },
    { command: "jump", symbol: "jump", name: "Jump", key: "Shift", pad: "B" },
  ];
}

export function Hud({ mage, device }: { mage: boolean; device: Device }) {
  const pad = device === "pad",
    touch = device === "touch";
  const commands = skills(mage);
  return (
    <div className={css.hud}>
      <div className={css.vitals}>
        <div className={css.crest}>
          <Glyph name={mage ? "orb" : "sword"} />
        </div>
        <div className={css.resources}>
          <div className={css.health}>
            <i data-meter="hp" />
            <span data-life="" />
          </div>
          <div className={css.stamina}>
            <i data-meter="stamina" />
          </div>
          <div className={css.mana} hidden={!mage}>
            <i data-meter="mana" />
          </div>
        </div>
      </div>
      <div className={css.bossBar}>
        <div className={css.bossName}>
          Ilyr, <span data-epithet="" />
        </div>
        <span className={css.damage} data-damage="" />
        <div className={css.blood}>
          <i data-meter="trail" />
          <i data-meter="boss" />
        </div>
        <div className={css.poise}>
          <i data-meter="poise" />
        </div>
        <span data-callout="" className={css.cue} />
      </div>
      <div data-stick="" className={css.stickArea}>
        <div className={css.stick}>
          <i data-thumb="" />
        </div>
      </div>
      <div className={css.actions}>
        {commands.map((c) => (
          <Button
            key={c.command}
            className={css.skill}
            data-command={c.command}
            data-press={Key[c.command]}
            tabIndex={-1}
            aria-label={c.name}
          >
            <span className={css.skillIcon}>
              <Glyph name={c.symbol} />
            </span>
            <span className={css.skillName}>
              {!touch && <kbd>{pad ? c.pad : c.key}</kbd>}
              {c.name}
            </span>
            {c.command === "heal" && <span className={css.flasks} data-flasks="" />}
            {c.command === "primary" && (
              <span className={css.charge}>
                <i data-meter="charge" />
              </span>
            )}
          </Button>
        ))}
      </div>
      <div className={css.movement}>
        <span>
          <kbd>{pad ? "Left stick" : "WASD"}</kbd> Move
        </span>
        <span>
          <kbd>{pad ? "A" : "Space"}</kbd> {mage ? "Blink" : "Roll"}
        </span>
        <span>
          <kbd>{pad ? "B" : "Shift"}</kbd> Jump
        </span>
      </div>
      <div className={css.entry} aria-hidden="true">
        <span>Ilyr, the Hollow Saint</span>
        <small>{touch ? "Tap to skip" : pad ? "A to skip" : "Space to skip"}</small>
      </div>
    </div>
  );
}
