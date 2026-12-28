// The armies and places as the player sees them (#280, the fog of war; #297, capitals and towns). This is the
// only door between the state, which holds everything, and the page: the map, the tags, the panel, the battle
// card and the debug handle draw a SeenArmy or a SeenPlace and never what the state holds. What he sees is the
// engine's answer (`sight`, `places`), asked again after every order. A rough sighting has no units here at all,
// so nothing can print them.
import { TYPES } from '../../data/units';
import type { Kit, UnitClass } from '../../shared/battle';
import type { CampaignApi, CampaignArmy, CampaignEvent, CampaignState, CampaignUnit, PlaceId, SiegeEngine } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { apart } from '../../ui/names';

export interface SeenUnit {
  readonly id: number; readonly name: string;
  /** "Heavy Infantry". */ readonly kind: string; readonly cls: UnitClass;
  readonly men: number; readonly full: number;
  readonly general: boolean;
  /** Better arms and armor, for whoever can count him (#359). */ readonly kit?: Kit;
  /** One of the four elites. It wears a wreath where others have arms and armor. */ readonly elite?: true;
}
interface Known {
  readonly id: number; readonly faction: FactionCode; readonly name: string; readonly hex: string;
  /** The engine's words for how big it is. Empty when it is only passing and he did not get a proper look. */
  readonly size: string;
  readonly camp?: SeenCamp;
}
export interface RoughArmy extends Known { readonly detail: 'rough'; readonly mine: false }
/** Another faction's army near enough to count. What it has left of its march, and where it is going, stay its own business. */
export interface CountedArmy extends Known { readonly detail: 'full'; readonly mine: false; readonly units: readonly SeenUnit[] }
export interface OwnArmy extends Known { readonly detail: 'full'; readonly mine: true; readonly units: readonly SeenUnit[]; readonly left: number; readonly goal?: string; /** Ordered to hold its ground (#301). */ readonly stand?: true }
export type SeenArmy = RoughArmy | CountedArmy | OwnArmy;
/** Whoever stands on one side of a battle: an army, the garrison of a place, or everybody inside a city together. */
export type Force = Pick<SeenArmy, 'faction' | 'name' | 'size' | 'mine'> & { /** Who they are, when there is more than one of them. */ readonly parts?: readonly Force[] } & ({ readonly detail: 'rough' } | { readonly detail: 'full'; readonly units: readonly SeenUnit[] });

/** Of an army that is camped before a walled city (#373). */
export interface SeenCamp { readonly place: PlaceId; /** What it builds, and the turns until that stands, 0 when it does. Only of an army whose units he can count. */ readonly works?: { readonly builds: SiegeEngine; readonly turns: number } }

/** A capital, or a town he has found. */
export interface SeenPlace {
  readonly id: PlaceId; readonly kind: 'capital' | 'town'; readonly name: string; readonly hex: string; readonly region: string;
  readonly faction: FactionCode; readonly mine: boolean;
  /** It has a wall of stone. Everybody knows that, whoever holds it. */ readonly walled?: true;
  /** What he sees of the garrison: nothing from here, that nobody is inside, a size in words, or every unit. */
  readonly inside: 'unseen' | 'nobody' | 'rough' | 'full';
  /** The engine's words for its size, when he sees that there is one. */
  readonly size: string;
  /** Empty unless he can count them. */
  readonly units: readonly SeenUnit[];
}

const types = TYPES as Readonly<Record<string, { readonly label: string; readonly cls: UnitClass; readonly men: number; readonly elite?: true } | undefined>>;
/** An old save may hold more men than the type has today. The engine cuts them to fit, so they are shown so (#265). */
export const unitsOf = (a: { readonly units: readonly CampaignUnit[] }): SeenUnit[] => { const names = apart(a.units.map(u => u.name)); return a.units.map((u, i) => {
  const t = types[u.t], full = t?.men ?? u.men;
  return { id: u.id, name: names[i]!, kind: t?.label ?? '', cls: t?.cls ?? 'inf', men: Math.min(u.men, full), full, general: t?.cls === 'cap', ...(u.kit && { kit: u.kit }), ...(t?.elite && { elite: true as const }) };
}); };

