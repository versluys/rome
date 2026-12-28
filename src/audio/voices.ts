// The officer speaks (#405). He warns and orders the player's own army, in the few lines Eric has picked:
//
//   voice.flank    a unit at the end of his line wavers or breaks while the enemy is beside or behind it
//   voice.hold     a unit of his that is in the fight begins to waver
//   voice.pursue   an enemy unit breaks, and others still stand. Not when his own army is all but gone
//   voice.charge   his horse sets off on a charge
//   voice.cry, voice.crowd   once a battle, as the lines are about to meet: one man calls and the ranks answer.
//                  Only for Aquilar, because it is Latin.
//
// He speaks rarely: one line at a time, with 8 seconds of silence between two, and the same line at most once in 45.
// Of several the more urgent one wins. A line that has to wait is said only if it is still true by then.
// All of it is read from what the units do, and everything it tells can be seen on the field.
import type { BattleStateView, UnitView } from '../render/sim-view';
import { ANSWER, ANSWER_BACK, CHARGE, FLANK, HOLD, PURSUE, VOICE, VOICE_BACK, WAR_CRY } from './battle-cues';
import { ownSet, type Field, type Side } from './battle-state';
import type { SoundOut } from './engine';
import { lufsOf, START_VOICE_DB, STEP, volume } from './mix';
import { CANTER } from './units';

/** Silence between two lines, and between two of the same, real seconds. */
export const BETWEEN = 8, SAME_LINE = 45;
/** The most urgent first. The war cry comes before all: there is one moment for it. */
export const URGENT: readonly string[] = [WAR_CRY, FLANK, HOLD, PURSUE, CHARGE];
/** How long each line lasts at most, real seconds. The ranks answer when the one man has done. */
export const LASTS: Readonly<Record<string, number>> = { [WAR_CRY]: 2.4, [ANSWER]: 5.6, [FLANK]: 2, [HOLD]: 1.7, [PURSUE]: 3.3, [CHARGE]: 2.6 };
/** Seconds between two looks at the battle (battle.ts). */
export const LOOK = 0.25;
/** He takes this long to see it, real seconds, so that of two things at once the more urgent is said. After a break he waits for the worst of its noise to pass. */
const SEES = 0.4, AFTER_BREAK = 1.2;
/** A line that could not be said within this long is not said any more, real seconds. */
const STALE: Readonly<Record<string, number>> = { [WAR_CRY]: 9, [FLANK]: 12, [HOLD]: 12, [PURSUE]: 5, [CHARGE]: 3 };
/** The war cry: the lines are this near, metres, and nearing. They meet some 8 to 13 seconds later. */
export const CRY_AT = 55; const CRY_LAST = 8, NEARING = 0.5;
/** Riders set off on a charge when this part of them is at a canter, toward an enemy unit this near, metres. It is a new charge after so many seconds of battle without one. */
export const CHARGE_FROM = 120; const AT_CANTER = 0.3, AGAIN = 20;
/** The enemy is beside or behind a unit when so many of his men are level with its middle or further back, and this near to its ranks, metres. */
export const BESIDE = 6; const CLOSE_BY = 10;
/** Nobody is sent after them when fewer of his men stand than this part of theirs. */
const TOO_FEW = 1 / 3;
/** Units of foot and horse that stand together make a line from this many on. */
const A_LINE = 3;

interface Track { readonly u: UnitView; state: string; waver: boolean; charge: number }
interface Wish { readonly cue: string; readonly u: UnitView | null; readonly from: number; readonly until: number; readonly still: () => boolean }
export interface Said { readonly cue: string; /** Battle time, seconds. */ readonly at: number; readonly unit: string }

/** The volume at which a line is heard as loud as the mix says. */
export const voiceGain = (cue: string): number => volume(VOICE - lufsOf(cue) - START_VOICE_DB);

