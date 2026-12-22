// How an army marches on the campaign map (spiral 5). Pure rules with no drawing and no state, shared by
// the map view now and the campaign later, so both always agree. Owner: Lead.
//
// A flat, open, watered hex costs 1. Slope, climb, forest, dryness and ground each add to that. A road
// takes away most of what they add, and its surface matters by season. Big rivers block a step unless a
// crossing opens it (Eric, Dec 21); small rivers, fords and ferries add to it.
import type { CostPart, FactionCode, HexMovement, HexTerrain, MovementRules, RiverHexesFile, RoadsFile, RoadSurface, Season, SnowPass } from './hexmap';

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const COST_PARTS: readonly CostPart[] = ['slope', 'climb', 'forest', 'dry', 'ground'];

/** Used until `movement-<miles>mi.json` exists. The pipeline's own rules replace it. */
export const INTERIM_RULES: MovementRules = {
  allowance: 18,
  road: { dirt: { spring: 0.8, summer: 0.6, autumn: 0.65, winter: 0.95 }, paved: { spring: 0.45, summer: 0.42, autumn: 0.45, winter: 0.5 } },
  roadParts: { slope: 0.4, climb: 0.5, forest: 0, dry: 0.5, ground: 0 },
  season: { spring: 1.1, summer: 1, autumn: 1, winter: 1.35 },
  slowRiver: 0.5, ford: 1.5, ferry: 2.5,
  sea: { open: 0.1, coastal: 0.1, sheltered: 0.08 }, riverDown: 0.35, riverUp: 0.7, board: { harbor: 1, shore: 3 },
  traits: { valley: { river: 0.6 }, southland: { dry: 0.5, ground: 0.5 }, cascadia: { forest: 0.5 }, basin: { ground: 0.6 } },
};

/** Rough parts from terrain shares alone, for use with INTERIM_RULES. */
export function interimParts(t: HexTerrain): Partial<Record<CostPart, number>> {
  const land = Object.values(t.terrain).reduce((a, b) => a + b, 0) || 1, share = (k: keyof HexTerrain['terrain']) => (t.terrain[k] ?? 0) / land;
  return { slope: 0.12 * t.slopeMean, climb: t.elevSd / 400, forest: 0.6 * share('forest'), dry: 0.4 * share('scrub'), ground: 0.3 * share('scrub') + 1.2 * share('marsh') };
}

export interface MarchInput {
  /** Hexes an army can stand on: playable land that is not impassable, with its cost parts. */
  hexes: Iterable<{ id: string; parts: Partial<Record<CostPart, number>> }>;
  roads: RoadsFile['roads'];
  rivers: Pick<RiverHexesFile, 'blocked' | 'slow' | 'crossings'>;
  /** Steps with only water between them (`meta.straits` of the movement file). Closed, unless a road's ferry crosses. */
  straits?: readonly (readonly [string, string])[];
  /** Passes that snow closes in winter. */
  snow?: readonly SnowPass[];
  rules: MovementRules;
}

export interface MarchMap {
  readonly rules: MovementRules;
  readonly parts: ReadonlyMap<string, Partial<Record<CostPart, number>>>;
  readonly road: ReadonlyMap<string, RoadSurface>;
  readonly blocked: ReadonlySet<string>;
  /** Added cost of a step, by key: rivers, fords and ferries. */
  readonly extra: ReadonlyMap<string, number>;
  /** Hex to the pass it belongs to, for passes that close in winter. */
  readonly snow: ReadonlyMap<string, string>;
}

/** Who marches, and when. */
export interface March { season: Season; faction?: FactionCode }

/** One name for the step between two hexes, whichever way it is taken. */
export const stepKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

const AROUND = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const;
export function neighbours(id: string): string[] {
  const [q, r] = id.split(',').map(Number) as [number, number];
  return AROUND.map(([dq, dr]) => `${q + dq},${r + dr}`);
}

/** The parts to march by: the pipeline's when it has the hex, else the interim ones. Hexes an army cannot enter are left out. */
export function marchHexes(playable: Iterable<string>, terrain: ReadonlyMap<string, HexTerrain>, movement?: ReadonlyMap<string, HexMovement>): { id: string; parts: Partial<Record<CostPart, number>> }[] {
  const out: { id: string; parts: Partial<Record<CostPart, number>> }[] = [];
  for (const id of playable) {
    const t = terrain.get(id), m = movement?.get(id);
    if (!t || t.impassable || (movement && !m?.parts)) continue;
    out.push({ id, parts: m?.parts ?? interimParts(t) });
  }
  return out;
}

