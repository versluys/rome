// The mix of the campaign map: how loud each sound is heard, and from how far up (#340). Loudest first: a battle or
// a city, the season, an order, what moves near the middle of the screen, the place. The place is felt more than heard.
//
// All numbers are LUFS at the player's ear with the effects slider where it starts, as in mix.ts.
import { AIR_CUE, BAD, BATTLE, BUILT, COLD, ELITE, ENVOY, GOOD, ORDER, REFUSED, SMITHS, STANDS, TAP, TURN } from './map-cues';
import { lufsOf, START_DB, volume } from './mix';

/** Loudness by the camera's distance from the ground it looks at, km: straight lines between the points on a logarithmic scale. */
type Table = readonly (readonly [km: number, lufs: number])[];
/** Below this a loop is not worth a place. */
export const OFF = -45;

export function byHeight(t: Table, km: number): number {
  if (km <= t[0]![0]) return t[0]![1];
  for (let i = 1; i < t.length; i++) { const [b, y] = t[i]!, [a, x] = t[i - 1]!; if (km < b) return x + (y - x) * Math.log(km / a) / Math.log(b / a); }
  return t[t.length - 1]![1];
}
/** The volume at which a cue is heard this loud. */
export const gainFor = (cue: string, lufs: number): number => volume(lufs - lufsOf(cue) - START_DB);

/** The map opens at 420 km on a computer and 370 on a phone. Nearest is about 65. The whole coast is in view from about 1,500. */
export const PLACE: Table = [[65, -33], [150, -33.5], [420, -35], [650, -38], [950, OFF]];
/** The wind, under a place and by itself. From high up there is nothing else, and it is softer. */
export const AIR: Table = [[65, -36.5], [420, -37], [950, -37.5], [2000, -39]];
/** With nothing beside it, near the ground, the wind is this much louder, dB. */
export const ALONE = 2.5;
/** An army, a fleet or a caravan in the middle of the screen. */
export const MOVE: Table = [[65, -28], [150, -28.5], [420, -30], [700, -34], [1000, OFF]];
/** At the edge of the screen it is this much quieter, dB, and this far out it is gone (the middle is 0, the edge 1). */
export const EDGE = 8, BEYOND = 1.12;
/** Many of them are at most this much louder than one, dB. */
export const CROWD_MOST = 2;

/** The single sounds. */
export const SAID: Readonly<Record<string, number>> = {
  [BATTLE]: -22, [GOOD]: -23, [BAD]: -23, [TURN.spring]: -24.5, [TURN.summer]: -24.5, [TURN.autumn]: -24.5, [TURN.winter]: -24.5,
  [ENVOY]: -24.5, [ELITE]: -24.5, [STANDS]: -24.5, [SMITHS]: -25, [BUILT]: -25.5,
  [ORDER]: -26.5, [REFUSED]: -28, [TAP]: -30,
};
/** While these land the rest steps back this much, dB. */
export const BACK = { news: 9, season: 5 } as const;

/**
 * Music, LUFS, with the music slider where it starts. Under the place and the wind together near the ground (-31.4) and
 * at the height the map opens at (-32.9), over the bare wind from high up. Under a city or the menu this much softer, dB.
 */
export const MUSIC = -34, COVERED = 4;

/** Seconds in which one place fades into the next, and in which what moves is there and gone. */
export const FADE = 1.6, MOVE_UP = 0.25, MOVE_DOWN = 0.6;
/** Over dry country it is the same wind, played slower: lower and emptier. */
export const DRY_RATE = 0.86;
/** The wind there is now. */
export const airOf = (cold: boolean): string => (cold ? COLD : AIR_CUE);
