// Raising men (#306): who can train where, the orders `tax`, `recruit`, `cancel`, `refill`, `disband` and `buyGrain`,
// and what one city shows. The stewards use the same functions, so nobody raises a man by other rules.
import { FACTION_NAMES, TAX_LEVELS, type CampaignOrder, type CampaignState, type CampaignUnit, type CityView, type Goods, type PlaceId, type RecruitOffer, type TaxLevel, type SideId, peopleOf } from '../shared/campaign';
import { neighbours } from '../shared/march';
import { costOf, enemies, isGeneral, men, typeOf, withArmy } from './armies';
import { caravansOf } from './caravans';
import { lacking, site, slotsOf, teaches } from './buildings';
import { change, draw, drawn, eats, granary, growth, mostMen, pay, placeCoin, placeGrain, priced, priceOf } from './economy';
import { eliteOf, isElite, theElite, waiting } from './elites';
import type { Land, Place } from './land';
import { canArm, equipAll, equipment, fitting, kitFor, kitOf, kitsFor, kitWith, knowsKit, menFor, lacksOf, piecesOf } from './kit';
import { GOODS, lies, metalFor, PIECES, stock, storeOf, takeOut, workAll, type Metalwork, type Piece, type Shop } from './metal';
import type { News } from './news';
import { roadsFrom } from './paving';
import { atPeace } from './peace';
import { garrisonOf, holderOf, ownPlace, withGarrison } from './places';
import { START_LIST, TRAIN_TURNS } from './rules';
import { purseOf, taxOf } from './sides';

type Raise = Extract<CampaignOrder, { kind: 'tax' | 'recruit' | 'cancel' | 'refill' | 'disband' | 'buyGrain' }>;

/** The types a faction fields, in the order of its list. The general's guard is not recruited. */
export const roster = (f: SideId): string[] => [...new Set(START_LIST[peopleOf(f)].units.map(u => u.t))].filter(t => !isGeneral({ t }));
/** All a faction can train: its list, and its elite last. */
export const trained = (f: SideId): string[] => [...roster(f), ...[eliteOf(f) ?? []].flat()];
const foot = (f: SideId): string[] => roster(f).filter(t => typeOf(t).cls === 'inf');
/** The best foot has the highest fighting value a man, the first in the list of equals. */
export const bestFoot = (f: SideId): string | undefined => foot(f).reduce<string | undefined>((a, b) => (a && typeOf(a).val >= typeOf(b).val ? a : b), undefined);
const isBest = (f: SideId, t: string): boolean => typeOf(t).cls === 'cav' || t === bestFoot(f);
export const turnsFor = (f: SideId, t: string): number => TRAIN_TURNS[isElite({ t }) ? 'elite' : isBest(f, t) ? 'best' : typeOf(t).cls === 'inf' ? 'foot' : 'light'];
/** Nobody signs up while an enemy stands in the next hex, or in this one. Those are always in sight. */
export const besieged = (s: CampaignState, p: Place): boolean => { const f = holderOf(s, p), near = new Set([p.hex, ...neighbours(p.hex)]); return s.armies.some(a => enemies(a.faction, f) && !atPeace(s, a.faction, f) && near.has(a.hex)); };
export const NEAR = 'An enemy army stands at the gate.';
const LORD = 'The men of the region serve whoever holds its capital.';
/** The men of a region serve whoever holds its capital, also when a town in it has another holder. */
const pool = (s: CampaignState, p: Place): number => (s.regions[p.region] === holderOf(s, p) ? s.economy!.men[p.region] ?? 0 : 0);
/**
 * Where the men for lost ranks come from (Eric, Jan 1, #439: "Farther regions send less"). First the region of the place, with all it has.
 * Then the other regions of the same holder that hang together with it, nearest first: in one turn the next ones send up to half of their men,
 * those behind them a quarter, and so on, half as many with every region farther. Nobody leaves a region whose capital has an enemy at its gate.
 */
