// Metal and what smiths make of it (#257, #359): what the mines give, where it lies, foundries and forges, and taking out of the stores.
//   - A mine's metal goes to the capital of its region. A town with the mine keeps it when somebody else holds the capital.
//   - A foundry makes bronze of copper and tin, and a forge arms of iron, and armor of iron and bronze.
//   - Smiths, and cities that arm men, take from their own stores, and then from the nearest of their faction's cities they are
//     joined to through land of its own. So nobody has to push metal about, and nothing is left lying where no smith is.
import type { CampaignState, Good, Goods, PlaceId } from '../shared/campaign';
import type { FactionCode, OreSite } from '../shared/hexmap';
import { neighbours, stepCost } from '../shared/march';
import { costOf, typeOf } from './armies';
import { knowSmiths, levelOf } from './built';
import { apart, type Land, type Place } from './land';
import { holderOf } from './places';
import { ARMOR_TAKES, BATCH, FORGE_LEAVES, FORGE_MAKES, FOUNDRY_BATCHES, MINE_METAL, START_BRONZE, START_LIST, SMITH_WAYS, START_MINED, STORE_MOST } from './rules';

/** The two that make bronze. */
export type Metal = 'copper' | 'tin';
export const METALS: readonly Metal[] = ['copper', 'tin'];
/** What mines give that goes into stores. */
export type Dug = Metal | 'iron';
/** What a forge makes. */
export type Piece = 'arms' | 'armor';
export const PIECES: readonly Piece[] = ['arms', 'armor'];
export const GOODS: readonly Good[] = ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'];

/** Bronze it takes to arm so many men of a type. */
export const bronzeFor = (t: string, n: number): number => Math.ceil(((costOf(t).bronze ?? 0) * n) / typeOf(t).men);
/** The faction fields units that are armed with bronze. */
export const fieldsBronze = (f: FactionCode): boolean => START_LIST[f].units.some(u => costOf(u.t).bronze);

// ---- Mines ----

export interface Pit { readonly site: OreSite; readonly metal: Dug; readonly gives: number; readonly capital: Place; readonly town?: Place }
const pits = new WeakMap<Land, readonly Pit[]>();
export function pitsOf(l: Land): readonly Pit[] {
  let all = pits.get(l);
  if (!all) pits.set(l, all = l.places.filter(p => p.kind === 'capital').flatMap(capital => (l.goods.region.get(capital.region)?.ores ?? []).flatMap((id): Pit[] => {
    const o = l.goods.ores.get(id), town = l.places.find(p => p.kind === 'town' && p.region === capital.region && l.goods.towns.get(p.key)!.ores.includes(id));
    return o && (o.ore === 'copper' || o.ore === 'tin' || o.ore === 'iron') ? [{ site: o, metal: o.ore, gives: MINE_METAL[o.ore][o.size], capital, ...(town && { town }) }] : [];
  })));
  return all;
}
/** Where a mine's metal is taken, by who holds what now. */
export const takenTo = (s: CampaignState, m: Pit): Place => (m.town && holderOf(s, m.town) !== holderOf(s, m.capital) ? m.town : m.capital);
/** What the mines bring to a place in a turn. */
export const mined = (l: Land, s: CampaignState, p: Place, metal: Dug): number => pitsOf(l).reduce((n, m) => n + (m.metal === metal && takenTo(s, m).id === p.id ? m.gives : 0), 0);

// ---- Stores ----