/** So many enemies are level with the middle of a unit or behind it, close to its ranks. */
export function beside(S: BattleStateView, u: UnitView): number {
  const sin = Math.sin(u.a), cos = Math.cos(u.a), files = Math.max(1, u.curFiles || u.files), deep = Math.ceil(Math.max(1, u.n) / files) * u.T.rk / 2 + CLOSE_BY, wide = files * u.T.sp / 2 + CLOSE_BY; let n = 0;
  for (const o of S.units) {
    if (o.side === u.side || o.state !== 'ready' || Math.abs(o.mx - u.mx) > 110 || Math.abs(o.mz - u.mz) > 110) continue;
    for (const s of o.soldiers) { if (!s.alive) continue; const x = s.x - u.mx, z = s.z - u.mz, ahead = x * sin + z * cos; if (ahead <= 0 && ahead > -deep && Math.abs(x * cos - z * sin) < wide) n++; }
  }
  return n;
}
/** It stands at one end of his line: nobody of the line is further out on that side. The line runs across the way its units face. */
export function atTheEnd(S: BattleStateView, u: UnitView): boolean {
  const line = S.units.filter(o => o.side === u.side && o.n > 0 && (o === u || o.state === 'ready') && !o.T.mis && o.T.cls !== 'cap');
  if (!line.includes(u) || line.length < A_LINE) return false;
  let sin = 0, cos = 0; for (const o of line) { sin += Math.sin(o.a); cos += Math.cos(o.a); }
  const out = line.map(o => o.mx * cos - o.mz * sin), at = out[line.indexOf(u)]!;
  return at === Math.min(...out) || at === Math.max(...out);
}

export class Officer {
  private S: BattleStateView | null = null;
  private list: Track[] = []; private wishes: Wish[] = [];
  private t = 0; /** Until when somebody speaks. */ private busy = -1e9;
  private readonly spoke = new Map<string, number>();
  /** When the ranks answer the war cry. It is played only then: two step backs planned ahead would undo each other. */
  private answer = Infinity;
  private cried = false; private gap = Infinity; private gapAt = 0; private nearing = 0;
  /** False until every unit has been seen once, so nothing that happened out of his sight is told. */
  private primed = false;
  /** The last lines, newest last, for QA. */
  readonly said: Said[] = [];

  constructor(private readonly out: Pick<SoundOut, 'play'>) {}

  /** The battle stands still, or runs on unseen. */
  still(): void { this.primed = false; this.wishes = []; this.answer = Infinity; }

  /** A few times a second, while the battle moves. dt in real seconds since the last look. */
  look(S: BattleStateView, me: Side, field: Field, dt: number): void {
    this.t += dt;
    if (S !== this.S) { this.S = S; this.list = S.units.map(u => ({ u, state: u.state, waver: false, charge: -1e9 })); this.wishes = []; this.spoke.clear(); this.busy = -1e9; this.said.length = 0; this.cried = this.primed = false; this.answer = this.gap = Infinity; this.gapAt = S.t; this.nearing = 0; }
    const { primed } = this;
    this.primed = true;
    if (S.over) { this.wishes = []; this.answer = Infinity; return; }
    for (const k of this.list) {
      const { u } = k, was = k.state, wavered = k.waver, waver = u.state === 'ready' && u.waverT > 0, broke = u.state === 'routing' && was === 'ready';
      k.state = u.state; k.waver = waver;
      if (u.side !== me) { if (broke && primed && this.stands(S, u.side) && field.men[me] >= TOO_FEW * field.men[u.side]) this.wish(PURSUE, u, () => u.state === 'routing' && this.stands(S, u.side), AFTER_BREAK); continue; }
      const began = waver && !wavered;
      if (primed && (began || broke) && atTheEnd(S, u) && beside(S, u) >= BESIDE) this.wish(FLANK, u, () => (u.state === 'ready' ? u.waverT > 0 : u.state === 'routing'), broke ? AFTER_BREAK : SEES);
      if (primed && began && u.engaged) this.wish(HOLD, u, () => u.state === 'ready' && u.waverT > 0);
      if (this.charges(S, u)) { const fresh = S.t - k.charge > AGAIN; k.charge = S.t; if (fresh && primed) this.wish(CHARGE, u, () => u.state === 'ready' && !u.engaged); }
    }
    this.cry(S, me, field);
    this.speak(S);
  }