function sources(l: Land, s: CampaignState, p: Place): { readonly region: string; readonly men: number }[] {
  const f = holderOf(s, p), e = s.economy!, out = [{ region: p.region, men: pool(s, p) }], seen = new Set([p.region]);
  let edge = [p.region];
  for (let steps = 1; edge.length; steps++) {
    edge = [...new Set(edge.flatMap(r => l.nextTo.get(r) ?? []))].filter(r => !seen.has(r) && s.regions[r] === f).sort();
    for (const r of edge) {
      seen.add(r);
      const now = e.men[r] ?? 0, sent = e.sent?.[r] ?? 0, men = Math.min(now, ((now + sent) >> steps) - sent);
      if (men > 0 && !besieged(s, l.placeById.get(`capital:${r}`)!)) out.push({ region: r, men });
    }
  }
  return out;
}
/** Men for a place, out of its sources in their order. Who came from another region is counted there until the turn ends. */
function callUp(l: Land, s: CampaignState, p: Place, n: number): { readonly state: CampaignState; readonly from: { readonly name: string; readonly men: number }[] } {
  const from: { name: string; men: number }[] = [];
  let state = s, left = n;
  for (const x of sources(l, s, p)) {
    const men = Math.min(left, x.men);
    if (!men) continue;
    left -= men; state = draw(l, state, x.region, men, holderOf(s, p));
    if (x.region === p.region) continue;
    state = change(state, { sent: { ...state.economy!.sent, [x.region]: (state.economy!.sent?.[x.region] ?? 0) + men } });
    from.push({ name: l.placeById.get(`capital:${x.region}`)!.name, men });
  }
  return { state, from };
}
const inTraining = (s: CampaignState, p: Place) => s.economy!.training.filter(t => t.place === p.id);

/** Whether the holder of a place can start training this now, with these pieces, or why not. */
export function canTrain(l: Land, s: CampaignState, p: Place, t: string, pieces: readonly Piece[] = []): true | string {
  const f = holderOf(s, p), able = teaches(s, p, f, t), cost = costOf(t), { coin } = purseOf(s, f), full = isElite({ t }) ? waiting(s, p, t) : undefined;
  if (able !== true) return able;
  if (s.regions[p.region] !== f) return LORD;
  if (besieged(s, p)) return NEAR;
  if (full) return full;
  if (pieces.length && isElite({ t })) return `${theElite(t).replace('the', 'The')} have arms of their own, and a forge can give them no others.`;
  if (inTraining(s, p).length >= slotsOf(s, p)) return `${p.name} can train no more at a time.`;
  if (coin < cost.coin) return `It costs ${cost.coin} coin, and you have ${coin}.`;
  if (pool(s, p) < cost.manpower) return `It takes ${cost.manpower} men, and the region has ${pool(s, p)}.`;
  for (const [g, need] of metals(metalFor(t, typeOf(t).men))) { const has = lies(l, s, p, g); if (has < need) return g === 'bronze' ? `It takes ${need} bronze, and ${p.name} can draw on ${has}.` : lacksOf(need, g, p.name, has); }
  return !pieces.length || canArm(l, s, p, kitOf([recruitOf(t)], pieces), cost.coin);
}

