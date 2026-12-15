import { Phase, S, Sound, T } from "./abi.mjs";
import { boards, number } from "./boards";
import type { Simulation } from "./engine";

// Only transitions belong in React. The frame callback rewrites a counter
// when its value changes and samples the range indicator at 24 Hz.
export function attachHUD(root: HTMLElement, { state: s, targets }: Simulation) {
  const find = (name: string) => root.querySelector<HTMLElement>(`[data-hud="${name}"]`)!;
  const score = find("score"),
    board = find("board"),
    par = find("par"),
    left = find("remaining"),
    shots = find("shots");
  const reward = find("reward"),
    chain = find("chain"),
    points = find("points"),
    reticle = find("reticle");
  const lesson = find("lesson"),
    action = find("action"),
    travel = find("travel"),
    danger = find("danger");
  const meter = find("stats"),
    fps = find("fps"),
    cost = find("cost"),
    nodes = find("nodes"),
    constraints = find("constraints");
  const scales = Array.from({ length: 101 }, (_, i) => `scaleX(${i / 100})`);
  const reach = Array.from({ length: 13 }, (_, i) => `Split · ${i} in reach`);
  const boostReach = Array.from({ length: 13 }, (_, i) => `Wide split · ${i} in reach`);
  let lastNodes = -1,
    lastShots = -1,
    lastScore = -1,
    lastLeft = -1,
    lastTravel = -1,
    next = 0,
    emptyUntil = 0;
  let side = 0;

  function stats(rate: number, ms: number) {
    meter.hidden = rate <= 0;
    fps.textContent = String(rate);
    cost.textContent = ms.toFixed(2);
  }
  function update(now: number, reset = false) {
    if (s[S.nodes] !== lastNodes) {
      nodes.textContent = String(s[S.nodes]);
      constraints.textContent = String(s[S.constraints]);
      lastNodes = s[S.nodes];
    }
    if (s[S.phase] === Phase.gallery) return;
    const id = s[S.board];
    if (reset) {
      board.textContent = `${number(id)} / ${boards[id].name}`;
      par.textContent = String(s[S.par]);
      emptyUntil = 0;
    }
    if (s[S.event] & Sound.empty) emptyUntil = now + 1350;
    if (s[S.event] & Sound.launch) emptyUntil = 0;
    if (lastShots !== s[S.shots]) {
      lastShots = s[S.shots];
      shots.textContent = String(lastShots);
    }
    if (lastScore !== s[S.score]) {
      lastScore = s[S.score];
      score.textContent = String(lastScore).padStart(5, "0");
      const label =
        s[S.reward] === Sound.boost
          ? "High shot"
          : s[S.reward] === Sound.gold
            ? "Chain reaction"
            : s[S.reward] === Sound.linked
              ? "Double hit"
              : s[S.reward] === Sound.buds
                ? "Bloom"
                : s[S.reward] === Sound.bank
                  ? "Bank shot"
                  : s[S.chain] > 1
                    ? "Combo"
                    : "Pop";
      chain.textContent = s[S.chain] > 1 ? `×${s[S.chain]}` : "";
      points.textContent = `${label}  +${s[S.points]}`;
      reward.dataset.beat = String(s[S.pops] % 2);
    }
    if (s[S.remaining] !== lastLeft) {
      lastLeft = s[S.remaining];
      left.textContent = String(lastLeft);
    }
    const show = s[S.alert] > 0;
    if (reward.hidden === show) reward.hidden = !show;
    const hit = s[S.impact] > 0.16;
    if (reticle.hasAttribute("data-hit") !== hit) reticle.toggleAttribute("data-hit", hit);
    if (!reset && now < next) return;
    next = now + 41;
    const pad = root.dataset.controller === "true",
      touch = !pad && root.dataset.touch === "true";
    const near = s[S.near],
      flying = s[S.flight] > 0;
    const tick = Math.round(s[S.flight] * 100);
    if (tick !== lastTravel) {
      travel.style.transform = scales[tick];
      lastTravel = tick;
    }
    const waitingForWheel = id === 1 && s[S.remaining] === 8 && near < 8;
    const state = near && !waitingForWheel ? "armed" : s[S.boosted] ? "boost" : flying ? "flight" : "idle";
    if (reticle.dataset.state !== state) reticle.dataset.state = state;
    if (action.dataset.state !== state) action.dataset.state = state;
    let command = "";
    if (s[S.phase] === Phase.clear) command = "Board clear";
    else if (now < emptyUntil) command = "Launch a ball first";
    else if (near) command = s[S.boosted] ? boostReach[near] : reach[near];
    else if (s[S.boosted]) command = flying ? "Boosted shot" : "Wide split · +100 per pop";
    else if (s[S.guiding]) command = "Steering";
    else if (s[S.focusing]) command = "Slow motion";
    else if (flying) command = "Ball in play";
    if (action.textContent !== command) {
      action.textContent = command;
      action.hidden = !command;
    }
    let tip = "";
    if (!s[S.shots]) {
      if (id === 0)
        tip = pad
          ? "Right stick to aim · RT / R2 to launch"
          : touch
            ? "Swipe to aim · Tap the ball to launch"
            : "Mouse or arrows to aim · Left click or 1 to launch";
      else tip = boards[id].tip;
    } else if (s[S.phase] === Phase.playing) {
      if (flying && near && waitingForWheel) tip = "Split when all 8 are in reach";
      else if (flying && near)
        tip = pad
          ? "LT / L2 to split now"
          : touch
            ? "Tap the star to split now"
            : "Right click or 2 to split now";
      else if (id === 0 && !s[S.pops]) tip = "Aim for the gold jelly in the middle";
      else if (id === 1 && !s[S.splits] && !flying) tip = "Hold launch to slow the ball, then split it";
      else if (id === 4 && !flying && !s[S.boosted] && s[S.shots] === 1)
        tip = pad
          ? "Jump with A and launch for a wider split"
          : touch
            ? "Tap jump, then launch for a wider split"
            : "Jump with Space and launch for a wider split";
      else if (s[S.time] < 6 && id >= 2 && !flying) tip = boards[id].tip;
    }
    if (lesson.textContent !== tip) {
      lesson.textContent = tip;
      lesson.hidden = !tip;
    }
    // Only point the way if there are no targets in front of the player.
    let direction = 0,
      best = -2;
    const cos = Math.cos(s[S.yaw]),
      sin = Math.sin(s[S.yaw]);
    for (let i = 0; i < targets.length; i += T.length) {
      if (!targets[i + T.radius]) continue;
      const x = targets[i] - s[S.x],
        z = targets[i + T.z] - s[S.z];
      const ahead = (x * sin - z * cos) / Math.max(0.01, Math.hypot(x, z));
      if (ahead > best) {
        best = ahead;
        direction = x * cos + z * sin > 0 ? 1 : -1;
      }
    }
    if (best > (root.clientWidth < root.clientHeight ? 0.84 : 0.65)) direction = 0;
    if (side !== direction) {
      side = direction;
      danger.hidden = !side;
      danger.toggleAttribute("data-right", side > 0);
    }
  }
  return { update, stats };
}
