import type { Land, Site } from "./land";
import { chance } from "./noise";

// A spirit belongs to a place, even when the traveller approaches from the
// other side. Look along the paths into its clearing for a dry, level seat.
export function haunt(land: Land, site: Site) {
  if (chance(site.i, site.j, land.seed + 490) > 0.55) return null;
  const cave = site.kind === "cave",
    shore = site.kind === "valley",
    { x, z } = site.door,
    trails = land.trailsNear(x, z, 130);
  let best = null,
    score = -Infinity;
  for (let i = 0; i < 32; i++) {
    const angle = site.yaw + (cave ? (i / 31 - 0.5) * 2.1 : i * 2.4),
      r = (cave ? 21 : site.pad + 7) + chance(i, 0, site.seed) * (shore ? 61 : 35),
      dx = -Math.sin(angle),
      dz = -Math.cos(angle),
      ax = x + dx * r,
      az = z + dz * r,
      y = land.height(ax, az);
    if (y < 0.45 || (shore && y > 4)) continue;
    const slope =
      Math.hypot(
        land.height(ax + 2, az) - land.height(ax - 2, az),
        land.height(ax, az + 2) - land.height(ax, az - 2),
      ) / 4;
    if (slope > 0.32) continue;
    const wood = land.wood(ax, az, y),
      path = land.path(ax, az, 16, trails);
    // Prefer the verge, where the trees thin out and the stones are in view.
    if (path < 1.6 || (!shore && !cave && wood < 0.12 && r > site.pad + 17 && path > 6)) continue;
    let dry = true;
    for (let d = r - 3; !shore && d > site.pad + 2; d -= 3) {
      if (land.height(x + dx * d, z + dz * d) < 0.3) {
        dry = false;
        break;
      }
    }
    if (!dry) continue;
    const value = -Math.abs(path - 3) * 0.28 - Math.abs(wood - 0.42) * 2 - slope * 5 - (shore ? y : 0);
    if (value > score) {
      best = { x: ax, z: az, yaw: angle, site };
      score = value;
    }
  }
  return best;
}
