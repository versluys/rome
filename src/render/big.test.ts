import { afterAll, describe, expect, it } from 'vitest';
import { SIM } from '../sim';
import { bigArmies, bigAsked, WINGS } from './big';

afterAll(() => { SIM.init(); });
const menOf = (a: { units: readonly { t: string; men?: number }[] }): number => a.units.reduce((n, u) => n + (u.men ?? SIM.TYPES[u.t]!.men), 0);

describe('the grand battle (#369)', () => {
  it('is only there when the address asks for it', () => {
    for (const s of ['', '?seed=7', '?big=0', '?big=x', '?big=-5']) expect(bigAsked(s)).toBe(0);
    expect(bigAsked('?seed=7&big=5000')).toBe(5000); expect(bigAsked('?big=10')).toBe(300); expect(bigAsked('?big=999999')).toBe(10000);
  });
  it('gives each side its men within a twentieth, one general, and no name twice', () => {
    for (const men of [1800, 3600, 5000]) {
      const { armies } = bigArmies(SIM.ARMIES, SIM.TYPES, men, 320);
      for (const a of armies) {
        expect(Math.abs(menOf(a) - men) / men, `${men}`).toBeLessThan(0.05);
        expect(a.units.filter(u => SIM.TYPES[u.t]!.cls === 'cap').length).toBe(1);
        expect(new Set(a.units.map(u => u.n)).size).toBe(a.units.length);
      }
    }
  });
  it('stands on the field, each side on its own half, in three armies with room between them', () => {
    for (const most of [320, Infinity]) {
      const { armies, half } = bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320, most);
      expect(half).toBeLessThanOrEqual(most); if (most === Infinity) expect(half).toBeGreaterThan(450);
      armies.forEach((a, s) => { for (const u of a.units) { expect(Math.abs(u.x)).toBeLessThan(half - 25); expect(s ? u.z : -u.z).toBeGreaterThanOrEqual(80); expect(Math.abs(u.z)).toBeLessThan(half - 30); } });
    }
    const { armies, half } = bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320), span = 2 * (half - 45) / WINGS;
    for (const a of armies) for (let w = 0; w < WINGS; w++) expect(a.units.filter(u => Math.abs(u.x - (w - 1) * span) < span / 2).length).toBeGreaterThan(20);
  });
});
