// The save routes, as the browser calls them. Only an answer that is clearly the game's own counts as one: a
// hotel's sign-in page also answers 200.
import type { ApiError, SaveConflict } from '../shared/campaign';
import { PLAYER_HEADER, type SentFile, type SentMeta, type SignedMe } from './wire';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type Answer<T> =
  | { readonly kind: 'ok'; readonly value: T }
  /** The server has another copy than the one ours was based on. */
  | { readonly kind: 'other'; readonly current: SentMeta }
  /** It is not there. */
  | { readonly kind: 'gone' }
  /** Not signed in, or not allowed. The rest would be answered the same way. */
  | { readonly kind: 'shut'; readonly why: string }
  /** The server does not take this save, and will not later either. */
  | { readonly kind: 'refused'; readonly why: string }
  /** No signal, or the server is in trouble. Later is another chance. */
  | { readonly kind: 'silent'; readonly why: string };

const WAIT_MS = 10_000, WAIT_SEND_MS = 45_000;
/** The browser finishes a request of up to 64 KB even when the page is closed or the phone goes to sleep. */
const KEEPALIVE_MAX = 60_000;
export const NO_ANSWER = 'No answer from the server. Check the signal and try again.';

const isMeta = (v: unknown): v is SentMeta => { const m = v as SentMeta | null; return typeof m === 'object' && m !== null && typeof m.id === 'string' && Number.isInteger(m.rev) && m.rev > 0 && typeof m.summary === 'object' && typeof m.savedAt === 'string'; };
const STATUSES: readonly string[] = ['waiting', 'player', 'admin', 'removed', 'out', 'test'];

export class Server {
  constructor(private readonly fetch: Fetch) {}

  private async ask<T>(method: string, path: string, good: (v: unknown) => v is T, o: { player?: string; body?: string } = {}): Promise<Answer<T>> {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), o.body ? WAIT_SEND_MS : WAIT_MS);
    let r: Response, said: unknown;
    try {
      r = await this.fetch(path, {
        method, cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: stop.signal,
        headers: { ...(o.player && { [PLAYER_HEADER]: o.player }), ...(o.body && { 'Content-Type': 'application/json' }) },
        ...(o.body && { body: o.body, keepalive: new Blob([o.body]).size < KEEPALIVE_MAX }),
      });
      said = r.status === 204 ? null : await r.json();
    } catch { return { kind: 'silent', why: NO_ANSWER }; } finally { clearTimeout(timer); }
    if (r.ok && good(said)) return { kind: 'ok', value: said };
    const current = (said as SaveConflict | null)?.current, error = (said as ApiError | null)?.error;
    if (r.status === 409 && isMeta(current)) return { kind: 'other', current };
    if (typeof error !== 'string' || !error) return { kind: 'silent', why: NO_ANSWER };
    if (r.status === 401 || r.status === 403) return { kind: 'shut', why: error };
    if (r.status === 404 || r.status === 410) return { kind: 'gone' };
    return { kind: r.status >= 400 && r.status < 500 && r.status !== 429 ? 'refused' : 'silent', why: error };
  }

  me(): Promise<Answer<SignedMe>> { return this.ask('GET', '/api/me', (v): v is SignedMe => STATUSES.includes((v as SignedMe | null)?.status ?? '')); }
  list(player: string): Promise<Answer<SentMeta[]>> { return this.ask('GET', '/api/saves', (v): v is SentMeta[] => Array.isArray(v) && v.every(isMeta), { player }); }
  load(player: string, id: string): Promise<Answer<SentFile>> { return this.ask('GET', `/api/saves/${id}`, (v): v is SentFile => isMeta(v) && v.id === id && typeof (v as SentFile).state === 'object', { player }); }
  store(player: string, f: SentFile): Promise<Answer<SentMeta>> { return this.ask('PUT', `/api/saves/${f.id}`, (v): v is SentMeta => isMeta(v) && v.id === f.id, { player, body: JSON.stringify(f) }); }
  remove(player: string, id: string, rev: number): Promise<Answer<null>> { return this.ask('DELETE', `/api/saves/${id}?rev=${rev}`, (v): v is null => v === null, { player }); }
}
