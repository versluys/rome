// Hotkeys, defined once in HOTKEYS: the keyboard handler, the controls overlay (help.ts) and the
// hints on the order buttons all read this table, so they cannot disagree.
//
// The keyboard works the same in both profiles: a keyboard plugged into an iPad gets the same keys
// as a desktop. Keys never fire while a text field has focus (the survey), and browser shortcuts
// with Ctrl, Cmd or Alt pass through unless a row below claims them.
import type { BattleActions } from './actions';
import type { Selection } from '../selection';

export type HotkeySection = 'Orders' | 'Selection' | 'Camera' | 'Battle';

export interface Hotkey {
  readonly section: HotkeySection;
  /** How the key is written in the overlay and in button titles. */ readonly keys: string;
  /** What it does, in a few words. */ readonly does: string;
  /** Short label printed on the order buttons in the desktop profile (defaults to keys). */ readonly tag?: string;
  /** Buttons that do the same thing. */ readonly buttons?: readonly string[];
  /** Does this keydown belong to the row? k is e.key, lower-cased if it is one character. */ readonly match?: (k: string, e: KeyboardEvent) => boolean;
  readonly run?: (c: KeyContext, e: KeyboardEvent) => void;
}

export interface KeyContext {
  readonly act: BattleActions; readonly sel: Selection;
  toggleHelp(): void; closeHelp(): void;
}

const plain = (e: KeyboardEvent): boolean => !e.ctrlKey && !e.metaKey && !e.altKey;
const key = (...ks: string[]) => (k: string, e: KeyboardEvent): boolean => plain(e) && ks.includes(k);
const digit = (e: KeyboardEvent): number => { const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); return m ? Number(m[1]) : 0; };

export const HOTKEYS: readonly Hotkey[] = [
  // Orders to the selected units
  { section: 'Orders', keys: 'H', does: 'Halt', buttons: ['oHalt'], match: key('h'), run: c => c.act.halt() },
  { section: 'Orders', keys: 'T', does: 'Run on or off', buttons: ['oRun'], match: key('t'), run: c => c.act.toggleRun() },
  { section: 'Orders', keys: 'V', does: 'Guard: hold the line, never chase', buttons: ['oGuard'], match: key('v'), run: c => c.act.toggleGuard() },
  { section: 'Orders', keys: 'L', does: 'Loose order', buttons: ['oLoose'], match: key('l'), run: c => c.act.toggleLoose() },
  { section: 'Orders', keys: 'X', does: 'Testudo or shield wall', buttons: ['oTest', 'oWall'], match: key('x'), run: c => c.act.toggleSpecial() },
  { section: 'Orders', keys: 'Z', does: 'Fire at will', buttons: ['oFire'], match: key('z'), run: c => c.act.toggleFireAtWill() },
  { section: 'Orders', keys: 'C', does: 'Skirmish: missile units fall back from melee', buttons: ['oSkirm'], match: key('c'), run: c => c.act.toggleSkirmish() },
  { section: 'Orders', keys: 'R', does: 'Captain rallies routing units near him', buttons: ['oRally'], match: key('r'), run: c => c.act.rally() },
  { section: 'Orders', keys: ']', does: 'Wider: more men in the front rank', buttons: ['oWide'], match: key(']'), run: c => c.act.wider() },
  { section: 'Orders', keys: '[', does: 'Deeper: more ranks', buttons: ['oDeep'], match: key('['), run: c => c.act.deeper() },
  { section: 'Orders', keys: ',', does: 'Turn left 45 degrees', buttons: ['oTL'], match: key(',', '<'), run: c => c.act.turnLeft() },
  { section: 'Orders', keys: '.', does: 'Turn right 45 degrees', buttons: ['oTR'], match: key('.', '>'), run: c => c.act.turnRight() },
  { section: 'Orders', keys: 'B', does: 'Formation presets for two or more units', buttons: ['oForm'], match: key('b'), run: c => c.act.toggleFormationMenu() },
  { section: 'Orders', keys: 'G', does: 'Group or ungroup the selected units', buttons: ['oGroup'], match: key('g'), run: c => { if (c.sel.ready().length) c.act.toggleGroup(); } },
  // Selection
  { section: 'Selection', keys: 'Ctrl+A', tag: 'Ctrl A', does: 'Select the whole army', buttons: ['oAll'], match: (k, e) => (e.ctrlKey || e.metaKey) && !e.altKey && k === 'a', run: c => c.act.selectAll() },
  { section: 'Selection', keys: 'Esc', does: 'Clear the selection, close menus and maps', buttons: ['oNone'], match: k => k === 'Escape',
    run: c => { c.act.selectNone(); c.act.closeFullMap(); c.act.closeFormationMenu(); c.closeHelp(); } },
  { section: 'Selection', keys: 'Tab / Shift+Tab', does: 'Next or previous unit', match: (k, e) => k === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey, run: (c, e) => c.act.cycleUnit(e.shiftKey ? -1 : 1) },
  { section: 'Selection', keys: '1 to 9', does: 'Select a saved group; press twice to fly there', match: (_k, e) => plain(e) && !e.shiftKey && digit(e) > 0, run: (c, e) => c.act.recallGroup(digit(e)) },
  { section: 'Selection', keys: 'Ctrl or Shift + 1 to 9', does: 'Save the selection as a group', match: (_k, e) => (e.ctrlKey || e.metaKey || e.shiftKey) && !e.altKey && digit(e) > 0, run: (c, e) => c.act.saveGroup(digit(e)) },
  // Camera
  { section: 'Camera', keys: 'W A S D or arrows', does: 'Pan' },
  { section: 'Camera', keys: 'Q / E', does: 'Rotate' },
  { section: 'Camera', keys: 'Page Up / Page Down', does: 'Zoom in or out', match: key('PageUp', 'PageDown'), run: (c, e) => c.act.zoom(1, e.key === 'PageUp' ? 1.25 : 0.8) },
  { section: 'Camera', keys: 'F', does: 'Fly to the selected units', buttons: ['oFocus'], match: key('f'), run: c => { if (c.sel.size) c.act.focus(c.sel.all()); } },
  { section: 'Camera', keys: 'Home', does: 'Back to the starting view', match: key('Home'), run: c => c.act.resetCamera() },
  { section: 'Camera', keys: 'M', does: 'Full battlefield map', buttons: ['mmBig'], match: key('m'), run: c => c.act.toggleFullMap() },
  // Battle
  { section: 'Battle', keys: 'Space', does: 'Pause or resume', buttons: ['spPause'], match: (k, e) => plain(e) && k === ' ', run: c => c.act.togglePause() },
  { section: 'Battle', keys: '+ / -', does: 'Faster or slower (1x, 2x, 4x)', match: (k, e) => plain(e) && ['+', '=', '-', '_'].includes(k),
    run: (c, e) => c.act.speedStep(e.key === '-' || e.key === '_' ? -1 : 1) },
  { section: 'Battle', keys: '? or F1', does: 'This list of controls', buttons: ['bKeys'], match: k => k === '?' || k === 'F1', run: c => c.toggleHelp() },
];

