// The tin road (#257, #359): who sends for metal, by which road, what it costs, and what becomes of the caravan.
// At the end of a turn, in this order: every faction that is short of bronze sends for one load, and one whose forges want iron or
// whose cities want finished arms for another (the player first, so that his accounts are exact), the caravans already on the road
// go on, and the mines and smiths work (metal.ts).
//   - Metal goes by road, through land of the seller and the buyer only, or part of the way by ship where that is cheaper (cargo.ts).
//   - A new caravan goes round an army it would lose to. One on its way does not know, and is taken.
//   - The buyer pays metal and freight when it sets out. The seller has his coin when it is there.
//   - Whoever holds the Columbia mouth or the Golden Gate decides what metal passes (Eric, Dec 22). Without that Tallas would
//     have its tin by sea and leave the desert empty.
import { FACTION_NAMES, FACTIONS, seasonOf, type CampaignArmy, type CampaignEvent, type CampaignFleet, type CampaignState, type Caravan, type Good, type Goods, type Pact } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, reach, stepCost, type March, type MarchMap } from '../shared/march';
import { aboard } from './armies';
import { groundOf } from './blocks';
import { isAfloat, moved, pirates, shipping, stage, type Passage, type Shipping } from './cargo';
import { levelOf } from './built';
import { change, held, pay } from './economy';
import { apart, type Land, type Place } from './land';
import { amount, bordersOf, drawsOn, fieldsBronze, forgeMakes, GOODS, ironFor, keptBronze, lies, METALS, mined, PIECES, piecesFrom, stock, storeOf, workAll, type Metal, type Piece, type Shops } from './metal';
import { atSea } from './fleets';
import { list, type News } from './news';
import { stanceOf } from './peace';
import { fights, garrisonOf, holderOf } from './places';
import { roadMap } from './roads';
import { ARMOR_BRONZE, BATCH, BRONZE_AIM, FOUNDRY_BATCHES, FREIGHT_PER_COIN, IRON_TURNS, KIT_AIM, KIT_KEEPS, LOAD, METAL_RESERVE, MINE_METAL, SELL_KEEPS, SMUGGLERS, TRADE_SHIP, WARES } from './rules';
import { eyes } from './sight';
import { holds, mayEnter } from './water';
import { founders } from './weather';

type Pair = Pick<Caravan, 'from' | 'to'>;
export const other = (m: Metal): Metal => (m === 'tin' ? 'copper' : 'tin');
export const caravansOf = (s: CampaignState): readonly Caravan[] => s.economy?.caravans ?? [];
/** "4 tin", "6 copper and 2 tin". */
export const loadText = (g: Goods): string => GOODS.filter(k => g[k]).map(k => amount(g[k]!, k)).join(' and ');
/** What caravans are sent for: metal for a smith, and what a forge has made. */
export type Ware = Exclude<Good, 'bronze'>;
const isPiece = (g: Ware): g is Piece => g === 'arms' || g === 'armor';
/** A caravan carries one kind. */
const wareOf = (g: Goods): Ware => (Object.keys(WARES) as Ware[]).find(k => g[k]) ?? 'tin';

/** A promise on metal that still runs (#378): `from` sells `to`, or with `not` it sells `to` none by a treaty with somebody else. */
export const promised = (s: CampaignState, from: FactionCode, to: FactionCode, not = false): Pact | undefined => s.pacts?.find(p => p.metal && p.by === from && p.until >= s.turn && (not ? p.not === to : !p.not && p.to === to));
/** A faction sells to everybody, but not to one it has shut out, and a steward not to anybody who holds a place that was his. A treaty goes before both. */
export const sells = (l: Land, s: CampaignState, from: FactionCode, to: FactionCode): boolean =>
  s.out?.[from] === undefined && s.out?.[to] === undefined && !promised(s, from, to, true) && (!!promised(s, from, to) || willing(l, s, from, to));
const willing = (l: Land, s: CampaignState, from: FactionCode, to: FactionCode): boolean =>
  !s.economy?.shut?.[from]?.includes(to) && !(from !== s.player && from !== to && l.places.some(p => p.home === from && holderOf(s, p) === to));

// ---- Smugglers ----

/** The two are at war, so only smugglers carry metal from one to the other. In a campaign from before treaties everybody is at war, and trade goes on as it did there. */
export const smuggled = (s: CampaignState, c: Pair): boolean => c.from !== c.to && !!s.relations && stanceOf(s, c.from, c.to) === 'war';
/** Turns until they go again, 0 at the end of this one. Every pair has its own turns, so that not all go at once. */
export const smugglersIn = (s: CampaignState, c: Pair): number => { const n = SMUGGLERS.turns; return (n - ((s.turn + FACTIONS.indexOf(c.from) + FACTIONS.indexOf(c.to)) % n)) % n; };

// ---- Roads ----

