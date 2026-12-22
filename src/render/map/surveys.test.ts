import { expect, it } from 'vitest';
import type { MovementFile, ResourcesFile } from '../../shared/hexmap';
import { hexCost, marchColor, marks, surveyRows, surveys } from './surveys';

const resources = { hexes: [{ id: '0,0', yields: { grain: 80, wine: 5 } }], ores: [{ id: 't', name: 'Temescal', ore: 'tin', size: 'major', at: [0, 0], xy: [1, 2], hex: '0,0', source: 'MRDS 1' }], regions: [], claims: [] } as unknown as ResourcesFile;
const movement = { hexes: [{ id: '0,0', parts: { slope: 1.2, dry: 0.4 }, water: 'coastal' }], harbors: [{ id: 'h', name: 'San Diego Bay', quality: 'great', hex: '0,0', xy: [3, 4] }] } as unknown as MovementFile;

it('only surveys with a file are offered', () => {
  expect(surveys({})).toEqual([]);
  expect(surveys({ movement }).map(s => s.id)).toEqual(['march', 'coast']);
  expect(surveys({ resources }).map(s => s.id)).toEqual(['grain', 'timber', 'cattle', 'wine', 'ores']);
  expect(surveys({ resources })[1]!.fill.size).toBe(0);
});
it('the card names yields, ore, cost with its causes, and harbors', () => {
  expect(surveyRows({ resources, movement })('0,0')).toEqual([['Yields', 'grain 80, wine 5'], ['Tin', 'Temescal, major'], ['Marching cost', '2.6, from slope and lack of water'], ['Harbor', 'San Diego Bay, great']]);
  expect(surveyRows({})('0,0')).toEqual([]);
});
it('harder ground is redder, and marks know which are big', () => {
  expect(hexCost({})).toBe(1);
  expect(marchColor(9)[0]).toBeGreaterThan(marchColor(1)[0]);
  expect(marks({ resources }, 'ores')[0]).toMatchObject({ kind: 'tin', big: true });
  expect(marks({ resources }, 'coast')).toEqual([]);
});
