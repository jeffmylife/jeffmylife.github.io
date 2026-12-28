import { DurableObject } from "cloudflare:workers";
import { fade, leave, nothing, type Change, type Traces } from "../src/experiences/emberwold/traces";
import { scribeFor, type Bindings } from "./worker";

const seconds = () => Math.floor(Date.now() / 1000);
const patience = 5 * 60_000;
// How many deeds are remembered, so that hearing of one again changes nothing.
const remembered = 256;

// What travellers have left in one square of one land. Every copy of the land
// shares it, and it is the only writer, so nothing here can ever conflict. A
// square that nobody has changed keeps nothing at all.
export class Region extends DurableObject<Bindings> {
  private traces: Traces | null = null;

  // Null when it is not known what was here before.
  private async open(land: string, region: string) {
    if (this.traces) return this.traces;
    const { kv } = this.ctx.storage,
      known = kv.get<Traces>("traces");
    if (known) return (this.traces = known);
    const answer = await scribeFor(this.env, land, region).recall(land, region);
    // Someone else may have opened it while the record was being fetched.
    if (this.traces) return this.traces;
    if (answer.status === "unavailable") return null;
    if (answer.status === "absent") return (this.traces = nothing());
    // Kept, so that the record is only ever asked for it once.
    kv.put("where", { land, region });
    kv.put("traces", answer.traces);
    return (this.traces = answer.traces);
  }
  async read(land: string, region: string) {
    return fade((await this.open(land, region)) ?? nothing(), seconds());
  }
  // False means nothing was kept, because what was here before cannot be read
  // yet: writing now would wipe it out. Whoever asked should try again later.
  async add(land: string, region: string, changes: Change[]) {
    const traces = await this.open(land, region);
    if (!traces) return false;
    const { kv } = this.ctx.storage,
      now = seconds(),
      done = new Set(kv.get<string[]>("done"));
    let changed = false;
    for (const { op, ...c } of changes) {
      if (op && done.has(op)) continue;
      if (op) done.add(op);
      leave(traces, c, now);
      changed = true;
    }
    if (!changed) return true;
    // Written together or not at all, since nothing is awaited in between.
    kv.put("where", { land, region });
    kv.put("traces", traces);
    kv.put("done", [...done].slice(-remembered));
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + patience);
    return true;
  }
  // Hand the whole square to the scribe, however much has changed since.
  async alarm() {
    const { kv } = this.ctx.storage,
      where = kv.get<{ land: string; region: string }>("where"),
      traces = kv.get<Traces>("traces");
    if (where && traces) await scribeFor(this.env, where.land, where.region).record({ ...where, traces });
  }
}
