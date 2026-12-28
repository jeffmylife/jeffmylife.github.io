import { DurableObject } from "cloudflare:workers";
import { isTraces, type Traces } from "../src/experiences/emberwold/traces";
import type { Bindings } from "./worker";

interface Page {
  land: string;
  region: string;
  traces: Traces;
}
const often = 60_000;
const batch = 100;
const recalls = 2000; // a day

// The only thing that ever talks to Convex. It gathers changed squares from
// every land and writes them down together, once a minute at most. However
// many people play, that is never more than 44,640 calls in a month, plus at
// most 62,000 to look up squares that have not been opened before.
export class Scribe extends DurableObject<Bindings> {
  async record(page: Page) {
    this.ctx.storage.kv.put(`page ${page.land}@${page.region}`, page);
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + often);
  }

  async recall(land: string, region: string): Promise<Traces | null> {
    const { kv } = this.ctx.storage,
      waiting = kv.get<Page>(`page ${land}@${region}`);
    if (waiting) return waiting.traces;
    const today = Math.floor(Date.now() / 86_400_000),
      asked = kv.get<{ today: number; n: number }>("asked"),
      n = asked?.today === today ? asked.n : 0;
    if (!this.env.CONVEX_URL || n >= recalls) return null;
    kv.put("asked", { today, n: n + 1 });
    try {
      const found = await this.convex("query", "lands:recall", { land, region });
      return isTraces(found) ? found : null;
    } catch (e) {
      console.warn("recall failed", String(e));
      return null;
    }
  }

  async alarm() {
    // Until Convex is connected, the pages simply wait here.
    if (!this.env.CONVEX_URL) return;
    const { storage } = this.ctx,
      pages = [...storage.kv.list<Page>({ prefix: "page ", limit: batch })];
    if (!pages.length) return;
    const failed = storage.kv.get<number>("failed") ?? 0;
    try {
      await this.convex("mutation", "lands:save", { pages: pages.map(([, page]) => page) });
      // A square may have changed again while it was being written down.
      for (const [key, page] of pages)
        if (JSON.stringify(storage.kv.get(key)) === JSON.stringify(page)) storage.kv.delete(key);
      if (failed) storage.kv.delete("failed");
      if (![...storage.kv.list({ prefix: "page ", limit: 1 })].length) return;
      await storage.setAlarm(Date.now() + often);
    } catch (e) {
      // Nothing is lost: the pages wait here, and are tried again ever later.
      console.warn("Convex did not answer", String(e));
      storage.kv.put("failed", failed + 1);
      await storage.setAlarm(Date.now() + Math.min(6 * 3_600_000, often * 2 ** Math.min(failed, 9)));
    }
  }

  private async convex(kind: "query" | "mutation", path: string, args: object): Promise<unknown> {
    const response = await fetch(`${this.env.CONVEX_URL}/api/${kind}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, format: "json", args: { ...args, secret: this.env.CONVEX_SECRET ?? "" } }),
      signal: AbortSignal.timeout(10_000),
    });
    const answer = (await response.json()) as { status: string; value?: unknown; errorMessage?: string };
    if (!response.ok || answer.status !== "success") throw Error(answer.errorMessage ?? `${response.status}`);
    return answer.value;
  }
}
