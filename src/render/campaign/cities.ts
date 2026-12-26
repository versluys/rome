// Which capitals and towns the map draws otherwise than their file has them (#352): those that have grown, and of his own also
// what is going up and what he has built. All of it is what the engine says of a place (`places`) and of a city of his (`city`),
// so a city he cannot see into shows its size and nothing else. No 3D and no page, so it is tested by itself.
import type { CampaignApi, CampaignEvent, CampaignState, PlaceId } from '../../shared/campaign';
import { BUILDINGS } from '../../shared/campaign';
import type { FactionCode, SettlementSize } from '../../shared/hexmap';
import type { City, CityLife, Craft } from '../map/settlements/grown';

/**
 * Whether his cities show from the first turn on what they begin a campaign with. They do not: a city looks as it always has
 * until something is built in it, and what it began with is part of that picture.
 */
export const SHOW_FIRST = false;

type Engine = Pick<CampaignApi, 'places' | 'city' | 'newGame'>;
type Stands = NonNullable<CityLife['stands']>;
/** How each place is when a campaign begins. */
export interface First { size(id: PlaceId): SettlementSize | undefined; holder(id: PlaceId): FactionCode | undefined; stands(id: PlaceId): Stands }

const standsIn = (api: Pick<Engine, 'city'>, s: CampaignState, id: PlaceId): Stands => Object.fromEntries((api.city(s, id)?.buildings ?? []).flatMap(b => (b.level ? [[b.building, b.level]] : [])));

/** The first turn as the engine has it. A fresh campaign is only asked for when something has been built. `sizes`: of the settlement file. */
export function firstOf(api: Engine, sizes: ReadonlyMap<PlaceId, SettlementSize>): First {
  const fresh = new Map<FactionCode, CampaignState>(), known = new Map<PlaceId, Stands>();
  let holders: ReadonlyMap<PlaceId, FactionCode> | null = null;
  const game = (f: FactionCode): CampaignState => { let s = fresh.get(f); if (!s) fresh.set(f, s = api.newGame({ seed: 1, faction: f, ...(f === 'valley' && { heir: 'livara' as const }) })); return s; };
  const holder = (id: PlaceId): FactionCode | undefined => (holders ??= new Map([...api.places(game('valley')).values()].map(p => [p.id, p.faction]))).get(id);
  return {
    size: id => sizes.get(id), holder,
    stands(id) { let b = known.get(id); if (!b) { const f = holder(id); known.set(id, b = f ? standsIn(api, game(f), id) : {}); } return b; },
  };
}

/** What of a city's buildings is shown: all of it where it is another city than the one the campaign began with, else what was built since. */
export function shownOf(now: Stands, was: Stands, changedHands: boolean, all = SHOW_FIRST): Stands {
  const list = Object.entries(now) as [Craft, 1 | 2][], less = (Object.entries(was) as [Craft, number][]).some(([b, n]) => (now[b] ?? 0) < n);
  return all || changedHands || less ? now : Object.fromEntries(list.filter(([b, n]) => n > (was[b] ?? 0)));
}

/** Every place that is not as the campaign began, by id. */
export function citiesOf(api: Engine, s: CampaignState, first: First, all = SHOW_FIRST): City[] {
  const out: City[] = [], e = s.economy, quiet = !all && !e?.built && !e?.works && !e?.growing; // nothing has been built anywhere, so no city is asked
  for (const p of api.places(s).values()) {
    if (!p.size) continue;
    const c = !quiet && p.faction === s.player ? api.city(s, p.id) : null, now: Stands = c ? standsIn({ city: () => c }, s, p.id) : {};
    const stands = !c || (!c.work && !Object.keys(now).length) ? {} : p.founded ? now : shownOf(now, first.stands(p.id), first.holder(p.id) !== p.faction, all), g = c?.growth?.now;
    const city: City = { id: p.id, size: p.size, ...(Object.keys(stands).length && { stands }), ...(c?.work && { work: { building: c.work.building, level: c.work.level, turns: c.work.turnsLeft } }), ...(g && { grows: { size: g.size, turns: g.turnsLeft } }) };
    if (city.stands || city.work || city.grows || (!p.founded && first.size(p.id) !== p.size)) out.push(city);
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * The same while the news of an order is told: only the place that this news is about has changed. Where a city was sacked, what
 * it lost burns until the next order: what he knew to stand there, or some houses where he did not know.
 */
export function cityTold(shown: readonly City[], after: readonly City[], e: CampaignEvent, size: (id: PlaceId) => SettlementSize | undefined): readonly City[] {
  const id = e.place;
  if (!id || e.kind !== 'works') return shown;
  const was = shown.find(c => c.id === id), now = after.find(c => c.id === id), rest = shown.filter(c => c.id !== id);
  if (e.works !== 'lost') return now ? [...rest, now] : rest;
  const at = now?.size ?? was?.size ?? size(id), burnt = BUILDINGS.filter(b => was?.stands?.[b] && !now?.stands?.[b]);
  return at ? [...rest, { ...(now ?? { id, size: at }), burnt }] : shown;
}
/** What burnt has been put out. */
export const cooled = (shown: readonly City[]): readonly City[] => shown.map(({ burnt: _, ...c }) => c);
