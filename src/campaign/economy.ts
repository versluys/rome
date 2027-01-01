// Coin, grain and men (#306): what the land gives, what armies eat, what a realm can expect next turn, and the end
// of the turn that does exactly that. The accounts and the end of the turn ask the same functions, so what the
// player reads is what happens. Whole numbers only: every line is rounded down by itself, and sums add up lines.
import { FACTION_NAMES, sidesOf, TAX_LEVELS, type AccountLine, type CampaignState, type CampaignUnit, type Economy, type PlaceId, type RealmView, type TaxLevel, type Treasury, type SideId } from '../shared/campaign';
import type { Yield } from '../shared/hexmap';
import { aboard, armyById, costOf, inOrder, isGeneral, men, typeOf } from './armies';
import { completed, granaryMore, knowWalls, marketPercent, sacked } from './built';
import { expected } from './caravans';
import { isElite } from './elites';
import type { Land, Place } from './land';
import { withStores } from './metal';
import type { News } from './news';
import { crews } from './ships';
import { garrisonOf, holderOf, withGarrison } from './places';
import { isHeir, STORY_GRAIN_PERCENT } from './story';
import {
  CITY_COIN, COIN_WORTH, COURT_PERCENT, GOODS_PER_COIN, GRAIN_PRICE, GRANARY, HOARD, HUNGER_PERCENT, MARKET_PERCENT, MEN_CITY, MEN_LAND, MEN_START_PERCENT, MEN_TURNS, MINE_COIN, START_COIN, START_GRAIN_PERCENT, TAX, TAKEN_MEN_PERCENT, YIELD_PER_GRAIN,
} from './rules';
import { purseOf, taxOf } from './sides';

// ---- What a place gives ----

const GOODS: readonly Exclude<Yield, 'grain'>[] = ['cattle', 'timber', 'wine'];
type Source = 'city' | 'land' | 'mines';
/** What a place brings before the tax setting: coin times 10,000 by source, grain, and the names of its mines. */
interface Gives { readonly city: number; readonly land: number; readonly mines: number; readonly grain: number; readonly pits: readonly string[] }
const read = new WeakMap<Land, ReadonlyMap<PlaceId, Gives>>();

/** A town has its share of the region's land and the mines it sits on. The capital has the rest. What a founded town has comes off the capital's part to the last bit, so the region gives as much as before. */
function gives(l: Land, p: Place): Gives {
  let all = read.get(l);
  if (!all) read.set(l, all = new Map(l.places.map(x => [x.id, worth(l, x)] as const)));
  return all.get(p.id)!;
}
function worth(l: Land, p: Place): Gives {
  const { region, towns, ores } = l.goods, r = region.get(p.region), mine = towns.get(p.key), others = l.places.filter(t => t.kind === 'town' && !t.founded && t.region === p.region).map(t => towns.get(t.key)!);
  const share = p.kind === 'town' ? mine!.share : Math.max(0, 100 - others.reduce((n, t) => n + t.share, 0)), less = p.kind === 'capital' ? l.places.filter(t => t.founded && t.region === p.region).map(t => worth(l, t)) : [], taken = new Set(others.flatMap(t => t.ores));
  const pits = (p.kind === 'town' ? mine!.ores : (r?.ores ?? []).filter(o => !taken.has(o))).flatMap(o => ores.get(o) ?? []), goods = GOODS.reduce((n, g) => n + (r?.yields[g] ?? 0) * COIN_WORTH[g], 0);
  return {
    city: p.size ? CITY_COIN[p.kind][p.size] * 10_000 : 0, land: Math.floor((goods * share * 100) / GOODS_PER_COIN) - less.reduce((n, t) => n + t.land, 0),
    mines: pits.reduce((n, o) => n + MINE_COIN[o.ore][o.size], 0) * 10_000,
    grain: Math.floor(((r?.yields.grain ?? 0) * share) / (100 * YIELD_PER_GRAIN)) - less.reduce((n, t) => n + t.grain, 0), pits: pits.map(o => `${o.name} (${o.ore})`),
  };
}
const coinOf = (l: Land, p: Place, from: Source, tax: TaxLevel): number => Math.floor((gives(l, p)[from] * TAX[tax].coin) / 1_000_000);
const SOURCES: readonly Source[] = ['city', 'land', 'mines'];
/** What the place itself gives, without a market. A war aim goes by this: nobody knows what stands in a place he cannot see. */
export const incomeOf = (l: Land, p: Place, tax: TaxLevel): number => SOURCES.reduce((n, x) => n + coinOf(l, p, x, tax), 0);
/** What a market brings on top of all that (#352). */
const market = (l: Land, p: Place, tax: TaxLevel, percent: number): number => { const g = gives(l, p); return Math.floor(((g.city + g.land + g.mines) * TAX[tax].coin * percent) / 100_000_000); };
export const marketCoin = (l: Land, s: CampaignState, p: Place, level: 1 | 2): number => market(l, p, taxOf(s, holderOf(s, p)), MARKET_PERCENT[level - 1]!);
const takeOf = (l: Land, s: CampaignState, p: Place, tax: TaxLevel): number => incomeOf(l, p, tax) + market(l, p, tax, marketPercent(s, p));

