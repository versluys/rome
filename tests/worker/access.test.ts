// Who may call what (#249). The table at the top has to name every route in the Worker, so a new route
// without its refusals fails here.
import { readFileSync, existsSync } from 'node:fs';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import worker, { ROUTES, handleApi, type Env } from '../../worker/index';
import { devApi } from '../../worker/dev';
import { MAX_WAITING, SESSION_COOKIE, WAITING_S } from '../../worker/players';
import { ADMIN, SITE, World, aSave, admin, ann, bob, openDatabase, signingKey, type Browser, type SigningKey } from './live';
import type { PlayerRow } from '../../src/shared/campaign';

let w: World, key: SigningKey, database: Awaited<ReturnType<typeof openDatabase>>;
beforeAll(async () => { key = await signingKey('k1'); database = await openDatabase(); });
afterAll(() => database.close());
beforeEach(async () => { w = new World(database.db, key); await w.wipe(); });

const list = async (b: Browser) => (await (await b.send('GET', '/api/admin/players')).json()) as PlayerRow[];
const find = async (b: Browser, email: string) => (await list(b)).find(p => p.email === email)!;
const set = (b: Browser, id: string, status: string) => b.send('PUT', `/api/admin/players/${id}`, { status });

/** Expected answer: [signed out, waiting, removed, player, another admin]. */
const EXPECT: Record<string, [number, number, number, number, number]> = {
  'GET /api/me': [200, 200, 200, 200, 200],
  'GET /api/signin': [302, 302, 302, 302, 302],
  'GET /api/signin/callback': [400, 400, 400, 400, 400],
  'POST /api/signout': [204, 204, 204, 204, 204],
  // Each caller asks for a save of the first admin's: to everybody else it does not exist.
  'GET /api/saves': [401, 403, 403, 200, 200],
  'GET /api/saves/:id': [401, 403, 403, 404, 404],
  'PUT /api/saves/:id': [401, 403, 403, 200, 200],
  'DELETE /api/saves/:id': [401, 403, 403, 404, 404],
  'GET /api/admin/players': [401, 403, 403, 403, 200],
  'POST /api/admin/players': [401, 403, 403, 403, 200],
  'PUT /api/admin/players/:id': [401, 403, 403, 403, 200],
  'DELETE /api/admin/players/:id/saves': [401, 403, 403, 403, 409],
  'GET /api/aar': [302, 403, 403, 403, 403],
  'POST /api/aar': [401, 403, 403, 403, 403],
};
const bodyFor = (k: string) => (k === 'PUT /api/saves/:id' ? aSave('boss-save') : k === 'POST /api/admin/players' ? { email: 'new@example.com' } : k.startsWith('PUT') ? { status: 'player' } : k.startsWith('POST') ? {} : undefined);

describe('every route, every kind of caller', () => {
  it('the table names every route', () => expect(ROUTES.map(r => `${r.method} ${r.path}`).sort()).toEqual(Object.keys(EXPECT).sort()));

  for (const [k, want] of Object.entries(EXPECT)) {
    it(k, async () => {
      const boss = await w.signedIn(admin);
      const target = (await (await boss.send('POST', '/api/admin/players', { email: 'target@example.com' })).json()) as PlayerRow;
      await boss.send('PUT', '/api/saves/boss-save', aSave('boss-save'));
      const [method, path] = k.replace(':id', k.includes('/admin/') ? target.id : 'boss-save').split(' ') as [string, string];
      const people: Browser[] = [w.browser()];
      for (const status of ['waiting', 'removed', 'player', 'admin']) {
        const person = { sub: `p-${status}`, email: `a-${status}@example.com`, name: status };
        const b = await w.signedIn(person);
        if (status !== 'waiting') await set(boss, (await find(boss, person.email)).id, status);
        people.push(b);
      }
      const before = JSON.stringify(await list(boss));
      for (const [i, b] of people.entries()) {
        const r = await b.send(method, path, bodyFor(k));
        expect(r.status, `caller ${i}`).toBe(want[i]);
        const text = await r.text();
        if (r.status === 401 || r.status === 403) expect(text, 'a refusal carries no data').not.toMatch(/@/);
        if (i === 3 && k.includes('/admin/')) expect(JSON.stringify(await list(boss)), 'nothing changed').toBe(before);
      }
      expect(await (await boss.send('GET', '/api/saves/boss-save')).json(), 'the save of somebody else is as it was').toEqual({ ...aSave('boss-save'), rev: 1 });
      expect(w.calls.some(c => c.url.includes('api.github.com'))).toBe(false);
    });
  }

  it('unknown routes and wrong methods', async () => {
    const b = await w.signedIn(admin);
    for (const p of ['/api', '/api/', '/api/x', '/api/me/x', '/api/admin', '/api/admin/players/a/b', '/api/admin/players/..%2f']) expect((await b.send('GET', p)).status, p).toBe(404);
    const r = await b.send('DELETE', '/api/me');
    expect([r.status, r.headers.get('Allow')]).toEqual([405, 'GET']);
  });

  it('answers are never cached', async () => expect((await w.browser().send('GET', '/api/me')).headers.get('Cache-Control')).toBe('no-store'));
});

