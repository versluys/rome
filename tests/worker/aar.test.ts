// Tests for the playtest survey Worker route (worker/index.ts, worker/aar.ts).
import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_GITHUB_BODY, clearKeyCache, issueBody, issueTitle, validate, type AarPayload } from '../../worker/aar';
import { handleAar, type Deps, type Env } from '../../worker/index';

const TEAM = 'test.cloudflareaccess.com';
const AUD = 'aud-tag';
const NOW = new Date('2026-12-05T18:00:00Z');
const nowS = Math.floor(NOW.getTime() / 1000);

const enc = (o: unknown) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');

async function keypair() {
  const kp = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  return { priv: kp.privateKey, jwk: { kid: 'k1', kty: jwk.kty!, n: jwk.n!, e: jwk.e! } };
}

async function token(priv: CryptoKey, claims: Record<string, unknown>, kid = 'k1') {
  const h = enc({ alg: 'RS256', kid }), p = enc(claims);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', priv, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${Buffer.from(sig).toString('base64url')}`;
}

function payload(over: Partial<AarPayload> = {}): AarPayload {
  return {
    v: 1, pr: 41, sha: '33d2f76571575e615b3e632562def1ffb52c72ca', result: 'win', playerSide: 0,
    battle: {
      seed: 7, ticks: 9000, durationS: 300, winner: 0, armies: ['River Republic', 'Highland Clans'],
      casualties: [{ start: 560, killed: 120, fled: 30 }, { start: 600, killed: 410, fled: 90 }],
      orderLog: [{ tick: 0, kind: 'start', args: [] }, { tick: 40, kind: 'orderMove', args: [[1, 2], 10, 20] }],
    },
    device: { ua: 'iPhone Safari', w: 844, h: 390, dpr: 3 },
    briefing: { changed: ['Infantry can now strike riders.'], watch: ['Charge the guard into the front.'] },
    answers: [{ id: 'frontal', q: 'What happened?', a: 'The riders stopped dead' }, { id: 'flank', q: 'How much sooner?', a: 4 }],
    skipped: false,
    ...over,
  };
}

const env: Env = {
  ASSETS: { fetch: async () => new Response('asset') },
  GITHUB_TOKEN: 'test-token', AAR_EMAIL: 'Eric@Example.com', ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD,
};

describe('validate', () => {
  it('accepts the documented payload', () => expect(validate(payload()).ok).toBe(true));
  it('rejects bad fields with a reason', () => {
    const cases: [unknown, RegExp][] = [
      [null, /object/], [{ ...payload(), v: 2 }, /v must be 1/], [{ ...payload(), result: 'tie' }, /result/],
      [{ ...payload(), pr: '41' }, /pr/], [{ ...payload(), sha: 'xyz' }, /sha/],
      [{ ...payload(), battle: { ...payload().battle, casualties: [{}] } }, /casualties/],
      [{ ...payload(), battle: { ...payload().battle, orderLog: [{ tick: 'a' }] } }, /orderLog/],
      [{ ...payload(), answers: [{ id: 'x', q: 'y', a: {} }] }, /answers/],
    ];
    for (const [body, re] of cases) {
      const r = validate(body);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(re);
    }
  });
});

describe('issue formatting', () => {
  it('titles by PR, date and result', () => {
    expect(issueTitle(payload(), '2026-12-05')).toBe('AAR: PR #41, 2026-12-05, win');
    expect(issueTitle(payload({ pr: null, result: 'loss' }), '2026-12-05')).toBe('AAR: production, 2026-12-05, loss');
  });
  it('puts briefing, answers, facts and the order log in the body', () => {
    const { body, logComments } = issueBody(payload());
    expect(logComments).toEqual([]);
    expect(body).toContain('PR #41');
    expect(body).toContain('Infantry can now strike riders.');
    expect(body).toContain('**What happened?**');
    expect(body).toContain('> The riders stopped dead');
    expect(body).toContain('| Seed | 7 |');
    expect(body).toContain('5:00');
    expect(body).toContain('"kind":"orderMove"');
  });
  it('splits a long order log into comments that rebuild the JSON', () => {
    const orderLog = Array.from({ length: 6000 }, (_, i) => ({ tick: i, kind: 'orderMove', args: [[1, 2, 3], i, i * 2] }));
    const p = payload({ battle: { ...payload().battle, orderLog } });
    const { body, logComments } = issueBody(p);
    expect(body.length).toBeLessThanOrEqual(MAX_GITHUB_BODY);
    expect(logComments.length).toBeGreaterThan(1);
    for (const c of logComments) expect(c.length).toBeLessThanOrEqual(MAX_GITHUB_BODY);
    const rebuilt = logComments.map(c => /```json\n([\s\S]*)\n```/.exec(c)![1]).join('');
    expect(JSON.parse(rebuilt)).toEqual(orderLog);
  });
});