/** Whoever drives the caravan goes as well over each kind of ground as his armies do. */
export const drives = (s: CampaignState, from: FactionCode): March => ({ season: seasonOf(s.turn), faction: from });
/** Coin for so many metals over a way that costs so much to march, and by water so much more. */
export const freight = (l: Land, cost: number, units: number, water = 0): number => Math.ceil((units * cost * l.freight + units * water) / FREIGHT_PER_COIN);

/**
 * Hexes where an army would take the caravan, and which army. An army of neither side takes it on the ground it holds,
 * if it is the player's or one of them is he. Not where an army of theirs holds the same ground, nor inside a place of theirs.
 * `known`: only the armies the player sees. Every plan asks for that, so that no plan gives a hidden army away.
 */
export function dangers(l: Land, s: CampaignState, c: Pair, known: boolean): ReadonlyMap<string, CampaignArmy> {
  const see = known ? eyes(l, s) : null, out = new Map<string, CampaignArmy>(), theirs = (f: FactionCode): boolean => f === c.from || f === c.to;
  const foes = s.armies.filter(a => !theirs(a.faction) && (fights(s, a.faction, c.from) || fights(s, a.faction, c.to)) && (!see || see(a.hex)));
  for (const a of foes) for (const h of groundOf(l, s, a)) if (!out.has(h)) out.set(h, a);
  // An escort counts for a plan only when the player sees it too.
  if (out.size) for (const a of s.armies) if (theirs(a.faction) && (!see || see(a.hex))) for (const h of groundOf(l, s, a)) if (!foes.some(x => x.hex === h)) out.delete(h);
  for (const h of [...out.keys()]) { const p = l.placeAt.get(h); if (p && theirs(holderOf(s, p))) out.delete(h); }
  return out;
}
const theirLand = (s: CampaignState, c: Pair) => (region: string): boolean => s.regions[region] === c.from || s.regions[region] === c.to;
export const roadsFor = (l: Land, s: CampaignState, c: Pair): MarchMap => roadMap(l, theirLand(s, c), dangers(l, s, c, true));
/** The ways of two factions that go by sea, from harbor to harbor and on by the same roads. Undefined when there are none. */
export function waysBySea(l: Land, s: CampaignState, c: Pair): Shipping | undefined {
  return shipping(l, s, c, drives(s, c.from), also => roadMap(l, theirLand(s, c), dangers(l, s, c, true), also));
}

/** Whether a caravan could go today from one of these places to one of those, by road or by sea, past every army the player sees. */
export function open(l: Land, s: CampaignState, c: Pair, starts: readonly Place[], goals: readonly Place[]): boolean {
  if (!starts.length || !goals.length) return false;
  const map = roadsFor(l, s, c), who = drives(s, c.from);
  if (starts.some(a => { const cost = reach(map, a.hex, Infinity, who); return goals.some(g => cost.has(g.hex)); })) return true;
  const sea = waysBySea(l, s, c);
  return !!sea && starts.some(a => { const by = sea.overland(a.hex); return goals.some(g => by(g.hex)); });
}

// ---- Sending for metal ----

const forgeAt = (s: CampaignState, p: Place): number => levelOf(s, p, 'forge');
/** Whose men need bronze, or whose forge makes armor of it. Only he sends for copper and tin. */
export const needsBronze = (l: Land, s: CampaignState, f: FactionCode): boolean => fieldsBronze(f) || held(l, s, f).some(p => forgeAt(s, p) > 1);
export const hasForge = (l: Land, s: CampaignState, f: FactionCode): boolean => held(l, s, f).some(p => forgeAt(s, p) > 0);
/**
 * Cities of a faction where a ware can go. Copper and tin go to a foundry that can draw on a mine of the other metal, so nothing
 * lands where nobody can use it. Iron and arms go to a forge, and armor to one that can make it.
 */
