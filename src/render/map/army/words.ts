// What the march panel says (#219): the cost of a way and what slows it, and why a goal cannot be
// reached. Plain words, no drawing, unit tested.
import { COST_PARTS, findPath, snowbound, stepCost, stepKey, type March, type MarchMap, type Path } from '../../../shared/march';
import type { CostPart, HexTerrain, RegionsFile, RiverHexesFile, RoadsFile, Season } from '../../../shared/hexmap';
import { PASS_LABELS } from '../features';

export interface MapFacts {
  map: MarchMap;
  /** Every hex of the playable land, and what it is like. */
  terrain: ReadonlyMap<string, HexTerrain>;
  regions: RegionsFile['regions'];
  rivers: Pick<RiverHexesFile, 'blocked' | 'slow' | 'crossings'>;
  roads: RoadsFile['roads'];
  /** Middle of a hex, km. */
  centre: (hex: string) => [number, number];
  /** Longitude and latitude to km. */
  toWorld: (lon: number, lat: number) => [number, number];
}

const short = (river: string) => river.replace(/ River$/, '');
/** "the Columbia", but "Lake Pend Oreille". */
export const riverName = (river: string): string => (/^Lake /.test(river) ? river : `the ${short(river)}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const PART_WORDS: Record<CostPart, string> = { slope: 'hills', climb: 'hills', forest: 'forest', dry: 'dry country', ground: 'soft ground' };
export const SEASON_WORDS: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
/** "Donner Pass", "White Pass". */
export const passName = (n: string): string => (/Pass$/.test(n) ? n : `${n} Pass`);
const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

export class MarchWords {
  private readonly regionOf = new Map<string, MapFacts['regions'][number]>();
  private readonly river = new Map<string, string>(); // step -> the river that blocks it
  private readonly water = new Map<string, string>(); // step -> what is crossed there
  private readonly open: MarchMap;

  constructor(private readonly f: MapFacts) {
    for (const r of f.regions) for (const h of r.hexes) this.regionOf.set(h, r);
    for (const s of f.rivers.blocked) this.river.set(stepKey(s.a, s.b), s.river);
    for (const s of f.rivers.slow) this.water.set(stepKey(s.a, s.b), 'small rivers');
    for (const r of f.roads) for (const w of r.ferries ?? []) {
      const i = r.hexes.indexOf(w.hex), a = r.hexes[Math.max(0, i - 1)], b = r.hexes[Math.max(1, i)];
      if (i >= 0 && a && b) this.water.set(stepKey(a, b), w.name ? `the ferry at ${w.name.replace(/^The /, 'the ')}` : 'a ferry');
    }
    for (const c of f.rivers.crossings) for (const [a, b] of c.steps) this.water.set(stepKey(a, b), `${riverName(c.river)} ${c.kind}`);
    // The land with every river open but the straits still closed, to tell a river in the way from the sea.
    const rivers = new Set(f.rivers.blocked.map(b => stepKey(b.a, b.b)));
    this.open = { ...f.map, blocked: new Set([...f.map.blocked].filter(k => !rivers.has(k))) };
  }

  /** "Yuba" for its capital, "Yuba land" elsewhere in its region. */
  place(hex: string): string { const r = this.regionOf.get(hex); return !r ? 'Open country' : r.hex === hex ? r.name : `${r.name} region`; }

  /** Added cost of each cause along a way, dearest first. */
  causes(p: Path, who: March): { what: string; cost: number }[] {
    const m = this.f.map, sum = new Map<string, number>(), traits = who.faction ? m.rules.traits[who.faction] : {};
    const add = (k: string, v: number) => { if (v > 0) sum.set(k, (sum.get(k) ?? 0) + v); };
    for (let i = 1; i < p.hexes.length; i++) {
      const a = p.hexes[i - 1]!, b = p.hexes[i]!, key = stepKey(a, b), pa = m.parts.get(a) ?? {}, pb = m.parts.get(b) ?? {}, road = m.road.get(key);
      const k = road ? m.rules.road[road][who.season] : m.rules.season[who.season];
      for (const c of COST_PARTS) add(PART_WORDS[c], (((pa[c] ?? 0) + (pb[c] ?? 0)) / 2) * (traits[c] ?? 1) * (road ? m.rules.roadParts[c] : 1) * k);
      if (!road && k > 1) add(`${who.season} weather`, k - 1);
      add(this.water.get(key) ?? 'water', m.extra.get(key) ?? 0);
    }
    return [...sum].map(([what, cost]) => ({ what, cost })).sort((x, y) => y.cost - x.cost || (x.what < y.what ? -1 : 1));
  }

  /** Steps of a way that follow a road. */
  roadSteps(p: Path): number { let n = 0; for (let i = 1; i < p.hexes.length; i++) if (this.f.map.road.has(stepKey(p.hexes[i - 1]!, p.hexes[i]!))) n++; return n; }

  /** The panel's lines for a way. */
  describe(p: Path, turns: number, left: number, who: March, arrive: Season): { title: string; cost: string; when: string; road: string; slow: string } {
    const steps = p.hexes.length - 1, road = this.roadSteps(p);
    const slow = this.causes(p, who).filter(c => c.cost >= 0.25).slice(0, 4).map(c => `${c.what} ${one(c.cost)}`);
    return {
      title: `To ${this.place(p.hexes[steps]!)}`,
      cost: `Costs ${one(p.total)}, ${one(left)} left this turn`,
      when: turns <= 1 ? 'Arrives this turn' : `${turns} turns, arrives in ${arrive}`,
      road: road === steps ? 'Road all the way' : road ? `Road for ${road} of ${steps} hexes` : 'No road',
      slow: slow.length ? `Slowed by ${slow.join(', ')}` : 'Nothing slows him',
    };
  }

  /** The closed pass an army would have crossed, when snow sends it well out of its way or stops it. */
  private snowed(from: string, goal: string, who: March, total: number): string | null {
    if (who.season !== 'winter' || !this.f.map.snow.size) return null;
    const free = findPath({ ...this.f.map, snow: new Map() }, from, goal, who);
    return free && total > free.total + 1.5 ? free.hexes.map(h => this.f.map.snow.get(h)).find(p => p && p !== this.f.map.snow.get(from)) ?? null : null;
  }

  /** A warning for an army that stands on, or will end this turn on, a pass that closes next season. */
  beforeWinter(hex: string, next: Season): string | null {
    const p = snowbound(this.f.map, hex, next);
    return p ? `Snow closes ${passName(p)} next turn. An army caught there loses men.` : null;
  }

  /** When the way goes well out of the straight line because of a big river, which river and where it crosses. */
  detour(p: Path, who: March): string | null {
    const snow = this.snowed(p.hexes[0]!, p.hexes[p.hexes.length - 1]!, who, p.total);
    if (snow) return `Snow closes ${passName(snow)} in winter, so he goes round.`;
    const direct = findPath(this.open, p.hexes[0]!, p.hexes[p.hexes.length - 1]!, who);
    if (!direct || p.total < direct.total * 1.3 + 1.5) return null;
    const wall = this.firstWall(direct);
    if (!wall) return null;
    for (let i = 1; i < p.hexes.length; i++) {
      const key = stepKey(p.hexes[i - 1]!, p.hexes[i]!), c = this.f.rivers.crossings.find(x => x.river === wall.river && x.steps.some(([a, b]) => stepKey(a, b) === key));
      if (c) return `${cap(riverName(wall.river))} is in the way, so he goes round by the ${this.crossing(c)}.`;
    }
    return `${cap(riverName(wall.river))} is in the way, so he goes round it.`;
  }

  private firstWall(p: Path): { river: string; hex: string } | null {
    for (let i = 1; i < p.hexes.length; i++) { const r = this.river.get(stepKey(p.hexes[i - 1]!, p.hexes[i]!)); if (r) return { river: r, hex: p.hexes[i - 1]! }; }
    return null;
  }

  private crossing(c: RiverHexesFile['crossings'][number]): string {
    let near = '', d = Infinity;
    for (const r of this.f.regions) { const e = Math.hypot(r.xy[0] - c.xy[0], r.xy[1] - c.xy[1]); if (e < d) { d = e; near = r.name; } }
    return `${c.kind} near ${near}`;
  }

  /** Why an army cannot stand in or reach a hex. `from` is where it is now; `sea` and `lake` say what the hex is when it is water. */
  whyNot(goal: string, from: string, who: March, ground: { sea: boolean; lake?: string }): string {
    const t = this.f.terrain.get(goal);
    if (this.regionOf.has(goal) && t?.impassable) {
      const [x, z] = this.f.centre(goal);
      let pass = '', d = Infinity;
      for (const p of PASS_LABELS) { const [px, pz] = this.f.toWorld(p.at[1], p.at[0]), e = Math.hypot(px - x, pz - z); if (e < d) { d = e; pass = p.name; } }
      const name = / Gorge$|Pass$/.test(pass) ? pass : `${pass} Pass`;
      return `Too high to cross.${d < 160 ? ` Nearest way through: ${name}.` : ''}`;
    }
    if (ground.lake) return `${ground.lake} is in the way. Armies march on land.`;
    if (ground.sea) return 'Open sea. Armies march on land; ships come in a later version.';
    if (!this.regionOf.has(goal)) return 'Off the edge of the map.';
    if (!this.f.map.parts.has(goal)) return 'No ground here an army can stand on.';
    const pass = snowbound(this.f.map, goal, who.season) ?? this.snowed(from, goal, who, Infinity);
    if (pass) return `Snow closes ${passName(pass)} in winter. It opens in spring.`;
    const direct = findPath(this.open, from, goal, who), wall = direct && this.firstWall(direct);
    if (wall) {
      const [x, z] = this.f.centre(wall.hex);
      const best = this.f.rivers.crossings.filter(c => c.river === wall.river).sort((a, b) => Math.hypot(a.xy[0] / 1000 - x, a.xy[1] / 1000 - z) - Math.hypot(b.xy[0] / 1000 - x, b.xy[1] / 1000 - z))[0];
      return `${cap(riverName(wall.river))} is in the way. ${best ? `Nearest crossing: the ${this.crossing(best)}.` : 'It has no crossing.'}`;
    }
    return 'No way there by land. It needs ships, which come in a later version.';
  }

  /** Cost of the next step of a way, for "not enough left". */
  nextStep(p: Path, who: March): number { return stepCost(this.f.map, p.hexes[0]!, p.hexes[1]!, who); }
}