describe('requests made by another site', () => {
  it('every changing route refuses a wrong or missing Origin, even with a good cookie, and changes nothing', async () => {
    const boss = await w.signedIn(admin);
    const p = (await (await boss.send('POST', '/api/admin/players', { email: 'target@example.com' })).json()) as PlayerRow;
    for (const r of ROUTES.filter(r => r.method !== 'GET'))
      for (const Origin of ['https://evil.example', 'null', 'none', `${SITE}.evil.example`, SITE.replace('https', 'http')])
        expect((await boss.send(r.method, r.path.replace(':id', p.id), bodyFor(`${r.method} ${r.path}`), { Origin })).status, `${r.path} ${Origin}`).toBe(403);
    expect(await boss.me()).toMatchObject({ status: 'admin' });
    expect((await list(boss)).length).toBe(2);
    expect((await (await boss.send('GET', '/api/saves')).json()) as unknown[]).toEqual([]);
  });
});

describe('the player list', () => {
  it('someone not let in is recorded as waiting; let in, he counts from his next request', async () => {
    const boss = await w.signedIn(admin), a = await w.signedIn(ann);
    const row = await find(boss, ann.email);
    expect(row).toEqual({ id: row.id, name: 'Ann', email: 'ann@example.com', status: 'waiting' });
    expect((await set(boss, row.id, 'player')).status).toBe(200);
    expect(await a.me()).toEqual({ status: 'player', name: 'Ann', id: row.id });
  });

  it('a removed admin loses the admin routes on his next request', async () => {
    const boss = await w.signedIn(admin), a = await w.signedIn(ann);
    const { id } = await find(boss, ann.email);
    await set(boss, id, 'admin');
    expect((await a.send('GET', '/api/admin/players')).status).toBe(200);
    await set(boss, id, 'removed');
    expect((await a.send('GET', '/api/admin/players')).status).toBe(403);
    expect(await a.me()).toEqual({ status: 'removed', name: 'Ann' });
    expect(await (await w.signedIn(ann)).me(), 'signing in again does not help').toEqual({ status: 'removed', name: 'Ann' });
  });

  it('an email let in ahead of time gets in at first sign-in, whatever its capitals', async () => {
    const boss = await w.signedIn(admin);
    const r = await boss.send('POST', '/api/admin/players', { email: '  Bob@Example.com ' });
    expect(await r.json()).toMatchObject({ email: 'bob@example.com', status: 'player' });
    expect(await (await w.signedIn(bob)).me()).toMatchObject({ status: 'player' });
    expect((await list(boss)).length).toBe(2);
  });

  it('adding someone who waits or was removed lets him in, and adding an admin leaves him an admin', async () => {
    const boss = await w.signedIn(admin), a = await w.signedIn(ann);
    await boss.send('POST', '/api/admin/players', { email: ann.email });
    expect(await a.me()).toMatchObject({ status: 'player' });
    await set(boss, (await find(boss, ann.email)).id, 'removed');
    await boss.send('POST', '/api/admin/players', { email: ann.email });
    expect(await a.me()).toMatchObject({ status: 'player' });
    await boss.send('POST', '/api/admin/players', { email: ADMIN });
    expect(await boss.me()).toMatchObject({ status: 'admin' });
    expect((await list(boss)).length).toBe(2);
  });

  it('a waiting player whose email changed picks up the invitation for the new one', async () => {
    const boss = await w.signedIn(admin);
    await w.signedIn(ann);
    await boss.send('POST', '/api/admin/players', { email: 'ann.new@example.com' });
    expect(await (await w.signedIn({ ...ann, email: 'ann.new@example.com' })).me()).toMatchObject({ status: 'player' });
    expect((await list(boss)).length).toBe(2);
  });

  it('an unused invitation is dropped when removed, and cannot be made an admin', async () => {
    const boss = await w.signedIn(admin);
    const p = (await (await boss.send('POST', '/api/admin/players', { email: 'typo@example.com' })).json()) as PlayerRow;
    expect((await set(boss, p.id, 'admin')).status).toBe(409);
    expect(await (await set(boss, p.id, 'removed')).json()).toMatchObject({ status: 'removed' });
    expect((await list(boss)).length).toBe(1);
  });

  it('bad input is refused', async () => {
    const boss = await w.signedIn(admin);
    for (const email of ['', 'x', 'a@b', 'a b@example.com', '<b>@example.com', 7, null, `${'a'.repeat(300)}@example.com`]) expect((await boss.send('POST', '/api/admin/players', { email })).status, String(email)).toBe(400);
    expect((await boss.send('POST', '/api/admin/players', { email: 'x@example.com', pad: 'x'.repeat(5000) })).status).toBe(400);
    const { id } = await find(boss, ADMIN);
    for (const s of ['waiting', 'owner', '']) expect((await set(boss, id, s)).status, s).toBe(400);
    expect((await set(boss, 'nobody', 'player')).status).toBe(404);
  });

  it('the last admin cannot be removed or demoted', async () => {
    const boss = await w.signedIn(admin);
    const { id } = await find(boss, ADMIN);
    for (const s of ['removed', 'player']) expect((await set(boss, id, s)).status).toBe(409);
    expect(await boss.me()).toMatchObject({ status: 'admin' });
  });

  it('two admins removing each other, or themselves, at the same moment leaves exactly one', async () => {
    for (const each of ['other', 'self'] as const) {
      await w.wipe();
      const boss = await w.signedIn(admin), a = await w.signedIn(ann);
      const bossId = (await find(boss, ADMIN)).id, annId = (await find(boss, ann.email)).id;
      await set(boss, annId, 'admin');
      // Both requests are let through the door before either writes, the worst case.
      let inside = 0, open!: () => void;
      const both = new Promise<void>(r => { open = r; });
      const db = w.env.DB!;
      w.env.DB = {
        batch: s => db.batch(s),
        prepare: sql => {
          const s = db.prepare(sql);
          if (!sql.startsWith('UPDATE players SET status')) return s;
          return { bind: (...v) => { const bound = s.bind(...v); return { ...bound, first: async <T>() => { if (++inside === 2) open(); await both; return bound.first<T>(); } } as typeof s; } } as typeof s;
        },
      };
      const [x, y] = each === 'other' ? [annId, bossId] : [bossId, annId];
      const rs = await Promise.all([set(boss, x, 'removed'), set(a, y, 'player')]);
      expect(rs.map(r => r.status).sort()).toEqual([200, 409]);
      const n = await db.prepare("SELECT COUNT(*) n FROM players WHERE status = 'admin'").first<{ n: number }>();
      expect(n!.n).toBe(1);
      w.env.DB = db;
    }
  });
});

