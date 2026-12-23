// Browsers with their own storage and signal, playing against the real Worker and the real database engine.
import { OLD_KEY } from '../../src/saves/bring';
import type { Disk } from '../../src/saves/shelf';
import { Saves } from '../../src/saves/store';
import type { CampaignState, SaveFile, SaveMeta } from '../../src/shared/campaign';
import type { Browser, Person, World } from '../worker/live';

/** localStorage, with a size and a way to refuse everything. */
export class FakeDisk implements Disk {
  readonly m = new Map<string, string>();
  room = 5_000_000;
  blocked = false;
  private check(): void { if (this.blocked) throw new Error('SecurityError'); }
  get length(): number { this.check(); return this.m.size; }
  key(i: number): string | null { this.check(); return [...this.m.keys()][i] ?? null; }
  getItem(k: string): string | null { this.check(); return this.m.get(k) ?? null; }
  removeItem(k: string): void { this.check(); this.m.delete(k); }
  setItem(k: string, v: string): void {
    this.check();
    let used = k.length + v.length;
    for (const [a, b] of this.m) if (a !== k) used += a.length + b.length;
    if (used > this.room) throw new Error('QuotaExceededError');
    this.m.set(k, v);
  }
  /** Fills it up, so that only `left` letters are free. */
  fill(left: number): void { this.room = left; for (const [k, v] of this.m) this.room += k.length + v.length; }
}

/** `lost`: the request arrives, the answer does not, as when a phone goes to sleep in the middle. */
export type Signal = 'on' | 'off' | 'lost' | 'hotel' | 'broken';
export type Choice = 'mine' | 'theirs' | 'both';

/** One open page. Two pages on one device share its storage and its sign-in. */
export class Page {
  readonly timers: (() => void)[] = [];
  readonly asked: [mine: SaveMeta, theirs: SaveMeta][] = [];
  /** What the player answers. Null leaves the question open. */
  answer: Choice | null = null;
  give: ((c: Choice) => void) | null = null;
  readonly store: Saves;
  constructor(readonly on: Device) {
    this.store = new Saves({
      disk: on.disk, fetch: (u, i) => on.fetch(u, i), nowMs: () => on.world.time,
      later: (f, ms) => { if (!ms) { const t = setTimeout(f, 0); return () => clearTimeout(t); } this.timers.push(f); return () => { const i = this.timers.indexOf(f); if (i >= 0) this.timers.splice(i, 1); }; },
    });
    this.store.onConflict((mine, theirs) => { this.asked.push([mine, theirs]); return this.answer ? Promise.resolve(this.answer) : new Promise(r => { this.give = r; }); });
  }
  save(id: string, turn: number, o: Partial<SaveFile> = {}): Promise<void> { return this.store.save(saveOf(id, turn, this.on.world.time, o)); }
  /** Id, turn and whether it waits, newest first. */
  async see(): Promise<string[]> { return (await this.store.list()).map(l => `${l.name ?? l.id} t${l.summary.turn}${l.waiting ? ' waiting' : ''}`); }
}

export const saveOf = (id: string, turn: number, at: number, o: Partial<SaveFile> = {}): Omit<SaveFile, 'rev'> => ({
  id, campaign: 'c1', kind: 'auto', format: 1, savedAt: new Date(at - 1e6 + turn * 1000).toISOString(), summary: { faction: 'basin', turn, regions: 5, won: 0, lost: 0 }, state: { turn, seed: 1 } as CampaignState, ...o,
});

export class Device {
  readonly disk = new FakeDisk();
  signal: Signal = 'on';
  readonly sent: string[] = [];
  constructor(readonly world: World, public browser: Browser) {}
  open(): Page { return new Page(this); }
  /** A page of whoever is signed in, past its title screen. */
  async page(): Promise<Page> { const p = this.open(); await p.store.me(); await quiet(); return p; }
  async signIn(who: Person): Promise<void> { await this.browser.signIn(who); }
  async fetch(url: string, init: RequestInit): Promise<Response> {
    open++;
    try { return await this.answer(url, init); } finally { open--; }
  }
  private async answer(url: string, init: RequestInit): Promise<Response> {
    const { signal } = this;
    this.sent.push(`${init.method} ${url}`);
    if (signal === 'off') throw new TypeError('Failed to fetch');
    if (signal === 'hotel') return new Response('<h1>Welcome to our hotel</h1>');
    if (signal === 'broken') return new Response('{"error":"Something went wrong on the server. Try again."}', { status: 500 });
    const r = await this.browser.send(init.method!, url, init.body ? JSON.parse(String(init.body)) : undefined, init.headers as Record<string, string>);
    if (signal === 'lost') throw new TypeError('The network connection was lost.');
    return r;
  }
  /** The saves of the old store of the screens. */
  putOld(...s: Omit<SaveFile, 'rev'>[]): void { this.disk.setItem(OLD_KEY, JSON.stringify(s.map(x => ({ ...x, rev: 0 })))); }
}

let open = 0;
/** Until every request that was started has been answered and dealt with. */
export async function quiet(): Promise<void> { for (let idle = 0; idle < 5; idle = open ? 0 : idle + 1) await new Promise(r => setTimeout(r, 1)); }