/** Camera keys held down, read every frame. */
const HELD = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** Add each row's key to its buttons' titles, and a data-key the desktop CSS prints on the button. */
export function labelButtons(): void {
  for (const h of HOTKEYS) for (const id of h.buttons ?? []) {
    const b = document.getElementById(id); if (!b) continue;
    const base = b.dataset.title ?? b.title ?? '';
    b.dataset.title = base;
    b.title = (base || h.does) + ' (' + h.keys + ')';
    b.dataset.key = h.tag ?? h.keys;
  }
}

export interface Keyboard { frame(dt: number): void }

export function installKeyboard(c: KeyContext): Keyboard {
  const held = new Set<string>();
  window.addEventListener('keydown', e => {
    if (typing(e.target)) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (plain(e) && HELD.includes(k.toLowerCase())) held.add(k.toLowerCase());
    for (const h of HOTKEYS) {
      if (!h.match || !h.run || !h.match(k, e)) continue;
      e.preventDefault();
      if (!e.repeat || k === 'PageUp' || k === 'PageDown') h.run(c, e);
      return;
    }
  });
  window.addEventListener('keyup', e => { held.delete(e.key.toLowerCase()); });
  window.addEventListener('blur', () => held.clear());
  return {
    frame(dt) {
      if (!held.size) return;
      let f = 0, r = 0;
      if (held.has('w') || held.has('arrowup')) f++;
      if (held.has('s') || held.has('arrowdown')) f--;
      if (held.has('d') || held.has('arrowright')) r++;
      if (held.has('a') || held.has('arrowleft')) r--;
      if (held.has('q')) c.act.spin(1.2, dt);
      if (held.has('e')) c.act.spin(-1.2, dt);
      c.act.strafe(f, r, dt);
    },
  };
}
