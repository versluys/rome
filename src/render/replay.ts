// Post-battle replay (issue #71). A finished battle is its config plus its order log: start a fresh
// sim from the same config and feed it the same orders at the same ticks, and it plays out exactly
// as before. SIM.replay does this in one go; the Replayer does it one tick at a time so the view can
// show it at 1x, 2x or 4x. It has no DOM or Babylon code, so tests can run it headless.
import { SIM } from '../sim';
import type { BattleConfig, StampedOrder } from '../shared/battle';
import { decodeOrderArg, viewOf, type BattleStateView } from './sim-view';

/** Everything needed to play a battle again, taken when the player asks for the replay. */
export interface BattleRecord {
  readonly config: BattleConfig;
  readonly log: readonly StampedOrder[];
  /** The tick the live battle had reached. The replay stops here. */
  readonly endTick: number;
  /** SIM.hash() of the live battle at endTick. The replay must end on the same hash. */
  readonly hash: string;
}

/** Record the battle SIM is running now. */
export function recordBattle(config: BattleConfig): BattleRecord {
  const S = SIM.S;
  return { config, log: S.orderLog.slice(), endTick: S.tick, hash: SIM.hash() };
}

type OrderFn = (...args: unknown[]) => unknown;

export class Replayer {
  /** The replayed battle. SIM runs this state while the replay lasts. */
  readonly S: BattleStateView;
  private next = 0;

  constructor(readonly rec: BattleRecord) {
    this.S = viewOf(SIM.init(rec.config));
    this.applyDue();
  }

  /** The replay reached the live battle's last tick (or cannot go on). */
  get done(): boolean { return this.S.tick >= this.rec.endTick || !this.S.started || SIM.S !== this.S; }

  /** Share of the battle played so far, 0 to 1. */
  get progress(): number { return this.rec.endTick ? Math.min(1, this.S.tick / this.rec.endTick) : 1; }

  /** Final state matches the live battle. Meaningful once done. */
  matches(): boolean { return this.S.tick === this.rec.endTick && SIM.hash() === this.rec.hash; }

  /** Give the orders logged for the current tick, the same way the live battle got them. */
  private applyDue(): void {
    const log = this.rec.log;
    while (this.next < log.length && log[this.next]!.tick <= this.S.tick) {
      const o = log[this.next++]!;
      const fn = SIM[o.kind] as unknown as OrderFn;
      fn.apply(SIM, o.args.map(a => decodeOrderArg(this.S, a)));
    }
  }

  /** Advance one tick. Returns false when there is nothing left to play. */
  step(): boolean {
    if (this.done) return false;
    SIM.step(SIM.DT);
    // Orders given at the live battle's last tick (after its last step) belong to the final state too.
    this.applyDue();
    return true;
  }
}
