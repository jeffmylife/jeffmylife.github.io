import {
  add,
  blend,
  bound,
  carve,
  cast,
  chain,
  clamp,
  curve,
  dot,
  egg,
  flip,
  grow,
  join,
  limb,
  mirror,
  mix3,
  noise,
  reduce,
  sheet,
  smooth,
  soften,
  sub,
  unit,
  type Field,
  type V,
} from "./clay";
import { only, type Piece } from "./bind";
import { deer as rig, indexOf } from "../../src/experiences/emberwold/rig";

const b = indexOf(rig);
const at = (name: string) => rig[b[name]].at;
const head = only(rig, "head");

// A long rib cage, pinched flank and raised haunch. The blade runs up and
// back from the point of the shoulder, over the sides of the ribs.
const barrel = blend(
  0.105,
  egg([0, 0.898, -0.17], [0.192, 0.247, 0.399], [0.09, 0, 0]),
  egg([0, 0.91, -0.377], [0.147, 0.216, 0.193]),
  egg([0, 0.926, 0.151], [0.16, 0.193, 0.361], [-0.09, 0, 0]),
  egg([0, 0.951, 0.425], [0.18, 0.209, 0.231]),
  mirror(egg([0.105, 0.952, -0.343], [0.092, 0.228, 0.125], [0.41, 0, 0.08])),
);
const neck = blend(
  0.07,
  egg([0, 1.094, -0.46], [0.15, 0.31, 0.182], [-0.69, 0, 0]),
  egg([0, 1.314, -0.62], [0.114, 0.258, 0.131], [-0.46, 0, 0]),
  limb([0, 1.299, -0.62], [0, 1.557, -0.751], 0.113, 0.083),
  // The line of the throat and the ridge over the withers.
  egg([0, 1.204, -0.637], [0.076, 0.248, 0.075], [-0.57, 0, 0]),
  egg([0, 1.105, -0.292], [0.084, 0.079, 0.205], [0.24, 0, 0]),
);
const skull = blend(
  0.032,
  egg([0, 1.569, -0.796], [0.086, 0.096, 0.13], [-0.24, 0, 0]),
  mirror(egg([0.035, 1.516, -0.827], [0.049, 0.075, 0.081], [-0.41, 0, 0])),
  mirror(egg([0.058, 1.592, -0.861], [0.035, 0.03, 0.051], [-0.33, 0.19, 0])),
  egg([0, 1.534, -0.925], [0.06, 0.071, 0.146], [-0.49, 0, 0]),
  limb([0, 1.539, -0.941], [0, 1.456, -1.069], 0.049, 0.037),
  mirror(egg([0.019, 1.44, -1.059], [0.029, 0.035, 0.04], [-0.36, 0, 0])),
  egg([0, 1.441, -0.971], [0.041, 0.032, 0.107], [-0.405, 0, 0]),
);
const eye: V = [0.083, 1.566, -0.872];
const face = carve(
  0.008,
  skull,
  egg([0, 1.451, -1.108], [0.043, 0.026, 0.035]),
  mirror(egg([0.095, 1.565, -0.878], [0.022, 0.017, 0.03], [0, 0.41, 0])),
  // A shallow hollow in front of each eye.
  mirror(egg([0.075, 1.534, -0.919], [0.014, 0.019, 0.042], [-0.36, 0.4, 0])),
  egg([0, 1.413, -1.057], [0.061, 0.0028, 0.055], [-0.32, 0, 0]),
);

