import audit from "./audit.json";

export type Experiment = {
  population: keyof typeof audit;
  mask: number;
};

export const caps = [
  "At most 1 credit card",
  "At most 1 travel certificate",
  "At most 3 gift cards",
];
const letters = ["C", "T", "G"];

export const airline = [
  { name: "Past bookings", population: "logged", mask: 3 },
  { name: "Every possible booking", population: "reachable", mask: 3 },
  { name: "Add gift-card check", population: "reachable", mask: 7 },
] as const;

export const retail = [
  { name: "Card refunds only", population: "orders", mask: 0 },
  { name: "Offer gift cards", population: "orders", mask: 1 },
  { name: "Record the choice", population: "orders", mask: 3 },
] as const;

export function parseStudy(params: URLSearchParams): Experiment {
  if (params.get("study") === "reach") {
    return {
      population: "orders",
      mask:
        params.get("rail") !== "gift"
          ? 0
          : params.get("choice") === "on"
            ? 3
            : 1,
    };
  }
  const checks = params.get("checks")?.toUpperCase();
  return {
    population:
      params.get("population") === "reachable" ? "reachable" : "logged",
    mask:
      checks === "-"
        ? 0
        : checks && /^[CTG]+$/.test(checks)
          ? letters.reduce(
              (mask, key, i) => (checks.includes(key) ? mask | (1 << i) : mask),
              0,
            )
          : 3,
  };
}

export function studyQuery({ population, mask }: Experiment) {
  if (population === "orders") {
    return `?study=reach&rail=${mask & 1 ? "gift" : "original"}&choice=${mask & 2 ? "on" : "off"}`;
  }
  const keys = letters.filter((_, i) => mask & (1 << i)).join("");
  return `?study=observation&population=${population}&checks=${keys || "-"}`;
}

// The same benchmark table is tested against the compiled engine. It also
// keeps the controls and explanations usable without WebGL or WebAssembly.
export function result({ population, mask }: Experiment) {
  const row = audit[population];
  const ambiguous = row.ambiguous[mask];
  const unit =
    population === "orders"
      ? "orders where the store can’t verify the refund"
      : population === "logged"
        ? "past bookings the airline can’t decide"
        : "possible bookings the airline can’t decide";
  return { ambiguous, total: row.total, resolved: row.total - ambiguous, unit };
}

export function explain({ population, mask }: Experiment) {
  if (population === "orders") {
    if (!mask)
      return "Every past refund went back to the card the customer paid with. With only one place a refund can go, the store always knows where to send it. Now offer gift-card refunds.";
    if (mask === 1)
      return "Nobody has used the new option yet — the dashed path is empty. Still, 43 orders belong to customers who have a gift card on file, so approving the refund no longer tells the store which destination they asked for. Record the customer’s choice.";
    return "The store now checks each refund against a trustworthy record of what the customer chose. All 43 are decided. The gift-card option stays open, and still unused.";
  }
  const logged = population === "logged";
  if (mask === 3)
    return logged
      ? "Checking the credit-card and certificate limits decides every one of the 121 past bookings. It looks safe. Now switch to every possible booking."
      : "Same two checks, now applied to every payment mix an agent could submit. 396 legal bookings — none of them in the logs — look identical to bookings that break the gift-card limit. Blue strands need only a gift-card count; copper strands need both the certificate and gift-card counts together. Add the gift-card check.";
  if (mask === 7)
    return logged
      ? "All 121 decided, but the gift-card check changed nothing here: no past booking ever tested that limit. Switch to every possible booking and turn it off to see what it protects."
      : "All 396 decided. With all three limits checked, the airline can judge any payment mix before it books, including ones nobody has tried yet. That’s “sufficient below”: the service stays correct whatever code sits above it.";
  if (mask === 0)
    return "With no checks, the airline can’t tell legal payment mixes from ones that break a limit. Turn on a check and watch cases fall through.";
  if (mask === 4)
    return logged
      ? "The gift-card check alone leaves the same 73 past bookings undecided as no checks at all. In the logs, this limit never mattered."
      : "The gift-card check alone decides 307 more possible bookings. 89 others need the certificate count as well. Turn that check on.";
  const missing = mask & 1 ? "travel certificates" : "credit cards";
  if (logged)
    return `These past bookings still need a count of ${missing}. Turn that check on and every one is decided. The gift-card check never matters in the logs.`;
  if (mask & 4)
    return `Only the limit on ${missing} is unchecked, so the airline still can’t tell whether these bookings break it. Turn it on to clear the waist.`;
  return `Some bookings still need a count of ${missing}, gift cards, or both. Turn on the other single-item limit to isolate the ones that need a gift-card count.`;
}
