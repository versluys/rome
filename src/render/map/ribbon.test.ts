import { describe, expect, it } from 'vitest';
import type { HeightmapMeta } from '../../shared/hexmap';
import { Heightfield } from './heightfield';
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

describe('phone heightmap', () => {
  it('averages land blocks, keeps all-sea blocks as sea and holds the north-west corner', () => {
    const meta = { cellM: 500, width: 4, height: 2, boundsM: [0, 0, 2000, 1000], offsetM: 1000, elevMaxM: 20, elevMinM: 0 } as unknown as HeightmapMeta;
    const s = Heightfield.shrink(meta, { width: 4, height: 2, bitDepth: 16, data: new Uint16Array([1010, 1020, 0, 0, 1010, 0, 0, 0]) }, 2);
    expect([...s.img.data]).toEqual([1013, 0]);
    expect(s.meta).toMatchObject({ cellM: 1000, width: 2, height: 1, boundsM: [0, 0, 2000, 1000] });
  });
});
