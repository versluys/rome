import {
  SIM_DT,
  type BattleView,
  type Order,
  type Side,
  type SoldierBuffers,
  type StampedOrder,
  type UnitState,
} from "../shared/battle";
import { Rng } from "./rng";

export interface BattleConfig {
  seed: number;
  unitsPerSide: number;
  files: number;
  ranks: number;
  /** Distance between the two armies' front lines at the start, in meters. */
  startGap: number;
}

export const DEFAULT_CONFIG: BattleConfig = {
  seed: 1,
  unitsPerSide: 8,
  files: 30,
  ranks: 5,
  startGap: 100,
};

const FILE_SPACING = 1.0; // meters between soldiers side by side
const RANK_SPACING = 1.4; // meters between ranks
const UNIT_GAP = 4; // meters between neighboring units in the battle line
const CONTACT_GAP = 1.5; // fronts halt this far apart until melee exists
const CATCH_UP = 1.6; // soldiers may move this much faster than their unit to reach their slot
const JITTER = 0.18; // meters of random offset from a perfect grid slot

export class Battle implements BattleView {
  readonly seed: number;
  tick = 0;
  readonly units: UnitState[] = [];
  readonly soldiers: SoldierBuffers;
  readonly orderLog: StampedOrder[] = [];

  private readonly pending: StampedOrder[] = [];
  private readonly unitSpeed: Float32Array;
  private readonly targetX: Float32Array;
  private readonly targetZ: Float32Array;
  private readonly jitterX: Float32Array;
  private readonly jitterZ: Float32Array;
  private readonly pace: Float32Array;

  constructor(config: BattleConfig) {
    const { seed, unitsPerSide, files, ranks, startGap } = config;
    this.seed = seed;
    const rng = new Rng(seed);

    const perUnit = files * ranks;
    const unitCount = unitsPerSide * 2;
    const count = unitCount * perUnit;

    this.soldiers = {
      count,
      x: new Float32Array(count),
      z: new Float32Array(count),
      fx: new Float32Array(count),
      fz: new Float32Array(count),
      side: new Uint8Array(count),
      unit: new Uint16Array(count),
    };
    this.unitSpeed = new Float32Array(unitCount);
    this.targetX = new Float32Array(unitCount);
    this.targetZ = new Float32Array(unitCount);
    this.jitterX = new Float32Array(count);
    this.jitterZ = new Float32Array(count);
    this.pace = new Float32Array(count);

    const unitWidth = files * FILE_SPACING;
    const lineWidth = unitsPerSide * unitWidth + (unitsPerSide - 1) * UNIT_GAP;

    for (let u = 0; u < unitCount; u++) {
      const side: Side = u < unitsPerSide ? 0 : 1;
      const slotInLine = u % unitsPerSide;
      const facing = side === 0 ? 1 : -1; // side 0 faces north (+z), side 1 faces south
      const unit: UnitState = {
        id: u,
        side,
        x: -lineWidth / 2 + unitWidth / 2 + slotInLine * (unitWidth + UNIT_GAP),
        z: (-facing * startGap) / 2,
        fx: 0,
        fz: facing,
        status: "advancing",
        soldierStart: u * perUnit,
        soldierCount: perUnit,
        files,
        ranks,
      };
      this.units.push(unit);
      this.unitSpeed[u] = rng.range(1.1, 1.4);

      for (let i = 0; i < perUnit; i++) {
        const s = unit.soldierStart + i;
        this.soldiers.side[s] = side;
        this.soldiers.unit[s] = u;
        this.jitterX[s] = rng.range(-JITTER, JITTER);
        this.jitterZ[s] = rng.range(-JITTER, JITTER);
        this.pace[s] = rng.range(0.9, 1.1);
        const [sx, sz] = this.slot(unit, i, s);
        this.soldiers.x[s] = sx;
        this.soldiers.z[s] = sz;
        this.soldiers.fx[s] = unit.fx;
        this.soldiers.fz[s] = unit.fz;
      }
    }
  }

  /** Queue an order. It takes effect at the start of the next tick. */
  issue(order: Order): void {
    const stamped = { tick: this.tick, order };
    this.pending.push(stamped);
    this.orderLog.push(stamped);
  }

  /** Queue an order for a specific future tick (used by replays and tests). */
  schedule(stamped: StampedOrder): void {
    this.pending.push(stamped);
    this.orderLog.push(stamped);
  }

  step(): void {
    this.applyOrders();
    for (const unit of this.units) this.stepUnit(unit);
    for (const unit of this.units) this.stepSoldiers(unit);
    this.tick++;
  }