function leg(front: boolean) {
  const x = front ? 0.112 : 0.116,
    z = front ? -0.373 : 0.47,
    joint = (name: string) => at(name + "R");
  const upper = front
    ? blend(
        0.037,
        limb(joint("shoulder"), joint("elbow"), 0.084, 0.057),
        egg([0.119, 0.795, -0.37], [0.076, 0.181, 0.107], [-0.36, 0, 0]),
        limb(joint("elbow"), joint("knee"), 0.053, 0.029),
        egg([x, 0.612, -0.334], [0.05, 0.119, 0.061], [0.26, 0, 0]),
        egg([x, 0.405, -0.384], [0.032, 0.053, 0.039]),
      )
    : blend(
        0.045,
        egg([0.103, 0.863, 0.413], [0.099, 0.257, 0.181], [0.34, 0, 0]),
        egg([0.09, 0.849, 0.531], [0.077, 0.204, 0.094], [0.36, 0, 0]),
        limb(joint("thigh"), joint("stifle"), 0.098, 0.066),
        egg([x, 0.598, 0.364], [0.064, 0.16, 0.089], [-0.686, 0, 0]),
        limb(joint("stifle"), joint("hock"), 0.062, 0.027),
        egg([x, 0.419, 0.535], [0.029, 0.063, 0.03], [0.35, 0, 0]),
      );
  const start = joint(front ? "knee" : "hock"),
    end = joint(front ? "wrist" : "ankle");
  return blend(
    0.014,
    upper,
    chain([start, mix3(start, end, 0.61), end, joint(front ? "hoof" : "foot")], [0.029, 0.019, 0.023, 0.023]),
    limb(add(start, [0, 0, 0.026]), add(end, [0, 0, 0.014]), 0.012, 0.01),
    egg([x, 0.12, z + 0.004], [0.027, 0.036, 0.032], [0.39, 0, 0]),
  );
}

const trunk = bound([0, 0.95, 0], 0.75, barrel, 0.13),
  fore = bound([0.11, 0.56, -0.38], 0.57, leg(true), 0.13),
  hind = bound([0.115, 0.58, 0.416], 0.64, leg(false), 0.13),
  arch = bound([0, 1.235, -0.523], 0.493, neck, 0.13),
  skullField = bound([0, 1.521, -0.89], 0.29, face, 0.13);
const hide: Field = (x, y, z) => {
  x = Math.abs(x);
  let d = soften(trunk(x, y, z), arch(x, y, z), 0.092);
  d = soften(d, skullField(x, y, z), 0.043);
  d = soften(d, fore(x, y, z), 0.051);
  return soften(d, hind(x, y, z), 0.062);
};

// Weight the leg by height so the slender lower bones stay separate even
// where they fold back alongside one another. The muzzle follows the poll.
function bind([x, y, z]: V): [number, number][] {
  const s = x < 0 ? "L" : "R",
    front = z < 0,
    free =
      smooth(front ? 1.02 : 1.06, 0.65, y) *
      smooth(0.025, 0.09, Math.abs(x)) *
      (front ? smooth(-0.106, -0.234, z) : smooth(0.094, 0.219, z)),
    poll = smooth(1.437, 1.56, y) * smooth(-0.609, -0.72, z) + smooth(-0.82, -0.92, z),
    top = clamp(poll),
    crest = smooth(1.11, 1.358, y - 0.24 * (z + 0.59)),
    base = smooth(0.831, 1.11, y - 0.65 * (z + 0.36)) * smooth(-0.23, -0.484, z),
    hips = smooth(-0.035, 0.393, z),
    chest = smooth(0.192, -0.152, z),
    rest = (1 - free) * (1 - top);
  const weights: [number, number][] = [
    [b.head, top],
    [b.crest, rest * base * crest],
    [b.neck, rest * base * (1 - crest)],
    [b.chest, rest * (1 - base) * chest],
    [b.loin, rest * (1 - base) * (1 - hips - chest)],
    [b.hips, rest * (1 - base) * hips],
  ];
  if (free > 0) {
    const elbow = smooth(0.754, 0.58, y),
      joint = smooth(0.448, 0.356, y),
      ankle = smooth(0.158, 0.088, y),
      sole = smooth(0.08, 0.048, y);
    weights.push(
      [b[(front ? "shoulder" : "thigh") + s], free * (1 - elbow)],
      [b[(front ? "elbow" : "stifle") + s], free * (elbow - joint)],
      [b[(front ? "knee" : "hock") + s], free * (joint - ankle)],
      [b[(front ? "wrist" : "ankle") + s], free * (ankle - sole)],
      [b[(front ? "hoof" : "foot") + s], free * sole],
    );
  }
  return weights;
}

