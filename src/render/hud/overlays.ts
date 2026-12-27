// Start and end-of-battle screens. The end screen names the result and tables each army's losses.
import type { BattleState, Side, Unit } from '../../shared/battle';
import { termHtml } from '../../ui/tip';
import { $ } from '../dom';
import type { BattleSetup } from '../setup';
import type { BattleStateView } from '../sim-view';
import { fmtTime, tickSeconds } from './hud';
import { SIDE } from './faction-colors';
import { eliteHtml } from './elite-mark';
import { kitHtml } from './kit-marks';

export function showStart(): void { $('startOv').classList.remove('hide'); }
/** A campaign battle ends when it is decided, so it does not offer Keep watching. */
let keepOff = false;
export function offerKeepWatching(on: boolean): void { keepOff = !on; }
export function hideStart(): void { $('startOv').classList.add('hide'); }
export function startShown(): boolean { return !$('startOv').classList.contains('hide'); }
export function hideEnd(): void { $('endOv').classList.add('hide'); }
export function endVisible(): boolean { return !$('endOv').classList.contains('hide'); }

/** The numbers of a unit the results show. */
export type UnitCount = Pick<Unit, 'side' | 'name' | 'start' | 'killed' | 'fled' | 'n' | 'kit'> & { readonly kills: number; readonly T?: { readonly elite?: true } };
/** One line for every army of a side that fought under generals (#369), instead of one for each of its 25 units. Men who were running at the end have fled: thousands of them are not "left". */
export function byArmy(units: readonly (UnitCount & { readonly army?: number; readonly state?: Unit['state'] })[], generals: readonly [readonly string[], readonly string[]]): UnitCount[] {
  return ([0, 1] as const).flatMap(side => generals[side].map((name, army) => {
    const us = units.filter(u => u.side === side && u.army === army), sum = (k: 'start' | 'killed' | 'fled' | 'n' | 'kills') => us.reduce((a, u) => a + u[k], 0), run = us.reduce((a, u) => a + (u.state && u.state !== 'ready' ? u.n : 0), 0);
    return { side, name, start: sum('start'), killed: sum('killed'), fled: sum('fled') + run, n: sum('n') - run, kills: sum('kills') };
  }));
}
export interface BattleEnd { readonly units: readonly UnitCount[]; readonly winner: Side | -1; readonly tick: number }

/** The same for armies under generals: the beaten side runs as a whole, so what counts is how much of the winner still stands. */
export function verdictOfArmies(S: BattleEnd, me: Side): string {
  if (S.winner === -1) return 'Mutual Ruin';
  const us = S.units.filter(u => u.side === S.winner), lost = 1 - us.reduce((a, u) => a + u.n, 0) / us.reduce((a, u) => a + u.start, 0), k = lost < 0.2 ? 0 : lost < 0.45 ? 1 : lost < 0.65 ? 2 : 3;
  return S.winner === me ? ['Heroic Victory', 'Clear Victory', 'Close Victory', 'Pyrrhic Victory'][k]! : ['Crushing Defeat', 'Clear Defeat', 'Narrow Defeat', 'Narrow Defeat'][k]!;
}
function verdict(S: BattleEnd, me: Side): string {
  const loss = (mine: boolean) => S.units.filter(u => (u.side === me) === mine).reduce((a, u) => a + u.killed, 0);
  const start = (mine: boolean) => S.units.filter(u => (u.side === me) === mine).reduce((a, u) => a + u.start, 0);
  const lb = loss(true) / start(true), lr = loss(false) / start(false);
  if (S.winner === me) return lb < 0.15 && lr > 0.35 ? 'Heroic Victory' : lr > lb * 1.5 || lb < 0.02 ? 'Clear Victory' : lr > lb * 0.9 ? 'Close Victory' : 'Pyrrhic Victory';
  if (S.winner !== -1) return lb > 0.6 ? 'Crushing Defeat' : lb > lr * 1.5 ? 'Clear Defeat' : 'Narrow Defeat';
  return 'Mutual Ruin';
}

const FLED = 'Men of a beaten army who were still running count as fled. Not all of them come back.';
function table(S: BattleEnd, side: Side, name: string, campaign: boolean, of = 'Unit'): string {
  const us = S.units.filter(u => u.side === side);
  const row = (n: string, a: number, b: number, c: number, d: number, e: number) => `<tr><td>${n}</td><td>${a}</td><td>${b}</td><td>${c}</td><td>${d}</td><td>${e}</td></tr>`;
  const sum = (k: 'start' | 'killed' | 'fled' | 'n' | 'kills') => us.reduce((a, u) => a + u[k], 0);
  return `<h2 style="color:${SIDE[side].light}">${name}</h2><table><thead><tr><th>${of}</th><th>Start</th><th>Killed</th><th>${termHtml('Fled', campaign ? FLED : undefined, true)}</th><th>Left</th><th>Kills</th></tr></thead><tbody>`
    + us.map(u => row(u.name + eliteHtml(u.T ?? {}) + kitHtml(u.kit, true), u.start, u.killed, u.fled, u.n, u.kills)).join('')
    + `<tr class="tot"><td>Total</td><td>${sum('start')}</td><td>${sum('killed')}</td><td>${sum('fled')}</td><td>${sum('n')}</td><td>${sum('kills')}</td></tr></tbody></table>`;
}

/**
 * Fill in and show the end screen. battleNo marks which battle it reports (data-battle on #endOv),
 * so the after-battle survey in src/ui/aar/ opens once per battle.
 */
export function showEnd(S: BattleEnd & Pick<BattleState, 'commands'>, battleNo: number, o: BattleSetup): void {
  const of = S.commands?.[0].length ? 'Army' : 'Unit';
  if (S.commands?.[0].length) S = { units: byArmy(S.units, [S.commands[0].map(c => c.general), S.commands[1].map(c => c.general)]), winner: S.winner, tick: S.tick };
  const { me, names, campaign, elites } = o, foe: Side = me === 0 ? 1 : 0;
  $('eTitle').textContent = of === 'Army' ? verdictOfArmies(S, me) : verdict(S, me);
  $('eSub').textContent = (S.winner === me ? campaign || elites ? `The army of ${names[foe]} is broken and flees the field.` : me === 0 ? 'The clans are broken and flee the field.' : `The army of the ${names[foe]} is broken and flees the field.` : S.winner === foe ? 'Your army has broken.' : 'Neither army holds the field.') + ' Battle time ' + fmtTime(tickSeconds(S.tick)) + '.';
  $('eTables').innerHTML = table(S, me, names[me], !!campaign, of) + table(S, foe, names[foe], !!campaign, of);
  const ov = $('endOv');
  ov.dataset.battle = String(battleNo);
  reshowEnd(true);
}

/**
 * Show the end screen again as it was filled in, for example when leaving a replay. Keep watching
 * only shows when the field holds the live battle's state, so the battle can go on from it.
 */
export function reshowEnd(canContinue: boolean): void {
  $('bKeep').hidden = !canContinue || keepOff;
  $('endOv').classList.remove('hide');
}
