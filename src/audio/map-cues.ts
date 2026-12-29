// The cues of the campaign map: how loud their files are and how important each is. The names and the files'
// loudness come from issue #340. How loud each is heard on the map is in map-mix.ts.
import type { FactionCode } from '../shared/hexmap';

export const AIR_CUE = 'map.wind', COLD = 'map.winter', FOREST = 'map.forest', SHORE = 'map.shore', STORM = 'map.storm', RIVER = 'map.river', TOWN = 'map.town';
export const WAGONS = 'map.wagons', OARS = 'map.oars';
export const TAP = 'ui.tap', ORDER = 'ui.order', REFUSED = 'ui.refused';
export const BATTLE = 'news.battle', GOOD = 'news.good', BAD = 'news.bad';
/** The smaller news (#406), and the order in which it is heard (map-news.ts). */
export const ENVOY = 'news.envoy', ELITE = 'news.elite', STANDS = 'news.town', SMITHS = 'news.smiths', BUILT = 'news.built', MINOR = [ENVOY, ELITE, STANDS, SMITHS, BUILT] as const;
/** The valley's two pieces of music, in the order they take their turns: calm and wide, then a slow pulse of travel. */
export const CALM = 'music.calm', TRAVEL = 'music.travel', TUNES: readonly string[] = [CALM, TRAVEL];
/** Each people's music, heard over its homeland (#403): strings and flute, desert guitars, the wide west, drums and flutes. */
export const LAND_TUNES: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: TUNES,
  southland: ['music.almadena.calm', 'music.almadena.travel'],
  basin: ['music.tallas.calm', 'music.tallas.travel'],
  cascadia: ['music.morivik.calm', 'music.morivik.travel'],
};
export const ALL_TUNES: readonly string[] = Object.values(LAND_TUNES).flat();
export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter';
export const TURN: Readonly<Record<SeasonName, string>> = { spring: 'turn.spring', summer: 'turn.summer', autumn: 'turn.autumn', winter: 'turn.winter' };

/** Loops that say where he is. Never more than two of them at once. */
export const PLACES = [AIR_CUE, COLD, FOREST, SHORE, STORM, RIVER, TOWN] as const;

/** Files' loudness, LUFS, and rank (mix.ts). Every loop has the rank LOOP. From 5 up it is a big moment. */
export const MAP_SORTS: Readonly<Record<string, { readonly lufs: number; readonly rank: number }>> = {
  [AIR_CUE]: { lufs: -26, rank: 4 }, [COLD]: { lufs: -26, rank: 4 }, [FOREST]: { lufs: -26, rank: 4 }, [SHORE]: { lufs: -24, rank: 4 },
  [STORM]: { lufs: -23, rank: 4 }, [RIVER]: { lufs: -26, rank: 4 }, [TOWN]: { lufs: -26, rank: 4 },
  [WAGONS]: { lufs: -22, rank: 4 }, [OARS]: { lufs: -22, rank: 4 },
  [TAP]: { lufs: -28, rank: 1 }, [ORDER]: { lufs: -24, rank: 3 }, [REFUSED]: { lufs: -26, rank: 3 },
  [TURN.spring]: { lufs: -22, rank: 5 }, [TURN.summer]: { lufs: -22, rank: 5 }, [TURN.autumn]: { lufs: -22, rank: 5 }, [TURN.winter]: { lufs: -22, rank: 5 },
  ...Object.fromEntries(ALL_TUNES.map(c => [c, { lufs: -18, rank: 4 }])),
  [BATTLE]: { lufs: -20, rank: 6 }, [GOOD]: { lufs: -21, rank: 6 }, [BAD]: { lufs: -21, rank: 6 },
  [ENVOY]: { lufs: -22, rank: 5 }, [ELITE]: { lufs: -21, rank: 5 }, [STANDS]: { lufs: -21, rank: 5 }, [SMITHS]: { lufs: -22, rank: 5 }, [BUILT]: { lufs: -23, rank: 5 },
};
/** Smaller sounds of which QA wants to know how far they stand above the rest (`window.__sound.moments`). */
export const NOTED: ReadonlySet<string> = new Set([ORDER, REFUSED]);
/** It belongs to the map and to nothing else. Marching feet belong to both. */
export const ofMap = (cue: string): boolean => cue in MAP_SORTS;
