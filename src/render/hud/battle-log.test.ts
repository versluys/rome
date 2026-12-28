// The battle log's rules (#44): which lines get the star or the eagle, and how long lines stay.
import { describe, expect, it } from 'vitest';
import type { BattleEvent } from '../../shared/battle';
import { classify, isFresh, LINE_FADE, LINE_LIFE, LogModel, STALE_EVENT, waverLine, type LogLine } from './battle-log';

const ev = (side: 0 | 1 | -1, text: string, kind = ''): BattleEvent => ({ side, text, t: 0, kind });
const line = (text: string, tone: LogLine['tone'] = 'routine'): LogLine => ({ text, side: 0, tone, icon: null });

describe('battle log: icons and tone', () => {
  it('stars the general, then eagles every officer line on that side', () => {
    const down: [boolean, boolean] = [false, false];
    expect(classify(ev(0, 'Legate Cassian rallies 2 units!', 'cap'), down)).toMatchObject({ tone: 'order', icon: 'star' });
    expect(classify(ev(0, 'Legate Cassian is dead', 'cap'), down)).toMatchObject({ tone: 'command', icon: 'star', side: 0 });
    expect(down).toEqual([true, false]);
    expect(classify(ev(0, 'Captain Fremont takes command', 'handoff'), down)).toMatchObject({ tone: 'command', icon: 'eagle' });
    expect(classify(ev(0, 'Captain Fremont rallies 1 unit!', 'cap'), down)).toMatchObject({ tone: 'order', icon: 'eagle' });
    expect(classify(ev(0, 'Captain Fremont is dead', 'cap'), down)).toMatchObject({ tone: 'command', icon: 'eagle' });
    expect(classify(ev(0, 'Captain Alder takes command', 'handoff'), down)).toMatchObject({ tone: 'command', icon: 'eagle' });
    // the other side's general is still alive
    expect(classify(ev(1, 'Chief Brannoc is dead', 'cap'), down)).toMatchObject({ icon: 'star', side: 1 });
  });

  it('keeps routing, rallying and destroyed units routine, and marks the end of the battle', () => {
    const down: [boolean, boolean] = [false, false];
    expect(classify(ev(1, 'Highland Warband are routing!'), down)).toMatchObject({ tone: 'routine', icon: null });
    expect(classify(ev(0, 'Your army is broken!'), down)).toMatchObject({ tone: 'end' });
    expect(down).toEqual([false, false]);
  });

  it('sets the end of a last stand apart from the units that run (#301)', () => {
    expect(classify(ev(1, 'Half of Almadena are dead. The rest may break now', 'stand'), [false, false])).toEqual({ text: 'Half of Almadena are dead. The rest may break now', side: 1, tone: 'order', icon: null });
  });

  it('folds units that start wavering together into one line', () => {
    expect(waverLine(0, ['Legion I']).text).toBe('Legion I is wavering');
    for (const n of ['Marines', 'Bowmen II', 'Javelins I (2)']) expect(waverLine(0, [n]).text).toBe(`${n} are wavering`);
    expect(waverLine(0, ['General Cassius']).text).toBe('General Cassius is wavering');
    expect(waverLine(1, ['Bear Warband']).text).toBe('Bear Warband are wavering');
    expect(waverLine(1, ['General Torvald']).text).toBe('General Torvald is wavering');
    expect(waverLine(0, ['Legion I', 'Legion III']).text).toBe('Legion I and Legion III are wavering');
    expect(waverLine(0, ['A', 'B', 'C']).text).toBe('A, B and C are wavering');
    expect(waverLine(0, ['A', 'B', 'C', 'D', 'E']).text).toBe('A, B and 3 more are wavering');
  });
});

describe('battle log: timing', () => {
  it('keeps a line for LINE_LIFE seconds of wall clock and fades it over the last LINE_FADE', () => {
    const m = new LogModel(), e = m.push(line('a'), 1000, 6);
    expect(LogModel.opacity(e, 1000)).toBe(1);
    expect(LogModel.opacity(e, 1000 + (LINE_LIFE - LINE_FADE) * 1000 - 50)).toBe(1);
    expect(LogModel.opacity(e, 1000 + (LINE_LIFE - LINE_FADE / 2) * 1000)).toBeCloseTo(0.5);
    m.expire(1000 + LINE_LIFE * 1000 - 1); expect(m.entries).toHaveLength(1);
    m.expire(1000 + LINE_LIFE * 1000); expect(m.entries).toHaveLength(0);
  });

  it('skips events that are already old news when the log first reads them', () => {
    const at = (t: number): BattleEvent => ({ side: 0, text: 'x', t, kind: '' });
    expect(isFresh(at(100), 100.2)).toBe(true);
    expect(isFresh(at(100), 100 + STALE_EVENT)).toBe(true);
    expect(isFresh(at(100), 100 + STALE_EVENT + 0.1)).toBe(false);
  });

  it('puts the newest line on top and drops the oldest when full', () => {
    const m = new LogModel();
    for (const t of ['a', 'b', 'c', 'd', 'e']) m.push(line(t), 0, 4);
    expect(m.entries.map(e => e.line.text)).toEqual(['e', 'd', 'c', 'b']);
  });

  it('drops routine lines before the general and captain lines when full', () => {
    const m = new LogModel();
    m.push(line('Legate Cassian is dead', 'command'), 0, 4);
    for (const t of ['a', 'b', 'c', 'd', 'e']) m.push(line(t), 0, 4);
    expect(m.entries.map(e => e.line.text)).toEqual(['e', 'd', 'c', 'Legate Cassian is dead']);
    // a log full of command lines still takes the newest line and drops the oldest
    const k = new LogModel();
    for (const t of ['1', '2', '3']) k.push(line(t, 'command'), 0, 3);
    k.push(line('x'), 0, 3);
    expect(k.entries.map(e => e.line.text)).toEqual(['x', '3', '2']);
  });
});
