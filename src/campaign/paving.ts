// Paved roads (#306; Eric, Dec 21: "dirt to paved" as a campaign action). Every road of the map begins as dirt. Whoever holds both
// capitals at its ends can have it paved. What a step on it costs is in src/shared/march.ts, and `Land.of` gives every state the map
// with its own paved roads in it, so marches, plans, caravans and envoys need to ask nobody. Here are the order, the work, and what the panel shows.
import { FACTION_NAMES, type CampaignState, type PlaceId, type RoadView, type SideId, peopleOf } from '../shared/campaign';
import type { Season } from '../shared/hexmap';
import { stepCost, stepKey, type MarchMap } from '../shared/march';
import { pay } from './economy';
import type { Land, Place, Road } from './land';
import type { News } from './news';
import { holderOf } from './places';
import { besieged } from './recruit';
import { PAVE, STEWARD_COIN, STEWARD_PAVES } from './rules';
import { postsOf, purseOf } from './sides';

export const priceOfRoad = (r: Road): { readonly coin: number; readonly turns: number } => ({ coin: r.miles * PAVE.coin, turns: Math.max(PAVE.least, Math.ceil(r.miles / PAVE.miles)) });
const endsOf = (l: Land, r: Road): readonly [Place, Place] => r.ends.map(x => l.placeById.get(`capital:${x}`)!) as [Place, Place];
const nameOf = (l: Land, r: Road): string => endsOf(l, r).map(p => p.name).join(' to ');
/** Work that has begun and is not done. */
const workOn = (s: CampaignState, r: Road) => { const w = s.paving?.[r.id]; return w && w.ready > s.turn ? w : undefined; };
function withPaving(s: CampaignState, id: string, by?: { readonly by: SideId; readonly ready: number }): CampaignState {
  const { paving, ...rest } = s, { [id]: _, ...others } = paving ?? {}, next = by ? { ...others, [id]: by } : others;
  return Object.keys(next).length ? { ...rest, paving: next } : rest;
}

/** Whether a faction can have a road paved now, or why not. */
function canPave(l: Land, s: CampaignState, r: Road, f: SideId): true | string {
  const ends = endsOf(l, r), theirs = ends.find(p => holderOf(s, p) !== f), shut = ends.find(p => besieged(s, p)), { coin } = priceOfRoad(r), has = purseOf(s, f).coin;
  if (l.paved.has(r.id)) return `The road from ${nameOf(l, r)} is paved.`;
  if (workOn(s, r)) return 'It is being paved now.';
  if (theirs) return `Both ends have to be yours, and ${FACTION_NAMES[holderOf(s, theirs)]} holds ${theirs.name}.`;
  if (shut) return `An enemy army stands at the gate of ${shut.name}.`;
  return has >= coin || `It costs ${coin} coin, and you have ${has}.`;
}
const begin = (s: CampaignState, r: Road, f: SideId): CampaignState => { const { coin, turns } = priceOfRoad(r); return withPaving(pay(s, f, -coin), r.id, { by: f, ready: s.turn + turns }); };

/** The order `pave`, for the player. Words when refused. */
export function pave(l: Land, s: CampaignState, id: string, stop: boolean): CampaignState | string {
  const r = l.roads.find(x => x.id === id), w = r && workOn(s, r);
  if (!r) return 'There is no such road.';
  if (stop) {
    if (w?.by !== s.player) return 'Nobody is paving that road for you.';
    const { coin, turns } = priceOfRoad(r), next = withPaving(s, id);
    return w.ready - turns === s.turn ? pay(next, s.player, coin) : next;
  }
  const ok = canPave(l, s, r, s.player);
  return ok === true ? begin(s, r, s.player) : ok;
}

/** At the start of a turn: roads that are done are paved. Also the land with them in it, which everything after this has to use. */
export function layRoads(l: Land, start: CampaignState, news: News): { l: Land; s: CampaignState } {
  const s = broken(l, start, news), done = Object.entries(s.paving ?? {}).filter(([, w]) => w.ready === s.turn);
  if (!done.length) return { l, s };
  const next = l.of(s);
  news.onto(next, s);
  for (const r of l.roads) if (s.paving![r.id]?.ready === s.turn && s.paving![r.id]!.by === s.player) news.add({ kind: 'road', hex: r.hexes[r.hexes.length >> 1]!, text: `The road from ${nameOf(l, r)} is paved.` });
  return { l: next, s };
}
/** Work ends when either end is no longer his who pays for it. Asked after every order, and when a turn begins. The coin is lost. What is paved stays paved, whoever holds the land. */
export function broken(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  for (const r of start.paving ? l.roads : []) {
    const w = start.paving![r.id], lost = w && w.ready >= s.turn && !l.paved.has(r.id) ? endsOf(l, r).find(p => holderOf(s, p) !== w.by) : undefined;
    if (!w || (!lost && (s.out?.[w.by] === undefined || w.ready <= s.turn))) continue;
    s = withPaving(s, r.id);
    if (lost && w.by === s.player) news.add({ kind: 'road', hex: r.hexes[0]!, text: `The work on the road from ${nameOf(l, r)} ends, because ${lost.name} is lost.` });
  }
  return s;
}

