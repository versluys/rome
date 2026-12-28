// A battle for a narrow pass, to try whether a few can hold many (Eric, Dec 28): `/battle?pass=hold&foe=1.5`.
//   pass  hold: the player holds it with the River Republic. storm: he comes through it with the Highland Clans
//   foe   how many times their usual number the clans bring: 1, 1.25, 1.5 or 2
// The first card of the sandbox offers it beside the siege. The ground is made up: made.ts.
import { SIM } from '../../sim';
import type { ArmySpec } from '../../shared/battle';
import { h } from '../../ui/aar/dom';
import { $ } from '../dom';
import type { BattleSetup } from '../setup';
import { NARROW_PASS } from './made';

export const ODDS = [1, 1.25, 1.5, 2] as const;
export interface PassChoice { readonly hold: boolean; readonly odds: number }

export function passAsked(search: string): PassChoice | null {
  const q = new URLSearchParams(search), v = q.get('pass'); if (v === null || v === 'off') return null;
  const n = Number(q.get('foe')); return { hold: v !== 'storm', odds: ODDS.find(o => o === n) ?? 1.5 };
}
/** The address of a choice, with what else stood in it. */
export function passSearch(search: string, c: PassChoice): string {
  const q = new URLSearchParams(search); for (const k of ['siege', 'side', 'field', 'map', 'n', 'big', 'pass', 'foe']) q.delete(k);
  const s = q.toString(); return `?${s && `${s}&`}pass=${c.hold ? 'hold' : 'storm'}&foe=${c.odds}`;
}

/** Where the holders stand when the battle opens: foot one behind the other at the far end of the gap, archers and javelins on the ledges above the stretch before it, riders and the general behind. So one unit of foot stops the clans in the gap, and they are shot at from both sides there. */
const POSTS: Readonly<Record<string, readonly [x: number, z: number]>> = {
  'Legion I': [0, -168], 'Legion II': [0, -182], 'Legion III': [0, -196], Marines: [0, -210], 'Bowmen I': [-40, -132], 'Bowmen II': [40, -132], 'Javelins I': [-40, -150], 'Javelins II': [40, -150], 'Citizen Horse': [40, -262], 'Legate Cassian': [0, -240],
};
/** On the ledges lie this many times the usual arrows and javelins. With the usual ones they ran out just when the clans were stuck in the gap. */
export const SUPPLY = 4;
/** A second line of the clans stands this far behind the first, metres. */
const BEHIND = 90;
/** The Republic in the pass, and the clans with `odds` times their usual men: the same units again in the order of their list, without a second chief. */
export function passArmies(odds: number): readonly [ArmySpec, ArmySpec] {
  const [a, b] = SIM.ARMIES as readonly [ArmySpec, ArmySpec], types = SIM.TYPES, [chief, ...rest] = b.units, more: ArmySpec['units'][number][] = [];
  const foot = [...rest].sort((x, y) => Number(types[y.t]!.cls === 'inf') - Number(types[x.t]!.cls === 'inf')), all = b.units.reduce((n, u) => n + types[u.t]!.men, 0);
  for (let i = 0, men = 0; i < foot.length && men < all * (odds - 1) - 20; i++) { const u = foot[i]!; men += types[u.t]!.men; more.push({ ...u, n: `Second ${u.n}`, z: u.z! + BEHIND }); }
  return [{ ...a, stand: true, units: a.units.map(u => { const [x, z] = POSTS[u.n]!; return { ...u, x, z, ...(types[u.t]!.mis && { supply: SUPPLY }) }; }) }, { ...b, units: [{ ...chief!, ...(more.length && { z: 270 }) }, ...rest, ...more] }];
}

/** What the first card changes. The next battle is made from it. */
let now: PassChoice | null = null;
/** The sandbox's setup as a battle for the pass, if the address asks for one. */
export function passSetup(base: BattleSetup, search: string): BattleSetup {
  const c = passAsked(search); if (!c) return base; now = c;
  return { ...base, me: c.hold ? 0 : 1, pass: true, site: { field: NARROW_PASS.id, box: NARROW_PASS.box, map: 'mountain-pass', name: NARROW_PASS.name }, config: () => ({ ...base.config(), armies: passArmies((now ?? c).odds) }) };
}

const WORDS: Readonly<Record<number, string>> = { 1: 'The usual army', 1.25: 'A quarter more', 1.5: 'Half more', 2: 'Twice as many' };
/** How many come, on the sandbox's first card. `again` starts the battle anew with what was changed. */
export function offerPass(again: () => void): void {
  if (!now) return;
  const box = $('startOv').querySelector('.box')!, vs = box.querySelector('.vs')!, pick = h('select', { id: 'foePick', 'aria-label': 'Attackers' }, ...ODDS.map(o => h('option', { value: String(o), text: WORDS[o]! })));
  const men = (s: 0 | 1): number => passArmies(now!.odds)[s].units.reduce((n, u) => n + SIM.TYPES[u.t]!.men, 0), hold = now.hold;
  const say = (): void => vs.querySelectorAll('.b0,.b1').forEach((d, k) => { const mine = (k === 0) === hold; d.className = mine ? 'b0' : 'b1'; d.lastChild!.textContent = k ? `${mine ? 'You come' : 'The AI comes'} through it: Chief Brannoc and the clans, ${men(1)} men.` : `${mine ? 'You hold' : 'The AI holds'} the pass: Legate Cassian and the Republic, ${men(0)} men.`; });
  pick.value = String(now.odds);
  pick.addEventListener('change', () => { now = { hold, odds: Number(pick.value) }; history.replaceState(null, '', passSearch(location.search, now) + location.hash); say(); again(); });
  vs.before(h('p', { class: 'where', 'data-sandbox': true }, h('label', { for: 'foePick', text: 'Attackers' }), pick));
  box.querySelector('h1')!.textContent = hold ? 'Hold the narrow pass' : 'Storm the narrow pass'; say();
}
