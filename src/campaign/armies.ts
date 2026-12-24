// Small helpers on the state's armies. Nothing here changes a state: each returns a new one.
import { OFFICERS } from '../data/officers';
import { TYPES } from '../data/units';
import type { UnitCost, UnitType } from '../shared/battle';
import { FACTION_NAMES, seasonOf, type CampaignArmy, type CampaignState, type CampaignUnit } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { March } from '../shared/march';
import { FAR_BIGGER } from './rules';

const types: Readonly<Record<string, UnitType>> = TYPES;
export function typeOf(key: string): UnitType {
  const t = types[key];
  if (!t) throw new Error(`There is no unit type called ${key}.`);
  return t;
}
const FREE: UnitCost = { coin: 0, grain: 0, manpower: 0 };
/** What a unit of the type costs at full strength. A type without a price, which no faction fields, costs nothing. */
export const costOf = (key: string): UnitCost => typeOf(key).cost ?? FREE;
export const isGeneral = (u: { readonly t: string }): boolean => typeOf(u.t).cls === 'cap';

const CAPTAINS = Object.fromEntries(Object.entries(OFFICERS).map(([f, list]) => [f, list.map(n => n.replace(/^\S+/, 'Captain'))])) as Record<FactionCode, string[]>;
/** Armies at sea. They are in no hex of the land, so they are not in `armies`. */
export const aboard = (s: Pick<CampaignState, 'fleets'>): CampaignArmy[] => (s.fleets ?? []).flatMap(f => f.army ?? []);
type Led = Pick<CampaignArmy, 'id' | 'faction' | 'units' | 'captain'>;
/** Who leads: the general, or the captain of an army without one (Eric, Dec 24). An army that has not been given one yet, such as a garrison, takes a name by its number. */
export const leaderOf = (a: Led): string => a.units.find(isGeneral)?.name ?? a.captain ?? CAPTAINS[a.faction][a.id % CAPTAINS[a.faction].length]!;
/** The officers of an army for a battle: its captain first when it has no general, then the others in their order. */
export function officersOf(a: Led): readonly string[] {
  const all = OFFICERS[a.faction];
  if (a.units.some(isGeneral)) return all;
  const captain = leaderOf(a), n = CAPTAINS[a.faction].indexOf(captain);
  return [captain, ...all.filter((_, i) => i !== n)];
}
/** Every army without a general has a captain of its own, and one that a general has joined has none. */
export function captained(s: CampaignState): CampaignState {
  let changedAny = false;
  const used = new Set([...s.armies, ...aboard(s)].map(a => a.captain).filter(Boolean));
  const armies = s.armies.map(a => {
    const general = a.units.some(isGeneral);
    if (general === !a.captain) return a;
    changedAny = true;
    if (general) { const { captain: _, ...rest } = a; return rest; }
    const captain = CAPTAINS[a.faction].find(n => !used.has(n)) ?? leaderOf(a);
    used.add(captain);
    return { ...a, captain };
  });
  return changedAny ? { ...s, armies } : s;
}

export const armyById = (s: CampaignState, id: number): CampaignArmy | undefined => s.armies.find(a => a.id === id);
export const whoMarches = (s: CampaignState, a: CampaignArmy): March => ({ season: seasonOf(s.turn), faction: a.faction });
export const menOf = (a: { readonly units: readonly CampaignUnit[] }): number => a.units.reduce((n, u) => n + u.men, 0);
/** So much bigger that there is no battle between them: the smaller one may not attack, and flees when attacked. */
export const farMore = (men: number, than: number): boolean => men >= FAR_BIGGER * than;
export const farBigger = (a: CampaignArmy, b: CampaignArmy): boolean => farMore(menOf(a), menOf(b));
/** Of several armies in one hex the largest comes out to fight, the oldest of equals. They must be in the order of the state. */
export const strongest = (all: readonly CampaignArmy[]): CampaignArmy | undefined => all.reduce<CampaignArmy | undefined>((x, y) => (x && menOf(y) <= menOf(x) ? x : y), undefined);
/** Until there are treaties, everybody outside a faction is its enemy. */
export const enemies = (a: FactionCode, b: FactionCode): boolean => a !== b;

