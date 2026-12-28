// A battle ends even when the player gives no order (#379).
import { describe, expect, it } from 'vitest';
import { DT, SeaBattle } from '../../src/naval';
import { DUSK, QUIET } from '../../src/naval/ships';

/** Steps until it is decided, or as many seconds as said. */
const run = (b: SeaBattle, seconds: number): number => { while (b.winner === null && b.tick * DT < seconds) b.step(); return b.tick * DT; };

describe('a fleet that can no longer win', () => {
  const men = (b: SeaBattle, side: number, n: number): void => { for (const s of b.ships) if (s.side === side) s.men = n; };
  it('flees when only Span Galleys are left, with under a third of their marines and fewer than the enemy', () => {
    const b = new SeaBattle({ seed: 1, fleets: [['span', 'span'], ['sunbeak']] }); men(b, 0, 5); b.step(); expect(b.winner).toBe(1);
  });
  it('fights on while it has more marines than the enemy, however few', () => {
    const b = new SeaBattle({ seed: 1, fleets: [['span', 'span'], ['sunbeak']] }); men(b, 0, 5); men(b, 1, 5); b.step(); expect(b.winner).toBeNull();
  });
  it('fights on when it has ships that ram: those need no marines', () => {
    for (const mine of [['span', 'fin'], ['fin', 'fin'], ['sunbeak']] as const) { const b = new SeaBattle({ seed: 1, fleets: [[...mine], ['span', 'span']] }); men(b, 0, 0); b.step(); expect(b.winner, mine.join()).toBeNull(); }
  });
  it('flees with less than a third of its ships left against twice as many', () => {
    const b = new SeaBattle({ seed: 1, fleets: [['fin', 'fin', 'fin'], ['fin', 'fin']] }); b.ships.filter(s => s.side === 0).slice(2).forEach(s => { s.hull = 0; }); b.step(); expect(b.winner).toBe(1);
  });
});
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
