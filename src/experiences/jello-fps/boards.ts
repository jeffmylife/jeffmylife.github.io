// In simulation order. Every board is open from the start.
export const boards = [
  { name: "Domino", theme: "Chain", tip: "Hit the gold jelly to set off a chain reaction." },
  {
    name: "Starburst",
    theme: "Split",
    tip: "Hold launch through the center. Split when all 8 are in reach.",
  },
  { name: "Live Wire", theme: "Pairs", tip: "Pop either end of a wire to take out the pair." },
  { name: "Slipstream", theme: "Portal", tip: "Aim at either dot in the blue portal to sweep a row." },
  { name: "Sidewinder", theme: "Motion", tip: "Lead the serpent or split a shot between its coils." },
  { name: "Pinball", theme: "Bumpers", tip: "Hit the pink bumpers to reach both sides." },
  { name: "In Bloom", theme: "Divide", tip: "Big jellies split into four. Pop the gold buds." },
  { name: "Eclipse", theme: "Gravity", tip: "Bend a shot around the gravity well and split it." },
  { name: "Remix", theme: "Shuffle", tip: "A fresh arrangement every time. Follow the wires." },
] as const;
export const remix = boards.length - 1;
export const number = (i: number) => String(i + 1).padStart(2, "0");
export const medal = (shots: number, par: number) =>
  shots <= par ? "Gold" : shots <= par + 2 ? "Silver" : "Bronze";
export type RecordBook = Record<number, { shots: number; score: number; par: number }>;
