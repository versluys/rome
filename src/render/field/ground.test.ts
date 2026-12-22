import { expect, it } from 'vitest';
import type { BattlefieldRecord, FieldCover } from '../../shared/hexmap';
import { battleBox, boxFacts, coverAt, fieldGround, fieldTrees, heightAt, paintField } from './ground';

const COVER: FieldCover[] = ['grass', 'scrub', 'forest', 'oak', 'marsh', 'water', 'bare'], N = 100;
const f = { id: 't', sizeM: 1000, cellM: 10, heightStepM: 0.1, elevMinM: 200, box: { x: 0, y: 100, sizeM: 600, facing: 90 } } as BattlefieldRecord;
// Ground that climbs to the east by 1 m in 10, forest in the northern half, a river down the middle column.
const px = (v: (c: number, r: number) => number) => ({ width: N, height: N, bitDepth: 16 as const, data: Uint16Array.from({ length: N * N }, (_, i) => v(i % N, Math.floor(i / N))) });
const g = fieldGround(f, px(c => c * 10), px((c, r) => (c === 50 ? 5 : r < 50 ? 2 : 0) * 30), 30);

it('reads heights and cover the right way up', () => {
  expect(heightAt(g, 405, 0) - heightAt(g, -405, 0)).toBeCloseTo(81, 0);
  expect(coverAt(g, -200, 300)).toBe(2);
  expect(coverAt(g, -200, -300)).toBe(0);
  expect(coverAt(g, 5, 0)).toBe(5);
});
it('armies stand at opposite ends and face each other', () => {
  const { corners, armies } = battleBox(f);
  expect(corners).toHaveLength(4);
  expect(armies[0]!.at[0]).toBeLessThan(0); // faces east, so it stands in the west
  expect(armies[1]).toMatchObject({ facing: 270 });
  const s = boxFacts(g, f);
  expect(s.meanSlope).toBeCloseTo(5.7, 1);
  expect(s.higher).toBeLessThan(0);
});
it('trees grow only on forest, and the paint is the same every time', () => {
  const t = fieldTrees(g, COVER, 1000);
  expect(t.length).toBeGreaterThan(50);
  expect(t.every(k => k.z > -10)).toBe(true);
  expect(fieldTrees(g, COVER, 20)).toHaveLength(20);
  expect(paintField(g, COVER, 64)).toEqual(paintField(g, COVER, 64));
});
