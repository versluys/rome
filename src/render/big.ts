// The grand battle (#369): `/?big=5000` sets about that many men on each side, in three armies side by side, each under
// its own general, out of the sandbox's own two army lists. The player commands the generals (src/render/command/).
// Nothing here runs without `big` in the address.
import type { ArmySpec, BattleConfig, CommandSpec, UnitClass, UnitType } from '../shared/battle';

/** Neither side's men are further off what the address asks for than this. */
const NEAR = 0.048;
/** The sandbox's second list, by name: whichever side it stands on, it gets EVEN. */
const SECOND = 'Highland Clans';
/** Armies on each side, side by side. */
export const WINGS = 3;
/** The generals of each side, from the west to the east. */
export const GENERALS = [['Marcelo', 'Aurelio', 'Octavio'], ['Segomar', 'Torvald', 'Hakon']] as const;
/** Most men a side the address can ask for. */
const MOST = 10000;
/** Room for one foot unit in a line (side 1's warbands are wider than side 0's legions), for a wing of horse, and between two armies, metres. */
const ROOM = [52, 57] as const, WING = 38, GAP = 24;
/** Free ground beside the outer armies, metres, so that there is a way round them: an army that goes round one strikes from 70 m beside its last men, and stays 30 m inside the field. */
const OUTSIDE = 105;
/** Lines of foot in each army, one behind the other, and the metres between two of them. */
const LINES = 3, DEEP = 30;
/** How far from the middle of the field the skirmishers and the first line stand: where they stand in the sandbox's battle. */
const SKIRMISH = 80, FRONT = 110;
/** On a wide field both sides start this much further back, so that an army has time to get round another before the lines meet (#369). From the sandbox's distance they meet after about a minute. Whether orders decide a battle of this size is not shown yet: docs/sim-spec.md. */
const BACK = 140;

type Units = ArmySpec['units'];
type Types = Readonly<Record<string, Pick<UnitType, 'men' | 'cost'> & { readonly cls: UnitClass }>>;

/** Men a side the address asks for, or 0. */
export function bigAsked(search: string): number {
  const n = Number(new URLSearchParams(search).get('big'));
  return Number.isFinite(n) && n > 0 ? Math.min(MOST, Math.max(300, Math.round(n))) : 0;
}

/** How far the mix of an army may be off its list to come nearer to its share of the coin: a unit too many or too few costs this much of its price. */
const MIX = 0.3;
/** What the second list gets for every coin of the first. The sandbox's lists are even at 3,780 to 3,640, which is 1.04; in a grand battle this much is even (docs/sim-spec.md). */
const EVEN = 1.03;
/**
 * What one army on each side is made of: as much of its list as `men` allows, without the general, every kind of unit in the list's own proportion.
 * The two lists are even as they stand, but the clans' has an eighth more men. With the same number of men on both sides, dealt out from the top of the list,
 * the Republic had three whole lists for the clans' two and two thirds, and won every time (#369). So the sides get even coin instead, and `men` between them on average.
 */
function wings(lists: readonly ArmySpec[], men: number, types: Types): Units[number][][] {
  const sum = (us: Units, of: (t: Types[string]) => number): number => us.reduce((n, u) => n + of(types[u.t]!), 0), price = (t: Types[string]): number => t.cost?.coin ?? t.men;
  const foot = lists.map(l => l.units.filter(u => types[u.t]!.cls !== 'cap')), rate = foot.map(us => sum(us, t => t.men) / sum(us, price)), swap = lists[0]!.name === SECOND, more = [swap ? EVEN : 1, swap ? 1 : EVEN];
  const lead = lists.map(l => sum(l.units.filter(u => types[u.t]!.cls === 'cap'), t => t.men)), purse = (2 * men - lead[0]! - lead[1]!) / (rate[0]! * more[0]! + rate[1]! * more[1]!);
  return foot.map((us, s) => {
    const mine = purse * more[s]!, kinds = [...new Set(us.map(u => u.t))].map(t => ({ from: us.filter(u => u.t === t), coin: price(types[t]!), men: types[t]!.men, want: 0 })), share = mine / sum(us, price);
    for (const k of kinds) k.want = k.from.length * share;
    // of all the ways to round each kind down, up, or to one more, the one that comes nearest to its coin and its mix, with its men within NEAR
    let best: number[] = [], bs = Infinity;
    for (let w = 0; w < 3 ** kinds.length; w++) {
      const n = kinds.map((k, i) => Math.floor(k.want) + Math.floor(w / 3 ** i) % 3), all = (of: (k: typeof kinds[number], i: number) => number): number => kinds.reduce((c, k, i) => c + of(k, i), 0);
      const far = Math.abs(all((k, i) => n[i]! * k.men) + lead[s]! - men) / men;
      const off = Math.abs(all((k, i) => n[i]! * k.coin) - mine) + MIX * all((k, i) => Math.abs(n[i]! - k.want) * k.coin) + (far > NEAR ? (1 + far) * 10 * mine : 0);
      if (off < bs) { bs = off; best = n; }
    }
    return kinds.flatMap((k, i) => Array.from({ length: best[i]! }, (_, j) => k.from[j % k.from.length]!));
  });
}