export function marchMap(i: MarchInput): MarchMap {
  const parts = new Map<string, Partial<Record<CostPart, number>>>(), road = new Map<string, RoadSurface>(), extra = new Map<string, number>();
  for (const h of i.hexes) parts.set(h.id, h.parts);
  const add = (k: string, v: number) => extra.set(k, Math.max(extra.get(k) ?? 0, v));
  for (const s of i.rivers.slow) add(stepKey(s.a, s.b), i.rules.slowRiver);
  for (const c of i.rivers.crossings) for (const [a, b] of c.steps) add(stepKey(a, b), c.kind === 'ford' ? i.rules.ford : i.rules.ferry);
  for (const r of i.roads) {
    r.hexes.forEach((h, k) => { if (k) { const key = stepKey(r.hexes[k - 1]!, h); if (road.get(key) !== 'paved') road.set(key, r.surface); } });
    // A ferry over a strait: paid once, on the step that enters the hex it stands in.
    for (const f of r.ferries ?? []) { const at = r.hexes.indexOf(f.hex); if (at >= 0) { const [a, b] = at ? [r.hexes[at - 1]!, r.hexes[at]!] : [r.hexes[0]!, r.hexes[1]!]; add(stepKey(a, b), i.rules.ferry); } }
  }
  const blocked = new Set(i.rivers.blocked.map(s => stepKey(s.a, s.b)));
  for (const [a, b] of i.straits ?? []) if (!road.has(stepKey(a, b))) blocked.add(stepKey(a, b));
  return { rules: i.rules, parts, road, blocked, extra, snow: new Map((i.snow ?? []).flatMap(p => p.hexes.map(h => [h, p.name] as const))) };
}

/** The pass that snow has closed around a hex this season, if any. */
export const snowbound = (m: MarchMap, hex: string, season: Season): string | undefined => (season === 'winter' ? m.snow.get(hex) : undefined);

/**
 * Cost of one step between neighbours, from a to b. Infinity when an army cannot take it. In winter nobody
 * marches onto a closed pass, but an army caught on one can march off it.
 */
export function stepCost(m: MarchMap, a: string, b: string, who: March): number {
  const pa = m.parts.get(a), pb = m.parts.get(b), key = stepKey(a, b);
  if (!pa || !pb || m.blocked.has(key)) return Infinity;
  const snow = snowbound(m, b, who.season);
  if (snow && snow !== m.snow.get(a)) return Infinity;
  const surface = m.road.get(key), traits = who.faction ? m.rules.traits[who.faction] : {};
  let sum = 1;
  for (const p of COST_PARTS) sum += (((pa[p] ?? 0) + (pb[p] ?? 0)) / 2) * (traits[p] ?? 1) * (surface ? m.rules.roadParts[p] : 1);
  return sum * (surface ? m.rules.road[surface][who.season] : m.rules.season[who.season]) + (m.extra.get(key) ?? 0);
}

/** A small binary heap of [cost, hex]. Ties go to the smaller id, so the same question always has the same answer. */
class Queue {
  private readonly h: [number, string][] = [];
  get size(): number { return this.h.length; }
  private less(i: number, j: number): boolean { const a = this.h[i]!, b = this.h[j]!; return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]); }
  private swap(i: number, j: number): void { [this.h[i], this.h[j]] = [this.h[j]!, this.h[i]!]; }
  push(c: number, id: string): void { this.h.push([c, id]); let i = this.h.length - 1; while (i && this.less(i, (i - 1) >> 1)) { this.swap(i, (i - 1) >> 1); i = (i - 1) >> 1; } }
  pop(): [number, string] {
    const top = this.h[0]!, last = this.h.pop()!;
    if (this.h.length) { this.h[0] = last; for (let i = 0; ;) { let s = i; for (const c of [2 * i + 1, 2 * i + 2]) if (c < this.h.length && this.less(c, s)) s = c; if (s === i) break; this.swap(i, s); i = s; } }
    return top;
  }
}

function search(m: MarchMap, from: string, who: March, limit: number, to?: string): { cost: Map<string, number>; back: Map<string, string> } {
  const cost = new Map([[from, 0]]), back = new Map<string, string>(), q = new Queue();
  if (!m.parts.has(from)) return { cost: new Map(), back };
  q.push(0, from);
  while (q.size) {
    const [d, k] = q.pop();
    if (d > cost.get(k)!) continue;
    if (k === to) break;
    for (const n of neighbours(k)) {
      const c = d + stepCost(m, k, n, who);
      if (c <= limit + 1e-9 && c < (cost.get(n) ?? Infinity)) { cost.set(n, c); back.set(n, k); q.push(c, n); }
    }
  }
  return { cost, back };
}

/** Every hex within `budget`, with its cost. Includes the start. */
export const reach = (m: MarchMap, from: string, budget: number, who: March): Map<string, number> => search(m, from, who, budget).cost;

export interface Path { /** From the start to the goal, both included. */ hexes: string[]; /** Cost up to each hex. */ costs: number[]; total: number }

/** The cheapest way, or null when there is none. */
export function findPath(m: MarchMap, from: string, to: string, who: March): Path | null {
  const { cost, back } = search(m, from, who, Infinity, to);
  if (!cost.has(to)) return null;
  const hexes = [to];
  while (hexes[0] !== from) hexes.unshift(back.get(hexes[0]!)!);
  return { hexes, costs: hexes.map(h => cost.get(h)!), total: cost.get(to)! };
}

/**
 * The hex an army reaches at the end of each turn along a path, given what it has left this turn. An army
 * stops when the next step costs more than it has; a step dearer than a full turn takes one whole turn,
 * so a fresh army always gets on.
 */
export function turnStops(p: Path, left: number, allowance: number): number[] {
  const stops: number[] = [];
  let have = left;
  for (let i = 1; i < p.hexes.length; i++) {
    const c = p.costs[i]! - p.costs[i - 1]!;
    if (c > have + 1e-9 && have < allowance) { stops.push(i - 1); have = allowance; }
    have = Math.max(0, have - c);
  }
  stops.push(p.hexes.length - 1);
  return stops;
}