describe('strangers cannot fill the list', () => {
  const stranger = (i: number) => ({ sub: `g-s${i}`, email: `s${i}@example.com` });
  const fill = () => w.db.batch(Array.from({ length: MAX_WAITING }, (_, i) =>
    w.db.prepare("INSERT INTO players VALUES (?1, ?2, ?3, NULL, 'waiting', ?4)").bind(`s${i}`, `g-s${i}`, `s${i}@example.com`, w.nowS())));

  it('stops at 50 waiting, stores nothing about the next one and says so, and still lets in the invited and the first admin', async () => {
    await fill();
    const b = w.browser();
    const r = await b.signIn(stranger(999));
    expect(r.status).toBe(503);
    expect(await r.text()).toMatch(/waiting list is full/);
    expect(await b.me()).toEqual({ status: 'out' });
    expect(await (await w.signedIn(stranger(3))).me(), 'already on the list').toEqual({ status: 'waiting' });
    const boss = await w.signedIn(admin);
    expect(await boss.me()).toMatchObject({ status: 'admin' });
    await boss.send('POST', '/api/admin/players', { email: bob.email });
    expect(await (await w.signedIn(bob)).me()).toMatchObject({ status: 'player' });
    expect((await list(boss)).filter(p => p.status === 'waiting').length).toBe(MAX_WAITING);
  });
  it('many at once do not get past the limit', async () => {
    await fill();
    await w.db.prepare("DELETE FROM players WHERE id = 's0'").run();
    await Promise.all([700, 701, 702, 703].map(i => w.browser().signIn(stranger(i))));
    expect((await w.db.prepare('SELECT COUNT(*) n FROM players').first<{ n: number }>())!.n).toBe(MAX_WAITING);
  });
  it('someone who waited over 30 days drops off when the next one arrives', async () => {
    await fill();
    w.time += (WAITING_S + 1) * 1000;
    expect(await (await w.signedIn(stranger(999))).me()).toEqual({ status: 'waiting' });
    expect((await w.db.prepare('SELECT COUNT(*) n FROM players').first<{ n: number }>())!.n).toBe(1);
  });
});

