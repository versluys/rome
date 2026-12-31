// Metal by ship (#316): the part of a caravan's way that is water. By road to a harbor of the seller, by ship to a harbor of
// the buyer, and by road on from there. Who sends for it, and when, is in caravans.ts.
//   - Into the Columbia or the Golden Gate only when the seller or the buyer holds the mouth (`mayEnter`), from either side.
//     So no tin comes to Tallas by water while others hold the Columbia (Eric, Dec 22).
//   - A new one goes round water that an enemy fleet guards. One on its way does not know, and is taken.
//   - No ship leaves harbor when winter would find it out at sea.
import { MARCH_UNIT, type CampaignFleet, type CampaignState, type Caravan, type SideId, peopleOf } from '../shared/campaign';
import type { Season } from '../shared/hexmap';
import { findPath, neighbours, reach, SEASONS, stepCost, type March, type MarchMap } from '../shared/march';
import { guarded } from './fleets';
import type { Land } from './land';
import { fights, holderOf } from './places';
import { SUMMER_WIND, TRADE_SHIP } from './rules';
import { eyes } from './sight';
import { chart, holds, mayEnter, price, type Port, type Sailor } from './water';
import { exposed } from './weather';

type Pair = Pick<Caravan, 'from' | 'to'>;
const theirs = (c: Pair, f: SideId): boolean => f === c.from || f === c.to;
const skipper = (faction: SideId, season: Season): Sailor => ({ faction, speed: TRADE_SHIP.pace, season });

// ---- Where a ship may go ----

/** The harbors metal is loaded in, or landed in: those the faction holds. */
const portsOf = (l: Land, s: CampaignState, f: SideId): Port[] => l.water.ports.filter(p => holds(s, p) === f);
/** Whether a ship of these two may go into a hex: into a mouth only when one of them holds it. */
const leave = (l: Land, s: CampaignState, c: Pair, hex: string): boolean => mayEnter(l.water, s, c.from, hex) || mayEnter(l.water, s, c.to, hex);

/**
 * Water where a fleet would take the ship, and which fleet: the rule for armies and caravans (`dangers` in caravans.ts), with
 * the water a fleet guards for the ground an army holds. A fleet of theirs that guards the same water sees the ship through,
 * and in a harbor of theirs it is safe. `known`: only the fleets the player sees.
 */
export function pirates(l: Land, s: CampaignState, c: Pair, known: boolean): ReadonlyMap<string, CampaignFleet> {
  const out = new Map<string, CampaignFleet>(), foes = (s.fleets ?? []).filter(f => !theirs(c, f.faction) && (fights(s, f.faction, c.from) || fights(s, f.faction, c.to)));
  if (!foes.length) return out;
  const see = known ? eyes(l, s) : null, near = foes.filter(f => !see || see(f.hex));
  for (const f of near) for (const h of guarded(l, s, f)) if (!out.has(h)) out.set(h, f);
  for (const f of s.fleets!) if (theirs(c, f.faction) && (!see || see(f.hex))) for (const h of guarded(l, s, f)) if (!near.some(x => x.hex === h)) out.delete(h);
  for (const h of [...out.keys()]) { const p = l.water.portAt.get(h); if (p && theirs(c, holds(s, p))) out.delete(h); }
  return out;
}

/** A voyage from one hex to the harbors it can reach: the hexes, the start left out, and the freight of the movement file for one metal. */
type Lanes = ReadonlyMap<string, { readonly hexes: readonly string[]; readonly freight: number }>;
const charts = new WeakMap<object, Map<string, Lanes>>();
/** Every harbor a ship can reach from a hex. It takes the way a fleet would. Read once for every set of mouths that are open, unless a fleet is in the way. */
function lanes(l: Land, s: CampaignState, c: Pair, from: string, season: Season, shut: ReadonlyMap<string, unknown>): Lanes {
  const w = l.water, open = w.passages.map(p => leave(l, s, c, p.hex)), key = shut.size ? '' : [from, c.from, ...open, SUMMER_WIND.on && season].join('|');
  let all = charts.get(l.ground);
  if (!all) charts.set(l.ground, all = new Map());
  const had = all.get(key);
  if (had) return had;
  const map = chart(w, from, skipper(c.from, season), h => !shut.has(h) && leave(l, s, c, h)), rate = l.waterFreight!, out = new Map<string, { hexes: readonly string[]; freight: number }>();
  for (const p of w.ports) {
    const way = p.hex === from ? null : map.to(p.hex);
    if (!way) continue;
    const { hexes } = way, freight = hexes.reduce((n, h, i) => { const k = i && w.steps.get(hexes[i - 1]!)!.find(x => x.to === h)!.kind; return n + (!k ? 0 : k === 'riverUp' || k === 'riverDown' ? rate[k] : rate.sea); }, 0);
    out.set(p.hex, { hexes: hexes.slice(1), freight });
  }
  if (key) all.set(key, out);
  return out;
}

