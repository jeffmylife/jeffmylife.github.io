// Work that would cause a hitch is written as a generator and spread over
// many frames, a few milliseconds at a time, nearest and most urgent first.
export type Work = Generator<void, void, void>;
interface Job {
  work: Work;
  rank: () => number;
  cancelled: () => boolean;
}
export class Jobs {
  private list: Job[] = [];
  private busy: Job | null = null;

  add(work: Work, rank: () => number, cancelled: () => boolean = () => false) {
    this.list.push({ work, rank, cancelled });
  }
  get waiting() {
    return this.list.length + (this.busy ? 1 : 0);
  }
  run(milliseconds: number) {
    const end = performance.now() + milliseconds;
    do {
      if (!this.busy) {
        this.list = this.list.filter((j) => !j.cancelled());
        let best = -1,
          rank = Infinity;
        for (let i = 0; i < this.list.length; i++) {
          const r = this.list[i].rank();
          if (r < rank) [best, rank] = [i, r];
        }
        if (best < 0) return;
        this.busy = this.list.splice(best, 1)[0];
      }
      if (this.busy.cancelled() || this.busy.work.next().done) this.busy = null;
    } while (performance.now() < end);
  }
  clear() {
    this.list = [];
    this.busy = null;
  }
}
