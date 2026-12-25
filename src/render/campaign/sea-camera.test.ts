// The camera of the sea film (#319), against the same sums the real camera does.
import { describe, expect, it } from 'vitest';
import { fly, frame, type Free, type Lens, type Point, type Shot } from './sea-camera';

const TILT = (65 * Math.PI) / 180;
/** Where a point is in the window: the camera of map/camera.ts, worked out the long way. */
const seen = ([x, z, y]: Point, s: Shot, l: Lens): { x: number; y: number } => {
  const a = l.tilt(s.dist), eye = [s.x, s.dist * Math.cos(a), s.z - s.dist * Math.sin(a)] as const, d = [x - eye[0], y - eye[1], z - eye[2]] as const;
  const deep = -d[1] * Math.cos(a) + d[2] * Math.sin(a), up = d[1] * Math.sin(a) + d[2] * Math.cos(a), k = l.h / 2 / Math.tan(l.fov / 2) / deep;
  return { x: l.w / 2 + d[0] * k, y: l.h / 2 - up * k };
};
const fleet = (n: number, wide: number, deep: number): Point[] => Array.from({ length: n }, (_, i) => [100 + wide * Math.sin(i * 2.1), -40 + deep * Math.cos(i * 1.3), (i % 3) * 2] as const);

describe('the shot', () => {
  it('has every ship in the free part of the window, and one of them near its edge', () => {
    for (const [w, h, free] of [[844, 390, [12, 12, 832, 300]], [1440, 900, [20, 20, 1420, 760]]] as [number, number, Free][]) for (const n of [2, 5, 24]) {
      const lens: Lens = { w, h, fov: 0.75, tilt: () => TILT }, points = fleet(n, 40, 18), p = points.map(x => seen(x, frame(points, lens, free, 10, 2000), lens));
      const l = Math.min(...p.map(q => q.x)) - free[0], t = Math.min(...p.map(q => q.y)) - free[1], r = free[2] - Math.max(...p.map(q => q.x)), b = free[3] - Math.max(...p.map(q => q.y));
      for (const gap of [l, t, r, b]) expect(gap).toBeGreaterThan(-0.5);
      expect(Math.min(l + r, t + b)).toBeLessThan(5);
    }
  });
  it('comes no nearer than it may, with a single ship in the middle', () => {
    const lens: Lens = { w: 800, h: 400, fov: 0.75, tilt: () => TILT }, s = frame([[5, 5, 0]], lens, [100, 50, 700, 350], 30, 900), q = seen([5, 5, 0], s, lens);
    expect(s.dist).toBe(30); expect(q.x).toBeCloseTo(400, 3); expect(Math.abs(q.y - 200)).toBeLessThan(8);
  });
});
describe('the way from shot to shot', () => {
  const keys = [{ t: 0, shot: { x: 0, z: 0, dist: 100 } }, { t: 2, shot: { x: 10, z: 4, dist: 60 } }, { t: 5, shot: { x: 12, z: 4, dist: 55 } }, { t: 9, shot: { x: -8, z: 2, dist: 30 } }];
  it('goes through all of them, without a jump, and never past one', () => {
    for (const k of keys) { const s = fly(keys, k.t); expect(s.x).toBeCloseTo(k.shot.x, 6); expect(s.dist).toBeCloseTo(k.shot.dist, 6); }
    let was = fly(keys, -1);
    for (let t = 0; t < 10; t += 0.05) { const s = fly(keys, t); expect(Math.abs(s.x - was.x)).toBeLessThan(0.6); expect(s.dist).toBeLessThanOrEqual(was.dist + 1e-9); expect(s.x).toBeLessThanOrEqual(12.001); was = s; }
  });
});
