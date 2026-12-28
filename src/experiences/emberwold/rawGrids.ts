type Asked =
  | { wasm: string; seed: number }
  | { id: number; x: number; z: number; step: number; n: number };
type Told = { t: "ready" } | { t: "failed" } | { t: "grid"; id: number; raw: Float32Array<ArrayBuffer> };

interface Grid {
  // Null when the Worker gave up, and the land has to be asked directly.
  raw: Float32Array | null;
  done: Promise<void>;
}
const patience = 5000;

// Has the bare land worked out in a Worker, a whole tile to a message. Until
// that is ready, and wherever it cannot run, `ask` says null and nothing else
// changes: the caller does the same sums itself and gets the same ground.
export class RawGrids {
  private worker: Worker | null = null;
  private ready = false;
  private next = 0;
  private readonly waiting = new Map<number, (raw: Float32Array | null) => void>();

  constructor(seed: number) {
    if (typeof Worker === "undefined" || typeof WebAssembly === "undefined") return;
    try {
      const worker = new Worker("/wasm/terrain-worker.js", { type: "module" });
      worker.onmessage = ({ data: m }: MessageEvent<Told>) => {
        if (m.t === "ready") this.ready = true;
        else if (m.t === "grid") this.waiting.get(m.id)?.(m.raw);
        else this.dispose();
      };
      worker.onerror = (e) => {
        e.preventDefault();
        this.dispose();
      };
      this.worker = worker;
      this.tell({ wasm: new URL("/wasm/emberwold-core.wasm", location.href).href, seed });
    } catch {
      this.dispose();
    }
  }
  private tell(m: Asked) {
    this.worker?.postMessage(m);
  }

  // The land at n by n points from (x, z), row by row.
  ask(x: number, z: number, step: number, n: number): Grid | null {
    if (!this.worker || !this.ready) return null;
    const id = this.next++,
      grid: Grid = { raw: null, done: Promise.resolve() };
    grid.done = new Promise((done) => {
      const late = setTimeout(() => this.dispose(), patience);
      this.waiting.set(id, (raw) => {
        clearTimeout(late);
        this.waiting.delete(id);
        grid.raw = raw;
        done();
      });
    });
    this.tell({ id, x, z, step, n });
    return grid;
  }
  dispose() {
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    for (const give of [...this.waiting.values()]) give(null);
  }
}
