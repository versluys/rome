// Capitals and towns: who holds them, who is inside, and what happens when one is taken.
import { FACTION_NAMES, type CampaignArmy, type CampaignState, type CampaignUnit, type PlaceId, type PlaceView, type SideId } from '../shared/campaign';
import { tellSack, walled } from './built';
import { spoils } from './metal';
import { fallen } from './economy';
import { ground } from './ground';
import type { Land, Place } from './land';
import { list, type News } from './news';
import { trades } from './partners';
import { atPeace, declare } from './peace';
import { eyes, sharers, sizeOf } from './sight';
import { startedWith } from './sides';
import { COUNCIL } from './story';

export const holderOf = (s: CampaignState, p: Place): SideId => (p.kind === 'capital' ? s.regions[p.key] : s.towns[p.key]) ?? startedWith(s, p);
/** One of the player's own places, or why it is not. */
export const ownPlace = (l: Land, s: CampaignState, id: PlaceId, news: News): Place | string => { const p = l.placeById.get(id); return !p || (p.kind === 'town' && !news.knew(p.hex)) ? 'There is no such place.' : holderOf(s, p) === s.player ? p : `${p.name} is not yours.`; };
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

/** The player against another faction. */
export const withPlayer = (s: CampaignState, a: SideId, b: SideId): boolean => a !== b && (a === s.player || b === s.player);
/** The player at war with another faction. Only then do fleets fight and do armies take caravans: two others leave each other's ships and metal alone. */
export const fights = (s: CampaignState, a: SideId, b: SideId): boolean => withPlayer(s, a, b) && !atPeace(s, a, b);
/** Two factions the player does not run, one of which has its metal from the other. They never go to war, or the tin road would die of it (#326). */
export const allies = (l: Land, s: CampaignState, a: SideId, b: SideId): boolean => a !== b && !withPlayer(s, a, b) && s.out?.[a] === undefined && s.out?.[b] === undefined && trades(l, s, a, b);
/** Two factions that do not fight: such partners, and all who are at peace or have a truce (#378). */
export const friends = (l: Land, s: CampaignState, a: SideId, b: SideId): boolean => atPeace(s, a, b) || allies(l, s, a, b);
/**
 * Whether a faction's army takes a place it walks into. The player takes every one. The others take what was theirs from
 * the start, and else only the one they set out for (`aim`), so nobody loses a town to an army that was passing.
 */
export const mayTake = (l: Land, s: CampaignState, by: SideId, p: Place, aim?: string): boolean => { const now = holderOf(s, p); return now !== by && !friends(l, s, by, now) && (by === s.player || startedWith(s, p) === by || p.hex === aim); };

/**
 * A place with nobody inside changes hands. A capital takes its region with it, and every town there except one
 * with a garrison, or with an army of its holder standing in it. A player who gave up the throne claims it again with
 * Gabriel (Eric, Dec 31, #427), and that is war with the one he gave it up for, as if he had declared it.
 */
export function take(l: Land, s: CampaignState, p: Place, a: CampaignArmy, news: News): CampaignState {
  const by = a.faction, who = FACTION_NAMES[by], from = holderOf(s, p);
  const tell = (next: CampaignState, text: string): CampaignState => {
    news.look(next);
    // Who holds what is common knowledge. Which army did it is not.
    news.add({ kind: 'taken', hex: p.hex, place: p.id, ...((by === s.player || eyes(l, s)(p.hex)) && { army: a.id }), text: `${text}${spoils(l, s, next)}` });
    tellSack(l, s, next, p, news);
    return next;
  };
  /** Between two others he hears only who has lost what to whom, in one line for all of it at the end of the order. */
  const apart = (next: CampaignState): CampaignState => { news.look(next); news.won(p, by, from); return next; };
  if (p.kind === 'town') { const next = fallen(s, { ...s, towns: { ...s.towns, [p.key]: by } }, l); news.now = next; return withPlayer(s, by, from) ? tell(next, `${who} takes ${news.place(p.hex)}.`) : apart(next); }
  const others = l.places.filter(t => t.kind === 'town' && t.region === p.region && holderOf(s, t) !== by);
  const holds = (t: Place): boolean => garrisonOf(s, t.id).length > 0 || friends(l, s, by, holderOf(s, t)) || s.armies.some(x => x.hex === t.hex && x.faction === holderOf(s, t)), fall = others.filter(t => !holds(t)), stay = others.filter(holds);
  const next = fallen(s, { ...s, regions: { ...s.regions, [p.key]: by }, towns: { ...s.towns, ...Object.fromEntries(fall.map(t => [t.key, by])) } }, l, p.region);
  news.now = next;
  if (!withPlayer(s, by, from) && !fall.some(t => holderOf(s, t) === s.player)) return apart(next);
  const named = (ts: readonly Place[]) => list(ts.filter(t => news.knows(t.hex)).map(t => t.name)), fell = named(fall), out = named(stay);
  const done = tell(next, `${who} takes ${p.name}, and the region with it.${fell && ` ${fell} ${fall.length > 1 ? 'fall' : 'falls'} too.`}${out && ` ${out} ${stay.length > 1 ? 'hold' : 'holds'} out.`}`), sworn = by === s.player && p.key === COUNCIL.seat ? done.yielded?.[by] : undefined;
  return sworn ? declare(done, by, sworn, news, p) : done;
}

/** Every capital, and every town the player has found, as he knows it. */
export function places(l: Land, s: CampaignState): Map<PlaceId, PlaceView> {
  const { known } = ground(l, s), see = eyes(l, s), who = sharers(s), out = new Map<PlaceId, PlaceView>();
  for (const p of l.places) {
    if (p.kind === 'town' && !known.has(p.hex)) continue;
    const faction = holderOf(s, p), units = garrisonOf(s, p.id), detail = who.has(faction) || s.battle?.place === p.id ? 'full' : see(p.hex);
    out.set(p.id, {
      id: p.id, kind: p.kind, name: p.name, hex: p.hex, region: p.region, faction, ...(p.size && { size: p.size }), ...(walled(s, p) && { walled: true as const }), ...(p.founded && { founded: true as const }),
      ...(detail && { garrison: { detail, size: units.length ? sizeOf({ units }) : 'nobody', ...(detail === 'full' && { units }) } }),
    });
  }
  return out;
}
