// The skeletons. The sculptor reads them to bind each body to its bones, and
// the game reads them to move those bones, so both always agree.
export type V = [number, number, number];
export interface Bone {
  name: string;
  parent: number;
  at: V;
}
type Entry = [name: string, parent: string, x: number, y: number, z: number];

function rig(entries: Entry[]): Bone[] {
  const names = entries.map((e) => e[0]);
  return entries.map(([name, parent, x, y, z]) => ({ name, parent: names.indexOf(parent), at: [x, y, z] }));
}
const sides = (entries: Entry[]): Entry[] =>
  (["L", "R"] as const).flatMap((s) =>
    entries.map(([n, p, x, y, z]): Entry => [n + s, p.replace("*", s), s === "L" ? -x : x, y, z]),
  );
export const indexOf = (bones: Bone[]) =>
  Object.fromEntries(bones.map((b, i) => [b.name, i])) as Record<string, number>;

// Everybody faces -z, so their right hand is at +x.
export const cloakColumns = [-1.15, -0.4, 0.4, 1.15]; // angles around the back
export const cloakRows = [1.4, 1.1, 0.8, 0.5]; // heights where the cloth bends
export const wanderer = rig([
  ["hips", "", 0, 0.96, 0.012],
  ["spine", "hips", 0, 1.08, 0.016],
  ["chest", "spine", 0, 1.24, 0.018],
  ["neck", "chest", 0, 1.485, 0.024],
  ["head", "neck", 0, 1.575, 0.006],
  ...sides([
    ["clav", "chest", 0.045, 1.43, 0.012],
    ["arm", "clav*", 0.188, 1.415, 0.018],
    ["fore", "arm*", 0.306, 1.162, 0.034],
    ["hand", "fore*", 0.374, 0.94, -0.03],
    ["thigh", "hips", 0.092, 0.93, 0.012],
    ["shin", "thigh*", 0.112, 0.505, -0.004],
    ["foot", "shin*", 0.12, 0.092, 0.03],
    ["toe", "foot*", 0.13, 0.03, -0.1],
  ]),
  ...cloakColumns.flatMap((a, i) =>
    cloakRows.map(
      (y, j): Entry => [
        `cloak${i}${j}`,
        j ? `cloak${i}${j - 1}` : "chest",
        Math.sin(a) * (0.2 + j * 0.03),
        y,
        0.03 + Math.cos(a) * (0.13 + j * 0.035),
      ],
    ),
  ),
  ["tailA0", "chest", 0.07, 1.46, 0.13],
  ["tailA1", "tailA0", 0.1, 1.3, 0.2],
  ["tailA2", "tailA1", 0.12, 1.12, 0.24],
  ["tailB0", "chest", -0.02, 1.46, 0.14],
  ["tailB1", "tailB0", -0.03, 1.32, 0.2],
  ["tailB2", "tailB1", -0.04, 1.17, 0.23],
]);

export const shiba = rig([
  ["hips", "", 0, 0.35, 0.15],
  ["loin", "hips", 0, 0.345, 0.04],
  ["chest", "loin", 0, 0.345, -0.06],
  ["neck", "chest", 0, 0.39, -0.165],
  ["head", "neck", 0.0, 0.4881, -0.2485],
  ["jaw", "head", 0.0, 0.48, -0.3046],
  ["earL", "head", -0.055, 0.5829, -0.2789],
  ["earR", "head", 0.055, 0.5829, -0.2789],
  ["tail0", "hips", 0, 0.415, 0.215],
  ["tail1", "tail0", 0.001, 0.478, 0.246],
  ["tail2", "tail1", 0.006, 0.528, 0.214],
  ["tail3", "tail2", 0.021, 0.522, 0.155],
  ...sides([
    ["upper", "chest", 0.056, 0.305, -0.165],
    ["fore", "upper*", 0.064, 0.2, -0.118],
    ["paw", "fore*", 0.063, 0.07, -0.132],
    ["thigh", "hips", 0.05, 0.335, 0.17],
    ["shin", "thigh*", 0.07, 0.215, 0.115],
    ["hock", "shin*", 0.066, 0.115, 0.212],
    ["foot", "hock*", 0.066, 0.034, 0.19],
  ]),
]);
