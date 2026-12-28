import { smooth } from "./noise";

// What a blow does to whatever it lands on.
export interface Blow {
  damage: number;
  // How much shadow it knocks loose from something still wearing it.
  breaks: number;
  push: number;
  heavy: boolean;
  // Sunlight on the steel, which shatters off one enemy onto the next.
  radiant?: boolean;
}
export type Cut = "sweep" | "back" | "cleave" | "heavy";
export interface Move extends Blow {
  // Seconds from the start: drawn back, landing, free to go on, and over.
  wind: number;
  lands: number;
  next: number;
  long: number;
  reach: number;
  // Radians to either side.
  wide: number;
  // How hard it carries you forward.
  step: number;
}
export const moves: Record<Cut, Move> = {
  sweep: { wind: 0.09, lands: 0.17, next: 0.3, long: 0.52, reach: 3, wide: 0.95, step: 2.2, damage: 14, breaks: 0.12, push: 3.2, heavy: false },
  back: { wind: 0.07, lands: 0.15, next: 0.3, long: 0.52, reach: 3, wide: 0.95, step: 2.2, damage: 15, breaks: 0.13, push: 3.2, heavy: false },
  cleave: { wind: 0.16, lands: 0.3, next: 0.58, long: 0.82, reach: 3.4, wide: 0.7, step: 7.5, damage: 30, breaks: 0.3, push: 6, heavy: true },
  heavy: { wind: 0.1, lands: 0.22, next: 0.56, long: 0.84, reach: 4.3, wide: 1.3, step: 6, damage: 36, breaks: 0.42, push: 9, heavy: true },
};
const combo: Cut[] = ["sweep", "back", "cleave"];

// How a blow aimed at the player ends.
export type Clash = "hit" | "block" | "parry" | "slip";

const charged = 0.35; // seconds held before a cut becomes a heavy one
const parrying = 0.22; // a guard raised this recently turns a blow aside
export const quick = 0.26; // seconds a quickstep lasts, when nothing can touch you
const again = 0.52; // before another quickstep

// The player's side of a fight: which cut is running, whether the guard is up,
// and what that means for a blow arriving now. It draws and hears nothing.
export class Fighter {
  cut: Cut | null = null;
  t = 0;
  // Seconds the present cut has been held back.
  drawn = 0;
  guarding = false;
  // A quickstep under way, from 0 to 1. Below zero, there is none.
  stepping = -1;
  private held = false;
  private queued = false;
  private place = 0;
  private idle = 9;
  private wants = false;
  private fresh = false;
  private raised = 9;
  private lastRaise = 9;
  private window = parrying;
  private sinceStep = 9;
  private wantsStep = 0;
  private mercy = 0;
  private told = false;

  onSwing: (cut: Cut) => void = () => {};
  onLand: (cut: Cut, move: Move) => void = () => {};
  onReady: () => void = () => {};
  onGuard: () => void = () => {};
  onStep: () => void = () => {};

  // 0 to 1 as a held blade gathers fire.
  get charge() {
    return this.cut && this.held && this.t <= moves[this.cut].wind ? smooth(0.12, charged, this.drawn) : 0;
  }
  // While others should see a swing.
  get striking() {
    return !!this.cut && this.t >= moves[this.cut].wind && this.t < moves[this.cut].lands + 0.13;
  }
  // The moments in which steel can bat something out of the air.
  get cutting() {
    if (!this.cut) return false;
    const m = moves[this.cut];
    return this.t > m.lands - 0.1 && this.t < m.lands + 0.1;
  }
  get evading() {
    return this.stepping >= 0;
  }
  // Fire along the edge: a little on every cut, a lot on the heavy ones.
  get heat() {
    if (!this.cut) return 0;
    const m = moves[this.cut],
      run = smooth(0, m.lands, this.t) * smooth(m.long, m.lands + 0.08, this.t);
    return Math.max(this.charge, run * (m.heavy ? 1 : 0.4));
  }
  // How fast it lets you walk.
  get pace() {
    if (this.guarding) return 0.5;
    return this.charge > 0 ? 0.62 : 1;
  }