export const storeOf = (s: CampaignState, id: PlaceId): Goods => s.economy?.stores?.[id] ?? {};
type Shelf = Partial<Record<Good, number>>;
/** The stores with some places changed. What is not there is not listed. */
function withShelves(s: CampaignState, now: Iterable<readonly [PlaceId, Shelf]>): CampaignState {
  const e = s.economy!, stores: Record<PlaceId, Goods> = { ...e.stores };
  for (const [id, has] of now) {
    const next: Shelf = {};
    for (const g of GOODS) if (has[g]) next[g] = has[g]!;
    delete stores[id];
    if (Object.keys(next).length) stores[id] = next;
  }
  return { ...s, economy: { ...e, stores } };
}
/** More, or with amounts below 0 less, of some goods in a place. */
export function stock(s: CampaignState, id: PlaceId, by: Goods): CampaignState {
  const now = storeOf(s, id), next: Shelf = {};
  for (const g of GOODS) next[g] = (now[g] ?? 0) + (by[g] ?? 0);
  return withShelves(s, [[id, next]]);
}
/** A campaign from before the tin road, or a new one, starts with some metal at every mine, and some bronze in the seat of each faction that needs it. */
export function withStores(l: Land, s: CampaignState): CampaignState {
  if (!s.economy) return s;
  const first = (at: CampaignState, dug: readonly Dug[]): CampaignState => pitsOf(l).reduce((x, m) => { const id = takenTo(s, m).id; return dug.includes(m.metal) ? stock(x, id, { [m.metal]: Math.min(m.gives * START_MINED, STORE_MOST - (storeOf(x, id)[m.metal] ?? 0)) }) : x; }, at);
  if (s.economy.stores) {
    // From before there were smiths (#359): what somebody has built there since is listed without the foundry the city always had.
    const known = Object.values(s.economy.stores).some(x => x.iron || x.arms || x.armor), next = known ? s : knowSmiths(l, s);
    return next === s ? s : first(next, ['iron']);
  }
  let next = first({ ...s, economy: { ...s.economy, stores: {} } }, ['copper', 'tin', 'iron']);
  for (const f of Object.keys(START_LIST) as FactionCode[]) {
    const at = [...l.posts[f], ...l.places.filter(p => p.kind === 'capital')].find(p => holderOf(s, p) === f);
    if (at && fieldsBronze(f)) next = stock(next, at.id, { bronze: START_BRONZE });
  }
  return next;
}

// ---- What a city can draw on ----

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
/** What `drawsOn` has found, for as long as nobody takes a place: by who holds the regions, for one land and one list of towns. */
const drawn = new WeakMap<object, { readonly l: Land; readonly towns: CampaignState['towns']; readonly by: Map<PlaceId, readonly Place[]> }>();
/** The places a city can draw on: itself, then those of its faction it is joined to through the faction's own regions, nearest first. */
export function drawsOn(l: Land, s: CampaignState, p: Place): readonly Place[] {
  let known = drawn.get(s.regions);
  if (!known || known.l !== l || known.towns !== s.towns) drawn.set(s.regions, known = { l, towns: s.towns, by: new Map() });
  let all = known.by.get(p.id);
  if (!all) known.by.set(p.id, all = joinedTo(l, s, p));
  return all;
}
function joinedTo(l: Land, s: CampaignState, p: Place): readonly Place[] {
  const f = holderOf(s, p), near = bordersOf(l), mine = (r: string): boolean => s.regions[r] === f;
  if (!mine(p.region)) return [p];
  const joined = new Set([p.region]);
  for (const r of joined) for (const n of near.get(r)!) if (mine(n)) joined.add(n); // a set also goes through what is added on the way
  const way = (x: Place): number => apart(p.hex, x.hex);
  return [p, ...l.places.filter(x => x !== p && joined.has(x.region) && holderOf(s, x) === f).sort((a, b) => way(a) - way(b) || (a.id < b.id ? -1 : 1))];
}
/** How much of a good a city can draw on. */
export const lies = (l: Land, s: CampaignState, p: Place, g: Good): number => drawsOn(l, s, p).reduce((n, x) => n + (storeOf(s, x.id)[g] ?? 0), 0);
export const bronzeAt = (l: Land, s: CampaignState, p: Place): number => lies(l, s, p, 'bronze');
/** So much of some goods is taken for a city, out of its own stores first. Ask `lies` first. */
export function takeOut(l: Land, start: CampaignState, p: Place, goods: Goods): CampaignState {
  let s = start;
  for (const g of GOODS) {
    let need = goods[g] ?? 0;
    if (need) for (const x of drawsOn(l, start, p)) { const n = Math.min(need, storeOf(s, x.id)[g] ?? 0); if (n) { s = stock(s, x.id, { [g]: -n }); need -= n; } }
  }
  return s;
}
export const arm = (l: Land, s: CampaignState, p: Place, bronze: number): CampaignState => takeOut(l, s, p, { bronze });

