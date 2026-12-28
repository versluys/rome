import { describe, expect, it } from 'vitest';
import { CRAFT, NAVIES } from '../../naval';
import { cross, DECKS, flight, GO, melee, over, post, REACH, type Fighter, type Spot } from './places';

describe('the marines on deck', () => {
  it.each(NAVIES)('of %s all have a place of their own, on the deck', navy => {
    const d = DECKS[navy], all = Array.from({ length: CRAFT[navy].men }, (_, i) => post(navy, i)); expect(new Set(all.map(String)).size).toBe(all.length);
    for (const [x, y, z] of all) { expect(Math.abs(x)).toBeLessThanOrEqual(d.wide); expect(y).toBe(d.y); expect(z).toBeGreaterThanOrEqual(d.from); expect(z).toBeLessThanOrEqual(d.to); }
  });
  it('strike only at an enemy within their reach whom they face, and nobody strikes at nothing', () => {
    const far = (a: Fighter, b: Fighter): number => Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]), at = (a: Fighter, b: Fighter): number => Math.abs(Math.sin(a.face - Math.atan2(b.at[0] - a.at[0], b.at[2] - a.at[2])));
    for (const navy of NAVIES) for (const side of [1, -1] as const) for (const along of [-20, 0, 20]) for (const half of [false, true]) for (const [n, d] of [[10, 18], [10, 10], [10, 6], [6, 3], [10, 2], [3, 1], [1, 8], [10, 0], [0, 6]] as const) {
      const m = melee(navy, side, along, n, d, half), k = DECKS[navy], name = `${navy} ${side} ${along} ${half} ${n} against ${d}`; expect([m.attackers.length, m.defenders.length], name).toEqual([n, d]);
      for (const f of [...m.attackers, ...m.defenders]) { expect(Math.abs(f.at[0]), name).toBeLessThanOrEqual(k.wide + 1e-9); expect(f.at[2], name).toBeGreaterThanOrEqual(k.from - 1e-9); expect(f.at[2], name).toBeLessThanOrEqual(k.to + 1e-9); }
      for (const [us, them] of [[m.attackers, m.defenders], [m.defenders, m.attackers]] as const) for (const f of us) if (f.foe !== null) { const foe = them[f.foe]!; expect(foe, name).toBeDefined(); expect(far(f, foe), name).toBeLessThan(REACH); expect(far(f, foe), name).toBeGreaterThan(0.4); expect(at(f, foe), name).toBeLessThan(0.01); }
      // Everybody who is up against somebody has him up against himself, and no more than three go for one man.
      expect(m.defenders.filter(f => f.foe !== null).length, name).toBe(n && d ? Math.min(n, d, 5) : 0); for (let i = 0; i < d; i++) expect(m.attackers.filter(f => f.foe === i).length, name).toBeLessThanOrEqual(3);
    }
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