export function goalsFor(l: Land, s: CampaignState, f: FactionCode, ware: Ware): Place[] {
  if (ware !== 'copper' && ware !== 'tin') return held(l, s, f).filter(p => forgeAt(s, p) > (ware === 'armor' ? 1 : 0));
  const of = other(ware);
  return held(l, s, f).filter(p => levelOf(s, p, 'foundry') > 0 && (mined(l, s, p, of) > 0 || drawsOn(l, s, p).some(x => mined(l, s, x, of) > 0)));
}
/** Bronze a faction has, with what its metal will make and what is on the road to it. */
export function bronzeOf(l: Land, s: CampaignState, f: FactionCode): number {
  // The cities whose tin, and whose copper, a foundry can take that has the other metal from a mine.
  const within = (m: Metal): Set<string> => new Set(goalsFor(l, s, f, m).flatMap(p => drawsOn(l, s, p).map(x => x.id))), tin = within('tin'), copper = within('copper');
  let n = 0;
  for (const p of held(l, s, f)) { const has = storeOf(s, p.id); n += (has.bronze ?? 0) + BATCH.bronze * Math.max(tin.has(p.id) ? has.tin ?? 0 : 0, copper.has(p.id) ? Math.floor((has.copper ?? 0) / BATCH.copper) : 0); }
  for (const c of caravansOf(s)) if (c.to === f) n += BATCH.bronze * ((c.load.tin ?? 0) / BATCH.tin + Math.floor((c.load.copper ?? 0) / BATCH.copper));
  return n;
}
/** A piece of land with sea all around, by the regions on it. Undefined: all he has, as one. */
type Shore = ReadonlySet<string> | undefined;
const shoresOf = new WeakMap<object, readonly ReadonlySet<string>[]>();
/** The mainland and the islands, the largest first. */
function shores(l: Land): readonly ReadonlySet<string>[] {
  const near = bordersOf(l);
  let all = shoresOf.get(near);
  if (!all) {
    const found: Set<string>[] = [];
    for (const r of [...near.keys()].sort()) if (!found.some(x => x.has(r))) { const on = new Set([r]); for (const a of on) for (const b of near.get(a)!) on.add(b); found.push(on); }
    shoresOf.set(near, all = found.sort((a, b) => b.size - a.size));
  }
  return all;
}
const on = (at: Shore, p: Place | undefined): boolean => !at || (!!p && at.has(p.region));
/** Where the forges of a faction count what lies ready. With one on an island each shore counts for itself, because nothing gets there from the stores of the mainland (#316). */
function forgeShores(l: Land, s: CampaignState, f: FactionCode): readonly Shore[] {
  const all = shores(l).filter(x => held(l, s, f).some(p => x.has(p.region) && forgeAt(s, p)));
  return all.some(x => x !== shores(l)[0]) ? all : [undefined];
}
/** So much of a good a faction has in all its stores and on the road to it. `at`: only on that shore. */
const owned = (l: Land, s: CampaignState, f: FactionCode, g: Good, at?: Shore): number => held(l, s, f).reduce((n, p) => n + (on(at, p) ? storeOf(s, p.id)[g] ?? 0 : 0), 0) + caravansOf(s).reduce((n, c) => n + (c.to === f && on(at, l.placeById.get(c.goal)) ? c.load[g] ?? 0 : 0), 0);

export interface Deal extends Pair { readonly start: Place; readonly goal: Place; readonly ware: Ware; readonly batches: number; readonly price: number; /** Part of the way is by sea. */ readonly passage?: Passage }
/** The cheapest way for a faction to get up to so many batches of a ware, for each one that sells it. By sea only when that costs less than every road. `any`: also when the smugglers do not go this turn. */
export function offers(l: Land, s: CampaignState, to: FactionCode, ware: Ware, want: number, any = false, at?: Shore): Deal[] {
  const goals = goalsFor(l, s, to, ware).filter(p => on(at, p)), { batch, coin } = WARES[ware];
  if (!goals.length) return [];
  return FACTIONS.flatMap((from): Deal[] => {
    if (from !== to && !sells(l, s, from, to)) return [];
    const war = smuggled(s, { from, to }), dear = war ? SMUGGLERS.price : 100;
    if (war && !any && smugglersIn(s, { from, to })) return [];
    const sources = isPiece(ware) ? (from === to ? [] : makers(l, s, from, ware)) : miners(l, s, from, to, ware), keeps = isPiece(ware) ? KIT_KEEPS / batch : from !== to && usesUp(l, s, from, ware) ? SELL_KEEPS : 0;
    /** What a smith can draw on already nobody has to send him. */
    const there = new Map(goals.map(g => [g, from === to ? new Set(drawsOn(l, s, g)) : undefined] as const)), needless = (start: Place, goal: Place): boolean => goal === start || !!there.get(goal)?.has(start);
    const loads = sources.filter(p => goals.some(g => !needless(p, g))).map(start => ({ start, batches: Math.min(want, war ? SMUGGLERS.load : want, Math.floor((storeOf(s, start.id)[ware] ?? 0) / batch) - keeps) })).filter(x => x.batches >= LOAD[0]);
    let best: Deal | undefined;
    if (!loads.length) return [];
    const offer = (start: Place, goal: Place, batches: number, cost: number, passage?: Passage): void => {
      const d: Deal = { from, to, start, goal, ware, batches, price: Math.ceil((((from === to ? 0 : batches * coin) + freight(l, cost, batches * batch, passage?.water)) * dear) / 100), ...(passage && { passage }) };
      if (!best || d.price * best.batches < best.price * d.batches) best = d;
    };
    const map = roadsFor(l, s, { from, to }), sea = waysBySea(l, s, { from, to });
    /** The heaviest way on which so many batches still cost less each than the best so far. */
    const most = (n: number): number => (best ? (((best.price * 100 * n) / (dear * best.batches) - (from === to ? 0 : n * coin)) * FREIGHT_PER_COIN) / (n * batch) : Infinity);
    for (const { start, batches } of loads) {
      const cost = reach(map, start.hex, most(batches) / l.freight, drives(s, from));
      for (const goal of goals) { const c = needless(start, goal) ? undefined : cost.get(goal.hex); if (c !== undefined) offer(start, goal, batches, c); }
    }
    if (sea) for (const { start, batches } of loads) {
      const by = sea.overland(start.hex);
      for (const goal of goals) { const p = needless(start, goal) ? undefined : by(goal.hex, most(batches)); if (p) offer(start, goal, batches, p.cost, p); }
    }
    return best ? [best] : [];
  });
}
/** His own smiths want this metal too. Then he keeps some back, and sells copper and tin from his large mines only: the small ones are for himself. */
const usesUp = (l: Land, s: CampaignState, f: FactionCode, metal: Metal | 'iron'): boolean => (metal === 'iron' ? hasForge(l, s, f) : needsBronze(l, s, f));
/** Iron that ships have brought to the forge of an island without a mine of his. It stays there (#316). */
const brought = (l: Land, s: CampaignState, f: FactionCode, p: Place): boolean => {
  const at = shores(l).findIndex(x => x.has(p.region)), isle = shores(l)[at];
  return at > 0 && held(l, s, f).some(x => isle!.has(x.region) && forgeAt(s, x)) && !held(l, s, f).some(x => isle!.has(x.region) && mined(l, s, x, 'iron'));
};
/**
 * Places that send a metal. A steward sells none of mines he has taken from others, nor what he finds in a store (#342). Else Tallas
 * would have tin from whoever holds a mine of Almadena's (Eric, Dec 22: it comes from Almadena).
 */
