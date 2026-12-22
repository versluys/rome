import { expect, it } from 'vitest';
import type { RiverRecord } from '../../shared/hexmap';
import { cutRiver, halfKm, riverNames } from './rivers';

const line = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [i * 1000, 0]);
const river: RiverRecord = { id: 1, name: 'Clearwater River', points: line(101), flow: [[0, 200], [30, 1500], [60, 9000]], cfs: 9000, names: [[0, 'Selway River'], [50, 'Clearwater River']] };
const opts = { min: 0, big: 5000, step: 1, piece: 500, wet: () => false };

it('a river splits where it becomes too big to wade, with no gap', () => {
  const runs = cutRiver(river, opts);
  expect(runs.map(r => r.big)).toEqual([false, true]);
  expect(runs[0]!.line[runs[0]!.line.length - 1]).toEqual(runs[1]!.line[0]);
  expect(runs[1]!.line[0]).toEqual([60, 0]);
});

it('far views leave the headwaters out, and strips stop in lakes', () => {
  expect(cutRiver(river, { ...opts, min: 1000 })[0]!.line[0]).toEqual([30, 0]);
  const runs = cutRiver(river, { ...opts, wet: x => x > 40 && x < 50 });
  expect(runs.length).toBe(3);
  expect(runs[0]!.line[runs[0]!.line.length - 1]![0]).toBeLessThanOrEqual(42);
});

it('a short dry gap between two waters is not drawn', () => {
  const runs = cutRiver(river, { ...opts, wet: x => (x > 40 && x < 50) || (x > 54 && x < 60) });
  expect(runs.some(r => r.line.some(([x]) => x > 51 && x < 53))).toBe(false);
});

it('wider with more water', () => { expect(halfKm(200000)).toBeGreaterThan(2 * halfKm(5000)); });

it('names follow the stretch they belong to', () => {
  expect(riverNames([river], 300).map(n => n.name)).toEqual(['Clearwater', 'Selway']);
});
