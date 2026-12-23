// The saves in this browser. Each one has a key of its own in localStorage (the browser's small store for a
// site, about 5 MB), so two tabs that write two saves never touch each other's. A key is written whole or not
// at all. The keys hold the player's number, so one player's saves are never read for another.
import type { CampaignState, SaveMeta } from '../shared/campaign';

export type Disk = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

export interface Kept {
  /** `rev` is the server's copy this one was based on, 0 when there was none. */
  readonly meta: SaveMeta;
  /** As it was saved, in the format it was saved in. Missing once the player has deleted the save. */
  readonly state?: CampaignState;
  /** Random, new with every change. */
  readonly stamp: string;
  /** Not on the server yet. */
  readonly waiting: boolean;
  /** Stamps of the copies this one came from since the server last answered. Finding one of them there is no conflict. */
  readonly past: readonly string[];
  /** Another save that has to reach the server first, or a copy of it would be lost. */
  readonly after?: string;
}
/** Deleted by the player, and the server does not know yet. */
export const isGone = (k: Kept): boolean => k.state === undefined;

/** Whose saves they are when nobody is signed in: PR previews, and a site whose sign-in is not set up. */
export const NOBODY = 'here';
const PREFIX = 'sierra.save.';

/** A copy of what is kept, or null when it cannot be read. What cannot be read is left alone, never deleted. */
function read(text: string | null): Kept | null {
  try {
    const k = JSON.parse(text ?? 'null') as Kept | null;
    return k && typeof k.meta?.id === 'string' && typeof k.meta.summary === 'object' && typeof k.stamp === 'string' && Array.isArray(k.past) ? k : null;
  } catch { return null; }
}

export class Shelf {
  /** Saves the browser refused to keep. They last as long as this page. */
  private readonly loose = new Map<string, string>();
  constructor(private readonly disk: Disk | null, readonly owner: string) {}

  private key(id: string): string { return `${PREFIX}${this.owner}.${id}`; }
  private onDisk(key: string): string | null { try { return this.disk?.getItem(key) ?? null; } catch { return null; } }
  private keys(): string[] {
    const out: string[] = [];
    try { for (let i = 0; i < (this.disk?.length ?? 0); i++) { const k = this.disk!.key(i); if (k?.startsWith(PREFIX)) out.push(k); } } catch { /* The browser allows no storage. */ }
    return out;
  }

  get(id: string): Kept | null { return read(this.loose.get(id) ?? this.onDisk(this.key(id))); }
  all(): Kept[] {
    const mine = this.key(''), ids = new Set([...this.loose.keys(), ...this.keys().filter(k => k.startsWith(mine)).map(k => k.slice(mine.length))]);
    return [...ids].map(id => this.get(id)).filter(k => k !== null);
  }

  /** False when the browser refused. The save is then held by this page only. */
  put(k: Kept): boolean {
    const { id } = k.meta, text = JSON.stringify(k);
    if (this.write(this.key(id), text)) { this.loose.delete(id); return true; }
    this.loose.set(id, text);
    return false;
  }
  drop(id: string): void {
    this.loose.delete(id);
    try { this.disk?.removeItem(this.key(id)); } catch { /* Then it was not there either. */ }
  }

  /** When the store is full, copies that the server has make room, the oldest first. Nothing else is ever dropped. */
  private write(key: string, text: string): boolean {
    const { disk } = this;
    if (!disk) return false;
    let spare: string[] | null = null;
    for (;;) {
      try { disk.setItem(key, text); return true; } catch { /* Full, or not allowed. */ }
      spare ??= this.keys().filter(k => k !== key && !k.startsWith(`${PREFIX}${NOBODY}.`)).map(k => ({ k, v: read(this.onDisk(k)) }))
        .filter(x => x.v && !x.v.waiting).sort((a, b) => (a.v!.meta.savedAt < b.v!.meta.savedAt ? 1 : -1)).map(x => x.k);
      const oldest = spare.pop();
      if (!oldest) return false;
      try { disk.removeItem(oldest); } catch { return false; }
    }
  }
}
