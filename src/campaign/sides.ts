// Sides and their people (#418). A side owns; its people decide what it fields and builds. This file answers what the state says
// about a side: who held a place at the start, which place is its seat, what is in its treasury and how high its taxes are.
// The map gives the start for the four factions. A campaign with other sides says it in its state, which is read first.
// `Place.home` and `Port.home` are the people who live there, never whose it was: ask here for that.
import { peopleOf, type CampaignState, type SideId, type TaxLevel, type Treasury } from '../shared/campaign';
import type { Land, Place } from './land';
import type { Port } from './water';

/** What a state says about who began where. */
export type Began = Pick<CampaignState, 'sides' | 'began' | 'seats' | 'founded'>;

/** Who held a place at the start. A town founded since was its founder's from its first day. */
export const startedWith = (s: Began, p: Place): SideId => (p.founded ? s.founded?.[p.key]?.by : s.began?.[p.region]) ?? p.home;
/** The same for a harbor: whoever held its region. A town founded at it changes nothing. */
export const portStartedWith = (s: Began, p: Port): SideId => s.began?.[p.region] ?? p.home;
/** The same for a region, by its id. */
export const regionStartedWith = (l: Land, s: Began, region: string): SideId | undefined => s.began?.[region] ?? l.placeById.get(`capital:${region}`)?.home;
/** The seat of a side. One without a seat cannot be eliminated. */
export function seatOf(l: Land, s: Began, f: SideId): Place | undefined {
  const id = s.seats?.[f];
  return id ? l.placeById.get(id) : l.places.find(p => p.seat && startedWith(s, p) === f);
}

/** The council holds its city and trades. It sends nobody out: no army, no fleet, no war of its own (Phase 7, #419). */
export const staysHome = (f: SideId): boolean => f === 'council';
/** Two sides of one people: the heirs, and the council with them. */
export const kin = (a: SideId, b: SideId): boolean => a !== b && peopleOf(a) === peopleOf(b);

const posts = new WeakMap<object, WeakMap<object, Map<SideId, readonly Place[]>>>();
/**
 * Where a side's armies belong: its seat, then its capital that borders the most regions of others, the bigger one of equals. In a
 * campaign of the four the land has read it off the map. Where Aquilar is divided a border between two heirs counts like any other.
 */
export function postsOf(l: Land, s: Began, f: SideId): readonly Place[] {
  if (!s.began) return l.posts[peopleOf(f)];
  let byStart = posts.get(l);
  if (!byStart) posts.set(l, byStart = new WeakMap());
  let all = byStart.get(s.began);
  if (!all) byStart.set(s.began, all = new Map());
  let own = all.get(f);
  if (!own) {
    const seat = seatOf(l, s, f), size = (p: Place): number => p.born ?? p.size ?? 0, abroad = (p: Place): number => (l.nextTo.get(p.region) ?? []).filter(r => regionStartedWith(l, s, r) !== f).length;
    const rest = l.places.filter(p => p.kind === 'capital' && p !== seat && startedWith(s, p) === f && abroad(p)).sort((a, b) => abroad(b) - abroad(a) || size(b) - size(a) || (a.id < b.id ? -1 : 1));
    all.set(f, own = [...(seat ? [seat] : []), ...rest.slice(0, 1)]);
  }
  return own;
}

const EMPTY: Treasury = { coin: 0, grain: 0 };
/** What a side has. Only the sides of the campaign are in the state. */
export const purseOf = (s: CampaignState, f: SideId): Treasury => s.economy!.treasury[f] ?? EMPTY;
export const taxOf = (s: CampaignState, f: SideId): TaxLevel => s.economy!.taxes[f] ?? 'normal';
