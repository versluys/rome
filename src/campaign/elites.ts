// The elites (#359; Eric, Dec 26: "All four picks: A, D, G and J, one per general"): one type for each faction, that only a city with a
// forge of level 2 trains, and of which each general leads one unit at most. Here is who may stand where. What they cost is in
// src/data/units.ts, and training them is in recruit.ts.
//   - An army has room for as many as it has generals, so under a captain for none.
//   - A city has room for one, and for one more with each general inside.
//   - Every order that puts an army or a garrison together asks `misled`. What nobody ordered is never undone: a general who falls, or
//     a beaten army that runs into a city, may leave more than there is room for. They stay, and no order may make it worse.
import type { CampaignArmy, CampaignState, CampaignUnit } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { aboard, inOrder, isGeneral, typeOf, withArmy } from './armies';
import { held } from './economy';
import type { Land, Place } from './land';
import { garrisonOf, holderOf, withGarrison } from './places';
import { ARMY_UNITS, ELITE_CITY, ELITES, HORSE_ARCHERS } from './rules';

type Units = readonly CampaignUnit[];
export const isElite = (u: { readonly t: string }): boolean => !!typeOf(u.t).elite;
/** The elite a faction can train, or nothing while its rule for the battle is missing. */
export const eliteOf = (f: FactionCode): string | undefined => (typeOf(ELITES[f]).mis?.riding && !HORSE_ARCHERS ? undefined : ELITES[f]);
/** "the Long Bolts", "the Mourned". */
export const theElite = (t: string): string => { const { label } = typeOf(t); return `the ${label.replace(/^The /, '')}`; };
const upper = (x: string): string => x.charAt(0).toUpperCase() + x.slice(1), elites = (us: Units): number => us.filter(isElite).length, generals = (us: Units): number => us.filter(isGeneral).length;

/** How many elites there are too many. `room`: of a city, besides its generals. */
export const unled = (us: Units, room = 0): number => Math.max(0, elites(us) - generals(us) - room);
/** Why these units cannot be one army, or nothing when they can. `was`: how many too many there were before the order, in the army they come from. */
export function misled(us: Units, was = 0): string | undefined {
  if (unled(us) <= was) return undefined;
  const g = generals(us), t = us.find(isElite)!.t;
  return g ? `Each general leads one elite unit, and this army would have ${elites(us)} for ${g === 1 ? '1 general' : `${g} generals`}.` : `${upper(theElite(t))} follow only a general, and this army would have none.`;
}
/** Why these units cannot be the garrison of a place. `was`: the garrison before the order. */
export function crowded(p: Place, us: Units, was: Units): string | undefined {
  return unled(us, ELITE_CITY) <= unled(was, ELITE_CITY) ? undefined : `A city has room for one elite unit, and for one more with each general in it, and ${p.name} would have ${elites(us)}.`;
}
/** Why a place cannot train one more now, or nothing. */
export function waiting(s: CampaignState, p: Place, t: string): string | undefined {
  if (s.economy!.training.some(x => x.place === p.id && isElite(x))) return `${p.name} trains one elite unit at a time.`;
  return unled([...garrisonOf(s, p.id), { id: 0, t, name: '', men: 1 }], ELITE_CITY) ? `${upper(theElite(t))} in ${p.name} still wait for a general.` : undefined;
}
/** All units but the elites that find no general among them. */
export function ledOnly(us: Units): CampaignUnit[] { let room = generals(us); return us.filter(u => !isElite(u) || room-- > 0); }

/** Every elite a faction has or trains, wherever it is. */
export const elitesOf = (l: Land, s: CampaignState, f: FactionCode): number =>
  [...[...s.armies, ...aboard(s)].filter(a => a.faction === f).map(a => a.units), ...held(l, s, f).map(p => garrisonOf(s, p.id))].reduce((n, us) => n + elites(us), 0) + s.economy!.training.filter(t => isElite(t) && holderOf(s, l.placeById.get(t.place)!) === f).length;

/** An army of the holder of a place in its hex that has room for these units, elites counted: the general who fetches them. */
export const fetcher = (s: CampaignState, p: Place, out: Units): CampaignArmy | undefined =>
  s.armies.find(a => a.hex === p.hex && a.faction === holderOf(s, p) && a.units.some(isGeneral) && a.units.length + out.length <= ARMY_UNITS && !misled([...a.units, ...out]));
/** The other factions: a general who stands in a city takes the elite that waits there along. */
export function fetch(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const p of l.places) {
    if (holderOf(s, p) === s.player) continue;
    for (const u of garrisonOf(s, p.id).filter(isElite)) {
      const a = fetcher(s, p, [u]), { since: _, ...unit } = u;
      if (a) s = withArmy(withGarrison(s, p.id, garrisonOf(s, p.id).filter(x => x.id !== u.id)), a.id, { units: inOrder([...a.units, unit]) });
    }
  }
  return s;
}
