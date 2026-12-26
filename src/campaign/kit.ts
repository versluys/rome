// Arms and armor for the men (#359): what it takes, who can have it, the order `equip`, and what the panel offers.
// What a piece is worth where armies are compared is in armies.ts, and the forge that makes it in metal.ts.
import type { Kit } from '../shared/battle';
import type { CampaignOrder, CampaignState, CampaignUnit, CityView, Good, Goods, KitOffer } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { costOf, isGeneral, men, typeOf, withArmy } from './armies';
import { levelOf } from './built';
import { held, pay } from './economy';
import { isElite, theElite } from './elites';
import type { Land, Place } from './land';
import { amount, lies, PIECES, storeOf, takeOut, type Piece } from './metal';
import type { News } from './news';
import { garrisonOf, holderOf, ownPlace, withGarrison } from './places';
import { besieged, NEAR, present } from './recruit';
import { KIT_COIN, KIT_MEN } from './rules';

/** What a piece does for the men, until the Sim says it more exactly. */
const DOES: Readonly<Record<Piece, string>> = { arms: 'Hits harder.', armor: 'Loses fewer men to blows and arrows.' };
export const piecesOf = (k: Kit | undefined): Piece[] => PIECES.filter(x => k?.[x]);

const rides = (t: string): boolean => !!typeOf(t).mounted;
/** A horse wears armor when its type pays more bronze than its riders alone would. */
const barded = (t: string): boolean => rides(t) && (costOf(t).bronze ?? 0) > Math.ceil(typeOf(t).men / KIT_MEN.riders);
/** How often a piece is counted for so many men: once, or twice for armor on horses that wear it. */
const times = (t: string, piece: Piece): number => (piece === 'armor' && barded(t) ? 2 : 1);
const each = (t: string): number => (rides(t) ? KIT_MEN.riders : KIT_MEN.foot);
/** Pieces of a kind for so many men of a type. */
export const kitFor = (t: string, n: number, piece: Piece): number => Math.ceil(n / each(t)) * times(t, piece);
/** The most men so many pieces are enough for. */
export const menFor = (t: string, pieces: number, piece: Piece): number => Math.floor(pieces / times(t, piece)) * each(t);

/** Coin for fitting so many pieces. */
export const fitting = (goods: Goods): number => PIECES.reduce((n, x) => n + (goods[x] ?? 0) * KIT_COIN[x], 0);
/** What it takes to give some units these pieces, as far as they lack them. */
export function kitOf(units: readonly CampaignUnit[], pieces: readonly Piece[]): Goods {
  const n = { arms: 0, armor: 0 };
  for (const u of units) for (const x of pieces) if (!u.kit?.[x]) n[x] += kitFor(u.t, u.men, x);
  return { ...(n.arms && { arms: n.arms }), ...(n.armor && { armor: n.armor }) };
}
export const lacksOf = (need: number, g: Good, city: string, has: number): string => `It takes ${amount(need, g)}, and ${city} can draw on ${has || 'none'}.`;
/** Whether a city can hand out so much, or why not: with the coin for fitting, and `besides` for whatever else is paid at once. */
export function canArm(l: Land, s: CampaignState, p: Place, goods: Goods, besides = 0): true | string {
  for (const x of PIECES) { const need = goods[x] ?? 0, has = need ? lies(l, s, p, x) : 0; if (has < need) return lacksOf(need, x, p.name, has); }
  const coin = fitting(goods) + besides, has = s.economy!.treasury[holderOf(s, p)].coin;
  return has >= coin || `It costs ${coin} coin, and you have ${has}.`;
}
/** The units have the pieces, and stores and treasury have paid. Ask `canArm` first. An army marches on as before. */
export function handOut(l: Land, start: CampaignState, p: Place, units: readonly CampaignUnit[], pieces: readonly Piece[]): CampaignState {
  const f = holderOf(start, p), goods = kitOf(units, pieces), ids = new Set(units.map(u => u.id)), more = Object.fromEntries(pieces.map(x => [x, true])) as Kit;
  const fit = (us: readonly CampaignUnit[]): CampaignUnit[] => us.map(u => (ids.has(u.id) ? { ...u, kit: inLine({ ...u.kit, ...more }) } : u));
  let s = pay(takeOut(l, start, p, goods), f, -fitting(goods));
  for (const a of start.armies) if (a.faction === f && a.units.some(u => ids.has(u.id))) s = withArmy(s, a.id, { units: fit(a.units) });
  return garrisonOf(s, p.id).some(u => ids.has(u.id)) ? withGarrison(s, p.id, fit(garrisonOf(s, p.id))) : s;
}
/** A kit of these pieces and no others. */
export const kitWith = (pieces: readonly Piece[]): Kit => inLine(Object.fromEntries(pieces.map(x => [x, true])) as Kit);
/** The pieces in one order, so that the same kit is always the same JSON. */
const inLine = (k: Kit): Kit => Object.fromEntries(piecesOf(k).map(x => [x, true]));