// ---- The cheapest way that goes by sea ----

/** `cost`: march points on land, loading and unloading among them. `water`: freight by water for one metal. `hexes`: the way, the start left out. */
export interface Passage { readonly cost: number; readonly water: number; readonly ship: readonly string[]; hexes(): readonly string[] }
export interface Shipping {
  /** From a hex on land, to a city of the buyer. A way that weighs more than `most` is of no use, so nobody has to look for it. */
  overland(from: string): (goal: string, most?: number) => Passage | undefined;
  /** From a hex at sea. */
  afloat(from: string): (goal: string) => Passage | undefined;
}
/** All ways between two factions that go by sea, and on by road. `roads`: the roads that are open to them, with these hexes added, for harbors no road reaches. Undefined when they have no harbors for it. */
export function shipping(l: Land, s: CampaignState, c: Pair, who: March, roads: (also: readonly string[]) => MarchMap): Shipping | undefined {
  const outs = portsOf(l, s, c.from), ins = portsOf(l, s, c.to), board = l.water.rules.board.harbor;
  if (!l.waterFreight || !outs.length || !ins.length) return undefined;
  const shut = pirates(l, s, c, true), on = new Map<string, ReadonlyMap<string, number>>();
  let land: MarchMap | undefined;
  // A city beside a harbor can be reached from it without a road, as Rosa from Bechers Bay.
  const map = (): MarchMap => (land ??= roads([...outs, ...ins].flatMap(p => [p.hex, ...neighbours(p.hex).filter(h => { const x = l.placeAt.get(h); return !!x && theirs(c, holderOf(s, x)); })])));
  const from = (hex: string): ReadonlyMap<string, number> => { let r = on.get(hex); if (!r) on.set(hex, r = reach(map(), hex, Infinity, who)); return r; };
  const road = (a: string, b: string): readonly string[] => findPath(map(), a, b, who)!.hexes.slice(1);
  const weigh = (p: { cost: number; water: number }): number => p.cost * l.freight + p.water;
  /** The best harbor to land in for each city, when these are the ways to the harbors. */
  const ashore = (to: ReadonlyMap<string, Passage>) => (goal: string, most = Infinity): Passage | undefined => {
    let best: Passage | undefined;
    for (const p of ins) {
      const way = to.get(p.hex), least = way ? weigh({ cost: way.cost + board, water: way.water }) : Infinity;
      // Looking for the roads from a harbor takes long, and the voyage alone may weigh too much.
      if (!way || least > most || (best && least >= weigh(best))) continue;
      const on_ = from(p.hex).get(goal);
      if (on_ === undefined) continue;
      const all: Passage = { cost: way.cost + board + on_, water: way.water, ship: way.ship, hexes: () => [...way.hexes(), ...road(p.hex, goal)] };
      if (!best || weigh(all) < weigh(best)) best = all;
    }
    return best;
  };
  return {
    overland(start) {
      const to = new Map<string, Passage>(), ways = outs.map(p => ({ p, sea: lanes(l, s, c, p.hex, who.season, shut) })).filter(x => ins.some(q => x.sea.has(q.hex)));
      for (const { p, sea } of ways) {
        const cost = from(start).get(p.hex);
        if (cost === undefined) continue;
        for (const q of ins) {
          const lane = sea.get(q.hex);
          if (!lane) continue;
          const way: Passage = { cost: cost + board, water: lane.freight, ship: [p.hex, q.hex], hexes: () => [...road(start, p.hex), ...lane.hexes] }, had = to.get(q.hex);
          if (!had || weigh(way) < weigh(had)) to.set(q.hex, way);
        }
      }
      return ashore(to);
    },
    afloat(hex) {
      const sea = lanes(l, s, c, hex, who.season, shut), here = l.water.portAt.get(hex);
      const to = new Map([...sea].map(([q, lane]) => [q, { cost: 0, water: lane.freight, ship: [q], hexes: () => lane.hexes } as Passage]));
      // It lies before one of their harbors already.
      if (here) to.set(hex, { cost: 0, water: 0, ship: [], hexes: () => [] });
      return ashore(to);
    },
  };
}

