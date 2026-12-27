// Voyages (#316): the way a fleet takes, the water enemies guard, passage at the mouths, joining and attacking.
import { FACTION_NAMES, seasonOf, type CampaignFleet, type CampaignState, type SeaApi, type VoyagePlan } from '../shared/campaign';
import { atSea, FAR, fleetById, fleetSight, foesOf, guarded, withFleet, withFleets } from './fleets';
import { apart, type Land } from './land';
import { News } from './news';
import { holderOf } from './places';
import { SIGHT_ARMY } from './rules';
import { fightAtSea } from './seabattle';
import { paceOf } from './ships';
import { atMercy, brave, exposed, outside, risk, storms } from './weather';
import { chart, holds, mayPass, price, type Port, type Sailor, type Voyage } from './water';
import { neighbours } from '../shared/march';

const sailor = (s: CampaignState, f: CampaignFleet): Sailor => ({ faction: f.faction, speed: paceOf(f), season: seasonOf(s.turn) });
/** No fleet lies in the hex of a capital or town that others hold. It may pass by. */
export const berth = (l: Land, s: CampaignState, f: CampaignFleet, hex: string): boolean => { const p = l.placeAt.get(hex); return !p || holderOf(s, p) === f.faction; };

interface Course extends Voyage { /** The fleet in the goal, attacked from the last hex. `strike` is what the last step at it costs. */ readonly foe?: CampaignFleet; readonly strike?: number; /** Whose guarded water ends it. */ readonly bar?: CampaignFleet }

/** The cheapest way that keeps out of the water `foes` guard. With no such way, up to that water. An `aimed` fleet in the goal is attacked, from water that no other hex of theirs guards if there is any: so fleets that guard each other can still be attacked, one hex after the other. */
function course(l: Land, s: CampaignState, f: CampaignFleet, to: string, foes: readonly CampaignFleet[], aimed: boolean): Course | null {
  const w = l.water, who = sailor(s, f), leave = (h: string): boolean => mayPass(w, s, f, h), foe = foes.find(x => x.hex === to);
  const guards = new Map<string, CampaignFleet>();
  for (const x of foes) for (const h of guarded(l, s, x)) if (h !== f.hex && !guards.has(h)) guards.set(h, x);
  if (foe && aimed) {
    const others = new Set(foes.filter(x => x.hex !== to).flatMap(x => guarded(l, s, x))), hits = [...w.steps].flatMap(([h, all]) => { const x = all.find(y => y.to === to); return x && (h === f.hex || berth(l, s, f, h)) ? [{ h, cost: price(w, x, who) }] : []; });
    const ends = new Set(hits.map(x => x.h).filter(h => others.has(h)));
    for (const edge of ends.size ? [undefined, ends] : [undefined]) {
      const map = chart(w, f.hex, who, h => h !== to && (!others.has(h) || !!edge?.has(h)) && leave(h), edge), best = hits.filter(x => map.cost.has(x.h)).sort((a, b) => map.cost.get(a.h)! + a.cost - map.cost.get(b.h)! - b.cost || (a.h < b.h ? -1 : 1))[0];
      if (best) return { ...map.to(best.h)!, foe, strike: best.cost };
    }
  }
  const round = guards.has(to) ? null : chart(w, f.hex, who, h => !guards.has(h) && leave(h)).to(to);
  if (round) return round;
  const straight = chart(w, f.hex, who, leave).to(to), met = straight?.hexes.findIndex(h => guards.has(h)) ?? -1;
  return !straight || met < 1 ? null : { hexes: straight.hexes.slice(0, met), costs: straight.costs.slice(0, met), bar: guards.get(straight.hexes[met]!)! };
}

/** The last hex on a way that `left` pays for and where the fleet may lie. */
function stopOn(l: Land, s: CampaignState, f: CampaignFleet, p: Voyage, left: number): number {
  let end = p.hexes.length - 1;
  while (end > 0 && (p.costs[end]! > left || !berth(l, s, f, p.hexes[end]!))) end--;
  return end;
}

const known = (l: Land, s: CampaignState): CampaignFleet[] => { const seen = fleetSight(l, s); return foesOf(s, s.player).filter(x => seen.has(x.id)); };