  swing(down: boolean) {
    if (!down) {
      if (!this.held) return;
      this.held = false;
      if (this.cut && this.drawn >= charged && this.t <= moves[this.cut].wind) {
        this.cut = "heavy";
        this.t = moves.heavy.wind;
        this.place = 0;
        this.onSwing("heavy");
      }
      return;
    }
    this.held = true;
    if (this.cut) this.queued = this.t > moves[this.cut].wind;
    else this.begin(this.idle < 0.42 ? combo[this.place] : "sweep");
  }
  private begin(cut: Cut) {
    this.cut = cut;
    this.t = this.drawn = 0;
    this.queued = this.told = this.guarding = false;
    this.place = (combo.indexOf(cut) + 1) % combo.length;
  }
  // The look of a swing for a spell, which does its own damage.
  flourish(cut: Cut) {
    this.begin(cut);
    this.held = false;
    this.told = true;
    this.t = moves[cut].wind;
  }

  guard(down: boolean) {
    this.wants = down;
    if (!down) return;
    this.fresh = true;
    this.raise();
  }
  // Out of a wind-up or the end of a cut, but never through the middle of one.
  private get free() {
    if (this.evading) return false;
    if (!this.cut) return true;
    const m = moves[this.cut];
    return this.t <= m.wind || this.t > m.lands + 0.1;
  }
  private raise() {
    if (this.guarding || !this.free || !(this.fresh || (this.wants && !this.queued))) return;
    this.cut = null;
    this.held = this.queued = false;
    this.guarding = true;
    // Beating at the guard earns less and less of a window.
    this.window = this.lastRaise < 0.55 ? 0.1 : parrying;
    this.raised = this.fresh ? 0 : 9;
    if (this.fresh) this.lastRaise = 0;
    this.fresh = false;
    this.onGuard();
  }

  // Ask for a quickstep. It waits out the part of a cut that cannot be stopped.
  evade() {
    this.wantsStep = 0.2;
    this.tryStep();
  }
  private tryStep() {
    if (this.wantsStep <= 0 || this.sinceStep < again || !this.free) return;
    this.wantsStep = this.stepping = this.sinceStep = 0;
    this.cut = null;
    this.held = this.queued = this.guarding = this.fresh = false;
    this.onStep();
  }

  // A blow arrives. `front` is whether the guard faces it.
  defend(front: boolean): Clash {
    if (this.evading) return "slip";
    if (this.guarding && front) {
      if (this.raised > this.window) return "block";
      // Turning one blow leaves you ready for the next.
      this.raised = 0;
      this.lastRaise = 9;
      this.window = parrying;
      return "parry";
    }
    if (this.mercy > 0) return "slip";
    this.mercy = 0.9;
    this.drop();
    return "hit";
  }
  // Let go of everything, without a blow.
  drop() {
    this.cut = null;
    this.held = this.queued = this.wants = this.fresh = this.guarding = false;
    this.wantsStep = 0;
    this.idle = 9;
  }

  update(dt: number) {
    this.idle += dt;
    this.raised += dt;
    this.lastRaise += dt;
    this.sinceStep += dt;
    this.mercy -= dt;
    this.wantsStep -= dt;
    if (this.stepping >= 0 && (this.stepping += dt / quick) >= 1) this.stepping = -1;
    this.tryStep();
    if (this.cut) this.run(dt);
    // Even a tap holds the guard up for as long as it can still turn a blow.
    if (this.guarding && !this.wants && this.raised > this.window + 0.05) this.guarding = false;
    this.raise();
  }
  private run(dt: number) {
    let m = moves[this.cut!];
    if (this.held && this.t <= m.wind) {
      const was = this.drawn;
      this.drawn += dt;
      this.t = Math.min(m.wind, this.t + dt);
      if (was < charged && this.drawn >= charged) this.onReady();
      if (this.t >= m.wind) return;
    } else {
      const was = this.t;
      this.t += dt;
      if (was <= m.wind && this.t > m.wind && this.cut !== "heavy" && !this.told) this.onSwing(this.cut!);
      if (was < m.lands && this.t >= m.lands && !this.told) this.onLand(this.cut!, m);
      // Landing can end the fight, or the cut.
      if (!this.cut) return;
      m = moves[this.cut];
    }
    if (this.queued && this.t >= m.next) this.begin(this.cut === "heavy" ? "sweep" : combo[this.place]);
    else if (this.t >= m.long) {
      this.cut = null;
      this.idle = 0;
    }
  }
}
