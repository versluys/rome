import { describe, expect, it } from 'vitest';
import type { ArmyOrder, ArmyReport, ArmyState, CommandView } from '../../shared/battle';
import { goShort, inShort, inTime, mood, orderHead, orderWords, promise, saying, stateWords, targetWords, toGo, wentOver, willBe, type Names } from './words';

const n: Names = { own: ['Marcelo', 'Aurelio', 'Octavio'], foe: ['Segomar', 'Torvald', 'Hakon'] };
const ORDERS: ArmyOrder[] = [{ kind: 'advance', x: 0, z: 0 }, { kind: 'hold', x: 0, z: 0 }, { kind: 'fallBack', x: 0, z: 0 }, { kind: 'attack', foe: 2 }, { kind: 'round', foe: 2, hand: 'right' }, { kind: 'support', friend: 1 }];
const view = (state: ArmyState, more: Partial<CommandView> = {}): CommandView => ({ general: 'Aurelio', units: [], order: ORDERS[0]!, state, men: 10, start: 10, x: 0, z: 0, facing: 0, balance: 0.5, foe: 1, eta: null, helper: null, set: false, backed: false, struck: 0, ...more });

describe('the words of the generals', () => {
  it('say when, in minutes and halves', () => {
    expect([5, 30, 60, 210].map(inTime)).toEqual(['in a moment', 'in half a minute', 'in a minute', 'in 3\u00bd minutes']);
    expect([5, 30, 210].map(inShort)).toEqual(['in a moment', 'in \u00bd min', 'in 3\u00bd min']);
    expect([5, 40, 60, 150].map(toGo)).toEqual(['Nearly there', 'Half a minute to go', 'A minute to go', '2\u00bd minutes to go']);
    expect(goShort(60)).toBe('1 min to go');
  });
  it('name the order on a card, over the field and in the line about it', () => {
    expect(ORDERS.map(o => orderWords(o, n))).toEqual(['Take the ground ahead', 'Hold the ground', 'Fall back', 'Attack Hakon', 'Go round Hakon', 'Support Aurelio']);
    expect(ORDERS.map(o => orderHead(o, n))).toEqual(['take ground', 'hold', 'fall back', 'attack Hakon', 'round Hakon', 'support Aurelio']);
    expect(ORDERS.map(o => targetWords(o, n, false))).toEqual(['Take ground', 'Hold', 'Fall back', 'Attack Hakon', 'Right', 'Support Aurelio']);
    expect(ORDERS.map(o => targetWords(o, n, true)).slice(3)).toEqual(['Hakon', 'Right', 'Aurelio']);
  });
  it('promise something for every order, also when nobody can say how long it takes', () => {
    expect(promise(ORDERS[4]!, 210, n, false)).toBe('He strikes the flank within 3\u00bd minutes'); expect(promise(ORDERS[4]!, 5, n, true)).toBe('Strikes in a moment');
    for (const o of ORDERS) for (const eta of [null, 90]) for (const short of [true, false]) { const t = promise(o, eta, n, short); expect(t.length).toBeGreaterThan(6); if (short) expect(t.length).toBeLessThan(30); }
    for (const o of ORDERS) expect(willBe(o, 60, n)).toMatch(/minute|reserve/);
  });
  it('have a state for every card, short enough for a phone', () => {
    const all: ArmyState[] = ['waiting', 'marching', 'inPlace', 'even', 'winning', 'losing', 'help', 'broken'];
    for (const s of all) for (const o of ORDERS) for (const foe of [null, 1]) { expect(stateWords(view(s, { order: o, foe }), n, false)).toMatch(/^[A-Z]/); expect(stateWords(view(s, { order: o, foe, eta: 210 }), n, true).length).toBeLessThan(18); }
    expect(all.map(state => mood({ state }))).toEqual(['quiet', 'quiet', 'quiet', 'hot', 'hot', 'hot', 'bad', 'bad']);
  });
  it('turn every report into one short sentence, and never into a gap', () => {
    const kinds: ArmyReport['kind'][] = ['met', 'inPlace', 'done', 'cannot', 'relieves', 'winning', 'losing', 'help', 'broken', 'fellBack', 'asksBack', 'struck'];
    for (const kind of kinds) for (const o of ORDERS) for (const now of ORDERS) for (const other of [undefined, 1]) for (const foe of [null, 2]) { const t = saying({ kind, ...(other !== undefined && { other }) }, o, now, foe, n); expect(t).toMatch(/^[A-Z].*\.$/); expect(t).not.toMatch(/undefined|null/); expect(t.length).toBeLessThan(62); }
    expect(saying({ kind: 'struck', other: 2 }, ORDERS[1]!, ORDERS[1]!, 1, n)).toBe('Hakon is in my flank. The men waver.');
    expect(saying({ kind: 'relieves', other: 1 }, ORDERS[5]!, ORDERS[5]!, null, n)).toBe('I go in for Aurelio.');
    const [, hold, back, attack, round, support] = ORDERS as [ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder];
    expect(saying({ kind: 'done' }, round, attack, 2, n)).toBe("I am in Hakon's flank."); expect(saying({ kind: 'cannot' }, round, attack, 2, n)).toBe('I cannot get round Hakon. I attack his front.'); expect(saying({ kind: 'cannot' }, round, hold, null, n)).toBe('The way round Hakon is closed. I stop here.');
    expect(saying({ kind: 'cannot' }, support, hold, null, n)).toBe('I can do no more for Aurelio. I hold here.'); expect(saying({ kind: 'fellBack' }, attack, back, 2, n)).toBe('Half my men are gone. I am going back.');
  });
  it('know when he has gone over to another order by himself', () => {
    const [ahead, hold, back, attack, round] = ORDERS as [ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder];
    for (const [a, b] of [[round, attack], [attack, hold], [ahead, hold], [attack, back]] as const) expect(wentOver(a, b)).toBe(true);
    for (const [a, b] of [[hold, attack], [attack, round], [hold, hold], [attack, attack]] as const) expect(wentOver(a, b)).toBe(false);
  });
});
