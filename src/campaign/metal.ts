// Copper, tin and bronze (#257): what the mines give, where it lies, and arming units out of the stores.
//   - A mine's metal goes to the capital of its region. A town with the mine keeps it when somebody else holds the capital.
//   - Where copper and tin lie together, bronze is made at the end of the turn.
//   - A city arms its men from its own stores, and then from the nearest of its faction's cities it is joined to
//     through land of its own. The metal travels while the men train, so nobody has to push it about.
import type { CampaignState, Good, Goods, PlaceId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { neighbours, stepCost } from '../shared/march';
import { costOf, typeOf } from './armies';
import { apart, type Land, type Place } from './land';
import { holderOf } from './places';
import { BATCH, MINE_METAL, START_BRONZE, START_LIST, START_MINED, STORE_MOST } from './rules';

export type Metal = 'copper' | 'tin';
export const METALS: readonly Metal[] = ['copper', 'tin'];
export const GOODS: readonly Good[] = ['copper', 'tin', 'bronze'];

/** Bronze it takes to arm so many men of a type. */
export const bronzeFor = (t: string, n: number): number => Math.ceil(((costOf(t).bronze ?? 0) * n) / typeOf(t).men);
/** The faction fields units that are armed with bronze. Only then does it send for metal. */
export const fieldsBronze = (f: FactionCode): boolean => START_LIST[f].units.some(u => costOf(u.t).bronze);

// ---- Mines ----

interface Pit { readonly metal: Metal; readonly gives: number; readonly capital: Place; readonly town?: Place }
const pits = new WeakMap<Land, readonly Pit[]>();
export function pitsOf(l: Land): readonly Pit[] {
  let all = pits.get(l);
  if (!all) pits.set(l, all = l.places.filter(p => p.kind === 'capital').flatMap(capital => (l.goods.region.get(capital.region)?.ores ?? []).flatMap((id): Pit[] => {
    const o = l.goods.ores.get(id), town = l.places.find(p => p.kind === 'town' && p.region === capital.region && l.goods.towns.get(p.key)!.ores.includes(id));
    return o && (o.ore === 'copper' || o.ore === 'tin') ? [{ metal: o.ore, gives: MINE_METAL[o.ore][o.size], capital, ...(town && { town }) }] : [];
  })));
  return all;
}
/** Where a mine's metal is taken, by who holds what now. */
const takenTo = (s: CampaignState, m: Pit): Place => (m.town && holderOf(s, m.town) !== holderOf(s, m.capital) ? m.town : m.capital);
/** What the mines bring to a place in a turn. */
export const mined = (l: Land, s: CampaignState, p: Place, metal: Metal): number => pitsOf(l).reduce((n, m) => n + (m.metal === metal && takenTo(s, m).id === p.id ? m.gives : 0), 0);

// ---- Stores ----

export const storeOf = (s: CampaignState, id: PlaceId): Goods => s.economy?.stores?.[id] ?? {};
/** More, or with amounts below 0 less, of some goods in a place. What is not there is not listed. */
export function stock(s: CampaignState, id: PlaceId, by: Goods): CampaignState {
  const e = s.economy!, now = storeOf(s, id), next: Partial<Record<Good, number>> = {}, { [id]: _, ...rest } = e.stores ?? {};
  for (const g of GOODS) { const n = (now[g] ?? 0) + (by[g] ?? 0); if (n) next[g] = n; }
  return { ...s, economy: { ...e, stores: Object.keys(next).length ? { ...rest, [id]: next } : rest } };
}
/** A campaign from before the tin road, or a new one, starts with some metal at every mine, and some bronze in the seat of each faction that needs it. */
export function withStores(l: Land, s: CampaignState): CampaignState {
  if (!s.economy || s.economy.stores) return s;
  let next: CampaignState = { ...s, economy: { ...s.economy, stores: {} } };
  for (const m of pitsOf(l)) next = stock(next, takenTo(s, m).id, { [m.metal]: Math.min(m.gives * START_MINED, STORE_MOST - (storeOf(next, takenTo(s, m).id)[m.metal] ?? 0)) });
  for (const f of Object.keys(START_LIST) as FactionCode[]) {
    const at = [...l.posts[f], ...l.places.filter(p => p.kind === 'capital')].find(p => holderOf(s, p) === f);
    if (at && fieldsBronze(f)) next = stock(next, at.id, { bronze: START_BRONZE });
  }
  return next;
}

/** What a place gains by its mines and turns into bronze at the end of the turn. */
export function works(l: Land, s: CampaignState, p: Place): Goods {
  const has = storeOf(s, p.id), dig = (m: Metal): number => Math.max(0, Math.min(mined(l, s, p, m), STORE_MOST - (has[m] ?? 0)));
  const copper = dig('copper'), tin = dig('tin'), room = Math.max(0, STORE_MOST - (has.bronze ?? 0));
  const n = Math.min(Math.floor(((has.copper ?? 0) + copper) / BATCH.copper), Math.floor(((has.tin ?? 0) + tin) / BATCH.tin), Math.floor(room / BATCH.bronze));
  return { copper: copper - n * BATCH.copper, tin: tin - n * BATCH.tin, bronze: n * BATCH.bronze };
}
export function workAll(l: Land, start: CampaignState): CampaignState {
  let s = start;
  for (const p of l.places) { const by = works(l, s, p); if (GOODS.some(g => by[g])) s = stock(s, p.id, by); }
  return s;
}

// ---- Arming ----

const borders = new WeakMap<object, ReadonlyMap<string, ReadonlySet<string>>>();
/** Regions an army can step between. */
export function bordersOf(l: Land): ReadonlyMap<string, ReadonlySet<string>> {
  let all = borders.get(l.ground);
  if (!all) {
    const out = new Map(l.regionIds.map(r => [r, new Set<string>()] as const));
    for (const h of l.map.parts.keys()) for (const n of neighbours(h)) { const a = l.regionOf.get(h), b = l.regionOf.get(n); if (a && b && a !== b && Number.isFinite(stepCost(l.map, h, n, { season: 'summer' }))) out.get(a)!.add(b); }
    borders.set(l.ground, all = out);
  }
  return all;
}
/** The places a city can draw on: itself, then those of its faction it is joined to through the faction's own regions, nearest first. */
export function drawsOn(l: Land, s: CampaignState, p: Place): Place[] {
  const f = holderOf(s, p), near = bordersOf(l), mine = (r: string): boolean => s.regions[r] === f;
  if (!mine(p.region)) return [p];
  const joined = new Set([p.region]);
  for (const r of joined) for (const n of near.get(r)!) if (mine(n)) joined.add(n); // a set also goes through what is added on the way
  const way = (x: Place): number => apart(p.hex, x.hex);
  return [p, ...l.places.filter(x => x !== p && joined.has(x.region) && holderOf(s, x) === f).sort((a, b) => way(a) - way(b) || (a.id < b.id ? -1 : 1))];
}
export const bronzeAt = (l: Land, s: CampaignState, p: Place): number => drawsOn(l, s, p).reduce((n, x) => n + (storeOf(s, x.id).bronze ?? 0), 0);
/** Ask `bronzeAt` first. */
export function arm(l: Land, start: CampaignState, p: Place, bronze: number): CampaignState {
  let s = start, need = bronze;
  if (need) for (const x of drawsOn(l, start, p)) { const n = Math.min(need, storeOf(s, x.id).bronze ?? 0); if (n) { s = stock(s, x.id, { bronze: -n }); need -= n; } }
  return s;
}
