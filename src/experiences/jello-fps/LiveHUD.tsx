import { Button } from "@base-ui/react/button";
import {
  Asterisk,
  ChevronRight,
  CircleDot,
  Focus,
  Medal,
  MoveUp,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Input } from "./abi.mjs";
import css from "./game.module.css";

// The HUD stays mounted across menus so the input and rendering loops bind
// their elements once, independent of React's update rate.
export function LiveHUD({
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
        <div className={css.identity}>
          <span data-hud="board" />
          <strong data-hud="score">00000</strong>
        </div>
        <div>
          <span>Left</span>
          <strong data-hud="remaining" />
        </div>
        <div>
          <span>Shots</span>
          <strong data-hud="shots" />
        </div>
        <div className={css.target}>
          <span>Gold in</span>
          <strong>
            <Medal size={16} />
            <b data-hud="par" />
          </strong>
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
      <div className={css.reward} data-hud="reward" hidden>
        <strong data-hud="chain" />
        <span data-hud="points" />
      </div>
      <div className={css.action} data-hud="action" hidden />
      <div className={css.lesson} data-hud="lesson" hidden />
      <div className={css.warning} data-hud="danger" hidden>
        <ChevronRight size={36} />
      </div>
      <div className={css.charges}>
        <div>
          <Asterisk />
          <span>Split</span>
          <kbd>{pad ? "LT / L2" : "RMB / 2"}</kbd>
          <b>
            <i data-hud="travel" />
          </b>
        </div>
        <div>
          <MoveUp />
          Jump<kbd>{pad ? "A" : "Space"}</kbd>
        </div>
        <div>
          <Focus />
          Slow<kbd>{pad ? "LB / L1" : "Shift"}</kbd>
        </div>
        <div>
          <RotateCcw />
          Retry<kbd>{pad ? "Y" : "R"}</kbd>
        </div>
      </div>
      <div className={css.touch}>
        <div className={css.stick} data-stick>
          <i />
        </div>
        <Button data-action={Input.jump} aria-label="Jump">
          <MoveUp />
        </Button>
        <Button data-action={Input.focus} aria-label="Hold to slow time">
          <Focus />
        </Button>
        <Button data-action={Input.split} aria-label="Split ball">
          <Asterisk size={32} />
        </Button>
        <Button data-action={Input.launch} aria-label="Launch ball">
          <CircleDot size={34} />
        </Button>
      </div>
    </div>
  );
}