/** Why a fleet cannot sail to a hex. It speaks only of what the player knows. */
function noWater(l: Land, s: CampaignState, f: CampaignFleet, to: string, news: News): string {
  const w = l.water, who = sailor(s, f), place = l.placeAt.get(to);
  if (!w.steps.has(to)) return 'There is no water there for a ship.';
  // The mouth that would open the way if he held it. With two in the way, the first of the list.
  const open = (...hexes: string[]): boolean => chart(w, f.hex, who, h => hexes.includes(h) || mayPass(w, s, f, h)).cost.has(to), others = w.passages.filter(p => !mayPass(w, s, f, p.hex));
  const free = open(), shut = free ? undefined : others.find(p => open(p.hex)) ?? (open(...others.map(p => p.hex)) ? others[0] : undefined);
  if (shut) return `${FACTION_NAMES[holds(s, shut.port)]} holds ${shut.name}, and lets nobody else through.`;
  if (place && !berth(l, s, f, to)) return `${news.knows(to) ? place.name : 'That harbor'} is not yours.${neighbours(to).includes(f.hex) ? ' Your fleet lies beside it already.' : ' Sail to a hex beside it.'}`;
  const bar = course(l, s, f, to, known(l, s), true)?.bar ?? known(l, s).find(x => guarded(l, s, x).includes(to) || guarded(l, s, x).includes(f.hex));
  return free && bar ? `The ${bar.name} is in the way ${atSea(l, news, bar.hex)}. Attack it, or sail another way.` : 'There is no way there by water.';
}

/**
 * Two fleets of one faction in one hex become one. The one that lay there keeps its name. Not when both carry an army.
 * Together they have what the more tired of the two has left. The other has waited for it, and out at sea in winter
 * waiting is as dangerous as sailing: a storm may take it first, and then there is nobody to join.
 */
function join(l: Land, start: CampaignState, from: number, into: number, news: News): CampaignState {
  const least = Math.min(fleetById(start, from)!.left, fleetById(start, into)!.left);
  let s = start;
  for (const { id, hex, left } of [fleetById(start, from)!, fleetById(start, into)!]) if (left > least && exposed(l, hex)) s = brave(l, s, id, left - least, news);
  if (!fleetById(s, from) || !fleetById(s, into)) return s;
  const a = fleetById(s, from)!, b = fleetById(s, into)!, army = a.army ?? b.army, left = Math.min(a.left, b.left);
  if (a.faction === s.player) news.add({ kind: 'sailed', hex: b.hex, fleet: into, text: `The ${a.name} joins the ${b.name}.` });
  return withFleet(withFleets(s, s.fleets!.filter(f => f.id !== from)), into, { ships: [...b.ships, ...a.ships].sort((x, y) => x.id - y.id), left, ...(army && { army: { ...army, left: Math.min(army.left, left) } }) });
}
const mate = (s: CampaignState, f: CampaignFleet, hex: string): CampaignFleet | undefined => s.fleets!.find(x => x.id !== f.id && x.hex === hex && x.faction === f.faction && !(x.army && f.army));

/**
 * Sail toward a hex as far as what is left allows. The player's fleet looks about it on its way, and picks its way
 * again when an enemy it had not seen guards water ahead. It attacks only a fleet he saw in the goal when he gave the
 * order. Words when it cannot set out.
 */
