// What the player sees of the tin road (#257): caravans, roads and partners. Everything here is worked out from the
// armies and the caravans in his sight, so no answer hints at one that is hidden.
import { FACTION_NAMES, FACTIONS, seasonOf, type CampaignState, type CaravanView, type TradeApi, type TradeRoad } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, stepCost, turnStops, type MarchMap, type Path } from '../shared/march';
import { buysMetal, caravansOf, dangers, drives, freight, hasForge, needsBronze, idle, nextLoads, offers, other, promised, sells, smuggled, smugglersIn, waysBySea, type Ware } from './caravans';
import { isAfloat, stage, turnsLeft, type Passage } from './cargo';
import { change, held } from './economy';
import type { Land, Place } from './land';
import { METALS, mined, PIECES, type Dug, type Metal } from './metal';
import type { News } from './news';
import { withRelation } from './peace';
import { roadMap } from './roads';
import { BATCH, LOAD, ROAD_NAMES } from './rules';
import { eyes } from './sight';
import { breakWord } from './terms';

type Partner = ReturnType<TradeApi['partners']>[number];

/** The order `trade`. Words when refused. Against what he promised by treaty he may do it all the same, and breaks his word. */
export function openTo(s: CampaignState, to: FactionCode, open: boolean, news: News): CampaignState | string {
  const now = s.economy!.shut ?? {}, his = now[s.player] ?? [];
  if (!FACTIONS.includes(to)) return 'Pick one of the factions.';
  if (to === s.player && open !== his.includes(to)) return open ? 'Your cities buy metal already.' : 'Your cities buy no metal already.';
  const word = promised(s, s.player, to, open);
  if (open !== his.includes(to) && !word) return open ? `You sell to ${FACTION_NAMES[to]} already.` : `You sell nothing to ${FACTION_NAMES[to]} already.`;
  if (word) {
    s = breakWord(s, word, s.turn);
    news.add({ kind: 'treaty', treaty: 'unpaid', faction: s.player, on: word.to, text: `You break your word to ${FACTION_NAMES[word.to]}: you promised to sell ${open ? `${FACTION_NAMES[to]} no` : 'them'} metal. That treaty is over.` });
  }
  return change(s, { shut: { ...now, [s.player]: FACTIONS.filter(f => (f === to ? !open : his.includes(f))) } });
}

const turnsOf = (l: Land, p: Path): number => turnStops(p, l.map.rules.allowance, l.map.rules.allowance).length;

export function viewCaravans(l: Land, s: CampaignState): ReturnType<TradeApi['caravans']> {
  const see = eyes(l, s), out = new Map<number, CaravanView>();
  for (const c of caravansOf(s)) {
    const mine = c.from === s.player || c.to === s.player, near = see(c.hex);
    if (!mine && !near) continue;
    const { id, from, to, hex, load, way, ship } = c, aboard = isAfloat(c) && { afloat: true as const };
    if (mine && ship) {
      const turns = turnsLeft(l, c, seasonOf(s.turn));
      out.set(id, { id, from, to, hex, mine, load, way, ship, ...aboard, ...(turns !== undefined && { turns }), ...(c.ship![0] === hex && stage(l, c, seasonOf(s.turn)).waits && { waits: true as const }) });
      continue;
    }
    // The way of his own as it was planned. How long it still takes, if nothing stops it.
    let total = 0;
    const costs = [0, ...way.map((h, i) => (total += stepCost(l.map, i ? way[i - 1]! : hex, h, drives(s, from))))];
    out.set(id, { id, from, to, hex, mine, ...aboard, ...((mine || near === 'full') && { load }), ...(mine && { way, ...(Number.isFinite(total) && { turns: turnsOf(l, { hexes: [hex, ...way], costs, total }) }) }) });
  }
  return out;
}