/** The most men a region can have ready, at this tax setting. */
export function mostMen(l: Land, region: string, tax: TaxLevel): number {
  const p = l.placeById.get(`capital:${region}`)!, y = l.goods.region.get(region)?.yields;
  return Math.floor((((p.size ? MEN_CITY[p.size] : 0) + Math.floor(((y?.grain ?? 0) + (y?.cattle ?? 0)) / MEN_LAND)) * TAX[tax].most) / 100);
}
/** How many men come of age in it next turn. Below 0 when high taxes drive some away. */
export function growth(l: Land, region: string, now: number, tax: TaxLevel): number {
  const most = mostMen(l, region, tax), full = mostMen(l, region, 'normal');
  return now > most ? -Math.min(now - most, Math.ceil(full / MEN_TURNS)) : Math.min(most - now, Math.ceil((full * TAX[tax].grows) / (100 * MEN_TURNS)));
}

// ---- What a unit eats and costs ----

export const eats = (u: { readonly t: string; readonly men: number }): number => Math.ceil((costOf(u.t).grain * u.men) / typeOf(u.t).men);
/** How many men of the region stand behind one unit, as horsemen and nobles count more than once. */
export const drawn = (t: string, n: number): number => Math.ceil((costOf(t).manpower * n) / typeOf(t).men);
export const priced = (t: string, n: number): number => Math.ceil((costOf(t).coin * n) / typeOf(t).men);
const sum = (us: readonly CampaignUnit[]): number => us.reduce((n, u) => n + eats(u), 0);
export const priceOf = (grain: number): number => Math.ceil((grain * GRAIN_PRICE.coin) / GRAIN_PRICE.grain);

// ---- The state ----

const each = <T>(s: CampaignState, f: (x: SideId) => T): Readonly<Partial<Record<SideId, T>>> => Object.fromEntries(sidesOf(s).map(x => [x, f(x)]));
export const held = (l: Land, s: CampaignState, f: SideId): Place[] => l.places.filter(p => holderOf(s, p) === f);
/** The most grain a faction can keep over the end of a turn: every capital stores some, and granaries that were built store more. */
export const granary = (l: Land, s: CampaignState, f: SideId): number => l.places.reduce((n, p) => n + (holderOf(s, p) === f ? (p.kind === 'capital' && p.size ? GRANARY[p.size] : 0) + granaryMore(s, p) : 0), 0);

