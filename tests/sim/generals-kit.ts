// Small armies for the tests of the generals (#369): three a side, about 280 men each, of the same units on both sides.
import type { ArmyOrder, ArmySpec, BattleConfig, CommandSpec, CommandView, Side, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';

/** One army: type, metres to the right of its middle, metres behind its first line, men. */
const KIT: readonly (readonly [string, number, number, number])[] = [['skirm', 0, -26, 20], ['heavy', -34, 0, 40], ['heavy', 0, 0, 40], ['heavy', 34, 0, 40], ['heavy', -17, 28, 40], ['heavy', 17, 28, 40],
  ['archer', 0, 58, 24], ['rr_horse', 72, 8, 20], ['rr_legate', 0, 42, 16]];
export type Mids = readonly (readonly [number, number])[];
/** Side by side, the first line of each 110 m from the middle of the field. */
export const ABREAST: Mids = [[-190, 110], [0, 110], [190, 110]];
export function armies(sd: Side, mids: Mids = ABREAST, first: readonly (ArmyOrder | undefined)[] = [], extra: Partial<ArmySpec> = {}, kit = KIT): ArmySpec {
  const dir = sd ? 1 : -1, units: ArmySpec['units'][number][] = [], commands: CommandSpec[] = [];
  mids.forEach(([x, z], i) => {
    const mine: number[] = [];
    for (const [t, dx, dz, men] of kit) { mine.push(units.length); units.push({ t, n: `${t} ${units.length}`, x: x - dx * dir, z: dir * (z + dz), men }); }
    commands.push({ general: `General ${sd}${i}`, units: mine, ...(first[i] && { first: first[i] }) });
  });
  return { name: `Side ${sd}`, captain: '', units, commands, ...extra };
}
export const config = (seed: number, a = armies(0), b = armies(1)): BattleConfig => ({ seed, half: 420, armies: [a, b] });
export const run = (seconds: number, each?: () => boolean | void): void => { while (!SIM.S.over && SIM.S.t < seconds) { SIM.step(); if (each?.()) return; } };
export const view = (sd: Side, i: number): CommandView => SIM.S.commands![sd][i]!;
export const unitsOf = (sd: Side, i: number): Unit[] => view(sd, i).units.map(k => SIM.S.units[k]!);
export const said = (sd: Side, i: number, kind?: string) => SIM.S.reports!.filter(r => r.side === sd && r.army === i && (!kind || r.kind === kind));
/** Sets the battle up and starts it with nobody in the commanders' places: the sim puts the computer on side 1 unless told otherwise. */
export const begin = (cfg: BattleConfig): void => { SIM.init(cfg); SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); };
/** Every army holds the ground it starts on. */
export const holding = (sd: Side, mids: Mids = ABREAST): ArmyOrder[] => mids.map(([x, z]) => ({ kind: 'hold', x, z: (sd ? 1 : -1) * (z + 14) }));
