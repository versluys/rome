// Sim fields the battle view reads that the contract (src/shared/battle.ts) does not list yet.
// BattleState allows extra fields as `unknown`; this file is the single place where the view
// asserts their shape. If the sim renames one of these, fix it here. Moving them into the
// contract is a Lead change (see the PR for issue #5).
import type { BattleState, Soldier, Unit, Wall } from '../shared/battle';

export interface SoldierView extends Soldier {
  readonly u: UnitView;
  /** Velocity, m/s. */ readonly vx: number; readonly vz: number;
  /** Walk-cycle phase offset, radians. */ readonly phase: number;
  /** Melee lunge, 1 on a strike, decaying to 0. */ readonly lunge: number;
  /** Rank within the unit, 0 is the front. */ readonly rank: number;
  /** Which way the soldier falls when killed: 1 or -1. */ readonly dieDir: number;
  /** True if the soldier left the field instead of dying. */ readonly fled: boolean;
  /** On a rider of the general's guard who took up the fallen general's banner: rank and name ("Captain Fremont"). Empty otherwise (#43). */
  readonly officer: string;
  /**
   * Seconds a foot soldier stays on the ground after a charging rider knocked him down, counting
   * down to 0 (#87, PR #89). Above 0 he is down; a fresh knock-down sets it to 1.2 to 2.5 s.
   */
  readonly down: number;
  /** Seconds until his next blow lands, counting down while an enemy is in reach. */ readonly cd: number;
  /** Seconds until he shoots or throws, counting down while he has a target and ammunition. */ readonly mcd: number;
  /** The enemy he is fighting. */ readonly target: SoldierView | null;
  /** Metres a rider still drives into the enemy formation after his charge strike (#87). Above 0 he is surging. */
  readonly surge: number;
  /** His last shot from the saddle (`MissileStats.riding`, #359): when, in seconds of the battle, and which way, radians. */
  readonly shotT: number; readonly shotA: number;
}

export interface UnitView extends Unit {
  readonly soldiers: readonly SoldierView[];
  /** The formation's anchor: the middle of its ranks and files. The sim holds it in place as men die (#227). */
  readonly cx: number; readonly cz: number;
  /** Facing, radians. */ readonly a: number;
  /** Within the captain's inspiration radius. */ readonly inspired: boolean;
  /** Enemy soldiers this unit has killed. */ readonly kills: number;
  /** Facing the unit is turning toward, radians. Read after an order to aim a following turn (issue #62). */ readonly ta: number;
  /** In melee: some of its men are fighting (issue #62: a double-click charge does not pull them out). */ readonly engaged: boolean;
  /** The unit's current order. For a move, where it is going and the facing it will take there, radians. */
  readonly order: { readonly kind: string; readonly x?: number; readonly z?: number; readonly fa?: number };
  /**
   * The wavering stage before a rout (#123, #131). waverT: seconds spent wavering, 0 when it is not.
   * waverRun / waverMin: how far the stage has run, 0 to 1. The unit can break before 1 or steady.
   */
  readonly waverT: number; readonly waverRun: number; readonly waverMin: number;
  /** Men the unit wants in its front rank, and how many stand there now (0 before the first layout). */
  readonly files: number; readonly curFiles: number;
  /** On the general's guard (class 'cap'): the soldier carrying the banner, the general or the officer who took it up. May be dead (#43). */
  readonly capSoldier?: SoldierView | null;
  /** Battle time at which a fresh army last came into its side and shook it, in a grand battle (#369). */ readonly struckT?: number;
  /** How far its machines are set up, 0 to 1 (Long Bolts, #359). Always 0 for others. */ readonly rested: number;
  /** Friends or the ground are in the way of its machines; and the tick in which it last packed them up. */ readonly masked: boolean; readonly packT: number;
  /** On the march. */ readonly moving: boolean;
  /** Seconds men in iron have fought without a rest (Sealed Men, #359). Above `WEARY_FREE` their guard sinks. 0 for others. */ readonly weary: number;
  /** The unit it shoots at now. */ readonly fireTarget: UnitView | null;
}

/**
 * Who carries the general's banner in the guard unit u (#43, docs/sim-spec.md "The general's death
 * and the banner"): the general, an officer who took it up, or nobody (the banner is on the ground
 * for its 3 s, or nobody was left to take it). Not about routing: the caller checks u.state.
 */
export interface BannerHolder { readonly soldier: SoldierView; readonly rank: 'general' | 'officer' }
export function bannerHolder(u: UnitView): BannerHolder | null {
  const c = u.capSoldier; // in an army without a general, the captain in one of its other units (Eric, Dec 24)
  if (!c || !c.alive) return null;
  return { soldier: c, rank: c.isCap ? 'general' : 'officer' };
}

/** A missile in flight. kind 0 is an arrow, 1 a javelin. */
export interface Projectile { readonly x: number; readonly y: number; readonly z: number; readonly vx: number; readonly vy: number; readonly vz: number; readonly kind: 0 | 1 | 2;
  /** The captain's arrow that calls the others to one target (#359). */ readonly whistle?: true }
/** A missile that landed this tick and stays in the ground. */
export interface StuckMissile { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number; readonly kind: 0 | 1 | 2 }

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
  /** The walls on the field (#301), as the config gave them. Empty in the open. */ readonly walls: readonly Wall[];
  /** For each side, whether its last stand still holds (#301). */ readonly stand: readonly [boolean, boolean];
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