export function sail(l: Land, s: CampaignState, start: CampaignFleet, to: string, news: News, aim = true): CampaignState | string {
  const mine = start.faction === s.player, all = foesOf(s, start.faction), seen = new Set((mine ? known(l, s) : all).map(x => x.id)), aimed = aim && all.some(x => x.hex === to && seen.has(x.id)), trail = [start.hex];
  if (!l.water.steps.has(to)) return noWater(l, s, start, to, news);
  if (!aimed && !berth(l, s, start, to)) return noWater(l, s, start, to, news);
  let f = start, way: Course | null = null, out = 0;
  for (let again = true; again;) {
    again = false;
    const next = course(l, s, f, to, all.filter(x => seen.has(x.id)), aimed);
    if (!next) { if (trail.length < 2) return noWater(l, s, start, to, news); way = { hexes: [f.hex], costs: [0] }; break; }
    if (next.bar && next.hexes.length < 2 && trail.length < 2) return noWater(l, s, start, to, news);
    way = next;
    const end = stopOn(l, s, f, next, f.left);
    for (let i = 1; i <= end; i++) {
      trail.push(next.hexes[i]!);
      const found = mine ? all.filter(x => !seen.has(x.id) && apart(x.hex, next.hexes[i]!) <= SIGHT_ARMY) : [];
      found.forEach(x => seen.add(x.id));
      const ahead = new Set(next.hexes.slice(i + 1));
      if (i < end && berth(l, s, f, next.hexes[i]!) && found.some(x => guarded(l, s, x).some(h => ahead.has(h)))) { out += outside(l, next.hexes.slice(0, i + 1), next.costs); f = { ...f, hex: next.hexes[i]!, left: f.left - next.costs[i]! }; again = true; break; }
      if (i === end) way = { ...next, hexes: next.hexes.slice(0, i + 1), costs: next.costs.slice(0, i + 1), ...(end < next.hexes.length - 1 && { bar: undefined, foe: undefined }) } as Course;
    }
    if (!again && !end) way = { ...next, hexes: [f.hex], costs: [0], ...(next.hexes.length > 1 && { bar: undefined, foe: undefined }) } as Course;
  }
  const at = way!.hexes.at(-1)!, spent = way!.costs.at(-1)!, left = f.left - spent, there = at === to, strikes = !!way!.foe && way!.strike! <= left;
  // A far goal is kept, but never one where an enemy lies: nobody has told the fleet to attack him then.
  const goal = there || way!.bar || aimed ? null : to, army = f.army && { ...f.army, left: Math.max(0, f.army.left - (start.left - left)) };
  // The storm comes on the way, before he arrives or attacks.
  let state = brave(l, withFleet(s, f.id, { hex: at, left, goal, ...(army && { army }) }), f.id, out + outside(l, way!.hexes, way!.costs), news);
  const lost = !fleetById(state, f.id);
  if (mine) {
    trail.forEach(h => news.trod.add(h));
    const where = atSea(l, news, at), text = lost ? '' : there ? `The ${f.name} arrives ${where}.` : way!.bar ? `The ${f.name} stops ${where}. The ${way!.bar.name} is in its way.` : strikes ? '' : trail.length > 1 ? `The ${f.name} is under way and lies ${where}.` : `The ${f.name} has too little of the season left${aimed ? ' to attack.' : '. It sails on next turn.'}`;
    if (trail.length > 1 || text) news.add({ kind: 'sailed', hex: at, fleet: f.id, ...(trail.length > 1 && { path: trail }), text });
    news.look(state);
  }
  if (lost) return state;
  if (strikes) return fightAtSea(l, state, f.id, way!.foe!.id, news);
  const friend = there ? mate(state, fleetById(state, f.id)!, at) : undefined;
  return friend ? join(l, state, f.id, friend.id, news) : state;
}

/** The order `sail`, for the player. */
export function setSail(l: Land, s: CampaignState, f: CampaignFleet, to: string, news: News): CampaignState | string {
  if (to !== f.hex) return sail(l, s, f, to, news);
  if (f.goal) return withFleet(s, f.id, { goal: null });
  const friend = mate(s, f, to);
  return friend ? join(l, s, f.id, friend.id, news) : `The ${f.name} lies there already.`;
}

/** The player's fleets with a far goal sail on when the turn begins. One that cannot loses its goal and he is told why. */
export function sailOn(l: Land, start: CampaignState, f: CampaignFleet, news: News): CampaignState {
  const next = sail(l, start, f, f.goal!, news, false);
  if (typeof next !== 'string') return next;
  news.add({ kind: 'sailed', hex: f.hex, fleet: f.id, text: `The ${f.name} cannot sail on. ${next}` });
  return withFleet(start, f.id, { goal: null });
}

// ---- What a screen asks, for the player's own fleets ----

