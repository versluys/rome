// Sides and their people (#418). A side owns; its people decide what it fields and builds. This file answers what the state says
// about a side: who held a place at the start, which place is its seat, what is in its treasury and how high its taxes are.
// The map gives the start for the four factions. A campaign with other sides says it in its state, which is read first.
// `Place.home` and `Port.home` are the people who live there, never whose it was: ask here for that.
import type { CampaignState, SideId, TaxLevel, Treasury } from '../shared/campaign';
import type { Land, Place } from './land';
import type { Port } from './water';

/** Who held a place at the start. A town founded since was its founder's from its first day. */
export const startedWith = (s: CampaignState, p: Place): SideId => (p.founded ? s.founded?.[p.key]?.by : s.began?.[p.region]) ?? p.home;
/** The same for a harbor: whoever held its region. A town founded at it changes nothing. */
export const portStartedWith = (s: CampaignState, p: Port): SideId => s.began?.[p.region] ?? p.home;
/** The same for a region, by its id. */
export const regionStartedWith = (l: Land, s: CampaignState, region: string): SideId | undefined => s.began?.[region] ?? l.placeById.get(`capital:${region}`)?.home;
/** The seat of a side. One without a seat cannot be eliminated. */
export function seatOf(l: Land, s: CampaignState, f: SideId): Place | undefined {
  const id = s.seats?.[f];
  return id ? l.placeById.get(id) : l.places.find(p => p.seat && startedWith(s, p) === f);
}

const EMPTY: Treasury = { coin: 0, grain: 0 };
/** What a side has. Only the sides of the campaign are in the state. */
export const purseOf = (s: CampaignState, f: SideId): Treasury => s.economy!.treasury[f] ?? EMPTY;
export const taxOf = (s: CampaignState, f: SideId): TaxLevel => s.economy!.taxes[f] ?? 'normal';
