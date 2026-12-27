import { afterAll, describe, expect, it } from 'vitest';
import { SIM } from '../sim';
import { bigArmies, bigAsked, GENERALS, WINGS } from './big';

afterAll(() => { SIM.init(); });
const menOf = (a: { units: readonly { t: string; men?: number }[] }): number => a.units.reduce((n, u) => n + (u.men ?? SIM.TYPES[u.t]!.men), 0);

describe('the grand battle (#369)', () => {
  it('is only there when the address asks for it', () => {
    for (const s of ['', '?seed=7', '?big=0', '?big=x', '?big=-5']) expect(bigAsked(s)).toBe(0);
    expect(bigAsked('?seed=7&big=5000')).toBe(5000); expect(bigAsked('?big=10')).toBe(300); expect(bigAsked('?big=999999')).toBe(10000);
  });
  it('gives each side its men within a twentieth, a general for each army, and no name twice', () => {
    for (const men of [1800, 3600, 5000]) {
      const { armies } = bigArmies(SIM.ARMIES, SIM.TYPES, men, 320);
      for (const a of armies) {
        expect(Math.abs(menOf(a) - men) / men, `${men}`).toBeLessThan(0.05);
        expect(a.units.filter(u => SIM.TYPES[u.t]!.cls === 'cap').length).toBe(WINGS);
        expect(new Set(a.units.map(u => u.n)).size).toBe(a.units.length);
      }
    }
  });
  it('puts every unit in one army, under its general, from the west to the east (#369)', () => {
    bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320).armies.forEach((a, s) => {
      const c = a.commands!; expect(c.map(k => k.general)).toEqual([...GENERALS[s]!]);
      expect(c.flatMap(k => [...k.units]).sort((p, q) => p - q)).toEqual(a.units.map((_, i) => i));
      const x = c.map(k => k.units.reduce((n, i) => n + a.units[i]!.x, 0) / k.units.length); expect(x[0]).toBeLessThan(x[1]!); expect(x[1]).toBeLessThan(x[2]!);
      for (const k of c) { const own = k.units.filter(i => SIM.TYPES[a.units[i]!.t]!.cls === 'cap'); expect(own.map(i => a.units[i]!.n)).toEqual([k.general]); }
    });
  });
  it('stands on the field, each side on its own half, in three armies with room between them', () => {
    for (const most of [320, Infinity]) {
      const { armies, half } = bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320, most);
      expect(half).toBeLessThanOrEqual(most); if (most === Infinity) expect(half).toBeGreaterThan(450);
      armies.forEach((a, s) => { for (const u of a.units) { expect(Math.abs(u.x)).toBeLessThan(half - 25); expect(s ? u.z : -u.z).toBeGreaterThanOrEqual(80); expect(Math.abs(u.z)).toBeLessThan(half - 30); } });
    }
    const { armies, half } = bigArmies(SIM.ARMIES, SIM.TYPES, 5000, 320), span = 2 * (half - 105) / WINGS;
    // the first lines stand 500 m apart, so that there is time to go round
    armies.forEach((a, s) => expect(Math.min(...a.units.filter(u => SIM.TYPES[u.t]!.cls === 'inf').map(u => (s ? 1 : -1) * u.z))).toBe(250));
    // room to go round the outer armies: 70 m beside the last men, 30 m from the edge
    for (const a of armies) expect(half - Math.max(...a.units.map(u => Math.abs(u.x)))).toBeGreaterThan(110);
    for (const a of armies) for (let w = 0; w < WINGS; w++) expect(a.units.filter(u => Math.abs(u.x - (w - 1) * span) < span / 2).length).toBeGreaterThan(20);
  });
});
