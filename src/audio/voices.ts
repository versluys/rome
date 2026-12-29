// The officer speaks (#405). He warns and orders the player's own army, in the lines Eric has picked:
//
//   voice.general  his general falls              voice.leader   their general falls
//   voice.flank    a unit at the end of his line wavers or breaks while the enemy is beside or behind it
//   voice.last     one unit is all he has left, and it is in the fight
//   voice.hold     a unit of his that is in the fight begins to waver
//   voice.pursue   an enemy unit breaks, and others still stand. Not when his own army is all but gone
//   voice.volley   a unit of his has shot or thrown the last it had. In words that fit bows, javelins or both
//   voice.charge   his horse sets off on a charge
//   voice.won, voice.lost   the battle is over
//   voice.cry, voice.crowd  once a battle, as the lines are about to meet: one man calls and the ranks answer, in the
//                  tongue of his own army. One of its three or four cries, not the one of the battle before.
//
// Each has up to four ways to say it, and the engine never takes the same one twice running (engine.ts).
// He speaks rarely: one line at a time, with 8 seconds of silence between two, and the same thing at most once in 45.
// Only the end of the battle waits for no silence. Of several the more urgent one wins. A line that has to wait is said
// only if it is still true by then. All of it is read from what the units do, and everything it tells can be seen on the field.
import type { BattleStateView, UnitView } from '../render/sim-view';
import { ANSWER, ANSWER_BACK, CHARGE, CRIES, FLANK, GENERAL, HOLD, LAST, LEADER, LOST, PURSUE, VOICE, VOICE_BACK, VOLLEY, VOLLEYS, WAR_CRY, WON, type Army, type Cry } from './battle-cues';
import { armyOf, type Field, type Side } from './battle-state';
import type { MapOut } from './engine';
import { lufsOf, START_VOICE_DB, STEP, volume } from './mix';
import { CANTER } from './units';

/** Silence between two lines, and between two of the same, real seconds. */
export const BETWEEN = 8, SAME_LINE = 45;
/** The most urgent first. The war cry comes before all: there is one moment for it. */
export const URGENT: readonly string[] = [WAR_CRY, WON, LOST, GENERAL, FLANK, LEADER, LAST, HOLD, PURSUE, VOLLEY, CHARGE];
/** How long each line lasts at most, real seconds. */
export const LASTS: Readonly<Record<string, number>> = { [WAR_CRY]: 2.4, [ANSWER]: 4.9, [FLANK]: 2.6, [HOLD]: 2.2, [PURSUE]: 2.8, [CHARGE]: 2.5, [GENERAL]: 2.7, [LEADER]: 2.7, [VOLLEY]: 2.6, [LAST]: 2.1, [WON]: 2.5, [LOST]: 2.3 };
/** Each war cry and each answer is as long as it is, and the ranks answer when the one man has done. */
const CRY_LASTS: Readonly<Record<string, number>> = {
  'voice.cry.aquilar-b': 2.2, 'voice.cry.aquilar-c': 2.4,
  'voice.cry.tallas-a': 3.4, 'voice.crowd.tallas-a': 5.6, 'voice.cry.tallas-b': 2.1, 'voice.crowd.tallas-b': 4.9, 'voice.cry.tallas-c': 2.1, 'voice.crowd.tallas-c': 6.7, 'voice.cry.tallas-d': 2.8,
  'voice.cry.almadena-a': 2.5, 'voice.crowd.almadena-a': 5.0, 'voice.cry.almadena-b': 2.1, 'voice.crowd.almadena-b': 4.6, 'voice.cry.almadena-c': 2.3, 'voice.cry.almadena-d': 1.8, 'voice.crowd.almadena-d': 5.5,
  'voice.cry.morivik-a': 2.3, 'voice.crowd.morivik-a': 5.2, 'voice.cry.morivik-b': 1.8, 'voice.crowd.morivik-b': 4.8, 'voice.cry.morivik-c': 1.6, 'voice.crowd.morivik-c': 6.1, 'voice.cry.morivik-d': 1.8, 'voice.crowd.morivik-d': 6.1,
};
export const lasts = (cue: string): number => CRY_LASTS[cue] ?? LASTS[cue.startsWith(VOLLEY) ? VOLLEY : cue] ?? Math.max(...Object.values(LASTS));
/** Seconds between two looks at the battle (battle.ts). */
export const LOOK = 0.25;
/** He takes this long to see it, real seconds, so that of two things at once the more urgent is said. After a break he waits for the worst of its noise to pass. */
const SEES = 0.4, AFTER_BREAK = 1.2;
/** At the end of the battle he lets the men be heard first, real seconds. */
const AT_THE_END = 1.5;
/** A line that could not be said within this long is not said any more, real seconds. */
const STALE: Readonly<Record<string, number>> = { [WAR_CRY]: 9, [FLANK]: 12, [HOLD]: 12, [PURSUE]: 5, [CHARGE]: 3, [GENERAL]: 12, [LEADER]: 12, [VOLLEY]: 8, [LAST]: 12, [WON]: 8, [LOST]: 8 };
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

