// A battle ends even when the player gives no order (#379).
import { describe, expect, it } from 'vitest';
import { DT, SeaBattle } from '../../src/naval';
import { DUSK, QUIET } from '../../src/naval/ships';

/** Steps until it is decided, or as many seconds as said. */
const run = (b: SeaBattle, seconds: number): number => { while (b.winner === null && b.tick * DT < seconds) b.step(); return b.tick * DT; };

describe('a battle in which nothing happens', () => {
  it('ends after four minutes, and nobody has won', () => {
    const b = new SeaBattle({ seed: 1, fleets: [['span'], ['span']], wind: { to: 0, force: 0 } });
    expect(run(b, QUIET - 1)).toBeGreaterThan(QUIET - 1.1); expect(b.winner).toBeNull();
    expect(run(b, QUIET + 5)).toBeLessThan(QUIET + 1); expect(b.winner).toBe(-1); expect(b.events().filter(e => e.kind === 'over')).toHaveLength(1);
  });
  it('counts anew from every loss', () => {
    const b = new SeaBattle({ seed: 1, fleets: [['span'], ['span']], wind: { to: 0, force: 0 } });
    run(b, 200); b.ships[0]!.hull -= 5; run(b, QUIET + 100); expect(b.winner).toBeNull(); expect(run(b, QUIET + 210)).toBeGreaterThan(QUIET + 199); expect(b.winner).toBe(-1);
  });
  it('also when one side never gets an order: every one of these is over in time', () => {
    for (const seed of [1, 6, 9, 10]) { const b = new SeaBattle({ seed, fleets: [['span', 'span', 'span', 'sunbeak', 'sunbeak', 'fin'], ['fin', 'span']], hulls: [[100, 100, 70, 100, 100, 100], [60, 50]], computer: [false, true] }); run(b, DUSK + 5); expect(b.winner, `seed ${seed}`).not.toBeNull(); }
  });
});
