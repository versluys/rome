import { describe, expect, it } from 'vitest';
import { CRAFT, NAVIES } from '../../naval';
import { cross, DECKS, flight, GO, over, post, stand, type Spot } from './places';

describe('the marines on deck', () => {
  it.each(NAVIES)('of %s all have a place of their own, on the deck', navy => {
    const d = DECKS[navy], all = Array.from({ length: CRAFT[navy].men }, (_, i) => post(navy, i)); expect(new Set(all.map(String)).size).toBe(all.length);
    for (const [x, y, z] of all) { expect(Math.abs(x)).toBeLessThanOrEqual(d.wide); expect(y).toBe(d.y); expect(z).toBeGreaterThanOrEqual(d.from); expect(z).toBeLessThanOrEqual(d.to); }
    for (const side of [1, -1] as const) for (const at of [-20, 0, 20]) for (let i = 0; i < GO.most; i++) { const [x, , z] = stand(navy, i, side, at); expect(x * side).toBeGreaterThan(0); expect(Math.abs(x)).toBeLessThanOrEqual(d.wide); expect(z).toBeGreaterThanOrEqual(d.from - 0.01); expect(z).toBeLessThanOrEqual(d.to + 0.01); }
  });
  it('go over one after the other, once the bridge is down', () => {
    expect(over(0, 1)).toBe(0); expect(over(0, 3)).toBeGreaterThan(over(1, 3)); expect(over(3, 30)).toBe(1); expect(over(GO.most, 30)).toBe(0);
  });
  it('with a bridge they go by the bow, and with hooks they jump', () => {
    const a: Spot = [0, 2, 0], bow: Spot = [0, 2, 6], z: Spot = [5, 3, 8];
    expect(cross(a, bow, z, 0.5, true)).toEqual(bow); for (const b of [true, false]) { expect(cross(a, bow, z, 0, b)).toEqual(a); cross(a, bow, z, 1, b).forEach((v, i) => expect(v).toBeCloseTo(z[i]!)); }
    expect(flight(a, bow, 0.5, 4)).toEqual([0, 6, 3]);
  });
});
