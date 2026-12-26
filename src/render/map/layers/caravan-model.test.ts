// What a caravan carries is told by its shape (#257, #359): a load for every good there is, and no two alike.
import { describe, expect, it } from 'vitest';
import type { Good } from '../../../shared/campaign';
import { loadWords } from '../../campaign/tin-road';
import { PACKS, packShape } from './caravan-model';

const GOODS: Readonly<Record<Good, true>> = { copper: true, tin: true, iron: true, bronze: true, arms: true, armor: true };

describe('the loads', () => {
  it('are there for every good, and for one that cannot be made out', () => { expect([...PACKS].sort()).toEqual([...Object.keys(GOODS), 'hidden'].sort()); });
  it('are light and sound, and differ', () => {
    const all = PACKS.map(p => packShape(p));
    for (const s of all) { expect(s.indices.length / 3).toBeLessThan(700); expect([...s.positions, ...s.normals, ...s.colors].every(Number.isFinite)).toBe(true); expect(Math.max(...s.indices)).toBeLessThan(s.positions.length / 3); }
    expect(new Set(all.map(s => JSON.stringify(s.positions))).size).toBe(PACKS.length);
  });
  it('have words', () => {
    expect(loadWords({ iron: 8 })).toBe('8 iron'); expect(loadWords({ arms: 2, iron: 4 })).toBe('4 iron and 2 arms'); expect(loadWords({ iron: 4, arms: 2, armor: 3 })).toBe('4 iron, 2 arms and 3 armor');
  });
});
