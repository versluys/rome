// The music of the campaign map (#340). It plays all the time he is on the map (Eric, Dec 27): two pieces in turn,
// and the next one begins on the last notes of the one before. Like all of sound it only listens. Browsers give no
// sound before the first tap or key, so it begins with that.
//
//   a season or news   the music steps far back while the call sounds, and comes back (engine.ts).
//   a city, the menu, a battle at sea on show   it goes on, softer.
//   a battle, or the map closes   it fades out while the next page opens. Back on the map the other piece begins.
//   muted, or the slider at the bottom   a piece that is on goes on unheard, and none begins.
import type { MusicOut } from './engine';
import type { MapView } from './map-listener';
import { COVERED, MUSIC } from './map-mix';
import { TUNES } from './map-cues';
import { lufsOf, START_MUSIC_DB, volume } from './mix';

/** A piece is unpacked this long before the one that plays ends, seconds. */
export const LEAD = 6;
/** The next piece begins this long before the end, seconds: by then the last notes have died away. */
export const OVER = 1.8;

/** Whose turn is next. It outlives the map, which closes for every battle. */
export interface Played { next: number }

/** The volume of a piece, `less` dB under what it has on the open map. */
export const tuneGain = (cue: string, less = 0): number => volume(MUSIC - less - lufsOf(cue) - START_MUSIC_DB);

export class MapMusic {
  constructor(private readonly out: MusicOut, private readonly view: Pick<MapView, 'film'>, private readonly played: Played) {}

  /** covered: something covers the map. */
  frame(covered: boolean): void {
    const { out, played } = this, less = covered || this.view.film > 0.02 ? COVERED : 0;
    if (out.tune) out.levelTune(tuneGain(out.tune, less));
    if (!out.hears) { out.letGo(); return; }
    if (out.tuneLeft > LEAD) return;
    // One whose file is missing gives its turn away. With none there is no music.
    const n = [played.next, played.next + 1].map(k => k % TUNES.length).find(k => out.has(TUNES[k]!) !== 'no'); if (n === undefined) return;
    const cue = TUNES[n]!; if (out.has(cue, true) !== 'yes' || out.tuneLeft > OVER) return;
    if (out.beginTune(cue, tuneGain(cue, less), OVER)) played.next = (n + 1) % TUNES.length;
  }
}