function miners(l: Land, s: CampaignState, from: FactionCode, to: FactionCode, metal: Metal | 'iron'): Place[] {
  // Iron comes from every mine: his forges empty the nearest store first, and there the rest would pile up for nobody.
  const own = metal !== 'iron' && from !== to && usesUp(l, s, from, metal);
  return held(l, s, from).filter(p => !(metal === 'iron' && brought(l, s, from, p)) && (from === to || from === s.player || (p.home === from && mined(l, s, p, metal) > 0)) && (own ? mined(l, s, p, metal) >= MINE_METAL[metal].major : storeOf(s, p.id)[metal]));
}
/** Places that send finished pieces, out of what they have over KIT_KEEPS. Armor has bronze in it, so only a city that can draw on a tin mine sells it: by the rule above, or Tallas would have Almadena's tin as armor from others. */
const makers = (l: Land, s: CampaignState, from: FactionCode, piece: Piece): Place[] => held(l, s, from).filter(p => (storeOf(s, p.id)[piece] ?? 0) > KIT_KEEPS && (piece === 'arms' || drawsOn(l, s, p).some(x => (from === s.player || x.home === from) && mined(l, s, x, 'tin') > 0)));

/** A faction that is in its own list of whom it shuts out buys nothing. Its own mines still send to its own smiths. */
export const buysMetal = (s: CampaignState, f: FactionCode): boolean => !s.economy?.shut?.[f]?.includes(f);
type Cost = (d: Deal) => number;
/** Of some deals one from his own mines before any that he pays others for, or his iron would lie in full stores while he buys. Of those the cheapest, by what one piece of what it wants costs that way. */
const cheapestOf = (s: CampaignState, f: FactionCode, all: readonly Deal[], each: Cost): Deal | undefined => (all.some(d => d.from === f) ? all.filter(d => d.from === f) : buysMetal(s, f) ? all : []).reduce<Deal | undefined>((a, b) => (a && each(a) <= each(b) ? a : b), undefined);

