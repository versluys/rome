import { afterAll, describe, expect, it } from 'vitest';
import { SIM } from '../sim';
import { eliteArmies, elitesAsked } from './elite-trial';
import { FACTION_IDS } from './style/palettes';

afterAll(() => { SIM.init(); });

describe('a battle to try the elites in (#359)', () => {
  it('is only there when the address asks for it, and never sets a faction against itself', () => {
    expect(elitesAsked('')).toBeNull(); expect(elitesAsked('?seed=7&big=5000')).toBeNull();
    expect(elitesAsked('?elite=almadena,morivik')).toEqual(['southland', 'cascadia']); expect(elitesAsked('?elite=Tallas, Aquilar')).toEqual(['basin', 'valley']);
    for (const q of ['', 'x', 'aquilar', 'aquilar,aquilar', ',morivik', 'x,tallas']) { const [a, b] = elitesAsked(`?elite=${q}`)!; expect(a).not.toBe(b); }
    expect(elitesAsked('?elite=,morivik')![1]).toBe('cascadia');
  });
  it('gives each side one elite and its general, on its own half, for every pair', () => {
    for (const a of FACTION_IDS) for (const b of FACTION_IDS) if (a !== b) {
      const armies = eliteArmies([a, b]); SIM.init({ seed: 1, armies });
      for (const s of [0, 1] as const) {
        const us = SIM.S.units.filter(u => u.side === s); expect(us).toHaveLength(10);
        expect(us.filter(u => u.T.elite)).toHaveLength(1); expect(us.filter(u => u.T.cls === 'cap')).toHaveLength(1);
        expect(us.every(u => (s ? u.mz > 40 : u.mz < -40))).toBe(true); expect(new Set(us.map(u => u.name)).size).toBe(10);
      }
    }
  });
});
