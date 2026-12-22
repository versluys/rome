// Decides what a battle sounds like from where the player is. It reads the battle and never writes to
// it, gives no orders and imports nothing from the sim. All it does is call SoundOut (engine.ts).
//
// Two layers, blended by distance:
//   clash.near   single blows. A soldier's `lunge` jumps to 1 when he strikes. The closest new blows
//                are played, each from its own direction. They fade out by 45 m, so from the drone's
//                usual height there are none.
//   clash.crowd  one looping crowd. Its loudness follows how many men are fighting, each counted less
//                the farther away he is. It is faint but there from the highest drone view, and stops
//                growing 20 m out, where the single blows take over.
import type { BattleStateView } from '../render/sim-view';
import type { SoundOut } from './engine';
import { DEFAULT_FX } from './settings';

/** Where the player hears from: a point, and the direction he looks on the ground (a unit vector). */
export interface Ear { readonly x: number; readonly y: number; readonly z: number; readonly fx: number; readonly fz: number }

export const NEAR = 'clash.near', CROWD = 'clash.crowd';

/** Single blows are heard this far, metres, and how loud one at arm's length is. Above 1, so it stands out over the crowd. */
const REACH = 45, BLOW = 1.4;
/** The crowd is adjusted this often, seconds: often enough to follow a zoom. */
const BED_EVERY = 0.1;

/**
 * How loud the crowd is heard, by distance in metres: 150 fighting men, the crowd file at -20 LUFS (the
 * level the Sound Designer ships it at) and the effects slider where it starts. LUFS is loudness as the
 * ear judges it, 0 at the top; 6 lower is clearly quieter, and a phone speaker loses anything below
 * about -35 in a normal room. Between two distances the loudness runs straight on a logarithmic scale.
 *
 * The opening camera hears the first contact from about 205 m, although its zoom distance is 115:
 * it looks at the player's own line, and the armies meet well beyond that. These numbers came from
 * Eric's first test, "it was silent until I zoomed in".
 */
const HEARD: readonly (readonly [metres: number, lufs: number])[] = [[20, -20.2], [60, -21], [115, -22], [200, -23.6], [300, -26.8], [520, -32.4]];
const FILE_LUFS = -20, MEN = 150;
/** The effects slider starts at 0.8, which lets 0.64 through: 3.9 dB down (settings.ts). */
const START_DB = 20 * Math.log10(DEFAULT_FX);
/** Ten times the men sound this much louder, dB. Ten times the sound would be 10; a little less lets 40 men be heard. */
const PER_TENFOLD = 7;
/** Turns loudness into shares that can be added up, man by man, and back. */
const POWER = 20 / PER_TENFOLD;

const LOG_AT = HEARD.map(([m]) => Math.log(m));
/** The table above at any distance, LUFS. */
function heardAt(d: number): number {
  const x = Math.log(Math.max(d, HEARD[0]![0]));
  let i = 1; while (i < HEARD.length - 1 && x > LOG_AT[i]!) i++;
  const [, a] = HEARD[i - 1]!, [, b] = HEARD[i]!;
  return a + (b - a) * (x - LOG_AT[i - 1]!) / (LOG_AT[i]! - LOG_AT[i - 1]!);
}
/** Volume at which 150 men, all d metres away, are heard as the table says. */
const volumeAt = (d: number): number => 10 ** ((heardAt(d) - FILE_LUFS - START_DB) / 20);
const CLOSE = volumeAt(0);

/** Loudness of one blow at a distance in metres. */
export function blowGain(d: number): number { return d >= REACH ? 0 : BLOW * (1 - d / REACH) ** 2 / (1 + d / 12); }
/** What one fighting man adds to the crowd at a distance in metres, 1 close by. */
export function crowdShare(d: number): number { return (volumeAt(d) / CLOSE) ** POWER; }
/** Volume of the crowd from the sum of the shares. */
export function crowdGain(sum: number): number { return CLOSE * (sum / MEN) ** (1 / POWER); }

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
    let sum = 0, px = 0, pz = 0;
    pick.length = 0;
    for (let i = 0; i < men.length; i++) {
      const s = men[i]!, l = s.lunge, struck = this.primed && l > last[i]! + 0.1;
      last[i] = l;
      if (!s.alive || (s.state !== 'fight' && !struck)) continue;
      const dx = s.x - ear.x, dz = s.z - ear.z, d = Math.sqrt(dx * dx + dz * dz + ear.y * ear.y);
      if (s.state === 'fight') { const w = crowdShare(d); sum += w; px += w * dx; pz += w * dz; }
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
      this.out.bed(CROWD, sum > 0 ? crowdGain(sum) : 0, sum > 0 ? panTo(ear, px / sum, pz / sum, Math.hypot(px, pz) / sum) : 0);
    }
  }
}
