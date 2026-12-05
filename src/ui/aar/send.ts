// Sends surveys to POST /api/aar and keeps unsent ones on the phone (localStorage) until a
// later load can send them. Response handling follows docs/playtest/README.md.
// Owned by the Render / UI agent.

export const AAR_URL = '/api/aar';

export type SendOutcome =
  /** 201: the issue is open. */
  | { kind: 'sent'; issue: number | null; url: string | null }
  /** 400 (or 413): the server cannot use this body. Resending will not help, so it is dropped. */
  | { kind: 'rejected'; error: string }
  /** 401, 403 or a redirect to the sign-in page: kept; Eric signs in at GET /api/aar. */
  | { kind: 'signin'; status: number }
  /** 502, 503, network error or anything unexpected: kept; retried on the next load. */
  | { kind: 'later'; reason: string };

export type FetchLike = (url: string, init: RequestInit) => Promise<Pick<Response, 'status' | 'type' | 'text'>>;

async function readJson(r: Pick<Response, 'text'>): Promise<Record<string, unknown>> {
  try {
    const v: unknown = JSON.parse(await r.text());
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function sendAar(body: string, fetchFn: FetchLike, url = AAR_URL): Promise<SendOutcome> {
  let r: Awaited<ReturnType<FetchLike>>;
  try {
    r = await fetchFn(url, {
      method: 'POST',
      credentials: 'same-origin',
      redirect: 'manual',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
  } catch {
    return { kind: 'later', reason: 'offline' };
  }
  // A signed-out request is redirected to Cloudflare's sign-in page; with redirect: 'manual'
  // that arrives as an opaque redirect (status 0) rather than a network error.
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) return { kind: 'signin', status: r.status };
  if (r.status === 201) {
    const j = await readJson(r);
    return { kind: 'sent', issue: typeof j.issue === 'number' ? j.issue : null, url: typeof j.url === 'string' ? j.url : null };
  }
  if (r.status === 400 || r.status === 413) {
    const j = await readJson(r);
    return { kind: 'rejected', error: typeof j.error === 'string' ? j.error : `HTTP ${r.status}` };
  }
  if (r.status === 503) return { kind: 'later', reason: 'not set up' };
  if (r.status === 502) return { kind: 'later', reason: 'GitHub refused' };
  return { kind: 'later', reason: `HTTP ${r.status}` };
}

// ---------- offline queue ----------

/** The part of localStorage the queue uses, so tests can pass a fake. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface QueuedAar { readonly id: string; readonly body: string; readonly savedAt: number }

export const QUEUE_KEY = 'rome.aar.queue.v1';
/** Surveys kept at most; the oldest goes first. Each is at most 512 KB and localStorage holds about 5 MB. */
export const QUEUE_MAX = 5;

/**
 * Unsent surveys in localStorage. Every storage call is wrapped: private browsing, a full disk
 * or a missing localStorage must never break the game, only the queue.
 */
export class AarQueue {
  constructor(private readonly store: KeyValue | null, private readonly key = QUEUE_KEY, private readonly max = QUEUE_MAX) {}

  list(): QueuedAar[] {
    try {
      const raw = this.store?.getItem(this.key);
      const v: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(v)
        ? v.filter((e): e is QueuedAar => typeof e === 'object' && e !== null && typeof e.id === 'string' && typeof e.body === 'string')
        : [];
    } catch {
      return [];
    }
  }

  /** Saves a survey body. Returns the entry, or null if it could not be stored. */
  add(body: string, now: number, id = `${now.toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`): QueuedAar | null {
    const entry: QueuedAar = { id, body, savedAt: now };
    let items = [...this.list(), entry].slice(-this.max);
    // If storage is full, drop the oldest surveys until this one fits.
    while (items.length) {
      if (this.write(items)) return entry;
      items = items.slice(1);
    }
    return null;
  }

  remove(id: string): void {
    const items = this.list();
    const rest = items.filter(e => e.id !== id);
    if (rest.length !== items.length) this.write(rest);
  }

  private write(items: QueuedAar[]): boolean {
    if (!this.store) return false;
    try {
      if (items.length) this.store.setItem(this.key, JSON.stringify(items));
      else this.store.removeItem(this.key);
      return true;
    } catch {
      return false;
    }
  }
}

export interface FlushResult {
  /** Outcome per queued survey that was tried, by id. */
  readonly outcomes: ReadonlyMap<string, SendOutcome>;
  /** Surveys still waiting on the phone. */
  readonly remaining: number;
  /** The reason sending stopped, when something is still waiting. */
  readonly stoppedBy: SendOutcome | null;
}

/**
 * Sends queued surveys oldest first. Sent and rejected ones leave the queue. The first
 * sign-in or retry-later answer stops the run, since the rest would get the same answer.
 */
export async function flushQueue(queue: AarQueue, send: (body: string) => Promise<SendOutcome>): Promise<FlushResult> {
  const outcomes = new Map<string, SendOutcome>();
  let stoppedBy: SendOutcome | null = null;
  for (const e of queue.list()) {
    const o = await send(e.body);
    outcomes.set(e.id, o);
    if (o.kind === 'sent' || o.kind === 'rejected') queue.remove(e.id);
    else { stoppedBy = o; break; }
  }
  return { outcomes, remaining: queue.list().length, stoppedBy };
}

/** localStorage, or null where it is missing or blocked. */
export function browserStore(): KeyValue | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