describe('POST /api/aar', () => {
  let priv: CryptoKey, jwk: { kid: string; kty: string; n: string; e: string };
  let calls: { url: string; body?: unknown }[];
  let deps: Deps;

  beforeEach(async () => {
    clearKeyCache();
    ({ priv, jwk } = await keypair());
    calls = [];
    deps = {
      now: () => NOW,
      fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
        if (url === `https://${TEAM}/cdn-cgi/access/certs`) return new Response(JSON.stringify({ keys: [jwk] }));
        if (url.endsWith('/issues')) return new Response(JSON.stringify({ number: 99, html_url: 'https://github.com/versluys/rome/issues/99' }), { status: 201 });
        if (url.includes('/comments')) return new Response('{}', { status: 201 });
        return new Response('not found', { status: 404 });
      }) as typeof fetch,
    };
  });

  const goodClaims = () => ({ email: 'eric@example.com', iss: `https://${TEAM}`, aud: [AUD], exp: nowS + 600 });
  const req = (method: string, tok?: string, body?: unknown) => new Request('https://pr-41-rome.x.workers.dev/api/aar', {
    method, headers: tok ? { 'Cf-Access-Jwt-Assertion': tok } : {}, body: body === undefined ? undefined : JSON.stringify(body),
  });

  it('opens a playtest issue for the signed-in playtester', async () => {
    const r = await handleAar(req('POST', await token(priv, goodClaims()), payload()), env, deps);
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ issue: 99, url: 'https://github.com/versluys/rome/issues/99' });
    const issue = calls.find(c => c.url === 'https://api.github.com/repos/versluys/rome/issues')!;
    expect(issue.body).toMatchObject({ title: 'AAR: PR #41, 2026-12-05, win', labels: ['playtest'] });
  });

  it('refuses without a token, with a bad signature, the wrong email, audience or issuer, or an expired token', async () => {
    const other = await keypair();
    const cases: [string | undefined, number][] = [
      [undefined, 401],
      [await token(other.priv, goodClaims()), 401],
      [await token(priv, { ...goodClaims(), email: 'someone@else.com' }), 403],
      [await token(priv, { ...goodClaims(), aud: ['other'] }), 401],
      [await token(priv, { ...goodClaims(), iss: 'https://evil.cloudflareaccess.com' }), 401],
      [await token(priv, { ...goodClaims(), exp: nowS - 1 }), 401],
    ];
    for (const [tok, status] of cases) {
      const r = await handleAar(req('POST', tok, payload()), env, deps);
      expect(r.status).toBe(status);
    }
    expect(calls.some(c => c.url.includes('api.github.com'))).toBe(false);
  });

  it('rejects an invalid body with 400 and says why', async () => {
    const r = await handleAar(req('POST', await token(priv, goodClaims()), { ...payload(), result: 'tie' }), env, deps);
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toMatch(/result/);
  });

  it('returns 503 when the secrets are not set', async () => {
    const r = await handleAar(req('POST', undefined, payload()), { ...env, GITHUB_TOKEN: undefined }, deps);
    expect(r.status).toBe(503);
  });

  it('GET shows a signed-in page for the playtester and 401 otherwise', async () => {
    const ok = await handleAar(req('GET', await token(priv, goodClaims())), env, deps);
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("signed in");
    expect((await handleAar(req('GET'), env, deps)).status).toBe(401);
  });
});
