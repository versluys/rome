import { describe, expect, it } from 'vitest';
import { POINTS, type Point } from '../../naval';
import { ripples } from './sea';
import { paceColor, strikeWords, thin, untilNear, windWords } from './trace';

describe('a drawn line', () => {
  const scribble: Point[] = Array.from({ length: 3000 }, (_, i) => [i * 0.9, 200 * Math.sin(i / 40)] as const);
  it('becomes few enough points for a course, and keeps its beginning and its end', () => {
    const t = thin(scribble);
    expect(t.length).toBeLessThanOrEqual(POINTS); expect(t[0]).toEqual(scribble[0]); expect(t[t.length - 1]).toEqual(scribble[2999]);
  });
  it('stays close to what was drawn when it is short', () => {
    const line: Point[] = Array.from({ length: 200 }, (_, i) => [i, 0] as const);
    expect(thin(line).length).toBeGreaterThan(8);
    expect(thin([[1, 2]])).toEqual([[1, 2]]); expect(thin([])).toEqual([]);
  });
  it('leaves the last stretch before an enemy to the squadron', () => {
    expect(untilNear([[0, 0], [0, 100], [0, 180], [0, 200]], [0, 200])).toEqual([[0, 0], [0, 100]]);
    expect(untilNear([[0, 190]], [0, 200])).toEqual([]);
  });
});
describe('what the chart says', () => {
  it('colors a stretch by the wind', () => { expect(new Set([paceColor(1.4), paceColor(0.9), paceColor(0.5)]).size).toBe(3); });
  it('names the ram and the wind', () => {
    expect(strikeWords({ part: 'side', harm: 140 })).toBe('Ram into the side, sinks a whole ship');
    expect(strikeWords({ part: 'bow', harm: 12.4 })).toBe('Ram into the bow, 12 of 100 hull');
    expect([0, 0.3, 0.6, 0.9].map(windWords)).toEqual(['Calm', 'Light wind', 'Fresh wind', 'Strong wind']);
  });
});
it('has ripples whose edges meet, so that the water shows no seams', () => {
  const n = 64, p = ripples(n, 0.7, 0.8), step = (a: number, b: number): number => Math.abs(p[a * 4 + 1]! - p[b * 4 + 1]!);
  let seam = 0, inside = 0;
  for (let y = 0; y < n; y++) { seam = Math.max(seam, step(y * n, y * n + n - 1)); for (let x = 1; x < n; x++) inside = Math.max(inside, step(y * n + x, y * n + x - 1)); }
  expect(seam).toBeLessThanOrEqual(inside * 1.2);
});