// ---- What the player sees ----

const percent = (cost: number, l: Land): number => Math.round((cost * 100) / l.map.rules.allowance);
/** From end to end along the road, in a hundred of a turn's march: as it is, and paved. Infinity while snow closes it. */
export function alongRoad(l: Land, r: Road, season: Season, faction: SideId): readonly [number, number] {
  const steps = r.hexes.slice(1).map((h, i) => [r.hexes[i]!, h] as const), smooth: MarchMap = { ...l.map, road: new Map(steps.map(([a, b]) => [stepKey(a, b), 'paved'])) };
  return [l.map, smooth].map(m => percent(steps.reduce((n, [a, b]) => n + stepCost(m, a, b, { season, faction: peopleOf(faction) }), 0), l)) as [number, number];
}
/** Of a road whose pass closes in winter he is told about spring. */
function saves(l: Land, r: Road, f: SideId): string {
  const snow = r.hexes.some(h => l.map.snow.has(h)), [warm, cold] = (['summer', snow ? 'spring' : 'winter'] as const).map(x => { const [now, then] = alongRoad(l, r, x, f); return [`${then}%`, `in ${x}, not ${now}%`] as const; });
  return `From end to end an army uses ${warm![0]} of a turn's march ${warm![1]}, and ${cold!.join(' ')}. Caravans on it cost less in step.`;
}
/** The roads from one of the player's capitals, the nearest other end first. */
export function roadsFrom(l: Land, s: CampaignState, p: Place): readonly RoadView[] {
  if (p.kind !== 'capital') return [];
  return l.roads.filter(r => r.ends.includes(p.region)).sort((a, b) => a.miles - b.miles || (a.id < b.id ? -1 : 1)).map((r): RoadView => {
    const [a, b] = endsOf(l, r), other = a.id === p.id ? b : a, w = workOn(s, r), paved = l.paved.has(r.id), ends: readonly [PlaceId, PlaceId] = [p.id, other.id];
    return { id: r.id, ends, to: other.name, miles: r.miles, paved, ...(w && { turnsLeft: w.ready - s.turn }), next: paved || w ? null : { ...priceOfRoad(r), saves: saves(l, r, s.player), ok: canPave(l, s, r, s.player) } };
  });
}

// ---- The other factions ----

/** The roads of the shortest way between two capitals over roads both ends of which he holds. None when they are not joined. */
function between(l: Land, s: CampaignState, f: SideId, from: Place, to: Place): Road[] {
  const own = l.roads.filter(r => endsOf(l, r).every(p => holderOf(s, p) === f)), far = new Map<string, number>([[from.region, 0]]), by = new Map<string, Road>(), done = new Set<string>();
  for (;;) {
    const next = [...far].filter(([x]) => !done.has(x)).reduce<readonly [string, number] | undefined>((a, b) => (a && (a[1] < b[1] || (a[1] === b[1] && a[0] < b[0])) ? a : b), undefined);
    if (!next || next[0] === to.region) break;
    done.add(next[0]);
    for (const r of own) if (r.ends.includes(next[0])) { const x = r.ends[0] === next[0] ? r.ends[1] : r.ends[0], n = next[1] + r.miles; if (n < (far.get(x) ?? Infinity)) { far.set(x, n); by.set(x, r); } }
  }
  const out: Road[] = [];
  for (let at = to.region; at !== from.region;) { const r = by.get(at); if (!r) return []; out.unshift(r); at = r.ends[0] === at ? r.ends[1] : r.ends[0]; }
  return out;
}
/** A steward paves the way between his seat and his border post, one road at a time, from the seat on, and only with coin he has too much of. `bread`: two turns of the grain he lacks, in coin. */
export function pavesOn(l: Land, s: CampaignState, f: SideId, bread: number): CampaignState {
  const [seat, post] = postsOf(l, s, f), left = purseOf(s, f).coin - bread - STEWARD_COIN.plenty;
  if (!STEWARD_PAVES.on || left <= 0 || !seat || !post || Object.values(s.paving ?? {}).some(w => w.by === f && w.ready > s.turn)) return s;
  const r = between(l, s, f, seat, post).find(x => !l.paved.has(x.id));
  return r && priceOfRoad(r).coin <= left && canPave(l, s, r, f) === true ? begin(s, r, f) : s;
}
