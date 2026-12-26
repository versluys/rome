// The tin road (#257): who sends for metal, by which road, what it costs, and what becomes of the caravan.
// At the end of a turn, in this order: every faction that is short of bronze sends for one load (the player first,
// so that his accounts are exact), the caravans already on the road go on, and the mines and smiths work (metal.ts).
//   - Metal goes by road, through land of the seller and the buyer only, or part of the way by ship where that is cheaper (cargo.ts).
//   - A new caravan goes round an army it would lose to. One on its way does not know, and is taken.
//   - The buyer pays metal and freight when it sets out. The seller has his coin when it is there.
//   - Whoever holds the Columbia mouth or the Golden Gate decides what metal passes (Eric, Dec 22). Without that Tallas would
//     have its tin by sea and leave the desert empty.
import { FACTION_NAMES, FACTIONS, seasonOf, type CampaignArmy, type CampaignEvent, type CampaignFleet, type CampaignState, type Caravan, type Goods } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, reach, stepCost, type March, type MarchMap } from '../shared/march';
import { groundOf } from './blocks';
import { isAfloat, moved, pirates, shipping, stage, type Passage, type Shipping } from './cargo';
import { change, held, pay } from './economy';
import { apart, type Land, type Place } from './land';
import { fieldsBronze, METALS, mined, stock, storeOf, workAll, type Metal } from './metal';
import { atSea } from './fleets';
import type { News } from './news';
import { holderOf, withPlayer } from './places';
import { roadMap } from './roads';
import { BATCH, BATCH_COIN, BRONZE_AIM, FREIGHT_PER_COIN, LOAD, METAL_RESERVE, MINE_METAL, SELL_KEEPS, TRADE_SHIP } from './rules';
import { eyes } from './sight';
import { holds, mayEnter } from './water';
import { founders } from './weather';

type Pair = Pick<Caravan, 'from' | 'to'>;
export const other = (m: Metal): Metal => (m === 'tin' ? 'copper' : 'tin');
export const caravansOf = (s: CampaignState): readonly Caravan[] => s.economy?.caravans ?? [];
/** "4 tin", "6 copper and 2 tin". */
export const loadText = (g: Goods): string => (['copper', 'tin', 'bronze'] as const).filter(k => g[k]).map(k => `${g[k]} ${k}`).join(' and ');

/** A faction sells to everybody, but not to one it has shut out, and a steward not to anybody who holds a place that was his. */
export const sells = (l: Land, s: CampaignState, from: FactionCode, to: FactionCode): boolean =>
  !s.economy?.shut?.[from]?.includes(to) && !(from !== s.player && from !== to && l.places.some(p => p.home === from && holderOf(s, p) === to));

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
  const foes = s.armies.filter(a => !theirs(a.faction) && (withPlayer(s, a.faction, c.from) || withPlayer(s, a.faction, c.to)) && (!see || see(a.hex)));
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

// ---- Sending for metal ----

/** Places where a metal can be made into bronze: the other one is mined there. */
const smithies = (l: Land, s: CampaignState, f: FactionCode, metal: Metal): Place[] => held(l, s, f).filter(p => mined(l, s, p, other(metal)) > 0);
/** Bronze a faction has, with what its metal will make and what is on the road to it. */
export function bronzeOf(l: Land, s: CampaignState, f: FactionCode): number {
  let n = 0;
  for (const p of held(l, s, f)) {
    const has = storeOf(s, p.id), tin = mined(l, s, p, 'copper') > 0, copper = mined(l, s, p, 'tin') > 0;
    n += (has.bronze ?? 0) + BATCH.bronze * Math.max(tin ? has.tin ?? 0 : 0, copper ? Math.floor((has.copper ?? 0) / BATCH.copper) : 0);
  }
  for (const c of caravansOf(s)) if (c.to === f) n += BATCH.bronze * ((c.load.tin ?? 0) / BATCH.tin + Math.floor((c.load.copper ?? 0) / BATCH.copper));
  return n;
}

