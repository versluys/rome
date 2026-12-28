import { describe, expect, it } from 'vitest';
import { SeaBattle } from '../../naval';
import { endCount, endReason, endTitle } from './ending';

type Loose = { hull: number; taken: 0 | 1 | null; gone: boolean; oars: [number, number] };
/** Two squadrons against two, six ships a side, with the ships of side 0 changed by hand. */
function battle(winner: 0 | 1 | -1, ...change: Partial<Loose>[]): SeaBattle {
  const b = new SeaBattle({ seed: 1, fleets: [['span', 'fin'], ['span', 'fin']] });
  b.ships.filter(s => s.side === 0).forEach((s, i) => Object.assign(s as unknown as Loose, change[i] ?? {}));
  b.winner = winner;
  return b;
}
describe('the last card of a sea battle', () => {
  it('accounts for every ship of a side', () => {
    const b = battle(1, { hull: 0 }, { taken: 1 }, { gone: true }, { oars: [0, 0] }, { oars: [0, 0.4] });
    expect(endCount(b, 0)).toBe('1 sunk, 1 taken, 1 fled, 1 without oars, 2 still rowing'); expect(endCount(b, 1)).toBe('0 sunk, 0 taken, 6 still rowing');
    // One that was taken and sank after that counts once.
    expect(endCount(battle(1, { hull: 0, taken: 1 }), 0)).toBe('1 sunk, 0 taken, 5 still rowing');
  });
  it('says why a fleet has lost that can still row, and nothing when it is plain', () => {
    const gone = Array.from({ length: 6 }, () => ({ hull: 0 }));
    expect(endReason(battle(1, ...gone.slice(1)))).toMatch(/^Your fleet gives up/); expect(endReason(battle(1, ...gone))).toBeNull(); expect(endReason(battle(-1))).toMatch(/fleets part/); expect(endTitle(battle(-1))).toBe('A draw');
    expect(endReason(battle(1, ...gone.slice(1), { oars: [0, 0] }))).toBeNull(); // the card says that it has no oars
    expect(endReason(battle(0))).toMatch(/^The enemy gives up/);
  });
});
