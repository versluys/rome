// What the player sees of the tin road (#257): caravans, roads and partners. Everything here is worked out from the
// armies and the caravans in his sight, so no answer hints at one that is hidden.
import { FACTION_NAMES, FACTIONS, type CampaignState, type CaravanView, type TradeApi, type TradeRoad } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { findPath, stepCost, turnStops, type MarchMap, type Path } from '../shared/march';
import { buysMetal, caravansOf, dangers, drives, freight, offers, other, sells } from './caravans';
import { change, held } from './economy';
import type { Land, Place } from './land';
import { fieldsBronze, METALS, mined, type Metal } from './metal';
import { roadMap } from './roads';
import { BATCH, LOAD, ROAD_NAMES } from './rules';
import { eyes } from './sight';

type Partner = ReturnType<TradeApi['partners']>[number];

/** The order `trade`. Words when refused. */
export function openTo(s: CampaignState, to: FactionCode, open: boolean): CampaignState | string {
  const now = s.economy!.shut ?? {}, his = now[s.player] ?? [];
  if (!FACTIONS.includes(to)) return 'Pick one of the factions.';
  if (to === s.player && open !== his.includes(to)) return open ? 'Your cities buy metal already.' : 'Your cities buy no metal already.';
  if (open !== his.includes(to)) return open ? `You sell to ${FACTION_NAMES[to]} already.` : `You sell nothing to ${FACTION_NAMES[to]} already.`;
  return change(s, { shut: { ...now, [s.player]: FACTIONS.filter(f => (f === to ? !open : his.includes(f))) } });
}

const turnsOf = (l: Land, p: Path): number => turnStops(p, l.map.rules.allowance, l.map.rules.allowance).length;

export function viewCaravans(l: Land, s: CampaignState): ReturnType<TradeApi['caravans']> {
  const see = eyes(l, s), out = new Map<number, CaravanView>();
  for (const c of caravansOf(s)) {
    const mine = c.from === s.player || c.to === s.player, near = see(c.hex);
    if (!mine && !near) continue;
    const { id, from, to, hex, load, way } = c;
    // The way of his own as it was planned. How long it still takes, if nothing stops it.
    let total = 0;
    const costs = [0, ...way.map((h, i) => (total += stepCost(l.map, i ? way[i - 1]! : hex, h, drives(s, from))))];
    out.set(id, { id, from, to, hex, mine, ...((mine || near === 'full') && { load }), ...(mine && { way, ...(Number.isFinite(total) && { turns: turnsOf(l, { hexes: [hex, ...way], costs, total }) }) }) });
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

/** The roads between one faction's tin and another's copper: the cheapest, then the cheapest that keeps out of the region the first runs through longest, and so on. */
function between(l: Land, s: CampaignState, tin: FactionCode, copper: FactionCode): TradeRoad[] {
  const start = richest(l, s, tin, 'tin'), goals = held(l, s, copper).filter(p => mined(l, s, p, 'copper')), out: TradeRoad[] = [], closed = new Set<string>();
  if (!start) return out;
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
  // Two ways that share a name are one road: the first of them that is open.
  const one = out.filter((r, i) => (r.cut ? !out.some((x, j) => x.name === r.name && (!x.cut || j < i)) : out.findIndex(x => x.name === r.name && !x.cut) === i)), goes = (from: FactionCode, to: FactionCode): boolean => fieldsBronze(to) && buysMetal(s, to) && sells(l, s, from, to), first = goes(tin, copper) || goes(copper, tin) ? one.find(r => !r.cut) : undefined;
  return one.map(r => ({ ...r, used: r === first }));
}
export function tradeRoads(l: Land, s: CampaignState): readonly TradeRoad[] {
  const all = FACTIONS.filter(f => f !== s.player).flatMap(f => [...between(l, s, f, s.player), ...between(l, s, s.player, f)]);
  return [...all.filter(r => r.used), ...all.filter(r => !r.used)];
}

export function partners(l: Land, s: CampaignState): readonly Partner[] {
  const f = s.player, mines = (x: FactionCode, m: Metal): boolean => held(l, s, x).some(p => mined(l, s, p, m));
  return FACTIONS.filter(x => x !== f).map((x): Partner => {
    const buys = sells(l, s, x, f), prices: Partial<Record<Metal, number>> = {}, use = METALS.filter(m => mines(x, m) && mines(f, other(m)));
    for (const m of use) { const d = offers(l, s, f, m, LOAD[1]).find(o => o.from === x); if (d) prices[m] = d.price; }
    const why = !buys ? `${FACTION_NAMES[x]} sells you nothing.` : !use.length ? `${FACTION_NAMES[x]} has no metal that your own would make bronze with.` : !fieldsBronze(f) ? 'None of your men are armed with bronze, so your cities do not send for metal.' : !Object.keys(prices).length ? `No load of their ${use.join(' or ')} is ready, or no road to you is open.` : '';
    return { faction: x, sells: sells(l, s, f, x), buys, prices, ...(why && { why }) };
  });
}