/** "Captain Serrano" for "army of Captain Serrano" (#321). Anything else, such as "garrison of Hood" or two armies side by side, stays as it is, with "the" before it. */
export function called(name: string): string {
  const [, leader] = /^(?:\S+ )?army of ((?:General|Captain) \S+(?: (?:[IVX]+|\d+))?)$/.exec(name) ?? [];
  return leader ?? `the ${name}`;
}
/** Every army the player sees, by id. */
export function look(api: Pick<CampaignApi, 'sight'>, s: CampaignState): SeenArmy[] {
  const sight = api.sight(s), out: SeenArmy[] = [];
  // Whoever sees an army sees its tents. What stands between them he makes out as near as the units themselves.
  const camp = (a: CampaignArmy, full: boolean): { camp?: SeenCamp } => (a.camp ? { camp: { place: a.camp.place, ...(full && { works: { builds: a.camp.builds, turns: Math.max(0, a.camp.ready - s.turn) } }) } } : {});
  for (const a of s.armies) {
    const see = sight.get(a.id);
    if (!see) continue;
    const known: Known = { id: a.id, faction: a.faction, name: a.name, hex: a.hex, size: see.size, ...camp(a, a.faction === s.player || see.detail === 'full') };
    if (a.faction === s.player) out.push({ ...known, detail: 'full', mine: true, units: unitsOf(a), left: a.left, ...(a.goal && { goal: a.goal }), ...(a.stand && { stand: true }) });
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
    return [id, { id, kind: p.kind, name: p.name, hex: p.hex, region: p.region, faction: p.faction, mine: p.faction === s.player, ...(p.walled && { walled: true as const }), inside, size: g && inside !== 'nobody' ? g.size : '', units }];
  }));
}
/** The generals inside, as far as he can see who is there. */
export const generalsIn = (p: SeenPlace): readonly string[] => p.units.filter(u => u.general).map(u => u.name);
/** Behind the flag with the star over a place (#341): "General Theron is in the city." */
export function insideWords(p: SeenPlace): string { const who = generalsIn(p); return who.length ? `${list(who)} ${who.length > 1 ? 'are' : 'is'} in the ${p.kind === 'capital' ? 'city' : 'town'}.` : ''; }
/** The engine's word for the size of a garrison that is not there. */
const NOBODY = 'nobody';
/** The garrison as one side of a battle. */
export const garrisonAs = (p: SeenPlace): Force => ({ faction: p.faction, name: `garrison of ${p.name}`, size: p.size, mine: p.mine, ...(p.inside === 'full' ? { detail: 'full', units: p.units } : { detail: 'rough' }) });

/** A list in words: "A, B and C". */
const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`);
/** Forces that fight side by side, as one (#301). "The" goes before its name, as before any other. They are counted only when he can count them all. Else it is "a few hundred and a few dozen men". */
export function together(all: readonly Force[]): Force {
  if (all.length < 2) return all[0]!;
  const sizes = all.map(f => f.size).filter(Boolean), { faction, mine } = all[0]!, known = all.flatMap(f => (f.detail === 'full' ? [f.units] : []));
  const both = { faction, mine, name: list(all.map((f, i) => (i ? `the ${f.name}` : f.name))), size: list(sizes.map((t, i) => (i + 1 < sizes.length ? t.replace(/( of)? men$/, '') : t))), parts: all };
  return known.length === all.length ? { ...both, detail: 'full', units: known.flat() } : { ...both, detail: 'rough' };
}
/** The place his army stands in, when its own faction holds it. There no army runs, and it fights behind the gate together with the garrison (#301). */
export const cityOf = (a: SeenArmy, at: SeenPlace | undefined): SeenPlace | undefined => (at && at.hex === a.hex && at.faction === a.faction ? at : undefined);
/** Everybody who fights when a city is attacked, in the engine's order: `first`, the other armies of its faction there by id, and the garrison. */
export const inCity = (first: SeenArmy | undefined, seen: readonly SeenArmy[], p: SeenPlace): Force => together([
  ...(first ? [first] : []), ...seen.filter(a => a.id !== first?.id && a.hex === p.hex && a.faction === p.faction).sort((a, b) => a.id - b.id), ...(p.inside === 'nobody' || p.inside === 'unseen' ? [] : [garrisonAs(p)]),
]);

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