/** Metres an army of these units needs from side to side. */
const wide = (us: Units, types: Types, room: number): number => {
  const count = (c: UnitClass): number => us.filter(u => types[u.t]!.cls === c).length;
  return Math.ceil(count('inf') / LINES) * room + (count('cav') ? 2 * WING : 0);
};

/** The armies of a grand battle, `men` on each side, and half the width of the field they need: at least `least`, never over `most`. */
export function bigArmies(lists: readonly ArmySpec[], types: Types, men: number, least: number, most = Infinity): { armies: [ArmySpec, ArmySpec]; half: number } {
  const both = wings(lists, men / WINGS, types);
  const span = Math.max(...both.map((w, s) => wide(w, types, ROOM[s as 0 | 1]))) + GAP, half = Math.min(most, Math.max(least, Math.ceil((span * WINGS / 2 + OUTSIDE) / 10) * 10));
  // On a field that is too small for them the armies stand closer together.
  const away = Math.max(0, Math.min(BACK, half - 330));
  const squeeze = Math.min(1, (2 * half - 70) / (span * WINGS));
  const side = (s: 0 | 1): ArmySpec => {
    const room = ROOM[s], list = lists[s]!, us = both[s]!, dir = s ? 1 : -1, named = new Map<string, number>(), units: Units[number][] = [], commands: CommandSpec[] = [];
    const lead = list.units.find(u => types[u.t]!.cls === 'cap');
    for (let w = 0; w < WINGS; w++) {
      const mid = (w - (WINGS - 1) / 2) * span, first = units.length, general = GENERALS[s][w]!, of = (c: UnitClass) => us.filter(u => types[u.t]!.cls === c);
      const put = (u: Units[number], x: number, z: number): void => {
        const name = u.n.replace(/ [IVX]+$/, ''), n = (named.get(name) ?? 0) + 1; named.set(name, n);
        units.push({ ...u, n: `${name} ${n}`, x: (mid + x) * squeeze, z: dir * (z + away) });
      };
      const rows = (list: Units, perRow: number, step: number, from: number): void => list.forEach((u, i) => {
        const row = Math.floor(i / perRow), here = Math.min(perRow, list.length - row * perRow);
        put(u, (i % perRow - (here - 1) / 2) * step, from + row * DEEP);
      });
      if (lead) units.push({ ...lead, n: general, x: mid * squeeze, z: dir * (FRONT + (LINES + 2) * DEEP + away) });
      const inf = of('inf'), across = Math.max(1, Math.ceil(inf.length / LINES)), rear = FRONT + LINES * DEEP;
      rows(of('skirm'), across, room, SKIRMISH);
      rows(inf, across, room, FRONT);
      rows(of('archer'), across, room, rear);
      of('cav').forEach((u, i) => put(u, (i % 2 ? -1 : 1) * (across * room + WING) / 2, FRONT + 10 + (i >> 1) * DEEP * 1.5));
      commands.push({ general, units: units.slice(first).map((_, i) => first + i) });
    }
    return { ...list, captain: GENERALS[s][0], units, commands };
  };
  return { armies: [side(0), side(1)], half };
}

/** The battle's config. `half` is half the width of the field. The sim reads it once the contract has it (#369); until then the field stays as it is. */
export type BigConfig = BattleConfig & { readonly half?: number };
