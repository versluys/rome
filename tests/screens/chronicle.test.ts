// The window with the news of the whole campaign (#382).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chroniclePage, LINES, type ChronicleInput } from '../../src/screens/chronicle';
import { pageNodes } from '../../src/screens/page';
import { seasonText } from '../../src/screens/words';
import { type LogLine, FACTIONS } from '../../src/shared/campaign';
import { fakePage, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const LOG: readonly LogLine[] = [
  { turn: 1, about: 'treaty', by: 'valley', text: 'Old treaty.' },
  { turn: 2, about: 'war', by: 'basin', text: 'First battle.', hex: '3,4' },
  { turn: 2, about: 'realm', by: 'basin', text: 'Second thing.' },
];
function open(more: Partial<ChronicleInput> = {}) {
  const picks: unknown[] = [], shown: string[] = [];
  let unfolded = 0;
  const e = whole(pageNodes(chroniclePage({ log: LOG, sides: FACTIONS, about: null, by: null, shown: LINES, pick: (...x) => { picks.push(x); }, more: () => { unfolded++; }, show: x => { shown.push(x); }, ...more }), () => undefined));
  const text = e.all().map(x => x.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | ');
  return { e, text, picks, shown, unfolded: () => unfolded, press: (label: string) => { const b = e.all('button').find(x => x.textContent === label); if (!b) throw new Error(`no button ${label}`); b.fire('click'); } };
}

describe('the news window', () => {
  it('has the newest season on top, and each season in the order it happened', () => {
    const { text } = open(), at = [seasonText(2), 'First battle.', 'Second thing.', seasonText(1), 'Old treaty.'].map(x => text.indexOf(x));
    expect(at.every(x => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it('shows only what he picked, and says so when there is none', () => {
    expect(open({ about: 'war' }).text).not.toContain('Second thing.');
    expect(open({ by: 'valley' }).text).not.toContain('First battle.');
    expect(open({ about: 'trade' }).text).toContain('No news of this kind.');
    expect(open({ log: [] }).text).toContain('No news yet.');
  });
  it('has a kind of its own for movements, so that the rest can be read without them', () => {
    const t = open({ log: [...LOG, { turn: 2, about: 'move', by: 'basin', text: 'An army marches.' }] });
    expect(t.text).toContain('An army marches.');
    t.press('Movements');
    expect(t.picks).toEqual([['move', null]]);
  });
  it('goes to the place of a line on the map', () => {
    const t = open();
    t.press('First battle.');
    expect(t.shown).toEqual(['3,4']);
    expect(() => t.press('Second thing.')).toThrow(); // it has no place
  });
  it('picks a kind and a faction, and a second press on the faction lets go', () => {
    const t = open({ by: 'valley' });
    t.press('War'); t.press('Aquilar'); t.press('Morivik');
    expect(t.picks).toEqual([['war', 'valley'], [null, null], [null, 'cascadia']]);
  });
  it('unfolds earlier news a part at a time', () => {
    const t = open({ shown: 1 });
    expect(t.text).toContain('Second thing.');
    expect(t.text).not.toContain('First battle.');
    t.press('Earlier news, 2 lines');
    expect(t.unfolded()).toBe(1);
  });
});
