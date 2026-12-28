// The music of the campaign map (#340). It plays all the time he is on the map (Eric, Dec 27): two pieces in turn,
// and the next one begins on the last notes of the one before. Like all of sound it only listens. Browsers give no
// sound before the first tap or key, so it begins with that.
//
//   a season or news   the music steps far back while the call sounds, and comes back (engine.ts).
//   a city, the menu, a battle at sea on show   it goes on, softer.
//   a battle, or the map closes   it fades out while the next page opens. Back on the map the other piece begins.
//   another people's homeland   once he has looked at it for a moment, its own music takes over (#403), whoever holds it.
//   muted, or the slider at the bottom   a piece that is on goes on unheard, and none begins.
import type { FactionCode } from '../shared/hexmap';
import type { MusicOut } from './engine';
import type { MapView } from './map-listener';
import { COVERED, MUSIC } from './map-mix';
import { LAND_TUNES } from './map-cues';
import { lufsOf, START_MUSIC_DB, volume } from './mix';

/** A piece is unpacked this long before the one that plays ends, seconds. */
export const LEAD = 6;
/** The next piece begins this long before the end, seconds: by then the last notes have died away. */
export const OVER = 1.8;

/** Whose turn is next. It outlives the map, which closes for every battle. */
export interface Played { next: number }

/** The volume of a piece, `less` dB under what it has on the open map. */
export const tuneGain = (cue: string, less = 0): number => volume(MUSIC - less - lufsOf(cue) - START_MUSIC_DB);

/** Looking at another people's land this long brings its music, seconds, and none is changed sooner than this after it began. */
export const STAYS = 2, HEARD = 5;
/** For the music of another land the one that is on fades out in this time, seconds. The new one begins OVER before that is done. */
export const GIVE = 3.2;
/** Points looked at: the middle, which counts for three, and a ring round it, at a part of the camera's distance, km at least and at most. */
const RING = Array.from({ length: 8 }, (_, k) => [Math.cos((Math.PI * k) / 4), Math.sin((Math.PI * k) / 4)] as const), REACH = 0.12, NEAR = 9, WIDE = 60;
/** Another land needs this many points more than the one he hears, so that nothing changes to and fro along a border. */
const AHEAD = 2;

export class MapMusic {
  /** The land whose music it is, and how long he has looked at another one. */
  private land: FactionCode | null = null; private other = 0;
  /** Seconds since the last piece began. */
  private since = 0;
  /** own: his own people, whose music it is until he has seen any land. */
  constructor(private readonly out: MusicOut, private readonly view: Pick<MapView, 'film' | 'camera' | 'land'>, private readonly played: Played, private readonly own: FactionCode = 'valley') {}

  /** covered: something covers the map. dt: seconds since the last look. */
  frame(covered: boolean, dt: number): void {
    const { out, played } = this, less = covered || this.view.film > 0.02 ? COVERED : 0;
    this.look(dt); this.since += dt;
    if (out.tune) out.levelTune(tuneGain(out.tune, less));
    if (!out.hears) { out.letGo(); return; }
    const tunes = this.tunes(); if (!tunes.length) return;
    // The music of another land: it plays on until the new piece is there, and then gives way to it.
    const change = !!out.tune && !tunes.includes(out.tune) && this.since >= HEARD;
    if (out.tuneLeft > LEAD && !change) return;
    const cue = tunes[played.next % tunes.length]!; if (out.has(cue, true) !== 'yes') return;
    if (change && out.tuneLeft > GIVE) { out.endTune(GIVE); return; }
    if (out.tuneLeft <= OVER && out.beginTune(cue, tuneGain(cue, less), OVER)) { played.next = (played.next + 1) % 2; this.since = 0; }
  }

  /** What can be played of this land. One whose file is missing gives its turn to the other, and a land without any has the valley's. */
  private tunes(): readonly string[] {
    const there = (f: FactionCode): string[] => LAND_TUNES[f].filter(c => this.out.has(c) !== 'no'), own = there(this.land ?? this.own);
    return own.length ? own : there('valley');
  }

  /** Whose land he looks at. Over the sea it stays as it was. */
  private look(dt: number): void {
    const { tx, tz, dist } = this.view.camera, r = Math.min(WIDE, Math.max(NEAR, dist * REACH)), n = new Map<FactionCode, number>();
    const add = (x: number, z: number, w: number): void => { const f = this.view.land(x, z); if (f) n.set(f, (n.get(f) ?? 0) + w); };
    add(tx, tz, 3); for (const [x, z] of RING) add(tx + x * r, tz + z * r, 1);
    const [first] = [...n].sort((a, b) => b[1] - a[1]); if (!first) { this.other = 0; return; }
    if (!this.land) { this.land = first[0]; return; }
    if (first[0] === this.land || first[1] < (n.get(this.land) ?? 0) + AHEAD) { this.other = 0; return; }
    this.other += dt; if (this.other >= STAYS) { this.land = first[0]; this.other = 0; }
  }
}