type Metals = Partial<Record<Metalwork, number>>;
const metals = (g: Metals): (readonly [Metalwork, number])[] => (['bronze', ...PIECES] as const).flatMap(x => (g[x] ? [[x, g[x]!] as const] : []));
/** What so many men of a unit take out of the stores: what is in the price of their type, and what a forge gave them on top. */
const metalOf = (u: CampaignUnit, n: number): Metals => { const out = metalFor(u.t, n); for (const x of piecesOf(u.kit)) out[x] = (out[x] ?? 0) + kitFor(u.t, n, x); return out; };
/** A new unit of a type, as `kitOf` wants it. */
const recruitOf = (t: string): CampaignUnit => ({ id: 0, t, name: '', men: typeOf(t).men });
/** Coin, men and bronze are paid, and the arms and armor set aside, and the training begins. Ask `canTrain` first. */
export function train(l: Land, s: CampaignState, p: Place, t: string, pieces: readonly Piece[] = []): CampaignState {
  const f = holderOf(s, p), cost = costOf(t), used = new Set([...s.armies.filter(a => a.faction === f).flatMap(a => a.units), ...garrisonOf(s, p.id), ...s.economy!.training].map(u => u.name)), base = `${p.name} ${typeOf(t).label}`;
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base} ${i}`;
  const goods = kitOf([recruitOf(t)], pieces), next = draw(l, takeOut(l, pay(s, f, -cost.coin - fitting(goods)), p, { ...metalFor(t, typeOf(t).men), ...goods }), p.region, cost.manpower, f);
  return { ...change(next, { training: [...next.economy!.training, { id: s.nextId, place: p.id, t, name, ready: s.turn + turnsFor(f, t), ...(pieces.length && { kit: kitWith(pieces) }) }] }), nextId: s.nextId + 1 };
}

/** Units of the holder in the hex of a place: those inside, then those of his armies there. */
export const present = (s: CampaignState, p: Place): CampaignUnit[] => [...garrisonOf(s, p.id), ...s.armies.filter(a => a.hex === p.hex && a.faction === holderOf(s, p)).flatMap(a => a.units)];
const missing = (u: CampaignUnit): number => typeOf(u.t).men - u.men;
/** Units changed by id, wherever a faction has them. `rest`: those for whom men of the region were called up. Their army marches no more this turn. */
function put(s: CampaignState, f: SideId, to: ReadonlyMap<number, number>, places: readonly Place[], rest: ReadonlySet<number> = new Set()): CampaignState {
  const cut = (us: readonly CampaignUnit[]) => us.map(u => ({ ...u, men: to.get(u.id) ?? u.men })), hit = (us: readonly CampaignUnit[]) => us.some(u => to.has(u.id));
  let next = s;
  for (const a of s.armies) if (a.faction === f && hit(a.units)) next = withArmy(next, a.id, { units: cut(a.units), ...(a.units.some(u => rest.has(u.id)) && { left: 0 }) });
  for (const p of places) if (hit(garrisonOf(s, p.id))) next = withGarrison(next, p.id, cut(garrisonOf(s, p.id)));
  return next;
}
/** Makes up losses, one unit after the other, as far as coin, men and bronze go, and the arms and armor for those who have them. Null when not one man can be found. */
export function refill(l: Land, s: CampaignState, p: Place, units: readonly CampaignUnit[]): { state: CampaignState; men: number; coin: number; goods: Goods; from: readonly { readonly name: string; readonly men: number }[] } | null {
  const f = holderOf(s, p), to = new Map<number, number>(), paid = new Set<number>(), used = { bronze: 0, arms: 0, armor: 0 }, has = (g: keyof typeof used): number => lies(l, s, p, g) - used[g];
  const most = sources(l, s, p).reduce((n, x) => n + x.men, 0);
  let { coin } = purseOf(s, f), ready = most, added = 0;
  for (const u of units) {
    let n = missing(u);
    const cost = costOf(u.t), full = typeOf(u.t).men;
    if (cost.coin) n = Math.min(n, Math.floor((coin * full) / cost.coin));
    if (cost.manpower) n = Math.min(n, Math.floor((ready * full) / cost.manpower));
    for (const [g] of metals(metalFor(u.t, full))) n = Math.min(n, Math.floor((has(g) * full) / cost[g]!));
    for (const x of piecesOf(u.kit)) n = Math.min(n, menFor(u.t, has(x), x));
    if (n < 1) continue;
    for (const [g, k] of metals(metalOf(u, n))) used[g] += k;
    // A general's guard costs nothing and takes nobody from the region, so nobody has to wait for it.
    if (priced(u.t, n) || drawn(u.t, n)) paid.add(u.id);
    to.set(u.id, u.men + n); coin -= priced(u.t, n); ready -= drawn(u.t, n); added += n;
  }
  if (!added) return null;
  const cost = purseOf(s, f).coin - coin, called = callUp(l, s, p, most - ready), { men: pools, sent } = called.state.economy!;
  return { state: change(pay(takeOut(l, put(s, f, to, [p], paid), p, used), f, -cost), { men: pools, ...(sent && { sent }) }), men: added, coin: cost, goods: used, from: called.from };
}
/** Why not one man can join these units: what they lack, with how much all of them take. */
function shortOf(l: Land, s: CampaignState, p: Place, units: readonly CampaignUnit[]): string {
  const need = lossesOf(units);
  for (const x of PIECES) if (units.some(u => u.kit?.[x] && !menFor(u.t, lies(l, s, p, x), x))) return lacksOf(need[x]!, x, p.name, lies(l, s, p, x));
  for (const g of ['bronze', ...PIECES] as const) { const has = lies(l, s, p, g); if (units.some(u => (metalFor(u.t, 1)[g] ?? 0) > has)) return lacksOf(need[g]!, g, p.name, has); }
  const most = sources(l, s, p).reduce((n, x) => n + x.men, 0);
  return units.some(u => drawn(u.t, 1) <= most) ? 'There is not enough coin for it.' : 'Neither this region nor your others near it have men left for it.';
}
/** Bronze, arms and armor for all the men some units lack. */
const lossesOf = (units: readonly CampaignUnit[]): Goods => Object.fromEntries((['bronze', ...PIECES] as const).map(g => [g, units.reduce((n, u) => n + (metalOf(u, missing(u))[g] ?? 0), 0)]));
const count = (n: number): string => (n === 1 ? '1 unit' : `${n} units`);

/** The orders of the economy, for the player. Words when refused. */
export function raise(l: Land, s: CampaignState, o: Raise, news: News): CampaignState | string {
  const e = s.economy!, f = s.player, his = purseOf(s, f);
  const own = (id: PlaceId): Place | string => ownPlace(l, s, id, news);
  if (o.kind === 'tax') {
    if (!TAX_LEVELS.includes(o.level)) return 'Taxes are low, normal or high.';
    return taxOf(s, f) === o.level ? `Taxes are ${o.level} already.` : change(s, { taxes: { ...e.taxes, [f]: o.level } });
  }
  if (o.kind === 'buyGrain') {
    if (!Number.isSafeInteger(o.grain) || o.grain < 1) return 'Say how much grain, in whole numbers.';
    const cost = priceOf(o.grain), room = granary(l, s, f) - his.grain;
    if (o.grain > room) return room > 0 ? `Your granaries have room for ${room} more.` : 'Your granaries are full.';
    return his.coin < cost ? `${o.grain} grain costs ${cost} coin, and you have ${his.coin}.` : pay(s, f, -cost, o.grain);
  }
  if (o.kind === 'cancel') {
    const t = e.training.find(x => x.id === o.training), p = t && l.placeById.get(t.place)!;
    if (!t || holderOf(s, p!) !== f) return 'Nobody of that kind is in training.';
    const cost = costOf(t.t), next = change(draw(l, s, p!.region, -cost.manpower, f), { training: e.training.filter(x => x !== t) });
    return t.ready - turnsFor(f, t.t) === s.turn ? stock(pay(next, f, cost.coin + fitting(kitOf([recruitOf(t.t)], piecesOf(t.kit)))), p!.id, { ...metalFor(t.t, typeOf(t.t).men), ...kitOf([recruitOf(t.t)], piecesOf(t.kit)) }) : next;
  }
  if (o.kind === 'recruit') {
    const p = own(o.place);
    if (typeof p === 'string') return p;
    if (!trained(f).includes(o.t)) return `${FACTION_NAMES[f]} does not field them.`;
    const ok = canTrain(l, s, p, o.t, piecesOf(o.kit));
    return ok === true ? train(l, s, p, o.t, piecesOf(o.kit)) : ok;
  }
  if (!o.units.length) return 'Pick at least one unit.';
  if (new Set(o.units).size !== o.units.length) return 'Every unit can be named once.';
  if (o.kind === 'refill') {
    const p = own(o.place);
    if (typeof p === 'string') return p;
    const all = present(s, p), units = all.filter(u => o.units.includes(u.id));
    if (units.length !== o.units.length) return `Not all of those units are at ${p.name}.`;
    const ok = canRefill(s, p, units.filter(missing));
    if (typeof ok === 'string') return ok;
    const done = refill(l, s, p, ok);
    if (!done) return shortOf(l, s, p, ok);
    news.add({ kind: 'ranks', hex: p.hex, place: p.id, text: `${men(done.men)} ${done.men === 1 ? 'joins' : 'join'} the ranks at ${p.name}, for ${done.coin} coin.` });
    return done.state;
  }
  // Send men home. Where they stand in land of his own, they can be called up again.
  const spots = [...s.armies.filter(a => a.faction === f).map(a => ({ region: l.regionOf.get(a.hex), units: a.units })), ...l.places.filter(p => holderOf(s, p) === f).map(p => ({ region: p.region, units: garrisonOf(s, p.id) }))];
  const going = spots.flatMap(x => x.units.filter(u => o.units.includes(u.id)).map(u => ({ u, region: x.region! })));
  if (going.length !== o.units.length) return 'Not all of those units are yours.';
  if (going.some(x => isGeneral(x.u))) return 'The general and his guard do not go home.';
  const next = dismiss(l, s, f, going);
  news.add({ kind: 'ranks', text: `${count(going.length)} ${going.length === 1 ? 'goes' : 'go'} home.` });
  return next;
}
export function dismiss(l: Land, s: CampaignState, f: SideId, going: readonly { readonly u: CampaignUnit; readonly region: string }[]): CampaignState {
  let next = put(s, f, new Map(going.map(x => [x.u.id, 0])), l.places.filter(p => holderOf(s, p) === f));
  for (const { u, region } of going) if (s.regions[region] === f) next = draw(l, next, region, -drawn(u.t, u.men), f);
  return next;
}

/** The units of these whose losses can be made up in this place, or why none. */
function canRefill(s: CampaignState, p: Place, worn: readonly CampaignUnit[]): readonly CampaignUnit[] | string {
  if (!worn.length) return 'Nobody there has any losses.';
  if (besieged(s, p)) return NEAR;
  if (s.regions[p.region] !== holderOf(s, p)) return LORD;
  const able = worn.filter(u => teaches(s, p, holderOf(s, p), u.t) === true);
  return able.length ? able : String(teaches(s, p, holderOf(s, p), worn[0]!.t));
}

/** What lies in the stores of one of his places. What mines and smiths bring and take is in `change`, and what is on the road in `coming`. */
function shelves(l: Land, s: CampaignState, p: Place): { readonly stores: NonNullable<CityView['stores']>; readonly smiths: readonly Shop[] } {
  const has = storeOf(s, p.id), next = workAll(l, s, s.player), will = storeOf(next.s, p.id), due = caravansOf(s).filter(c => c.goal === p.id && c.to === s.player);
  const stores = GOODS.map(good => ({ good, now: has[good] ?? 0, change: (will[good] ?? 0) - (has[good] ?? 0), coming: due.reduce((n, c) => n + (c.load[good] ?? 0), 0) })).filter(x => x.now || x.change || x.coming);
  return { stores, smiths: (next.shops.get(p.id) ?? []).map(({ less: _, able: __, lacks: ___, ...x }) => x) };
}

/** One of the player's own places, as a panel shows it. */
export function city(l: Land, s: CampaignState, id: PlaceId): CityView | null {
  const p = l.placeById.get(id), f = s.player;
  if (!p || holderOf(s, p) !== f) return null;
  const e = s.economy!, tax: TaxLevel = taxOf(s, f), now = pool(s, p), worn = present(s, p).filter(missing), ok = canRefill(s, p, worn), able = typeof ok === 'string' ? worn : ok;
  const coin = able.reduce((n, u) => n + priced(u.t, missing(u)), 0), need = able.reduce((n, u) => n + drawn(u.t, missing(u)), 0), all = lossesOf(able), { stores, smiths } = shelves(l, s, p), kits = equipment(l, s, p), everybody = equipAll(l, s, p), done = typeof ok === 'string' ? null : refill(l, s, p, ok);
  const offer = (t: string): RecruitOffer => { const cost = costOf(t), full = typeOf(t).men, lacks = lacking(s, p, f, t); return { ...(lacks && { lacks }), t, coin: cost.coin, men: cost.manpower, grain: eats({ t, men: full }), turns: turnsFor(f, t), ...(cost.bronze && { bronze: cost.bronze }), ok: canTrain(l, s, p, t), ...(knows && !isElite({ t }) && { kits: kitsFor(l, s, p, t) }) }; }, knows = knowsKit(l, s, f);
  return {
    place: id, coin: placeCoin(l, s, p), grain: placeGrain(l, s, p), men: s.regions[p.region] === f ? { now, most: mostMen(l, p.region, tax), grows: growth(l, p.region, now, tax) } : { now: 0, most: 0, grows: 0 },
    offers: trained(f).map(offer), training: inTraining(s, p).map(t => ({ ...t, turnsLeft: t.ready - s.turn })), slots: slotsOf(s, p), ...site(l, s, p), roads: roadsFrom(l, s, p),
    // What will really join, and what that costs. Only when nobody can: what all of it would take.
    refill: worn.length ? { coin: done?.coin ?? coin, men: done?.men ?? need, ...Object.fromEntries(Object.entries(done?.goods ?? all).filter(([, n]) => n)), units: able.map(u => u.id), ...(done?.from.length && { from: done.from }), ok: typeof ok === 'string' ? ok : done ? true : shortOf(l, s, p, able) } : null,
    ...(kits && { equip: kits }), ...(everybody && { equipAll: everybody }), ...(smiths.length > 0 && { smiths }), ...(stores.length > 0 && { stores }),
  };
}
