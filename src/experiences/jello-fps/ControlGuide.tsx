import { Slider } from "@base-ui/react/slider";
import css from "./game.module.css";

export const desktop = [
  ["Aim", "Mouse / Arrows"],
  ["Launch", "Left click / 1"],
  ["Move", "W A S D"],
  ["Split", "Right click / 2"],
  ["Jump", "Space"],
  ["Slow time", "Shift / E"],
  ["Retry board", "R"],
  ["Pause", "Esc / P"],
];
export const mobile = [
  ["Aim", "Swipe"],
  ["Launch", "Tap ball"],
  ["Move", "Left stick"],
  ["Split", "Tap star"],
  ["Jump", "Up arrow"],
  ["Slow time", "Hold focus"],
];
export const gamepad = [
  ["Aim", "Right stick"],
  ["Launch", "RT / R2"],
  ["Move", "Left stick / D-pad"],
  ["Split", "LT / L2"],
  ["Jump", "A / Cross"],
  ["Slow time", "LB / L1"],
  ["Retry board", "Y / Triangle"],
  ["Pause", "Start"],
];

export function Bindings({ keys, brief = false }: { keys: string[][]; brief?: boolean }) {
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

export function Controls({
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
        Tap to launch a bouncing ball. Hold and aim to steer it. Split it near a cluster to send a shard
        toward each jelly.
      </p>
      <p>
        Jump or climb a side ramp before launching for a wider split and 100 extra points per pop. Bank shots
        add 150.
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
