// How a city grows (#352, second part; Eric, Dec 25: "how do cities grow and improve?"). When a region has had some good turns in
// a row, a place in it can grow by one size for coin. What a size brings is not decided here: `Land.of` gives every place the size
// it has now, and whoever reads a size there gets the new one. The rule is the same for every faction, but only the player gives the order yet.
import { sidesOf, type CampaignState, type GrowthView, type PlaceId, type TaxLevel, type Want, type SideId } from '../shared/campaign';
import type { SettlementSize } from '../shared/hexmap';
import { enemies } from './armies';
import { roomOf, slotsOf } from './buildings';
import { growingAt, levelOf, withGood, withGrowing, withSize, workAt } from './built';
import { books, granary, mostMen, pay, placeCoin } from './economy';
import { apart, resized, type Land, type Place } from './land';
import type { News } from './news';
import { friends, holderOf, ownPlace } from './places';
import { GROW, GROW_FULL, GROW_TURNS, SIGHT_LAND } from './rules';
import { purseOf, taxOf } from './sides';

const stepTo = (p: Place, size: SettlementSize | undefined): { size: SettlementSize; coin: number; turns: number } | null => { const x = size && GROW[p.kind][size]; return x ? { size, coin: x[0], turns: x[1] } : null; };
/** The next size and its price, or null when a place like this grows no more. */
const nextOf = (p: Place): ReturnType<typeof stepTo> => (p.size ? stepTo(p, (p.size + 1) as SettlementSize) : null);
/** A town in a region whose capital is another's. Its holder has no men there, and the good turns of the region are not his. */
const abroad = (s: CampaignState, p: Place): boolean => s.regions[p.region] !== holderOf(s, p);

// ---- What has to go well ----

const enough = (l: Land, region: string, tax: TaxLevel): number => Math.ceil((mostMen(l, region, 'normal') * GROW_FULL[tax]) / 100);
/** The first army that breaks the peace of a place: in the region, or for a town abroad as near as the town sees. So the holder always sees the army he is told of. */
const foeAt = (l: Land, s: CampaignState, p: Place): CampaignState['armies'][number] | undefined => {
  const f = holderOf(s, p), out = abroad(s, p);
  return s.armies.find(a => enemies(a.faction, f) && (out ? apart(a.hex, p.hex) <= SIGHT_LAND : l.regionOf.get(a.hex) === p.region) && !friends(l, s, f, a.faction));
};
function wantsOf(l: Land, s: CampaignState, p: Place): Want[] {
  const f = holderOf(s, p), { short } = books(l, s, f), foe = foeAt(l, s, p), out: Want[] = [];
  if (!abroad(s, p)) {
    const now = s.economy!.men[p.region] ?? 0, tax = taxOf(s, f), need = enough(l, p.region, tax), less = enough(l, p.region, 'low'), most = mostMen(l, p.region, tax);
    out.push({ want: 'men', ok: now >= need || `The region has ${now} men to recruit, and it takes ${need}.${most < need ? ` At ${tax} taxes it holds no more than ${most}.` : less < need ? ` At low taxes ${less} are enough.` : ''}` });
  }
  out.push({ want: 'bread', ok: !short || `Your people are ${short} grain short this turn.` });
  out.push({ want: 'peace', ok: !foe || `The ${foe.name} stands ${abroad(s, p) ? 'near the town' : 'in the region'}.` });
  return out;
}
const goodOf = (s: CampaignState, p: Place): GrowthView['good'] => (abroad(s, p) ? { turns: 0, of: 0 } : { turns: s.economy!.good?.[p.region] ?? 0, of: GROW_TURNS });

/** Whether the holder can let a place grow now, or why not. */
export function mayGrow(l: Land, s: CampaignState, p: Place, wants?: readonly Want[]): true | string {
  const next = nextOf(p), w = workAt(s, p), has = purseOf(s, holderOf(s, p)).coin, good = goodOf(s, p);
  if (!next) return p.kind === 'town' ? `${p.name} is a town, and grows no larger.` : `${p.name} is as large as a city gets.`;
  if (growingAt(s, p)) return `${p.name} is growing now.`;
  if (w) return `${p.name} is at work on its ${w.building}. It can grow after that.`;
  const wrong = (wants ?? wantsOf(l, s, p)).find(x => x.ok !== true);
  if (wrong) return wrong.ok;
  if (good.turns < good.of) return `It takes ${good.of} good turns in a row, and the region has had ${good.turns || 'none'}.`;
  return has >= next.coin || `It costs ${next.coin} coin, and you have ${has}.`;
}

// ---- The orders ----

