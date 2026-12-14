import { Phase, S, T } from "./abi.mjs";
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
  const meter = find("stats"),
    fps = find("fps"),
    cost = find("cost"),
    nodes = find("nodes"),
    constraints = find("constraints");
  const scale = Array.from({ length: 101 }, (_, i) => `scaleX(${i / 100})`);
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
    const notice =
      s[S.damage] > 0
        ? "Gate breached"
        : s[S.intermission] > 0
          ? "Wave clear"
          : s[S.focusing]
            ? "Observation focus"
            : s[S.exhausted]
              ? "Focus recharging"
              : "";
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