const coat: Piece["paint"] = ({ p: [x, y, z], n }, open) => {
  const ax = Math.abs(x),
    w = noise(x * 31, y * 30, z * 28) * 0.013,
    belly = smooth(0.85, 0.685, y + w) * smooth(0.24, 0.112, ax) * smooth(0.562, 0.684, y),
    inner = smooth(0.091, 0.04, ax) * smooth(0.34, 0.72, y) * smooth(0.872, 0.68, y),
    rump = smooth(0.513, 0.62, z + w - ax * 0.27) * smooth(1.104, 1.004, y) * smooth(0.46, 0.75, y),
    bib = smooth(-0.651, -0.777, z + ax * 0.72 + w) * smooth(1.1, 1.42, y) * smooth(1.535, 1.447, y),
    chin = smooth(1.489, 1.443, y - (z + 0.9) * 0.35) * smooth(-0.815, -0.923, z),
    lip = smooth(-0.987, -1.064, z) * smooth(1.48, 1.437, y + w),
    socket = Math.hypot((ax - eye[0]) * 1.2, y - eye[1], (z - eye[2]) * 0.71),
    cream = Math.max(
      belly,
      inner,
      rump,
      bib,
      chin,
      lip,
      smooth(0.047, 0.022, socket) * smooth(0.012, 0.023, socket) * 0.72,
    ),
    saddle = smooth(0.972, 1.155, y + w) * smooth(-0.625, -0.345, z),
    cape = smooth(-0.272, -0.59, z) * smooth(1.559, 1.29, y) * smooth(0.733, 1.1, y),
    dark = Math.max(
      saddle,
      0.67 * cape,
      smooth(0.53, 0.08, y) * 0.85,
      smooth(1.523, 1.601, y) * smooth(-0.643, -0.854, z) * 0.84,
      smooth(0.028, 0.016, socket),
      0.76 * smooth(-0.947, -1.079, z) * smooth(1.444, 1.492, y),
    ),
    lie = mix3(
      mix3([0, -1, 0.1], [x, -0.34, 1], smooth(0.58, 0.915, y)),
      [x, -1, 0.34],
      smooth(-0.236, -0.535, z),
    ),
    d = mix3(lie, [x * 5, 0.41, 1], smooth(-0.71, -0.91, z));
  return { data: [0, open, cream, dark], flow: unit(add(d, n, -dot(d, n))), extra: cape };
};

