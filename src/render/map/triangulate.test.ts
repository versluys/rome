// The lake triangulation covers every committed lake shoreline: triangle area matches ring area.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LakesFile } from '../../shared/hexmap';
import { crossings, inRings, signedArea2, triangulate, type Pt } from './triangulate';

const MIN_HOLE = 1e6;
const lakes = JSON.parse(readFileSync('data/hex/lakes.json', 'utf8')) as LakesFile;

describe('lake triangulation', () => {
  it('splits a square with a square hole', () => {
    const outer: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]], hole: Pt[] = [[3, 3], [3, 6], [6, 6], [6, 3]];
    const { points, indices } = triangulate([outer, hole]);
    let a = 0;
    for (let i = 0; i < indices.length; i += 3) a += signedArea2([points[indices[i]!]!, points[indices[i + 1]!]!, points[indices[i + 2]!]!]);
    expect(a / 2).toBeCloseTo(91, 6);
  });
  for (const lake of lakes.lakes) {
    it(`covers ${lake.id}`, () => {
      for (const poly of lake.polygons) {
        const kept = poly.slice(1).filter(h => Math.abs(signedArea2(h)) / 2 >= MIN_HOLE);
        const want = Math.abs(signedArea2(poly[0]!)) - kept.reduce((s, h) => s + Math.abs(signedArea2(h)), 0);
        const { points, indices } = triangulate(poly, MIN_HOLE);
        let got = 0;
        for (let i = 0; i < indices.length; i += 3) {
          const t = signedArea2([points[indices[i]!]!, points[indices[i + 1]!]!, points[indices[i + 2]!]!]);
          expect(t).toBeGreaterThan(0);
          got += t;
        }
        expect(Math.abs(got - want) / want).toBeLessThan(0.002);
      }
    });
  }
});

describe('a whole row of points at once', () => {
  it('says the same of every point as asking for each, on every lake', () => {
    let inside = 0;
    for (const lake of lakes.lakes) for (const poly of lake.polygons as Pt[][][]) {
      const xs = poly[0]!.map(p => p[0]), ys = poly[0]!.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      for (let j = -1; j <= 12; j++) {
        const y = j === 3 ? poly[0]![0]![1] : y0 + (h * j) / 11, cuts = crossings(y, poly); // one row goes through a corner
        for (let i = -1; i <= 24; i++) { const x = x0 + (w * i) / 23, is = cuts.filter(c => c > x).length % 2 === 1; if (is) inside++; if (is !== inRings(x, y, poly)) throw new Error(`${lake.id} at ${x}, ${y}`); }
      }
    }
    expect(inside).toBeGreaterThan(500);
  });
});
