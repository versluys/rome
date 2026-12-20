// The map view's projection and hex math agree with the pipeline's committed grid files.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HexGridFile } from '../../shared/hexmap';
import { albers, parseProj } from './projection';
import { hexAt, hexCenter } from './hexmath';
import { decodeTopo } from './topo';

const grid = (mi: number) => JSON.parse(readFileSync(`data/hex/grid-${mi}mi.json`, 'utf8')) as HexGridFile;

describe('campaign map geometry', () => {
  for (const mi of [15, 20, 30, 40]) {
    it(`projects every ${mi}-mile hex centre onto its axial position`, () => {
      const g = grid(mi);
      const project = albers(parseProj(g.meta.projection));
      let worst = 0;
      for (const h of g.hexes) {
        const [x, y] = project(h.lon, h.lat);
        const [cx, cy] = hexCenter(h.q, h.r, g.meta.radiusM);
        worst = Math.max(worst, Math.hypot(x - cx, y - cy));
        expect(hexAt(x, y, g.meta.radiusM)).toEqual([h.q, h.r]);
      }
      // lat/lon are rounded to 4 decimals (about 11 m), so allow a little more than that.
      expect(worst).toBeLessThan(15);
    });
  }

  it('decodes the five states from us-atlas', () => {
    const topo = JSON.parse(readFileSync('node_modules/us-atlas/states-10m.json', 'utf8'));
    const states = decodeTopo(topo, 'states');
    const ca = states.find(s => s.id === '06');
    expect(ca?.name).toBe('California');
    // California's bounding box, roughly 114.1W to 124.5W and 32.5N to 42N.
    const pts = ca!.polygons.flat(2);
    const lons = pts.map(p => p[0]), lats = pts.map(p => p[1]);
    expect(Math.min(...lons)).toBeCloseTo(-124.4, 0);
    expect(Math.max(...lats)).toBeCloseTo(42, 0);
  });
});
