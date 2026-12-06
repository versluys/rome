// The battle being shown: the current sim state, game speed and end-of-battle bookkeeping.
import { SIM } from '../sim';
import { viewOf, type BattleStateView } from './sim-view';

// ?seed=123 replays a specific battle; otherwise each battle gets a fresh seed.
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
const newSeed = (): number => urlSeed || ((Math.random() * 4294967296) >>> 0);

export class Session {
  S: BattleStateView;
  /** Sim seconds per real second; 0 is paused. */
  speed = 1;
  /** The end screen has been shown for this battle. */
  endShown = false;
  /** Sim time when the battle ended, or -1. */
  overAt = -1;

  constructor() { this.S = viewOf(SIM.init({ seed: newSeed() })); }

  /** Start a fresh battle with a new seed (or the URL seed). */
  reinit(): void { this.S = viewOf(SIM.init({ seed: newSeed() })); this.endShown = false; this.overAt = -1; }
}