/** What every faction starts with, for the regions it holds now. */
export function freshEconomy(l: Land, s: CampaignState): Economy {
  return {
    treasury: each(s, (f): Treasury => ({ coin: START_COIN, grain: Math.floor((granary(l, s, f) * (isHeir(f) ? STORY_GRAIN_PERCENT : START_GRAIN_PERCENT)) / 100) })), taxes: each(s, (): TaxLevel => 'normal'),
    men: Object.fromEntries(l.regionIds.map(r => [r, Math.floor((mostMen(l, r, 'normal') * MEN_START_PERCENT) / 100)])), training: [],
  };
}
/** A save from before spiral 2 gets an economy when it is read, one from before the tin road its stores, and one from before the walls those of the seats. */
export const withEconomy = (l: Land, s: CampaignState): CampaignState => knowWalls(l, withStores(l, s.economy ? s : { ...s, economy: freshEconomy(l, s) }));
export const change = (s: CampaignState, c: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
export const pay = (s: CampaignState, f: SideId, coin: number, grain = 0): CampaignState => { const e = s.economy!, t = purseOf(s, f); return change(s, { treasury: { ...e.treasury, [f]: { coin: t.coin + coin, grain: t.grain + grain } } }); };
/** Men come from a region's pool, or go back to it: never over the most it holds, and never fewer for coming back. */
export function draw(l: Land, s: CampaignState, region: string, n: number, f: SideId): CampaignState {
  const e = s.economy!, now = e.men[region] ?? 0, next = n >= 0 ? now - n : Math.max(now, Math.min(mostMen(l, region, taxOf(s, f)), now - n));
  return change(s, { men: { ...e.men, [region]: next } });
}

/** A place has a new holder: nobody finishes training for the old one, its buildings are a level lower, and few men of a region that was just taken want to serve. */
export function fallen(before: CampaignState, s: CampaignState, l: Land, region?: string): CampaignState {
  const e = s.economy;
  if (!e) return s;
  const taken = l.places.filter(p => holderOf(before, p) !== holderOf(s, p)), lost = e.training.filter(t => taken.some(p => p.id === t.place));
  return change(sacked(s, taken), { training: e.training.filter(t => !lost.includes(t)), ...(region !== undefined && { men: { ...e.men, [region]: Math.floor(((e.men[region] ?? 0) * TAKEN_MEN_PERCENT) / 100) } }) });
}

// ---- The accounts ----

interface Books { /** What comes in. */ readonly coin: number; /** What the court spends of a full treasury. */ readonly court: number; readonly farms: number; readonly armies: number; /** What the crews of its ships eat. */ readonly ships: number; readonly inside: number; /** Grain that is not there. */ readonly short: number; /** Grain that does not fit in the granaries. */ readonly over: number; readonly leaving: number }
const armiesOf = (s: CampaignState, f: SideId): CampaignUnit[] => [...s.armies, ...aboard(s)].filter(a => a.faction === f).flatMap(a => a.units);
/** Everybody a faction feeds, in a fixed order: its armies, then its garrisons. */
const mouths = (l: Land, s: CampaignState, f: SideId): CampaignUnit[] => [...armiesOf(s, f), ...held(l, s, f).flatMap(p => garrisonOf(s, p.id))];
/** Of the men who go hungry a share leaves, rounded up. The general's guard is fed first. */
const leave = (units: readonly CampaignUnit[], short: number, eaten: number): number => { const n = units.reduce((k, u) => k + (isGeneral(u) ? 0 : u.men), 0); return short > 0 ? Math.min(n, Math.ceil((n * short * HUNGER_PERCENT) / (eaten * 100))) : 0; };

/** The end of this turn for one faction, as if nothing else happened. */
export function books(l: Land, s: CampaignState, f: SideId): Books {
  const e = s.economy!, places = held(l, s, f), farms = places.reduce((n, p) => n + gives(l, p).grain, 0), armies = sum(armiesOf(s, f)), ships = crews(s, f), inside = places.reduce((n, p) => n + sum(garrisonOf(s, p.id)), 0);
  const left = purseOf(s, f).grain + farms - armies - ships - inside, short = Math.max(0, -left), over = Math.max(0, left - granary(l, s, f));
  return { coin: places.reduce((n, p) => n + takeOf(l, s, p, taxOf(s, f)), 0), court: Math.floor((Math.max(0, purseOf(s, f).coin - HOARD) * COURT_PERCENT) / 100), farms, armies, ships, inside, short, over, leaving: short ? leave(mouths(l, s, f), short, armies + ships + inside) : 0 };
}

const line = (label: string, amount: number, tip: string): AccountLine[] => (amount ? [{ label, amount, tip }] : []);
const TIPS: Readonly<Record<Source, readonly [string, string]>> = {
  city: ['Cities', 'What the people of your capitals and towns pay. A bigger city pays far more.'],
  land: ['Land', 'Cattle, timber and wine from the land round your cities. A town keeps its share for whoever holds it.'],
  mines: ['Mines', 'Gold and silver pay the most. Copper, iron and tin pay little, and all three also go into the stores of the city.'],
};
const coinLines = (l: Land, s: CampaignState, places: readonly Place[], tax: TaxLevel): AccountLine[] => [...SOURCES.flatMap(x => {
  const pits = x === 'mines' && places.length === 1 ? gives(l, places[0]!).pits : [];
  return line(TIPS[x][0], places.reduce((n, p) => n + coinOf(l, p, x, tax), 0), `${TIPS[x][1]}${pits.length ? ` Here: ${pits.join(', ')}.` : ''}`);
}), ...line('Markets', places.reduce((n, p) => n + market(l, p, tax, marketPercent(s, p)), 0), 'What markets bring on top. A market brings the more, the more coin its place gives without it.')];
export const placeCoin = (l: Land, s: CampaignState, p: Place): AccountLine[] => coinLines(l, s, [p], taxOf(s, holderOf(s, p)));
export const placeGrain = (l: Land, s: CampaignState, p: Place): AccountLine[] => [
  ...line('Farms', gives(l, p).grain, p.kind === 'town' ? 'The town\'s share of what the region grows.' : 'What the region grows, without the shares of its towns.'),
  ...line('Garrison', -sum(garrisonOf(s, p.id)), 'What the men inside eat. Ten men on foot eat 1 grain a turn. A rider and his horse eat as much as four men.'),
];

export function realm(l: Land, s: CampaignState): RealmView {
  const f = s.player, e = s.economy!, { s: after, trade } = expected(l, s), b = books(l, after, f), places = held(l, s, f), regions = places.filter(p => p.kind === 'capital').map(p => p.region), full = granary(l, s, f);
  return {
    treasury: purseOf(s, f), tax: taxOf(s, f),
    taxes: Object.fromEntries(TAX_LEVELS.map(t => [t, { coin: places.reduce((n, p) => n + takeOf(l, s, p, t), 0), men: regions.reduce((n, r) => n + growth(l, r, e.men[r] ?? 0, t), 0) }])) as Record<TaxLevel, { coin: number; men: number }>,
    coin: [...coinLines(l, s, places, taxOf(s, f)), ...line('Metal bought', trade.bought, 'Your cities send for copper or tin when they are short of bronze, and for iron, arms or armor when a forge of yours is. This is the metal and its freight. Winter and bad roads make it dearer.'), ...line('Metal sold', trade.sold, 'For metal of yours that reaches its buyer, and your coin again for a caravan that has to turn back.'),
      ...line('Treaties', (s.pacts ?? []).reduce((n, p) => n + (p.coin && p.until >= s.turn ? (p.to === f ? p.coin : p.by === f ? -p.coin : 0) : 0), 0), 'Coin that comes or goes every turn because you agreed on it with another faction.'),
      ...line('Court', -b.court, `A full treasury is soon spent on feasts, gifts and officials: ${COURT_PERCENT} of every 100 coin over ${HOARD} each turn.`)],
    grain: [
      ...line('Farms', b.farms, 'What your land grows. It is the same in every season.'), ...line('Armies', -b.armies, 'Ten men on foot eat 1 grain a turn. A rider and his horse eat as much as four men.'),
      ...line('Ships', -b.ships, 'What the crews of your ships eat.'), ...line('Garrisons', -b.inside, 'Men inside a city eat as much as men in the field.'), ...line('Does not fit', -b.over, `Your granaries hold ${full} grain. What is over that at the end of the turn rots.`),
      ...line('Missing', b.short, `So much grain is not there. ${men(b.leaving)} would leave for want of it.`),
    ],
    starving: b.leaving, missing: b.short, room: Math.max(0, full - purseOf(s, f).grain), price: GRAIN_PRICE,
  };
}

// ---- The end of the turn ----

/** Units with men gone, in the order of `mouths`, so that exactly `n` leave, spread evenly. */
function thin(units: readonly CampaignUnit[], n: number): Map<number, number> {
  const all = units.filter(u => !isGeneral(u)), total = all.reduce((k, u) => k + u.men, 0), left = new Map<number, number>();
  let seen = 0, gone = 0;
  for (const u of all) { seen += u.men; const by = Math.floor((seen * n) / total); left.set(u.id, u.men - (by - gone)); gone = by; }
  return left;
}

/** Taxes come in, everybody eats, men come of age and those who have trained are ready. `s` is the turn that ends. */
export function closeBooks(l: Land, start: CampaignState, news: News): CampaignState {
  let s = start;
  if (s.economy!.sent) { const { sent: _, ...e } = s.economy!; s = { ...s, economy: e }; } // a new turn, and every region can send men again (#439)
  const grown = Object.fromEntries(Object.entries(s.economy!.men).map(([r, n]) => [r, n + growth(l, r, n, taxOf(s, s.regions[r]!))]));
  for (const f of sidesOf(s)) {
    if (s.out?.[f] !== undefined) continue; // its cities feed themselves and pay nobody (#344)
    const b = books(l, start, f), units = b.leaving ? mouths(l, start, f) : [];
    s = pay(s, f, b.coin - b.court, b.farms - b.armies - b.ships - b.inside + b.short - b.over);
    if (!b.leaving) continue;
    const left = thin(units, b.leaving), cut = (us: readonly CampaignUnit[]) => us.map(u => ({ ...u, men: left.get(u.id) ?? u.men })).filter(u => u.men > 0);
    s = { ...s, armies: s.armies.map(a => (a.faction === f ? { ...a, units: cut(a.units) } : a)).filter(a => a.units.length > 0) };
    if (s.fleets) s = { ...s, fleets: s.fleets.map(x => { if (x.faction !== f || !x.army) return x; const { army, ...ships } = x, units = cut(army.units); return units.length ? { ...ships, army: { ...army, units } } : ships; }) };
    for (const p of held(l, s, f)) if (garrisonOf(s, p.id).length) s = withGarrison(s, p.id, cut(garrisonOf(s, p.id)));
    if (f === s.player) {
      news.add({ kind: 'hungry', text: `There is no grain left. ${men(b.leaving)} ${b.leaving === 1 ? 'leaves' : 'leave'} your armies and garrisons.` });
      for (const a of start.armies) if (a.faction === f && !armyById(s, a.id)) news.add({ kind: 'hungry', hex: a.hex, army: a.id, text: `The ${a.name} has starved away.` });
    }
  }
  return completed(l, ready(l, change(s, { men: grown }), start.turn + 1, news), start.turn + 1, news);
}

/** Those who have trained long enough join the garrison of their place. */
function ready(l: Land, start: CampaignState, turn: number, news: News): CampaignState {
  let s = start;
  for (const t of start.economy!.training) {
    if (t.ready > turn) continue;
    const p = l.placeById.get(t.place)!, unit: CampaignUnit = { id: t.id, t: t.t, name: t.name, men: typeOf(t.t).men, ...(t.kit && { kit: t.kit }) };
    s = withGarrison(s, p.id, inOrder([...garrisonOf(s, p.id), unit]));
    if (holderOf(s, p) === s.player) news.add({ kind: 'trained', hex: p.hex, place: p.id, text: `The ${t.name} are ready in ${p.name}.${isElite(t) ? ' They wait there for a general.' : ''}` });
  }
  return change(s, { training: start.economy!.training.filter(t => t.ready > turn) });
}

/** The warning, a turn ahead: said when a turn begins, and in any order that brings it about. */
export function warn(l: Land, before: CampaignState, s: CampaignState, begins: boolean, news: News): void {
  const b = books(l, s, s.player);
  if (b.leaving && (begins || !books(l, before, s.player).leaving)) news.add({ kind: 'hungry', text: `The grain of ${FACTION_NAMES[s.player]} runs out at the end of this turn, and ${men(b.leaving)} will leave. Buy grain or send men home.` });
}
