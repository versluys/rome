// The music of a battle (#404). It follows the fight: the armies wait, the lines draw near, they lock, and it is won or
// lost. Each of these moods is a piece of its own in the player's set of instruments. Like all of sound it only listens.
//
//   a new mood     on the next bar line, while the piece before it fades out over a second. A mood holds for at least
//                  10 seconds, so the music does not flicker. The end of the battle comes at once.
//   three rounds   of a loop are enough. Then it is silent for some 20 seconds, unless the mood changes, and comes back.
//   a pause        it goes on, softer. Muted, it goes on unheard and nothing new begins.
//   a charge, a break, the officer   it steps back while they sound (engine.ts).
//
// All seconds here are real ones, also at four times the speed, but for what the battle itself does.
import type { BattleStateView } from '../render/sim-view';
import { cueOf, HEARD, HIGH, PAUSED, type Mood, type Set } from './battle-cues';
import { setOf, type Field, type Side } from './battle-state';
import type { MusicOut } from './engine';
import { lufsOf, OUT, START_MUSIC_DB, volume } from './mix';

/** One bar, seconds, in every loop. A change is planned a moment before the bar line, so that it falls exactly on it. */
export const BAR = 2.5, AHEAD = 0.12;
/** The piece before fades out over this, seconds, and the new loop comes up from this much below, dB. */
export const CROSS = 1; const UNDER = 7;
/** A mood holds for at least this long, seconds. */
export const HOLD_FOR = 10;
/** So many rounds of a loop, and then so many seconds without music. */
export const ROUNDS = 3, REST = 20;
/** The lines draw near below this many metres, and no longer above the second number. Two lines that walk at each other take 25 seconds from there. */
export const NEAR = 110, APART = 140;
/** The lines are locked when this part of all who stand is fighting, or so many men. Skirmishers and riders alone come to about 6 percent. */
export const LOCKED = 0.08, LOCKED_MEN = 150;
/** They are no longer when fewer than this fight, for this many seconds on end. */
export const LOOSE = 0.055, LOOSE_MEN = 100, CALM = 6;
/** With this part of the men who stand left to one side the end is near, so its music is unpacked. */
const NEARLY = 0.12;
/** The end music that has not loaded by now is left out, seconds. */
const LATE = 6;
/** Nothing more is unpacked this long after a piece has begun, seconds: until then the one before may still sound. */
const SETTLE = CROSS + 0.4;

/** What usually comes next, to have it ready. */
const NEXT: Readonly<Record<string, Mood>> = { wait: 'close', close: 'fight', fight: 'close' };

/** The volume of a piece in a mood, this much softer, dB. */
export const moodGain = (cue: string, mood: Mood, less = 0): number => volume(HEARD[mood] - less - lufsOf(cue) - START_MUSIC_DB);
/** How much softer the music of a fight is for how high the camera is, dB. */
export const highLess = (y: number): number => HIGH.less * Math.max(0, Math.min(1, (y - HIGH.from) / (HIGH.to - HIGH.from)));

export interface Look {
  readonly me: Side; readonly field: Field; /** Height of the camera above the ground, metres. */ readonly y: number;
  readonly paused: boolean;
  /** A replay he left runs on unseen behind the results. */ readonly away: boolean;
}

export class BattleMusic {
  private S: BattleStateView | null = null;
  private set: Set = 'aquilar'; private me: Side = 0;
  /** The mood the music is in, and since when. Null: no music yet, or a battle that ended in a draw. */
  mood: Mood | null = null;
  private since = 0; private t = 0;
  private locked = false; private near = false; private calm = 0;
  /** Seconds the loop that is on lasts, all rounds together, and one bar of it. */
  private long = 0; private bar = BAR;
  /** Until when there is no music, and since when a piece is wanted that is not there. */
  private rest = 0; private late = 0; private began = -1e9;
  /** This battle was seen to go on, so its end is news. */
  private seen = false; private told = false;

  constructor(private readonly out: MusicOut) {}

  /** For QA: "fight", "fight, resting", or nothing. */
  get now(): string | null { return this.mood && `${cueOf(this.set, this.mood)}${this.out.tune ? '' : ', silent'}`; }

  /** Nobody looks at the battle any longer. When somebody does again the music begins anew. */
  leave(): void { if (this.out.tune) this.out.endTune(OUT); this.out.letGo(); this.mood = null; this.rest = 0; }

