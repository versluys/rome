// What this copy of the Worker is allowed to be: the live site, a preview, or nothing at all.
// Anything missing or contradictory turns the routes off. Nothing missing ever turns test mode on.

/** The part of Cloudflare D1 (hosted SQL) the Worker uses. */
export interface Stmt {
  bind(...values: (string | number | null)[]): Stmt;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Db { prepare(sql: string): Stmt; batch(stmts: Stmt[]): Promise<unknown> }

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** D1 database with the players, their sign-ins and (from #250) their saves. Live site only. */
  DB?: Db;
  /** The one address sign-in works on, for example "https://rome.versluys.us". Plain setting. */
  SITE_ORIGIN?: string;
  /** Google sign-in client. Worker secrets. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Becomes the first admin, and is the only account that may post surveys. Worker secret. */
  ADMIN_EMAIL?: string;
  /** Fine-grained token for versluys/rome with Issues: read and write. Worker secret, for surveys only. */
  GITHUB_TOKEN?: string;
  /** Repository for survey issues; defaults to versluys/rome. */
  AAR_REPO?: string;
  /** "test" in wrangler.preview.toml and nowhere else. */
  ROME_MODE?: string;
}

export interface Deps { fetch: typeof fetch; now: () => Date }

export interface Live {
  readonly mode: 'live';
  readonly db: Db;
  readonly origin: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly adminEmail: string;
  readonly githubToken: string | null;
  readonly repo: string;
}
export type Setup = Live | { readonly mode: 'test' } | { readonly mode: 'off'; readonly error: string };

export const normalEmail = (s: string) => s.trim().toLowerCase();

const NEEDED = ['DB', 'SITE_ORIGIN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ADMIN_EMAIL'] as const;
/** If any of these is present, this is not a preview, whatever ROME_MODE says. */
const LIVE_ONLY = ['DB', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ADMIN_EMAIL', 'GITHUB_TOKEN'] as const;
const isPreviewHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h.endsWith('.workers.dev');

function isHttpsOrigin(s: string): boolean {
  try { const u = new URL(s); return u.protocol === 'https:' && u.origin === s; } catch { return false; }
}

export function setup(env: Env, url: URL): Setup {
  const off = (error: string): Setup => ({ mode: 'off', error });
  if (env.ROME_MODE === 'test') {
    // Test mode has to be asked for by name, on a preview address, with nothing real in reach.
    const real = LIVE_ONLY.filter(k => env[k]);
    if (real.length) return off(`Test mode is refused here: this copy can reach ${real.join(', ')}.`);
    if (!isPreviewHost(url.hostname)) return off('Test mode is refused at this address.');
    return { mode: 'test' };
  }
  if (env.ROME_MODE) return off('ROME_MODE has a value this Worker does not know.');
  const missing = NEEDED.filter(k => !env[k]);
  if (missing.length) return off(`Sign-in is not set up yet (missing ${missing.join(', ')}).`);
  if (!isHttpsOrigin(env.SITE_ORIGIN!)) return off('SITE_ORIGIN must look like https://example.com, with nothing after it.');
  return {
    mode: 'live', db: env.DB!, origin: env.SITE_ORIGIN!, clientId: env.GOOGLE_CLIENT_ID!, clientSecret: env.GOOGLE_CLIENT_SECRET!,
    adminEmail: normalEmail(env.ADMIN_EMAIL!), githubToken: env.GITHUB_TOKEN || null, repo: env.AAR_REPO || 'versluys/rome',
  };
}