export interface Deal extends Pair { readonly start: Place; readonly goal: Place; readonly metal: Metal; readonly batches: number; readonly price: number; /** Part of the way is by sea. */ readonly passage?: Passage }
/** The cheapest way for a faction to get up to so many batches of a metal, for each one that sells it. By sea only when that costs less than every road. */
export function offers(l: Land, s: CampaignState, to: FactionCode, metal: Metal, want: number): Deal[] {
  const goals = smithies(l, s, to, metal);
  if (!goals.length) return [];
  return FACTIONS.flatMap((from): Deal[] => {
    if (from !== to && !sells(l, s, from, to)) return [];
    // Who arms his own men with bronze sells from his large mines only. The small ones are for himself.
    const own = from !== to && fieldsBronze(from), keeps = own ? SELL_KEEPS : 0, // A steward sells no metal of mines he has taken from others, nor what he finds in a store (#342). Else Tallas would have tin from whoever holds a mine of Almadena's (Eric, Dec 22: it comes from Almadena).
      sources = held(l, s, from).filter(p => (from === to || from === s.player || (p.home === from && mined(l, s, p, metal) > 0)) && (own ? mined(l, s, p, metal) >= MINE_METAL[metal].major : storeOf(s, p.id)[metal]));
    const loads = sources.map(start => ({ start, batches: Math.min(want, Math.floor((storeOf(s, start.id)[metal] ?? 0) / BATCH[metal]) - keeps) })).filter(x => x.batches >= LOAD[0]);
    let best: Deal | undefined;
    if (!loads.length) return [];
    const offer = (start: Place, goal: Place, batches: number, cost: number, passage?: Passage): void => {
      const d: Deal = { from, to, start, goal, metal, batches, price: (from === to ? 0 : batches * BATCH_COIN) + freight(l, cost, batches * BATCH[metal], passage?.water), ...(passage && { passage }) };
      if (!best || d.price * best.batches < best.price * d.batches) best = d;
    };
    const map = roadsFor(l, s, { from, to }), sea = waysBySea(l, s, { from, to });
    for (const { start, batches } of loads) {
      const cost = reach(map, start.hex, Infinity, drives(s, from));
      for (const goal of goals) { const c = goal === start ? undefined : cost.get(goal.hex); if (c !== undefined) offer(start, goal, batches, c); }
    }
    if (sea) for (const { start, batches } of loads) {
      const by = sea.overland(start.hex);
      for (const goal of goals) { const p = goal === start ? undefined : by(goal.hex); if (p) offer(start, goal, batches, p.cost, p); }
    }
    return best ? [best] : [];
  });
}
/** A faction that is in its own list of whom it shuts out buys nothing. Its own mines still send to its own smiths. */
export const buysMetal = (s: CampaignState, f: FactionCode): boolean => !s.economy?.shut?.[f]?.includes(f);
/** What a faction sends for at the end of this turn, if anything. The same rule for the player and the stewards. */
export function deal(l: Land, s: CampaignState, f: FactionCode): Deal | undefined {
  const best = cheapest(l, s, f);
  return best && s.economy!.treasury[f].coin - best.price >= METAL_RESERVE ? best : undefined;
}
/** Whether a faction is short of bronze, and by how many batches. */
const wanted = (l: Land, s: CampaignState, f: FactionCode): number => (fieldsBronze(f) ? Math.min(LOAD[1], Math.ceil((BRONZE_AIM - bronzeOf(l, s, f)) / BATCH.bronze)) : 0);
function cheapest(l: Land, s: CampaignState, f: FactionCode): Deal | undefined {
  const want = wanted(l, s, f);
  if (want < LOAD[0]) return undefined;
  return METALS.flatMap(m => offers(l, s, f, m, want)).filter(d => d.from === f || buysMetal(s, f)).reduce<Deal | undefined>((a, b) => (a && a.price * b.batches <= b.price * a.batches ? a : b), undefined);
}
/** Why the player's cities send for nothing at the end of this turn. */
export function idle(l: Land, s: CampaignState): string | undefined {
  const f = s.player;
  if (!fieldsBronze(f)) return undefined;
  if (wanted(l, s, f) < LOAD[0]) return 'Your cities have bronze enough.';
  const best = cheapest(l, s, f);
  if (!best) return buysMetal(s, f) ? 'Nobody you can reach has metal to sell you.' : 'You have told your cities to buy none.';
  return s.economy!.treasury[f].coin - best.price >= METAL_RESERVE ? undefined : `The next load costs ${best.price} coin. Your cities send for it once that leaves ${METAL_RESERVE} in your treasury.`;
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
  const way = d.passage?.hexes() ?? findPath(roadsFor(l, s, d), d.start.hex, d.goal.hex, drives(s, d.from))!.hexes.slice(1), load: Goods = { [d.metal]: d.batches * BATCH[d.metal] }, ship = d.passage?.ship;
  const by = ship && news ? ` It goes by ship from ${harbor(l, news, ship[0]!)} to ${harbor(l, news, ship[1]!)}.` : '';
  const c: Caravan = { id: s.nextId, from: d.from, to: d.to, load, start: d.start.id, goal: d.goal.id, hex: d.start.hex, way, paid: d.price, ...(ship && { ship }) };
  if (d.to === s.player) news?.add({ kind: 'caravan', fate: 'sets out', hex: c.hex, caravan: c.id, text: `A caravan with ${loadText(load)} sets out from ${news.place(c.hex)} for ${d.goal.name}. It costs ${d.price} coin.${by}` });
  else if (d.from === s.player) news?.add({ kind: 'caravan', fate: 'sets out', hex: c.hex, caravan: c.id, text: `${FACTION_NAMES[d.to]} buys ${loadText(load)} in ${d.start.name}. The caravan sets out for ${news.place(d.goal.hex)}.${by}` });
  return { ...setCaravans(stock(pay(s, d.to, -d.price), d.start.id, { [d.metal]: -load[d.metal]! }), [...caravansOf(s), c]), nextId: s.nextId + 1 };
}