  /** Once per drawn frame. dt in real seconds. */
  frame(S: BattleStateView, look: Look, dt: number): void {
    this.t += dt;
    if (S !== this.S) { this.S = S; this.mood = null; this.locked = this.near = this.seen = this.told = false; this.calm = this.rest = 0; }
    if (look.away) { this.seen = false; if (this.mood) this.leave(); return; }
    this.set = setOf(S, look.me); this.me = look.me;
    const { out } = this, want = S.over ? this.end(S) : S.started ? this.feel(look.field, look.paused ? 0 : dt) : 'wait';
    if (!S.over) this.seen = true;
    const over = S.over && !this.told;
    if (over) { this.told = true; if (this.seen) this.change(want, true); else this.mood = null; }
    else if (!S.over && want !== this.mood && (this.mood === null || this.t - Math.max(this.since, this.began) >= HOLD_FOR)) this.change(want, false);
    if (!this.mood) return;
    const less = (this.mood === 'fight' ? highLess(look.y) : 0) + (look.paused ? PAUSED : 0), cue = cueOf(this.set, this.mood), gain = moodGain(cue, this.mood, less);
    if (out.tune === cue) out.levelTune(gain);
    if (!out.hears) { out.letGo(); if (out.tune && out.tune !== cue) out.endTune(CROSS); return; }
    if (S.over) this.last(cue, gain); else this.loop(cue, gain, dt, look.field);
  }

  /** What the battle feels like now. */
  private feel(f: Field, dt: number): Mood {
    if (f.share >= LOCKED || f.fighting >= LOCKED_MEN) { this.locked = true; this.calm = 0; }
    else if (f.share >= LOOSE || f.fighting >= LOOSE_MEN) this.calm = 0;
    else if (this.locked && (this.calm += dt) >= CALM) this.locked = false;
    this.near = f.gap < (this.near ? APART : NEAR);
    return this.locked ? 'fight' : this.near ? 'close' : 'wait';
  }
  private end(S: BattleStateView): Mood | null { return S.winner === this.me ? 'won' : S.winner === -1 ? null : 'lost'; }

  private get settled(): boolean { return this.t - this.began > SETTLE; }

  private change(to: Mood | null, atOnce: boolean): void {
    this.mood = to; this.since = this.late = this.t; this.rest = 0;
    if (atOnce && this.out.tune) this.out.endTune(CROSS);
  }

  /** The end of the battle: once, and as soon as it is there. */
  private last(cue: string, gain: number): void {
    const { out } = this; if (this.late < 0 || out.tune) return;
    if (this.t - this.late > LATE) { this.late = -1; return; }
    if (this.settled && out.has(cue, true) === 'yes' && out.beginTune(cue, gain, Infinity)) this.late = -1;
  }

  private loop(cue: string, gain: number, dt: number, f: Field): void {
    const { out } = this, on = out.tune;
    if (!on) {
      if (this.t < this.rest) return;
      if (out.has(cue, true) === 'yes') this.begin(cue, gain, 0, false);
      return;
    }
    const at = this.long - out.tuneLeft, line = this.bar - ((at % this.bar) + this.bar) % this.bar, soon = line <= Math.max(AHEAD, 2 * dt);
    if (on !== cue) {
      const there = this.settled ? out.has(cue, true) : 'soon';
      if (soon && there === 'yes') { this.begin(cue, gain, line, true); return; }
      if (soon && there === 'no') { out.endTune(CROSS, line); return; } // no such file: silent
    }
    // the last bar of the last round: it dies away with it
    if (out.tuneLeft <= this.bar + AHEAD / 2) { if (on === cue) this.rest = this.t + out.tuneLeft + REST; out.endTune(Math.max(0.1, out.tuneLeft)); return; }
    if (on === cue && this.settled) out.has(this.ahead(f), true);
  }

  private begin(cue: string, gain: number, wait: number, over: boolean): void {
    const { out } = this;
    if (over) out.endTune(CROSS, wait);
    if (!out.beginTune(cue, gain * volume(-UNDER), Infinity, wait, ROUNDS)) return;
    this.began = this.t; this.long = out.tuneLeft - wait; const round = this.long / ROUNDS; this.bar = round / Math.max(1, Math.round(round / BAR));
  }

  /** The piece that is most likely to come next: the end, when one side has hardly anybody left. */
  private ahead({ men: [a, b] }: Field): string {
    const all = a + b, few = all ? Math.min(a, b) / all : 1;
    return cueOf(this.set, few < NEARLY ? ((a < b) === (this.me === 0) ? 'lost' : 'won') : NEXT[this.mood!]!);
  }
}
