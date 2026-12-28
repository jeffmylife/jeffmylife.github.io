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
  ["head", "neck", 0, 0.498, -0.252],
  ["jaw", "head", 0, 0.473, -0.318],
  ["earL", "head", -0.05, 0.566, -0.281],
  ["earR", "head", 0.05, 0.566, -0.281],
  ["tail0", "hips", 0, 0.405, 0.2],
  ["tail1", "tail0", 0, 0.47, 0.22],
  ["tail2", "tail1", 0.004, 0.52, 0.186],
  ["tail3", "tail2", 0.016, 0.511, 0.117],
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

// The sculptor and the shader must agree on where a shiba's face is. It is
// measured from the point between the eyes, then made a little larger.
export const shibaHead: V = [0, 0.52, -0.285];
export const shibaHeadSize = 1.075;
// Its right eye: `out` is the way it faces, `along` runs up to its outer corner.
export const shibaEye = {
  at: [0.0302, -0.0005, -0.0512] as V,
  out: [0.602, 0.1, -0.792] as V,
  along: [0.728, 0.34, 0.596] as V,
  up: [-0.329, 0.935, -0.132] as V,
  // Half its length, then how far the lids open above and below.
  size: [0.0112, 0.0076, 0.0067] as V,
};

// At rest the withers stand 1.17 m high. A fore knee folds back beneath
// the elbow, the hind hock folds forward beneath the stifle.
export const deer = rig([
  ["hips", "", 0, 0.99, 0.405],
  ["loin", "hips", 0, 0.965, 0.125],
  ["chest", "loin", 0, 0.965, -0.155],
  ["neck", "chest", 0, 0.96, -0.36],
  ["crest", "neck", 0, 1.235, -0.59],
  ["head", "crest", 0, 1.56, -0.754],
  ["tail", "hips", 0, 1.065, 0.602],
  ...sides([
    ["ear", "head", 0.052, 1.606, -0.745],
    ["shoulder", "chest", 0.104, 0.953, -0.439],
    ["elbow", "shoulder*", 0.112, 0.676, -0.305],
    ["knee", "elbow*", 0.112, 0.397, -0.393],
    ["wrist", "knee*", 0.112, 0.121, -0.373],
    ["hoof", "wrist*", 0.112, 0.049, -0.405],
    ["thigh", "hips", 0.108, 0.98, 0.448],
    ["stifle", "thigh*", 0.116, 0.648, 0.284],
    ["hock", "stifle*", 0.116, 0.401, 0.522],
    ["ankle", "hock*", 0.116, 0.121, 0.47],
    ["foot", "ankle*", 0.116, 0.049, 0.438],
  ]),
]);
