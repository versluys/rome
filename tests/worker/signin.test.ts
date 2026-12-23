// Google sign-in, sessions and the way back (#249).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearGoogleCache } from '../../worker/google';
import { MAX_SESSIONS, SESSION_COOKIE, SESSION_S } from '../../worker/players';
import { SIGNIN_COOKIE, safeBack } from '../../worker/signin';
import { ADMIN, CLIENT_ID, SITE, World, admin, ann, bob, openDatabase, signingKey, type SigningKey } from './live';

let w: World, key: SigningKey, database: Awaited<ReturnType<typeof openDatabase>>;
beforeAll(async () => { key = await signingKey('k1'); database = await openDatabase(); });
afterAll(() => database.close());
beforeEach(async () => { w = new World(database.db, key); await w.wipe(); });

const count = async (sql: string) => (await w.db.prepare(sql).first<{ n: number }>())!.n;

describe('safeBack', () => {
  const home = `${SITE}/`;
  it('keeps paths on this site', () => {
    expect(safeBack('/?view=map', SITE)).toBe(`${SITE}/?view=map`);
    expect(safeBack('/campaign?x=1#top', SITE)).toBe(`${SITE}/campaign?x=1#top`);
    expect(safeBack('/api/aar', SITE)).toBe(`${SITE}/api/aar`);
    expect(safeBack(null, SITE)).toBe(home);
  });
  it('never leaves this site', () => {
    const tries = [
      '//evil.example', '///evil.example', '/\\evil.example', '\\\\evil.example', '/\\/evil.example', '/\t/evil.example', '/\n/evil.example', ' //evil.example',
      'https://evil.example', 'http://evil.example/', 'https:evil.example', 'javascript:alert(1)', 'data:text/html,x', 'evil.example', '@evil.example',
      '/%2F%2Fevil.example', '/%2f/evil.example', '/%5Cevil.example', '%2F%2Fevil.example', '%5C%5Cevil.example', '/%09/evil.example',
      '/.//evil.example', '/..//evil.example', '/x/..//evil.example', '/%2e//evil.example', '/%2e%2e//evil.example', `${SITE}.evil.example`, `${SITE}@evil.example`,
      '/' + 'a'.repeat(600), '',
    ];
    for (const t of tries) {
      const to = safeBack(t, SITE);
      expect(to.startsWith(home), t).toBe(true);
      expect(new URL(to).origin, t).toBe(SITE);
    }
    for (const t of ['//evil.example', '/\\evil.example', 'https://evil.example', '/.\\/evil.example']) expect(safeBack(t, SITE), t).toBe(home);
  });
  it('does not lead back into the sign-in', () => {
    for (const t of ['/api/signin', '/api/signin/callback?code=1', '/x/../api/signin', '/api/admin/players']) expect(safeBack(t, SITE), t).toBe(home);
  });
});

