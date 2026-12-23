// The armies as the player sees them (#280, the fog of war). This is the only door between the state,
// which holds everything, and the page: the map, the tags, the panel, the battle card and the debug
// handle draw a SeenArmy and never an army of the state. What he sees is the engine's answer (`sight`),
// asked again after every order. A rough sighting has no units here at all, so nothing can print them.
import { TYPES } from '../../data/units';
import type { UnitClass } from '../../shared/battle';
import { FACTIONS, type CampaignApi, type CampaignArmy, type CampaignEvent, type CampaignState } from '../../shared/campaign';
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

const types = TYPES as Readonly<Record<string, { readonly label: string; readonly cls: UnitClass; readonly men: number } | undefined>>;
/** An old save may hold more men than the type has today. The engine cuts them to fit, so they are shown so (#265). */
const unitsOf = (a: CampaignArmy): SeenUnit[] => a.units.map(u => {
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

/** What he knows of an army seen only in passing. */
const passing = (a: Known): RoughArmy => ({ id: a.id, faction: a.faction, name: a.name, hex: a.hex, size: a.size, detail: 'rough', mine: false });

/** The army an event tells of, where the event begins. Only a sighting, a march or a flight says where an army stands. */
export function toldOf(e: CampaignEvent, after: CampaignState, seen: readonly SeenArmy[]): SeenArmy | null {
  const hex = e.path?.[0] ?? e.hex;
  if (e.army === undefined || !hex || !(e.kind === 'spotted' || e.kind === 'marched' || e.kind === 'slipped')) return null;
  const now = seen.find(a => a.id === e.army);
  if (now) return now.mine ? { ...now, hex } : { ...passing(now), hex };
  // Out of sight again by now. The event has just named it, so its banner and its faction are no secret.
  const a = after.armies.find(x => x.id === e.army);
  return a ? { ...passing({ ...a, size: '' }), hex } : null;
}

export const menOf = (a: { readonly units: readonly { readonly men: number }[] }): number => a.units.reduce((n, u) => n + u.men, 0);
export const count = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** "356 men", or the words of a rough sighting. */
export const strengthOf = (a: SeenArmy): string => (a.detail === 'full' ? count(menOf(a), 'man', 'men') : a.size || 'an army');

/**
 * Which of these hexes he can see: an army standing there would not be hidden from him. The contract has no
 * question for a hex, only for armies, so this asks about a made-up army in each one, in a single call. No
 * distance and no rule is known here.
 */
export function hexesInSight(api: Pick<CampaignApi, 'sight'>, s: CampaignState, hexes: readonly string[]): Set<string> {
  const { battle: _, ...rest } = s, faction = FACTIONS.find(f => f !== s.player)!;
  const scouts = hexes.map((hex, i): CampaignArmy => ({ id: -1 - i, faction, name: '', hex, left: 0, units: [] }));
  const sight = api.sight({ ...rest, armies: [...s.armies.filter(a => a.faction === s.player), ...scouts] });
  return new Set(scouts.filter(a => sight.has(a.id)).map(a => a.hex));
}
