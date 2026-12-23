// The sign-in routes. The state, nonce and PKCE secret of a sign-in in progress stay in a ten-minute
// cookie in the player's own browser, so strangers cannot fill the database by starting sign-ins.
import { authorizationUrl, identityFromCode, type Identity } from './google';
import { cookie, empty, fromB64url, page, randomToken, redirect, setCookie, sha256, toB64url } from './http';
import { SESSION_COOKIE, SESSION_S, endSession, recordSignIn, startSession } from './players';
import type { Deps, Live } from './setup';

export const SIGNIN_COOKIE = '__Host-rome-signin';
export const CALLBACK = '/api/signin/callback';
const SIGNIN_S = 600;

/**
 * Where to go after signing in: a full address on this site, whatever was asked for. The browser's own
 * rules decide what the text means, and the answer is written out in full, so "//evil", "/\evil" and
 * "/.//evil" cannot turn into another site on the way back.
 */
export function safeBack(back: string | null, origin: string): string {
  const home = `${origin}/`;
  if (!back || back.length > 500 || !back.startsWith('/') || /[\\\u0000-\u0020\u007f]/.test(back)) return home;
  let u: URL;
  try { u = new URL(back, home); } catch { return home; }
  if (u.origin !== origin || u.username || u.password) return home;
  // Never back into the sign-in itself. The survey page is the one API address a person opens.
  if (u.pathname.startsWith('/api/') && u.pathname !== '/api/aar') return home;
  return u.href;
}

export async function beginSignIn(url: URL, live: Live, deps: Deps): Promise<Response> {
  const s = { state: randomToken(), nonce: randomToken(), verifier: randomToken(), back: safeBack(url.searchParams.get('back'), live.origin) };
  const to = await authorizationUrl(live, deps, { redirectUri: live.origin + CALLBACK, state: s.state, nonce: s.nonce, challenge: await sha256(s.verifier) });
  const r = redirect(to);
  r.headers.append('Set-Cookie', setCookie(SIGNIN_COOKIE, toB64url(new TextEncoder().encode(JSON.stringify(s))), SIGNIN_S));
  return r;
}

function pending(req: Request): Record<'state' | 'nonce' | 'verifier' | 'back', string> | null {
  try {
    const v = JSON.parse(new TextDecoder().decode(fromB64url(cookie(req, SIGNIN_COOKIE) ?? ''))) as Record<string, unknown>;
    return ['state', 'nonce', 'verifier', 'back'].every(k => typeof v[k] === 'string' && v[k]) ? (v as Record<'state' | 'nonce' | 'verifier' | 'back', string>) : null;
  } catch { return null; }
}

export async function finishSignIn(req: Request, url: URL, live: Live, deps: Deps): Promise<Response> {
  const done = (r: Response) => { r.headers.append('Set-Cookie', setCookie(SIGNIN_COOKIE, '', 0)); return r; };
  const p = pending(req);
  // Checked again: a cookie is text from a browser like any other.
  const back = safeBack(p ? p.back.replace(live.origin, '') : null, live.origin);
  const again = { href: `/api/signin?back=${encodeURIComponent(back.slice(live.origin.length))}`, label: 'Try again' };
  if (!p || url.searchParams.get('state') !== p.state) return done(page(400, 'Sign-in did not finish', 'It took too long, or another sign-in was started in this browser.', again));
  if (url.searchParams.get('error')) return done(redirect(back)); // He pressed Cancel at Google.
  const code = url.searchParams.get('code');
  if (!code) return done(page(400, 'Sign-in did not finish', 'Google sent no sign-in code.', again));

  let id: Identity;
  try {
    id = await identityFromCode(live, deps, { code, verifier: p.verifier, redirectUri: live.origin + CALLBACK, nonce: p.nonce });
  } catch {
    return done(page(502, 'Sign-in did not finish', 'Google could not confirm this account, or its email address is not verified.', again));
  }
  const nowS = Math.floor(deps.now().getTime() / 1000);
  const player = await recordSignIn(live.db, id, live.adminEmail, nowS);
  if (!player) return done(page(503, 'The waiting list is full', 'Nothing about you was stored. Ask the person who told you about the game to add your email address.', { href: '/', label: 'Back to the game' }));
  await endSession(req, live.db);
  const token = await startSession(live.db, player.id, nowS);
  const r = done(redirect(back));
  r.headers.append('Set-Cookie', setCookie(SESSION_COOKIE, token, SESSION_S));
  return r;
}

export async function signOut(req: Request, live: Live): Promise<Response> {
  await endSession(req, live.db);
  const r = empty();
  r.headers.append('Set-Cookie', setCookie(SESSION_COOKIE, '', 0));
  return r;
}
