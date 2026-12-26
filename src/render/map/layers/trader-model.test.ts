// The trade ship (#316): light enough for the map, smaller than any warship, and nothing on it that makes it one.
import { describe, expect, it } from 'vitest';
import { SHIP_SIZE } from '../army/stage';
import { PACKS } from './caravan-model';
import { LONG, TRADER } from './ship-size';
import { pileShape, TRADER_LONG, TRADER_TRIS, traderParts, traderPose, traderTris, type TraderLevel, type Trading } from './trader-model';
import { braceFor, leaveFoam, lengthOf, MARKS, trader } from './trader-motion';

const LEVELS: readonly TraderLevel[] = [0, 1, 2];
const points = (pos: readonly number[]): [number, number, number][] => Array.from({ length: pos.length / 3 }, (_, i) => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!]);

describe('the trade ship', () => {
  it('is light at every distance, whatever it carries', () => {
    for (const l of LEVELS) for (const p of PACKS) expect(traderTris(l, p)).toBeLessThanOrEqual(TRADER_TRIS[l]);
    expect(TRADER_TRIS[2]).toBeLessThanOrEqual(650);
  });
  it('is sound: no number is missing and every triangle has its corners', () => {
    for (const l of LEVELS) {
      for (const g of Object.values(traderParts(l))) { expect([...g.pos, ...g.nrm, ...g.col].every(Number.isFinite)).toBe(true); expect(Math.max(...g.idx)).toBeLessThan(g.verts); }
      for (const p of PACKS) { const s = pileShape(p, l); expect([...s.positions, ...s.normals, ...s.colors].every(Number.isFinite)).toBe(true); expect(Math.max(...s.indices)).toBeLessThan(s.positions.length / 3); }
    }
  });
  it('is broad, floats, and has nothing in the water before its bow', () => {
    for (const l of LEVELS) {
      const hull = points(traderParts(l).hull.pos), long = Math.max(...hull.map(p => p[2])) - Math.min(...hull.map(p => p[2])), wide = 2 * Math.max(...hull.filter(p => p[2] > -5).map(p => p[0]));
      expect(long).toBeGreaterThan(TRADER_LONG - 1); expect(long).toBeLessThan(TRADER_LONG + 1);
      expect(long / wide).toBeLessThan(3.2); // a warship is five times as long as broad, or more
      expect(Math.min(...hull.map(p => p[1]))).toBeGreaterThan(-1); // what is under water is drawn over the map, so there is little of it
      const top = Math.max(...hull.filter(p => p[2] > 4).map(p => p[2]));
      for (const [, y, z] of hull) if (z > top - 0.6) expect(y).toBeGreaterThan(1); // the foremost of it is high up: no ram
    }
  });
  it('is clearly smaller than the least of the warships', () => { expect(TRADER).toBeLessThan(0.75 * Math.min(...Object.values(LONG)) * SHIP_SIZE); });
  it('keeps the metal clear of its sides', () => {
    for (const p of PACKS) for (const [x, y] of points(pileShape(p, 0).positions)) { expect(Math.abs(x)).toBeLessThan(2.2); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThan(2.3); }
  });
});

describe('how it sails', () => {
  const at = (more: Partial<Trading> = {}): Trading => ({ x: 10, y: 0, z: 20, heading: 0, scale: 1, clock: 0, way: 1, brace: 0, heel: 0, sink: 0, ...more });
  const pose = (t: Trading): Float32Array => { const h = new Float32Array(16), s = new Float32Array(16); traderPose(t, h, 0, s, 0); return h; };
  it('points its bow where it goes, and lies nearly flat', () => {
    const east = pose(at({ heading: Math.PI / 2 }));
    expect(east[8]).toBeGreaterThan(0.95); expect(Math.abs(east[10]!)).toBeLessThan(0.1);
    for (let c = 0; c < 20; c++) expect(pose(at({ clock: c }))[5]).toBeGreaterThan(0.97);
  });
  it('turns its yard so that the sail is seen from the south, and no farther than a yard goes', () => {
    for (let a = 0; a < 6.3; a += 0.1) { const b = braceFor(a, 0), normal = Math.abs(Math.cos(a + b)); expect(Math.abs(b)).toBeLessThanOrEqual(0.8); expect(normal).toBeGreaterThan(0.65); }
  });
  it('leaves foam only where it has been, and none for long', () => {
    const b = trader(), long = lengthOf(10);
    b.way = 1; b.face = Math.PI / 2;
    for (let i = 0; i < 100; i++) { b.x += long * 0.1; leaveFoam(b, long, 0.02); }
    expect(b.marks).toBe(MARKS);
    for (let i = 0; i < b.marks; i++) expect(b.foam[i * 3]).toBeLessThan(b.x);
    b.x += long * 500; leaveFoam(b, long, 0.02);
    expect(b.marks).toBeLessThanOrEqual(2); // it was put somewhere else: no line across the sea
    b.way = 0;
    for (let i = 0; i < 100; i++) leaveFoam(b, long, 0.02);
    expect(b.marks).toBe(0);
  });
});
