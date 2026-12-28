// The mix: every battle cue, how loud its files are, how important it is, and how loud it is heard at
// each distance. The names, the files' loudness and the order come from issue #272 (Spiral 1).
//
// LUFS is loudness as the ear judges it, 0 at the top. 6 lower is clearly quieter, and a phone speaker
// loses anything below about -35 in a normal room. "Heard" is what leaves the speaker with the effects
// slider where it starts.
import { BATTLE_ASIDE, BATTLE_SORTS, spoken, VOICE_ASIDE } from './battle-cues';
import { MAP_SORTS, ofMap } from './map-cues';
import { DEFAULT_FX, DEFAULT_MUSIC, DEFAULT_VOICE } from './settings';

export const NEAR = 'clash.near', CROWD = 'clash.crowd', FEET = 'march.feet', MURMUR = 'march.murmur';
export const HOOVES = 'hooves.run', HIT = 'charge.hit', ROAR = 'charge.roar', BOW = 'bow.loose', JAVELIN = 'javelin.throw';
export const PASS = 'arrow.pass', LAND = 'arrow.hit', PAIN = 'pain.near', BREAK = 'rout.break', FLIGHT = 'rout.crowd', WIND = 'wind.field';
/** The cues that loop. */
export const LOOPS = [CROWD, FEET, MURMUR, HOOVES, FLIGHT, WIND] as const;

interface Sort {
  /** Loudness of the files, LUFS. */ readonly lufs: number;
  /** When every place is taken, a sound takes the place of one of lower rank. */ readonly rank: number;
}
/** From this rank up a sound is one of the battle's big moments: it does not step back for another. */
export const BIG = 5;
/** Rank of a cue the table does not know, and of every loop. */
const PLAIN = 2;
export const LOOP = 4;
export { NOTED } from './map-cues';
/** The battle's cues. The map's are in map-cues.ts, the battle's music and voices in battle-cues.ts. */
export const SORTS: Readonly<Record<string, Sort>> = {
  [HIT]: { lufs: -16, rank: 6 }, [BREAK]: { lufs: -18, rank: 6 }, [ROAR]: { lufs: -19, rank: 5 },
  [CROWD]: { lufs: -20, rank: LOOP }, [FEET]: { lufs: -20, rank: LOOP }, [MURMUR]: { lufs: -20, rank: LOOP },
  [HOOVES]: { lufs: -20, rank: LOOP }, [FLIGHT]: { lufs: -20, rank: LOOP }, [WIND]: { lufs: -26, rank: LOOP },
  [PAIN]: { lufs: -20, rank: 3 }, [PASS]: { lufs: -22, rank: 3 },
  [NEAR]: { lufs: -19.6, rank: PLAIN }, [BOW]: { lufs: -20, rank: PLAIN }, [JAVELIN]: { lufs: -21, rank: PLAIN },
  [LAND]: { lufs: -20, rank: 1 },
};
const sortOf = (cue: string): Sort | undefined => SORTS[cue] ?? MAP_SORTS[cue] ?? BATTLE_SORTS[cue];
export const rankOf = (cue: string): number => sortOf(cue)?.rank ?? PLAIN;
export const lufsOf = (cue: string): number => sortOf(cue)?.lufs ?? -20;

const db = (v: number): number => 20 * Math.log10(v);
export const volume = (decibels: number): number => 10 ** (decibels / 20);
/** The effects slider starts at 0.8, which lets 0.64 through: 3.9 dB down (settings.ts). */
export const START_DB = db(DEFAULT_FX);
/** The music slider starts at 0.7, which lets 0.49 through: 6.2 dB down. */
export const START_MUSIC_DB = db(DEFAULT_MUSIC);
/** The voices slider starts where the effects slider does. */
export const START_VOICE_DB = db(DEFAULT_VOICE);
/** Ten times the men sound this much louder, dB. Ten times the sound would be 10; a little less lets 40 men be heard. */
const PER_TENFOLD = 7;
/** Turns loudness into shares that can be added up, man by man, and back. */
const POWER = 20 / PER_TENFOLD;

/** Loudness heard at a distance: straight lines between the points, on a logarithmic scale of metres. */
type Table = readonly (readonly [metres: number, lufs: number])[];

/** How one cue is heard: from a table for a certain number of men, and from there for any number. */
export class Curve {
  private readonly at: readonly number[];
  private readonly close: number;
  constructor(private readonly cue: string, private readonly men: number, private readonly table: Table) {
    this.at = table.map(([m]) => Math.log(m)); this.close = this.volumeAt(0);
  }
  /** The table at any distance, LUFS. */
  heard(d: number): number {
    const t = this.table, at = this.at, x = Math.log(Math.max(d, t[0]![0]));
    let i = 1; while (i < t.length - 1 && x > at[i]!) i++;
    const a = t[i - 1]![1], b = t[i]![1];
    return a + (b - a) * (x - at[i - 1]!) / (at[i]! - at[i - 1]!);
  }
  /** The volume to play the cue at, so that the table's number of men is heard as the table says. */
  volumeAt(d: number): number { return volume(this.heard(d) - lufsOf(this.cue) - START_DB); }
  /** The same for another number of men, no more than `most` dB louder and no less than `least` dB quieter. */
  volumeOf(d: number, men: number, least = 6, most = 2): number { return this.volumeAt(d) * volume(Math.max(-least, Math.min(most, PER_TENFOLD * Math.log10(Math.max(men, 0.1) / this.men)))); }
  /** What one man adds at a distance, 1 close by. */
  share(d: number): number { return (this.volumeAt(d) / this.close) ** POWER; }
  /** Volume of a loop from the sum of the shares. */
  ofShares(sum: number): number { return this.close * (sum / this.men) ** (1 / POWER); }
}

