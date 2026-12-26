// The save routes (#250). Refusals first. access.test.ts has every kind of caller for every route.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PlayerRow } from '../../src/shared/campaign';
import { PLAYER_HEADER, SAVES_MAX, SAVE_BYTES_MAX, START_OF_TURN, type SentFile, type SentMeta } from '../../src/saves/wire';
import { World, aSave, admin, ann, bob, openDatabase, signingKey, type Browser, type SigningKey } from './live';

let w: World, key: SigningKey, database: Awaited<ReturnType<typeof openDatabase>>, boss: Browser, a: Browser, b: Browser;
beforeAll(async () => { key = await signingKey('k1'); database = await openDatabase(); });
afterAll(() => database.close());
beforeEach(async () => {
  w = new World(database.db, key);
  await w.wipe();
  boss = await w.signedIn(admin);
  for (const p of [ann, bob]) await boss.send('POST', '/api/admin/players', { email: p.email });
  [a, b] = [await w.signedIn(ann), await w.signedIn(bob)];
});

const put = (x: Browser, s: SentFile, headers?: Record<string, string>) => x.send('PUT', `/api/saves/${s.id}`, s, headers);
const get = (x: Browser, id: string) => x.send('GET', `/api/saves/${id}`);
const metas = async (x: Browser) => (await (await x.send('GET', '/api/saves')).json()) as SentMeta[];
const rows = async () => (await (await boss.send('GET', '/api/admin/players')).json()) as PlayerRow[];
const rowOf = async (email: string) => (await rows()).find(p => p.email === email)!;
const { state: _, ...META } = aSave('s1');

describe('somebody else\'s saves', () => {
  it('cannot be listed, read, written or deleted, even by an admin', async () => {
    await put(a, aSave('s1'));
    for (const x of [b, boss]) {
      expect(await metas(x)).toEqual([]);
      const r = await get(x, 's1'), missing = await get(x, 'nothing');
      expect([r.status, await r.text()]).toEqual([404, await missing.text()]);
      expect((await x.send('DELETE', '/api/saves/s1')).status).toBe(404);
      expect((await x.send('DELETE', '/api/saves/s1?rev=1')).status).toBe(404);
      // Writing over it is the same as writing over one that is gone.
      expect((await put(x, aSave('s1', { rev: 1, stamp: 'mine' }))).status).toBe(410);
    }
    // The same id under two players is two saves.
    expect((await put(b, aSave('s1', { state: { turn: 9 } as never }))).status).toBe(200);
    expect(await (await get(a, 's1')).json()).toEqual({ ...aSave('s1'), rev: 1 });
    await b.send('DELETE', '/api/saves/s1');
    expect((await metas(a)).length).toBe(1);
  });

  it('are not sent for him, or listed to him, when he signed in while a page of the first was open', async () => {
    const annId = (await rowOf(ann.email)).id, meant = { [PLAYER_HEADER]: annId };
    expect((await put(a, aSave('s1'), meant)).status).toBe(200);
    for (const [m, p, body] of [['GET', '/api/saves'], ['GET', '/api/saves/s1'], ['PUT', '/api/saves/s2', aSave('s2')], ['DELETE', '/api/saves/s1']] as const)
      expect((await b.send(m, p, body, meant)).status, `${m} ${p}`).toBe(403);
    expect(await metas(b)).toEqual([]);
  });

  it('a removed player is refused from his next request, his saves stay, and he gets them back when let in again', async () => {
    await put(a, aSave('s1'));
    const { id } = await rowOf(ann.email);
    await boss.send('PUT', `/api/admin/players/${id}`, { status: 'removed' });
    for (const r of [await a.send('GET', '/api/saves'), await get(a, 's1'), await put(a, aSave('s1', { rev: 1 })), await a.send('DELETE', '/api/saves/s1')]) expect(r.status).toBe(403);
    await boss.send('PUT', `/api/admin/players/${id}`, { status: 'player' });
    expect((await metas(a)).map(m => m.rev)).toEqual([1]);
  });

  it('a save that is on its way while he is removed is not stored', async () => {
    const { id } = await rowOf(ann.email), db = w.env.DB!;
    await put(a, aSave('s1'));
    // The removal lands after the door and before the write.
    w.env.DB = { batch: s => db.batch(s), prepare: sql => { const s = db.prepare(sql); return !/^(INSERT INTO|UPDATE) saves/.test(sql) ? s : { bind: (...v) => { const bound = s.bind(...v); return { ...bound, first: async <T>() => { await db.prepare("UPDATE players SET status = 'removed' WHERE id = ?1").bind(id).run(); return bound.first<T>(); } } as typeof s; } } as typeof s; } };
    expect((await put(a, aSave('s2'))).status).toBe(403);
    await db.prepare("UPDATE players SET status = 'player' WHERE id = ?1").bind(id).run();
    expect((await put(a, aSave('s1', { rev: 1, stamp: 'late' }))).status).toBe(409);
    expect((await db.prepare('SELECT rev FROM saves').all<{ rev: number }>()).results).toEqual([{ rev: 1 }]);
  });
});

