// Hotkeys, defined once in HOTKEYS: the keyboard handler, the controls overlay (help.ts) and the
// hints on the order buttons all read this table, so they cannot disagree.
//
// The keyboard works the same in both profiles: a keyboard plugged into an iPad gets the same keys
// as a desktop. Keys never fire while a text field has focus or the playtest briefing or survey is
// open. Orders and selection keys wait until the battle has begun or the player sets up his army. Browser shortcuts with Ctrl, Cmd
// or Alt pass through unless a row below claims them.
import type { BattleActions } from './actions';
import { whileOpen } from '../page';
import type { Selection } from '../selection';

export type HotkeySection = 'Orders' | 'Selection' | 'Camera' | 'Battle';

export interface Hotkey {
  readonly section: HotkeySection;
  /** How the key is written in the overlay and in the buttons' tooltips. */ readonly keys: string;
  /** What it does, in a few words. */ readonly does: string;
  /** Short label printed on the order buttons in the desktop profile (defaults to keys). */ readonly tag?: string;
  /** Buttons that do the same thing. */ readonly buttons?: readonly string[];
  /** Does this keydown belong to the row? k is e.key, lower-cased if it is one character. */ readonly match?: (k: string, e: KeyboardEvent) => boolean;
  readonly run?: (c: KeyContext, e: KeyboardEvent) => void;
  /** Held down rather than pressed: the camera keys, read every frame. */ readonly held?: boolean;
  /** Repeats while held (zoom keys). */ readonly repeat?: boolean;
}

export interface KeyContext {
  readonly act: BattleActions; readonly sel: Selection;
  /** The battle has begun and the start screen is closed: orders and selection keys work. */ live(): boolean;
  /** The playtest briefing or survey is open: no hotkeys at all. */ blocked(): boolean;
  helpOpen(): boolean; toggleHelp(): void; closeHelp(): void;
  /** The formation preset menu is open. */ formationOpen(): boolean;
  /** Apply the n-th formation preset (1 based) from the menu. */ preset(n: number): void;
  /** A post-battle replay is playing (issue #71). */ replaying?(): boolean;
  /** Leave the replay, back to the results. */ leaveReplay?(): void;
  /** Setting up (#124): put back the units he holds. False when he holds none. */ dropHeld?(): boolean;
  /** The full battlefield map is open. */ mapOpen?(): boolean;
  /** The player stands inside a unit (#227). */ firstPerson?(): boolean;
  /** Under generals (#369): a number stands for an army. True when it was one. */ army?(n: number): boolean;
  /** Escape lets go of the army he has picked. True when there was one. */ dropArmy?(): boolean;
  /** A campaign battle: Escape opens the menu when there is nothing left to close (#253). */ menu?(): void;
}

const plain = (e: KeyboardEvent): boolean => !e.ctrlKey && !e.metaKey && !e.altKey;
const key = (...ks: string[]) => (k: string, e: KeyboardEvent): boolean => plain(e) && ks.includes(k);
/** The digit 1 to 9 a key stands for, from its physical key, so Shift and keyboard layout do not matter; 0 if none. */
export const digit = (e: Pick<KeyboardEvent, 'code'>): number => { const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); return m ? Number(m[1]) : 0; };

/** Sections whose keys wait until the battle has begun. */
const LIVE_ONLY: readonly HotkeySection[] = ['Orders', 'Selection'];

