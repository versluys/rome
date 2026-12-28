// Settling a land battle without playing it (Eric, Dec 24; every battle since #326). This only works out a result.
// It goes into the state as the same `battle` order that ends a played battle, so battles.ts does all that follows.
// The rule is a few numbers in rules.ts, read off battles the computer fought against itself in the real rules.
// tests/campaign/settling/ fights such battles, reads the numbers off them and compares.
import type { Side } from '../shared/battle';
import type { CampaignArmy, CampaignState, CampaignUnit, SettleLoss, SettleLosses, SettleOffer, UnitOutcome } from '../shared/campaign';
import { isGeneral, kitPercent, menOf, typeOf } from './armies';
import { fighters } from './battles';
import { battleSite, siteKey } from './fields';
import type { Land } from './land';
import { asOne } from './places';
import { roll } from './rng';
import type { Shut } from './sieges';
import { FLED_BACK_PERCENT, SETTLE_BLEEDS, SETTLE_GATE, SETTLE_GATE_HORSE, SETTLE_GENERAL, SETTLE_GENERAL_FALLS, SETTLE_GROUND, SETTLE_HOLDS, SETTLE_KILLED, SETTLE_LUCK, SETTLE_MOST, SETTLE_POWER, SETTLE_PRICE, SETTLE_SHOOTERS, SETTLE_SHUT, SETTLE_SURE, SETTLE_WORN, SETTLE_WORTH } from './rules';

/** `gate`: a city whose gate stands open. Behind a wall of stone it is shut, and what the attacker breaks it with decides (#373). */
export type Circumstance = Fair | Shut;
export type Fair = 'open' | 'stand' | 'gate';
/** A shut gate is a gate in everything that was measured there, but for what it is worth to hold and what winning costs. */
const shut = (how: Circumstance): how is Shut => how in SETTLE_SHUT;
const like = (how: Circumstance): Fair => (shut(how) ? 'gate' : how);
/** What the defenders are worth for 100 of the attackers. At an open gate that goes by all the men in the battle, in a straight line from the first line of SETTLE_GATE to the second. */
export function holds(how: Circumstance, men: number, gate: typeof SETTLE_GATE = SETTLE_GATE): number {
  if (how !== 'gate') return shut(how) ? SETTLE_SHUT[how].holds : SETTLE_HOLDS[how];
  const [[few, least], [many, most]] = gate;
  return least + ((most - least) * (Math.min(many, Math.max(few, men)) - few)) / (many - few);
}
/** How the pending battle is fought. */
export const howFought = (s: CampaignState, stand: boolean): Circumstance => { const { place, siege } = s.battle!; return siege ? (siege.ram ? 'ram' : siege.roof ? 'roof' : 'axes') : place !== undefined ? 'gate' : stand ? 'stand' : 'open'; };
type Units = readonly CampaignUnit[];

/** What a unit is worth in battle: its men, and a little for those it lacks, each by what a man of its type is worth with the arms and armor it has. In ten thousandths of a plain man. */
const worth = (u: CampaignUnit, how: Circumstance): number => (u.men * 100 + (typeOf(u.t).men - u.men) * (like(how) === 'gate' ? SETTLE_WORN.gate : SETTLE_WORN.field)) * Math.round((typeOf(u.t).val * (SETTLE_WORTH[u.t] ?? 100) * kitPercent(u)) / 100);
const shoots = (u: CampaignUnit): boolean => typeOf(u.t).cls === 'archer' || typeOf(u.t).cls === 'skirm';
/** How much of its worth each unit of shooters counts for, 0 to 1: in full as many men as the others can cover, the best first, and those beyond that less. So one more unit never takes away from what the others are worth. */
export function covered(shooters: readonly { readonly men: number; readonly worth: number }[], others: number, rest: number = SETTLE_SHOOTERS.rest): number[] {
  const keep = shooters.map(() => 1);
  let room = SETTLE_SHOOTERS.each * others;
  for (const [i, { men }] of [...shooters.entries()].sort(([, a], [, b]) => b.worth * a.men - a.worth * b.men)) { keep[i] = 1 - ((Math.max(0, men - room) / men) * (100 - rest)) / 100; room = Math.max(0, room - men); }
  return keep;
}
/**
 * The strength of a side: what its units are worth. An army with a general is worth more. His guard is not
 * counted besides, unless it is worth more than all the others. At a gate horse is worth less.
 */
