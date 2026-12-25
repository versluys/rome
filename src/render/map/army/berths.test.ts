// Ships beside each other lie on the water, both of them (#319).
import { describe, expect, it } from 'vitest';
import { berths, type Ship } from './berths';
import type { Pt } from './route';

const ship = (x: number, z: number): Ship => ({ at: [x, z], facing: Math.PI * 0.62 }), ROOM = 30, HALF = 14;
const onHull = (p: Pt, wet: (x: number, z: number) => boolean, share: number): boolean => [-share, 0, share].every(u => wet(p[0] + Math.sin(Math.PI * 0.62) * u * HALF, p[1] + Math.cos(Math.PI * 0.62) * u * HALF));
const apart = (all: readonly Pt[]): number => Math.min(...all.flatMap((a, i) => all.slice(i + 1).map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));

describe('ships that lie together', () => {
  it('lie side by side about their place on the open sea', () => {
    const [a, b] = berths([ship(0, 0), ship(0, 0)], ROOM, HALF, () => true) as [Pt, Pt];
    expect(b[0] - a[0]).toBeCloseTo(ROOM); expect(a[0] + b[0]).toBeCloseTo(0); expect(a[1]).toBeCloseTo(b[1]);
  });
  it('off a coast both are on the water, in a harbor on any side of the sea', () => {
    for (const [name, wet] of [['land in the east', (x: number) => x < 6], ['land in the north', (_: number, z: number) => z < 4], ['a slanted coast', (x: number, z: number) => x + z < 5], ['land in the west', (x: number) => x > -4]] as [string, (x: number, z: number) => boolean][]) for (const n of [2, 3]) {
      const all = berths(Array.from({ length: n }, () => ship(0, 0)), ROOM, HALF, wet);
      for (const p of all) expect(onHull(p, wet, 0.8), name).toBe(true);
      expect(apart(all), name).toBeGreaterThan(ROOM * 0.6);
    }
  });
  it('in a bay too small for them keep their middles on the water before anything else', () => {
    const wet = (x: number, z: number): boolean => Math.hypot(x, z) < 26, all = berths([ship(0, 0), ship(0, 0)], ROOM, HALF, wet);
    for (const p of all) expect(wet(...p)).toBe(true);
  });
  it('a fleet beside them that has room is hardly moved', () => { const all = berths([ship(0, 0), ship(60, 0)], ROOM, HALF, () => true); expect(all[0]![0]).toBeCloseTo(0); expect(all[1]![0]).toBeCloseTo(60); });
});
