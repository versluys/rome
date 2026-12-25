// The tin road (#257): who sends for metal, by which road, what it costs, and what becomes of the caravan.
// At the end of a turn, in this order: every faction that is short of bronze sends for one load (the player first,
// so that his accounts are exact), the caravans already on the road go on, and the mines and smiths work (metal.ts).
//   - Metal goes by road, through land of the seller and the buyer only.
//   - A new caravan goes round an army it would lose to. One on its way does not know, and is taken.
//   - The buyer pays metal and freight when it sets out. The seller has his coin when it is there.
// NOTHING GOES BY WATER YET. When trade fleets come, their ways belong in `offers`, next to `roadsFor`, and have to ask
// who holds each passage (`passages` and `holds` in water.ts): whoever holds the Columbia mouth or the Golden Gate
// decides what metal passes (Eric, Dec 22). Without that Tallas would have its tin by sea and leave the desert empty.
import { FACTION_NAMES, FACTIONS, seasonOf, type CampaignArmy, type CampaignEvent, type CampaignState, type Caravan, type Goods } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, reach, stepCost, type March, type MarchMap } from '../shared/march';
import { groundOf } from './blocks';
import { change, held, pay } from './economy';
import { apart, type Land, type Place } from './land';
import { fieldsBronze, METALS, mined, stock, storeOf, workAll, type Metal } from './metal';
import type { News } from './news';
import { atWar, holderOf } from './places';
import { BATCH, BATCH_COIN, BRONZE_AIM, FREIGHT_PER_COIN, LOAD, METAL_RESERVE, MINE_METAL, SELL_KEEPS } from './rules';
import { eyes } from './sight';

type Pair = Pick<Caravan, 'from' | 'to'>;
export const other = (m: Metal): Metal => (m === 'tin' ? 'copper' : 'tin');
export const caravansOf = (s: CampaignState): readonly Caravan[] => s.economy?.caravans ?? [];
/** "4 tin", "6 copper and 2 tin". */
export const loadText = (g: Goods): string => (['copper', 'tin', 'bronze'] as const).filter(k => g[k]).map(k => `${g[k]} ${k}`).join(' and ');

/** A faction sells to everybody, but not to one it has shut out, and a steward not to a player who holds a place that was his. */
export const sells = (l: Land, s: CampaignState, from: FactionCode, to: FactionCode): boolean =>
  !s.economy?.shut?.[from]?.includes(to) && !(to === s.player && from !== to && l.places.some(p => p.home === from && holderOf(s, p) === to));

// ---- Roads ----

const roads = new WeakMap<Land, ReadonlySet<string>>();
const roadHexes = (l: Land): ReadonlySet<string> => { let on = roads.get(l); if (!on) roads.set(l, on = new Set([...l.map.road.keys()].flatMap(k => k.split('|')))); return on; };
/** The march map with nothing in it but roads through regions that are open. What a step costs stays the shared rule. */
export const roadMap = (l: Land, open: (region: string) => boolean, shut?: ReadonlyMap<string, unknown>): MarchMap =>
  ({ ...l.map, parts: new Map([...roadHexes(l)].flatMap(h => { const p = l.map.parts.get(h); return p && open(l.regionOf.get(h)!) && !shut?.has(h) ? [[h, p] as const] : []; })) });
/** Whoever drives the caravan goes as well over each kind of ground as his armies do. */
export const drives = (s: CampaignState, from: FactionCode): March => ({ season: seasonOf(s.turn), faction: from });
export const freight = (l: Land, cost: number, units: number): number => Math.ceil((units * cost * l.freight) / FREIGHT_PER_COIN);

/**
 * Hexes where an army would take the caravan, and which army. An army of neither side takes it on the ground it holds,
 * if it is at war with one of them. Not where an army of theirs holds the same ground, nor inside a place of theirs.
 * `known`: only the armies the player sees. Every plan asks for that, so that no plan gives a hidden army away.
 */
