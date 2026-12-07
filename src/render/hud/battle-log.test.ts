// The battle log's rules (#44): which lines get the star or the eagle, and how long lines stay.
import { describe, expect, it } from 'vitest';
import type { BattleEvent } from '../../shared/battle';
import { classify, LINE_FADE, LINE_LIFE, LogModel, type LogLine } from './battle-log';

const ev = (side: 0 | 1 | -1, text: string, kind = ''): BattleEvent => ({ side, text, t: 0, kind });
const line = (text: string): LogLine => ({ text, side: 0, tone: 'routine', icon: null });

describe('battle log: icons and tone', () => {
  it('stars the general, then eagles every officer line on that side', () => {
    const down: [boolean, boolean] = [false, false];
    expect(classify(ev(0, 'Legate Cassian rallies 2 units!', 'cap'), down)).toMatchObject({ tone: 'command', icon: 'star' });
    expect(classify(ev(0, 'Legate Cassian is dead', 'cap'), down)).toMatchObject({ tone: 'command', icon: 'star', side: 0 });
    expect(down).toEqual([true, false]);
    expect(classify(ev(0, 'Captain Fremont takes command', 'handoff'), down)).toMatchObject({ tone: 'command', icon: 'eagle' });
    expect(classify(ev(0, 'Captain Fremont rallies 1 unit!', 'cap'), down)).toMatchObject({ icon: 'eagle' });
    expect(classify(ev(0, 'Captain Fremont is dead', 'cap'), down)).toMatchObject({ icon: 'eagle' });
    // the other side's general is still alive
    expect(classify(ev(1, 'Chief Brannoc is dead', 'cap'), down)).toMatchObject({ icon: 'star', side: 1 });
  });

  it('keeps routing, rallying and destroyed units routine, and marks the end of the battle', () => {
    const down: [boolean, boolean] = [false, false];
    expect(classify(ev(1, 'Highland Warband are routing!'), down)).toMatchObject({ tone: 'routine', icon: null });
    expect(classify(ev(0, 'Your army is broken!'), down)).toMatchObject({ tone: 'end' });
    expect(down).toEqual([false, false]);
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

  it('puts the newest line on top and drops the oldest when full', () => {
    const m = new LogModel();
    for (const t of ['a', 'b', 'c', 'd', 'e']) m.push(line(t), 0, 4);
    expect(m.entries.map(e => e.line.text)).toEqual(['e', 'd', 'c', 'b']);
  });
});
