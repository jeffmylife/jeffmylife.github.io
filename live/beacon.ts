import { DurableObject } from "cloudflare:workers";
import type { Bindings } from "./worker";

// One cell of crowd density reported by a room copy: [cellX, cellZ, count, flame].
// flame = 0..5 for a single colour, 6 for warm mixed bonfire gold.
export type CellSample = number[];

export interface BeaconSummary {
  landPeople: number;
  copies: number;
  cells: CellSample[];
}

interface CopyState {
  people: number;
  cells: CellSample[];
  at: number;
}

const staleMs = 20_000;
const maxCells = 1024;

// Shares distant firelight across all active copies of one land. Purely
// in-memory: sleeps for $0 when a land is quiet, and never writes to storage.
export class Beacon extends DurableObject<Bindings> {
  private readonly copies = new Map<number, CopyState>();

  async report(copy: number, people: number, cells: CellSample[]): Promise<BeaconSummary> {
    const now = Date.now();
    if (people > 0) this.copies.set(copy, { people, cells: cells.slice(0, 256), at: now });
    else this.copies.delete(copy);

    let landPeople = 0;
    const merged = new Map<string, { x: number; z: number; count: number; flame: number; mixed: boolean }>();

    for (const [id, state] of [...this.copies]) {
      if (now - state.at > staleMs) {
        this.copies.delete(id);
        continue;
      }
      landPeople += state.people;
      for (const [x, z, count, flame] of state.cells) {
        if (count <= 0) continue;
        const key = `${x},${z}`,
          known = merged.get(key);
        if (!known) {
          if (merged.size >= maxCells) continue;
          merged.set(key, { x, z, count, flame, mixed: flame === 6 });
        } else {
          if (known.flame !== flame) known.mixed = true;
          known.count += count;
        }
      }
    }

    const out: CellSample[] = [];
    for (const c of merged.values()) out.push([c.x, c.z, c.count, c.mixed ? 6 : c.flame]);
    return { landPeople, copies: this.copies.size, cells: out };
  }
}
