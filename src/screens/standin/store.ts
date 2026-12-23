// TEMPORARY. Saves kept only in this browser, until src/saves/ exists (#250, Server). Delete this file then.
// It sends nothing, so it never finds a conflict and nothing waits to be sent.
import type { ApiError, Me, SaveFile, SaveMeta, SaveStore } from '../../shared/campaign';

const KEY = 'sierra.standin.saves';
type Shelf = Pick<Storage, 'getItem' | 'setItem'>;

export class BrowserStore implements SaveStore {
  constructor(private readonly shelf: Shelf = localStorage, private readonly get: (url: string) => Promise<Response> = u => fetch(u, { cache: 'no-store' })) {}

  private read(): SaveFile[] {
    try { const v = JSON.parse(this.shelf.getItem(KEY) ?? '[]') as unknown; return Array.isArray(v) ? (v as SaveFile[]) : []; } catch { return []; }
  }
  private write(all: readonly SaveFile[]): void {
    try { this.shelf.setItem(KEY, JSON.stringify(all)); } catch { throw new Error('This browser has no room left for saves, or does not allow them. Delete an old save and try again.'); }
  }

  async me(): Promise<Me> {
    const r = await this.get('/api/me');
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as ApiError | null)?.error ?? 'The server did not answer.');
    return (await r.json()) as Me;
  }
  async list(): Promise<readonly (SaveMeta & { readonly waiting: boolean })[]> { return this.read().map(({ state: _, ...m }) => ({ ...m, waiting: false })); }
  async load(id: string): Promise<SaveFile> {
    const f = this.read().find(x => x.id === id);
    if (!f) throw new Error('That save is not in this browser any more.');
    return f;
  }
  async save(s: Omit<SaveFile, 'rev'>): Promise<void> { this.write([{ ...s, rev: 0 }, ...this.read().filter(x => x.id !== s.id)]); }
  async remove(id: string): Promise<void> { this.write(this.read().filter(x => x.id !== id)); }
  onConflict(): void { /* One browser cannot disagree with itself. */ }
}