  /** FNV-1a hash of the full simulation state. Equal hashes mean identical battles. */
  hash(): string {
    let h = 0x811c9dc5;
    const mix = (bytes: Uint8Array) => {
      for (let i = 0; i < bytes.length; i++) {
        h ^= bytes[i]!;
        h = Math.imul(h, 0x01000193);
      }
    };
    const s = this.soldiers;
    for (const arr of [s.x, s.z, s.fx, s.fz]) mix(new Uint8Array(arr.buffer));
    const unitData = new Float32Array(this.units.length * 4);
    this.units.forEach((u, i) => unitData.set([u.x, u.z, u.fx, u.fz], i * 4));
    mix(new Uint8Array(unitData.buffer));
    mix(new Uint8Array(new Uint32Array([this.tick]).buffer));
    return (h >>> 0).toString(16).padStart(8, "0");
  }

  private applyOrders(): void {
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const stamped = this.pending[i]!;
      if (stamped.tick > this.tick) continue;
      this.pending.splice(i, 1);
      const unit = this.units[stamped.order.unitId];
      if (!unit) continue;
      if (stamped.order.kind === "halt") {
        unit.status = "holding";
      } else {
        const dx = stamped.order.x - unit.x;
        const dz = stamped.order.z - unit.z;
        const len = Math.sqrt(dx * dx + dz * dz);
        if (len < 0.01) continue;
        unit.fx = dx / len;
        unit.fz = dz / len;
        this.targetX[unit.id] = stamped.order.x;
        this.targetZ[unit.id] = stamped.order.z;
        unit.status = "moving";
      }
    }
  }

  private stepUnit(unit: UnitState): void {
    if (unit.status === "holding") return;
    let step = this.unitSpeed[unit.id]! * SIM_DT;

    if (unit.status === "moving") {
      const dx = this.targetX[unit.id]! - unit.x;
      const dz = this.targetZ[unit.id]! - unit.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist <= step) {
        step = dist;
        unit.status = "holding";
      }
    }

    // Halt at contact with any enemy unit ahead that overlaps our frontage.
    const rx = unit.fz;
    const rz = -unit.fx;
    const halfWidth = (unit.files * FILE_SPACING) / 2;
    for (const enemy of this.units) {
      if (enemy.side === unit.side) continue;
      const ex = enemy.x - unit.x;
      const ez = enemy.z - unit.z;
      const ahead = ex * unit.fx + ez * unit.fz;
      if (ahead <= 0) continue;
      const lateral = Math.abs(ex * rx + ez * rz);
      if (lateral >= halfWidth + (enemy.files * FILE_SPACING) / 2) continue;
      const room = ahead - CONTACT_GAP;
      if (room < step) {
        step = Math.max(0, room);
        unit.status = "holding";
      }
    }

    unit.x += unit.fx * step;
    unit.z += unit.fz * step;
  }

  private stepSoldiers(unit: UnitState): void {
    const s = this.soldiers;
    const baseStep = this.unitSpeed[unit.id]! * CATCH_UP * SIM_DT;
    for (let i = 0; i < unit.soldierCount; i++) {
      const idx = unit.soldierStart + i;
      const [tx, tz] = this.slot(unit, i, idx);
      const dx = tx - s.x[idx]!;
      const dz = tz - s.z[idx]!;
      const dist = Math.sqrt(dx * dx + dz * dz);
      const maxStep = baseStep * this.pace[idx]!;
      if (dist <= maxStep) {
        s.x[idx] = tx;
        s.z[idx] = tz;
      } else {
        s.x[idx] = s.x[idx]! + (dx / dist) * maxStep;
        s.z[idx] = s.z[idx]! + (dz / dist) * maxStep;
      }
      s.fx[idx] = unit.fx;
      s.fz[idx] = unit.fz;
    }
  }

  /** World position of soldier i's slot in its formation. Rank 0 is the front. */
  private slot(unit: UnitState, i: number, idx: number): [number, number] {
    const file = i % unit.files;
    const rank = Math.floor(i / unit.files);
    const across = (file - (unit.files - 1) / 2) * FILE_SPACING + this.jitterX[idx]!;
    const back = rank * RANK_SPACING + this.jitterZ[idx]!;
    const rx = unit.fz;
    const rz = -unit.fx;
    return [unit.x + rx * across - unit.fx * back, unit.z + rz * across - unit.fz * back];
  }
}

export function createBattle(overrides: Partial<BattleConfig> = {}): Battle {
  return new Battle({ ...DEFAULT_CONFIG, ...overrides });
}

/** Rebuild a battle from its seed and order log, advanced to `ticks`. */
export function replay(config: Partial<BattleConfig>, orders: readonly StampedOrder[], ticks: number): Battle {
  const battle = createBattle(config);
  for (const o of orders) battle.schedule(o);
  for (let t = 0; t < ticks; t++) battle.step();
  return battle;
}
