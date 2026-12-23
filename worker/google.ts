// Google sign-in: OpenID Connect, the server flow. Followed page by page from Google's documentation;
// docs/server.md names the pages. RS256 checking uses the platform's own WebCrypto, no library.
import { normalEmail, type Deps, type Live } from './setup';
import { fromB64url } from './http';

/** Google asks that only this address is fixed in code and the others are read from it. */
export const DISCOVERY = 'https://accounts.google.com/.well-known/openid-configuration';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export interface Identity {
  readonly sub: string;
  readonly email: string;
  readonly name: string | null;
  /** Google itself runs this mailbox (Gmail or Workspace), so the email is proven to be his today. */
  readonly googleHosted: boolean;
}

interface Discovery { authorization_endpoint: string; token_endpoint: string; jwks_uri: string }
interface Jwk { kid?: string; kty?: string; alg?: string; use?: string; n?: string; e?: string }

const cache = new Map<string, { until: number; value: unknown }>();
export const clearGoogleCache = () => cache.clear();

/** Public documents from Google, kept for as long as Google's Cache-Control header says. */
async function publicJson<T>(url: string, deps: Deps, fresh = false): Promise<T> {
  const now = deps.now().getTime();
  const hit = cache.get(url);
  if (hit && !fresh && hit.until > now) return hit.value as T;
  const r = await deps.fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error('google document');
  const value = (await r.json()) as T;
  const age = Number(/max-age=(\d+)/.exec(r.headers.get('Cache-Control') ?? '')?.[1] ?? 0);
  cache.set(url, { until: now + age * 1000, value });
  return value;
}

async function discover(deps: Deps): Promise<Discovery> {
  const d = await publicJson<Partial<Discovery> & { issuer?: string }>(DISCOVERY, deps);
  const ends = [d.authorization_endpoint, d.token_endpoint, d.jwks_uri];
  if (d.issuer !== ISSUERS[0] || !ends.every(u => typeof u === 'string' && u.startsWith('https://'))) throw new Error('google discovery');
  return d as Discovery;
}

export async function authorizationUrl(live: Live, deps: Deps, p: { redirectUri: string; state: string; nonce: string; challenge: string }): Promise<string> {
  const u = new URL((await discover(deps)).authorization_endpoint);
  for (const [k, v] of Object.entries({
    client_id: live.clientId, response_type: 'code', scope: 'openid email profile', redirect_uri: p.redirectUri,
    state: p.state, nonce: p.nonce, code_challenge: p.challenge, code_challenge_method: 'S256', prompt: 'select_account',
  })) u.searchParams.set(k, v);
  return u.href;
}

/** Trades the one-time code for an ID token and checks it. Throws unless everything is right. */
export async function identityFromCode(live: Live, deps: Deps, p: { code: string; verifier: string; redirectUri: string; nonce: string }): Promise<Identity> {
  const d = await discover(deps);
  const r = await deps.fetch(d.token_endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code', code: p.code, client_id: live.clientId, client_secret: live.clientSecret,
      redirect_uri: p.redirectUri, code_verifier: p.verifier,
    }).toString(),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error('google token');
  const { id_token } = (await r.json()) as { id_token?: unknown };
  if (typeof id_token !== 'string') throw new Error('google token');
  const id = await verifyIdToken(id_token, live.clientId, p.nonce, d.jwks_uri, deps);
  if (!id) throw new Error('google id token');
  return id;
}

/** Signature, issuer, audience, expiry, nonce and a verified email. Null if any is wrong. */
export async function verifyIdToken(token: string, clientId: string, nonce: string, jwksUri: string, deps: Deps): Promise<Identity | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts as [string, string, string];
  let header: Record<string, unknown>, c: Record<string, unknown>, sig: Uint8Array<ArrayBuffer>;
  try {
    header = JSON.parse(new TextDecoder().decode(fromB64url(h)));
    c = JSON.parse(new TextDecoder().decode(fromB64url(p)));
    sig = fromB64url(s);
  } catch { return null; }
  // The algorithm is ours to choose, never the token's: "none" and shared-key tokens stop here.
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;

  const find = async (fresh: boolean) =>
    (await publicJson<{ keys?: Jwk[] }>(jwksUri, deps, fresh)).keys?.find(k => k.kid === header.kid && k.kty === 'RSA' && (k.alg ?? 'RS256') === 'RS256' && (k.use ?? 'sig') === 'sig');
  // Google changes its keys regularly: an unknown one is looked up once more before refusing.
  const jwk = (await find(false)) ?? (await find(true));
  if (!jwk) return null;
  const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, alg, false, ['verify']);
  if (!(await crypto.subtle.verify(alg.name, key, sig, new TextEncoder().encode(`${h}.${p}`)))) return null;

  const nowS = Math.floor(deps.now().getTime() / 1000);
  if (typeof c.iss !== 'string' || !ISSUERS.includes(c.iss)) return null;
  if (c.aud !== clientId || (c.azp !== undefined && c.azp !== clientId)) return null;
  if (typeof c.exp !== 'number' || c.exp <= nowS) return null;
  if (typeof c.iat !== 'number' || c.iat > nowS + 300) return null;
  if (!nonce || c.nonce !== nonce) return null;
  if (typeof c.sub !== 'string' || !c.sub || c.sub.length > 255) return null;
  if (typeof c.email !== 'string' || !c.email || c.email_verified !== true) return null;
  const email = normalEmail(c.email);
  const name = typeof c.name === 'string' ? c.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100) : '';
  return { sub: c.sub, email, name: name || null, googleHosted: email.endsWith('@gmail.com') || (typeof c.hd === 'string' && c.hd !== '') };
}