/** Whether a faction is short of bronze, and by how many batches. A foundry of level 2 has work for a load twice as large. */
function wanted(l: Land, s: CampaignState, f: FactionCode): number {
  const fine = held(l, s, f).some(p => forgeAt(s, p) > 1), armor = fine && owned(l, s, f, 'armor') < KIT_AIM, aim = (fieldsBronze(f) ? BRONZE_AIM : 0) + (armor ? ARMOR_BRONZE : 0);
  if (!aim) return fine && bronzeOf(l, s, f) < keptBronze(f) ? LOAD[0] : 0; // for its elite alone
  const most = held(l, s, f).some(p => levelOf(s, p, 'foundry') > 1) ? (LOAD[1] * FOUNDRY_BATCHES[1]) / FOUNDRY_BATCHES[0] : LOAD[1];
  return Math.min(most, Math.ceil((aim - bronzeOf(l, s, f)) / BATCH.bronze));
}
function forBronze(l: Land, s: CampaignState, f: FactionCode): Deal | undefined {
  const want = wanted(l, s, f);
  return want < LOAD[0] ? undefined : cheapestOf(s, f, METALS.flatMap(m => offers(l, s, f, m, want)), d => d.price / d.batches);
}
/** What the forges of a faction have fewer of than KIT_AIM, the scarcest first. */
function lacks(l: Land, s: CampaignState, f: FactionCode, at?: Shore): Piece[] {
  const level = held(l, s, f).reduce((n, p) => Math.max(n, on(at, p) ? forgeAt(s, p) : 0), 0), n = { arms: owned(l, s, f, 'arms', at), armor: owned(l, s, f, 'armor', at) };
  return PIECES.filter((x, i) => level > i && n[x] < KIT_AIM).sort((a, b) => n[a] - n[b]);
}
/** Whether enough arms, and armor where it is made, lie ready for the forge in this place, so that nobody sends for it. */
export const wellArmed = (l: Land, s: CampaignState, p: Place): boolean => { const f = holderOf(s, p); return !lacks(l, s, f, forgeShores(l, s, f).find(at => on(at, p))).length; };
/** Batches of iron his forges would work up beyond what lies and is dug where one of them can draw on it, and what is on the road. */
function ironWanted(l: Land, s: CampaignState, f: FactionCode, at?: Shore): number {
  const forges = held(l, s, f).filter(p => on(at, p) && forgeAt(s, p)), near = new Set(forges.flatMap(p => drawsOn(l, s, p))), coming = caravansOf(s).reduce((n, c) => n + (c.to === f && on(at, l.placeById.get(c.goal)) ? c.load.iron ?? 0 : 0), 0);
  let makes = 0, digs = 0, has = coming;
  for (const p of forges) makes += ironFor(f, forgeMakes(f, forgeAt(s, p)));
  for (const p of near) { digs += mined(l, s, p, 'iron'); has += storeOf(s, p.id).iron ?? 0; }
  return Math.min(LOAD[1], Math.ceil((IRON_TURNS * (makes - digs) - has) / WARES.iron.batch));
}
/**
 * The load for his forges: iron when they want some, or the finished pieces themselves when those cost less than the iron for them, or
 * when nobody sells him iron. Finished armor too when his forge has no bronze for it.
 */
function forForges(l: Land, s: CampaignState, f: FactionCode): Deal | undefined {
  if (!hasForge(l, s, f)) return undefined;
  for (const at of forgeShores(l, s, f)) { const d = forShore(l, s, f, at); if (d) return d; }
  return undefined;
}
function forShore(l: Land, s: CampaignState, f: FactionCode, at: Shore): Deal | undefined {
  const iron = ironWanted(l, s, f, at), raw = iron < LOAD[0] ? [] : offers(l, s, f, 'iron', iron, false, at);
  for (const piece of lacks(l, s, f, at)) {
    const dry = piece === 'armor' && !goalsFor(l, s, f, piece).some(p => on(at, p) && lies(l, s, p, 'bronze') > keptBronze(f)), short = Math.min(LOAD[1], Math.ceil((KIT_AIM - owned(l, s, f, piece, at)) / WARES[piece].batch));
    const made = (iron < LOAD[0] && !dry) || short < LOAD[0] ? [] : offers(l, s, f, piece, short, false, at), best = cheapestOf(s, f, [...(dry ? [] : raw), ...made], d => d.price / (d.ware === 'iron' ? piecesFrom(f, d.batches * WARES.iron.batch) : d.batches * WARES[d.ware].batch));
    if (best) return best;
  }
  return undefined;
}
const affordable = (s: CampaignState, f: FactionCode, d: Deal | undefined): Deal | undefined => (d && s.economy!.treasury[f].coin - d.price >= METAL_RESERVE ? d : undefined);
/** What the player's cities want next for bronze and for forges, in the order they send for it, and whether it sets out at the end of this turn. */
export function nextLoads(l: Land, s: CampaignState): readonly { readonly deal: Deal; readonly goes: boolean }[] {
  let left = s;
  return [forBronze, forForges].flatMap(want => {
    const deal = want(l, s, s.player), goes = !!affordable(left, s.player, deal);
    if (goes) left = pay(left, s.player, -deal!.price);
    return deal ? [{ deal, goes }] : [];
  });
}
/** Why the player's cities send for nothing at the end of this turn. */
export function idle(l: Land, s: CampaignState): string | undefined {
  const f = s.player, bronze = needsBronze(l, s, f), forge = hasForge(l, s, f);
  if (!bronze && !forge) return undefined;
  const best = forBronze(l, s, f) ?? forForges(l, s, f), full = wanted(l, s, f) < LOAD[0], iron = forge && forgeShores(l, s, f).some(at => lacks(l, s, f, at).length > 0 && ironWanted(l, s, f, at) >= LOAD[0]);
  if (affordable(s, f, best)) return undefined;
  if (best) return `The next load costs ${best.price} coin. Your cities send for it once that leaves ${METAL_RESERVE} in your treasury.`;
  if (full && !iron) {
    // With the numbers, so that nobody reads "enough" beside a store of 0.
    const now = held(l, s, f).reduce((n, p) => n + (storeOf(s, p.id).bronze ?? 0), 0), more = bronzeOf(l, s, f) - now, short = lacks(l, s, f), level = held(l, s, f).reduce((n, p) => Math.max(n, forgeAt(s, p)), 0);
    const has = [...(bronze ? [`${now} bronze`, ...(more > 0 ? [`metal for ${more} more`] : [])] : []), ...(forge ? (short.length ? [`${owned(l, s, f, 'iron')} iron`] : PIECES.slice(0, level).map(x => amount(owned(l, s, f, x), x))) : [])];
    return `Your cities send for nothing now. In store or on the road they have ${list(has)}.${bronze ? '' : ' They need no copper or tin.'}`;
  }
  if (!full && !METALS.some(m => goalsFor(l, s, f, m).length)) return held(l, s, f).some(p => levelOf(s, p, 'foundry')) ? 'None of your foundries can draw on copper or tin from a mine of yours.' : 'You have no foundry to make bronze in.';
  const late = !buysMetal(s, f) ? [] : FACTIONS.filter(from => smuggled(s, { from, to: f }) && smugglersIn(s, { from, to: f }) && [...METALS, 'iron' as const].some(m => offers(l, s, f, m, LOAD[0], true).some(d => d.from === from)));
  if (late.length) { const n = Math.min(...late.map(from => smugglersIn(s, { from, to: f }))); return `You are at war with ${list(late.map(x => FACTION_NAMES[x]))}, so only smugglers bring you metal. They go again in ${n === 1 ? '1 turn' : `${n} turns`}.`; }
  return buysMetal(s, f) ? `Nobody you can reach has ${full ? 'iron' : 'metal'} to sell you.` : 'You have told your cities to buy none.';
}