  private stands(S: BattleStateView, side: Side): boolean { return S.units.some(u => u.side === side && u.state === 'ready' && u.n > 0); }

  private charges(S: BattleStateView, u: UnitView): boolean {
    if (!u.T.mounted || u.T.mis || u.state !== 'ready' || u.engaged || u.order.kind !== 'attack') return false;
    let n = 0, fast = 0, vx = 0, vz = 0; for (const s of u.soldiers) if (s.alive) { n++; vx += s.vx; vz += s.vz; if (s.vx * s.vx + s.vz * s.vz > CANTER * CANTER) fast++; }
    if (!n || fast < n * AT_CANTER) return false;
    return S.units.some(o => { if (o.side === u.side || o.state !== 'ready') return false; const x = o.mx - u.mx, z = o.mz - u.mz, d = Math.hypot(x, z); return d < CHARGE_FROM && vx * x + vz * z > 0.7 * d * Math.hypot(vx, vz); });
  }

  /** Once a battle, when the two lines close in on each other and have not met. */
  private cry(S: BattleStateView, me: Side, { gap, share }: Field): void {
    if (S.t - this.gapAt >= 1) { this.nearing = (this.gap - gap) / (S.t - this.gapAt); this.gap = gap; this.gapAt = S.t; }
    if (this.cried || ownSet(S, me) !== 'aquilar') return;
    if (gap < CRY_LAST || share > 0.08) { this.cried = true; return; } // they have met: it is too late for it
    if (gap > CRY_AT || !(this.nearing > NEARING) || this.nearing === Infinity || this.wishes.some(w => w.cue === WAR_CRY)) return;
    this.wish(WAR_CRY, null, () => !this.cried);
  }

  private wish(cue: string, u: UnitView | null, still: () => boolean, wait = SEES): void { this.wishes.push({ cue, u, from: this.t + wait, until: this.t + wait + STALE[cue]!, still }); }

  private speak(S: BattleStateView): void {
    const { t } = this;
    this.wishes = this.wishes.filter(w => t <= w.until && w.still());
    if (t >= this.answer - LOOK) { const after = Math.max(0, this.answer - t); this.answer = Infinity; if (this.say(S, ANSWER, after, ANSWER_BACK, null)) this.busy = t + after + LASTS[ANSWER]!; }
    if (t < this.busy + BETWEEN || this.answer < Infinity) return;
    const w = this.wishes.filter(o => t >= o.from && t - (this.spoke.get(o.cue) ?? -1e9) >= SAME_LINE).sort((a, b) => URGENT.indexOf(a.cue) - URGENT.indexOf(b.cue))[0];
    if (!w) return;
    const cry = w.cue === WAR_CRY, first = this.say(S, w.cue, 0, VOICE_BACK, w.u), answer = cry && !first && this.say(S, ANSWER, 0, ANSWER_BACK, null);
    if (cry) { this.cried = true; if (first) this.answer = t + LASTS[WAR_CRY]!; }
    this.wishes = this.wishes.filter(o => o !== w);
    if (!first && !answer) return; // no such file, or he cannot be heard now: nothing was said
    if (w.u) this.wishes = this.wishes.filter(o => o.u !== w.u); // one thing is told once
    this.spoke.set(w.cue, t); this.busy = t + (first ? LASTS[w.cue]! : 0) + (answer ? LASTS[ANSWER]! : 0);
  }
  private say(S: BattleStateView, cue: string, after: number, stepBack: number, u: UnitView | null): boolean {
    if (!this.out.play(cue, { gain: voiceGain(cue), pan: 0, delay: after + STEP.lead, stepBack })) return false;
    this.said.push({ cue, at: S.t, unit: u?.name ?? '' }); if (this.said.length > 20) this.said.shift();
    return true;
  }
}
