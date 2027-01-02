// The two sides of the grand battle are worth the same (#369): with equal numbers of men the Republic had a tenth more army and won every time.
import { afterAll, describe, expect, it } from 'vitest';
import type { ArmySpec } from '../../src/shared/battle';
import { bigArmies } from '../../src/render/big';
import { SIM } from '../../src/sim';

afterAll(() => { SIM.init(); });
const coin = (a: ArmySpec) => a.units.reduce((n, u) => n + SIM.TYPES[u.t]!.cost!.coin, 0), men = (a: ArmySpec) => a.units.reduce((n, u) => n + SIM.TYPES[u.t]!.men, 0);
const kinds = (a: ArmySpec) => a.units.map(u => u.t).sort().join();

describe('the lists of the grand battle', () => {
  it('cost about the same on both sides, at every size', () => {
    // So small an army is a handful of units and gets the same number of each kind on both sides, so what a unit costs decides: 18 units each, 0.970 since #326.
    for (const n of [840, 2000, 3600, 5000]) { const { armies: [a, b] } = bigArmies(SIM.ARMIES, SIM.TYPES, n, 320), r = coin(b) / coin(a); expect(r, `${n}`).toBeGreaterThan(n < 1000 ? 0.97 : 0.98); expect(r, `${n}`).toBeLessThan(1.05); }
  });
  it('are near the number of men asked for, and few enough units', () => {
    const { armies } = bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320); for (const a of armies) expect(Math.abs(men(a) - 5000)).toBeLessThan(250);
    expect(armies[0].units.length + armies[1].units.length).toBeLessThanOrEqual(200);
  });
  it('are the same whichever side they stand on', () => {
    for (const n of [840, 2000, 5000]) { const { armies: [a, b] } = bigArmies(SIM.ARMIES, SIM.TYPES, n, 320), { armies: [c, d] } = bigArmies([SIM.ARMIES[1]!, SIM.ARMIES[0]!], SIM.TYPES, n, 320); expect(kinds(c)).toBe(kinds(b)); expect(kinds(d)).toBe(kinds(a)); }
  });
});
