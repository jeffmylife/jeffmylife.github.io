import { DurableObject } from "cloudflare:workers";
import { fade, leave, nothing, type Change, type Traces } from "../src/experiences/emberwold/traces";
import { scribeFor, type Bindings } from "./worker";

const seconds = () => Math.floor(Date.now() / 1000);
const patience = 5 * 60_000;

// What travellers have left in one square of one land. Every copy of the land
// shares it, and it is the only writer, so nothing here can ever conflict.
export class Region extends DurableObject<Bindings> {
  private traces: Traces | null = null;

  private async open(land: string, region: string) {
    if (this.traces) return this.traces;
    const { kv } = this.ctx.storage;
    let known = kv.get<Traces>("traces");
    if (!known) {
      known = (await scribeFor(this.env, land, region).recall(land, region)) ?? nothing();
      // Someone else may have opened it while the record was being fetched.
      if (this.traces) return this.traces;
      kv.put("where", { land, region });
      kv.put("traces", known);
    }
    return (this.traces = known);
  }
  async read(land: string, region: string) {
    return fade(await this.open(land, region), seconds());
  }
  async add(land: string, region: string, changes: Change[]) {
    const traces = await this.open(land, region),
      now = seconds();
    for (const c of changes) leave(traces, c, now);
    this.ctx.storage.kv.put("traces", traces);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + patience);
  }
  // Hand the whole square to the scribe, however much has changed since.
  async alarm() {
    const { kv } = this.ctx.storage,
      where = kv.get<{ land: string; region: string }>("where"),
      traces = kv.get<Traces>("traces");
    if (where && traces) await scribeFor(this.env, where.land, where.region).record({ ...where, traces });
  }
}
