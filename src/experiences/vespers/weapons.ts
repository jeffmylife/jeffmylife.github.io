import { Forge, edge, gilding, gold, hide, moon, silver } from "./forge";

export function staff() {
  const a = new Forge();
  a.shell(
    [
      [-66, 0.1, 0.1],
      [-57, 2.2, 2.2],
      [-41, 1.28, 1.28],
      [45, 1.37, 1.37],
      [57, 3.47, 3.47],
      [63, 1.5, 1.5],
    ],
    hide,
    10,
    5,
  );
  for (const y of [-57, -51, -23, 23, 47, 52, 56, 60]) a.band(y, 2.51, 2.51, 1.8, gold);
  a.ring([0, 71, 0], 10, 1.28, gold);
  a.ring([0, 71, 0], 8, 0.58, silver, [0, 0.86, 0]);
  for (const d of [-1, 1]) {
    a.tube(
      [
        [0, 49, 0],
        [d * 4, 56, 0],
        [d * 11, 63, 0],
        [d * 12, 76, 0],
        [d * 7, 86, 0],
      ],
      [1, 2, 1.68, 1.4, 0.03],
      gilding,
      6,
      12,
    );
  }
  a.oval([0, 71, 0], [4.6, 8.7, 4.6], moon, undefined, 6);
  a.tube(
    [
      [0, 64, 0],
      [0, 72, 0],
      [0, 80, 0],
    ],
    [0.1, 2.7, 0.1],
    edge,
    4,
  );
  return a;
}