export function dangers(l: Land, s: CampaignState, c: Pair, known: boolean): ReadonlyMap<string, CampaignArmy> {
  const see = known ? eyes(l, s) : null, out = new Map<string, CampaignArmy>(), theirs = (f: FactionCode): boolean => f === c.from || f === c.to;
  const foes = s.armies.filter(a => !theirs(a.faction) && (atWar(s, a.faction, c.from) || atWar(s, a.faction, c.to)) && (!see || see(a.hex)));
  for (const a of foes) for (const h of groundOf(l, s, a)) if (!out.has(h)) out.set(h, a);
  // An escort counts for a plan only when the player sees it too.
  if (out.size) for (const a of s.armies) if (theirs(a.faction) && (!see || see(a.hex))) for (const h of groundOf(l, s, a)) if (!foes.some(x => x.hex === h)) out.delete(h);
  for (const h of [...out.keys()]) { const p = l.placeAt.get(h); if (p && theirs(holderOf(s, p))) out.delete(h); }
  return out;
}
const theirLand = (s: CampaignState, c: Pair) => (region: string): boolean => s.regions[region] === c.from || s.regions[region] === c.to;
export const roadsFor = (l: Land, s: CampaignState, c: Pair): MarchMap => roadMap(l, theirLand(s, c), dangers(l, s, c, true));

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