describe('storing and loading', () => {
  it('gives back what was stored, and a list without the campaigns', async () => {
    const s = aSave('s1', { kind: 'named', name: 'North <b>', stamp: 'x1', state: { turn: 3, later: { field: ['kept', null] } } as never });
    expect(await (await put(a, s)).json()).toEqual({ ...META, kind: 'named', name: 'North <b>', stamp: 'x1', rev: 1 });
    expect(await (await get(a, 's1')).json()).toEqual({ ...s, rev: 1 });
    await put(a, aSave('s0', { savedAt: '2026-12-22T17:30:00.000Z' }));
    const all = await metas(a);
    expect(all.map(m => m.id)).toEqual(['s0', 's1']);
    expect(JSON.stringify(all)).not.toContain('state');
  });

  it('counts up at every write, and refuses one based on an older copy with what is there now', async () => {
    await put(a, aSave('s1', { stamp: 'x1' }));
    expect(await (await put(a, aSave('s1', { rev: 1, stamp: 'x2' }))).json()).toMatchObject({ rev: 2 });
    for (const rev of [0, 1, 3]) {
      const r = await put(a, aSave('s1', { rev, stamp: 'x3', state: { turn: 99 } as never }));
      expect([r.status, await r.json()]).toEqual([409, { current: { ...META, stamp: 'x2', rev: 2 } }]);
    }
    expect(((await (await get(a, 's1')).json()) as SentFile).state).toEqual(aSave('s1').state);
  });

  it('of two devices writing at the same moment one is told about the other', async () => {
    await put(a, aSave('s1'));
    const phone = await w.signedIn(ann);
    for (const [rev, id] of [[1, 's1'], [0, 's2']] as const) {
      const rs = await Promise.all([put(a, aSave(id, { rev, stamp: 'laptop' })), put(phone, aSave(id, { rev, stamp: 'phone' }))]);
      expect(rs.map(r => r.status).sort()).toEqual([200, 409]);
    }
  });

  it('the same write arriving twice is stored once', async () => {
    const s = aSave('s1', { stamp: 'x1' });
    expect([(await put(a, s)).status, await (await put(a, s)).json()]).toEqual([200, { ...META, stamp: 'x1', rev: 1 }]);
    // Without a stamp nobody can tell, so it counts as another device's.
    await put(a, aSave('s2'));
    expect((await put(a, aSave('s2'))).status).toBe(409);
  });

  it('deletes the copy the player saw, not a newer one', async () => {
    await put(a, aSave('s1')); await put(a, aSave('s1', { rev: 1 }));
    expect((await a.send('DELETE', '/api/saves/s1?rev=1')).status).toBe(409);
    expect((await a.send('DELETE', '/api/saves/s1?rev=x')).status).toBe(400);
    expect((await a.send('DELETE', '/api/saves/s1?rev=2')).status).toBe(204);
    expect((await a.send('DELETE', '/api/saves/s1?rev=2')).status).toBe(404);
    expect((await put(a, aSave('s1', { rev: 2 }))).status, 'one deleted elsewhere is not quietly made again').toBe(410);
  });

  it('a date in the future is brought back to now, so it cannot stay on top of the list', async () => {
    expect(await (await put(a, aSave('s1', { savedAt: '2031-01-01T00:00:00.000Z' }))).json()).toMatchObject({ savedAt: '2026-12-22T18:00:00.000Z' });
  });

  it('refuses one that is too large, in plain words', async () => {
    const pad = (n: number) => aSave('s1', { state: { pad: 'x'.repeat(n) } as never }), room = SAVE_BYTES_MAX - JSON.stringify(pad(0)).length;
    expect((await put(a, pad(room))).status).toBe(200);
    const r = await put(a, { ...pad(room + 1), id: 's1' });
    expect([r.status, await r.json()]).toEqual([413, { error: 'This save is too large for the server, which takes 512 KB at most.' }]);
    // Counted in bytes, not letters.
    expect((await put(a, aSave('s2', { state: { pad: '\u00e9'.repeat(room / 2 + 100) } as never }))).status).toBe(413);
  });

  it('takes the automatic save of the start of a turn, by its one fixed name', async () => {
    expect(await (await put(a, aSave('s1', { name: START_OF_TURN }))).json()).toMatchObject({ kind: 'auto', name: START_OF_TURN, rev: 1 });
    expect((await metas(a))[0]).toMatchObject({ kind: 'auto', name: START_OF_TURN });
    expect(await metas(b)).toEqual([]);
  });

  it('stops at 200 saves, and says so', async () => {
    const { id } = await rowOf(ann.email);
    await w.db.batch(Array.from({ length: SAVES_MAX - 1 }, (_, i) => w.db.prepare("INSERT INTO saves VALUES (?1, ?2, 'c', 'auto', NULL, 1, 1, '', 1, '{}', NULL, '{}')").bind(id, `n${i}`)));
    const rs = await Promise.all(['x', 'y', 'z'].map(i => put(a, aSave(i))));
    expect(rs.map(r => r.status).sort()).toEqual([200, 422, 422]);
    expect((await put(b, aSave('x'))).status, 'each player has his own room').toBe(200);
    expect((await put(a, aSave('n0', { rev: 1 }))).status, 'one that is there can still be written').toBe(200);
  });

  it('refuses what is not a save, and stores nothing of it', async () => {
    const good = aSave('s1'), { summary } = good;
    const bad: Record<string, unknown>[] = [
      { id: 's2' }, { campaign: undefined }, { campaign: 'a b' }, { kind: 'quick' }, { kind: 'named' }, { kind: 'named', name: 'x'.repeat(201) }, { name: 'auto with a name' }, { kind: 'battle', name: START_OF_TURN },
      { format: 0 }, { format: '1' }, { rev: -1 }, { rev: 1.5 }, { rev: undefined }, { savedAt: 'soon' }, { stamp: 7 }, { stamp: '' }, { state: undefined }, { state: [] }, { state: 'x' },
      { summary: undefined }, { summary: { ...summary, faction: 'rome' } }, { summary: { ...summary, heir: 'toString' } }, { summary: { ...summary, turn: 0 } }, { summary: { ...summary, won: 'many' } }, { summary: { ...summary, regions: null } },
    ];
    for (const o of bad) {
      const r = await a.send('PUT', '/api/saves/s1', { ...good, ...o });
      expect([r.status, typeof ((await r.json()) as { error: unknown }).error], JSON.stringify(o)).toEqual([400, 'string']);
    }
    for (const body of [undefined, null, [], 'x', 7]) expect((await a.send('PUT', '/api/saves/s1', body)).status).toBe(400);
    expect(await metas(a)).toEqual([]);
  });
});