/** The way that is left, or a new one when it no longer goes through, by road or by sea, whichever is cheaper. Null when there is none. */
function wayOf(l: Land, s: CampaignState, c: Caravan): Caravan | null {
  const open = theirLand(s, c), who = drives(s, c.from), aboard = isAfloat(c), { ship: _, ...bare } = c;
  if (holderOf(s, l.placeById.get(c.goal)!) === c.to && goesThrough(l, s, c, open)) return c;
  const map = roadsFor(l, s, c), cost = aboard ? new Map<string, number>() : reach(map, c.hex, Infinity, who), sea = waysBySea(l, s, c), by = aboard ? sea?.afloat(c.hex) : sea?.overland(c.hex);
  let best: { goal: Place; weight: number; passage?: Passage } | undefined;
  for (const goal of smithies(l, s, c.to, c.load.tin ? 'tin' : 'copper')) {
    const road = cost.get(goal.hex), passage = by?.(goal.hex);
    if (road !== undefined && (!best || road * l.freight < best.weight)) best = { goal, weight: road * l.freight };
    if (passage && (!best || passage.cost * l.freight + passage.water < best.weight)) best = { goal, weight: passage.cost * l.freight + passage.water, passage };
  }
  if (!best) return null;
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
  const mine = c.from === s.player || c.to === s.player, text = loadText(c.load), tell = (fate: CampaignEvent['fate'] & string, hex: string, words: string): void => news?.add({ kind: 'caravan', fate, hex, caravan: c.id, text: words });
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
  if (waits && goes && mine) news?.add({ kind: 'caravan', hex: at.hex, caravan: c.id, text: `The caravan with ${text} waits ${where(at)} until the winter is over. Its ship sails in spring.` });
  if (at.way.length) return { s, left: at };
  s = stock(s, next.goal, c.load);
  if (c.from !== c.to) s = pay(s, c.from, worth(c.load));
  if (c.to === s.player) tell('arrives', at.hex, `A caravan brings ${text} to ${l.placeById.get(next.goal)!.name}.`);
  else if (c.from === s.player) tell('arrives', at.hex, `${FACTION_NAMES[c.to]} has its ${text}, and pays ${worth(c.load)} coin.`);
  return { s };
}
/** What the seller gets. */
const worth = (g: Goods): number => BATCH_COIN * ((g.tin ?? 0) / BATCH.tin + Math.floor((g.copper ?? 0) / BATCH.copper));

/** `news` is missing when the accounts only want to know what it will bring. */
export function tradeTurn(l: Land, start: CampaignState, news?: News): { s: CampaignState; trade: Trade } {
  let s = start;
  const coin = (): number => s.economy!.treasury[s.player].coin, had = coin(), going = caravansOf(s);
  for (const f of [s.player, ...FACTIONS.filter(x => x !== s.player)]) { const d = deal(l, s, f); if (d) s = sendFor(l, s, d, news); }
  const bought = coin() - had, set = caravansOf(s).slice(going.length), left: Caravan[] = [];
  for (const c of going) { const done = moveOn(l, s, c, news); s = done.s; if (done.left) left.push(done.left); }
  const sold = coin() - had - bought;
  return { s: workAll(l, setCaravans(s, [...left, ...set])), trade: { bought, sold } };
}
/** The same as far as the player knows: without the armies, the fleets and the caravans that he cannot see. */
export function expected(l: Land, s: CampaignState): { s: CampaignState; trade: Trade } {
  const see = eyes(l, s), mine = (f: FactionCode): boolean => f === s.player;
  return tradeTurn(l, setCaravans({ ...s, armies: s.armies.filter(a => mine(a.faction) || see(a.hex)), ...(s.fleets && { fleets: s.fleets.filter(f => mine(f.faction) || see(f.hex)) }) }, caravansOf(s).filter(c => mine(c.from) || mine(c.to))));
}
