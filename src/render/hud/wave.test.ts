import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BattleState, SimApi, Unit } from '../../shared/battle';
import { waveCount, waveNames, waveOf, waveSaid, type Wave } from './wave';

const u = (name: string, side = 0): Unit => ({ name, side }) as unknown as Unit;
const mine = [u('Legion I'), u('Legion II'), u('Legion III')], his = [u('Wolf Warband', 1)];
const sim = (wave: Wave | null, over: Partial<BattleState> = {}, asked: (readonly Unit[])[] = []): Pick<SimApi, 'nextWave' | 'S'> =>
  ({ S: { started: true, over: false, aiSides: [false, true], units: [...mine, ...his], ...over } as unknown as BattleState, nextWave: us => { asked.push(us); return wave; } });
const wave: Wave = { out: [mine[0]!], in: [mine[1]!, mine[2]!] };

describe('the Next wave button (#319)', () => {
  it('is there only when the rule names somebody, and asks for his own army', () => {
    const asked: (readonly Unit[])[] = [];
    expect(waveOf(sim(wave, {}, asked), 0)).toBe(wave); expect(asked).toEqual([mine]);
    expect(waveOf(sim(null), 0)).toBeNull();
    expect(waveOf(sim({ out: [], in: [] }), 0)).toBeNull();
    expect(waveOf({ S: sim(wave).S }, 0)).toBeNull(); // a sim without the rule
  });
  it('is gone before the battle, after it, and while the AI has his army', () => {
    for (const s of [{ started: false }, { over: true }, { aiSides: [true, true] as const }]) expect(waveOf(sim(wave, s), 0)).toBeNull();
  });
  it('says how many go out and in, and who', () => {
    expect(waveCount(wave)).toBe('1 out, 2 in'); expect(waveCount({ out: [], in: [mine[1]!] })).toBe('0 out, 1 in');
    expect(waveNames(wave)).toBe('\nOut\tLegion I\nIn\tLegion II, Legion III');
    expect(waveSaid(wave)).toBe('Next wave: Legion I out, Legion II and Legion III in');
    expect(waveSaid({ out: [], in: mine })).toBe('Next wave: 3 units in');
  });
  it('hangs on the minimap, which stays clear of the orders, hidden until it is needed, and 48 pixels high or more', () => {
    const html = readFileSync('src/render/page/battle.html', 'utf8'), css = readFileSync('src/render/page/battle.css', 'utf8');
    expect(/<div id="mm" [^\n]*<button id="oWave"[^>]* hidden/.test(html)).toBe(true);
    expect(Number(/#oWave\{[^}]*min-height:(\d+)px/.exec(css)?.[1])).toBeGreaterThanOrEqual(48);
  });
});