export type ArmyChange = { [K in keyof CampaignArmy]?: K extends 'goal' ? string | null : K extends 'joins' ? number | null : CampaignArmy[K] };
/**
 * The army with some fields changed. A null goal takes the goal out. Units with no men are gone. An army that
 * leaves its hex, whether it marches or runs, makes a stand no longer (#301): this is the only place that says so.
 */
function changed(a: CampaignArmy, c: ArmyChange): CampaignArmy {
  const { goal: g, stand: st, joins: j, ...rest } = c, { goal: old, stand: was, joins: to, ...base } = a, joins = j === undefined ? to : j, goal = g === undefined ? old : g, stand = st ?? (was && (c.hex ?? a.hex) === a.hex);
  const next = { ...base, ...rest, ...(goal && { goal }), ...(stand && { stand }), ...(typeof joins === 'number' && { joins }) };
  return c.units ? { ...next, units: c.units.filter(u => u.men > 0) } : next;
}
/** The state with one army changed. An army with no units left is gone. */
export function withArmy(s: CampaignState, id: number, c: ArmyChange): CampaignState {
  return { ...s, armies: s.armies.map(a => (a.id === id ? changed(a, c) : a)).filter(a => a.units.length > 0) };
}
export const withoutArmy = (s: CampaignState, id: number): CampaignState => ({ ...s, armies: s.armies.filter(a => a.id !== id) });

/** "1 man", "240 men". */
export const men = (n: number): string => (n === 1 ? '1 man' : `${n} men`);

/** Units that go into a place in this turn. They cannot march out again before the next. */
export const goneIn = (units: readonly CampaignUnit[], turn: number): CampaignUnit[] => units.map(u => ({ ...u, since: turn }));

/** Generals first, the others in the order they were in. */
export const inOrder = (units: readonly CampaignUnit[]): CampaignUnit[] => [...units.filter(isGeneral), ...units.filter(u => !isGeneral(u))];
const ORDINALS = ['', 'Second ', 'Third ', 'Fourth ', 'Fifth ', 'Sixth ', 'Seventh ', 'Eighth ', 'Ninth ', 'Tenth '];
/** "Talassa army", "Second Talassa army": the first name none of the faction's armies has now. */
export function freshName(s: Pick<CampaignState, 'armies' | 'fleets'>, f: FactionCode): string {
  const used = new Set([...s.armies, ...aboard(s)].map(a => a.name)), name = (i: number): string => (i < ORDINALS.length ? `${ORDINALS[i]!}${FACTION_NAMES[f]} army` : `${FACTION_NAMES[f]} army no. ${i + 1}`);
  let i = 0;
  while (used.has(name(i))) i++;
  return name(i);
}

/**
 * An old save may hold units with more men than their type allows today, after a rebalance. The battle cuts
 * them to fit, so the campaign does the same. Every other state comes back as it is.
 */
export function fitMen(s: CampaignState): CampaignState {
  const over = (u: CampaignUnit) => u.men > typeOf(u.t).men, fit = (us: readonly CampaignUnit[]) => (us.some(over) ? us.map(u => (over(u) ? { ...u, men: typeOf(u.t).men } : u)) : us), inside = Object.entries(s.garrisons ?? {});
  if (![...s.armies, ...aboard(s)].some(a => a.units.some(over)) && !inside.some(([, us]) => us.some(over))) return s;
  return { ...s, armies: s.armies.map(a => ({ ...a, units: fit(a.units) })), ...(s.fleets && { fleets: s.fleets.map(f => (f.army ? { ...f, army: { ...f.army, units: fit(f.army.units) } } : f)) }), ...(s.garrisons && { garrisons: Object.fromEntries(inside.map(([id, us]) => [id, fit(us)])) }) };
}
