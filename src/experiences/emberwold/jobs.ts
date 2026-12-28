// Work that would cause a hitch is written as a generator and spread over
// many frames, a few milliseconds at a time, nearest and most urgent first.
// Work that yields a promise is set aside until it settles.
export type Work = Generator<void | Promise<unknown>, void, void>;
interface Job {
  work: Work;
  rank: () => number;
  cancelled: () => boolean;
}
export class Jobs {
  private list: Job[] = [];
  private busy: Job | null = null;
  private readonly aside = new Set<Job>();

  add(work: Work, rank: () => number, cancelled: () => boolean = () => false) {
    this.list.push({ work, rank, cancelled });
  }
  get waiting() {
    return this.list.length + this.aside.size + (this.busy ? 1 : 0);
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
      const job = this.busy;
      if (job.cancelled()) this.busy = null;
      else {
        const { done, value } = job.work.next();
        if (done || value) this.busy = null;
        if (!done && value) this.wait(job, value);
      }
    } while (performance.now() < end);
  }
  private wait(job: Job, until: Promise<unknown>) {
    const back = () => {
      if (this.aside.delete(job)) this.list.push(job);
    };
    this.aside.add(job);
    until.then(back, back);
  }
  clear() {
    this.list = [];
    this.busy = null;
    this.aside.clear();
  }
}
