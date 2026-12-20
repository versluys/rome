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
    }
    expect(ids.size).toBe(f.hexes.length);
  });
}
