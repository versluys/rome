import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOTKEYS, digit, hotkeyFor } from './keyboard';

type Mods = Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey', boolean>>;

/** The row a keydown goes to. The handler passes e.key, lower-cased when it is one character. */
const press = (key: string, code = '', mods: Mods = {}) => {
  const e = { key, code, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods } as unknown as KeyboardEvent;
  return hotkeyFor(key.length === 1 ? key.toLowerCase() : key, e);
};

describe('hotkey table', () => {
  it('maps the main keys to the rows that name them', () => {
    expect(press('h')?.does).toBe('Halt');
    expect(press(' ')?.does).toBe('Pause or resume');
    expect(press('z')?.does).toBe('Fire at will');
    expect(press('Escape')?.keys).toBe('Esc');
    expect(press('?')?.keys).toBe('? or F1');
    expect(press('+')?.keys).toBe('+ / -');
    expect(press('-')?.keys).toBe('+ / -');
  });

  it('recalls groups with a digit and saves them with Shift or Ctrl', () => {
    expect(press('3', 'Digit3')?.keys).toBe('1 to 9');
    expect(press('#', 'Digit3', { shiftKey: true })?.keys).toBe('Shift+1 to 9');
    expect(press('3', 'Digit3', { ctrlKey: true })?.keys).toBe('Shift+1 to 9');
    expect(digit({ code: 'Numpad7' })).toBe(7);
    expect(digit({ code: 'Digit0' })).toBe(0);
  });

  it('lets browser shortcuts through', () => {
    expect(press('h', 'KeyH', { ctrlKey: true })).toBeUndefined();
    expect(press('r', 'KeyR', { metaKey: true })).toBeUndefined();
    expect(press('Tab', 'Tab', { altKey: true })).toBeUndefined();
  });

  it('does not claim the camera keys, which are read as held keys', () => {
    for (const k of ['w', 'a', 's', 'd', 'q', 'e']) expect(press(k), k).toBeUndefined();
  });

  it('lists each key once', () => {
    const seen = new Set<string>();
    for (const h of HOTKEYS) for (const k of h.keys.length === 1 ? [h.keys] : h.keys.split(/,\s*|\s+or\s+|\s*\/\s*/)) {
      expect(seen.has(k), `${k} is listed twice`).toBe(false);
      seen.add(k);
    }
  });

  it('names only buttons that exist on the battle page', () => {
    const html = readFileSync('src/render/page/battle.html', 'utf8');
    for (const h of HOTKEYS) for (const id of h.buttons ?? []) expect(html, id).toContain(`id="${id}"`);
  });
});
