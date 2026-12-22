import { describe, expect, it } from 'vitest';
import { chainEdges, onLand, soften, type Edge, type Pt } from './smooth';

const zig: Pt[] = [[0, 0], [5, 3], [10, 0], [15, 3], [20, 0]];
const edges = (pts: Pt[], left: string, right: string): Edge[] => pts.slice(1).map((b, i) => (i % 2 ? { a: b, b: pts[i]!, left: right, right: left } : { a: pts[i]!, b, left, right }));

describe('natural borders', () => {
  it('end at the shore but cross narrow water', () => {
    const line = Array.from({ length: 30 }, (_, i): Pt => [i, 0]);
    const parts = onLand(line, x => x < 4 || x === 10 || x > 18, 3);
    expect(parts).toHaveLength(1);
    expect([parts[0]![0]![0], parts[0]![parts[0]!.length - 1]![0]]).toEqual([4, 18]);
  });
  it('joins edges drawn in either direction into one line', () => {
    const c = chainEdges(edges(zig, 'a', 'b'));
    expect(c).toHaveLength(1);
    expect(c[0]!.line).toEqual(zig);
  });
  it('stops where a third region meets the border', () => {
    const c = chainEdges([...edges(zig, 'a', 'b'), { a: [10, 0], b: [10, -6], left: 'c', right: 'b' }]);
    expect(c.map(x => x.line.length).sort()).toEqual([2, 3, 3]);
  });
  it('rounds the zigzag, keeps the ends and stays near the hexes', () => {
    const s = soften(zig, 8, 0.5);
    expect(s[0]).toEqual(zig[0]);
    expect(s[s.length - 1]).toEqual(zig[4]);
    const mid = s.filter(p => p[0] > 5 && p[0] < 15).map(p => p[1]);
    expect(Math.max(...mid) - Math.min(...mid)).toBeLessThan(1.5); // the raw edge swings by 3
    for (const p of s) expect(p[1]).toBeGreaterThan(-0.5);
  });
});