// ---- The end of the turn ----

const setCaravans = (s: CampaignState, all: readonly Caravan[]): CampaignState => {
  if (all.length) return change(s, { caravans: all });
  const { caravans: _, ...e } = s.economy!;
  return { ...s, economy: e };
};
/** Metal bought and freight, and metal sold, of the player. */
export interface Trade { readonly bought: number; readonly sold: number }

/** What a harbor is called, without the name of one he has not found. */
const harbor = (l: Land, news: News, hex: string): string => (news.knows(hex) ? l.water.portAt.get(hex)!.name : `a harbor ${news.at(hex)}`);

function sendFor(l: Land, s: CampaignState, d: Deal, news?: News): CampaignState {
  const way = d.passage?.hexes() ?? findPath(roadsFor(l, s, d), d.start.hex, d.goal.hex, drives(s, d.from))!.hexes.slice(1), load: Goods = { [d.ware]: d.batches * WARES[d.ware].batch }, ship = d.passage?.ship, dark = smuggled(s, d);
  const by = ship && news ? ` ${dark ? 'They go' : 'It goes'} by ship from ${harbor(l, news, ship[0]!)} to ${harbor(l, news, ship[1]!)}.` : '';
  const c: Caravan = { id: s.nextId, from: d.from, to: d.to, load, start: d.start.id, goal: d.goal.id, hex: d.start.hex, way, paid: d.price, ...(ship && { ship }), ...(dark && { smugglers: true as const }) };
  if (d.to === s.player) news?.add({ kind: 'caravan', fate: 'sets out', hex: c.hex, caravan: c.id, text: `${dark ? 'Smugglers' : 'A caravan'} with ${loadText(load)} ${dark ? 'set' : 'sets'} out from ${news.place(c.hex)} for ${d.goal.name}. ${dark ? 'They cost' : 'It costs'} ${d.price} coin.${by}` });
  else if (d.from === s.player) news?.add({ kind: 'caravan', fate: 'sets out', faction: d.to, hex: c.hex, caravan: c.id, text: `${FACTION_NAMES[d.to]} buys ${loadText(load)} in ${d.start.name}${dark ? ' through smugglers. They set' : '. The caravan sets'} out for ${news.place(d.goal.hex)}.${by}` });
  return { ...setCaravans(stock(pay(s, d.to, -d.price), d.start.id, { [d.ware]: -load[d.ware]! }), [...caravansOf(s), c]), nextId: s.nextId + 1 };
}

