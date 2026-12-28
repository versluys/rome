// Skirmishers throw one volley, withdraw, and come forward again (issue #106).
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/sim';
import type { ArmySlot, BattleConfig, Unit } from '../../src/shared/battle';

const army = (name: string, units: ArmySlot[]) => ({ name, captain: name, units });
const setup = (a: ArmySlot[], b: ArmySlot[]): BattleConfig => ({ seed: 3, armies: [army('A', a), army('B', b)], matchup: true });
const run = (secs: number, each?: () => void) => { for (let i = 0; i < secs * 30 && !SIM.S.over; i++) { SIM.step(SIM.DT); each?.(); } };
const J: ArmySlot = { t: 'skirm', n: 'J', x: 0, z: -30 };

describe('skirmisher volleys (#106)', () => {
  it('throws once a man, runs back only just out of range, then comes forward and throws again', () => {
    SIM.init(setup([J, { t: 'heavy', n: 'L', x: 0, z: -90 }], [{ t: 'archer', n: 'T', x: 0, z: 20 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
    const j = SIM.S.units[0]!, foe = SIM.S.units[2]!, range = j.T.mis!.range;
    SIM.setFire([foe], false); // a target that stands still
    const a0 = SIM.unitAmmo(j), dist = () => Math.hypot(j.mx - foe.mx, j.mz - foe.mz);
    let far = 0, thrownFirst = 0;
    run(8, () => { if (!thrownFirst && dist() > range) thrownFirst = a0 - SIM.unitAmmo(j); far = Math.max(far, dist()); });
    expect(thrownFirst).toBeGreaterThan(20);
    expect(thrownFirst).toBeLessThanOrEqual(40); // at most one javelin a man
    run(32, () => { far = Math.max(far, dist()); });
    expect(far).toBeGreaterThan(range); // they do break contact
    expect(far).toBeLessThan(range + 12); // but do not run far (Eric, Dec 21)
    expect(a0 - SIM.unitAmmo(j)).toBeGreaterThan(thrownFirst + 60); // two more volleys within 40 s
  });

  it('outruns advancing foot and keeps throwing', () => {
    SIM.init(setup([J], [{ t: 'warband', n: 'W', x: 0, z: 60 }]));
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); SIM.orderAttack([SIM.S.units[1]!], SIM.S.units[0]!);
    const j = SIM.S.units[0]!; let hit = false;
    run(60, () => { if (j.n < j.start) hit = true; });
    expect(hit).toBe(false);
    expect(240 - SIM.unitAmmo(j)).toBeGreaterThan(40);
  });

  it('AI foot goes for the line, not for skirmishers it cannot catch', () => {
    SIM.init(setup([{ ...J, z: 0 }, { t: 'heavy', n: 'L', x: 0, z: -60 }], [{ t: 'warband', n: 'W', x: 0, z: 70 }]));
    SIM.setAI(0, false); SIM.setAI(1, true); SIM.start();
    const w = SIM.S.units[2]! as unknown as { engaged: boolean; order: { kind: string; target?: { name: string } } };
    let chasing = 0, met = 0;
    run(90, () => { if (!w.engaged && w.order.kind === 'attack' && w.order.target!.name === 'J') chasing += SIM.DT; if (w.engaged) met += SIM.DT; });
    expect(chasing).toBeLessThan(5);
    expect(met).toBeGreaterThan(10);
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

describe('archers in skirmish mode (#199)', () => {
  const archers = (x: number, z: number, them: ArmySlot[], more: ArmySlot[] = []) => { SIM.init(setup([{ t: 'archer', n: 'A', x, z }, ...more], them)); SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); const a = SIM.S.units[0]! as Unit & { order: { kind: string } }; SIM.setSkirm([a], true); return a; };

  it('get away when foot runs at them, as fast as he comes', () => {
    const a = archers(0, -50, [{ t: 'heavy', n: 'L', x: 0, z: 40 }]), foe = SIM.S.units[1]!; SIM.orderAttack([foe], a);
    let from = 0, back = 0, at = 0, near = 1e9;
    run(60, () => {
      if (!at && a.order.kind === 'move') { at = SIM.S.t; from = a.mz; }
      if (at && !back && SIM.S.t > at + 6) back = from - a.mz;
      near = Math.min(near, foe.mz - a.mz);
    });
    expect(at).toBeGreaterThan(0); expect(back).toBeGreaterThan(20); // 5 m before
    expect(near).toBeGreaterThan(30); expect(a.killed).toBe(0); // 6 m before, after half a minute
  });

  it('stand and shoot when they have the edge of the field at their back', () => {
    const a = archers(0, -286, [{ t: 'heavy', n: 'L', x: 0, z: -255 }]), full = SIM.unitAmmo(a);
    SIM.setGuard([SIM.S.units[1]!], true); let moved = 0; run(20, () => { if (a.order.kind === 'move') moved++; });
    expect(moved).toBe(0); expect(full - SIM.unitAmmo(a)).toBeGreaterThan(60);
  });

  it('are not chased across the field by the computer\'s foot while there is a line to fight', () => {
    const a = archers(60, -30, [{ t: 'warband', n: 'W', x: 0, z: 70 }], [{ t: 'heavy', n: 'L', x: 0, z: -70 }]); SIM.setAI(1, true);
    const w = SIM.S.units[2]! as unknown as { engaged: boolean; order: { kind: string; target?: unknown } }; let chasing = 0, met = 0;
    run(120, () => { if (!w.engaged && w.order.kind === 'attack' && w.order.target === a) chasing += SIM.DT; if (w.engaged) met += SIM.DT; });
    expect(chasing).toBeLessThan(5); expect(met).toBeGreaterThan(10);
  });
});