/** The order `equip`, for the player. Words when refused. */
export function equip(l: Land, s: CampaignState, o: Extract<CampaignOrder, { kind: 'equip' }>, news: News): CampaignState | string {
  const p = ownPlace(l, s, o.place, news), pieces = piecesOf(o.kit);
  if (typeof p === 'string') return p;
  if (!pieces.length) return 'Pick arms, armor or both.';
  if (!o.units.length) return 'Pick at least one unit.';
  if (new Set(o.units).size !== o.units.length) return 'Every unit can be named once.';
  const all = present(s, p).filter(u => o.units.includes(u.id)), units = all.filter(u => pieces.some(x => !u.kit?.[x]));
  if (all.length !== o.units.length) return `Not all of those units are at ${p.name}.`;
  const own = all.find(isElite);
  if (own) return `${theElite(own.t).replace('the', 'The')} have arms of their own, and a forge can give them no others.`;
  if (!units.length) return `They have ${pieces.join(' and ')} already.`;
  if (besieged(s, p)) return NEAR;
  const goods = kitOf(units, pieces), ok = canArm(l, s, p, goods), n = units.reduce((k, u) => k + u.men, 0);
  if (ok !== true) return ok;
  news.add({ kind: 'ranks', hex: p.hex, place: p.id, text: `${men(n)} at ${p.name} ${n === 1 ? 'takes' : 'take'} up new ${pieces.filter(x => goods[x]).join(' and ')}, for ${fitting(goods)} coin.` });
  return handOut(l, s, p, units, pieces);
}

/** Whether a faction has arms or armor in any store, or a forge to make them. Until then no panel speaks of them. */
export const knowsKit = (l: Land, s: CampaignState, f: FactionCode): boolean => held(l, s, f).some(p => levelOf(s, p, 'forge') > 0 || PIECES.some(x => storeOf(s, p.id)[x]));
function offer(l: Land, s: CampaignState, p: Place, t: string, n: number, piece: Piece, besides = 0): KitOffer {
  const need = kitFor(t, n, piece);
  return { piece, need, coin: need * KIT_COIN[piece], does: DOES[piece], ok: besieged(s, p) ? NEAR : canArm(l, s, p, { [piece]: need }, besides) };
}
/** What a new unit of a type can be trained with. The price of the unit itself has to be there too. */
export const kitsFor = (l: Land, s: CampaignState, p: Place, t: string): readonly KitOffer[] => PIECES.map(x => offer(l, s, p, t, typeOf(t).men, x, costOf(t).coin));
/** The units in a place that lack a piece, in the order they get it: who is worth most in battle first, and generals with their guards after all others. */
export const without = (s: CampaignState, p: Place, piece: Piece): CampaignUnit[] => present(s, p).filter(u => !u.kit?.[piece] && !isElite(u))
  .sort((a, b) => Number(isGeneral(a)) - Number(isGeneral(b)) || typeOf(b.t).val * b.men - typeOf(a.t).val * a.men || a.id - b.id);
/**
 * One piece for everybody in a place who lacks it. When it does not reach for all: the ones it reaches, one after the other, what those
 * take, and why not all. When it reaches nobody: what all would take.
 */
export function equipAll(l: Land, s: CampaignState, p: Place): CityView['equipAll'] {
  if (!knowsKit(l, s, holderOf(s, p))) return undefined;
  const all = PIECES.flatMap(piece => {
    const lack = without(s, p, piece), whole = kitOf(lack, [piece]), ok = besieged(s, p) ? NEAR : canArm(l, s, p, whole);
    if (!lack.length) return [];
    let left = lies(l, s, p, piece), purse = s.economy!.treasury[holderOf(s, p)].coin;
    const some = ok === true ? lack : ok === NEAR ? [] : lack.filter(u => { const n = kitFor(u.t, u.men, piece), coin = n * KIT_COIN[piece]; if (n > left || coin > purse) return false; left -= n; purse -= coin; return true; });
    const goods = some.length ? kitOf(some, [piece]) : whole;
    return [[piece, { units: some.map(u => u.id), need: goods[piece]!, coin: fitting(goods), ok }] as const];
  });
  return all.length ? Object.fromEntries(all) : undefined;
}
/** What the units that stand in a place can still be given, by their id. */
export function equipment(l: Land, s: CampaignState, p: Place): Readonly<Record<number, readonly KitOffer[]>> | undefined {
  if (!knowsKit(l, s, holderOf(s, p))) return undefined;
  const all = present(s, p).filter(u => !isElite(u)).map(u => [u.id, PIECES.filter(x => !u.kit?.[x]).map(x => offer(l, s, p, u.t, u.men, x))] as const).filter(([, x]) => x.length);
  return all.length ? Object.fromEntries(all) : undefined;
}
