// Contracts between the battle simulation and everything that reads it.
// Owner: Lead. Change this file in its own PR before Sim or Render build on it.

/** Simulation ticks per second. The sim always advances in steps of SIM_DT. */
export const SIM_HZ = 20;
export const SIM_DT = 1 / SIM_HZ;

export type Side = 0 | 1;

export type UnitStatus = "advancing" | "moving" | "holding";

/** One formation (a block of soldiers that takes orders together). */
export interface UnitState {
  readonly id: number;
  readonly side: Side;
  /** Center of the front rank, in meters. x is east, z is north. */
  x: number;
  z: number;
  /** Unit facing as a normalized vector. Vectors, not angles, keep the sim free of trig. */
  fx: number;
  fz: number;
  status: UnitStatus;
  /** Soldiers of this unit occupy indices [soldierStart, soldierStart + soldierCount). */
  readonly soldierStart: number;
  readonly soldierCount: number;
  readonly files: number;
  readonly ranks: number;
}

/**
 * Per-soldier state in flat typed arrays (struct of arrays).
 * Flat buffers keep the sim cache friendly, hash cheaply, and upload straight to the GPU.
 */
export interface SoldierBuffers {
  readonly count: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  /** Facing vector per soldier. */
  readonly fx: Float32Array;
  readonly fz: Float32Array;
  readonly side: Uint8Array;
  readonly unit: Uint16Array;
}

export type Order =
  | { readonly kind: "move"; readonly unitId: number; readonly x: number; readonly z: number }
  | { readonly kind: "halt"; readonly unitId: number };

/** An order stamped with the tick it takes effect. The full log replays a battle exactly. */
export interface StampedOrder {
  readonly tick: number;
  readonly order: Order;
}

/** Read-only view of a battle that Render and UI consume. */
export interface BattleView {
  readonly seed: number;
  readonly tick: number;
  readonly units: readonly Readonly<UnitState>[];
  readonly soldiers: SoldierBuffers;
}
