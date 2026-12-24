// Capitals and towns: who holds them, who is inside, and what happens when one is taken.
import { FACTION_NAMES, type CampaignArmy, type CampaignState, type CampaignUnit, type PlaceId, type PlaceView } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { fallen } from './economy';
import { ground } from './ground';
import type { Land, Place } from './land';
import type { News } from './news';
import { eyes, sizeOf } from './sight';

const list = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]!}`);

export const holderOf = (s: CampaignState, p: Place): FactionCode => (p.kind === 'capital' ? s.regions[p.key] : s.towns[p.key]) ?? p.home;
export const garrisonOf = (s: CampaignState, id: PlaceId): readonly CampaignUnit[] => s.garrisons?.[id] ?? [];
/** The state with other men inside a place. A place with nobody in it is not in the list. */
export function withGarrison(s: CampaignState, id: PlaceId, units: readonly CampaignUnit[]): CampaignState {
  const { [id]: _, ...rest } = s.garrisons ?? {}, inside = units.filter(u => u.men > 0);
  return { ...s, garrisons: inside.length ? { ...rest, [id]: inside } : rest };
}
/** The garrison as if it were an army, to fight and to be told of as one. It is none: its id is 0. */
export const asArmy = (s: CampaignState, p: Place): CampaignArmy => ({ id: 0, faction: holderOf(s, p), name: `garrison of ${p.name}`, hex: p.hex, left: 0, units: garrisonOf(s, p.id) });

/** The capital or town an army stands in, when its own faction holds it. There it never runs before a battle, and fights behind the gate (#301). */
export const cityOf = (l: Land, s: CampaignState, a: CampaignArmy): Place | undefined => { const p = l.placeAt.get(a.hex); return p && holderOf(s, p) === a.faction ? p : undefined; };
/** An army that does not run from one far bigger: it is in its own city, or was ordered to make a stand. */
export const holdsOut = (l: Land, s: CampaignState, a: CampaignArmy): boolean => !!a.stand || !!cityOf(l, s, a);
/**
 * Everybody who fights when this army is attacked, itself first. In a city of its own faction those are the
 * faction's other armies there, by id, and then the garrison (Eric, Dec 23, #301). In the open it is alone.
 */
export function sideOf(l: Land, s: CampaignState, a: CampaignArmy): readonly CampaignArmy[] {
  const p = a.id ? cityOf(l, s, a) : undefined;
  return p ? [a, ...s.armies.filter(x => x.id !== a.id && x.hex === a.hex && x.faction === a.faction), ...(garrisonOf(s, p.id).length ? [asArmy(s, p)] : [])] : [a];
}
/** A side as if it were one army, to count it, to name it and to fight. "The" goes before its name. */
export const asOne = (side: readonly CampaignArmy[]): CampaignArmy => (side.length === 1 ? side[0]! : { ...side[0]!, name: list(side.map((x, i) => (i ? `the ${x.name}` : x.name))), units: side.flatMap(x => x.units) });

/** A garrison fights on this side. It is named after its place, so nobody has to say where. */
export const garrisoned = (side: readonly CampaignArmy[]): boolean => side.some(x => !x.id);

/** Two factions that fight each other. Until a battle can be settled without the player, only he and another do. */
export const atWar = (s: CampaignState, a: FactionCode, b: FactionCode): boolean => a !== b && (a === s.player || b === s.player);
/** Whether a faction's army may take a place. The others only take back what the player has taken from them. */
export const mayTake = (s: CampaignState, by: FactionCode, p: Place): boolean => { const now = holderOf(s, p); return now !== by && (by === s.player || (p.home === by && now === s.player)); };

/**
 * A place with nobody inside changes hands. A capital takes its region with it, and every town there except one
 * with a garrison, or with an army of its holder standing in it.
 */
export function take(l: Land, s: CampaignState, p: Place, a: CampaignArmy, news: News): CampaignState {
  const by = a.faction, who = FACTION_NAMES[by];
  const tell = (next: CampaignState, text: string): CampaignState => {
    news.look(next);
    // Who holds what is common knowledge. Which army did it is not.
    news.add({ kind: 'taken', hex: p.hex, place: p.id, ...((by === s.player || eyes(l, s)(p.hex)) && { army: a.id }), text });
    return next;
  };
  if (p.kind === 'town') { const next = fallen(s, { ...s, towns: { ...s.towns, [p.key]: by } }, l); news.now = next; return tell(next, `${who} takes ${news.place(p.hex)}.`); }
  const others = l.places.filter(t => t.kind === 'town' && t.region === p.region && holderOf(s, t) !== by);
  const holds = (t: Place): boolean => garrisonOf(s, t.id).length > 0 || s.armies.some(x => x.hex === t.hex && x.faction === holderOf(s, t)), fall = others.filter(t => !holds(t)), stay = others.filter(holds);
  const next = fallen(s, { ...s, regions: { ...s.regions, [p.key]: by }, towns: { ...s.towns, ...Object.fromEntries(fall.map(t => [t.key, by])) } }, l, p.region);
  news.now = next;
  const named = (ts: readonly Place[]) => list(ts.filter(t => news.knows(t.hex)).map(t => t.name)), fell = named(fall), out = named(stay);
  return tell(next, `${who} takes ${p.name}, and the region with it.${fell && ` ${fell} ${fall.length > 1 ? 'fall' : 'falls'} too.`}${out && ` ${out} ${stay.length > 1 ? 'hold' : 'holds'} out.`}`);
}

/** Every capital, and every town the player has found, as he knows it. */
export function places(l: Land, s: CampaignState): Map<PlaceId, PlaceView> {
  const { known } = ground(l, s), see = eyes(l, s), out = new Map<PlaceId, PlaceView>();
  for (const p of l.places) {
    if (p.kind === 'town' && !known.has(p.hex)) continue;
    const faction = holderOf(s, p), units = garrisonOf(s, p.id), detail = faction === s.player || s.battle?.place === p.id ? 'full' : see(p.hex);
    out.set(p.id, {
      id: p.id, kind: p.kind, name: p.name, hex: p.hex, region: p.region, faction,
      ...(detail && { garrison: { detail, size: units.length ? sizeOf({ units }) : 'nobody', ...(detail === 'full' && { units }) } }),
    });
  }
  return out;
}
