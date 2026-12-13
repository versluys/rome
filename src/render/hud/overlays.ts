// Start and end-of-battle screens. The end screen names the result and tables each army's losses.
import { SIM } from '../../sim';
import type { Side } from '../../shared/battle';
import { $ } from '../dom';
import type { BattleStateView } from '../sim-view';
import { fmtTime, tickSeconds } from './hud';
import { SIDE } from './faction-colors';

export function showStart(): void { $('startOv').classList.remove('hide'); }
export function hideStart(): void { $('startOv').classList.add('hide'); }
export function startShown(): boolean { return !$('startOv').classList.contains('hide'); }
export function hideEnd(): void { $('endOv').classList.add('hide'); }
export function endVisible(): boolean { return !$('endOv').classList.contains('hide'); }

function verdict(S: BattleStateView): string {
  const loss = (sd: Side) => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.killed, 0);
  const start = (sd: Side) => S.units.filter(u => u.side === sd).reduce((a, u) => a + u.start, 0);
  const lb = loss(0) / start(0), lr = loss(1) / start(1);
  if (S.winner === 0) return lb < 0.15 && lr > 0.35 ? 'Heroic Victory' : lr > lb * 1.5 ? 'Clear Victory' : lr > lb * 0.9 ? 'Close Victory' : 'Pyrrhic Victory';
  if (S.winner === 1) return lb > 0.6 ? 'Crushing Defeat' : lb > lr * 1.5 ? 'Clear Defeat' : 'Narrow Defeat';
  return 'Mutual Ruin';
}

function table(S: BattleStateView, side: Side): string {
  const us = S.units.filter(u => u.side === side);
  const row = (n: string, a: number, b: number, c: number, d: number, e: number) => `<tr><td>${n}</td><td>${a}</td><td>${b}</td><td>${c}</td><td>${d}</td><td>${e}</td></tr>`;
  const sum = (k: 'start' | 'killed' | 'fled' | 'n' | 'kills') => us.reduce((a, u) => a + u[k], 0);
  return `<h2 style="color:${SIDE[side].light}">${SIM.ARMIES[side]!.name}</h2><table><thead><tr><th>Unit</th><th>Start</th><th>Killed</th><th>Fled</th><th>Left</th><th>Kills</th></tr></thead><tbody>`
    + us.map(u => row(u.name, u.start, u.killed, u.fled, u.n, u.kills)).join('')
    + `<tr class="tot"><td>Total</td><td>${sum('start')}</td><td>${sum('killed')}</td><td>${sum('fled')}</td><td>${sum('n')}</td><td>${sum('kills')}</td></tr></tbody></table>`;
}

/**
 * Fill in and show the end screen. battleNo marks which battle it reports (data-battle on #endOv),
 * so the after-battle survey in src/ui/aar/ opens once per battle.
 */
export function showEnd(S: BattleStateView, battleNo: number): void {
  $('eTitle').textContent = verdict(S);
  $('eSub').textContent = (S.winner === 0 ? 'The clans are broken and flee the field.' : S.winner === 1 ? 'Your army has broken.' : 'Neither army holds the field.') + ' Battle time ' + fmtTime(tickSeconds(S.tick)) + '.';
  $('eTables').innerHTML = table(S, 0) + table(S, 1);
  const ov = $('endOv');
  ov.dataset.battle = String(battleNo);
  reshowEnd(true);
}

/**
 * Show the end screen again as it was filled in, for example when leaving a replay. Keep watching
 * only shows when the field holds the live battle's state, so the battle can go on from it.
 */
export function reshowEnd(canContinue: boolean): void {
  $('bKeep').hidden = !canContinue;
  $('endOv').classList.remove('hide');
}