/** The way that is left, or a new one when it no longer goes through, by road or by sea, whichever is cheaper. Null when there is none. */
function wayOf(l: Land, s: CampaignState, c: Caravan): Caravan | null {
  const open = theirLand(s, c), who = drives(s, c.from), aboard = isAfloat(c), { ship: _, ...bare } = c;
  // It goes on as planned. When what it was sent for is gone from there, such as a foundry the city lost to an enemy, it looks for another, and with none it goes on too.
  const goals = goalsFor(l, s, c.to, wareOf(c.load)), goes = holderOf(s, l.placeById.get(c.goal)!) === c.to && goesThrough(l, s, c, open);
  if (goes && (!goals.length || goals.some(p => p.id === c.goal))) return c;
  const map = roadsFor(l, s, c), cost = aboard ? new Map<string, number>() : reach(map, c.hex, Infinity, who), sea = waysBySea(l, s, c), by = aboard ? sea?.afloat(c.hex) : sea?.overland(c.hex);
  let best: { goal: Place; weight: number; passage?: Passage } | undefined;
  for (const goal of goals) {
    const road = cost.get(goal.hex), passage = by?.(goal.hex);
    if (road !== undefined && (!best || road * l.freight < best.weight)) best = { goal, weight: road * l.freight };
    if (passage && (!best || passage.cost * l.freight + passage.water < best.weight)) best = { goal, weight: passage.cost * l.freight + passage.water, passage };
  }
  if (!best) return goes ? c : null;
  const { goal, passage } = best;
  return { ...bare, goal: goal.id, way: passage?.hexes() ?? findPath(map, c.hex, goal.hex, who)!.hexes.slice(1), ...(passage?.ship.length && { ship: passage.ship }) };
}
/** Whether every step of the way is still open: on land by the rule for roads, at sea by the mouths, and the harbors still in their hands. */
function goesThrough(l: Land, s: CampaignState, c: Caravan, open: (region: string) => boolean): boolean {
  const who = drives(s, c.from), held = (hex: string, f: FactionCode): boolean => holds(s, l.water.portAt.get(hex)!) === f, land = c.ship?.at(-1);
  if (land && !(held(land, c.to) && (isAfloat(c) || held(c.ship![0]!, c.from)))) return false;
  let at = c.hex, aboard = isAfloat(c);
  return c.way.every(h => {
    const from = at, sea = aboard || (c.ship?.length === 2 && from === c.ship[0]);
    at = h; aboard = sea && h !== land;
    return sea ? mayEnter(l.water, s, c.from, h) || mayEnter(l.water, s, c.to, h) : open(l.regionOf.get(h)!) && Number.isFinite(stepCost(l.map, from, h, who));
  });
}

function moveOn(l: Land, start: CampaignState, c: Caravan, news?: News): { s: CampaignState; left?: Caravan } {
  let s = start;
  const mine = c.from === s.player || c.to === s.player, text = loadText(c.load), tell = (fate: CampaignEvent['fate'] & string, hex: string, words: string): void => news?.add({ kind: 'caravan', fate, faction: fate === 'raided' ? s.player : c.to, hex, caravan: c.id, text: words });
  const danger = dangers(l, s, c, false), waters = c.ship ? pirates(l, s, c, false) : new Map<string, CampaignFleet>(), next = wayOf(l, s, c), season = seasonOf(s.turn);
  /** Who would take it where it is after so many hexes of its way: an army on land, a fleet at sea. */
  const foe = (x: Caravan): CampaignArmy | CampaignFleet | undefined => (isAfloat(x) ? waters : danger).get(x.hex);
  const what = (x: Caravan): string => (isAfloat(x) ? 'ship' : 'caravan'), where = (x: Caravan): string => (!news ? '' : isAfloat(x) ? atSea(l, news, x.hex) : news.at(x.hex)), goalName = (): string => news?.place(l.placeById.get(c.goal)!.hex) ?? '';
  const lost = (x: Caravan, a: CampaignArmy | CampaignFleet): { s: CampaignState } => {
    const to = held(l, s, a.faction).reduce<Place | undefined>((p, q) => (p && apart(p.hex, x.hex) <= apart(q.hex, x.hex) ? p : q), undefined);
    if (to) s = stock(s, to.id, c.load);
    if (a.faction === s.player) tell('raided', x.hex, `The ${a.name} takes a ${what(x)} of ${FACTION_NAMES[c.from]}${c.to === c.from ? '' : ` bound for ${FACTION_NAMES[c.to]}`} ${where(x)}. Its ${text} ${to ? `goes to ${to.name}` : 'is lost'}.`);
    // He knows where his caravan was, but only whom he can see.
    else if (mine) tell('taken', x.hex, `The ${what(x)} with ${text} for ${goalName()} is taken ${where(x)}${eyes(l, s)(a.hex) ? ` by the ${a.name}` : ''}.`);
    return { s };
  };
  const here = foe(c);
  if (here) return lost(c, here);
  if (!next) {
    const home = l.placeById.get(c.start)!;
    s = pay(s, c.to, c.paid ?? 0);
    if (holderOf(s, home) === c.from) s = stock(s, home.id, c.load);
    if (mine) tell('turns back', c.hex, `The ${what(c)} with ${text} finds no open ${isAfloat(c) ? 'way' : 'road'} ${where(c)} and turns back.${c.to === s.player && c.paid ? ` You have your ${c.paid} coin again.` : ''}`);
    return { s };
  }
  const { goes, out, waits } = stage(l, next, season);
  for (let i = 1; i <= goes; i++) { const at = moved(next, i), a = foe(at); if (a) return lost(at, a); }
  const at = moved(next, goes);
  // The accounts do not know the weather, so nobody reads in them whether a ship will sink.
  if (out && news) {
    const storm = founders(l, s, out, TRADE_SHIP.hull);
    s = storm.s;
    if (storm.sinks) {
      // Where it was last at sea, if it would be ashore by now.
      let k = goes;
      while (k && !isAfloat(moved(next, k))) k--;
      const there = moved(next, k);
      if (mine) tell('sunk', there.hex, `The ship with ${text} for ${goalName()} is lost in a winter storm ${where(there)}.`);
      return { s };
    }
  }
  if (waits && goes && mine) news?.add({ kind: 'caravan', hex: at.hex, caravan: c.id, text: season === 'winter' ? `The caravan with ${text} has reached its harbor ${where(at)}. The winter is over, and its ship can sail.` : `The caravan with ${text} waits ${where(at)} until the winter is over. Its ship sails in spring.` });
  if (at.way.length) return { s, left: at };
  s = stock(s, next.goal, c.load);
  if (c.from !== c.to) s = pay(s, c.from, worth(c.load));
  if (c.to === s.player) tell('arrives', at.hex, `${c.smugglers ? 'Smugglers bring' : 'A caravan brings'} ${text} to ${l.placeById.get(next.goal)!.name}.`);
  else if (c.from === s.player) tell('arrives', at.hex, `${FACTION_NAMES[c.to]} has its ${text}${c.smugglers ? ' from the smugglers' : ''}, and pays ${worth(c.load)} coin.`);
  return { s };
}
/** What the seller gets. */
const worth = (g: Goods): number => (Object.keys(WARES) as Ware[]).reduce((n, k) => n + WARES[k].coin * Math.floor((g[k] ?? 0) / WARES[k].batch), 0);