export function deer(): Piece[] {
  const pieces: Piece[] = [
    {
      mesh: reduce(cast(hide, [-0.26, 0.01, -1.15], [0.26, 1.71, 0.72], 0.0055), 13600, 0.003, 0.105),
      bones: bind,
      paint: coat,
    },
  ];
  const nose = carve(
    0.0027,
    blend(
      0.009,
      egg([0, 1.453, -1.09], [0.04, 0.027, 0.025], [-0.48, 0, 0]),
      mirror(egg([0.023, 1.444, -1.087], [0.019, 0.02, 0.022])),
      egg([0, 1.43, -1.09], [0.022, 0.015, 0.017]),
    ),
    mirror(egg([0.026, 1.452, -1.107], [0.009, 0.01, 0.015], [0.3, -0.55, -0.27])),
    mirror(egg([0.033, 1.446, -1.103], [0.009, 0.004, 0.013], [0.3, -0.55, -0.4])),
    egg([0, 1.425, -1.109], [0.0016, 0.02, 0.008]),
  );
  pieces.push({
    mesh: reduce(cast(nose, [-0.05, 1.405, -1.122], [0.05, 1.49, -1.046], 0.002), 770, 0.0008),
    bones: head,
    paint: (_, o) => ({ data: [0.4, o, 0, 0] }),
  });

  for (const s of [-1, 1]) {
    const side = s < 0 ? "L" : "R";
    // A domed almond with a slightly higher outer corner. Carry coordinates
    // across the cornea to paint the iris and the lash line.
    const dome = sheet(
      22,
      5,
      (u, v) => {
        const a = u * Math.PI * 2,
          r = 1 - v,
          h = 0.029 * r * Math.cos(a),
          k = 0.0185 * r * Math.sin(a) * (1 - 0.24 * Math.cos(a) ** 2),
          depth = 0.011 - 0.018 * r * r;
        return [
          s * (eye[0] + h * 0.395 + depth * 0.92),
          eye[1] + k + h * 0.21,
          eye[2] + h * 0.92 - depth * 0.395,
        ];
      },
      true,
    );
    pieces.push({
      mesh: s > 0 ? flip(dome) : dome,
      bones: head,
      paint: ({ uv }) => {
        const [u, v] = uv!,
          a = u * 2 * Math.PI;
        return { data: [0.2, 1, 0.5 + 0.5 * (1 - v) * Math.cos(a), 0.5 + 0.5 * (1 - v) * Math.sin(a)] };
      },
    });

    // Rolled rim around a deep, forward-facing cup. The ear narrows to a
    // folded stalk at the base and a swept point at its far end.
    const ear = sheet(
      18,
      12,
      (u, v) => {
        const a = u * Math.PI * 2,
          width = Math.sin(Math.PI * v) ** 0.76,
          w = Math.cos(a) * (0.048 * width + 0.013 * (1 - v)),
          l = v * 0.2;
        return add(at("ear" + side), [
          s * (0.821 * l - 0.57 * w),
          0.57 * l + 0.821 * w + 0.014 * width,
          0.023 * v +
            0.03 * width * (1 - 1.25 * Math.cos(a) ** 2) -
            Math.sin(a) * (0.007 + 0.008 * (1 - v)) * (1 - v ** 9),
        ]);
      },
      true,
    );
    pieces.push({
      mesh: s > 0 ? flip(ear) : ear,
      bones: only(rig, "ear" + side),
      paint: ({ uv }, o) => {
        const [u, v] = uv!,
          inside = smooth(0, 0.91, Math.sin(2 * Math.PI * u)) * smooth(1, 0.84, v);
        return {
          data: [0, o, 0.81 * inside, 0.56 + 0.44 * smooth(0.73, 1, v)],
          flow: [s * 0.82, 0.57, 0],
          extra: -inside,
        };
      },
    });

    for (const foot of ["hoof", "foot"]) {
      const name = foot + side,
        centre = at(name);
      // Two separate tapering toes with a level sole.
      const toes = [-1, 1].map((e) =>
        sheet(
          10,
          5,
          (u, v) => {
            const a = u * Math.PI * 2,
              width = [0, 0.88, 1, 0.89, 0.69, 0][Math.round(v * 5)];
            return add(centre, [
              e * (0.015 + 0.003 * v) + 0.015 * width * Math.cos(a),
              [-0.049, -0.049, -0.04, -0.014, 0.003, 0.012][Math.round(v * 5)],
              0.037 * width * Math.sin(a) - 0.032 * (1 - v),
            ]);
          },
          true,
        ),
      );
      pieces.push({
        mesh: flip(join(...toes)),
        bones: only(rig, name),
        paint: (_, o) => ({ data: [0.6, o, 0, 0] }),
      });
    }
  }
  const tail = grow(
    chain(
      [
        [0, 1.063, 0.599],
        [0, 1.027, 0.679],
        [0, 0.954, 0.714],
        [0, 0.871, 0.724],
      ],
      [0.036, 0.05, 0.044, 0.008],
      0.037,
    ),
    (x, y, z) => noise(x * 65, y * 20, z * 65) * 0.004,
  );
  pieces.push({
    mesh: reduce(cast(tail, [-0.077, 0.85, 0.53], [0.077, 1.12, 0.79], 0.007), 420, 0.002),
    bones: only(rig, "tail"),
    paint: ({ n }, o) => ({ data: [0, o, smooth(0.39, -0.41, n[2] + n[1]), 0.54], flow: [0, -1, 0.31] }),
  });
  return pieces;
}

