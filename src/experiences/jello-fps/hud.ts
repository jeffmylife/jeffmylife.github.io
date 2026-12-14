import { Hazard, Phase, S, T } from "./abi.mjs";
import { createRadar } from "./radar";
import type { Simulation } from "./engine";

// React owns menu transitions. The live HUD only touches the DOM on changes,
// with quantized meter updates and an independent half-second performance readout.
export function attachHUD(root: HTMLElement, { state: s, targets }: Simulation) {
  const find = (name: string) => root.querySelector<HTMLElement>(`[data-hud="${name}"]`)!;
  const score = find("score"),
    wave = find("wave"),
    integrity = find("integrity");
  const remaining = find("remaining"),
    focus = find("focus"),
    seal = find("seal");
  const points = find("points"),
    streak = find("streak"),
    reticle = find("reticle");
  const message = find("message"),
    danger = find("danger");
  const incoming = find("incoming"),
    order = find("order"),
    countdown = find("countdown"),
    timer = find("timer");
  const lesson = find("lesson"),
    critical = find("critical"),
    boss = find("boss"),
    bossMeter = find("bossMeter");
  const radar = createRadar(find("radar") as HTMLCanvasElement, s, targets);
  const meter = find("stats"),
    fps = find("fps"),
    cost = find("cost"),
    nodes = find("nodes"),
    constraints = find("constraints");
  const scale = Array.from({ length: 101 }, (_, i) => `scaleX(${i / 100})`);
  const seconds = Array.from({ length: 71 }, (_, i) => (i / 10).toFixed(1) + "s");
  let lastTick = -1,
    lastTimer = -1,
    lastHP = -1;
  let lastScore = -1,
    lastWave = -1,
    lastIntegrity = -1,
    lastRemaining = -1;
  let lastFocus = -1,
    lastSeal = -1,
    lastNodes = -1,
    lastWarning = 0;
  let next = 0;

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
    const hit = s[S.hit] > 0;
    const core = s[S.critical] > 0;
    const armor = s[S.deflected] > 0;
    if (critical.hidden === (core || armor)) critical.hidden = !(core || armor);
    if (reticle.hasAttribute("data-core") !== core) reticle.toggleAttribute("data-core", core);
    if (critical.hasAttribute("data-armor") !== armor) {
      critical.toggleAttribute("data-armor", armor);
      critical.textContent = armor ? "Armor · Hit core" : "Core ×3";
    }
    if (reticle.hasAttribute("data-hit") !== hit) reticle.toggleAttribute("data-hit", hit);
    const firing = s[S.kick] > 0.5;
    if (reticle.hasAttribute("data-firing") !== firing) reticle.toggleAttribute("data-firing", firing);

    if (s[S.score] !== lastScore) {
      lastScore = s[S.score];
      score.textContent = String(lastScore).padStart(5, "0");
      points.textContent = `+${s[S.points]}`;
      streak.textContent = s[S.streak] > 1 ? `×${s[S.streak]}` : "";
    }
    if (points.hidden !== s[S.alert] <= 0) points.hidden = s[S.alert] <= 0;
    if (streak.hidden !== s[S.streak] <= 1) streak.hidden = s[S.streak] <= 1;
    if (s[S.integrity] !== lastIntegrity) {
      lastIntegrity = s[S.integrity];
      integrity.setAttribute("aria-label", `Gate integrity ${lastIntegrity} of 5`);
      for (let i = 0; i < integrity.children.length; i++) {
        integrity.children[i].toggleAttribute("data-lost", i >= lastIntegrity);
      }
    }
    if (s[S.wave] !== lastWave) {
      lastWave = s[S.wave];
      wave.textContent = `0${lastWave}`;
    }
    if (s[S.remaining] !== lastRemaining) {
      lastRemaining = s[S.remaining];
      remaining.textContent = String(lastRemaining);
    }
    if (!reset && now < next) return;
    next = now + 50;
    radar();
    const hp = Math.ceil(s[S.crown] * 100);
    if (lastHP !== hp) {
      lastHP = hp;
      boss.hidden = hp <= 0;
      bossMeter.style.transform = scale[hp];
    }
    const mark = s[S.hazard] === Hazard.mark;
    const sweep = s[S.hazard] === Hazard.sweep && s[S.arrival] >= 0;
    const pad = root.dataset.controller === "true";
    const touch = !pad && root.dataset.touch === "true";
    const warningOn = mark || sweep;
    if (incoming.hidden === warningOn) incoming.hidden = !warningOn;
    if (warningOn) {
      const dangerZone = !!s[S.danger];
      const time = s[S.arrival];
      const state = !dangerZone ? "safe" : mark ? "strike" : "sweep";
      if (incoming.dataset.kind !== state) incoming.dataset.kind = state;
      let command: string;
      if (!dangerZone) command = mark ? "Outside strike zone" : "Clear of sweep";
      else if (mark) command = pad || touch ? "Move · Left stick" : "Move out · W A S D";
      else if (time > 0.52) command = "Take a ramp or jump on cue";
      else command = pad ? "Jump now · A / Cross" : touch ? "Jump now · ↑" : "Jump now · Space";
      if (order.textContent !== command) order.textContent = command;
      const tick = Math.max(0, Math.min(seconds.length - 1, Math.ceil(time * 10)));
      if (lastTick !== tick) {
        lastTick = tick;
        countdown.textContent = seconds[tick];
      }
      const progress = mark ? s[S.clock] / s[S.duration] : time / 3;
      const delta = Math.min(100, Math.max(0, Math.round(100 * progress)));
      if (lastTimer !== delta) {
        lastTimer = delta;
        timer.style.transform = scale[delta];
      }
    }
    let hint = "";
    if (!s[S.shots] && !s[S.time]) {
      hint = pad
        ? "Aim with right stick · RT / R2 to start"
        : touch
          ? "Swipe to aim · Hold the crosshair to start"
          : "Mouse or arrows to aim · Left click or 1 to start";
    } else if (!warningOn && s[S.wave] === 1 && s[S.intermission] === 0 && s[S.time] < 3.35) {
      hint =
        s[S.seal] < 1
          ? "Shoot the glass to shatter nearby targets"
          : pad
            ? "LT / L2 to seal · LB / L1 to slow time"
            : touch
              ? "Tap ◇ to seal · Hold focus to slow time"
              : "Right click or 2 to seal · Hold Shift to slow time";
    }
    if (lesson.textContent !== hint) {
      lesson.textContent = hint;
      lesson.hidden = !hint;
    }
    const f = Math.round(100 * s[S.focus]),
      z = Math.round(100 * s[S.seal]);
    if (f !== lastFocus) {
      lastFocus = f;
      focus.style.transform = scale[f];
    }
    if (z !== lastSeal) {
      lastSeal = z;
      seal.style.transform = scale[z];
    }
    focus.toggleAttribute("data-empty", !!s[S.exhausted]);
    let notice = "";
    if (s[S.damage] > 0) {
      if (s[S.lastDamage] === 1) notice = "Strike hit · −1 gate";
      else if (s[S.lastDamage] === 2) notice = "Sweep hit · −1 gate";
      else notice = "Payload escaped · −1 gate";
    } else if (s[S.intermission] > 0) notice = "Wave clear · Focus full";
    else if (s[S.evadeTime] > 0) notice = "Dodged · +Focus";
    else if (!warningOn && s[S.focusing]) notice = "Observation focus";
    else if (!warningOn && s[S.exhausted]) notice = "Focus recharging";
    if (message.textContent !== notice) message.textContent = notice;

    // Indicate which way to turn when a runner approaches outside the view.
    let warning = 0,
      nearest = 3;
    const cos = Math.cos(s[S.yaw]),
      sin = Math.sin(s[S.yaw]);
    for (let i = 0; i < targets.length; i += T.length) {
      if (targets[i + T.radius] === 0 || targets[i + T.seal] > 0 || targets[i + T.z] < nearest) continue;
      const x = targets[i] - s[S.x],
        z = targets[i + 2] - s[S.z];
      const side = x * cos + z * sin,
        depth = x * sin - z * cos;
      if (depth > Math.abs(side) * 1.12) continue;
      warning = side > 0 ? 1 : -1;
      nearest = targets[i + T.z];
    }
    if (warning !== lastWarning) {
      lastWarning = warning;
      danger.hidden = warning === 0;
      danger.toggleAttribute("data-right", warning > 0);
    }
  }
  return { update, stats };
}
