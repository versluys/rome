// Metal and what smiths make of it (#257, #359): what the mines give, where it lies, foundries and forges, and taking out of the stores.
//   - A mine's metal goes to the capital of its region. A town with the mine keeps it when somebody else holds the capital.
//   - A foundry makes bronze of copper and tin, and a forge arms of iron, and armor of iron and bronze.
//   - Smiths, and cities that arm men, take from their own stores, and then from the nearest of their faction's cities they are
//     joined to through land of its own. So nobody has to push metal about, and nothing is left lying where no smith is.
import { peopleOf, sidesOf, type CampaignState, type Good, type Goods, type PlaceId, type SideId } from '../shared/campaign';
import { postsOf } from './sides';
import type { OreSite } from '../shared/hexmap';
import { neighbours, stepCost } from '../shared/march';
import { costOf, typeOf } from './armies';
import { knowSmiths, levelOf } from './built';
import { apart, type Land, type Place } from './land';
import { list } from './news';
import { holderOf } from './places';
import { ARMOR_TAKES, BATCH, ELITES, FORGE_LEAVES, FORGE_MAKES, FOUNDRY_BATCHES, MINE_METAL, START_BRONZE, START_LIST, SMITH_WAYS, START_MINED, STORE_MOST } from './rules';

/** The two that make bronze. */
export type Metal = 'copper' | 'tin';
export const METALS: readonly Metal[] = ['copper', 'tin'];
/** What mines give that goes into stores. */
export type Dug = Metal | 'iron';
/** What a forge makes. */
export type Piece = 'arms' | 'armor';
export const PIECES: readonly Piece[] = ['arms', 'armor'];
export const GOODS: readonly Good[] = ['copper', 'tin', 'iron', 'bronze', 'arms', 'armor'];

/** "8 arms", and for one "a set of arms" or "a suit of armor". */
export const amount = (n: number, g: Good): string => (n === 1 && g === 'arms' ? 'a set of arms' : n === 1 && g === 'armor' ? 'a suit of armor' : `${n} ${g}`);

