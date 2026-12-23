// A stand-in for the live site: the real database engine (Cloudflare's own D1, run locally by miniflare,
// which comes with wrangler), the real migrations, and a pretend Google with its own signing keys.
import { readFileSync, readdirSync } from 'node:fs';
import { Miniflare } from 'miniflare';
import { clearGoogleCache } from '../../worker/google';
import { handleApi, type Deps, type Env } from '../../worker/index';
import type { Db } from '../../worker/setup';

export const SITE = 'https://rome.example.com';
export const CLIENT_ID = 'client-1.apps.example.com';
/** Gmail suffix because the first admin has to be a mailbox Google runs. Reserved test name, nobody's address. */
export const ADMIN = 'test-admin.example@gmail.com';
const MIGRATIONS = 'worker/migrations/';

const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');

export async function signingKey(kid: string) {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const { n, e } = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const sign = async (claims: Record<string, unknown>, header: Record<string, unknown> = {}) => {
    const text = `${enc({ alg: 'RS256', typ: 'JWT', kid, ...header })}.${enc(claims)}`;
    return `${text}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(text))).toString('base64url')}`;
  };
  return { jwk: { kid, kty: 'RSA', alg: 'RS256', use: 'sig', n, e }, sign };
}
export type SigningKey = Awaited<ReturnType<typeof signingKey>>;

export interface Person { sub: string; email: string; name?: string; hd?: string; email_verified?: unknown }

export async function openDatabase() {
  const mf = new Miniflare({ modules: true, script: 'export default { fetch() { return new Response(null) } }', compatibilityDate: '2026-12-01', d1Databases: ['DB'] });
  const db = (await mf.getD1Database('DB')) as unknown as Db;
  for (const f of readdirSync(MIGRATIONS).sort()) {
    const sql = readFileSync(MIGRATIONS + f, 'utf8').replace(/^\s*--.*$/gm, '');
    for (const s of sql.split(';')) if (s.trim()) await db.prepare(s).run();
  }
  return { db, close: () => mf.dispose() };
}

export class World {
  time = new Date('2026-12-22T18:00:00Z').getTime();
  calls: { url: string; body: string }[] = [];
  env: Env;
  /** Changes what Google puts in the next tokens. */
  claims: (c: Record<string, unknown>) => Record<string, unknown> = c => c;
  header: Record<string, unknown> = {};
  signWith: SigningKey;
  published: SigningKey[];
  tokenStatus = 200;
  githubStatus = 201;
  private codes = new Map<string, { person: Person; nonce: string; challenge: string; redirect: string }>();

  constructor(readonly db: Db, readonly key: SigningKey) {
    this.signWith = key;
    this.published = [key];
    this.env = {
      ASSETS: { fetch: async () => new Response('asset') }, DB: db, SITE_ORIGIN: SITE,
      GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: 'not-a-secret', ADMIN_EMAIL: 'Test-Admin.Example@Gmail.com ', GITHUB_TOKEN: 'not-a-token',
    };
    clearGoogleCache();
  }

  async wipe() { for (const t of ['sessions', 'players']) await this.db.prepare(`DELETE FROM ${t}`).run(); }
  nowS() { return Math.floor(this.time / 1000); }

  deps: Deps = {
    now: () => new Date(this.time),
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input), body = String(init?.body ?? '');
      this.calls.push({ url, body });
      const reply = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'Cache-Control': 'public, max-age=3600' } });
      if (url === 'https://accounts.google.com/.well-known/openid-configuration')
        return reply({ issuer: 'https://accounts.google.com', authorization_endpoint: 'https://google.example/auth', token_endpoint: 'https://google.example/token', jwks_uri: 'https://google.example/certs' });
      if (url === 'https://google.example/certs') return reply({ keys: this.published.map(k => k.jwk) });
      if (url === 'https://google.example/token') return this.token(new URLSearchParams(body));
      if (url.endsWith('/issues')) return reply({ number: 99, html_url: 'https://github.com/versluys/rome/issues/99' }, this.githubStatus);
      if (url.endsWith('/comments')) return reply({}, 201);
      return reply({}, 404);
    }) as typeof fetch,
  };

  /** What Google does with a code: one use, right client, right address, right PKCE secret. */
  private async token(q: URLSearchParams): Promise<Response> {
    const c = this.codes.get(q.get('code') ?? '');
    this.codes.delete(q.get('code') ?? '');
    const challenge = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(q.get('code_verifier') ?? ''))).toString('base64url');
    if (!c || this.tokenStatus !== 200 || q.get('grant_type') !== 'authorization_code' || q.get('client_id') !== CLIENT_ID || q.get('client_secret') !== 'not-a-secret'
      || q.get('redirect_uri') !== c.redirect || challenge !== c.challenge) return new Response('{"error":"invalid_grant"}', { status: 400 });
    const claims = this.claims({ iss: 'https://accounts.google.com', aud: CLIENT_ID, azp: CLIENT_ID, iat: this.nowS(), exp: this.nowS() + 3600, nonce: c.nonce, email_verified: true, ...c.person });
    return new Response(JSON.stringify({ access_token: 'x', token_type: 'Bearer', id_token: await this.signWith.sign(claims, this.header) }));
  }

  /** The person picks his account at Google. Returns where Google sends the browser. */
  approve(authUrl: string, person: Person): string {
    const q = new URL(authUrl).searchParams, code = crypto.randomUUID();
    this.codes.set(code, { person, nonce: q.get('nonce')!, challenge: q.get('code_challenge')!, redirect: q.get('redirect_uri')! });
    return `${q.get('redirect_uri')}?${new URLSearchParams({ state: q.get('state')!, code })}`;
  }

  browser() { return new Browser(this); }
  async signedIn(person: Person) { const b = this.browser(); await b.signIn(person); return b; }
}

export class Browser {
  cookies = new Map<string, string>();
  constructor(readonly world: World) {}

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
    const h = new Headers({ ...(method === 'GET' ? {} : { Origin: SITE }), ...headers });
    if (h.get('Origin') === 'none') h.delete('Origin');
    if (this.cookies.size) h.set('Cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    const r = await handleApi(new Request(path.startsWith('https:') ? path : SITE + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), this.world.env, this.world.deps);
    for (const c of r.headers.getSetCookie()) {
      const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!;
      if (/Max-Age=0(;|$)/.test(c)) this.cookies.delete(k!); else this.cookies.set(k!, v!);
    }
    return r;
  }

  async signIn(person: Person, back = '/'): Promise<Response> {
    const r = await this.send('GET', `/api/signin?back=${encodeURIComponent(back)}`);
    return this.send('GET', this.world.approve(r.headers.get('Location')!, person));
  }
  async me() { return (await this.send('GET', '/api/me')).json(); }
}

export const admin: Person = { sub: 'g-admin', email: ADMIN, name: 'Admin' };
export const ann: Person = { sub: 'g-ann', email: 'ann@example.com', name: 'Ann' };
export const bob: Person = { sub: 'g-bob', email: 'bob@example.com', name: 'Bob' };
