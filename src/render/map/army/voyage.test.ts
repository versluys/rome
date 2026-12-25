// The line a fleet sails (#316), on the real map.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HexGridFile, RiverHexesFile } from '../../../shared/hexmap';
import { hexAt } from '../hexmath';
import { RoadNet, type Pt } from './route';
import { stopAt, WaterNet } from './voyage';

const json = <T>(f: string) => JSON.parse(readFileSync(new URL(`../../../../data/hex/${f}`, import.meta.url), 'utf8')) as T;
const grid = json<HexGridFile>('grid-10mi.json'), rivers = json<RiverHexesFile>('rivers-10mi.json').navigable!, net = new RoadNet([], grid.meta.radiusM), sea = new Map(grid.hexes.map(h => [h.id, h.land]));
const hexOf = (x: number, z: number): string => hexAt(x * 1000, z * 1000, grid.meta.radiusM).join();
const water = new WaterNet({ centre: h => net.centre(h), wet: (x, z) => (sea.get(hexOf(x, z)) ?? 0) < 0.5, quay: h => (h === '-28,29' ? [-384, -235] : undefined), hexOf, rivers });
const far = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe('the line a fleet sails', () => {
  const ways = [['-33,31', '-34,31', '-35,31', '-35,30', '-35,29', '-36,29'], ...rivers.slice(0, 4).map(r => [...r.hexes].slice(0, 12))];
  it('stops in every hex in order, and never jumps', () => {
    for (const hexes of ways) {
      const r = water.route(hexes, water.stand(hexes[0]!));
      expect(r.marks).toHaveLength(hexes.length);
      r.marks.forEach((m, i) => { if (i) expect(m).toBeGreaterThanOrEqual(r.marks[i - 1]!); });
      for (let i = 1; i < r.pts.length; i++) expect(far(r.pts[i]!, r.pts[i - 1]!)).toBeLessThan(1.6);
      hexes.forEach((h, i) => expect(far(stopAt(r, i), net.centre(h)), h).toBeLessThan(16));
    }
  });
  it('ends where the fleet will lie, so that nothing moves when it is over', () => { for (const h of ways) expect(far(stopAt(water.route(h, water.stand(h[0]!)), h.length - 1), water.stand(h.at(-1)!))).toBeLessThan(0.01); });
  it('lies off the jetty in a harbor', () => expect(water.stand('-28,29')).toEqual([-384, -235]));
});
