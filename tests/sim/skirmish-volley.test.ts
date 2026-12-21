// Skirmishers throw one volley, withdraw, and come forward again (issue #106).
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/sim';
import type { ArmySlot, BattleConfig } from '../../src/shared/battle';

const army = (name: string, units: ArmySlot[]) => ({ name, captain: name, units });
const setup = (a: ArmySlot[], b: ArmySlot[]): BattleConfig => ({ seed: 3, armies: [army('A', a), army('B', b)], matchup: true });
const run = (secs: number, each?: () => void) => { for (let i = 0; i < secs * 30 && !SIM.S.over; i++) { SIM.step(SIM.DT); each?.(); } };
const J: ArmySlot = { t: 'skirm', n: 'J', x: 0, z: -30 };

describe('skirmisher volleys (#106)', () => {
  it('throws once a man, withdraws behind the line, then comes forward and throws again', () => {
    SIM.init(setup([J, { t: 'heavy', n: 'L', x: 70, z: -60 }], [{ t: 'archer', n: 'T', x: 0, z: 20 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
    const [j, line] = SIM.S.units as [typeof SIM.S.units[0], typeof SIM.S.units[0]], foe = SIM.S.units[2]!;
    SIM.setFire([foe], false); // a target that stands still
    const a0 = SIM.unitAmmo(j);
    let back = 0, thrownFirst = 0;
    run(20, () => { if (!back && j.mz < line.mz - 10) { back = SIM.S.t; thrownFirst = a0 - SIM.unitAmmo(j); } });
    expect(back).toBeGreaterThan(0);
    expect(thrownFirst).toBeGreaterThan(20);
    expect(thrownFirst).toBeLessThanOrEqual(40); // at most one javelin a man
    run(40);
    expect(a0 - SIM.unitAmmo(j)).toBeGreaterThan(thrownFirst + 20); // a second volley
  });

  it('outruns advancing foot and keeps throwing', () => {
    SIM.init(setup([J], [{ t: 'warband', n: 'W', x: 0, z: 60 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); SIM.orderAttack([SIM.S.units[1]!], SIM.S.units[0]!);
    const j = SIM.S.units[0]!; let hit = false;
    run(60, () => { if (j.n < j.start) hit = true; });
    expect(hit).toBe(false);
    expect(240 - SIM.unitAmmo(j)).toBeGreaterThan(40);
  });

  it('obeys a direct order instead of the cycle', () => {
    SIM.init(setup([J], [{ t: 'archer', n: 'T', x: 0, z: 20 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); SIM.setFire([SIM.S.units[1]!], false);
    const j = SIM.S.units[0]!;
    run(8); SIM.setFire([j], false); SIM.orderMove([j], 120, -30); run(60);
    expect(Math.hypot(j.mx - 120, j.mz + 30)).toBeLessThan(6);
  });

  it('with skirmish mode off, stands and throws until the javelins are gone', () => {
    SIM.init(setup([J], [{ t: 'archer', n: 'T', x: 0, z: 10 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); SIM.setFire([SIM.S.units[1]!], false);
    const j = SIM.S.units[0]!; SIM.setSkirm([j], false);
    run(30);
    expect(240 - SIM.unitAmmo(j)).toBeGreaterThan(120);
    expect(Math.abs(j.mz + 30)).toBeLessThan(5);
  });

  it('leaves archers alone: they shoot more than once a man without falling back', () => {
    SIM.init(setup([{ t: 'archer', n: 'A', x: 0, z: -50 }], [{ t: 'archer', n: 'T', x: 0, z: 40 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); SIM.setFire([SIM.S.units[1]!], false);
    const a = SIM.S.units[0]!; SIM.setSkirm([a], true); const a0 = SIM.unitAmmo(a);
    run(30);
    expect(a0 - SIM.unitAmmo(a)).toBeGreaterThan(a.start * 2);
    expect(Math.abs(a.mz + 50)).toBeLessThan(5);
  });
});