// ---- One turn of the way ----

type Going = Pick<Caravan, 'from' | 'hex' | 'way' | 'ship'>;
/** Whether it is aboard a ship: only the harbor where it goes ashore is left. */
export const isAfloat = (c: Pick<Caravan, 'ship'>): boolean => c.ship?.length === 1;

/** What each step of the way costs in a season, in points, loading and unloading among them, and which are by sea. Infinite where nothing gets through. */
function steps(l: Land, c: Going, season: Season): { readonly cost: number; readonly sea: boolean }[] {
  const who = { season, faction: peopleOf(c.from) }, board = l.water.rules.board.harbor, sailor = skipper(c.from, season), land = c.ship?.at(-1);
  let at = c.hex, aboard = isAfloat(c);
  return c.way.map(to => {
    const loads = !aboard && c.ship?.length === 2 && at === c.ship[0], sea = aboard || loads, step = sea ? l.water.steps.get(at)?.find(x => x.to === to) : undefined, lands = sea && to === land;
    const cost = !sea ? stepCost(l.map, at, to, who) : step ? price(l.water, step, sailor) / MARCH_UNIT + (loads ? board : 0) + (lands ? board : 0) : Infinity;
    at = to; aboard = sea && !lands;
    return { cost, sea };
  });
}

/** The same caravan so many hexes farther on. */
export function moved<C extends Going>(c: C, n: number): C {
  if (!n) return c;
  const { ship, ...rest } = c, way = c.way.slice(n), land = ship?.at(-1), left = !land || !way.includes(land) ? undefined : way.includes(ship![0]!) || c.way[n - 1] === ship![0] ? ship : [land];
  return { ...rest, hex: c.way[n - 1]!, way, ...(left && { ship: left }) } as unknown as C;
}

/**
 * How far it goes in a turn: how many hexes, how long it is out where storms come, in hundredths of a point, and whether it
 * lies in harbor until the winter is over. As with an army, it stops where the next step costs more than it has left.
 */
export interface Stage { readonly goes: number; readonly out: number; readonly waits: boolean }
export function stage(l: Land, c: Going, season: Season, left = l.map.rules.allowance, bold = false): Stage {
  const all = steps(l, c, season);
  let have = left, i = 0, out = 0, waits = false;
  for (; i < all.length; i++) {
    const { cost, sea } = all[i]!;
    if (cost === Infinity || (cost > have + 1e-9 && have < l.map.rules.allowance)) break;
    if (sea && !bold && !(i ? all[i - 1]!.sea : isAfloat(c)) && caught(l, moved(c, i), season, have)) { waits = true; break; }
    have = Math.max(0, have - cost);
    if (sea && exposed(l, c.way[i]!)) out += Math.round(cost * MARCH_UNIT);
  }
  // Where it lies when the turn ends it lies until the season is over.
  const end = moved(c, i);
  return { goes: i, out: out + (isAfloat(end) && exposed(l, end.hex) ? Math.round(have * MARCH_UNIT) : 0), waits };
}
const after = (x: Season): Season => SEASONS[(SEASONS.indexOf(x) + 1) % SEASONS.length]!;
/** Whether winter would find it out at sea if it left harbor now, with so much of the season left. */
function caught(l: Land, c: Going, now: Season, left: number): boolean {
  // The voyage alone, to the harbor where it goes ashore.
  let at: Going = { ...c, way: c.way.slice(0, c.way.indexOf(c.ship![1]!) + 1) }, season = now, have = left;
  for (;;) {
    const { goes, out } = stage(l, at, season, have, true);
    if (season === 'winter' && out) return true;
    if (!goes || goes === at.way.length) return false;
    at = moved(at, goes); season = after(season); have = l.map.rules.allowance;
  }
}
/** How many turns the rest of the way takes, winters in harbor among them, if nothing stops it. Undefined while snow closes it. */
export function turnsLeft(l: Land, c: Going, now: Season): number | undefined {
  let at = c, season = now;
  for (let n = 1; ; n++) {
    const { goes, waits } = stage(l, at, season);
    if (goes === at.way.length) return n;
    if (!goes && !waits) return undefined;
    at = moved(at, goes); season = after(season);
  }
}
