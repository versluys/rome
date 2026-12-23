// The admin routes (worker/, docs/server.md). The server refuses anyone who is not an admin, whatever this page shows.
import type { ApiError, PlayerRow } from '../shared/campaign';

export type Ask = (url: string, init?: RequestInit) => Promise<Response>;

export class AdminApi {
  constructor(private readonly ask: Ask = (u, i) => fetch(u, i)) {}

  /** Throws the server's own plain words when it refuses. */
  private async call(method: string, path: string, body?: object): Promise<unknown> {
    let r: Response;
    try {
      r = await this.ask(`/api/${path}`, { method, cache: 'no-store', ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    } catch { throw new Error('No answer from the server. Check the signal and try again.'); }
    const said = r.status === 204 ? null : ((await r.json().catch(() => null)) as unknown);
    if (r.ok) return said;
    const why = (said as ApiError | null)?.error;
    throw new Error(typeof why === 'string' && why ? why : `The server refused, and did not say why (${r.status}).`);
  }

  async players(): Promise<readonly PlayerRow[]> {
    const rows = await this.call('GET', 'admin/players');
    if (!Array.isArray(rows)) throw new Error('The server did not send the list of players. Try again.');
    return rows as PlayerRow[];
  }
  add(email: string): Promise<unknown> { return this.call('POST', 'admin/players', { email }); }
  set(id: string, status: 'player' | 'admin' | 'removed'): Promise<unknown> { return this.call('PUT', `admin/players/${encodeURIComponent(id)}`, { status }); }
  deleteSaves(id: string): Promise<unknown> { return this.call('DELETE', `admin/players/${encodeURIComponent(id)}/saves`); }
  signOut(): Promise<unknown> { return this.call('POST', 'signout'); }
}
