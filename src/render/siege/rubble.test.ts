// What breaks (#373): the same at every look, whole before it breaks, and on the ground after it.
import { describe, expect, it } from 'vitest';
import { SIM } from '../../sim';
import { gapsIn, planWalls, runStones, wallStones } from '../scene/wall-shape';
import { GATE, swingAt, timbers, BACK, FORTH, STROKE, STRIKES_AT } from './props';
import { heapHeight, heapShape, spanOf, stonePose, stonesOf } from './rubble';
import { CITY_WALLS } from './setup';
import { airTime, loosePose, looseDone, put, toppled, turnAbout } from './tumble';

const H = (x: number, z: number): number => Math.sin(x / 40) + z / 200, IN = { x: 0, z: 150 }, HOLE = { x1: 45, z1: 66, x2: 59, z2: 66 }, S = spanOf(HOLE, IN), STONES = stonesOf(S, H);

describe('a piece of wall that falls', () => {
  it('looks out of the city', () => { expect(S).toMatchObject({ x: 52, z: 66, half: 7, nz: -1 }); expect(spanOf({ x1: 59, z1: 66, x2: 45, z2: 66 }, IN).nz).toBe(-1); });
  it('is whole before, and its stones lie on the heap after', () => {
    for (const b of STONES) {
      const p = stonePose(S, b, 0, 0); expect(p.k).toBe(b.in ? 1 : 0); // the small stones are inside it and not drawn
      if (b.in) { expect(p.x).toBeCloseTo(b.x); expect(p.y).toBeCloseTo(b.y); expect(p.z).toBeCloseTo(b.z); }
      const e = stonePose(S, b, 30, 1); expect(e.y).toBeGreaterThan(H(e.x, e.z) - 0.05); expect(e.y).toBeLessThan(H(e.x, e.z) + 2.6); expect(Math.abs(e.x - S.x)).toBeLessThan(9); expect(looseDone(b)).toBeLessThan(5);
    }
  });
  it('does not jump when it lets go', () => { for (const b of STONES.filter(b => b.in)) { const a = stonePose(S, b, 1e-4, 1), l = stonePose(S, b, 0, 1); expect(Math.hypot(a.x - l.x, a.y - l.y, a.z - l.z)).toBeLessThan(1.2); } });
  it('leaves a heap of a man\'s height at most in the middle, that ends where men stop climbing, and grows from nothing', () => {
    expect(heapShape(S, 0, 0)).toBeGreaterThan(0.7); expect(heapShape(S, 0, 0)).toBeLessThan(1.8); expect(heapShape(S, 0, 5.5)).toBe(0); expect(heapHeight(S, S.x, S.z, 0)).toBe(0); expect(heapHeight(S, S.x, S.z, 50)).toBeCloseTo(heapShape(S, 0, 0)); expect(heapHeight(S, S.x + 40, S.z, 50)).toBe(0);
    for (let v = -6; v < 6; v += 0.25) expect(Math.abs(heapShape(S, 1, v + 0.25) - heapShape(S, 1, v))).toBeLessThan(0.35); // nobody is thrown up a step
  });
});

describe('the wall as it is drawn', () => {
  const plan = planWalls(CITY_WALLS, SIM.HALF), top = (s: { positions: readonly number[] }, x: number): number => { let y = -1e9; for (let i = 0; i < s.positions.length; i += 3) if (Math.abs(s.positions[i]! - x) < 1.6 && Math.abs(s.positions[i + 2]! - 66) < 1.5) y = Math.max(y, s.positions[i + 1]! - H(s.positions[i]!, s.positions[i + 2]!)); return y; };
  it('is open where the hole is and stands beside it', () => {
    expect(gapsIn(CITY_WALLS.find(w => w.x1 === 15)!, [HOLE])).toEqual([[(45 - 15) / 115, (59 - 15) / 115]]); expect(gapsIn(CITY_WALLS.find(w => w.x1 === -130)!, [HOLE])).toEqual([]);
    const cut = runStones(plan, H, [0, 150], [HOLE]); expect(top(cut, 52)).toBe(-1e9); expect(top(cut, 38)).toBeGreaterThan(4.5); expect(top(cut, 66)).toBeGreaterThan(4.5);
  });
  it('is the same wall as ever without a hole', () => { const a = wallStones(plan, H, [0, 150]), b = runStones(plan, H, [0, 150]); expect(a.positions.slice(0, b.positions.length)).toEqual(b.positions); });
});

describe('the gate', () => {
  const all = timbers(30, () => 0);
  it('fills the gap and carries a walk', () => { const at = (x: number): boolean => all.some(t => t.part !== 'walk' && Math.abs(t.x - x) <= t.w / 2 + 0.02 && t.y - t.h / 2 < 1.5 && t.y + t.h / 2 > 1.4); for (let x = -14.6; x < 14.6; x += 0.2) expect(at(x), String(x)).toBe(true); expect(all.some(t => t.part === 'walk' && Math.abs(t.y - GATE.walk) < 0.2)).toBe(true); });
  it('lies on the ground a few seconds after it fell, and leaves the way free', () => { for (const t of all) if (t.fly) { const p = loosePose(t.fly, 10); expect(p.y).toBeLessThan(0.4); expect(Math.abs(p.x)).toBeLessThan(15); expect(looseDone(t.fly)).toBeLessThan(4); } expect(toppled(10, 1.2)).toBe(1); expect(toppled(-1, 1.2)).toBe(0); });
});

describe('motion', () => {
  it('is in the air as long as the fall takes', () => { expect(airTime({ y: 4.905, ey: 0, up: 0 })).toBeCloseTo(1); expect(airTime({ y: 0, ey: 0, up: 9.81 })).toBeCloseTo(2); });
  it('makes a matrix that keeps its size', () => { const b = new Float32Array(16); put(b, 0, 1, 2, 3, turnAbout(1, 2, 3, 0.7), 2, 3, 4); expect(Math.hypot(b[0]!, b[1]!, b[2]!)).toBeCloseTo(2); expect(Math.hypot(b[4]!, b[5]!, b[6]!)).toBeCloseTo(3); expect(Math.hypot(b[8]!, b[9]!, b[10]!)).toBeCloseTo(4); expect([b[12], b[13], b[14]]).toEqual([1, 2, 3]); });
  it('swings the trunk back and strikes on the beat of the crew', () => {
    expect(swingAt(STRIKES_AT + STROKE * 3 - 1e-6)).toBeCloseTo(FORTH, 2); let low = 9, at = 0; for (let t = 0; t < STROKE; t += 0.5) { const s = swingAt(STRIKES_AT + t); if (s < low) { low = s; at = t; } } expect(low).toBeCloseTo(BACK); expect(at).toBeGreaterThan(30);
    for (let t = 0; t < 400; t += 0.5) expect(Math.abs(swingAt(t + 0.5) - swingAt(t))).toBeLessThan(0.12); // no jump, also from one stroke to the next
  });
});
