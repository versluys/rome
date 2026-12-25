// Settling a battle that one side cannot win, without playing it (Eric, Dec 24). This only works out a result. It
// goes into the state as the same `battle` order that ends a played battle, so battles.ts does all that follows.
// It is not the auto-resolve of spiral 4: where both sides could win, the player still has to fight.
import type { CampaignArmy, CampaignState, CampaignUnit, SettleOffer, UnitOutcome } from '../shared/campaign';
import { farBigger, menOf, typeOf } from './armies';
import { fighters } from './battles';
import type { Land } from './land';
import { asOne } from './places';
import { roll } from './rng';
import { FLED_BACK_PERCENT, SETTLE_BLEEDS, SETTLE_KILLED, SETTLE_PRICE, SETTLE_WORTH_PERCENT } from './rules';

type Range = readonly [number, number];

/** What a side is worth in battle: its men, each by the battle value of his unit (`val` in src/data/units.ts), in hundredths. */
const worth = (units: readonly CampaignUnit[]): number => units.reduce((n, u) => n + u.men * Math.round(typeOf(u.t).val * 100), 0);
const share = (men: number, percent: number): number => Math.floor((men * percent + 50) / 100);

/**
 * `dead` men spread over the units: a unit's share goes by its men, by its kind and by luck, and none has more dead than `most`.
 * What rounding leaves goes to the units with the largest share.
 */
function spread(units: readonly CampaignUnit[], dead: number, most: (u: CampaignUnit) => number, next: () => number): number[] {
  const weight = units.map(u => u.men * SETTLE_BLEEDS[typeOf(u.t).cls] * (50 + (next() % 101))), all = weight.reduce((a, b) => a + b, 0);
  const out = units.map((u, i) => Math.min(most(u), Math.floor((dead * weight[i]!) / all)));
  let left = dead - out.reduce((a, b) => a + b, 0);
  for (const i of units.map((_, i) => i).sort((i, j) => weight[j]! - weight[i]! || i - j)) { const more = Math.min(left, most(units[i]!) - out[i]!); out[i]! += more; left -= more; }
  return out;
}

/** How the pending battle can be settled, or null when none is pending or both sides could win it. */
export function settling(l: Land, s: CampaignState): SettleOffer | null {
  const f = fighters(l, s);
  if (!f || !s.battle) return null;
  const [a, d] = f.map(asOne) as [CampaignArmy, CampaignArmy], mine = worth(a.units), his = worth(d.units);
  // Far bigger in men, and in what those men are worth. Only an attacker ever is: one far smaller may not attack.
  if (!farBigger(a, d) || mine * 100 < his * SETTLE_WORTH_PERCENT) return null;

  const how = s.battle.place !== undefined ? 'gate' : d.stand ? 'stand' : 'open', price = SETTLE_PRICE[how], killed = SETTLE_KILLED[how], men = menOf(d);
  // Drawn from the seed of the battle and not from the campaign's own numbers, so asking changes nothing and the answer stays the same.
  let rng = s.battle.seed >>> 0;
  const next = (): number => { const r = roll(rng); rng = r.rng; return r.value; }, between = ([least, most]: Range): number => least + (next() % (most - least + 1));
  // No unit of the winner loses more than half of its men, so his general lives.
  const half = (u: CampaignUnit): number => Math.floor(u.men / 2), equal = Math.round((his * menOf(a)) / mine), room = a.units.reduce((n, u) => n + half(u), 0);
  const paid = (percent: number): number => Math.min(room, share(equal, percent)), fallen = (percent: number): number => share(men, percent);
  const winners = spread(a.units, paid(between(price)), half, next), losers = spread(d.units, fallen(between(killed)), u => u.men, next);
  // Of those who run, FLED_BACK_PERCENT come back, rounded down for each unit.
  const gone = (dead: number): number => men - Math.floor(((men - dead) * FLED_BACK_PERCENT) / 100);
  return {
    losses: [{ least: paid(price[0]), most: paid(price[1]) }, { least: gone(fallen(killed[0])), most: Math.min(men, gone(fallen(killed[1])) + d.units.length) }],
    order: { kind: 'battle', winner: 0, units: [
      a.units.map((u, i): UnitOutcome => ({ left: u.men - winners[i]!, killed: winners[i]!, fled: 0 })),
      d.units.map((u, i): UnitOutcome => ({ left: 0, killed: losers[i]!, fled: u.men - losers[i]! })),
    ] },
  };
}
