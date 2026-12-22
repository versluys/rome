import { expect, it } from 'vitest';
import type { RiverHexesFile } from '../../shared/hexmap';
import { riverPlaces, riverRows } from './river-places';

const file = {
  meta: {}, blocked: [{ a: '0,0', b: '0,1', river: 'Snake River' }], slow: [{ a: '0,0', b: '1,0', river: 'Tucannon River' }],
  crossings: [{ id: 'snake-1', river: 'Snake River', kind: 'ferry', cfs: 38000, at: [46, -117], xy: [0, 0], roads: ['a-b'], steps: [['0,1', '1,1']] }],
  navigable: [{ id: 'x', name: 'Snake', hexes: ['0,0'], points: [], miles: 1, head: { name: 'Lewiston', at: [46, -117] } }], water: [{ id: '0,0', near: 0.5 }],
} as unknown as RiverHexesFile;

it('the card says what a river does to an army in each hex', () => {
  const at = riverPlaces(file);
  expect(riverRows(at.get('0,0'))).toEqual([['Cannot cross', 'Snake'], ['Slow to cross', 'Tucannon'], ['Boats', 'sea to Lewiston'], ['Near water', '50% of land']]);
  expect(riverRows(at.get('0,1'))[0]).toEqual(['Crossing', 'Snake ferry']);
  expect(riverRows(undefined)).toEqual([]);
});
