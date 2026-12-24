// The armies and places as the player sees them (#280, the fog of war; #297, capitals and towns). This is the
// only door between the state, which holds everything, and the page: the map, the tags, the panel, the battle
// card and the debug handle draw a SeenArmy or a SeenPlace and never what the state holds. What he sees is the
// engine's answer (`sight`, `places`), asked again after every order. A rough sighting has no units here at all,
// so nothing can print them.
import { TYPES } from '../../data/units';
import type { UnitClass } from '../../shared/battle';
import type { CampaignApi, CampaignArmy, CampaignEvent, CampaignState, CampaignUnit, PlaceId } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';

export interface SeenUnit {
  readonly id: number; readonly name: string;
  /** "Heavy Infantry". */ readonly kind: string; readonly cls: UnitClass;
  readonly men: number; readonly full: number;
  readonly general: boolean;
}
interface Known {
  readonly id: number; readonly faction: FactionCode; readonly name: string; readonly hex: string;
  /** The engine's words for how big it is. Empty when it is only passing and he did not get a proper look. */
  readonly size: string;
}
export interface RoughArmy extends Known { readonly detail: 'rough'; readonly mine: false }
/** Another faction's army near enough to count. What it has left of its march, and where it is going, stay its own business. */
export interface CountedArmy extends Known { readonly detail: 'full'; readonly mine: false; readonly units: readonly SeenUnit[] }
export interface OwnArmy extends Known { readonly detail: 'full'; readonly mine: true; readonly units: readonly SeenUnit[]; readonly left: number; readonly goal?: string }
export type SeenArmy = RoughArmy | CountedArmy | OwnArmy;
/** Whoever stands on one side of a battle: an army, or the garrison of a place. */
export type Force = Pick<SeenArmy, 'faction' | 'name' | 'size' | 'mine'> & ({ readonly detail: 'rough' } | { readonly detail: 'full'; readonly units: readonly SeenUnit[] });

/** A capital, or a town he has found. */
export interface SeenPlace {
  readonly id: PlaceId; readonly kind: 'capital' | 'town'; readonly name: string; readonly hex: string; readonly region: string;
  readonly faction: FactionCode; readonly mine: boolean;
  /** What he sees of the garrison: nothing from here, that nobody is inside, a size in words, or every unit. */
  readonly inside: 'unseen' | 'nobody' | 'rough' | 'full';
  /** The engine's words for its size, when he sees that there is one. */
  readonly size: string;
  /** Empty unless he can count them. */
  readonly units: readonly SeenUnit[];
}

const types = TYPES as Readonly<Record<string, { readonly label: string; readonly cls: UnitClass; readonly men: number } | undefined>>;
/** An old save may hold more men than the type has today. The engine cuts them to fit, so they are shown so (#265). */
const unitsOf = (a: { readonly units: readonly CampaignUnit[] }): SeenUnit[] => a.units.map(u => {
  const t = types[u.t], full = t?.men ?? u.men;
  return { id: u.id, name: u.name, kind: t?.label ?? '', cls: t?.cls ?? 'inf', men: Math.min(u.men, full), full, general: t?.cls === 'cap' };
});

/** Every army the player sees, by id. */
export function look(api: Pick<CampaignApi, 'sight'>, s: CampaignState): SeenArmy[] {
  const sight = api.sight(s), out: SeenArmy[] = [];
  for (const a of s.armies) {
    const see = sight.get(a.id);
    if (!see) continue;
    const known: Known = { id: a.id, faction: a.faction, name: a.name, hex: a.hex, size: see.size };
    if (a.faction === s.player) out.push({ ...known, detail: 'full', mine: true, units: unitsOf(a), left: a.left, ...(a.goal && { goal: a.goal }) });
    else if (see.detail === 'full') out.push({ ...known, detail: 'full', mine: false, units: unitsOf(a) });
    else out.push({ ...known, detail: 'rough', mine: false });
  }
  return out;
}

/** Every place he knows of, by id, as he knows it. */
export function lookPlaces(api: Pick<CampaignApi, 'places'>, s: CampaignState): Map<PlaceId, SeenPlace> {
  return new Map([...api.places(s)].map(([id, p]) => {
    const g = p.garrison, units = g?.detail === 'full' ? unitsOf({ units: g.units ?? [] }) : [];
    // An empty place is empty at both details, and the contract's words for it are "nobody".
    const inside = !g ? 'unseen' : g.size === NOBODY || (g.detail === 'full' && !units.length) ? 'nobody' : g.detail;
    return [id, { id, kind: p.kind, name: p.name, hex: p.hex, region: p.region, faction: p.faction, mine: p.faction === s.player, inside, size: g && inside !== 'nobody' ? g.size : '', units }];
  }));
}
/** The engine's word for the size of a garrison that is not there. */
const NOBODY = 'nobody';
/** The garrison as one side of a battle. */
export const garrisonAs = (p: SeenPlace): Force => ({ faction: p.faction, name: `garrison of ${p.name}`, size: p.size, mine: p.mine, ...(p.inside === 'full' ? { detail: 'full', units: p.units } : { detail: 'rough' }) });

/** What he knows of an army seen only in passing. */
const passing = (a: Known): RoughArmy => ({ id: a.id, faction: a.faction, name: a.name, hex: a.hex, size: a.size, detail: 'rough', mine: false });

/**
 * The army an event tells of, where the event begins. Only a sighting, a march or a flight says where an army stands.
 * `before`: the armies on the map. `was`: the state before the order, for one that is part of a garrison by now.
 */
export function toldOf(e: CampaignEvent, after: CampaignState, seen: readonly SeenArmy[], before: readonly SeenArmy[] = [], was?: CampaignState): SeenArmy | null {
  const hex = e.path?.[0] ?? e.hex;
  if (e.army === undefined || !hex || !(e.kind === 'spotted' || e.kind === 'marched' || e.kind === 'slipped' || e.kind === 'sheltered')) return null;
  const now = seen.find(a => a.id === e.army) ?? before.find(a => a.id === e.army);
  if (now) return now.mine ? { ...now, hex } : { ...passing(now), hex };
  // Out of sight again by now, or gone. The event has just named it, so its banner and its faction are no secret.
  const a = after.armies.find(x => x.id === e.army) ?? was?.armies.find(x => x.id === e.army);
  return a ? { ...passing({ ...a, size: '' }), hex } : null;
}

export const menOf = (a: { readonly units: readonly { readonly men: number }[] }): number => a.units.reduce((n, u) => n + u.men, 0);
export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** "356 men", or the words of a rough sighting. */
export const strengthOf = (a: Force): string => (a.detail === 'full' ? count(menOf(a), 'man', 'men') : a.size || 'an army');