describe('what the admin sees', () => {
  it('when a player last saved and the summary of that save, and nothing else of it', async () => {
    expect(await rowOf(ann.email)).not.toHaveProperty('lastPlayed');
    await put(a, aSave('s1', { kind: 'named', name: 'My secret name', summary: { faction: 'valley', heir: 'livara', turn: 9, regions: 7, won: 2, lost: 1, extra: 'typed' } as never }));
    w.time += 60_000;
    await put(a, aSave('s2', { savedAt: '2020-01-01T00:00:00.000Z', summary: { faction: 'basin', turn: 2, regions: 5, won: 0, lost: 0 } }));
    const row = await rowOf(ann.email);
    // The server's clock decides which is newest, not the browser's.
    expect(row).toEqual({ id: row.id, name: 'Ann', email: ann.email, status: 'player', lastPlayed: '2026-12-22T18:01:00.000Z', summary: { faction: 'basin', turn: 2, regions: 5, won: 0, lost: 0 } });
    // How the turn began is sent after his orders, and is older than they are.
    w.time += 1000;
    await put(a, aSave('s3', { name: START_OF_TURN, summary: { faction: 'basin', turn: 2, regions: 4, won: 0, lost: 0 } }));
    expect((await rowOf(ann.email)).summary).toMatchObject({ regions: 5 });
    await a.send('DELETE', '/api/saves/s2');
    expect((await rowOf(ann.email)).summary).toEqual({ faction: 'valley', heir: 'livara', turn: 9, regions: 7, won: 2, lost: 1 });
    expect(JSON.stringify(await rows())).not.toMatch(/secret|state|typed/);
    expect(await rowOf(bob.email)).not.toHaveProperty('summary');
    expect(await (await boss.send('PUT', `/api/admin/players/${row.id}`, { status: 'removed' })).json(), 'an answer to a change has them too').toMatchObject({ status: 'removed', summary: { turn: 9 } });
  });

  it('deletes the saves of a removed player only, and only his', async () => {
    await put(a, aSave('s1')); await put(a, aSave('s2')); await put(b, aSave('s1'));
    const { id } = await rowOf(ann.email);
    const del = (x = id) => boss.send('DELETE', `/api/admin/players/${x}/saves`);
    expect((await del()).status).toBe(409);
    expect((await metas(a)).length).toBe(2);
    await boss.send('PUT', `/api/admin/players/${id}`, { status: 'removed' });
    expect((await del()).status).toBe(204);
    expect((await del()).status).toBe(204);
    expect((await del('nobody')).status).toBe(404);
    expect(await rowOf(ann.email)).not.toHaveProperty('summary');
    expect((await metas(b)).length).toBe(1);
    await boss.send('PUT', `/api/admin/players/${id}`, { status: 'player' });
    expect(await metas(a)).toEqual([]);
  });
});