/** The order `grow`, for the player. Words when refused. */
export function grow(l: Land, s: CampaignState, id: PlaceId, news: News): CampaignState | string {
  const p = ownPlace(l, s, id, news), ok = typeof p === 'string' ? p : mayGrow(l, s, p);
  if (typeof p === 'string' || ok !== true) return String(ok);
  const { size, coin, turns } = nextOf(p)!;
  return withGrowing(pay(s, holderOf(s, p), -coin), p, { size, ready: s.turn + turns });
}
/** It began in this turn. A turn lost to an enemy moves `ready` on together with the turn, and the first turn is never lost, so this stays true to it. */
const justBegun = (s: CampaignState, p: Place): boolean => { const g = growingAt(s, p)!; return g.ready - stepTo(p, g.size)!.turns >= s.turn; };
/** `abandon` for a place that grows. */
export const stopGrowing = (s: CampaignState, p: Place): CampaignState => { const next = withGrowing(s, p, undefined); return justBegun(s, p) ? pay(next, holderOf(s, p), stepTo(p, growingAt(s, p)!.size)!.coin) : next; };

// ---- The turn ----

/** `s` is the turn that ends, as its books will be closed: it counts for every region or starts the count again, and a place with an enemy in its region does not grow in it. */
export function prosper(l: Land, start: CampaignState): CampaignState {
  const fed = new Map<SideId, boolean>(sidesOf(start).map(f => [f, !books(l, start, f).short]));
  let s = start;
  for (const r of l.regionIds) {
    const p = l.placeById.get(`capital:${r}`)!, good = fed.get(holderOf(start, p)) && (start.economy!.men[r] ?? 0) >= enough(l, r, taxOf(start, holderOf(start, p))) && !foeAt(l, start, p);
    s = withGood(s, r, good ? Math.min(GROW_TURNS, (start.economy!.good?.[r] ?? 0) + 1) : 0);
  }
  for (const p of start.economy!.growing ? l.places : []) { const g = growingAt(start, p); if (g && !justBegun(start, p) && foeAt(l, start, p)) s = withGrowing(s, p, { ...g, ready: g.ready + 1 }); }
  return s;
}
/** At the start of a turn: whoever is done has grown. Also the land with the new sizes, which everything after this has to use. */
export function growUp(l: Land, start: CampaignState, news: News): { l: Land; s: CampaignState } {
  const up = start.economy!.growing ? l.places.filter(p => (growingAt(start, p)?.ready ?? Infinity) <= start.turn) : [];
  if (!up.length) return { l, s: start };
  const s = up.reduce((x, p) => withSize(withGrowing(x, p, undefined), p, growingAt(start, p)!.size), start), next = l.of(s);
  news.onto(next, s);
  for (const p of up) if (holderOf(s, p) === s.player) news.add({ kind: 'works', works: 'grown', hex: p.hex, place: p.id, text: `${p.name} has grown to size ${growingAt(start, p)!.size}.` });
  return { l: next, s };
}

// ---- What the player sees ----

const sum = (ns: readonly { readonly amount: number }[]): number => ns.reduce((n, x) => n + x.amount, 0);
/** What a place will be good for at a size, asked of the functions that give it. */
function does(l: Land, s: CampaignState, p: Place, size: SettlementSize): string[] {
  const to = resized(l, { [p.id]: size }), big = to.placeById.get(p.id)!, f = holderOf(s, p), tax = taxOf(s, f), out: string[] = [];
  const coin = sum(placeCoin(to, s, big)) - sum(placeCoin(l, s, p)), men = abroad(s, p) ? 0 : mostMen(to, p.region, tax) - mostMen(l, p.region, tax), room = roomOf(big) - roomOf(p), grain = granary(to, s, f) - granary(l, s, f), slots = slotsOf(s, big);
  if (coin) out.push(`Brings ${coin} more coin a turn.`);
  if (men) out.push(`The region holds ${men} more men.`);
  if (slots > slotsOf(s, p) && (['barracks', 'range', 'stables'] as const).some(b => levelOf(s, p, b))) out.push(`Trains ${slots} units at a time.`);
  if (room) out.push(`Has room for ${room} more ${room === 1 ? 'level' : 'levels'} of buildings.`);
  if (grain) out.push(`Stores ${grain} more grain.`);
  return out;
}
/** How one of his places stands with growing. Undefined for a place that has no size. */
export function growthOf(l: Land, s: CampaignState, p: Place): GrowthView | undefined {
  if (!p.size) return undefined;
  const now = growingAt(s, p), next = nextOf(p), wants = wantsOf(l, s, p);
  return { size: p.size, now: now ? { ...now, turnsLeft: now.ready - s.turn } : null, next: next && { ...next, does: does(l, s, p, next.size), ok: mayGrow(l, s, p, wants) }, wants, good: goodOf(s, p) };
}
