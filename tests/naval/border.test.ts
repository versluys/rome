// What goes from the campaign into a naval battle, and what comes back (#379, step 3).
import { describe, expect, it } from 'vitest';
import { DT, fit, forces, fromCampaign, rows, sails, SeaBattle, toCampaign } from '../../src/naval';
import { MOST_SQUADRONS, type SeaBattleSetup, type SeaForce, type SeaSquadron } from '../../src/shared/naval';

const squad = (id: number, t = 'span', hull = 100, ships = 3): SeaSquadron => ({ id, t, name: `Squadron ${id}`, hull, ships });
const ours: SeaForce = { faction: 'valley', name: 'Aquilar fleet', squadrons: [squad(11, 'span', 40), squad(12, 'fin'), squad(17)] }, theirs: SeaForce = { faction: 'cascadia', name: 'Morivik fleet', squadrons: [squad(4, 'fin', 80), squad(9, 'sunbeak')] };
const attack: SeaBattleSetup = { seed: 21, sides: [ours, theirs], player: 0, where: 'off the Willapa region' }, defend: SeaBattleSetup = { ...attack, sides: [theirs, ours], player: 1 };
const fight = (c: SeaBattleSetup): SeaBattle => { const b = new SeaBattle({ ...fromCampaign(c), computer: [true, true] }); for (let i = 0; i < 1200 / DT && b.winner === null; i++) b.step(); return b; };
const decided = (c: SeaBattleSetup, winner: 0 | 1 | -1): SeaBattle => { const b = new SeaBattle(fromCampaign(c)); b.winner = winner; return b; };

describe('a battle from the campaign', () => {
  it('puts the player first, whoever sailed at the other, and every squadron as it is', () => {
    expect(fromCampaign(attack)).toEqual({ seed: 21, fleets: [['span', 'fin', 'span'], ['fin', 'sunbeak']], sizes: [[3, 3, 3], [3, 3]], hulls: [[40, 100, 100], [80, 100]], computer: [false, true] });
    expect(fromCampaign(defend)).toEqual(fromCampaign(attack)); expect(forces(defend)).toEqual([ours, theirs]);
  });
  it('starts each ship with the hull of its squadron, and one below half has no masts', () => {
    const b = new SeaBattle(fromCampaign(attack)); expect(b.ships.map(s => s.hull)).toEqual([...Array(3).fill(40), ...Array(6).fill(100), ...Array(3).fill(80), ...Array(3).fill(100)]);
    const wind = { to: 0, force: 1 }; expect([sails(b.ships[0]!, wind), sails(b.ships[3]!, wind), rows(b.ships[0]!)]).toEqual([false, true, true]);
  });
  it('refuses what it cannot fight, before anything is drawn', () => {
    const with_ = (squadrons: readonly SeaSquadron[]): (() => unknown) => () => fromCampaign({ ...attack, sides: [{ ...ours, squadrons }, theirs] });
    expect(with_([squad(1, 'whale')])).toThrow('whale'); expect(with_([])).toThrow('1 to 8'); expect(with_([squad(1, 'fin', 0)])).toThrow('hull of 0'); expect(with_([squad(1, 'fin', 100, 4)])).toThrow('4 ships');
    const full = Array.from({ length: MOST_SQUADRONS }, (_, i) => squad(i)); expect(with_(full)).not.toThrow(); expect(with_([...full, squad(99)])).toThrow('not 9');
  });
});

describe('what the campaign hears', () => {
  it('names every ship once, under the side it came from, and the same battle for both ways of telling it', () => {
    const [a, d] = [toCampaign(attack, fight(attack)), toCampaign(defend, fight(defend))];
    expect(a.ships.map(l => l.map(s => s.squadron))).toEqual([[11, 11, 11, 12, 12, 12, 17, 17, 17], [4, 4, 4, 9, 9, 9]]);
    expect(d.ships).toEqual([a.ships[1], a.ships[0]]); expect([a.winner, d.winner]).toEqual([a.winner, 1 - a.winner]); expect([0, 1]).toContain(a.winner);
    const beaten = a.ships[1 - a.winner]!; expect(beaten.some(s => s.taken || !s.hull)).toBe(true); for (const s of a.ships.flat()) expect(Number.isInteger(s.hull) && s.hull >= 0 && s.hull <= 100).toBe(true);
  });
  it('turns the winner back to its own sides, and leaves a draw a draw', () => {
    expect([0, 1, -1].map(w => toCampaign(attack, decided(attack, w as 0)).winner)).toEqual([0, 1, -1]); expect([0, 1, -1].map(w => toCampaign(defend, decided(defend, w as 0)).winner)).toEqual([1, 0, -1]);
    expect(() => toCampaign(attack, new SeaBattle(fromCampaign(attack)))).toThrow('not decided');
  });
  it('tells a sliver of a hull from none, and what is taken, gone or stuck', () => {
    const b = decided(attack, 1), s = b.ships;
    s[0]!.hull = 0.2; s[1]!.hull = 0; s[2]!.taken = 1; s[3]!.oars = [0, 0]; s[4]!.gone = true; Object.assign(s[9]!, { grip: 5, held: 3 }); Object.assign(s[6]!, { hull: 0, taken: 1 }); Object.assign(s[7]!, { taken: 1, oars: [0, 0] });
    expect(fit(s[0]!)).toBe(true);
    expect(toCampaign(attack, b).ships[0]).toEqual([{ squadron: 11, hull: 1 }, { squadron: 11, hull: 0 }, { squadron: 11, hull: 40, taken: true }, { squadron: 12, hull: 100, stuck: true }, { squadron: 12, hull: 100, gone: true }, { squadron: 12, hull: 100, stuck: true },
      { squadron: 17, hull: 0, taken: true }, { squadron: 17, hull: 100, taken: true }, { squadron: 17, hull: 100 }]);
    // Whoever holds another is not stuck by that.
    expect(toCampaign(attack, b).ships[1]![0]).toEqual({ squadron: 4, hull: 80 });
  });
});
