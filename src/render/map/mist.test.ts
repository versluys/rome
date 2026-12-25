import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeightmapMeta, HexGridFile } from '../../shared/hexmap';
import { hexCenter, hexCorners } from './hexmath';
import { MIST, Mist } from './mist';

const grid = JSON.parse(readFileSync('data/hex/grid-10mi.json', 'utf8')) as HexGridFile, R = grid.meta.radiusM;
const [w, s, e, n] = (JSON.parse(readFileSync('data/hex/heightmap.json', 'utf8')) as HeightmapMeta).boundsM.map(x => x / 1000) as [number, number, number, number];
const mist = new Mist(new Set(grid.hexes.map(h => h.id)), R, { minX: w, maxX: e, minZ: s, maxZ: n }, () => true);

describe('the mist at the edge of the map', () => {
  it('lies on no hex of the grid, not even on its corners', () => {
    for (const h of grid.hexes) {
      const [x, y] = hexCenter(h.q, h.r, R);
      for (const [px, py] of [[x, y] as const, ...hexCorners(x, y, R)]) expect(mist.at(px / 1000, py / 1000)).toBe(0);
    }
  });
  it('hides every edge of the ground: nothing is left to be seen there', () => {
    const { minX, maxX, minZ, maxZ } = mist.rect;
    for (let k = 0; k <= 200; k++) {
      const x = minX + ((maxX - minX) * k) / 200, z = minZ + ((maxZ - minZ) * k) / 200;
      for (const p of [[x, minZ], [x, maxZ], [minX, z], [maxX, z]] as const) expect(mist.at(...p)).toBe(1);
      // Past the edge of the plane is the sky, so there it has the color of the sky.
      const px = { width: 1, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255]) };
      mist.paint(px, minX + 12, z, 0.5);
      if (z > minZ + 10 && z < maxZ - 10) px.data.slice(0, 3).forEach((v, i) => expect(Math.abs(v - MIST[i]!)).toBeLessThan(3));
    }
  });
  it('leaves a picture alone that lies wholly in play', () => {
    const data = new Uint8ClampedArray(64 * 64 * 4).fill(77);
    mist.paint({ width: 64, height: 64, data }, -118, 0, 1);
    expect(data.every(v => v === 77)).toBe(true);
  });
});
