// Setting up the army (#124): the drag math, how a group keeps its shape at the edge of the zone, and the drawn line.
import { describe, expect, it } from 'vitest';
import type { UnitView } from '../sim-view';
import { layoutLine } from './formation-drag';
import { blockAt, lineInside, outlineOf, seatLine, seatShift, shiftInside, strays, touches, within, type PlaceAt, type Spot } from './placing';

const zone = { x1: -100, z1: -150, x2: 100, z2: -40 };
const inZone = (o: typeof zone, x: number, z: number): boolean => x >= o.x1 && x <= o.x2 && z >= o.z1 && z <= o.z2;
const us: Spot[] = [{ id: 0, x: -30, z: -90 }, { id: 1, x: 0, z: -90 }, { id: 2, x: 30, z: -100 }];
const free: PlaceAt = (_, x, z) => ({ x, z });
/** A sim that keeps each unit its own distance from the edge, as it does for blocks of different widths. */
const kept = (margin: readonly number[]): PlaceAt => (id, x, z) => { const m = margin[id]!; return { x: Math.max(zone.x1 + m, Math.min(zone.x2 - m, x)), z: Math.max(zone.z1 + m, Math.min(zone.z2 - m, z)) }; };
/** Where each unit stands from the first one: the shape of the group. */
const shape = (ps: readonly { x: number; z: number }[]): number[][] => ps.map(p => [Math.round((p.x - ps[0]!.x) * 10) / 10, Math.round((p.z - ps[0]!.z) * 10) / 10]);

describe('moving units together', () => {
  it('goes the whole way inside the zone', () => {
    expect(seatShift(us, 20, 30, zone, free)).toEqual([{ id: 0, x: -10, z: -60 }, { id: 1, x: 20, z: -60 }, { id: 2, x: 50, z: -70 }]);
  });
  it('stops at the edge as one group, and slides along it', () => {
    expect(shiftInside(us, 500, 10, zone)).toEqual([70, 10]);
    expect(shiftInside(us, -500, 500, zone)).toEqual([-70, 50]);
    const out = seatShift(us, 500, 10, zone, free);
    expect(shape(out)).toEqual(shape(us)); expect(out[2]!.x).toBe(100);
  });
  it('keeps its shape when the sim holds a wide unit farther from the edge than the others', () => {
    for (const [dx, dz] of [[500, 0], [-500, 0], [0, 500], [0, -500], [500, 500], [-500, -500]] as const) {
      const out = seatShift(us, dx, dz, zone, kept([4, 20, 9]));
      expect(shape(out), `${dx}, ${dz}`).toEqual(shape(us));
      for (const p of out) expect(inZone(zone, p.x, p.z)).toBe(true);
    }
  });
  it('lets only the unit on closed ground step aside', () => {
    const rock: PlaceAt = (_, x, z) => (Math.abs(x) < 5 && Math.abs(z + 90) < 5 ? { x: 6, z } : { x, z });
    expect(seatShift(us.map(u => ({ ...u, x: u.x - 1 })), 1, 0, zone, rock).map(p => p.x)).toEqual([-30, 6, 30]);
  });
  it('leaves a unit where it is when the sim has no place for it, and a single unit takes the place it is given', () => {
    expect(seatShift([us[0]!], 10, 0, zone, () => null)).toEqual([us[0]]);
    expect(seatShift([us[0]!], 500, 0, zone, kept([12]))).toEqual([{ id: 0, x: 88, z: -90 }]);
    expect(seatShift([], 5, 5, zone, free)).toEqual([]);
  });
});

describe('the drawn line', () => {
  it('counts as far as the zone goes, along the same way', () => {
    expect(lineInside(-50, -60, 50, -60, zone)).toEqual([-50, -60, 50, -60]);
    expect(lineInside(0, -60, 300, -60, zone)).toEqual([0, -60, 100, -60]);
    const [ax, az, bx, bz] = lineInside(0, -80, 200, 20, zone);
    expect([ax, az]).toEqual([0, -80]); expect(bz).toBeCloseTo(-40); expect((bz - az) / (bx - ax)).toBeCloseTo(0.5);
  });
  it('drawn wholly outside, lies along the nearest edge', () => {
    expect(lineInside(-50, 30, 50, 60, zone)).toEqual([-50, -40, 50, -40]);
  });
  it('keeps front, width and facing, and takes the sim\'s places', () => {
    const ps = layoutLine(us.map(u => ({ id: u.id, n: 80, sp: 1, rk: 1.2, mx: u.x, mz: u.z })), -60, -42, 60, -42, 0), out = seatLine(ps, kept([10, 10, 10]));
    expect(out.map(p => [p.files, p.face, p.width])).toEqual(ps.map(p => [p.files, p.face, p.width]));
    expect(out.every(p => p.z <= -50)).toBe(true);
    expect(seatLine(ps, id => (id === 1 ? null : { x: 0, z: -90 })).map(p => p.id)).toEqual([0, 2]);
  });
});

describe('the ground he may use', () => {
  it('is the whole rectangle in the open, and when the wall is somewhere else', () => {
    const all = [[-100, -150], [100, -150], [100, -40], [-100, -40]], home = { x: 0, z: -100 };
    expect(outlineOf(zone, [], home)).toEqual(all); expect(outlineOf(zone, [{ x1: -200, z1: 60, x2: 200, z2: 60 }, { x1: 200, z1: 60, x2: 260, z2: 120 }], home)).toEqual(all);
    for (const [x, z, on] of [[0, -100, true], [100, -40, true], [99, -149, true], [101, -100, false], [0, -39, false], [0, -151, false]] as const) expect(within(outlineOf(zone, [], home), x, z), `${x}, ${z}`).toBe(on);
  });
  it('ends at a wall that cuts a corner off, whichever way the wall was drawn', () => {
    for (const w of [{ x1: 60, z1: -30, x2: 110, z2: -80 }, { x1: 110, z1: -80, x2: 60, z2: -30 }]) {
      const o = outlineOf(zone, [w], { x: 0, z: -100 });
      expect(o).toHaveLength(5); expect(within(o, 95, -45)).toBe(false); expect(within(o, 80, -60)).toBe(true); expect(within(o, -95, -45)).toBe(true);
    }
  });
});

it('a line leads only to units that land far from where he points, inside the zone', () => {
  const may = outlineOf(zone, [], { x: 0, z: -100 }), at = [{ id: 1, x: 0, z: -100 }, { id: 2, x: 30, z: -100 }, { id: 3, x: 90, z: -100 }];
  const got = [{ id: 1, x: 22, z: -100 }, { id: 2, x: 50, z: -130 }, { id: 3, x: 90, z: -100 }];
  expect(strays(at, got, 20, 0, may)).toEqual([[{ id: 2, x: 50, z: -100 }, got[1]]]);
});

it('the ghost has the ground a unit covers as it stands', () => {
  const u = { id: 4, n: 80, form: 'normal', loose: false, curFiles: 20, files: 16, a: 0.5, T: { sp: 1, rk: 1.5 } } as unknown as UnitView;
  expect(blockAt(u, 3, 4)).toEqual({ id: 4, x: 3, z: 4, face: 0.5, files: 20, width: 20, depth: 6 });
  expect(blockAt({ ...u, loose: true } as UnitView, 3, 4).width).toBe(35);
});

it('a finger picks a unit up by any of its men, give or take a fingertip', () => {
  const men = [[100, 100], null, [140, 100]] as const;
  expect(touches(men, 155, 110, 22)).toBe(true); expect(touches(men, 170, 100, 22)).toBe(false); expect(touches([], 0, 0, 22)).toBe(false);
});