describe('live, preview or off', () => {
  const assets: Env['ASSETS'] = { fetch: async () => new Response('asset') };
  const ask = (env: Env, url: string, method = 'GET') => handleApi(new Request(url, { method }), env, w.deps);
  const PREVIEW = 'https://pr-1-rome-preview.example.workers.dev';

  it('any missing setting turns the live site off. It never becomes a test site', async () => {
    for (const k of ['DB', 'SITE_ORIGIN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ADMIN_EMAIL'] as const)
      for (const v of [undefined, ''])
        for (const r of ROUTES) {
          const got = await ask({ ...w.env, [k]: v } as Env, SITE + r.path.replace(':id', 'x'), r.method);
          expect(got.status, `${k} ${r.path}`).toBe(503);
          expect(await got.text()).toContain(k);
        }
    expect((await ask({ ASSETS: assets }, `${SITE}/api/me`)).status).toBe(503);
    expect((await ask({ ...w.env, SITE_ORIGIN: `${SITE}/` }, `${SITE}/api/me`)).status).toBe(503);
  });

  it('test mode is refused wherever anything real is in reach, at the live address, and under any other spelling', async () => {
    for (const k of ['DB', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'ADMIN_EMAIL', 'GITHUB_TOKEN'] as const)
      expect((await ask({ ASSETS: assets, ROME_MODE: 'test', [k]: w.env[k] } as Env, `${PREVIEW}/api/me`)).status, k).toBe(503);
    expect((await ask({ ...w.env, ROME_MODE: 'test' }, `${SITE}/api/me`)).status).toBe(503);
    expect((await ask({ ASSETS: assets, ROME_MODE: 'test' }, 'https://rome.versluys.us/api/me')).status).toBe(503);
    expect((await ask({ ...w.env, ROME_MODE: 'Test' }, `${SITE}/api/me`)).status).toBe(503);
  });

  it('a preview answers test, and no route there gives anything else', async () => {
    const env: Env = { ASSETS: assets, ROME_MODE: 'test' };
    for (const host of [PREVIEW, 'http://localhost:8787']) {
      expect(await (await ask(env, `${host}/api/me`)).json()).toEqual({ status: 'test', name: 'Test player' });
      for (const back of ['/?view=map', '//evil.example']) expect(new URL((await ask(env, `${host}/api/signin?back=${encodeURIComponent(back)}`)).headers.get('Location')!).origin).toBe(new URL(host).origin);
      for (const r of ROUTES.filter(r => !['/api/me', '/api/signin'].includes(r.path)))
        expect((await ask(env, host + r.path.replace(':id', 'x'), r.method)).status, r.path).toBe(r.path === '/api/aar' ? 503 : 403);
    }
    expect(w.calls).toEqual([]);
  });

  it('the live Worker answers only at its own address, even to a good cookie', async () => {
    const boss = await w.signedIn(admin);
    for (const host of ['https://rome.example.workers.dev', 'https://1234abcd-rome.example.workers.dev', SITE.replace('https', 'http')])
      for (const r of ROUTES) {
        const got = await handleApi(new Request(host + r.path.replace(':id', 'x'), { method: r.method, headers: { Cookie: `${SESSION_COOKIE}=${boss.cookies.get(SESSION_COOKIE)}`, ...(r.method === 'GET' ? {} : { Origin: host }) } }), w.env, w.deps);
        expect(got.status, `${host} ${r.path}`).toBe(403);
      }
  });

  it('a broken database is a plain 500 with nothing in it', async () => {
    const env = { ...w.env, DB: { prepare: () => { throw new Error('ann@example.com'); }, batch: async () => { throw new Error('x'); } } } as Env;
    const r = await handleApi(new Request(`${SITE}/api/me`, { headers: { Cookie: `${SESSION_COOKIE}=x` } }), env, w.deps);
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain('@');
  });
});