/** `news` is missing when the accounts only want to know what it will bring. */
export function tradeTurn(l: Land, start: CampaignState, news?: News): { s: CampaignState; trade: Trade } {
  let s = start;
  const coin = (): number => s.economy!.treasury[s.player].coin, had = coin(), going = caravansOf(s);
  for (const f of [s.player, ...FACTIONS.filter(x => x !== s.player)]) for (const want of [forBronze, forForges]) {
    // No load is free, so with nothing over there is no need to look for ways.
    if (s.economy!.treasury[f].coin <= METAL_RESERVE || s.out?.[f] !== undefined) break;
    const d = affordable(s, f, want(l, s, f)); if (d) s = sendFor(l, s, d, news);
  }
  const bought = coin() - had, set = caravansOf(s).slice(going.length), left: Caravan[] = [];
  for (const c of going) { const done = moveOn(l, s, c, news); s = done.s; if (done.left) left.push(done.left); }
  const sold = coin() - had - bought;
  const due = setCaravans(s, [...left, ...set]), done = workAll(l, due);
  if (news) firsts(l, due, done.shops, news);
  return { s: done.s, trade: { bought, sold } };
}
/** His smiths make arms or armor, and he has none anywhere yet. */
function firsts(l: Land, s: CampaignState, shops: Shops, news: News): void {
  const f = s.player, places = held(l, s, f);
  for (const good of PIECES) {
    const p = places.find(x => shops.get(x.id)?.some(w => w.makes[good]));
    if (!p || owned(l, s, f, good) || [...s.armies, ...aboard(s)].some(a => a.faction === f && a.units.some(u => u.kit?.[good])) || places.some(x => garrisonOf(s, x.id).some(u => u.kit?.[good])) || s.economy!.training.some(t => t.kit?.[good] && holderOf(s, l.placeById.get(t.place)!) === f)) continue;
    const n = shops.get(p.id)!.reduce((k, w) => k + (w.makes[good] ?? 0), 0);
    news.add({ kind: 'works', works: 'first', good, hex: p.hex, place: p.id, text: `Your smiths in ${p.name} make the first ${good}: ${n === 1 ? 'one' : n} for your men.` });
  }
}
/** The same as far as the player knows: without the armies, the fleets and the caravans that he cannot see. */
export function expected(l: Land, s: CampaignState): { s: CampaignState; trade: Trade } {
  const see = eyes(l, s), mine = (f: FactionCode): boolean => f === s.player;
  return tradeTurn(l, setCaravans({ ...s, armies: s.armies.filter(a => mine(a.faction) || see(a.hex)), ...(s.fleets && { fleets: s.fleets.filter(f => mine(f.faction) || see(f.hex)) }) }, caravansOf(s).filter(c => mine(c.from) || mine(c.to))));
}
