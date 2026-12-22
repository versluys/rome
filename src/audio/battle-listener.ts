// Decides what a battle sounds like from where the player is. It reads the battle and never writes to
// it, gives no orders and imports nothing from the sim. All it does is call SoundOut (engine.ts).
//
// Two layers, blended by distance:
//   clash.near   single blows. A soldier's `lunge` jumps to 1 when he strikes. The closest new blows
//                are played, each from its own direction. They fade out by 45 m, so from the drone's
//                usual height there are none.
//   clash.crowd  one looping crowd. Its loudness follows how many men are fighting, each counted less
//                the farther away he is. Close in it steps back a little to leave room for the blows.
import type { BattleStateView } from '../render/sim-view';
import type { SoundOut } from './engine';

/** Where the player hears from: a point, and the direction he looks on the ground (a unit vector). */
export interface Ear { readonly x: number; readonly y: number; readonly z: number; readonly fx: number; readonly fz: number }

export const NEAR = 'clash.near', CROWD = 'clash.crowd';

/** Single blows are heard this far, metres. */
const REACH = 45;
/** A fighting man this far away counts half toward the crowd, metres, and how many near men make most of a full roar. */
const HALF_AT = 55, FULL = 45;
/** The crowd steps back this much when the ear is in the fight, between these distances, metres. */
const STEP_BACK = 0.12, IN = 8, OUT = 60;
/** The crowd is adjusted this often, seconds: often enough to follow a zoom. */
const BED_EVERY = 0.1;

/** Loudness of one blow at a distance in metres, 0 to 1. */
export function blowGain(d: number): number { return d >= REACH ? 0 : (1 - d / REACH) ** 2 / (1 + d / 12); }
/** What one fighting man adds to the crowd at a distance in metres. */
export function crowdShare(d: number): number { const k = d / HALF_AT; return 1 / (1 + k * k); }
/** Loudness of the crowd, 0 to 1, from the sum of the shares and the distance to the nearest fighting man. */
export function crowdGain(sum: number, nearest: number): number {
  const k = Math.max(0, Math.min(1, (OUT - nearest) / (OUT - IN))), close = k * k * (3 - 2 * k);
  return (1 - Math.exp(-sum / FULL)) * (1 - STEP_BACK * close);
}

/** Left/right of a point, -1 to 1. Narrow when it is close, so a blow at arm's length is not all in one ear. */
function panTo(e: Ear, dx: number, dz: number, d: number): number { return d < 0.01 ? 0 : 0.8 * (dx * e.fz - dz * e.fx) / (d + 2); }

export class BattleListener {
  private S: BattleStateView | null = null;
  private last = new Float32Array(0);
  /** False until every man's lunge has been noted once, so a battle joined half way does not start with a crash. */
  private primed = false;
  private quiet = true;
  /** Blows that may still be played. It refills with real time, so 4x speed plays no more of them than 1x. */
  private tokens = 0;
  private bedT = 0;
  /** Closest blows of this frame, nearest first. */
  private readonly pick: { i: number; d: number }[] = [];

  /** perSecond: single blows a second at most. */
  constructor(private readonly out: SoundOut, private readonly perSecond: number) {}

  /** Once per drawn frame, before the drawing code runs. dt in real seconds. live: the battle is moving. */
  frame(S: BattleStateView, ear: Ear, dt: number, live: boolean): void {
    if (S !== this.S) { // a new battle, or a replay from the start
      this.S = S; this.last = new Float32Array(S.soldiers.length); this.primed = false;
      this.out.silence(); this.quiet = true;
    }
    if (!live) {
      if (!this.quiet) { this.out.silence(); this.quiet = true; }
      this.primed = false; // time may pass unseen (a replay catching up)
      return;
    }
    this.quiet = false;
    this.tokens = Math.min(this.perSecond / 4, this.tokens + dt * this.perSecond);

    const men = S.soldiers, last = this.last, pick = this.pick, room = Math.floor(this.tokens);
    let sum = 0, px = 0, pz = 0, nearest = Infinity;
    pick.length = 0;
    for (let i = 0; i < men.length; i++) {
      const s = men[i]!, l = s.lunge, struck = this.primed && l > last[i]! + 0.1;
      last[i] = l;
      if (!s.alive || (s.state !== 'fight' && !struck)) continue;
      const dx = s.x - ear.x, dz = s.z - ear.z, d = Math.sqrt(dx * dx + dz * dz + ear.y * ear.y), w = crowdShare(d);
      if (s.state === 'fight') { sum += w; px += w * dx; pz += w * dz; if (d < nearest) nearest = d; }
      if (struck && d < REACH && room > 0) {
        let k = pick.length;
        while (k > 0 && pick[k - 1]!.d > d) k--;
        if (k < room) { pick.splice(k, 0, { i, d }); if (pick.length > room) pick.pop(); }
      }
    }
    this.primed = true;
    for (const { i, d } of pick) {
      const s = men[i]!;
      // a little random timing and pitch, or blows of one tick would sound as one and repeats as a machine
      if (this.out.play(NEAR, { gain: blowGain(d), pan: panTo(ear, s.x - ear.x, s.z - ear.z, d), delay: Math.random() * 0.04, rate: 0.93 + Math.random() * 0.14 })) this.tokens--;
    }
    this.bedT -= dt;
    if (this.bedT <= 0) {
      this.bedT = BED_EVERY;
      this.out.bed(CROWD, sum > 0 ? crowdGain(sum, nearest) : 0, sum > 0 ? panTo(ear, px / sum, pz / sum, Math.hypot(px, pz) / sum) : 0);
    }
  }
}