describe('the sandbox battle, the viewer and the map', () => {
  const PAGES = ['/', '/?view=map', '/?view=battlefield', '/index.html', '/assets/index.js', '/playtest/questions.json', '/apiary'];
  it('are served with no sign-in, whether or not sign-in is set up', async () => {
    for (const env of [w.env, { ASSETS: w.env.ASSETS }, { ASSETS: w.env.ASSETS, ROME_MODE: 'test' }, { ...w.env, ROME_MODE: 'test' }] as Env[])
      for (const p of PAGES) {
        const r = await worker.fetch(new Request(SITE + p), { ...env, DB: undefined });
        expect([p, r.status, await r.text()]).toEqual([p, 200, 'asset']);
      }
    expect((await worker.fetch(new Request(`${SITE}/api/me`), { ASSETS: w.env.ASSETS })).status).toBe(503);
  });

  const settings = (f: string) => readFileSync(f, 'utf8').replace(/#.*$/gm, '');
  it('never reach the Worker at all: only /api/* does', () => expect(settings('wrangler.toml')).toMatch(/run_worker_first\s*=\s*\["\/api\/\*"\]/));

  it('the settings files keep previews and live apart', () => {
    const live = settings('wrangler.toml');
    expect(live).not.toMatch(/ROME_MODE/);
    // The real database may be named in wrangler.toml only once previews are uploaded as another Worker.
    if (/d1_databases/.test(live)) expect(readFileSync('.github/workflows/ci.yml', 'utf8')).toMatch(/versions upload -c wrangler\.preview\.toml/);
    if (!existsSync('wrangler.preview.toml')) return;
    const preview = settings('wrangler.preview.toml');
    expect(preview).toMatch(/^name = "rome-preview"$/m);
    expect(preview).toMatch(/^ROME_MODE = "test"$/m);
    expect(preview).not.toMatch(/d1_databases|routes|SITE_ORIGIN|GOOGLE|TOKEN|EMAIL/);
  });
});

describe('local dev (worker/dev.ts)', () => {
  let s: ViteDevServer;
  beforeAll(async () => { s = await createServer({ configFile: false, plugins: [devApi()], server: { port: 0, host: '127.0.0.1' }, optimizeDeps: { noDiscovery: true }, logLevel: 'silent' }); await s.listen(); });
  afterAll(() => s.close());
  it('answers like a preview', async () => {
    const at = s.resolvedUrls!.local[0]!;
    expect(await (await fetch(`${at}api/me`)).json()).toEqual({ status: 'test', name: 'Test player' });
    expect((await fetch(`${at}api/aar`, { method: 'POST', body: '{}' })).status).toBe(503);
    for (const [back, to] of [['/?view=map', '/?view=map'], ['//evil.example', '/'], ['/.//evil.example', '/evil.example']])
      expect((await fetch(`${at}api/signin?back=${encodeURIComponent(back!)}`, { redirect: 'manual' })).headers.get('Location')).toBe(to);
  });
});
