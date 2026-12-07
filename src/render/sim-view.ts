// Sim fields the battle view reads that the contract (src/shared/battle.ts) does not list yet.
// BattleState allows extra fields as `unknown`; this file is the single place where the view
// asserts their shape. If the sim renames one of these, fix it here. Moving them into the
// contract is a Lead change (see the PR for issue #5).
import type { BattleState, Soldier, Unit } from '../shared/battle';

export interface SoldierView extends Soldier {
  readonly u: UnitView;
  /** Velocity, m/s. */ readonly vx: number; readonly vz: number;
  /** Walk-cycle phase offset, radians. */ readonly phase: number;
  /** Melee lunge, 1 on a strike, decaying to 0. */ readonly lunge: number;
  /** Rank within the unit, 0 is the front. */ readonly rank: number;
  /** Which way the soldier falls when killed: 1 or -1. */ readonly dieDir: number;
  /** True if the soldier left the field instead of dying. */ readonly fled: boolean;
}

export interface UnitView extends Unit {
  readonly soldiers: readonly SoldierView[];
  /** Facing, radians. */ readonly a: number;
  /** Within the captain's inspiration radius. */ readonly inspired: boolean;
  /** Enemy soldiers this unit has killed. */ readonly kills: number;
  /** Facing the unit is turning toward, radians. Read after an order to aim a following turn (issue #62). */ readonly ta: number;
  /** Men the unit wants in its front rank, and how many stand there now (0 before the first layout). */
  readonly files: number; readonly curFiles: number;
}

/** A missile in flight. kind 0 is an arrow, 1 a javelin. */
export interface Projectile { readonly x: number; readonly y: number; readonly z: number; readonly vx: number; readonly vy: number; readonly vz: number; readonly kind: 0 | 1 }
/** A missile that landed this tick and stays in the ground. */
export interface StuckMissile { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number; readonly kind: 0 | 1 }

export interface BattleStateView extends BattleState {
  readonly units: readonly UnitView[];
  readonly soldiers: readonly SoldierView[];
  /** Soldiers killed or fled since the view last drained this queue. The view empties it each frame. */
  readonly dead: SoldierView[];
  readonly proj: readonly Projectile[];
  /** Missiles that landed since the view last drained this queue. The view empties it each frame. */
  readonly newStuck: StuckMissile[];
  readonly captain: readonly [UnitView | null, UnitView | null];
  readonly capDead: readonly [boolean, boolean];
  /** Seconds until each side's captain can rally again. */
  readonly rallyCd: readonly [number, number];
}

export function viewOf(S: BattleState): BattleStateView { return S as BattleStateView; }

/**
 * Turns one logged order argument back into what the order function takes. The contract types
 * StampedOrder.args as unknown; the sim logs a list of units as { units: [ids] } and one unit as
 * { unit: id }, and every other argument as itself. The post-battle replay (issue #71) feeds logged
 * orders back through SIM's order functions one tick at a time, so it needs this. Moving the
 * encoding into the contract is a Lead change (issue #90).
 */
export function decodeOrderArg(S: BattleState, a: unknown): unknown {
  if (a && typeof a === 'object') {
    const o = a as { units?: unknown; unit?: unknown };
    if (Array.isArray(o.units)) return o.units.map(i => S.units[i as number]);
    if (typeof o.unit === 'number') return S.units[o.unit];
  }
  return a;
}
