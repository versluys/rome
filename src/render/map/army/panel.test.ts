// The panel on a phone (#303): what is on it when it is small, what makes it small, and the height it goes by.
// Its real size at 844 x 390, 844 x 330 and 667 x 320 is measured in a browser, with a ten-unit army and a city.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fitVisible } from '..';
import { sideHtml, smallState, swipe, wasFolded, wordsHtml, type PanelState } from './panel';

const words = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const idle: PanelState = { name: 'General Aurelio', note: '576 men in 10 units', left: 24, allowance: 24, lines: [], help: 'Tap a hex.' };
const way: PanelState = { ...idle, note: undefined, brief: '576 men', title: 'Attack Antelope', facts: [{ text: 'Will fight', tip: 'A garrison always fights.', more: true }, { text: 'Arrives this turn, 8.7 movement', tip: 'Road all the way.' }], march: 'Attack' };

describe('the small panel', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('has the army, its men, its movement and the way, with the order when there is one', () => {
    expect(words(wordsHtml(smallState(idle)))).toBe('General Aurelio 576 men in 10 units, 24.0 of 24 movement');
    expect(words(wordsHtml(smallState(way)))).toBe('Attack Antelope General Aurelio, 576 men, 24.0 movement Arrives this turn, 8.7 movement');
    expect(sideHtml(way, true, true, true)).toContain('A garrison always fights.');
    expect(words(sideHtml(idle, true, true, true))).toBe('');
    expect(words(sideHtml(way, true, true, true))).toBe('Attack');
    // An enemy beside him is one tap away on the small panel too, the other orders are on the open one.
    const beside = { ...idle, acts: [{ id: 'go:1,1', label: 'Attack General Theron', main: true }, { id: 'join:2', label: 'Join with Captain Valerio' }] };
    expect(words(sideHtml(beside, true, true, true))).toBe('Attack General Theron');
    expect(words(sideHtml(beside, true, true, false))).toBe('Done');
    // One of his own keeps every press on the map, so Deselect is there on both and beside every order.
    for (const small of [true, false]) for (const s of [idle, way]) expect(words(sideHtml({ ...s, held: true }, true, true, small))).toMatch(/(^| )Deselect$/);
    // Hold is on both, and what he is doing stands before his men, so it takes no line (#301).
    const holds = { ...idle, state: { text: 'Holding', tip: 'He does not run.' }, acts: [{ id: 'hold', label: 'Stop holding', small: true as const }, { id: 'join:2', label: 'Join with Captain Valerio' }] };
    expect(words(wordsHtml(smallState(holds)))).toBe('General Aurelio Holding, 576 men in 10 units, 24.0 of 24 movement');
    expect(words(sideHtml(holds, true, true, true))).toBe('Stop holding');
    expect(sideHtml(holds, true, true, true)).toContain('He does not run.'); expect(wordsHtml(holds)).toContain('data-tip="He does not run."');
    expect(sideHtml(idle, true, true, true)).toContain('The arrow makes this small and opens it again');
    expect(sideHtml(idle, true, false)).not.toContain('arrow');
  });

  it('comes first, and then stays as he left it', () => {
    let kept: string | null = null;
    vi.stubGlobal('localStorage', { getItem: () => kept });
    expect(wasFolded()).toBe(true);
    kept = 'open'; expect(wasFolded()).toBe(false);
    kept = 'small'; expect(wasFolded()).toBe(true);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('private'); } });
    expect(wasFolded()).toBe(true);
  });

  it('follows a swipe down and up, and no tap or sideways scroll', () => {
    expect([swipe(4, 60), swipe(-10, -50), swipe(2, 6), swipe(80, 30), swipe(-60, 5), swipe(30, 32)]).toEqual(['small', 'open', null, null, null, null]);
  });
});

it('the map is as high as what can be seen, with the bars of the browser or without, and not while it is zoomed', () => {
  const set = new Map<string, string>(), root = { style: { setProperty: (k: string, v: string) => { set.set(k, v); } } } as unknown as HTMLElement;
  fitVisible(root, { height: 330, offsetTop: 0, scale: 1 }); expect(set.get('--seen')).toBe('330px');
  fitVisible(root, { height: 390, offsetTop: 12, scale: 1 }); expect([set.get('--seen'), set.get('--seen-top')]).toEqual(['390px', '12px']);
  fitVisible(root, { height: 150, offsetTop: 80, scale: 2.2 }); expect(set.get('--seen')).toBe('390px');
  fitVisible(root, null); expect(set.get('--seen')).toBe('390px');
});
