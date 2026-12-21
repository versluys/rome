// Gate: the committed hex grids match the contract in src/shared/hexmap.ts.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { HEX_SIZES_MILES, type HexGridFile } from '../../src/shared/hexmap';

for (const miles of HEX_SIZES_MILES) {
  it(`data/hex/grid-${miles}mi.json follows rome-hex-grid/1`, () => {
    const f = JSON.parse(readFileSync(`data/hex/grid-${miles}mi.json`, 'utf8')) as HexGridFile;
    expect(f.meta.format).toBe('rome-hex-grid/1');
    expect(f.meta.hexMiles).toBe(miles);
    expect(f.hexes.length).toBe(f.meta.counts.hexes_in_file);
    const ids = new Set<string>();
    for (const h of f.hexes) {
      expect(h.id).toBe(`${h.q},${h.r}`);
      ids.add(h.id);
      for (const k of ['col', 'row', 'lat', 'lon', 'land', 'ocean', 'other'] as const) expect(typeof h[k]).toBe('number');
      expect(typeof h.coast).toBe('boolean');
      expect(Math.abs(h.land + h.ocean - 1)).toBeLessThan(0.001);
      for (const s of Object.keys(h.states)) expect(['CA', 'OR', 'WA', 'NV', 'ID']).toContain(s);
      if (h.regions !== undefined) {
        let sum = 0;
        for (const [k, v] of Object.entries(h.regions)) { expect(['VI']).toContain(k); expect(v).toBeGreaterThan(0); sum += v ?? 0; }
        expect(sum).toBeLessThanOrEqual(h.other + 0.001); // region land is part of other
      }
    }
    expect(ids.size).toBe(f.hexes.length);
  });
}

import type { HexTerrainFile, HeightmapMeta, HexGridFile as Grid } from '../../src/shared/hexmap';

const CLASSES = ['plains', 'hills', 'mountains', 'forest', 'scrub', 'marsh', 'lake'];

for (const miles of HEX_SIZES_MILES) {
  it(`data/hex/terrain-${miles}mi.json follows rome-hex-terrain/1 and matches its grid`, () => {
    const t = JSON.parse(readFileSync(`data/hex/terrain-${miles}mi.json`, 'utf8')) as HexTerrainFile;
    const g = JSON.parse(readFileSync(`data/hex/grid-${miles}mi.json`, 'utf8')) as Grid;
    expect(t.meta.format).toBe('rome-hex-terrain/1');
    expect(t.meta.hexMiles).toBe(miles);
    expect(t.hexes.map(h => h.id)).toEqual(g.hexes.map(h => h.id));
    t.hexes.forEach((h, i) => {
      for (const k of ['elevMean', 'elevMin', 'elevMax', 'elevSd', 'slopeMean'] as const) expect(typeof h[k]).toBe('number');
      expect(h.elevMin).toBeLessThanOrEqual(h.elevMax);
      if (h.override !== undefined) { expect(typeof h.override).toBe('string'); expect(typeof h.impassable).toBe('boolean'); }
      let sum = 0;
      for (const [c, v] of Object.entries(h.terrain)) { expect(CLASSES).toContain(c); sum += v ?? 0; }
      expect(Math.abs(sum - (g.hexes[i]?.land ?? -1))).toBeLessThan(0.02);
    });
  });
}

it('data/hex/heightmap.json follows rome-heightmap/1', () => {
  const m = JSON.parse(readFileSync('data/hex/heightmap.json', 'utf8')) as HeightmapMeta;
  expect(m.format).toBe('rome-heightmap/1');
  expect(m.file).toBe('heightmap.png');
  expect(m.boundsM).toHaveLength(4);
  expect(m.width * m.cellM).toBeCloseTo(m.boundsM[2] - m.boundsM[0], 0);
  expect(m.height * m.cellM).toBeCloseTo(m.boundsM[3] - m.boundsM[1], 0);
  const g = JSON.parse(readFileSync('data/hex/grid-15mi.json', 'utf8')) as Grid;
  // #179: Vancouver Island south of 49 N is in every grid as region VI.
  expect(g.hexes.some(h => (h.regions?.VI ?? 0) > 0.5)).toBe(true);
  expect(m.projection).toBe(g.meta.projection);
});

import type { LakesFile } from '../../src/shared/hexmap';

it('data/hex/lakes.json follows rome-lakes/1', () => {
  const f = JSON.parse(readFileSync('data/hex/lakes.json', 'utf8')) as LakesFile;
  expect(f.meta.format).toBe('rome-lakes/1');
  const g = JSON.parse(readFileSync('data/hex/grid-15mi.json', 'utf8')) as HexGridFile;
  expect(f.meta.projection).toBe(g.meta.projection);
  const ids = new Set<string>();
  for (const l of f.lakes) {
    ids.add(l.id);
    expect(['modern', 'historic']).toContain(l.kind);
    expect(l.polygons.length).toBeGreaterThan(0);
    for (const poly of l.polygons) for (const ring of poly) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
    }
    if (l.kind === 'historic') expect(l.source.length).toBeGreaterThan(0);
  }
  expect(ids.size).toBe(f.lakes.length);
  for (const w of ['Tulare', 'Owens']) expect(f.lakes.some(l => l.kind === 'historic' && (l.name ?? '').startsWith(w))).toBe(true);
});