export function strength(units: Units, how: Circumstance = 'open'): number {
  const one = (u: CampaignUnit): number => (like(how) === 'gate' && typeOf(u.t).cls === 'cav' ? (worth(u, how) * SETTLE_GATE_HORSE) / 100 : worth(u, how)), all = (us: Units): number => us.reduce((n, u) => n + one(u), 0);
  const guard = units.filter(isGeneral), rank = units.filter(u => !isGeneral(u)), line = rank.filter(u => !shoots(u));
  const bows = rank.filter(shoots).map(u => ({ men: u.men, worth: one(u) })), keep = covered(bows, menOf({ units: line }));
  const force = Math.max(all(guard), bows.reduce((n, u, i) => n + u.worth * keep[i]!, all(line)));
  return Math.round(guard.length ? (force * SETTLE_GENERAL) / 100 : force);
}
/** The men in a battle whose number makes a gate harder to storm. The guards of the generals are not among them, so that more of them never do harm. */
const crowd = (units: Units): number => menOf({ units: units.filter(u => !isGeneral(u)) });

/** How the chances stand, the defenders being worth `ground` for 100 on the open field: attackers' strength for 100 of the defenders', and the attackers' chance in ten thousand. All or nothing where one side cannot win. */
export function chances(a: Units, d: Units, how: Circumstance, ground = 100): { readonly ratio: number; readonly chance: number } {
  const mine = strength(a, how), his = (strength(d, how) * holds(how, crowd(a) + crowd(d)) * ground) / 10000, ratio = (mine * 100) / his;
  if (ratio >= SETTLE_SURE) return { ratio, chance: 10000 };
  if (ratio * SETTLE_SURE <= 10000) return { ratio, chance: 0 };
  let odds = 1;
  for (let i = 0; i < SETTLE_POWER; i++) odds *= ratio / 100;
  return { ratio, chance: Math.round((10000 * odds) / (1 + odds)) };
}

const share = (men: number, percent: number): number => Math.floor((men * percent + 50) / 100);

/**
 * `dead` men spread over the units: a unit's share goes by its men, by its kind and by luck, and none has more dead than `most`.
 * What rounding leaves goes to the units with the largest share.
 */
function spread(units: Units, dead: number, how: 'winner' | 'beaten', most: (u: CampaignUnit) => number, next: () => number): number[] {
  const [least, wide] = [SETTLE_LUCK[how][0], SETTLE_LUCK[how][1] - SETTLE_LUCK[how][0] + 1];
  const weight = units.map(u => u.men * SETTLE_BLEEDS[how][typeOf(u.t).cls] * (least + (next() % wide))), all = Math.max(1, weight.reduce((a, b) => a + b, 0));
  const out = units.map((u, i) => Math.min(most(u), Math.floor((dead * weight[i]!) / all)));
  let left = dead - out.reduce((a, b) => a + b, 0);
  for (const i of units.map((_, i) => i).sort((i, j) => weight[j]! - weight[i]! || i - j)) { const more = Math.min(left, most(units[i]!) - out[i]!); out[i]! += more; left -= more; }
  return out;
}