export const HOTKEYS: readonly Hotkey[] = [
  // Orders to the selected units
  { section: 'Orders', keys: 'H', does: 'Halt', buttons: ['oHalt'], match: key('h'), run: c => c.act.halt() },
  { section: 'Orders', keys: 'T', does: 'Run on or off', buttons: ['oRun'], match: key('t'), run: c => c.act.toggleRun() },
  { section: 'Orders', keys: 'V', does: 'Guard: hold the line, never chase', buttons: ['oGuard'], match: key('v'), run: c => c.act.toggleGuard() },
  { section: 'Orders', keys: 'L', does: 'Loose order', buttons: ['oLoose'], match: key('l'), run: c => c.act.toggleLoose() },
  { section: 'Orders', keys: 'X', does: 'Testudo, shield wall or phalanx', buttons: ['oTest', 'oWall', 'oPhx'], match: key('x'), run: c => c.act.toggleSpecial() },
  { section: 'Orders', keys: 'Z', does: 'Fire at will', buttons: ['oFire'], match: key('z'), run: c => c.act.toggleFireAtWill() },
  { section: 'Orders', keys: 'C', does: 'Skirmish: missile units fall back from melee', buttons: ['oSkirm'], match: key('c'), run: c => c.act.toggleSkirmish() },
  { section: 'Orders', keys: 'R', does: 'Captain rallies routing units near him', buttons: ['oRally'], match: key('r'), run: c => c.act.rally() },
  { section: 'Orders', keys: 'N', does: 'Next wave at a gate: tired units out, fresh ones in', buttons: ['oWave'], match: key('n'), run: c => c.act.nextWave() },
  { section: 'Orders', keys: ']', does: 'Wider: more men in the front rank', buttons: ['oWide'], match: key(']'), run: c => c.act.wider() },
  { section: 'Orders', keys: '[', does: 'Deeper: more ranks', buttons: ['oDeep'], match: key('['), run: c => c.act.deeper() },
  { section: 'Orders', keys: ',', does: 'Turn left 45 degrees', buttons: ['oTL'], match: key(',', '<'), run: c => c.act.turnLeft() },
  { section: 'Orders', keys: '.', does: 'Turn right 45 degrees', buttons: ['oTR'], match: key('.', '>'), run: c => c.act.turnRight() },
  { section: 'Orders', keys: 'B', does: 'Formation presets for two or more units', buttons: ['oForm'], match: key('b'), run: c => { if (c.sel.ready().length >= 2 || c.formationOpen()) c.act.toggleFormationMenu(); } },
  { section: 'Orders', keys: '1, 2, 3', does: 'With the formation menu open: battle line, double line, missiles forward',
    match: (_k, e) => plain(e) && !e.shiftKey && digit(e) >= 1 && digit(e) <= 3 && formationMenuOpen(), run: (c, e) => c.preset(digit(e)) },
  { section: 'Orders', keys: 'G', does: 'Group or ungroup the selected units', buttons: ['oGroup'], match: key('g'), run: c => { if (c.sel.ready().length) c.act.toggleGroup(); } },
  // Selection
  { section: 'Selection', keys: 'Ctrl+A', tag: 'Ctrl A', does: 'Select the whole army', buttons: ['oAll'], match: (k, e) => (e.ctrlKey || e.metaKey) && !e.altKey && k === 'a', run: c => c.act.selectAll() },
  { section: 'Selection', keys: 'Esc', does: 'Close this list, the menus and the map, leave first person, or clear the selection', buttons: ['oNone'], match: k => k === 'Escape',
    run: c => {
      if (c.helpOpen()) { c.closeHelp(); return; }
      if (c.dropHeld?.() || c.dropArmy?.()) return;
      if (c.formationOpen()) { c.act.closeFormationMenu(); return; }
      if (c.firstPerson?.()) { if (c.mapOpen?.()) c.act.closeFullMap(); else c.act.leaveFirstPerson(); return; }
      if (c.replaying?.()) { if (c.mapOpen?.()) c.act.closeFullMap(); else c.leaveReplay?.(); return; }
      if (c.menu && !c.mapOpen?.() && !c.sel.size) { c.menu(); return; }
      c.act.closeFullMap(); c.act.selectNone();
    } },
  { section: 'Selection', keys: 'Tab / Shift+Tab', does: 'Next or previous unit', match: (k, e) => k === 'Tab' && plain(e), run: (c, e) => c.act.cycleUnit(e.shiftKey ? -1 : 1) },
  { section: 'Selection', keys: '1 to 9', does: 'Select a saved group; press twice to fly there. In a grand battle 1, 2 and 3 pick an army', match: (_k, e) => plain(e) && !e.shiftKey && digit(e) > 0, run: (c, e) => { if (!c.army?.(digit(e))) c.act.recallGroup(digit(e)); } },
  { section: 'Selection', keys: 'Shift+1 to 9', does: 'Save the selection as group 1 to 9 (Ctrl works too where the browser allows it)',
    match: (_k, e) => (e.ctrlKey || e.metaKey || e.shiftKey) && !e.altKey && digit(e) > 0, run: (c, e) => c.act.saveGroup(digit(e)) },
  // Camera
  { section: 'Camera', keys: 'W A S D or arrows', does: 'Move the map. In first person, A and D turn your head', held: true },
  { section: 'Camera', keys: 'Q / E', does: 'Rotate the view', held: true },
  { section: 'Camera', keys: 'Page Up / Page Down', does: 'Zoom in or out', repeat: true, match: key('PageUp', 'PageDown'), run: (c, e) => c.act.zoom(1, e.key === 'PageUp' ? 1.25 : 0.8) },
  { section: 'Camera', keys: 'F', does: 'Fly to the selected units', buttons: ['oFocus'], match: key('f'), run: c => { if (c.sel.size) c.act.focusSelection(); } },
  { section: 'Camera', keys: 'I', does: 'First person: stand in the selected unit, and back again', buttons: ['oFpv'], match: key('i'), run: c => c.act.toggleFirstPerson() },
  { section: 'Camera', keys: 'Home', does: 'Back to the starting view', match: key('Home'), run: c => c.act.resetCamera() },
  { section: 'Camera', keys: 'M', does: 'Full battlefield map', buttons: ['mmBig'], match: key('m'), run: c => c.act.toggleFullMap() },
  // Battle
  { section: 'Battle', keys: 'Space', does: 'Pause or resume', buttons: ['spPause'], match: (k, e) => plain(e) && k === ' ', run: c => c.act.togglePause() },
  { section: 'Battle', keys: '+ / -', does: 'Faster or slower (1x, 2x, 4x)', match: (k, e) => plain(e) && ['+', '=', '-', '_'].includes(k),
    run: (c, e) => c.act.speedStep(e.key === '-' || e.key === '_' ? -1 : 1) },
  { section: 'Battle', keys: 'Esc in a replay', does: 'Leave the replay, back to the results' },
  { section: 'Battle', keys: '? or F1', does: 'This list of controls', buttons: ['bKeys'], match: k => k === '?' || k === 'F1', run: c => c.toggleHelp() },
];

