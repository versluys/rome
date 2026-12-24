// The wall of a city as it is drawn (#301): the gates are where the sim lets men through, nothing stands in them,
// and every stone faces outward and stands on the ground.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { describe, expect, it } from 'vitest';
import { battleWalls } from '../../campaign/battles';
import type { Wall } from '../../shared/battle';
import type { CampaignState } from '../../shared/campaign';
import { SIM } from '../../sim';
import { drawnGround, grassAt } from './terrain';
import { gatesOf, housesOf, houseStones, nearest, noStones, planWalls, roadStones, wallStones, within, type Stones } from './wall-shape';

const wall = (x1: number, z1: number, x2: number, z2: number): Wall => ({ x1, z1, x2, z2 });
const CITY = battleWalls({ battle: { place: 'capital:x' } } as unknown as CampaignState), HALF = SIM.HALF, INSIDE = [0, 120] as const;
const hills = (x: number, z: number): number => 4 * Math.sin(x * 0.03) * Math.cos(z * 0.025);
const corners = (s: Stones): [number, number, number][] => Array.from({ length: s.positions.length / 3 }, (_, i) => [s.positions[3 * i]!, s.positions[3 * i + 1]!, s.positions[3 * i + 2]!]);

describe('finding the gates', () => {
  it('finds the one gate of a city, and the same gates as the sim', () => {
    const [gate, ...more] = gatesOf(CITY, HALF);
    expect(more).toEqual([]);
    expect(gate).toMatchObject({ x: 0, z: 66, width: 30 });
    const other = [wall(-HALF, 0, -60, 0), wall(-40, 0, 20, 0), wall(45, 5, HALF, 5)];
    for (const walls of [CITY, other]) {
      const nav = SIM.init({ seed: 1, walls }).nav as { gates: { x: number; z: number; width: number }[] }, at = (g: { x: number; z: number; width: number }) => [g.x, g.z, g.width].map(v => Math.round(v * 100) / 100).join();
      expect(gatesOf(walls, HALF).map(at).sort()).toEqual(nav.gates.map(at).sort());
    }
    expect(gatesOf(other, HALF)).toHaveLength(2);
  });
  it('takes no gap for a gate that is closed or far too wide', () => {
    expect(gatesOf([wall(-HALF, 0, -2, 0), wall(0, 0, HALF, 0)], HALF)).toEqual([]);
    expect(gatesOf([wall(-HALF, 0, -60, 0), wall(60, 0, HALF, 0)], HALF)).toEqual([]);
    expect(gatesOf([], HALF)).toEqual([]);
  });
});

describe('the wall', () => {
  const plan = planWalls(CITY, HALF), stones = wallStones(plan, hills, INSIDE);
  it('has two towers beside the gate, one at each corner, and closes behind the field', () => {
    expect(plan.towers.filter(t => t.gate).map(t => [Math.round(t.x * 10) / 10, t.z])).toEqual(expect.arrayContaining([[17.8, 66], [-17.8, 66]]));
    expect(plan.towers.filter(t => t.gate)).toHaveLength(2);
    expect(plan.towers.filter(t => !t.gate)).toHaveLength(6);
    expect(plan.pieces).toHaveLength(CITY.length + 3);
    expect(within(plan.town!, 0, 120)).toBe(true); expect(within(plan.town!, 0, 40)).toBe(false); expect(within(plan.town!, 190, 80)).toBe(false); expect(within(plan.town!, 0, 380)).toBe(true);
    expect(planWalls([wall(-HALF, 0, -15, 0), wall(15, 0, HALF, 0)], HALF).town).toBeNull();
  });
  it('leaves the gap open, and is nowhere thicker at the height of a man than men keep from it', () => {
    let low = 0;
    for (const [x, y, z] of corners(stones)) {
      if (Math.abs(z - 66) < 8 && y < hills(x, z) + 5) { expect(Math.abs(x)).toBeGreaterThanOrEqual(15 - 1e-6); if (Math.abs(x) < 120) { expect(Math.abs(z - 66)).toBeLessThanOrEqual(1.5 + 1e-6); low++; } }
      expect(y - hills(x, z)).toBeLessThan(10);
    }
    expect(low).toBeGreaterThan(100);
  });
  it('stands on the ground, however it rises', () => {
    for (let i = 0; i <= 100; i++) {
      const x = 15 + 1.15 * i, near = corners(stones).filter(c => Math.abs(c[0] - x) < 4 && Math.abs(c[2] - 66) < 2).map(c => c[1]);
      expect(Math.min(...near)).toBeLessThan(hills(x, 66) - 0.5); expect(Math.max(...near)).toBeGreaterThan(hills(x, 66) + 5);
    }
  });
  it('is cheap: one mesh of far fewer corners than one unit of soldiers', () => {
    expect(stones.positions.length / 3).toBeLessThan(40000);
  });
});

it('houses stand clear of the wall, the road, the gate and the units', () => {
  const plan = planWalls(CITY, HALF), units = [-100, -40, 20, 80].flatMap(x => [80, 106, 132].map(z => ({ x, z }))), houses = housesOf(plan, units, HALF);
  expect(houses.length).toBeGreaterThan(40);
  for (const h of houses) {
    expect(nearest(plan.pieces, h.x, h.z)).toBeGreaterThan(h.long + 2); expect(within(plan.town!, h.x, h.z)).toBe(true); expect(Math.abs(h.x)).toBeGreaterThan(h.long + 5);
    if (h.z < HALF) { expect(Math.hypot(h.x, h.z - 66)).toBeGreaterThan(120); expect(Math.min(...units.map(u => Math.hypot(u.x - h.x, u.z - h.z)))).toBeGreaterThan(20); }
  }
  expect(housesOf(planWalls([wall(-HALF, 0, HALF, 0)], HALF), units, HALF)).toEqual([]);
});

it('every face looks outward by its normal and by its corners, the way Babylon counts them', () => {
  const plan = planWalls(CITY, HALF), ground = drawnGround(hills), grass = (x: number, z: number) => grassAt(x, z, 0);
  for (const s of [wallStones(plan, hills, INSIDE), houseStones(housesOf(plan, [], HALF), hills), roadStones(plan, ground, grass, INSIDE), roadStones(plan, ground, grass, [0, 0])]) {
    const n: number[] = [];
    VertexData.ComputeNormals(s.positions, s.indices, n);
    expect(n).toHaveLength(s.normals.length);
    let wrong = 0;
    for (let i = 0; i < n.length; i += 3) if (n[i]! * s.normals[i]! + n[i + 1]! * s.normals[i + 1]! + n[i + 2]! * s.normals[i + 2]! < 0.9) wrong++;
    expect(wrong).toBe(0);
  }
  const road = roadStones(plan, ground, grass, INSIDE, noStones());
  for (let i = 1; i < road.normals.length; i += 3) expect(road.normals[i]!).toBeGreaterThan(0.5);
  for (const [x, y, z] of corners(road)) expect(y).toBeGreaterThan(hills(x, z));
});
