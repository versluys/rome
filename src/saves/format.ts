// Saves from older versions of the game (docs/server.md, "Save formats").
import { SAVE_FORMAT, type SaveFile } from '../shared/campaign';

type Loose = Record<string, unknown>;

/**
 * One step for each format that is no longer the newest: UPGRADES[1] turns a save of format 1 into one of
 * format 2, and so on. When SAVE_FORMAT goes up from n to n + 1:
 *   1. Add UPGRADES[n] here. It gets the save's state and returns the new one.
 *   2. Keep a save of format n + 1 as tests/saves/old/format-<n+1>.json. Never change or delete an older one.
 * tests/saves/format.test.ts fails until both are there. A new optional field needs neither.
 */
export const UPGRADES: Readonly<Record<number, (state: Loose) => Loose>> = {};

export const TOO_NEW = 'This save was made by a newer version of the game. Reload this page to get that version, then try again.';
export const BROKEN = 'This save is damaged and cannot be opened. It has not been changed or deleted.';

/** Eric renamed Talassa on Dec 24, 2026. A save holds the names of its armies ("Second Talassa army"), so they are put right when it is opened. */
function renamed(state: Loose): Loose {
  if (!Array.isArray(state.armies)) return state;
  const armies = state.armies as readonly { readonly name?: unknown }[], old = (a: { readonly name?: unknown }) => typeof a?.name === 'string' && a.name.includes('Talassa');
  return armies.some(old) ? { ...state, armies: armies.map(a => (old(a) ? { ...a, name: (a.name as string).replace('Talassa', 'Tallas') } : a)) } : state;
}

/** The save in today's format. Throws in plain words when that cannot be done. The stored save stays as it was. */
export function upgrade(f: SaveFile, now = SAVE_FORMAT, steps = UPGRADES): SaveFile {
  if (!Number.isInteger(f.format) || f.format < 1 || typeof f.state !== 'object' || f.state === null) throw new Error(BROKEN);
  if (f.format > now) throw new Error(TOO_NEW);
  let state = f.state as unknown as Loose;
  try {
    for (let v = f.format; v < now; v++) state = steps[v]!(state);
  } catch { throw new Error(BROKEN); }
  return { ...f, format: now, state: renamed(state) as unknown as SaveFile['state'] };
}