/** How the pending battle can be settled, or null when none is pending. */
export function settling(l: Land, s: CampaignState): SettleOffer | null {
  const f = fighters(l, s);
  if (!f || !s.battle) return null;
  const sides = f.map(asOne) as [CampaignArmy, CampaignArmy], how = howFought(s, !!sides[1].stand);
  const force = sides.map(x => strength(x.units, how)) as [number, number], men = sides.map(menOf) as [number, number], site = battleSite(l.world, s), { chance } = chances(sides[0].units, sides[1].units, how, (site && SETTLE_GROUND[siteKey(site)]) ?? 100);

  // What it costs if side `w` wins. The winner pays a share of as many of his own men as are worth what the beaten side is worth, and of the beaten a share is killed. The rest run.
  const cost = (w: Side) => {
    const b = (1 - w) as Side, equal = (force[b] * men[w]) / force[w], top = Math.min(share(men[w], SETTLE_MOST), men[w] - Math.max(1, sides[w].units.filter(isGeneral).length));
    const paid = (percent: number): number => Math.min(top, share(equal, percent)), fallen = (percent: number): number => share(men[b], percent);
    return { b, paid, fallen, price: (shut(how) ? SETTLE_SHUT[how].price : SETTLE_PRICE[like(how)])[w], killed: SETTLE_KILLED[like(how)][w] };
  };
  // Of those who run, FLED_BACK_PERCENT come back, rounded down for each unit.
  const gone = (b: Side, dead: number): number => men[b] - Math.floor(((men[b] - dead) * FLED_BACK_PERCENT) / 100);
  /** What each side loses if side `w` wins, or null when it cannot. */
  const told = (w: Side): SettleLosses | null => {
    if (chance === (w ? 10000 : 0)) return null;
    const { b, paid, fallen, price, killed } = cost(w), mine = { least: paid(price[0]), most: paid(price[1]) }, his = { least: gone(b, fallen(killed[0])), most: Math.min(men[b], gone(b, fallen(killed[1])) + sides[b].units.length) };
    return w ? [his, mine] : [mine, his];
  }, byWinner = [told(0), told(1)] as const;
  const span = (k: Side): SettleLoss => { const all = byWinner.flatMap(x => x?.[k] ?? []); return { least: Math.min(...all.map(x => x.least)), most: Math.max(...all.map(x => x.most)) }; };

  // Drawn from the seed of the battle and not from the campaign's own numbers, so asking changes nothing and the answer stays the same.
  let rng = s.battle.seed >>> 0;
  const next = (): number => { const r = roll(rng); rng = r.rng; return r.value; }, between = ([least, most]: readonly [number, number]): number => least + (next() % (most - least + 1));
  const w: Side = next() % 10000 < chance ? 0 : 1, { b, paid, fallen, price, killed } = cost(w), won = sides[w].units, lost = sides[b].units;
  // No unit of the winner loses more than half of its men, or twice the share the whole side loses, whichever is more. A general who wins lives.
  const bill = paid(between(price)), most = (u: CampaignUnit): number => Math.min(isGeneral(u) ? u.men - 1 : u.men, Math.max(Math.floor(u.men / 2), Math.ceil((2 * bill * u.men) / men[w])));
  const winners = spread(won, bill, 'winner', most, next);
  // A beaten one falls or not, and with him all his guard. If he lives, enough of them get away to bring him home.
  let dead = fallen(between(killed));
  const falls = lost.map(u => { const he = isGeneral(u) && next() % 100 < SETTLE_GENERAL_FALLS.full + SETTLE_GENERAL_FALLS.lacks * (typeOf(u.t).men - u.men) && u.men <= dead; if (he) dead -= u.men; return he; }), rest = lost.map((u, i) => (falls[i] ? { ...u, men: 0 } : u));
  const losers = spread(rest, dead, 'beaten', u => (isGeneral(u) && u.men > 3 ? u.men - 2 : u.men), next).map((n, i) => (falls[i] ? lost[i]!.men : n));
  const units: [UnitOutcome[], UnitOutcome[]] = [[], []];
  units[w] = won.map((u, i) => ({ left: u.men - winners[i]!, killed: winners[i]!, fled: 0 }));
  units[b] = lost.map((u, i) => ({ left: 0, killed: losers[i]!, fled: u.men - losers[i]! }));
  return {
    losses: [span(0), span(1)], byWinner,
    odds: chance === 0 || chance === 10000 ? chance / 100 : Math.min(90, Math.max(10, Math.round(chance / 1000) * 10)),
    order: { kind: 'battle', winner: w, units },
  };
}