interface Track { readonly u: UnitView; state: string; waver: boolean; charge: number; /** It had something left to shoot or throw. */ armed: boolean }
interface Wish { readonly cue: string; /** The words, where they differ: the same matter in other words. */ readonly as?: string; readonly u: UnitView | null; readonly from: number; readonly until: number; readonly still: () => boolean }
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

/** What the unit still has to shoot or throw, which its card on the screen shows too. Undefined when the sim does not say. */
function shots(u: UnitView): number | undefined {
  let n: number | undefined; for (const s of u.soldiers as readonly { readonly alive: boolean; readonly ammo?: number }[]) if (s.alive && s.ammo !== undefined) n = (n ?? 0) + s.ammo;
  return n;
}
/** The cry each army had last and the seed of that battle: the next battle has another cry, and the replay of this one has the same. */
const before = new Map<Army, { readonly seed: number | undefined; readonly cry: Cry }>();

export class Officer {
  private S: BattleStateView | null = null;
  private list: Track[] = []; private wishes: Wish[] = [];
  private t = 0; /** Until when somebody speaks. */ private busy = -1e9;
  private readonly spoke = new Map<string, number>();
  /** When the ranks answer the war cry. It is played only then: two step backs planned ahead would undo each other. */
  private answer = Infinity;
  /** This battle's cry. */ private words: Cry | null = null;
  private led: readonly boolean[] = [false, false]; private many = false; private alone = false; private ended = false;
  private cried = false; private gap = Infinity; private gapAt = 0; private nearing = 0;
  /** False until every unit has been seen once, so nothing that happened out of his sight is told. */
  private primed = false;
  /** The last lines, newest last, for QA. */
  readonly said: Said[] = [];

  constructor(private readonly out: Pick<MapOut, 'play'> & Partial<Pick<MapOut, 'has'>>, private readonly chance: () => number = Math.random) {}

  /** The battle stands still, or runs on unseen. */
  still(): void { this.primed = false; this.wishes = []; this.answer = Infinity; }

  /** A few times a second, while the battle moves. dt in real seconds since the last look. */
  look(S: BattleStateView, me: Side, field: Field, dt: number): void {
    this.t += dt;
    if (S !== this.S) { this.S = S; this.list = S.units.map(u => ({ u, state: u.state, waver: false, charge: -1e9, armed: false })); this.wishes = []; this.spoke.clear(); this.busy = -1e9; this.said.length = 0; this.cried = this.primed = false; this.answer = this.gap = Infinity; this.gapAt = S.t; this.nearing = 0; this.words = this.pick(S, me); this.many = this.alone = this.ended = false; }
    const { primed, words } = this, led = this.led;
    this.primed = true; this.led = [this.leads(S, 0), this.leads(S, 1)];
    if (words && !this.cried) { this.out.has?.(words.call, true); this.out.has?.(words.answer, true); }
    if (S.over) { this.answer = Infinity; this.end(S, me, primed); return; }
    if (primed && led[me] && !this.led[me]) this.wish(GENERAL, null, () => true);
    if (primed && led[me ? 0 : 1] && !this.led[me ? 0 : 1]) this.wish(LEADER, null, () => true);
    const up = S.units.filter(u => u.side === me && u.state === 'ready' && u.n > 0), alone = up.length === 1 && this.many && up[0]!.engaged;
    if (up.length > 1) this.many = true;
    if (primed && alone && !this.alone) this.wish(LAST, up[0]!, () => up[0]!.state === 'ready' && up[0]!.engaged);
    this.alone ||= alone;
    for (const k of this.list) {
      const { u } = k, was = k.state, wavered = k.waver, waver = u.state === 'ready' && u.waverT > 0, broke = u.state === 'routing' && was === 'ready';
      k.state = u.state; k.waver = waver;
      if (u.side !== me) { if (broke && primed && this.stands(S, u.side) && field.men[me] >= TOO_FEW * field.men[u.side]) this.wish(PURSUE, u, () => u.state === 'routing' && this.stands(S, u.side), AFTER_BREAK); continue; }
      const left = u.T.mis && u.state === 'ready' && u.n > 0 ? shots(u) : undefined, spent = left === 0 && k.armed;
      if (left !== undefined) k.armed = left > 0;
      if (primed && spent) this.wish(VOLLEY, u, () => u.state === 'ready', SEES, VOLLEYS[u.T.mis!.kind]);
      const began = waver && !wavered;
      if (primed && (began || broke) && atTheEnd(S, u) && beside(S, u) >= BESIDE) this.wish(FLANK, u, () => (u.state === 'ready' ? u.waverT > 0 : u.state === 'routing'), broke ? AFTER_BREAK : SEES);
      if (primed && began && u.engaged) this.wish(HOLD, u, () => u.state === 'ready' && u.waverT > 0);
      if (this.charges(S, u)) { const fresh = S.t - k.charge > AGAIN; k.charge = S.t; if (fresh && primed) this.wish(CHARGE, u, () => u.state === 'ready' && !u.engaged); }
    }
    this.cry(S, field);
    this.speak(S);
  }

