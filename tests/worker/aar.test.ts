// Tests for the playtest survey route (worker/aar.ts). Who may call it is also covered in access.test.ts.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_GITHUB_BODY, issueBody, issueTitle, validate, type AarPayload } from '../../worker/aar';
import { SITE, World, admin, ann, openDatabase, signingKey, type SigningKey } from './live';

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

describe('/api/aar', () => {
  let w: World, key: SigningKey, database: Awaited<ReturnType<typeof openDatabase>>;
  beforeAll(async () => { key = await signingKey('k1'); database = await openDatabase(); });
  afterAll(() => database.close());
  beforeEach(async () => { w = new World(database.db, key); await w.wipe(); });
  const issues = () => w.calls.filter(c => c.url.includes('api.github.com'));

  it('opens a playtest issue for the signed-in playtester, with his email nowhere in it', async () => {
    const r = await (await w.signedIn(admin)).send('POST', '/api/aar', payload());
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ issue: 99, url: 'https://github.com/versluys/rome/issues/99' });
    expect(issues().map(c => c.url)).toEqual(['https://api.github.com/repos/versluys/rome/issues']);
    expect(JSON.parse(issues()[0]!.body)).toMatchObject({ title: 'AAR: PR #41, 2026-12-22, win', labels: ['playtest'] });
    expect(issues()[0]!.body).not.toContain(admin.email);
  });

  it('refuses everyone else, another admin too', async () => {
    const boss = await w.signedIn(admin), a = await w.signedIn(ann);
    expect((await w.browser().send('POST', '/api/aar', payload())).status).toBe(401);
    expect((await a.send('POST', '/api/aar', payload())).status).toBe(403);
    const rows = (await (await boss.send('GET', '/api/admin/players')).json()) as { id: string; email: string }[];
    const id = rows.find(r => r.email === ann.email)!.id;
    expect((await boss.send('PUT', `/api/admin/players/${id}`, { status: 'admin' })).status).toBe(200);
    expect((await a.send('POST', '/api/aar', payload())).status).toBe(403);
    expect(issues()).toEqual([]);
  });

  it('rejects an invalid or oversized body with 400 and says why', async () => {
    const b = await w.signedIn(admin);
    const r = await b.send('POST', '/api/aar', { ...payload(), result: 'tie' });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toMatch(/result/);
    expect((await b.send('POST', '/api/aar', { ...payload(), pad: 'x'.repeat(530_000) })).status).toBe(400);
    expect(issues()).toEqual([]);
  });

  it('answers 502 when GitHub refuses, so the survey stays queued', async () => {
    w.githubStatus = 401;
    expect((await (await w.signedIn(admin)).send('POST', '/api/aar', payload())).status).toBe(502);
  });

  it('answers 503 while the GitHub token is missing, signed in or not, and the rest still works', async () => {
    const b = await w.signedIn(admin);
    w.env.GITHUB_TOKEN = undefined;
    for (const who of [b, w.browser()]) for (const m of ['GET', 'POST']) expect((await who.send(m, '/api/aar', m === 'POST' ? payload() : undefined)).status).toBe(503);
    expect(await b.me()).toMatchObject({ status: 'admin' });
  });

  it('opened in a tab: leads to the sign-in and back to a page that says he is signed in', async () => {
    const b = w.browser();
    const r = await b.send('GET', '/api/aar');
    expect([r.status, r.headers.get('Location')]).toEqual([302, `${SITE}/api/signin?back=%2Fapi%2Faar`]);
    expect((await b.signIn(admin, '/api/aar')).headers.get('Location')).toBe(`${SITE}/api/aar`);
    const ok = await b.send('GET', '/api/aar');
    expect(ok.status).toBe(200);
    expect(await ok.text()).toMatch(/signed in/);
    expect((await (await w.signedIn(ann)).send('GET', '/api/aar')).status).toBe(403);
  });
});