// ---- Smiths ----

/** Pieces a faction makes in a turn in a forge of a level. */
export const forgeMakes = (f: FactionCode, level: number): number => (level ? (SMITH_WAYS[f]?.makes ?? FORGE_MAKES)[level - 1]! : 0);
/** Iron a faction needs for so many pieces, and how many pieces it gets out of so much iron. */
export const ironFor = (f: FactionCode, pieces: number): number => Math.ceil(pieces / (SMITH_WAYS[f]?.saves ?? 1));
export const piecesFrom = (f: FactionCode, iron: number): number => iron * (SMITH_WAYS[f]?.saves ?? 1);

/** What a foundry or a forge makes in a turn and what it takes for it. `why`: why it makes nothing, or no armor though it could. `less`: why it makes less than it could. */
export interface Shop { readonly building: 'foundry' | 'forge'; readonly makes: Goods; readonly uses: Goods; readonly why?: string; readonly less?: string }
export type Shops = ReadonlyMap<PlaceId, readonly Shop[]>;

/** The end of a turn for mines and smiths, of everybody or of one faction. Mines first, then foundries, then forges, each in the order of the places. */
export function workAll(l: Land, s: CampaignState, only?: FactionCode): { readonly s: CampaignState; readonly shops: Shops } {
  const now = new Map<PlaceId, Shelf>(), shelf = (p: Place): Shelf => { let x = now.get(p.id); if (!x) now.set(p.id, x = { ...storeOf(s, p.id) }); return x; };
  const has = (p: Place, g: Good): number => (now.get(p.id) ?? storeOf(s, p.id))[g] ?? 0, add = (p: Place, g: Good, n: number): void => { if (n) shelf(p)[g] = has(p, g) + n; };
  const counts = (p: Place): boolean => !only || holderOf(s, p) === only, room = (p: Place, g: Good): number => Math.max(0, STORE_MOST - has(p, g));

  const dig = new Map<Place, Partial<Record<Dug, number>>>();
  for (const m of pitsOf(l)) { const p = takenTo(s, m), d = dig.get(p) ?? {}; if (!counts(p)) continue; d[m.metal] = (d[m.metal] ?? 0) + m.gives; dig.set(p, d); }
  for (const [p, d] of dig) for (const g of ['copper', 'tin', 'iron'] as const) add(p, g, Math.min(d[g] ?? 0, room(p, g)));

  const near = new Map<Place, readonly Place[]>(), reach = (p: Place): readonly Place[] => { let r = near.get(p); if (!r) near.set(p, r = drawsOn(l, s, p)); return r; };
  const all = (p: Place, g: Good): number => reach(p).reduce((n, x) => n + has(x, g), 0);
  const use = (from: readonly Place[], g: Good, much: number): void => { let need = much; for (const x of from) { if (!need) return; const n = Math.min(need, has(x, g)); add(x, g, -n); need -= n; } };
  const shops = new Map<PlaceId, Shop[]>(), says = (p: Place, x: Shop): void => { shops.set(p.id, [...(shops.get(p.id) ?? []), x]); };

  // First each foundry of what lies in its own city, and then of what the others have left.
  const foundries = l.places.flatMap(p => { const level = counts(p) ? levelOf(s, p, 'foundry') : 0; return level ? [{ p, most: FOUNDRY_BATCHES[level - 1]!, made: 0 }] : []; });
  const pour = (x: { p: Place; made: number; readonly most: number }, from: readonly Place[], copper: number, tin: number): void => {
    const n = Math.min(x.most - x.made, Math.floor(copper / BATCH.copper), Math.floor(tin / BATCH.tin), Math.floor(room(x.p, 'bronze') / BATCH.bronze));
    if (n < 1) return;
    use(from, 'copper', n * BATCH.copper); use(from, 'tin', n * BATCH.tin); add(x.p, 'bronze', n * BATCH.bronze); x.made += n;
  };
  for (const x of foundries) pour(x, [x.p], has(x.p, 'copper'), has(x.p, 'tin'));
  for (const x of foundries) if (x.made < x.most) pour(x, reach(x.p), all(x.p, 'copper'), all(x.p, 'tin'));
  for (const { p, made, most } of foundries) {
    const copper = all(p, 'copper'), less = !made || made === most ? undefined : room(p, 'bronze') < BATCH.bronze ? `${p.name} has no room for more bronze.` : `It could make ${most * BATCH.bronze} bronze, and there is no more ${all(p, 'tin') < BATCH.tin ? 'tin' : 'copper'}.`;
    const why = made ? undefined : room(p, 'bronze') < BATCH.bronze ? `${p.name} has ${has(p, 'bronze')} bronze, and no room for more.`
      : all(p, 'tin') < BATCH.tin ? `It takes ${BATCH.tin} tin for ${BATCH.bronze} bronze, and ${p.name} can draw on none.` : `It takes ${BATCH.copper} copper for ${BATCH.bronze} bronze, and ${p.name} can draw on ${copper || 'none'}.`;
    says(p, { building: 'foundry', makes: made ? { bronze: made * BATCH.bronze } : {}, uses: made ? { copper: made * BATCH.copper, tin: made * BATCH.tin } : {}, ...(why && { why }), ...(less && { less }) });
  }

  // A forge makes one piece after the other, each time what its city has less of, as far as there is room and metal for it.
  for (const p of l.places) {
    const level = counts(p) ? levelOf(s, p, 'forge') : 0, from = level ? reach(p) : [], made = { arms: 0, armor: 0 };
    if (!level) continue;
    const f = holderOf(s, p), most = forgeMakes(f, level), spare = fieldsBronze(f) ? FORGE_LEAVES : 0, dug = all(p, 'iron');
    let left = piecesFrom(f, dug), bronze = all(p, 'bronze') - spare;
    const can = (x: Piece): boolean => left > 0 && room(p, x) > 0 && (x === 'arms' || (level > 1 && bronze >= ARMOR_TAKES));
    for (let n = 0; n < most; n++) {
      const next = PIECES.filter(can).reduce<Piece | undefined>((a, b) => (a && has(p, a) <= has(p, b) ? a : b), undefined);
      if (!next) break;
      left--;
      if (next === 'armor') { use(from, 'bronze', ARMOR_TAKES); bronze -= ARMOR_TAKES; }
      add(p, next, 1); made[next]++;
    }
    const full = PIECES.filter(x => (x === 'arms' || level > 1) && !room(p, x)), noBronze = level > 1 && !made.armor && room(p, 'armor') > 0 && bronze < ARMOR_TAKES;
    const poor = spare && all(p, 'bronze') ? `There is no bronze to spare for armor. The last ${spare} are for your men.` : 'It takes bronze for armor, and there is none.';
    const why = made.arms + made.armor ? (noBronze ? poor : undefined) : full.length === level ? `${p.name} has ${full.map(x => `${STORE_MOST} ${x}`).join(' and ')}, and no room for more.` : !dug ? `It takes iron, and ${p.name} can draw on none.` : poor;
    const did = made.arms + made.armor, less = did && did < most ? (!left ? `It could make ${most} pieces, and there is no more iron.` : `${p.name} has no room for more.`) : undefined;
    const n = ironFor(f, did), metal = made.armor * ARMOR_TAKES;
    use(from, 'iron', n);
    says(p, { building: 'forge', makes: { ...(made.arms && { arms: made.arms }), ...(made.armor && { armor: made.armor }) }, uses: { ...(n && { iron: n }), ...(metal && { bronze: metal }) }, ...(why && { why }), ...(less && { less }) });
  }
  return { s: now.size ? withShelves(s, now) : s, shops };
}
