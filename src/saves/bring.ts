// Saves from before this store existed. Until #250 the screens kept every save of a browser under one key,
// whoever was signed in. They go to the first player who may play in this browser, or stay with nobody in a
// PR preview.
import type { SaveFile } from '../shared/campaign';
import { isGone, NOBODY, Shelf, type Disk } from './shelf';

export const OLD_KEY = 'sierra.standin.saves';

const isSave = (v: unknown): v is SaveFile => { const f = v as SaveFile | null; return typeof f === 'object' && f !== null && /^[\w-]{1,64}$/.test(f.id) && typeof f.savedAt === 'string' && typeof f.summary === 'object' && f.summary !== null && typeof f.state === 'object' && f.state !== null; };

/** True once the save is written on this shelf, so its old place can be cleared. */
function take(shelf: Shelf, f: SaveFile, random: () => string): boolean {
  const there = shelf.get(f.id), same = there && (isGone(there) || there.meta.savedAt === f.savedAt);
  if (same) return shelf.put(there);
  const { state, ...meta } = f, id = there ? random() : f.id; // Another save has this id already: keep both.
  return shelf.put({ meta: { ...meta, id, rev: 0 }, state, stamp: random(), waiting: shelf.owner !== NOBODY, past: [] });
}

/** One save at a time: first written in its new place, then taken from the old one. Anything that is not a save stays where it was. */
export function bringOver(disk: Disk | null, shelf: Shelf, random: () => string): void {
  if (!disk) return;
  try {
    const old = JSON.parse(disk.getItem(OLD_KEY) ?? 'null') as unknown;
    if (Array.isArray(old)) {
      let left: unknown[] = old;
      for (const f of [...old].reverse()) if (isSave(f) && take(shelf, f, random)) {
        left = left.filter(x => x !== f);
        if (left.length) disk.setItem(OLD_KEY, JSON.stringify(left)); else disk.removeItem(OLD_KEY);
      }
    }
  } catch { /* Not readable, or no storage. Nothing was taken away. */ }
  if (shelf.owner === NOBODY) return;
  const nobody = new Shelf(disk, NOBODY);
  for (const k of nobody.all()) if (isGone(k) || take(shelf, { ...k.meta, state: k.state! }, random)) nobody.drop(k.meta.id);
}