/** Where each turn of a voyage ends, as places on the way, or null when it can never go on from one of them. */
function legs(l: Land, s: CampaignState, f: CampaignFleet, c: Voyage): number[] | null {
  const stops: number[] = [], last = c.hexes.length - 1;
  for (let at = 0, left = f.left; at < last;) {
    const paid = c.costs[at]!, end = Math.max(at, stopOn(l, s, f, { hexes: c.hexes, costs: c.costs.map(x => x - paid) }, left));
    if (end === at && left >= l.full) return null;
    if (end > at || !stops.length) stops.push(end);
    at = end; left = l.full;
  }
  return stops.length ? stops : [last];
}
const told = (l: Land, s: CampaignState, f: CampaignFleet, c: Course, stops: readonly number[]): VoyagePlan => { const danger = storms(l, s, f, c, stops, !!c.foe); return { hexes: c.hexes, stops, ...(danger.some(x => x) && { storms: danger }) }; };
export function planVoyage(l: Land, s: CampaignState, id: number, to: string): VoyagePlan | null {
  const f = fleetById(s, id);
  if (f?.faction !== s.player || to === f.hex) return null;
  const foes = known(l, s), attack = foes.some(x => x.hex === to), c = attack || berth(l, s, f, to) ? course(l, s, f, to, foes, true) : null;
  if (!c || (c.hexes.length < 2 && !c.foe)) return null;
  const stops = legs(l, s, f, c);
  return stops && told(l, s, f, c, stops);
}
export function reachBySea(l: Land, s: CampaignState, id: number): Map<string, number> {
  const f = fleetById(s, id);
  if (f?.faction !== s.player) return new Map();
  const foes = known(l, s), guards = new Set(foes.flatMap(x => guarded(l, s, x)).filter(h => h !== f.hex)), { cost } = chart(l.water, f.hex, sailor(s, f), h => !guards.has(h) && mayPass(l.water, s, f, h));
  const out = new Map([...cost].filter(([h, c]) => c <= f.left && berth(l, s, f, h)));
  for (const x of foes) { const c = course(l, s, f, x.hex, foes, true), all = c?.foe ? c.costs.at(-1)! + c.strike! : Infinity; if (all <= f.left) out.set(x.hex, all); }
  return out;
}

/**
 * Where a fleet of his is safe from storms soonest: of all harbors he has found and all sheltered water and rivers it
 * can sail to, the one with the least chance of a storm on the whole way, by the way `sail` takes. Of equals the one it
 * reaches in the fewest turns, then a harbor of his own, then any harbor, then the nearest. Null when it lies safe.
 */
export function refuge(l: Land, s: CampaignState, id: number): ReturnType<NonNullable<SeaApi['refuge']>> {
  const f = fleetById(s, id);
  if (f?.faction !== s.player || !exposed(l, f.hex)) return null;
  const news = new News(l, s), port = (h: string): Port | undefined => { const p = l.water.portAt.get(h); return p && news.knew(h) ? p : undefined; }, sheltered = (h: string): boolean => !!port(h) || !atMercy(l, h);
  const guards = new Set(known(l, s).flatMap(x => guarded(l, s, x)).filter(h => h !== f.hex)), map = chart(l.water, f.hex, sailor(s, f), h => !guards.has(h) && mayPass(l.water, s, f, h));
  let best: { to: string; rank: readonly number[]; way: Voyage; stops: readonly number[] } | undefined;
  for (const [to, cost] of map.cost) {
    if (!sheltered(to) || !berth(l, s, f, to)) continue;
    const way = map.to(to)!, stops = legs(l, s, f, way), p = port(to);
    if (!stops) continue;
    const rank = [risk(l, s, f, way, stops), stops.length, p ? (holds(s, p) === f.faction ? 0 : 1) : 2, cost], by = best ? rank.findIndex((x, i) => x !== best!.rank[i]) : 0;
    if (!best || (by < 0 ? to < best.to : rank[by]! < best.rank[by]!)) best = { to, rank, way, stops };
  }
  if (!best) return null;
  const where = atSea(l, news, best.to), water = `the ${l.water.kinds.has(best.to) ? 'sheltered water' : 'river'}`;
  return { to: best.to, name: port(best.to)?.name ?? `${water} ${where === FAR ? 'nearby' : where}`, plan: told(l, s, f, best.way, best.stops) };
}
