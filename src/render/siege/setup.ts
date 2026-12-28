// The sandbox's siege (#373): `/battle?siege=ram,roof,trial&side=0` opens one, and the first card changes it.
//   siege  axes (or nothing more), ram, roof, trial (the button that drops a piece of wall)
//   side   0 storms the walls, 1 holds them
import { SIM } from '../../sim';
import type { ArmySpec, Side, SiegeSpec, Wall } from '../../shared/battle';
import { h } from '../../ui/aar/dom';
import { mark } from '../../ui/tip';
import { $ } from '../dom';
import type { BattleSetup } from '../setup';
import { passAsked, passSearch } from '../land/pass';
import { siegeStyles } from './css';

/** The wall of a campaign's city: the numbers of `battleWalls` in src/campaign/battles.ts, which a test compares. The battle page does not load the campaign for them. */
const CORNERS = [[15, 66], [130, 66], [200, 136], [200, 320]] as const;
const EAST = CORNERS.slice(1).map(([x2, z2], i): Wall => ({ x1: CORNERS[i]![0], z1: CORNERS[i]![1], x2, z2 }));
export const CITY_WALLS: readonly Wall[] = [...EAST.map(w => ({ x1: -w.x2, z1: w.z2, x2: -w.x1, z2: w.z1 })).reverse(), ...EAST];
/** A capital's gate. */
export const GATE_STRENGTH = 600;
/** These two stay at home, so that a storm with the ram is about even: with them the garrison won every trial, without them 2 of 6. */
const AWAY = ['Torcbearers', 'Clan Archers II'];

export interface SiegeChoice { readonly side: Side; readonly ram: boolean; readonly roof: boolean; readonly trial: boolean }

export function siegeAsked(search: string): SiegeChoice | null {
  const q = new URLSearchParams(search), v = q.get('siege'); if (v === null || v === 'off' || q.has('pass') || q.has('map') || q.has('field')) return null; // a named ground has no city
  const has = new Set(v.toLowerCase().split(/[\s,+]+/));
  return { side: q.get('side') === '1' ? 1 : 0, ram: has.has('ram'), roof: has.has('roof'), trial: has.has('trial') };
}
/** The address of a choice, with what else stood in it. */
export function siegeSearch(search: string, c: SiegeChoice | null): string {
  const q = new URLSearchParams(search); for (const k of ['siege', 'side', 'field', 'map', 'n', 'big', 'pass', 'foe']) q.delete(k);
  const s = q.toString(); if (!c) return s && `?${s}`;
  const has = [c.ram && 'ram', c.roof && 'roof', c.trial && 'trial'].filter(Boolean).join(',') || 'axes';
  return `?${s && `${s}&`}siege=${has}&side=${c.side}`;
}
export const specOf = (c: SiegeChoice): SiegeSpec => ({ gate: GATE_STRENGTH, ...(c.ram && { ram: true }), ...(c.roof && { roof: true }), ...(c.trial && { trial: true }) });
export function siegeArmies(): readonly [ArmySpec, ArmySpec] { const [a, b] = SIM.ARMIES; return [a!, { ...b!, stand: true, units: b!.units.filter(u => !AWAY.includes(u.n)) }]; }

/** What the first card changes. The next battle is made from it. */
let now: SiegeChoice | null = null;
/** The sandbox's setup as a siege, if the address asks for one. */
export function siegeSetup(base: BattleSetup, search: string): BattleSetup {
  const c = siegeAsked(search); if (!c) return base; now = c;
  return { ...base, me: c.side, config: () => ({ ...base.config(), armies: siegeArmies(), walls: CITY_WALLS, siege: specOf(now ?? c) }) };
}

const HELP = [
  'Storm a city\tYou attack and the clans hold the wall. The gate has to fall, or a piece of the wall.',
  'Hold a city\tYou stand inside and the River Republic attacks.',
  'Ram\tBuilt before the battle. Once it stands there it breaks the gate in about a minute. Axes take about four.',
  'Sappers\tThey dig to a piece of wall and bring it down. It takes nine minutes, and longer when they are heard.',
  'Hold a pass\tA gap in the rock as wide as one unit, with a ledge on each side for archers. The enemy brings more men.',
  'Storm a pass\tYou bring more men, and the enemy holds the gap.',
  'Test hole\tA button that drops any piece of wall at once, to see what a hole is worth.',
].join('\n');
/** The choice of battle on the sandbox's first card. `again` starts the battle anew with what was changed. */
export function offerSiege(again: () => void): void {
  siegeStyles();
  const box = $('startOv').querySelector('.box')!, vs = box.querySelector('.vs')!, go = (c: SiegeChoice | null): void => { location.search = siegeSearch(location.search, c); };
  const kinds = [['', 'Open field'], ['0', 'Storm a city'], ['1', 'Hold a city'], ['hold', 'Hold a pass'], ['storm', 'Storm a pass']] as const, pick = h('select', { id: 'siegePick', 'aria-label': 'Battle' }, ...kinds.map(([v, t]) => h('option', { value: v, text: t })));
  const pass = passAsked(location.search); pick.value = now ? String(now.side) : pass ? pass.hold ? 'hold' : 'storm' : '';
  pick.addEventListener('change', () => { if (pick.value === 'hold' || pick.value === 'storm') { location.search = passSearch(location.search, { odds: 1.5, ...pass, hold: pick.value === 'hold' }); return; } go(pick.value === '' ? null : { ram: true, roof: false, trial: false, ...now, side: pick.value === '1' ? 1 : 0 }); });
  const row = h('p', { class: 'where siegerow', 'data-sandbox': true }, h('label', { for: 'siegePick', text: 'Battle' }), pick);
  if (now) for (const [k, t] of [['ram', 'Ram'], ['roof', 'Sappers'], ['trial', 'Test hole']] as const) {
    const b = h('button', { type: 'button', 'data-siege': k, text: t }), show = (): void => { b.classList.toggle('on', now![k]); b.setAttribute('aria-pressed', String(now![k])); };
    b.addEventListener('click', () => { now = { ...now!, [k]: !now![k] }; show(); history.replaceState(null, '', siegeSearch(location.search, now) + location.hash); again(); }); show(); row.append(b);
  }
  row.append(mark(HELP, 'About a siege')); vs.before(row);
  if (!now) return;
  box.querySelector('h1')!.textContent = now.side === 0 ? 'Storm of the city' : 'Defense of the city';
  vs.querySelectorAll('.b0,.b1').forEach((d, k) => { const mine = k === now!.side; d.className = mine ? 'b0' : 'b1'; d.lastChild!.textContent = `${mine ? 'You' : 'The AI'} ${k ? `hold${mine ? '' : 's'} the wall: Chief Brannoc and his riders, 3 warbands, archers, 2 javelins.` : `storm${mine ? '' : 's'} it: Legate Cassian and his guard, 3 legions, marines, horse, 2 bowmen, 2 javelins.`}`; });
}
