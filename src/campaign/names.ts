// A capital that takes a new name for good (#202; Eric, Dec 21: "Name doesn't change back. It stays."). The name and what it takes
// are in data/hex/regions-10mi.json. `Land.of` gives a state its new names, so whoever says what a place is called says the new one.
// It is a surprise: nothing the engine answers may speak of it before.
import type { CampaignState, CampaignUnit } from '../shared/campaign';
import { walled } from './built';
import type { Land, Place } from './land';
import type { News } from './news';
import { garrisonOf, holderOf } from './places';
import { eyes } from './sight';

const has = (s: CampaignState, p: Place, what: 'garrison' | 'wall'): boolean => (what === 'wall' ? walled(s, p) : garrisonOf(s, p.id).length > 0);

/** Units that were raised there are called after the city, so they follow. */
function called(s: CampaignState, was: string, to: string): CampaignState {
  const anew = <U extends { readonly name: string }>(u: U): U => (u.name.startsWith(`${was} `) ? { ...u, name: `${to}${u.name.slice(was.length)}` } : u), all = (us: readonly CampaignUnit[]) => us.map(anew);
  return {
    ...s, armies: s.armies.map(a => ({ ...a, units: all(a.units) })), ...(s.garrisons && { garrisons: Object.fromEntries(Object.entries(s.garrisons).map(([id, us]) => [id, all(us)])) }),
    ...(s.fleets && { fleets: s.fleets.map(f => (f.army ? { ...f, army: { ...f.army, units: all(f.army.units) } } : f)) }), ...(s.economy && { economy: { ...s.economy, training: s.economy.training.map(anew) } }),
  };
}

/** After every order and when a turn begins: who has all it takes gets the new name. Also the land with it. He is told when the city is his or in his sight, and never why. */
export function rename(l: Land, start: CampaignState, news: News): { l: Land; s: CampaignState } {
  let s = start, land = l;
  for (const p of l.places) {
    if (!p.renames || s.renamed?.includes(p.key) || !p.renames.when.every(x => has(s, p, x))) continue;
    s = called({ ...s, renamed: [...(s.renamed ?? []), p.key].sort() }, p.name, p.renames.to);
    land = l.of(s);
    news.onto(land, s);
    if (holderOf(s, p) === s.player || eyes(land, s)(p.hex)) news.add({ kind: 'renamed', hex: p.hex, place: p.id, text: `${p.name} has a new name: ${p.renames.to}.` });
  }
  return { l: land, s };
}