/** The place of a faction with the richest mines of a metal. */
const richest = (l: Land, s: CampaignState, f: FactionCode, metal: Metal): Place | undefined => held(l, s, f).filter(p => mined(l, s, p, metal)).reduce<Place | undefined>((a, b) => (a && mined(l, s, a, metal) >= mined(l, s, b, metal) ? a : b), undefined);
/** The regions a road goes through, without the first and the last, the one it stays in longest first. */
function through(l: Land, p: Path): string[] {
  const n = new Map<string, number>(), ends = [p.hexes[0]!, p.hexes[p.hexes.length - 1]!].map(h => l.regionOf.get(h)!);
  for (const h of p.hexes) { const r = l.regionOf.get(h)!; if (!ends.includes(r)) n.set(r, (n.get(r) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(x => x[0]);
}

interface Ways { readonly roads: readonly TradeRoad[]; readonly lanes: readonly TradeRoad[] }
/** The cheapest way that goes by ship, when there is one: when no mouth that others hold is in the way. */
function bySea(l: Land, s: CampaignState, tin: FactionCode, copper: FactionCode, start: Place, goals: readonly Place[]): TradeRoad | undefined {
  const by = waysBySea(l, s, { from: tin, to: copper })?.overland(start.hex), weigh = (p: Passage): number => p.cost * l.freight + p.water;
  const best = goals.flatMap(g => by?.(g.hex) ?? []).reduce<Passage | undefined>((a, b) => (a && weigh(a) <= weigh(b) ? a : b), undefined);
  if (!best) return undefined;
  const way = best.hexes(), turns = turnsLeft(l, { from: tin, hex: start.hex, way, ship: best.ship }, seasonOf(s.turn)), port = (hex: string): string => l.placeById.get(`capital:${l.water.portAt.get(hex)!.region}`)!.name;
  return turns === undefined ? undefined : { id: `${tin}-${copper}:sea`, name: `the sea way between ${port(best.ship[0]!)} and ${port(best.ship[1]!)}`, between: [tin, copper], hexes: [start.hex, ...way], turns, price: freight(l, best.cost, LOAD[1] * BATCH.tin, best.water), used: false, ship: best.ship };
}
/** The roads between one faction's tin and another's copper: the cheapest, then the cheapest that keeps out of the region the first runs through longest, and so on. */
function between(l: Land, s: CampaignState, tin: FactionCode, copper: FactionCode): Ways {
  const start = richest(l, s, tin, 'tin'), goals = held(l, s, copper).filter(p => mined(l, s, p, 'copper')), out: TradeRoad[] = [], closed = new Set<string>();
  if (!start) return { roads: [], lanes: [] };
  const ours = (f: FactionCode | undefined): boolean => f === tin || f === copper, who = drives(s, tin), risk = dangers(l, s, { from: tin, to: copper }, true), region = (id: string) => l.placeById.get(`capital:${id}`)!;
  // Also through land that was theirs, so that a road somebody has cut is still in the list.
  const map = (): MarchMap => roadMap(l, r => !closed.has(r) && (ours(s.regions[r]) || ours(region(r).home)));
  for (let i = 0; i < 3; i++) {
    const m = map(), best = goals.map(g => findPath(m, start.hex, g.hex, who)).reduce<Path | null>((a, b) => (a && (!b || a.total <= b.total) ? a : b), null);
    if (!best) break;
    const via = through(l, best), taken = [...new Set(best.hexes.map(h => l.regionOf.get(h)!))].find(r => !ours(s.regions[r])), foe = best.hexes.map(h => risk.get(h)).find(a => a);
    // Where: the middle of the first stretch that somebody else holds, or the first hex the army shuts.
    const lost = best.hexes.map(h => !ours(s.regions[l.regionOf.get(h)!])), first = lost.indexOf(true), end = lost.indexOf(false, first), at = taken ? best.hexes[(first + (end < 0 ? lost.length : end) - 1) >> 1]! : best.hexes.find(h => risk.has(h));
    const name = ROAD_NAMES.find(([r]) => via.includes(r))?.[1] ?? (via.length ? `the road through ${region(via[0]!).name}` : `the road from ${start.name}`);
    out.push({
      id: `${tin}-${copper}:${via.join('+') || 'direct'}`, name, between: [tin, copper], hexes: best.hexes, turns: turnsOf(l, best), price: freight(l, best.total, LOAD[1] * BATCH.tin), used: false,
      ...(taken ? { cut: `${FACTION_NAMES[s.regions[taken]!]} holds ${region(taken).name}.`, cutAt: at } : foe && { cut: `The ${foe.name} stands on it.`, cutAt: at }),
    });
    if (!via.length) break;
    closed.add(via[0]!);
  }
  const sea = bySea(l, s, tin, copper, start, goals);
  // Two ways that share a name are one road: the first of them that is open.
  const one = out.filter((r, i) => (r.cut ? !out.some((x, j) => x.name === r.name && (!x.cut || j < i)) : out.findIndex(x => x.name === r.name && !x.cut) === i)), goes = (from: FactionCode, to: FactionCode): boolean => needsBronze(l, s, to) && buysMetal(s, to) && sells(l, s, from, to), road = one.find(r => !r.cut), first = goes(tin, copper) || goes(copper, tin) ? (sea && (!road || sea.price < road.price) ? sea : road) : undefined, mark = (r: TradeRoad): TradeRoad => ({ ...r, used: r === first });
  return { roads: one.map(mark), lanes: sea ? [mark(sea)] : [] };
}
/** Every way between one faction's tin and another's copper, by road and by sea. */
export const waysBetween = (l: Land, s: CampaignState, tin: FactionCode, copper: FactionCode): readonly TradeRoad[] => { const { roads, lanes } = between(l, s, tin, copper); return [...roads, ...lanes]; };
/** The roads of the player, or his ways by sea. */
export function tradeRoads(l: Land, s: CampaignState, of: keyof Ways = 'roads'): readonly TradeRoad[] {
  const all = FACTIONS.filter(f => f !== s.player).flatMap(f => [...between(l, s, f, s.player)[of], ...between(l, s, s.player, f)[of]]);
  return [...all.filter(r => r.used), ...all.filter(r => !r.used)];
}

export function partners(l: Land, s: CampaignState, only?: FactionCode): readonly Partner[] {
  const f = s.player, bronze = needsBronze(l, s, f), forge = hasForge(l, s, f), digs = (x: FactionCode, m: Dug): boolean => held(l, s, x).some(p => mined(l, s, p, m));
  return FACTIONS.filter(x => x !== f && (!only || x === only)).map((x): Partner => {
    const buys = sells(l, s, x, f), prices: Partial<Record<Ware, number>> = {}, metals = METALS.filter(m => digs(x, m) && digs(f, other(m)));
    // Arms and armor are listed only while there is a load of them: nobody could say what others have in their stores.
    const use: Ware[] = [...(bronze ? metals : []), ...(forge && digs(x, 'iron') ? ['iron' as const] : [])];
    for (const m of [...use, ...(forge ? PIECES : [])]) { const d = offers(l, s, f, m, LOAD[1], true).find(o => o.from === x); if (d) prices[m] = d.price; }
    const why = s.out?.[x] !== undefined ? `${FACTION_NAMES[x]} is eliminated. Nobody there trades any more.` : !buys ? `${FACTION_NAMES[x]} sells you nothing.` : Object.keys(prices).length ? ''
      : !bronze && !forge ? 'You have no forge, and none of your men are armed with bronze, so your cities do not send for metal.'
      : !use.length ? `${FACTION_NAMES[x]} has no metal that your own would make bronze with${forge ? ', and no iron' : ''}.` : `No load of their ${use.join(' or ')} is ready, or no road to you is open.`;
    const word = promised(s, f, x) ?? promised(s, f, x, true);
    return {
      faction: x, sells: sells(l, s, f, x), buys, prices, ...(why && { why }), ...(s.out?.[x] === undefined && smuggled(s, { from: x, to: f }) && { smugglers: smugglersIn(s, { from: x, to: f }) }),
      ...(word && { word: `You promised ${FACTION_NAMES[word.to]} to sell ${word.not ? `${FACTION_NAMES[x]} no` : 'them'} metal, for ${word.until - s.turn + 1 === 1 ? '1 more turn' : `${word.until - s.turn + 1} more turns`}.` }),
    };
  });
}

/**
 * Why no load from this faction sets out for the player at the end of this turn although it sells to him, or undefined when one
 * does or is on the road. A promise to sell is no delivery (#378): his cities send only for what they lack, and to whoever is cheapest.
 */
export function noLoad(l: Land, s: CampaignState, from: FactionCode): string | undefined {
  const f = s.player, name = FACTION_NAMES[from];
  if (caravansOf(s).some(c => c.from === from && c.to === f)) return undefined;
  const next = nextLoads(l, s), theirs = next.find(x => x.deal.from === from), best = next.find(x => x.goes) ?? next[0];
  if (theirs?.goes) return undefined;
  if (!buysMetal(s, f)) return 'You have told your cities to buy no metal.';
  const why = partners(l, s, from)[0]!.why;
  if (why) return why;
  if (theirs || !best) return idle(l, s) ?? 'Your cities send for nothing now.';
  const { from: by, ware } = best.deal;
  return by === f ? `Your own ${ware} from ${best.deal.start.name} goes first.` : `Your cities buy where it costs least, and that is ${ware} from ${FACTION_NAMES[by]} now, not from ${name}.`;
}
/** The same for a promise he could ask for now, as if they had given it. Begins with what the promise changes. */
export function beforePaying(l: Land, s: CampaignState, from: FactionCode): string | undefined {
  const f = s.player, now = sells(l, s, from, f) && !smuggled(s, { from, to: f });
  if (promised(s, from, f) || promised(s, from, f, true)) return undefined;
  const then = withRelation({ ...s, pacts: [...(s.pacts ?? []), { by: from, to: f, metal: true, until: s.turn }] }, from, f, { stance: 'truce', since: s.turn, until: s.turn });
  const why = noLoad(l, then, from), all = [now && `${FACTION_NAMES[from]} sells to you already. A promise only keeps it from stopping.`, why && `No load would come now. ${why}`].filter(Boolean);
  return all.length ? all.join(' ') : undefined;
}