function formationMenuOpen(): boolean { if (typeof document === 'undefined') return false; const m = document.getElementById('fmenu'); return !!m && !m.classList.contains('hide'); }

/** The first row that claims this keydown, or undefined. */
export function hotkeyFor(k: string, e: KeyboardEvent): Hotkey | undefined {
  return HOTKEYS.find(h => h.match && h.run && h.match(k, e));
}

/** Camera keys held down, read every frame. */
const HELD = ['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'];

function typing(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && !!el.tagName && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

/** Add each row's key to its buttons' tooltips, and a data-key the desktop CSS prints on the button. */
export function labelButtons(): void {
  for (const h of HOTKEYS) for (const id of h.buttons ?? []) {
    const b = document.getElementById(id); if (!b) continue;
    const base = b.dataset.base ?? b.dataset.tip ?? '';
    b.dataset.base = base; b.dataset.name ??= b.textContent?.trim() ?? '';
    b.dataset.tip = (base || h.does) + ' (' + h.keys + ')';
    b.dataset.key = h.tag ?? h.keys;
  }
  document.querySelectorAll<HTMLElement>('[data-pre]').forEach((b, i) => { b.dataset.key = String(i + 1); b.dataset.tip = `Press ${i + 1} while this menu is open`; });
}

export interface Keyboard { frame(dt: number): void }

export function installKeyboard(c: KeyContext): Keyboard {
  const held = new Set<string>();
  window.addEventListener('keydown', e => {
    if (typing(e.target) || c.blocked()) return;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    // The controls list is open: only its own keys work.
    if (c.helpOpen() && k !== 'Escape' && k !== '?' && k !== 'F1') return;
    if (plain(e) && HELD.includes(k.toLowerCase())) { held.add(k.toLowerCase()); e.preventDefault(); return; }
    const h = hotkeyFor(k, e);
    if (!h || !h.run) return;
    e.preventDefault();
    if (LIVE_ONLY.includes(h.section) && !c.live() && k !== 'Escape') return;
    if (!e.repeat || h.repeat) h.run(c, e);
  }, whileOpen());
  // A focused button would also click on Space's keyup; Space is the pause key here.
  window.addEventListener('keyup', e => {
    held.delete(e.key.toLowerCase());
    if (e.key === ' ' && !typing(e.target) && !c.blocked()) e.preventDefault();
  }, whileOpen());
  window.addEventListener('blur', () => held.clear(), whileOpen());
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
