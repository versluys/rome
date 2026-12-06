// The battle being shown: the current sim state, game speed, end-of-battle bookkeeping and,
// after a battle, its replay (issue #71).
import { SIM } from '../sim';
import type { BattleConfig } from '../shared/battle';
import { recordBattle, Replayer, type BattleRecord } from './replay';
import { viewOf, type BattleStateView } from './sim-view';

// ?seed=123 replays a specific battle; otherwise each battle gets a fresh seed.
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const newSeed = (): number => urlSeed || ((Math.random() * 4294967296) >>> 0);

export class Session {
  /** How the current battle was set up. A replay starts again from this. */
  config: BattleConfig;
  S: BattleStateView;
  /** Sim seconds per real second; 0 is paused. */
  speed = 1;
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
  /** The battle the replay plays: kept after the replay ends so it can be watched again. */
  private record: BattleRecord | null = null;
  /**
   * The field shows the live battle's own state. False after leaving a replay before its end:
   * the sim then holds the replay's half-way state, so the battle cannot be continued from it.
   */
  atLiveEnd = true;

  constructor() {
    this.config = { seed: newSeed() };
    this.S = viewOf(SIM.init(this.config));
  }

  get replaying(): boolean { return this.replay !== null; }

  /** Start a fresh battle with a new seed (or the URL seed). */
  reinit(): void {
    this.config = { seed: newSeed() };
    this.S = viewOf(SIM.init(this.config)); this.endShown = false; this.overAt = -1;
    this.battleNo++; this.replay = null; this.record = null; this.atLiveEnd = true;
  }

  /** Play the battle again from tick 0, up to the tick the live battle has reached. */
  startReplay(): Replayer {
    if (!this.replay && this.atLiveEnd) this.record = recordBattle(this.config);
    if (!this.record) throw new Error('no battle to replay');
    this.replay = new Replayer(this.record);
    this.S = this.replay.S;
    return this.replay;
  }

  /** Back to the live battle's end screen. */
  leaveReplay(): void {
    if (!this.replay) return;
    this.atLiveEnd = this.replay.done && this.replay.matches();
    this.replay = null;
  }
}
