import { describe, expect, it } from 'vitest';
import { realWorld } from '../../../tests/campaign/world';
import { readLand } from '../../campaign/land';
import { exposed } from '../../campaign/weather';
import { hexAt, hexCenter } from './hexmath';
import { seaMask, stormHexes, swell } from './winter-sea';

const world = realWorld(), land = readLand(world), wild = stormHexes(world.movement, world.regions), R = world.grid.meta.radiusM, inPlay = new Set(world.grid.hexes.map(h => h.id));

describe('the winter sea', () => {
  it('is wild in exactly the hexes where the campaign has storms', () => {
    expect(wild.size).toBeGreaterThan(1000);
    for (const id of inPlay) expect([id, wild.has(id)]).toEqual([id, exposed(land, id)]);
  });
  it('is drawn wild where it is and calm in every harbor and bay', () => {
    const m = seaMask(wild, inPlay, R, () => false, () => 0, 2), at = (id: string): number => { const [q, r] = id.split(',').map(Number) as [number, number], [x, y] = hexCenter(q, r, R), i = Math.floor((x / 1000 - m.x) / m.cell), j = Math.floor((y / 1000 - m.z) / m.cell); return i < 0 || j < 0 || i >= m.w || j >= m.h ? -1 : m.data[4 * (j * m.w + i)]!; };
    for (const id of wild) expect(at(id)).toBeGreaterThan(200);
    // Not a corner of a safe hex is wild.
    for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) { const id = hexAt((m.x + (i + 0.5) * m.cell) * 1000, (m.z + (j + 0.5) * m.cell) * 1000, R).join(); if (inPlay.has(id) && !wild.has(id)) expect(m.data[4 * (j * m.w + i)]).toBe(0); }
  });
  it('has a swell that repeats without a seam', () => {
    const n = 64, d = swell(n), h = (i: number, j: number) => d[4 * (j * n + i)]!;
    let inside = 0, across = 0;
    for (let j = 0; j < n; j++) { for (let i = 1; i < n; i++) inside = Math.max(inside, Math.abs(h(i, j) - h(i - 1, j))); across = Math.max(across, Math.abs(h(0, j) - h(n - 1, j)), Math.abs(h(j, 0) - h(j, n - 1))); }
    expect(across).toBeLessThanOrEqual(inside * 1.2);
  });
});