/**
 * 150 fighting men. The opening camera hears the first contact from about 205 m, although its zoom
 * distance is 115: it looks at the player's own line, and the armies meet well beyond that. These
 * numbers came from Eric's first test, "it was silent until I zoomed in".
 */
export const CLASH = new Curve(CROWD, 150, [[20, -20.2], [60, -21], [115, -22], [200, -23.6], [300, -26.8], [520, -32.4]]);
/** 40 riders at a canter or faster. A charge coming in counts for up to SWELL_MOST times its riders. */
export const GALLOP = new Curve(HOOVES, 40, [[8, -18.5], [20, -20], [60, -22.5], [115, -25.5], [205, -28.5], [300, -31.5], [600, -38]]);
/** 80 men running away. */
export const FLEEING = new Curve(FLIGHT, 80, [[8, -20], [20, -21.5], [60, -23.5], [115, -26], [205, -28.5], [300, -32], [600, -39]]);
/** 30 riders driving into a line. The loudest thing in a battle, and heard from the highest drone view. */
export const IMPACT = new Curve(HIT, 30, [[20, -14.5], [115, -15.5], [205, -16], [300, -17.5], [600, -22]]);
/** A unit of 60 breaks, on the player's own side. */
export const BREAKING = new Curve(BREAK, 60, [[20, -15.5], [115, -16.7], [205, -17.5], [300, -19], [600, -22.5]]);
/** A unit of 60 sets off on a charge. */
export const SHOUT = new Curve(ROAR, 60, [[20, -18], [115, -19.5], [205, -20.5], [300, -23.5], [600, -31]]);
/** 20 men of one unit shoot, or throw. */
export const LOOSE = new Curve(BOW, 20, [[8, -21], [30, -24.5], [60, -28], [115, -32], [205, -38], [300, -46]]);
export const THROW = new Curve(JAVELIN, 20, [[8, -21], [30, -24.5], [60, -28], [115, -33], [205, -42]]);
/** One missile: how far it passes from his head, and how far away it comes down. */
export const PASSING = new Curve(PASS, 1, [[0.5, -18.5], [3, -21.5], [8, -31]]);
export const LANDING = new Curve(LAND, 1, [[2, -22], [15, -28], [40, -40]]);
/** One man is hit. */
export const CRY = new Curve(PAIN, 1, [[2, -18.5], [10, -21.5], [25, -27], [50, -37]]);
/** Wind, by the height of the camera above the ground. */
export const AIR = new Curve(WIND, 1, [[2, -37.5], [51, -35.5], [227, -35]]);
/** Below this a sound is not worth a place, LUFS. */
export const FAINT = -42;

/** Everything of lower rank steps back this much, dB, while a big moment lands: a heavy hit, a unit breaking. */
export const STEP_BACK = { hit: 11, break: 10 } as const;
/**
 * Seconds: the step back begins this long before the moment, so there is a breath in which to hear it.
 * Then how fast it goes down, how long it stays there, and how fast it comes back.
 */
export const STEP = { lead: 0.07, down: 0.012, hold: 0.47, back: 0.4 } as const;

/**
 * Music steps back this much, dB, for as long as a big sound lasts: a season or news on the map. Seconds: it begins `lead`
 * before the sound, slowly enough to be no cut, and starts to come back `early` before the sound has died away.
 */
export const ASIDE = { by: 16, lead: 0.07, down: 0.15, early: 0.6, back: 0.9 } as const;
/** How far the music steps back for a big sound, dB. */
export const asideOf = (cue: string): number => (ofMap(cue) ? ASIDE.by : spoken(cue) ? VOICE_ASIDE : BATTLE_ASIDE);
/** Music that has to go fades out over this long, seconds. */
export const OUT = 2.5;

/** One step of a value easing toward where it should be. */
export const ease = (v: number, to: number, dt: number, up: number, down: number): number => v + (to - v) * (1 - Math.exp(-dt / (to > v ? up : down)));
/** Adds loudnesses, LUFS: two equal ones are 3 dB louder than one. */
export const together = (all: readonly number[]): number => 10 * Math.log10(all.reduce((n, l) => n + 10 ** (l / 10), 1e-9));
export { db };

/** Where the player hears from: a point, and the direction he looks on the ground (a unit vector). */
export interface Ear {
  readonly x: number; /** Metres above the ground. */ readonly y: number; readonly z: number; readonly fx: number; readonly fz: number;
  /** Height in the same measure as a missile's `y`. Missing means the ground is at 0. */ readonly h?: number;
}
/** Metres from the ear to a man standing at a point. */
export const distance = (e: Ear, x: number, z: number): number => Math.sqrt((x - e.x) ** 2 + (z - e.z) ** 2 + e.y * e.y);
/** Left/right of a point, -1 to 1. Narrow when it is close, so a blow at arm's length is not all in one ear. */
export function panTo(e: Ear, dx: number, dz: number, d: number): number { return d < 0.01 ? 0 : 0.8 * (dx * e.fz - dz * e.fx) / (d + 2); }
/** The same, set wider. For the moments whose side matters: from the drone a whole flank is only a little off the middle. */
export function wide(pan: number): number { return Math.sign(pan) * Math.min(0.9, 1.15 * Math.abs(pan) ** 0.7); }

/** Lets through so many a second of real time, however fast the battle runs, and no more than `most` in one go. */
export class Budget {
  private left = 0;
  constructor(private readonly perSecond: number, private readonly most: number) {}
  refill(dt: number): void { this.left = Math.min(this.most, this.left + dt * this.perSecond); }
  get whole(): number { return Math.floor(this.left); }
  spend(): void { this.left--; }
  empty(): void { this.left = 0; }
}
