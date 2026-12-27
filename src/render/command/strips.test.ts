import { describe, expect, it } from 'vitest';
import { blockOf, corners } from './strips';

const men = (a: number, across: number, deep: number, x = 10, z = -20) => Array.from({ length: across * deep }, (_, i) => { const r = i % across - (across - 1) / 2, f = Math.floor(i / across) - (deep - 1) / 2, s = Math.sin(a), c = Math.cos(a); return { alive: true, x: x + r * c + f * s, z: z - r * s + f * c }; });

describe('the strip under a unit', () => {
  it('covers a unit in line, whichever way it looks', () => {
    for (const a of [0, 0.7, -2.4, Math.PI]) { const b = blockOf({ a, soldiers: men(a, 30, 4) })!; expect(b.x).toBeCloseTo(10); expect(b.z).toBeCloseTo(-20); expect(b.w).toBeGreaterThan(29); expect(b.w).toBeLessThan(36); expect(b.d).toBeLessThan(8); expect(Math.sin(b.a - a)).toBeCloseTo(0); }
  });
  it('lies as the men stand while the unit still turns to its new front', () => { const b = blockOf({ a: 0.9, soldiers: men(0.2, 30, 4) })!; expect(b.w).toBeLessThan(36); expect(b.d).toBeLessThan(8); expect(b.a).toBeCloseTo(0.2); });
  it('has a depth, also when its last men stand exactly in one line', () => { for (let i = 0; i < 400; i++) { const b = blockOf({ a: i * 0.0157, soldiers: men(i * 0.0157, 15, 1, -306.99, 42.74) })!; expect(b.d).toBeGreaterThan(2.4); expect(b.w).toBeGreaterThan(2.4); } });
  it('is gone with its last man', () => { expect(blockOf({ a: 0, soldiers: men(0, 3, 2).map(m => ({ ...m, alive: false })) })).toBeNull(); });
  it('has its corners to the front right and round', () => { const c = corners({ x: 0, z: 0, a: 0, w: 10, d: 4 }, 1); expect(c).toEqual([[6, 3], [6, -3], [-6, -3], [-6, 3]]); });
});
