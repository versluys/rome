// The state of the armies on the map (#219): where each stands, what it has left this turn, where it is
// going, and the turn and season. All costs and paths come from src/shared/march.ts. No drawing here.
import { findPath, SEASONS, snowbound, turnStops, type March, type MarchMap, type Path } from '../../../shared/march';
import type { FactionCode, Season } from '../../../shared/hexmap';

export interface Plan { path: Path; /** Index in the path where each turn ends. */ stops: number[] }

export interface Army {
  readonly code: FactionCode;
  readonly name: string;
  at: string;
  left: number;
  /** Share of its men still with the army, 1 at the start. */
  strength?: number;
  /** The pass where winter caught it this turn. */
  caught?: string;
  /** The way still to go, starting at `at`. */
  plan: Plan | null;
}

export class Marches {
  turn = 1;
  constructor(readonly map: MarchMap, readonly armies: Army[]) {}

  get season(): Season { return this.seasonIn(0); }
  /** The season `turns` from now. */
  seasonIn(turns: number): Season { return SEASONS[(this.turn - 1 + turns) % SEASONS.length]!; }
  who(a: Army): March { return { season: this.season, faction: a.code }; }

  /** The way to a hex, or null when there is none. Does not change the army. */
  planTo(a: Army, goal: string): Plan | null {
    if (goal === a.at) return null;
    const path = findPath(this.map, a.at, goal, this.who(a));
    return path && { path, stops: turnStops(path, a.left, this.map.rules.allowance) };
  }

  /**
   * How far along a plan the army gets this turn, as an index in the path: 0 when the next step costs
   * more than it has left. A step dearer than a whole turn is still taken by a rested army.
   */
  thisTurn(a: Army, p: Plan): number {
    const first = p.stops[0]!;
    return first === 0 && p.path.hexes.length > 1 && a.left >= this.map.rules.allowance - 1e-9 ? 1 : first;
  }

  /** The army has walked to hex `index` of its plan: pay for it, and keep the rest of the way when `keep`. */
  arrive(a: Army, p: Plan, index: number, keep: boolean): void {
    a.left = Math.max(0, a.left - p.path.costs[index]!);
    a.at = p.path.hexes[index]!;
    if (!keep || index >= p.path.hexes.length - 1) { a.plan = null; return; }
    const base = p.path.costs[index]!, path: Path = { hexes: p.path.hexes.slice(index), costs: p.path.costs.slice(index).map(c => c - base), total: p.path.total - base };
    a.plan = { path, stops: turnStops(path, a.left, this.map.rules.allowance) };
  }

  /** Next season: every army is rested, and picks its way again, because the season changes the costs.
   * An army that winter finds on a closed pass loses men, once, and may then march out (Eric, Dec 22). */
  endTurn(): void {
    this.turn++;
    for (const a of this.armies) {
      a.caught = snowbound(this.map, a.at, this.season);
      if (a.caught) a.strength = (a.strength ?? 1) * (1 - (this.map.rules.snowLoss ?? 0));
      a.left = this.map.rules.allowance;
      const goal = a.plan?.path.hexes[a.plan.path.hexes.length - 1];
      if (goal) a.plan = this.planTo(a, goal);
    }
  }
}
