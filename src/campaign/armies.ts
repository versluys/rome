// Small helpers on the state's armies. Nothing here changes a state: each returns a new one.
import { TYPES } from '../data/units';
import type { UnitType } from '../shared/battle';
import type { CampaignArmy, CampaignState } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';

const types: Readonly<Record<string, UnitType>> = TYPES;
export function typeOf(key: string): UnitType {
  const t = types[key];
  if (!t) throw new Error(`There is no unit type called ${key}.`);
  return t;
}
export const isGeneral = (u: { readonly t: string }): boolean => typeOf(u.t).cls === 'cap';

export const armyById = (s: CampaignState, id: number): CampaignArmy | undefined => s.armies.find(a => a.id === id);
export const menOf = (a: CampaignArmy): number => a.units.reduce((n, u) => n + u.men, 0);
/** Until there are treaties, everybody outside a faction is its enemy. */
export const enemies = (a: FactionCode, b: FactionCode): boolean => a !== b;
export const enemyHexes = (s: CampaignState, faction: FactionCode): Set<string> => new Set(s.armies.filter(a => enemies(a.faction, faction)).map(a => a.hex));

export type ArmyChange = { [K in keyof CampaignArmy]?: K extends 'goal' ? string | null : CampaignArmy[K] };
/** The army with some fields changed. A null goal takes the goal out. Units with no men are gone. */
function changed(a: CampaignArmy, c: ArmyChange): CampaignArmy {
  const { goal: g, ...rest } = c, { goal: old, ...base } = a, goal = g === undefined ? old : g;
  const next = { ...base, ...rest, ...(goal && { goal }) };
  return c.units ? { ...next, units: c.units.filter(u => u.men > 0) } : next;
}
/** The state with one army changed. An army with no units left is gone. */
export function withArmy(s: CampaignState, id: number, c: ArmyChange): CampaignState {
  return { ...s, armies: s.armies.map(a => (a.id === id ? changed(a, c) : a)).filter(a => a.units.length > 0) };
}
export const withoutArmy = (s: CampaignState, id: number): CampaignState => ({ ...s, armies: s.armies.filter(a => a.id !== id) });

/** "1 man", "240 men". */
export const men = (n: number): string => (n === 1 ? '1 man' : `${n} men`);
