// Small helpers on the state's armies. Nothing here changes a state: each returns a new one.
import { TYPES } from '../data/units';
import type { Kit, UnitCost, UnitType } from '../shared/battle';
import { seasonOf, type CampaignArmy, type CampaignState, type CampaignUnit } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { March } from '../shared/march';
import { FAR_BIGGER, KIT_PLATED, KIT_WORTH } from './rules';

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

/** Armies at sea. They are in no hex of the land, so they are not in `armies`. */
export const aboard = (s: Pick<CampaignState, 'fleets'>): CampaignArmy[] => (s.fleets ?? []).flatMap(f => f.army ?? []);
export const armyById = (s: CampaignState, id: number): CampaignArmy | undefined => s.armies.find(a => a.id === id);
export const whoMarches = (s: CampaignState, a: CampaignArmy): March => ({ season: seasonOf(s.turn), faction: a.faction });
export const menOf = (a: { readonly units: readonly CampaignUnit[] }): number => a.units.reduce((n, u) => n + u.men, 0);
/** What men of a type are worth with what a forge gave them, for 100 without (#359). Everybody who compares armies asks this. */
export function kitPercent({ t, kit }: { readonly t: string; readonly kit?: Kit }): number {
  if (!kit) return 100;
  const is = typeOf(t).arm >= KIT_PLATED ? KIT_WORTH.plated : KIT_WORTH.plain;
  return kit.arms ? (kit.armor ? is.both : is.arms) : kit.armor ? is.armor : 100;
}
/** The men of an army, each counted by his arms and armor, in hundredths of a man without. */
export const weightOf = (a: { readonly units: readonly CampaignUnit[] }): number => a.units.reduce((n, u) => n + u.men * kitPercent(u), 0);
/** So much bigger that there is no battle between them: the smaller one may not attack, and flees when attacked. */
export const farMore = (men: number, than: number): boolean => men >= FAR_BIGGER * than;
export const farBigger = (a: CampaignArmy, b: CampaignArmy): boolean => farMore(weightOf(a), weightOf(b));
/** Of several armies in one hex the largest comes out to fight, arms and armor counted, the oldest of equals. They must be in the order of the state. */
export const strongest = (all: readonly CampaignArmy[]): CampaignArmy | undefined => all.reduce<CampaignArmy | undefined>((x, y) => (x && weightOf(y) <= weightOf(x) ? x : y), undefined);
/** Until there are treaties, everybody outside a faction is its enemy. */
export const enemies = (a: FactionCode, b: FactionCode): boolean => a !== b;

export type ArmyChange = { [K in keyof CampaignArmy]?: K extends 'goal' ? string | null : K extends 'joins' | 'boards' ? number | null : K extends 'camp' ? CampaignArmy['camp'] | null : CampaignArmy[K] };
/**
 * The army with some fields changed. A null goal takes the goal out. Units with no men are gone. An army that
 * leaves its hex, whether it marches or runs, makes a stand no longer (#301), and leaves behind what it has built
 * before a city (#373): this is the only place that says so.
 * Whatever says whom it joins, or that it joins nobody, also ends its way aboard a fleet.
 */
function changed(a: CampaignArmy, c: ArmyChange): CampaignArmy {
  const { goal: g, stand: st, joins: j, boards: b, camp: k, ...rest } = c, { goal: old, stand: was, joins: to, boards: on, camp: had, ...base } = a, stays = (c.hex ?? a.hex) === a.hex, camp = k === undefined ? (stays ? had : null) : k, joins = j === undefined ? to : j, boards = b !== undefined ? b : j === undefined ? on : null, goal = g === undefined ? old : g, stand = st ?? (was && stays);
  const next = { ...base, ...rest, ...(goal && { goal }), ...(stand && { stand }), ...(typeof joins === 'number' && { joins }), ...(typeof boards === 'number' && { boards }), ...(camp && { camp }) };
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

/**
 * An old save may hold units with more men than their type allows today, after a rebalance. The battle cuts
 * them to fit, so the campaign does the same. Every other state comes back as it is.
 */
export function fitMen(s: CampaignState): CampaignState {
  const over = (u: CampaignUnit) => u.men > typeOf(u.t).men, fit = (us: readonly CampaignUnit[]) => (us.some(over) ? us.map(u => (over(u) ? { ...u, men: typeOf(u.t).men } : u)) : us), inside = Object.entries(s.garrisons ?? {});
  if (![...s.armies, ...aboard(s)].some(a => a.units.some(over)) && !inside.some(([, us]) => us.some(over))) return s;
  return { ...s, armies: s.armies.map(a => ({ ...a, units: fit(a.units) })), ...(s.fleets && { fleets: s.fleets.map(f => (f.army ? { ...f, army: { ...f.army, units: fit(f.army.units) } } : f)) }), ...(s.garrisons && { garrisons: Object.fromEntries(inside.map(([id, us]) => [id, fit(us)])) }) };
}