// Each beam sweeps out past the ear, then turns in at the crown. Tines
// broaden where they spring from it, with fluting that fades to ivory.
export function antlers(): Piece[] {
  const pieces: Piece[] = [];
  for (const s of [-1, 1]) {
    const limbs: Field[] = [];
    const sections: { field: Field; flow: V; tip: number; root: number }[] = [];
    function branch(path: V[], radius: number, beam = false, burr = false) {
      const route = curve(
        path.map(([x, y, z]) => [
          x * s * (1 + 0.04 * s),
          y + 0.015 * s * Math.sin((y - 1.65) * 11),
          z + 0.026 * s * (y - 1.65),
        ]),
        burr ? 6 : beam ? 30 : 12,
      );
      const radii = route.map((_, i) => {
        const t = i / (route.length - 1);
        return burr
          ? radius * (0.76 + 0.31 * Math.sin(t * Math.PI))
          : radius * (beam ? 1.08 - 0.55 * t : 1.32 - 0.96 * t) * (1 - 0.84 * smooth(0.57, 1, t)) + 0.001;
      });
      const centre = route[Math.floor(route.length / 2)];
      const reach = Math.max(...route.map((q) => Math.hypot(...sub(q, centre)))) + 0.057;
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1],
          c = route[i];
        sections.push({
          field: limb(a, c, radii[i - 1], radii[i]),
          flow: unit(sub(c, a)),
          tip: burr ? 0 : smooth(0.5, 0.97, (i - 0.5) / (route.length - 1)),
          root: burr ? 1 : beam ? 0.6 : 0.28,
        });
      }
      const stem = chain(route, radii, burr ? 0.001 : 0.004);
      const fluted = burr
        ? grow(stem, (x, y, z) => 0.0035 * Math.cos(11 * Math.atan2(z + 0.782, x - s * 0.065)))
        : stem;
      limbs.push(bound(centre, reach, fluted));
    }
    branch(
      [
        [0.046, 1.62, -0.79],
        [0.078, 1.718, -0.773],
        [0.175, 1.829, -0.68],
        [0.305, 1.942, -0.55],
        [0.387, 2.066, -0.46],
        [0.421, 2.181, -0.432],
        [0.4, 2.319, -0.466],
        [0.337, 2.458, -0.565],
      ],
      0.035,
      true,
    );
    branch(
      [
        [0.059, 1.661, -0.784],
        [0.071, 1.698, -0.78],
      ],
      0.042,
      false,
      true,
    );
    // Brow, bez and trez.
    branch(
      [
        [0.077, 1.714, -0.776],
        [0.114, 1.744, -0.86],
        [0.129, 1.813, -0.967],
        [0.12, 1.911, -1.024],
      ],
      0.023,
    );
    branch(
      [
        [0.126, 1.776, -0.722],
        [0.189, 1.838, -0.784],
        [0.222, 1.934, -0.85],
        [0.216, 2.022, -0.876],
      ],
      0.018,
    );
    branch(
      [
        [0.292, 1.932, -0.56],
        [0.326, 2.002, -0.634],
        [0.339, 2.145, -0.715],
        [0.301, 2.261, -0.749],
      ],
      0.023,
    );
    // A fork behind and a high inside point.
    branch(
      [
        [0.387, 2.066, -0.462],
        [0.418, 2.112, -0.352],
        [0.45, 2.195, -0.245],
        [0.457, 2.31, -0.19],
      ],
      0.022,
    );
    branch(
      [
        [0.432, 2.145, -0.302],
        [0.519, 2.22, -0.296],
        [0.557, 2.332, -0.326],
      ],
      0.013,
    );
    branch(
      [
        [0.419, 2.18, -0.432],
        [0.362, 2.237, -0.364],
        [0.299, 2.344, -0.312],
        [0.269, 2.451, -0.313],
      ],
      0.019,
    );
    // Cast the whole side in one piece so the tines flare continuously
    // out of the beam. Read the direction of the grain off the nearest tine.
    const horn = blend(0.019, ...limbs);
    const mesh = reduce(
      cast(horn, [s < 0 ? -0.63 : -0.02, 1.555, -1.08], [s < 0 ? 0.02 : 0.63, 2.51, -0.13], 0.0039),
      2780,
      0.0025,
      0.075,
    );
    pieces.push({
      mesh,
      bones: head,
      paint: ({ p }, o) => {
        let nearest = sections[0],
          d = Infinity;
        for (const q of sections) {
          const f = q.field(...p);
          if (f < d) {
            d = f;
            nearest = q;
          }
        }
        return { data: [0.8, o, nearest.tip, nearest.root], flow: nearest.flow };
      },
    });
  }
  return pieces;
}
