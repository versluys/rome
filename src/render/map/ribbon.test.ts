import { describe, expect, it } from 'vitest';
import { addRibbon, resample, type Ribbon } from './ribbon';

describe('strips on the relief', () => {
  it('cuts long pieces and keeps corners', () => {
    const l = resample([[0, 0], [10, 0], [10, 1]], 3);
    expect(l).toContainEqual([10, 0]);
    l.slice(1).forEach((p, i) => expect(Math.hypot(p[0] - l[i]![0], p[1] - l[i]![1])).toBeLessThanOrEqual(3.001));
  });
  it('puts row +1 on the left of travel and rests on the ground', () => {
    const out: Ribbon = { positions: [], colors: [], indices: [] };
    addRibbon(out, [[0, 0], [10, 0]], [{ at: 1, color: [1, 1, 1, 1] }, { at: -1, color: [0, 0, 0, 1] }], () => 2, (x, z) => x + z, 0.5);
    expect(out.positions.slice(0, 6)).toEqual([0, 2.5, 2, 0, -1.5, -2]); // travelling east, left is north (+z)
    expect(out.indices).toHaveLength(6);
  });
});
