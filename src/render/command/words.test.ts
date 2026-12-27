import { describe, expect, it } from 'vitest';
import type { ArmyOrder, ArmyReport, ArmyState, CommandView } from '../../shared/battle';
import { inAbout, blowWords, firmTips, goShort, inShort, inTime, mood, orderHead, orderWords, promise, runWords, saying, shaken, stateWords, targetWords, toGo, wentOver, willBe, type Names } from './words';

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
    expect(promise(ORDERS[4]!, 210, n, false)).toBe('He strikes the flank in about 3\u00bd minutes'); expect(promise(ORDERS[4]!, 5, n, true)).toBe('Strikes in a moment');
    for (const o of ORDERS) for (const eta of [null, 90]) for (const short of [true, false]) { const t = promise(o, eta, n, short); expect(t.length).toBeGreaterThan(6); if (short) expect(t.length).toBeLessThan(30); }
    for (const o of ORDERS) expect(willBe(o, 60)).toMatch(/minute|reserve/);
  });
  it('have a state for every card, short enough for a phone', () => {
    const all: ArmyState[] = ['waiting', 'marching', 'inPlace', 'even', 'winning', 'losing', 'help', 'broken'];
    for (const s of all) for (const o of ORDERS) for (const foe of [null, 1]) { expect(stateWords(view(s, { order: o, foe }), n, false)).toMatch(/^[A-Z]/); expect(stateWords(view(s, { order: o, foe, eta: 210 }), n, true).length).toBeLessThan(18); }
    expect(all.map(state => mood({ state }))).toEqual(['quiet', 'quiet', 'quiet', 'hot', 'hot', 'hot', 'bad', 'bad']);
  });
  it('turn every report into one short sentence, and never into a gap', () => {
    const kinds: ArmyReport['kind'][] = ['met', 'inPlace', 'done', 'cannot', 'relieves', 'winning', 'losing', 'help', 'broken', 'fellBack', 'asksBack', 'struck', 'free'];
    for (const kind of kinds) for (const o of ORDERS) for (const now of ORDERS) for (const other of [undefined, 1]) for (const foe of [null, 2]) { const t = saying({ kind, ...(other !== undefined && { other }) }, o, now, foe, n); expect(t).toMatch(/^[A-Z].*\.$/); expect(t).not.toMatch(/undefined|null/); expect(t.length).toBeLessThan(62); }
    expect(saying({ kind: 'struck', other: 2 }, ORDERS[1]!, ORDERS[1]!, 1, n)).toBe('Hakon is in my flank. The men waver.');
    expect(saying({ kind: 'free', other: 2 }, ORDERS[1]!, ORDERS[1]!, null, n)).toBe('Hakon is broken. I am free.');
    expect(saying({ kind: 'relieves', other: 1 }, ORDERS[5]!, ORDERS[5]!, null, n)).toBe('I go in for Aurelio.');
    const [, hold, back, attack, round, support] = ORDERS as [ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder];
    expect(saying({ kind: 'done' }, round, attack, 2, n)).toBe("I am in Hakon's flank."); expect(saying({ kind: 'cannot' }, round, attack, 2, n)).toBe('I cannot get round Hakon. I attack his front.'); expect(saying({ kind: 'cannot' }, round, hold, null, n)).toBe('The way round Hakon is closed. I stop here.');
    expect(saying({ kind: 'cannot' }, support, hold, null, n)).toBe('I can do no more for Aurelio. I hold here.'); expect(saying({ kind: 'fellBack' }, attack, back, 2, n)).toBe('Half my men are gone. I am going back.');
  });
  it('say of an enemy whether a blow into his side would shake him, and whether he stands firm', () => {
    const [, , , attack, round] = ORDERS as [ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder], self = view('marching');
    expect(promise(round, 60, n, false, view('even', { foe: 1 }), self)).toBe('He strikes the flank in about a minute. Aurelio holds him');
    expect(promise(round, 60, n, true, view('marching', { foe: null }), self)).toBe('Strikes in about 1 min. Nobody holds him yet');
    expect(promise(round, 60, n, true, view('even', { foe: 1 }), view('even'))).toBe('Strikes in about 1 min. But he is in a fight');
    expect(promise(attack, 60, n, false, view('inPlace', { set: true }))).toBe('He charges Hakon in about a minute. That line is set');
    expect(inAbout(210, true)).toBe('In about 3\u00bd min'); expect(inAbout(5, false)).toBe('Nearly there');
  });
  it('make a blow into the side the first thing on his card, for as long as it matters', () => {
    expect(stateWords(view('even', { struck: 0.9 }), n, true)).toBe('Hit in the flank'); expect(stateWords(view('broken', { struck: 0.9 }), n, true)).toBe('Broken'); expect(shaken(view('even', { struck: 0.3 }))).toBe(false);
    expect(firmTips(view('even', { set: true, backed: true, struck: 0.2 })).map(t => t.split('\t')[0])).toEqual(['Hit in the flank', 'Set', 'Backed']); expect(firmTips(view('even'))).toEqual([]);
    expect(blowWords(2, 0, true, n, false)).toBe("Octavio breaks into Segomar's flank"); expect(blowWords(2, 0, false, n, true)).toBe("Hakon hits Marcelo's flank"); expect(blowWords(null, 1, false, n, false)).toBe('Aurelio is hit in the flank');
    expect([0, 1, 5].map(k => runWords(k, false))).toEqual(['', '1 unit runs', '5 units run']); expect([1, 3].map(k => runWords(k, true))).toEqual(['1 of your units runs', '3 of your units run']);
  });
  it('know when he has gone over to another order by himself', () => {
    const [ahead, hold, back, attack, round] = ORDERS as [ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder, ArmyOrder];
    for (const [a, b] of [[round, attack], [attack, hold], [ahead, hold], [attack, back]] as const) expect(wentOver(a, b)).toBe(true);
    for (const [a, b] of [[hold, attack], [attack, round], [hold, hold], [attack, attack]] as const) expect(wentOver(a, b)).toBe(false);
  });
});