export interface Deal extends Pair { readonly start: Place; readonly goal: Place; readonly metal: Metal; readonly batches: number; readonly price: number }
/** The cheapest way for a faction to get up to so many batches of a metal, for each one that sells it. */
export function offers(l: Land, s: CampaignState, to: FactionCode, metal: Metal, want: number): Deal[] {
  const goals = smithies(l, s, to, metal);
  if (!goals.length) return [];
  return FACTIONS.flatMap((from): Deal[] => {
    if (from !== to && !sells(l, s, from, to)) return [];
    // Who arms his own men with bronze sells from his large mines only. The small ones are for himself.
    const own = from !== to && fieldsBronze(from), keeps = own ? SELL_KEEPS : 0, sources = held(l, s, from).filter(p => (own ? mined(l, s, p, metal) >= MINE_METAL[metal].major : storeOf(s, p.id)[metal]));
    let map: MarchMap | undefined, best: Deal | undefined;
    for (const start of sources) {
      const batches = Math.min(want, Math.floor((storeOf(s, start.id)[metal] ?? 0) / BATCH[metal]) - keeps);
      if (batches < LOAD[0]) continue;
      const cost = reach(map ??= roadsFor(l, s, { from, to }), start.hex, Infinity, drives(s, from));
      for (const goal of goals) {
        const c = goal === start ? undefined : cost.get(goal.hex);
        if (c === undefined) continue;
        const d: Deal = { from, to, start, goal, metal, batches, price: (from === to ? 0 : batches * BATCH_COIN) + freight(l, c, batches * BATCH[metal]) };
        if (!best || d.price * best.batches < best.price * d.batches) best = d;
      }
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

function sendFor(l: Land, s: CampaignState, d: Deal, news?: News): CampaignState {
  const way = findPath(roadsFor(l, s, d), d.start.hex, d.goal.hex, drives(s, d.from))!.hexes, load: Goods = { [d.metal]: d.batches * BATCH[d.metal] };
  const c: Caravan = { id: s.nextId, from: d.from, to: d.to, load, start: d.start.id, goal: d.goal.id, hex: d.start.hex, way: way.slice(1), paid: d.price };
  if (d.to === s.player) news?.add({ kind: 'caravan', fate: 'sets out', hex: c.hex, caravan: c.id, text: `A caravan with ${loadText(load)} sets out from ${news.place(c.hex)} for ${d.goal.name}. It costs ${d.price} coin.` });
  else if (d.from === s.player) news?.add({ kind: 'caravan', fate: 'sets out', hex: c.hex, caravan: c.id, text: `${FACTION_NAMES[d.to]} buys ${loadText(load)} in ${d.start.name}. The caravan sets out for ${news.place(d.goal.hex)}.` });
  return { ...setCaravans(stock(pay(s, d.to, -d.price), d.start.id, { [d.metal]: -load[d.metal]! }), [...caravansOf(s), c]), nextId: s.nextId + 1 };
}

/** The way that is left, or a new one when it no longer goes through. Null when there is none. */
function wayOf(l: Land, s: CampaignState, c: Caravan): { goal: Place; way: readonly string[] } | null {
  const goal = l.placeById.get(c.goal)!, open = theirLand(s, c), who = drives(s, c.from);
  if (holderOf(s, goal) === c.to && c.way.every((h, i) => open(l.regionOf.get(h)!) && Number.isFinite(stepCost(l.map, i ? c.way[i - 1]! : c.hex, h, who)))) return { goal, way: c.way };
  const map = roadsFor(l, s, c), cost = reach(map, c.hex, Infinity, who);
  const best = smithies(l, s, c.to, c.load.tin ? 'tin' : 'copper').filter(p => cost.has(p.hex)).reduce<Place | undefined>((a, b) => (a && cost.get(a.hex)! <= cost.get(b.hex)! ? a : b), undefined);
  return best ? { goal: best, way: findPath(map, c.hex, best.hex, who)!.hexes.slice(1) } : null;
}

function moveOn(l: Land, start: CampaignState, c: Caravan, news?: News): { s: CampaignState; left?: Caravan } {
  let s = start;
  const mine = c.from === s.player || c.to === s.player, text = loadText(c.load), tell = (fate: CampaignEvent['fate'] & string, hex: string, words: string): void => news?.add({ kind: 'caravan', fate, hex, caravan: c.id, text: words });
  const danger = dangers(l, s, c, false), next = wayOf(l, s, c), who = drives(s, c.from), full = l.map.rules.allowance;
  const lost = (hex: string, a: CampaignArmy): { s: CampaignState } => {
    const to = held(l, s, a.faction).reduce<Place | undefined>((x, y) => (x && apart(x.hex, hex) <= apart(y.hex, hex) ? x : y), undefined);
    if (to) s = stock(s, to.id, c.load);
    if (a.faction === s.player) tell('raided', hex, `The ${a.name} takes a caravan of ${FACTION_NAMES[c.to]} ${news?.at(hex)}. Its ${text} ${to ? `goes to ${to.name}` : 'is lost'}.`);
    // He knows where his caravan was, but only whom he can see.
    else if (mine) tell('taken', hex, `The caravan with ${text} for ${news?.place(l.placeById.get(c.goal)!.hex)} is taken ${news?.at(hex)}${eyes(l, s)(a.hex) ? ` by the ${a.name}` : ''}.`);
    return { s };
  };
  if (danger.has(c.hex)) return lost(c.hex, danger.get(c.hex)!);
  if (!next) {
    const home = l.placeById.get(c.start)!;
    s = pay(s, c.to, c.paid ?? 0);
    if (holderOf(s, home) === c.from) s = stock(s, home.id, c.load);
    if (mine) tell('turns back', c.hex, `The caravan with ${text} finds no open road ${news?.at(c.hex)} and turns back.${c.to === s.player && c.paid ? ` You have your ${c.paid} coin again.` : ''}`);
    return { s };
  }
  let hex = c.hex, have = full, i = 0;
  for (; i < next.way.length; i++) {
    const to = next.way[i]!, cost = stepCost(l.map, hex, to, who);
    if (cost > have + 1e-9 && have < full) break;
    if (danger.has(to)) return lost(to, danger.get(to)!);
    have = Math.max(0, have - cost); hex = to;
  }
  if (i < next.way.length) return { s, left: { ...c, goal: next.goal.id, hex, way: next.way.slice(i) } };
  s = stock(s, next.goal.id, c.load);
  if (c.from !== c.to) s = pay(s, c.from, worth(c.load));
  if (c.to === s.player) tell('arrives', hex, `A caravan brings ${text} to ${next.goal.name}.`);
  else if (c.from === s.player) tell('arrives', hex, `${FACTION_NAMES[c.to]} has its ${text}, and pays ${worth(c.load)} coin.`);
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
/** The same as far as the player knows: without the armies and the caravans that he cannot see. */
export function expected(l: Land, s: CampaignState): { s: CampaignState; trade: Trade } {
  const see = eyes(l, s), mine = (f: FactionCode): boolean => f === s.player;
  return tradeTurn(l, setCaravans({ ...s, armies: s.armies.filter(a => mine(a.faction) || see(a.hex)) }, caravansOf(s).filter(c => mine(c.from) || mine(c.to))));
}
