// The battle being shown: the current sim state, game speed, end-of-battle bookkeeping and,
// after a battle, its replay (issue #71).
import { SIM } from '../sim';
import type { BattleConfig, Ground, Side } from '../shared/battle';
import type { Outline } from './input/placing';
import { recordBattle, Replayer, type BattleRecord } from './replay';
import type { BattleSetup } from './setup';
import { viewOf, type BattleStateView } from './sim-view';

export class Session {
  /** How the current battle was set up. A replay starts again from this. */
  config: BattleConfig;
  S: BattleStateView;
  /** Sim seconds per real second; 0 is paused. */
  speed = 1;
  /** The player is setting up his army, before the battle starts (#124). */
  placing = false;
  /** Then: the ground where he may put his units, for drawing and for saying when the pointer is not over it. */
  mayStand: Outline = [];
  /** The end screen has been shown for this battle. */
  endShown = false;
  /** Sim time when the battle ended, or -1. */
  overAt = -1;
  /**
   * Counts battles since the page loaded. The end screen carries it (data-battle) so the
   * after-battle survey opens once per battle, not again when the player comes back from a replay.
   */
  battleNo = 1;
  /** The finished battle playing back, or null in a live battle. The player cannot give orders in a replay. */
  replay: Replayer | null = null;
  /**
   * A replay the player left before its end, still running to the live battle's last tick in the
   * background (a few milliseconds per frame) so the field and SIM are the live battle again.
   */
  catchUp: Replayer | null = null;
  /** The battle the replay plays: kept after the replay ends so it can be watched again. */
  private record: BattleRecord | null = null;

  /** The side the player commands. */
  get me(): Side { return this.setup.me; }

  /** `ground`: the real ground this and later battles are fought on (#229), or none for the open field. */
  constructor(readonly setup: BattleSetup, public ground?: Ground) {
    this.config = this.next();
    this.S = viewOf(SIM.init(this.config));
  }

  private next(): BattleConfig { return { ...this.setup.config(), ...(this.ground && { ground: this.ground }) }; }

  get replaying(): boolean { return this.replay !== null; }

  /** The player may select units and give orders: the battle has begun, or he is setting up his army. */
  get commanding(): boolean { return this.S.started || this.placing; }

  /** The same battle as it stood before anything was moved (#124). */
  resetLayout(): void { if (!this.S.started) this.S = viewOf(SIM.init(this.config)); }

  /** Start a fresh battle with a new seed (or the URL seed). */
  reinit(): void {
    this.config = this.next();
    this.S = viewOf(SIM.init(this.config)); this.endShown = false; this.overAt = -1; this.placing = false;
    this.battleNo++; this.replay = null; this.catchUp = null; this.record = null;
  }

  /**
   * The field shows the live battle's own state, so it may run on as the battle. False during a
   * replay and while a replay left early is catching up.
   */
  get atLiveEnd(): boolean { return !this.replay && !this.catchUp; }

  /** Play the battle again from tick 0, up to the tick the live battle has reached. */
  startReplay(): Replayer {
    if (this.atLiveEnd) this.record = recordBattle(this.config);
    if (!this.record) throw new Error('no battle to replay');
    this.catchUp = null;
    this.replay = new Replayer(this.record);
    this.S = this.replay.S;
    return this.replay;
  }

  /** Leave the replay. One left before its end keeps running in the background (catchUp). */
  leaveReplay(): void {
    const r = this.replay;
    if (!r) return;
    this.replay = null;
    if (!r.done) this.catchUp = r;
  }

  /**
   * Run a replay left early on toward the live battle's last tick, for at most budgetMs.
   * Returns true when it got there on this call.
   */
  stepCatchUp(budgetMs: number, now: () => number = () => performance.now()): boolean {
    const r = this.catchUp;
    if (!r) return false;
    const t0 = now();
    while (r.step()) if (now() - t0 > budgetMs) return false;
    this.catchUp = null;
    return true;
  }
}