describe('signing in', () => {
  it('sends the browser to Google with state, nonce and PKCE, and keeps the secrets in a locked cookie', async () => {
    const r = await w.browser().send('GET', '/api/signin?back=%2F%3Fview%3Dcampaign');
    expect(r.status).toBe(302);
    const u = new URL(r.headers.get('Location')!);
    expect(u.origin + u.pathname).toBe('https://google.example/auth');
    const q = Object.fromEntries(u.searchParams);
    expect(q).toMatchObject({ client_id: CLIENT_ID, response_type: 'code', scope: 'openid email profile', redirect_uri: `${SITE}/api/signin/callback`, code_challenge_method: 'S256' });
    for (const k of ['state', 'nonce', 'code_challenge']) expect(q[k]!.length).toBeGreaterThanOrEqual(43);
    const c = r.headers.get('Set-Cookie')!;
    expect(c).toMatch(new RegExp(`^${SIGNIN_COOKIE}=`));
    for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax']) expect(c).toContain(part);
    expect(await count('SELECT COUNT(*) n FROM players')).toBe(0);
  });

  it('comes back to where he was, signed in, with a locked cookie whose text is not in the database', async () => {
    const b = w.browser();
    const r = await b.signIn(ann, '/?view=campaign');
    expect(r.status).toBe(302);
    expect(r.headers.get('Location')).toBe(`${SITE}/?view=campaign`);
    const c = r.headers.getSetCookie().find(x => x.startsWith(`${SESSION_COOKIE}=`))!;
    for (const part of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Lax', `Max-Age=${SESSION_S}`]) expect(c).toContain(part);
    expect(c).not.toContain('Domain');
    expect(await b.me()).toEqual({ status: 'waiting', name: 'Ann' });
    const stored = JSON.stringify((await w.db.prepare('SELECT * FROM sessions').all()).results);
    expect(stored).not.toContain(b.cookies.get(SESSION_COOKIE)!);
  });

  it('goes home when the way back points elsewhere', async () => {
    for (const t of ['//evil.example', '/\\evil.example', 'https://evil.example'])
      expect((await w.browser().signIn(ann, t)).headers.get('Location')).toBe(`${SITE}/`);
  });

  it('refuses a way back that was changed in the cookie', async () => {
    const b = w.browser();
    const r = await b.send('GET', '/api/signin');
    const p = JSON.parse(Buffer.from(b.cookies.get(SIGNIN_COOKIE)!, 'base64url').toString());
    for (const back of ['https://evil.example/', `${SITE}//evil.example`, `${SITE}.evil.example`]) {
      b.cookies.set(SIGNIN_COOKIE, Buffer.from(JSON.stringify({ ...p, back })).toString('base64url'));
      const to = (await b.send('GET', w.approve(r.headers.get('Location')!, ann))).headers.get('Location')!;
      expect(new URL(to).origin).toBe(SITE);
    }
  });

  it('refuses a wrong state, a missing cookie and a replayed answer, and signs nobody in', async () => {
    const b = w.browser();
    const link = w.approve((await b.send('GET', '/api/signin')).headers.get('Location')!, ann);
    expect((await w.browser().send('GET', link)).status).toBe(400); // another browser: a forged sign-in link
    const wrong = new URL(link); wrong.searchParams.set('state', 'x');
    const b2 = w.browser(); await b2.send('GET', '/api/signin');
    expect((await b2.send('GET', wrong.href)).status).toBe(400);
    expect((await b2.send('GET', `/api/signin/callback?code=1`)).status).toBe(400);
    expect(w.calls.some(c => c.url.endsWith('/token'))).toBe(false);
    expect((await b.send('GET', link)).status).toBe(302);
    expect((await b.send('GET', link)).status).toBe(400);
    expect(await count('SELECT COUNT(*) n FROM sessions')).toBe(1);
  });

  it('comes back quietly when he presses Cancel at Google', async () => {
    const b = w.browser();
    const state = new URL((await b.send('GET', '/api/signin?back=/x')).headers.get('Location')!).searchParams.get('state')!;
    const r = await b.send('GET', `/api/signin/callback?error=access_denied&state=${state}`);
    expect([r.status, r.headers.get('Location')]).toEqual([302, `${SITE}/x`]);
    expect(await b.me()).toEqual({ status: 'out' });
  });

  it('refuses every kind of bad token', async () => {
    const other = await signingKey('k1');
    const cases: [string, () => void][] = [
      ['wrong signature', () => { w.signWith = other; }],
      ['unsigned', () => { w.header = { alg: 'none' }; }],
      ['shared-key algorithm', () => { w.header = { alg: 'HS256' }; }],
      ['unknown key', () => { w.header = { kid: 'k9' }; }],
      ['issuer', () => { w.claims = c => ({ ...c, iss: 'https://evil.example' }); }],
      ['audience', () => { w.claims = c => ({ ...c, aud: 'other-app' }); }],
      ['audience list', () => { w.claims = c => ({ ...c, aud: [CLIENT_ID, 'other-app'] }); }],
      ['authorized party', () => { w.claims = c => ({ ...c, azp: 'other-app' }); }],
      ['expired', () => { w.claims = c => ({ ...c, exp: w.nowS() }); }],
      ['no expiry', () => { w.claims = c => ({ ...c, exp: undefined }); }],
      ['from the future', () => { w.claims = c => ({ ...c, iat: w.nowS() + 3600 }); }],
      ['nonce', () => { w.claims = c => ({ ...c, nonce: 'other' }); }],
      ['no nonce', () => { w.claims = c => ({ ...c, nonce: undefined }); }],
      ['no sub', () => { w.claims = c => ({ ...c, sub: undefined }); }],
      ['unverified email', () => { w.claims = c => ({ ...c, email_verified: false }); }],
      ['email_verified missing', () => { w.claims = c => ({ ...c, email_verified: undefined }); }],
      ['email_verified as text', () => { w.claims = c => ({ ...c, email_verified: 'false' }); }],
      ['no email', () => { w.claims = c => ({ ...c, email: undefined }); }],
      ['Google says no', () => { w.tokenStatus = 400; }],
    ];
    for (const [what, set] of cases) {
      w = new World(database.db, key);
      set();
      const b = w.browser();
      expect((await b.signIn(ann)).status, what).toBe(502);
      expect(b.cookies.size, what).toBe(0);
    }
    expect(await count('SELECT (SELECT COUNT(*) FROM players) + (SELECT COUNT(*) FROM sessions) n')).toBe(0);
    w = new World(database.db, key);
    w.claims = c => ({ ...c, iss: 'accounts.google.com' }); // Google documents both spellings.
    expect((await w.browser().signIn(ann)).status).toBe(302);
  });

  it('picks up new Google keys, and otherwise keeps the ones it has', async () => {
    const k2 = await signingKey('k2');
    await w.signedIn(ann);
    await w.signedIn(ann);
    const fetched = () => w.calls.filter(c => c.url.endsWith('/certs')).length;
    expect(fetched()).toBe(1);
    w.published = [k2]; w.signWith = k2;
    expect((await w.browser().signIn(ann)).status).toBe(302);
    expect(fetched()).toBe(2);
  });

  it('refuses a discovery document that is not Google\'s', async () => {
    const real = w.deps.fetch;
    w.deps = { ...w.deps, fetch: (async (u: string, i?: RequestInit) => (String(u).includes('well-known') ? new Response(JSON.stringify({ issuer: 'https://evil.example', authorization_endpoint: 'https://a.example', token_endpoint: 'https://a.example', jwks_uri: 'https://a.example' })) : real(u, i))) as typeof fetch };
    clearGoogleCache();
    expect((await w.browser().send('GET', '/api/signin')).status).toBe(500);
  });
});

describe('sessions', () => {
  it('signs out on the server, so a copied cookie stops working', async () => {
    const b = await w.signedIn(ann);
    const copy = w.browser(); copy.cookies = new Map(b.cookies);
    expect(await copy.me()).toMatchObject({ status: 'waiting' });
    const r = await b.send('POST', '/api/signout');
    expect(r.status).toBe(204);
    expect(b.cookies.size).toBe(0);
    expect(await copy.me()).toEqual({ status: 'out' });
  });
  it('signing out while signed out is harmless', async () => expect((await w.browser().send('POST', '/api/signout')).status).toBe(204));
  it('ends by itself after 30 days', async () => {
    const b = await w.signedIn(ann);
    w.time += (SESSION_S - 1) * 1000;
    expect(await b.me()).toMatchObject({ status: 'waiting' });
    w.time += 1000;
    expect(await b.me()).toEqual({ status: 'out' });
  });
  it('a made-up cookie is nobody', async () => {
    const b = w.browser();
    for (const v of ['x', '', "' OR 1=1 --", 'a'.repeat(5000)]) { b.cookies.set(SESSION_COOKIE, v); expect(await b.me()).toEqual({ status: 'out' }); }
  });
  it('signing in again ends the old sign-in of that browser and keeps other devices', async () => {
    const laptop = await w.signedIn(ann), phone = await w.signedIn(ann);
    const old = w.browser(); old.cookies = new Map(laptop.cookies);
    await laptop.signIn(ann);
    expect(await old.me()).toEqual({ status: 'out' });
    expect(await phone.me()).toMatchObject({ status: 'waiting' });
    expect(await count('SELECT COUNT(*) n FROM players')).toBe(1);
  });
  it('keeps at most ten browsers per person, dropping the oldest', async () => {
    const first = await w.signedIn(ann);
    for (let i = 0; i < MAX_SESSIONS; i++) { w.time += 1000; await w.signedIn(ann); }
    expect(await count('SELECT COUNT(*) n FROM sessions')).toBe(MAX_SESSIONS);
    expect(await first.me()).toEqual({ status: 'out' });
  });
});

describe('who a Google account is', () => {
  it('the first admin is ADMIN_EMAIL, and only while there is no admin', async () => {
    expect(await (await w.signedIn(ann)).me()).toMatchObject({ status: 'waiting' });
    expect(await (await w.signedIn(admin)).me()).toEqual({ status: 'admin', name: 'Admin', id: expect.any(String) });
    // The same address on another Google account later gets nothing.
    expect(await (await w.signedIn({ ...admin, sub: 'g-other', name: undefined })).me()).toEqual({ status: 'waiting' });
  });
  it('a first admin address Google does not run itself is not enough; a Workspace or Gmail one is', async () => {
    w.env.ADMIN_EMAIL = 'boss@example.com';
    expect(await (await w.signedIn({ sub: 'g-1', email: 'boss@example.com' })).me()).toEqual({ status: 'waiting' });
    expect(await (await w.signedIn({ sub: 'g-1', email: 'boss@example.com', hd: 'example.com' })).me()).toEqual({ status: 'admin', id: expect.any(String) });
    await w.wipe();
    const gmail = 'boss@example.com'.replace('example', 'gmail');
    w.env.ADMIN_EMAIL = gmail;
    expect(await (await w.signedIn({ sub: 'g-2', email: gmail })).me()).toEqual({ status: 'admin', id: expect.any(String) });
  });
  it('two first sign-ins at once make one player', async () => {
    await Promise.all([w.signedIn(admin), w.signedIn(admin), w.signedIn(admin)]);
    expect(await count('SELECT COUNT(*) n FROM players')).toBe(1);
  });
  it('knows a player by his Google number when his email changes, and gives a reused email nothing', async () => {
    const a = await w.signedIn(admin);
    await a.send('POST', '/api/admin/players', { email: ann.email });
    await w.signedIn(ann);
    expect(await (await w.signedIn({ ...ann, email: 'ann.new@example.com' })).me()).toMatchObject({ status: 'player' });
    await w.signedIn(ann); // changed back, so the list shows the old address again
    expect(await (await w.signedIn({ sub: 'g-stranger', email: ann.email })).me()).toEqual({ status: 'waiting' });
    expect(await count("SELECT COUNT(*) n FROM players WHERE status = 'player'")).toBe(1);
  });
  it('stores nothing but name, email, Google number, status and the time', async () => {
    await w.signedIn({ ...bob, hd: 'example.com', picture: 'https://p.example/x.png', locale: 'en' } as typeof bob);
    const p = await w.db.prepare('SELECT * FROM players').first<Record<string, unknown>>();
    expect(Object.keys(p!).sort()).toEqual(['created_at', 'email', 'google_sub', 'id', 'name', 'status']);
    expect(JSON.stringify(p)).not.toContain('p.example');
  });
});