  /** The general himself leads this side. False from the start for an army that a captain leads. */
  private leads(S: BattleStateView, side: Side): boolean { return !!S.captain?.[side] && S.capDead?.[side] === false; }

  /** One of his army's cries, and not the one it had last, unless this is the same battle once more. */
  private pick(S: BattleStateView, me: Side): Cry | null {
    const army = armyOf(S, me); if (!army) return null;
    const last = before.get(army); if (last && last.seed !== undefined && last.seed === S.seed) return last.cry;
    const left = CRIES[army].filter(c => c !== last?.cry), cry = left[Math.min(left.length - 1, Math.floor(this.chance() * left.length))]!;
    before.set(army, { seed: S.seed, cry });
    return cry;
  }

  /** The last word. It waits for whoever speaks, not for the silence after him. */
  private end(S: BattleStateView, me: Side, primed: boolean): void {
    const { t } = this;
    if (!this.ended) { this.ended = true; this.wishes = []; if (primed && S.winner !== undefined && S.winner >= 0) this.wish(S.winner === me ? WON : LOST, null, () => true, AT_THE_END); }
    const w = this.wishes[0]; if (!w || t < w.from || t < this.busy) return;
    this.wishes = [];
    if (t <= w.until && this.say(S, w.cue, 0, VOICE_BACK, null)) this.busy = t + lasts(w.cue);
  }

  private stands(S: BattleStateView, side: Side): boolean { return S.units.some(u => u.side === side && u.state === 'ready' && u.n > 0); }

  private charges(S: BattleStateView, u: UnitView): boolean {
    if (!u.T.mounted || u.T.mis || u.state !== 'ready' || u.engaged || u.order.kind !== 'attack') return false;
    let n = 0, fast = 0, vx = 0, vz = 0; for (const s of u.soldiers) if (s.alive) { n++; vx += s.vx; vz += s.vz; if (s.vx * s.vx + s.vz * s.vz > CANTER * CANTER) fast++; }
    if (!n || fast < n * AT_CANTER) return false;
    return S.units.some(o => { if (o.side === u.side || o.state !== 'ready') return false; const x = o.mx - u.mx, z = o.mz - u.mz, d = Math.hypot(x, z); return d < CHARGE_FROM && vx * x + vz * z > 0.7 * d * Math.hypot(vx, vz); });
  }

  /** Once a battle, when the two lines close in on each other and have not met. */
  private cry(S: BattleStateView, { gap, share }: Field): void {
    if (S.t - this.gapAt >= 1) { this.nearing = (this.gap - gap) / (S.t - this.gapAt); this.gap = gap; this.gapAt = S.t; }
    if (this.cried || !this.words) return;
    if (gap < CRY_LAST || share > 0.08) { this.cried = true; return; } // they have met: it is too late for it
    if (gap > CRY_AT || !(this.nearing > NEARING) || this.nearing === Infinity || this.wishes.some(w => w.cue === WAR_CRY)) return;
    this.wish(WAR_CRY, null, () => !this.cried);
  }

  private wish(cue: string, u: UnitView | null, still: () => boolean, wait = SEES, as?: string): void { this.wishes.push({ cue, ...(as && { as }), u, from: this.t + wait, until: this.t + wait + STALE[cue]!, still }); }

  private speak(S: BattleStateView): void {
    const { t } = this;
    this.wishes = this.wishes.filter(w => t <= w.until && w.still());
    if (t >= this.answer - LOOK) { const after = Math.max(0, this.answer - t); this.answer = Infinity; if (this.say(S, this.words!.answer, after, ANSWER_BACK, null)) this.busy = t + after + lasts(this.words!.answer); }
    if (t < this.busy + BETWEEN || this.answer < Infinity) return;
    const w = this.wishes.filter(o => t >= o.from && t - (this.spoke.get(o.cue) ?? -1e9) >= SAME_LINE).sort((a, b) => URGENT.indexOf(a.cue) - URGENT.indexOf(b.cue))[0];
    if (!w) return;
    const cry = w.cue === WAR_CRY, first = this.say(S, cry ? this.words!.call : w.as ?? w.cue, 0, VOICE_BACK, w.u), answer = cry && !first && this.say(S, this.words!.answer, 0, ANSWER_BACK, null);
    if (cry) { this.cried = true; if (first) this.answer = t + lasts(this.words!.call); }
    this.wishes = this.wishes.filter(o => o !== w);
    if (!first && !answer) return; // no such file, or he cannot be heard now: nothing was said
    if (w.u) this.wishes = this.wishes.filter(o => o.u !== w.u); // one thing is told once
    this.spoke.set(w.cue, t); this.busy = t + (first ? lasts(cry ? this.words!.call : w.cue) : 0) + (answer ? lasts(this.words!.answer) : 0);
  }
  private say(S: BattleStateView, cue: string, after: number, stepBack: number, u: UnitView | null): boolean {
    if (!this.out.play(cue, { gain: voiceGain(cue), pan: 0, delay: after + STEP.lead, stepBack })) return false;
    this.said.push({ cue, at: S.t, unit: u?.name ?? '' }); if (this.said.length > 20) this.said.shift();
    return true;
  }
}
