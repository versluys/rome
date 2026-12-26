// When the campaign map has music (#340): two pieces in turn, with a longer silence between them. Like all of
// sound it only listens. It decides from what the player hears and sees now, and from what he heard last (Played).
//
//   a season or news   the piece that is on steps far back while the call sounds, and comes back (engine.ts). None
//                      begins until some seconds after it: the pieces and the calls share four notes and the horns.
//   a city, the menu   the piece goes on, softer, to its end. None begins.
//   a battle at sea    on show: it fades out, and that was its turn.
//   a battle, or the map closes   the same (the engine fades it while the next page opens).
import type { MusicOut } from './engine';
import type { MapView } from './map-listener';
import { COVERED, MUSIC } from './map-mix';
import { TUNES } from './map-cues';
import { lufsOf, OUT, START_MUSIC_DB, volume } from './mix';

/** Seconds, from and to. The first piece begins so long after the map can be heard, and so long is it silent after each. */
export const FIRST = [6, 10] as const, REST = [40, 75] as const;
/** Seconds at least after a call, and after a city or the menu has closed or music was turned on. */
export const AFTER_CALL = 4, AFTER_COVER = 3;
/** A piece is unpacked this long before it begins, seconds. */
export const LEAD = 5;

/** Whose turn is next, and until when it stays silent, in seconds of the page. It outlives the map, which closes for every battle. */
export interface Played { next: number; free: number }

const between = ([a, b]: readonly [number, number]): number => a + Math.random() * (b - a); // never the game's own random numbers
/** The volume of a piece, `less` dB under what it has on the open map. */
export const tuneGain = (cue: string, less = 0): number => volume(MUSIC - less - lufsOf(cue) - START_MUSIC_DB);

export class MapMusic {
  private on = false;
  private wait = between(FIRST);
  constructor(private readonly out: MusicOut, private readonly view: Pick<MapView, 'film'>, private readonly played: Played, private readonly now: () => number = () => performance.now() / 1000) {}

  /** dt in real seconds. covered: something covers the map. due: a season or news waits for its turn. */
  frame(dt: number, covered: boolean, due: boolean): void {
    const { out, played } = this, film = this.view.film > 0.02;
    if (this.on && !out.tune) this.rest(); // it has come to its end
    if (this.on) { if (film) { out.endTune(OUT); this.rest(); } else out.levelTune(tuneGain(out.tune!, covered ? COVERED : 0)); return; }
    if (due || out.calling) this.wait = Math.max(this.wait, AFTER_CALL);
    if (covered || film || !out.hears) { this.wait = Math.max(this.wait, AFTER_COVER); out.letGo(); return; }
    this.wait -= dt;
    const left = Math.max(this.wait, played.free - this.now()); if (left > LEAD) return;
    // One whose file is missing gives its turn away. With none there is no music.
    const n = [played.next, played.next + 1].map(k => k % TUNES.length).find(k => out.has(TUNES[k]!) !== 'no'); if (n === undefined) return;
    const cue = TUNES[n]!; if (out.has(cue, true) !== 'yes' || left > 0) return;
    if (out.beginTune(cue, tuneGain(cue))) { this.on = true; played.next = (n + 1) % TUNES.length; }
  }
  /** The map closes. */
  close(): void { if (this.on) this.rest(); }
  private rest(): void { this.on = false; this.played.free = this.now() + between(REST); }
}
