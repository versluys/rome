import { describe, expect, it } from 'vitest';
import { hex } from '../style/palettes';
import { inColors, part } from './livery';

const of = (kit: 0 | 1, h: string) => part(kit, ...hex(h));

describe('faction colors on the baked figures', () => {
  it('knows cloth and shields from skin, leather, wood and horses', () => {
    for (const c of ['#2650c8', '#3060dc', '#2850b8', '#2244a8', '#2c52bd', '#2349b8']) expect(of(0, c), c).toBe('lead');
    for (const c of ['#c62530', '#c22430', '#b81f2b', '#c8202a']) expect(of(0, c), c).toBe('trim');
    for (const c of ['#b98260', '#33241a', '#6b3f24', '#c9c5bd', '#6a4528', '#94704a', '#f1ebdc', '#e8e1cf', '#c48f42', '#8d9097']) expect(of(0, c), c).toBeNull();
    for (const c of ['#f2b63a', '#f0b43a', '#d99b2c', '#d9a035', '#f0b226']) expect(of(1, c), c).toBe('lead');
    for (const c of ['#1f5d37', '#2a6440', '#1c5230']) expect(of(1, c), c).toBe('trim');
    for (const c of ['#cf9a78', '#94512a', '#a8672f', '#6f655a', '#6a4528', '#b08a58', '#3a281e']) expect(of(1, c), c).toBeNull();
  });
  it('swaps lead and trim, keeps the shade, and leaves metal and the first owner alone', () => {
    const blue = hex('#2650c8'), mesh = Float32Array.from([...blue, 0.03, ...blue.map(v => v / 2), 0.03, ...hex('#c8202a'), 0.1, ...blue, 0.9, ...hex('#b98260'), 0.1]);
    expect(inColors(mesh, 0, 'valley')).toBe(mesh);
    const out = inColors(mesh, 0, 'basin'), at = (i: number) => [...out.slice(i * 4, i * 4 + 3)];
    hex('#24242a').forEach((v, j) => { expect(at(0)[j]).toBeCloseTo(v, 5); expect(at(1)[j]).toBeCloseTo(v / 2, 5); });
    hex('#2aa39a').forEach((v, j) => expect(at(2)[j]).toBeCloseTo(v, 5));
    expect(out.slice(12)).toEqual(mesh.slice(12));
  });
});