/** Bronze it takes to arm so many men of a type. */
export const bronzeFor = (t: string, n: number): number => Math.ceil(((costOf(t).bronze ?? 0) * n) / typeOf(t).men);
/** The metal in the price of so many men of a type, without what a forge gave them on top. Each good rounded up. */
export const metalFor = (t: string, n: number): Partial<Record<Metalwork, number>> => { const c = costOf(t), out: Partial<Record<Metalwork, number>> = {}; for (const g of ['bronze', 'arms', 'armor'] as const) if (c[g]) out[g] = Math.ceil((c[g]! * n) / typeOf(t).men); return out; };
/** Goods men can be armed with. */
export type Metalwork = 'bronze' | Piece;
/** The faction fields units that are armed with bronze. */
export const fieldsBronze = (f: SideId): boolean => START_LIST[peopleOf(f)].units.some(u => costOf(u.t).bronze);
/** Bronze its forges never make armor of: what its men need, or its elite alone. */
export const keptBronze = (f: SideId): number => (fieldsBronze(f) ? FORGE_LEAVES : costOf(ELITES[peopleOf(f)]).bronze ?? 0);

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
    // From before there were smiths (#359), when most mines have something in store and none has iron: what somebody has built there since is listed without the foundry the city always had.
    const pits = pitsOf(l).filter(m => m.metal !== 'iron'), old = 2 * pits.filter(m => storeOf(s, takenTo(s, m).id)[m.metal]).length >= pits.length && !Object.values(s.economy.stores).some(x => x.iron || x.arms || x.armor);
    return !old ? s : first(knowSmiths(l, s), ['iron']);
  }
  let next = first({ ...s, economy: { ...s.economy, stores: {} } }, ['copper', 'tin', 'iron']);
  for (const f of sidesOf(s)) {
    const at = [...postsOf(l, s, f), ...l.places.filter(p => p.kind === 'capital')].find(p => holderOf(s, p) === f);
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
/** What changes hands with places besides their walls, of the player: mines, and what lies in their stores. Told in the line on the place itself. */
export function spoils(l: Land, before: CampaignState, after: CampaignState): string {
  const his = (s: CampaignState, p: Place): boolean => holderOf(s, p) === s.player, words = (g: Partial<Record<Good, number>>): string => list(GOODS.filter(k => g[k]).map(k => amount(g[k]!, k))), out: string[] = [];
  for (const won of [true, false]) {
    const dug: Partial<Record<Good, number>> = {}, had: Partial<Record<Good, number>> = {};
    let mines = 0;
    for (const m of pitsOf(l)) if (his(after, takenTo(after, m)) === won && his(before, takenTo(before, m)) !== won) { mines++; dug[m.metal] = (dug[m.metal] ?? 0) + m.gives; }
    for (const p of l.places) if (his(after, p) === won && his(before, p) !== won) for (const g of GOODS) had[g] = (had[g] ?? 0) + (storeOf(before, p.id)[g] ?? 0);
    if (mines) out.push(`${mines > 1 ? 'Mines' : 'A mine'} of ${words(dug)} a turn ${mines > 1 ? 'are' : 'is'} ${won ? 'yours now' : 'lost with it'}.`);
    if (words(had)) out.push(`${won ? 'You find' : 'In its stores you lose'} ${words(had)}${won ? ' in its stores' : ''}.`);
  }
  return out.map(x => ` ${x}`).join('');
}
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
export const forgeMakes = (f: SideId, level: number): number => (level ? (SMITH_WAYS[peopleOf(f)]?.makes ?? FORGE_MAKES)[level - 1]! : 0);
/** Iron a faction needs for so many pieces, and how many pieces it gets out of so much iron. */
export const ironFor = (f: SideId, pieces: number): number => Math.ceil(pieces / (SMITH_WAYS[peopleOf(f)]?.saves ?? 1));
export const piecesFrom = (f: SideId, iron: number): number => iron * (SMITH_WAYS[peopleOf(f)]?.saves ?? 1);

/** What a foundry or a forge makes in a turn and what it takes for it. `why`: why it makes nothing, or no armor though it could. `less`: why it makes less than it could. `full`: it makes nothing because its city is full of it. `able`: what a forge can make next turn, or has a full store of. `lacks`: what it stands still for want of. */
export interface Shop { readonly building: 'foundry' | 'forge'; readonly makes: Goods; readonly uses: Goods; readonly why?: string; readonly less?: string; readonly full?: true; readonly able?: readonly Piece[]; readonly lacks?: readonly Good[] }
export type Shops = ReadonlyMap<PlaceId, readonly Shop[]>;

/** The end of a turn for mines and smiths, of everybody or of one faction. Mines first, then foundries, then forges, each in the order of the places. `spilt`: what the mines gave and no city had room for. */
export function workAll(l: Land, s: CampaignState, only?: SideId): { readonly s: CampaignState; readonly shops: Shops; readonly spilt: Goods } {
  const now = new Map<PlaceId, Shelf>(), shelf = (p: Place): Shelf => { let x = now.get(p.id); if (!x) now.set(p.id, x = { ...storeOf(s, p.id) }); return x; };
  const has = (p: Place, g: Good): number => (now.get(p.id) ?? storeOf(s, p.id))[g] ?? 0, add = (p: Place, g: Good, n: number): void => { if (n) shelf(p)[g] = has(p, g) + n; };
  const counts = (p: Place): boolean => !only || holderOf(s, p) === only, room = (p: Place, g: Good): number => Math.max(0, STORE_MOST - has(p, g));

  const dig = new Map<Place, Partial<Record<Dug, number>>>();
  for (const m of pitsOf(l)) { const p = takenTo(s, m), d = dig.get(p) ?? {}; if (!counts(p)) continue; d[m.metal] = (d[m.metal] ?? 0) + m.gives; dig.set(p, d); }
  const spilt: Shelf = {};
  for (const [p, d] of dig) for (const g of ['copper', 'tin', 'iron'] as const) { const n = d[g] ?? 0, fits = Math.min(n, room(p, g)); if (n > fits) spilt[g] = (spilt[g] ?? 0) + n - fits; add(p, g, fits); }

  const near = new Map<Place, readonly Place[]>(), reach = (p: Place): readonly Place[] => { let r = near.get(p); if (!r) near.set(p, r = drawsOn(l, s, p)); return r; };
  /** " and none" when nothing is on the road either, and else what it waits for. */
  const wants = (p: Place, g: Dug, takes: string, has: number): string => {
    const c = (s.economy!.caravans ?? []).filter(x => x.to === holderOf(s, p) && x.load[g] && reach(p).some(q => q.id === x.goal));
    return c.length ? `It waits for ${c.reduce((n, x) => n + x.load[g]!, 0)} ${g} on the road to ${l.placeById.get(c[0]!.goal)!.name}.` : `It takes ${takes}, and ${p.name} can draw on ${has || 'none'}.`;
  };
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
    const lacks = made || room(p, 'bronze') < BATCH.bronze ? [] : (['tin', 'copper'] as const).filter(m => all(p, m) < BATCH[m]), less = !made || made === most ? undefined : room(p, 'bronze') < BATCH.bronze ? `${p.name} has no room for more bronze.` : `It could make ${most * BATCH.bronze} bronze, and there is no more ${all(p, 'tin') < BATCH.tin ? 'tin' : 'copper'}.`;
    const why = made ? undefined : room(p, 'bronze') < BATCH.bronze ? `${p.name} has ${has(p, 'bronze')} bronze, and no room for more.`
      : wants(p, lacks[0]!, `${BATCH[lacks[0]!]} ${lacks[0]!} for ${BATCH.bronze} bronze`, all(p, lacks[0]!));
    says(p, { building: 'foundry', makes: made ? { bronze: made * BATCH.bronze } : {}, uses: made ? { copper: made * BATCH.copper, tin: made * BATCH.tin } : {}, ...(why && { why }), ...(less && { less }), ...(!made && room(p, 'bronze') < BATCH.bronze && { full: true as const }), ...(lacks.length && { lacks }) });
  }

  // A forge makes one piece after the other, each time what its city has less of, as far as there is room and metal for it.
  for (const p of l.places) {
    const level = counts(p) ? levelOf(s, p, 'forge') : 0, from = level ? reach(p) : [], made = { arms: 0, armor: 0 };
    if (!level) continue;
    const f = holderOf(s, p), most = forgeMakes(f, level), spare = keptBronze(f), dug = all(p, 'iron');
    let left = piecesFrom(f, dug), bronze = all(p, 'bronze') - spare;
    const can = (x: Piece): boolean => left > 0 && room(p, x) > 0 && (x === 'arms' || (level > 1 && bronze >= ARMOR_TAKES));
    const able = PIECES.filter(x => (x === 'arms' || level > 1) && (!room(p, x) || can(x)));
    for (let n = 0; n < most; n++) {
      const next = PIECES.filter(can).reduce<Piece | undefined>((a, b) => (a && has(p, a) <= has(p, b) ? a : b), undefined);
      if (!next) break;
      left--;
      if (next === 'armor') { use(from, 'bronze', ARMOR_TAKES); bronze -= ARMOR_TAKES; }
      add(p, next, 1); made[next]++;
    }
    const full = PIECES.filter(x => (x === 'arms' || level > 1) && !room(p, x)), noBronze = level > 1 && !made.armor && room(p, 'armor') > 0 && bronze < ARMOR_TAKES;
    const poor = spare && all(p, 'bronze') ? `There is no bronze to spare for armor. The last ${spare} are for your men.` : 'It takes bronze for armor, and there is none.';
    const why = made.arms + made.armor ? (noBronze ? poor : undefined) : full.length === level ? `${p.name} has ${full.map(x => `${STORE_MOST} ${x}`).join(' and ')}, and no room for more.` : !dug ? wants(p, 'iron', 'iron', 0) : poor;
    const did = made.arms + made.armor, less = did && did < most ? (!left ? `It could make ${most} pieces, and there is no more iron.` : `${p.name} has no room for more.`) : undefined;
    const n = ironFor(f, did), metal = made.armor * ARMOR_TAKES;
    use(from, 'iron', n);
    says(p, { building: 'forge', makes: { ...(made.arms && { arms: made.arms }), ...(made.armor && { armor: made.armor }) }, uses: { ...(n && { iron: n }), ...(metal && { bronze: metal }) }, ...(why && { why }), ...(less && { less }), ...(!did && full.length === level && { full: true as const }), able, ...(!did && full.length < level && { lacks: [dug ? 'bronze' as const : 'iron' as const] }) });
  }
  return { s: now.size ? withShelves(s, now) : s, shops, spilt };
}
