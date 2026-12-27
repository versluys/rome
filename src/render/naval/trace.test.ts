import { describe, expect, it } from 'vitest';
import { POINTS, type Point } from '../../naval';
import { ripples } from './sea';
import { clear, paceColor, strikeWords, thin, untilNear, windWords } from './trace';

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
    expect(strikeWords({ part: 'side', harm: 140, t: 5 })).toBe('Rams the side, can sink a ship');
    expect(strikeWords({ part: 'bow', harm: 12.4, t: 5 })).toBe('Rams the bow, about 10 of 100 hull');
    // Far off nobody knows where the enemy will be: it says what it aims at, and no harm.
    expect(strikeWords({ part: 'side', harm: 140, t: 42 })).toBe('Aims at the side, about 40 s');
    expect(strikeWords({ part: 'side', harm: 140, t: 130 })).toBe('Aims at the side, a long way');
    expect(strikeWords({ part: 'board', harm: 0, t: 5, men: [18, 10] })).toBe('Boards, 18 marines against 10');
    expect(strikeWords({ part: 'board', harm: 0, t: 42, men: [18, 10] })).toBe('Boards, about 40 s, 18 marines against 10');
    expect([0, 0.3, 0.6, 0.9].map(windWords)).toEqual(['Calm', 'Light wind', 'Fresh wind', 'Strong wind']);
  });
});
it('finds room for a sign over the others, or leaves it out', () => {
  expect(clear([0, 0, 40, 18], [])).toEqual([0, 0, 40, 18]);
  expect(clear([0, 0, 40, 18], [[10, 0, 60, 18]])).toEqual([0, -18, 40, 0]);
  expect(clear([0, 0, 40, 18], [[0, -100, 40, 18]])).toBeNull();
});
it('has ripples whose edges meet, so that the water shows no seams', () => {
  const n = 64, p = ripples(n, 0.7, 0.8), step = (a: number, b: number): number => Math.abs(p[a * 4 + 1]! - p[b * 4 + 1]!);
  let seam = 0, inside = 0;
  for (let y = 0; y < n; y++) { seam = Math.max(seam, step(y * n, y * n + n - 1)); for (let x = 1; x < n; x++) inside = Math.max(inside, step(y * n + x, y * n + x - 1)); }
  expect(seam).toBeLessThanOrEqual(inside * 1.2);
});
