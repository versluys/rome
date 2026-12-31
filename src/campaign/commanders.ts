// Who leads each army, and what the army is called after them (Eric, #321: "Campaign map armies should be labeled as
// the general or captains name"). Looked at after every order, so a name is right as soon as the leader changes.
import { GENERALS, MORE_CAPTAINS, OFFICERS } from '../data/officers';
import { FACTION_NAMES, HEIR_NAMES, type HeirId, type CampaignArmy, type CampaignState, type CampaignUnit, type SideId, peopleOf } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { aboard, isGeneral } from './armies';
import type { Land } from './land';
import { holderOf } from './places';
import { GENERAL_NAME, SCOUTS_NAME } from './rules';

const CAPTAINS = Object.fromEntries(Object.entries(OFFICERS).map(([f, list]) => [f, [...list.map(n => n.replace(/^\S+ /, '')), ...MORE_CAPTAINS[f as FactionCode]].map(n => `Captain ${n}`)])) as Record<FactionCode, string[]>;
const ROMAN = ['', '', ' II', ' III', ' IV', ' V', ' VI', ' VII', ' VIII', ' IX', ' X'];
/** The name at place `i` of a list that starts over when it is used up: then "Captain Valerio II". No two places have the same one. */
const nth = (list: readonly string[], i: number): string => { const n = Math.floor(i / list.length) + 1; return `${list[i % list.length]!}${ROMAN[n] ?? ` ${n}`}`; };

type Led = Pick<CampaignArmy, 'id' | 'faction' | 'units' | 'captain'>;
/** Who leads: the general, or the captain of an army without one (Eric, Dec 24). An army that has not been given one yet, such as a garrison, takes a name by its number. */
export const leaderOf = (a: Led): string => a.units.find(isGeneral)?.name ?? a.captain ?? nth(CAPTAINS[peopleOf(a.faction)], a.id % CAPTAINS[peopleOf(a.faction)].length);
/** The officers of an army for a battle: its captain first when it has no general, then the others in their order. */
export function officersOf(a: Led): readonly string[] {
  const all = OFFICERS[peopleOf(a.faction)];
  if (a.units.some(isGeneral)) return all;
  const captain = leaderOf(a), n = CAPTAINS[peopleOf(a.faction)].indexOf(captain);
  return [captain, ...all.filter((_, i) => i !== n)];
}
/** The heir who leads this side in person: in the civil war each of the three, and in any other campaign the one the player picked. */
export const heirOf = (s: Pick<CampaignState, 'player' | 'heir'>, f: SideId): HeirId | undefined => (Object.hasOwn(HEIR_NAMES, f) ? (f as HeirId) : f === s.player ? s.heir : undefined);
export const heirName = (h: HeirId): string => `${GENERAL_NAME} ${HEIR_NAMES[h]}`;
/** This unit is the heir with the guard (#427). A save from before has none. */
export const isHeirself = (s: Pick<CampaignState, 'player' | 'heir'>, f: SideId, u: CampaignUnit): boolean => { const h = heirOf(s, f); return !!h && isGeneral(u) && u.name === heirName(h); };
/** "army of Captain Serrano", and for another faction's "Tallas army of General Theron", so the news says whose it is. An heir's own needs no more than the name. "The" goes before it. */
const nameOf = (s: CampaignState, a: CampaignArmy): string => `${a.faction === s.player || a.units.some(u => isHeirself(s, a.faction, u) && u.name === leaderOf(a)) ? '' : `${FACTION_NAMES[a.faction]} `}army of ${leaderOf(a)}`;

/**
 * Every army without a general has a captain of its own, one that a general has joined has none, and every army has
 * the name of whoever leads it. A state where all of that holds comes back as it is.
 */
export function led(s: CampaignState): CampaignState {
  const used = new Set([...s.armies, ...aboard(s)].map(a => a.captain).filter(Boolean));
  const tried: Partial<Record<SideId, number>> = {}; // where to go on looking for a free name
  let changed = false;
  const lead = (a: CampaignArmy): CampaignArmy => {
    const general = a.units.some(isGeneral);
    let next = a;
    if (general && a.captain) { const { captain: _, ...rest } = a; next = rest; }
    if (!general && !a.captain) {
      let i = tried[a.faction] ?? 0;
      while (used.has(nth(CAPTAINS[peopleOf(a.faction)], i))) i++;
      tried[a.faction] = i + 1;
      const captain = nth(CAPTAINS[peopleOf(a.faction)], i);
      used.add(captain);
      next = { ...a, captain };
    }
    const name = a.name.endsWith(SCOUTS_NAME) ? a.name : nameOf(s, next); // the scouts of an old save are known by their name (stewards.ts)
    if (name !== next.name) next = { ...next, name };
    changed ||= next !== a;
    return next;
  };
  const armies = s.armies.map(lead), fleets = s.fleets?.map(f => { const army = f.army && lead(f.army); return army === f.army ? f : { ...f, army: army! }; });
  return changed ? { ...s, armies, ...(fleets && { fleets }) } : s;
}

/** The next general of a faction: the name, and the state that knows it is taken. */
export function nextGeneral(s: CampaignState, side: SideId): { name: string; state: CampaignState } {
  const f = peopleOf(side), n = s.namedGenerals?.[f] ?? 0; // counted by people, so two sides of one people have no general of the same name
  return { name: `${GENERAL_NAME} ${nth(GENERALS[f], n)}`, state: { ...s, namedGenerals: { ...s.namedGenerals, [f]: n + 1 } } };
}
/** Generals without a name, as in a new campaign or a save from before #321, take the next of their faction: first those in the field, then those at sea and in the places. */
export function named(l: Land, given: CampaignState): CampaignState {
  const nameless = (u: CampaignUnit): boolean => u.name === GENERAL_NAME && isGeneral(u);
  let s = given;
  const call = (f: SideId, us: readonly CampaignUnit[]): readonly CampaignUnit[] => (us.some(nameless) ? us.map(u => {
    if (!nameless(u)) return u;
    const { name, state } = nextGeneral(s, f);
    s = state;
    return { ...u, name };
  }) : us);
  const armies = given.armies.map(a => { const units = call(a.faction, a.units); return units === a.units ? a : { ...a, units }; });
  const fleets = given.fleets?.map(f => { const units = f.army && call(f.faction, f.army.units); return units === f.army?.units ? f : { ...f, army: { ...f.army!, units: units! } }; });
  const garrisons = given.garrisons && Object.fromEntries(Object.entries(given.garrisons).map(([id, us]) => { const p = l.placeById.get(id); return [id, p ? call(holderOf(given, p), us) : us]; }));
  return s === given ? given : { ...s, armies, ...(fleets && { fleets }), ...(garrisons && { garrisons }) };
}
