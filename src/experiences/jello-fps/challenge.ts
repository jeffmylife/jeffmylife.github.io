import { boards, remix } from "./boards";
import type { Run } from "./game";

// This is an informal target, never a trusted score. Fragments travel with
// links without a database, account, or upload of the recorded inputs.
export type Challenge = Pick<Run, "seed" | "board" | "shots" | "score">;
const slugs = boards.map((b) => b.name.toLowerCase().replaceAll(" ", "-"));

export function readChallenge(hash: string): Challenge | null {
  const fields = new URLSearchParams(hash.slice(1));
  const board = slugs.indexOf(fields.get("board") ?? "");
  if (board < 0) return null;
  const seed = board === remix ? Number(fields.get("seed") ?? 1) : 1;
  const shots = Number(fields.get("shots")),
    score = Number(fields.get("score"));
  if (!Number.isInteger(seed) || seed < 1 || seed > 0xffffff) return null;
  if (!Number.isInteger(shots) || shots < 0 || shots > 99999) return null;
  if (!Number.isInteger(score) || score < 0 || score > 15750 || score % 50 !== 0) return null;
  return { board, seed, shots, score };
}

export function challengeLink({ board, seed, shots, score }: Challenge) {
  const url = new URL("/play", location.origin);
  const fragment = new URLSearchParams({ board: slugs[board], shots: String(shots), score: String(score) });
  if (board === remix) fragment.set("seed", String(seed));
  url.hash = fragment.toString();
  return url.href;
}

export function goal({ shots, score }: Challenge) {
  return `${score.toLocaleString("en-US")} points in ${shots} ${shots === 1 ? "shot" : "shots"}`;
}

export function verdict(run: Run, challenge: Challenge | null) {
  if (!challenge?.shots || challenge.board !== run.board || challenge.seed !== run.seed) return null;
  if (run.shots < challenge.shots || (run.shots === challenge.shots && run.score > challenge.score))
    return "You beat the challenge!";
  if (run.shots === challenge.shots && run.score === challenge.score) return "You matched the challenge!";
  return `Aim for ${goal(challenge)}.`;
}
