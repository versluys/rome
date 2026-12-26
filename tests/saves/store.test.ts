// The browser side of the saves (#250), against the real Worker: two devices, two windows, no signal, no
// room, and two people on one browser.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OLD_KEY } from '../../src/saves/bring';
import { TOO_NEW } from '../../src/saves/format';
import { FAR_AWAY, NOWHERE, NO_ROOM, OTHER_NAME } from '../../src/saves/store';
import { SAVES_MAX, START_OF_TURN, type SentFile, type SentMeta } from '../../src/saves/wire';
import type { CampaignState, PlayerRow } from '../../src/shared/campaign';
import { World, admin, ann, bob, openDatabase, signingKey, type Browser, type SigningKey } from '../worker/live';
import { Device, quiet, saveOf, type Page } from './devices';

let w: World, key: SigningKey, database: Awaited<ReturnType<typeof openDatabase>>, boss: Browser, laptop: Device, phone: Device;
beforeAll(async () => { key = await signingKey('k1'); database = await openDatabase(); });
afterEach(quiet);
afterAll(() => database.close());
beforeEach(async () => {
  w = new World(database.db, key);
  await w.wipe();
  boss = await w.signedIn(admin);
  for (const p of [ann, bob]) await boss.send('POST', '/api/admin/players', { email: p.email });
  laptop = new Device(w, await w.signedIn(ann));
  phone = new Device(w, await w.signedIn(ann));
});

/** What the server holds for whoever is signed in on a device: id or name, turn and number. */
const stored = async (d: Device = laptop) => ((await (await d.browser.send('GET', '/api/saves')).json()) as SentMeta[]).map(m => `${m.name ?? m.id} t${m.summary.turn} r${m.rev}`).sort();
const turnOf = async (p: Page, id: string) => (await p.store.load(id)).state.turn;
const setStatus = async (email: string, status: string) => { const rows = (await (await boss.send('GET', '/api/admin/players')).json()) as PlayerRow[]; await boss.send('PUT', `/api/admin/players/${rows.find(r => r.email === email)!.id}`, { status }); };

describe('from the laptop to the phone', () => {
  it('a campaign saved in one browser opens in another and goes on in the same save', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await a.save('auto', 2);
    await quiet();
    const b = await phone.page();
    expect(await b.see()).toEqual(['auto t2']);
    expect(await turnOf(b, 'auto')).toBe(2);
    await b.save('auto', 3);
    await quiet();
    expect(await a.see()).toEqual(['auto t3']);
    expect(await turnOf(a, 'auto')).toBe(3);
    expect([a.asked, b.asked]).toEqual([[], []]);
    expect(await stored()).toEqual(['auto t3 r3']);
  });

  it('gives back exactly what was saved, unknown fields and all', async () => {
    const s = saveOf('auto', 4, w.time, { state: { turn: 4, towns: { b: 'valley', a: 'basin' }, later: [1, { x: null }] } as never });
    await (await laptop.page()).store.save(s);
    await quiet();
    const back = await (await phone.page()).store.load('auto');
    expect(back).toEqual({ ...s, savedAt: expect.any(String), rev: 1 });
    expect(JSON.stringify(back.state)).toBe(JSON.stringify(s.state));
  });

  it('a save deleted on one device is gone from the other', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await quiet();
    const b = await phone.page();
    await b.store.load('auto');
    await a.store.remove('auto');
    expect(await a.see()).toEqual([]);
    await quiet();
    expect(await b.see()).toEqual([]);
    expect([...phone.disk.m.keys()].filter(k => k.includes('auto'))).toEqual([]);
  });
});

describe('no signal', () => {
  it('an open campaign keeps saving here, and it arrives when there is a signal', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await quiet();
    laptop.signal = 'off';
    await a.save('auto', 2); await a.save('battle', 2, { kind: 'battle' }); await a.save('auto', 3);
    await quiet();
    expect(await a.see()).toEqual(['auto t3 waiting', 'battle t2 waiting']);
    expect(await turnOf(a, 'auto')).toBe(3);
    expect(await stored()).toEqual(['auto t1 r1']);
    laptop.signal = 'on';
    a.store.wake(); await quiet();
    expect(await stored()).toEqual(['auto t3 r2', 'battle t2 r1']);
    expect(await a.see()).toEqual(['auto t3', 'battle t2']);
  });

  it('tries again by itself, less and less often', async () => {
    const a = await laptop.page();
    laptop.signal = 'broken';
    await a.save('auto', 1); await quiet();
    expect([a.timers.length, laptop.sent.filter(x => x.startsWith('PUT')).length]).toEqual([1, 1]);
    a.timers.shift()!(); await quiet();
    expect([a.timers.length, await stored()]).toEqual([1, []]);
    laptop.signal = 'on';
    a.timers.shift()!(); await quiet();
    expect([a.timers.length, await stored()]).toEqual([0, ['auto t1 r1']]);
  });

  it('a hotel\'s sign-in page is not taken for an answer', async () => {
    const a = await laptop.page();
    laptop.signal = 'hotel';
    await a.save('auto', 1); await quiet();
    expect(await a.see()).toEqual(['auto t1 waiting']);
  });

  it('a page opened while the server cannot be reached goes on as the last player, with the saves kept here', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await quiet();
    await (await phone.page()).save('other', 2, { campaign: 'c2' }); await quiet();
    laptop.signal = 'off';
    const again = laptop.open();
    expect(await again.store.me()).toEqual({ status: 'player', name: 'Ann' });
    expect(await again.see()).toEqual(['auto t1']);
    await again.store.load('auto'); await again.save('auto', 2);
    await expect(again.store.load('other')).rejects.toThrow(FAR_AWAY);
    laptop.signal = 'on';
    again.store.wake(); await quiet();
    expect(await stored()).toEqual(['auto t2 r2', 'other t2 r1']);
    // Somebody nobody has seen here gets nothing.
    phone.disk.m.clear(); phone.signal = 'off';
    await expect(phone.open().store.me()).rejects.toThrow(/signal/);
  });

  it('a phone put to sleep in the middle of sending does not argue with itself', async () => {
    const a = await phone.page();
    phone.signal = 'lost';
    await a.save('auto', 1); await quiet(); // Arrived. The answer did not.
    expect([await stored(), await a.see()]).toEqual([['auto t1 r1'], ['auto t1 waiting']]);
    await a.save('auto', 2); await a.save('auto', 3); await quiet();
    phone.signal = 'on';
    a.store.wake(); await quiet();
    expect(await a.see()).toEqual(['auto t3']);
    // The same once more, after the page was closed.
    phone.signal = 'lost';
    await a.save('auto', 4); await quiet();
    phone.signal = 'on';
    const b = await phone.page();
    expect([a.asked, b.asked, await b.see(), await stored()]).toEqual([[], [], ['auto t4'], ['auto t4 r3']]);
  });

  it('a deletion waits for a signal too, and an answer that is lost changes nothing', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await a.save('old', 1, { kind: 'named', name: 'Old' }); await quiet();
    laptop.signal = 'off';
    await a.store.remove('auto');
    expect(await a.see()).toEqual(['Old t1']);
    expect(await stored()).toEqual(['Old t1 r1', 'auto t1 r1']);
    laptop.signal = 'lost';
    a.store.wake(); await quiet();
    laptop.signal = 'on';
    const b = await laptop.page();
    expect([await stored(), await b.see(), await a.see()]).toEqual([['Old t1 r1'], ['Old t1'], ['Old t1']]);
    // Deleted before the server ever answered for it.
    laptop.signal = 'lost';
    await b.save('auto2', 1); await quiet();
    await b.store.remove('auto2');
    laptop.signal = 'on';
    b.store.wake(); await quiet();
    expect([await stored(), await b.see()]).toEqual([['Old t1 r1'], ['Old t1']]);
  });
});

describe('two devices that moved on separately', () => {
  let a: Page, b: Page;
  /** Both from turn 1. The laptop is on turn 5 and sent it, the phone on turn 3 without a signal. */
  beforeEach(async () => {
    a = await laptop.page();
    await a.save('auto', 1); await quiet();
    b = await phone.page();
    await b.store.load('auto');
    phone.signal = 'off';
    await b.save('auto', 3);
    await a.save('auto', 5); await quiet();
    phone.signal = 'on';
  });

  it('both copies stay until the player answers, and the rest goes on being sent', async () => {
    b.store.wake(); await quiet();
    expect(b.asked.map(([m, t]) => [m.id, m.summary.turn, t.summary.turn])).toEqual([['auto', 3, 5]]);
    await b.save('note', 4, { kind: 'named', name: 'Note' }); await quiet();
    b.store.wake(); await quiet();
    expect([b.asked.length, await b.see(), await stored()]).toEqual([1, ['Note t4', 'auto t3 waiting'], ['Note t4 r1', 'auto t5 r2']]);
    // He closes the page without an answer. The next one asks again.
    const c = phone.open();
    c.answer = 'both';
    await c.store.me(); await quiet();
    expect(await stored()).toEqual([`${OTHER_NAME} t5 r1`, 'Note t4 r1', 'auto t3 r3']);
  });

  it('keep both: the other copy is safe on the server before this one takes its place', async () => {
    b.answer = 'both';
    phone.sent.length = 0;
    b.store.wake(); await quiet();
    const puts = phone.sent.filter(x => x.startsWith('PUT'));
    expect(puts.length).toBe(3); // The refused one, the copy, and then this one.
    expect(puts[1]).not.toContain('/auto');
    expect(puts[2]).toContain('/auto');
    expect(await b.see(), 'the one he plays on with first, though the other was saved later').toEqual(['auto t3', `${OTHER_NAME} t5`]);
    const copy = (await b.store.list())[1]!;
    expect(await turnOf(b, copy.id)).toBe(5);
    expect(await stored()).toEqual([`${OTHER_NAME} t5 r1`, 'auto t3 r3']);
  });

  it('keep mine and keep the other\'s do what they say, and nobody is asked twice', async () => {
    b.answer = 'mine';
    b.store.wake(); await quiet();
    expect([await b.see(), await stored(), b.asked.length]).toEqual([['auto t3'], ['auto t3 r3'], 1]);
    // Now the laptop, which still thinks it is on turn 5.
    a.answer = 'theirs';
    await a.save('auto', 6); await quiet();
    expect(a.asked.map(([m, t]) => [m.summary.turn, t.summary.turn])).toEqual([[6, 3]]);
    expect([await a.see(), await stored()]).toEqual([['auto t3'], ['auto t3 r3']]);
    expect(await turnOf(a, 'auto')).toBe(3);
  });

  it('who lists or loads right after an answer sees it carried out', async () => {
    b.store.wake(); await quiet();
    phone.signal = 'off'; // Not even a signal is needed any more.
    b.give!('theirs');
    const [seen, turn] = await Promise.all([b.see(), turnOf(b, 'auto')]);
    expect([seen, turn]).toEqual([['auto t5'], 5]);
  });

  it('a map that is still open on the copy he turned down does not write over the one he chose', async () => {
    b.answer = 'theirs';
    b.store.wake(); await quiet();
    await b.save('auto', 4); await quiet();
    const all = await stored();
    expect(all.length).toBe(2);
    expect(all).toContain('auto t5 r2');
  });

  it('asks again when the other device moved on during the question', async () => {
    b.store.wake(); await quiet();
    await a.save('auto', 6); await quiet();
    b.answer = 'both';
    b.give!('mine'); await quiet();
    expect(b.asked.map(([, t]) => t.summary.turn)).toEqual([5, 6]);
    expect(await stored()).toEqual([`${OTHER_NAME} t6 r1`, 'auto t3 r4']);
  });

  it('no room for the second copy: nothing is given up, and he is asked again', async () => {
    b.answer = 'both';
    phone.disk.fill(20);
    b.store.wake(); await quiet();
    expect([await b.see(), await stored()]).toEqual([['auto t3 waiting'], ['auto t5 r2']]);
    phone.disk.room = 5e6;
    b.store.wake(); await quiet();
    expect(await stored()).toEqual([`${OTHER_NAME} t5 r1`, 'auto t3 r3']);
  });

  it('deleted on the one while the other played on: what was played is kept as a save of its own', async () => {
    await a.store.remove('auto'); await quiet();
    b.store.wake(); await quiet();
    expect(b.asked).toEqual([]);
    const all = await b.store.list();
    expect(all.map(l => [l.summary.turn, l.waiting])).toEqual([[3, false]]);
    expect(all[0]!.id).not.toBe('auto');
    await b.save('auto', 4); await quiet(); // The open campaign still uses the old id.
    expect((await b.store.list()).map(l => [l.id, l.summary.turn])).toEqual([[all[0]!.id, 4]]);
  });

  it('a deletion does not take a copy the player never saw', async () => {
    phone.signal = 'off';
    await b.store.remove('auto');
    phone.signal = 'on';
    b.store.wake(); await quiet();
    expect([await b.see(), await stored()]).toEqual([['auto t5'], ['auto t5 r2']]);
  });
});

describe('orders within a turn', () => {
  /** What the page keeps after an order: the same turn, another state. With the first order comes the start of the turn. */
  const order = (p: Page, turn: number, n: number) => p.save('auto', turn, { state: { turn, seed: 1, orders: n } as unknown as CampaignState });
  const start = (p: Page, turn: number, seed = 1) => p.save('start', turn, { name: START_OF_TURN, state: { turn, seed } as CampaignState });
  const puts = (d: Device) => d.sent.filter(x => x.startsWith('PUT'));
  const orders = async (d: Device) => ((await (await d.browser.send('GET', '/api/saves/auto')).json()) as { state: { orders?: number } }).state.orders;

  it('thirty of them are in the browser each time, and few are sent', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await a.save('auto', 2); await quiet();
    laptop.sent.length = 0;
    await Promise.all([order(a, 2, 1), start(a, 2)]); await quiet(); // As the page does it, in one breath.
    expect(puts(laptop), 'the start of the turn is new, and his first order goes with it, before it').toEqual(['PUT /api/saves/auto', 'PUT /api/saves/start']);
    for (let n = 2; n <= 30; n++) {
      await order(a, 2, n); await quiet();
      expect((await a.store.load('auto')).state).toMatchObject({ orders: n });
      expect(a.timers.length).toBe(1);
    }
    expect(puts(laptop).length).toBe(2);
    a.timers.shift()!(); await quiet();
    expect([puts(laptop).length, a.timers.length, await orders(laptop)]).toEqual([3, 0, 30]);
    await a.save('auto', 3); await quiet();
    expect([puts(laptop).length, a.asked]).toEqual([4, []]);
  });

  it('go at once when the page leaves, his orders before the start of the turn, and at once while it is away', async () => {
    const a = await phone.page();
    await a.save('auto', 2); await quiet();
    await order(a, 2, 1); await quiet();
    expect(await orders(phone)).toBeUndefined();
    phone.sent.length = 0;
    a.store.leaving(); await quiet();
    expect([await orders(phone), a.timers.length]).toEqual([1, 0]);
    await Promise.all([start(a, 2), order(a, 2, 2)]); await quiet();
    expect(puts(phone)[1], 'a page that dies may send only one').toBe('PUT /api/saves/auto');
    expect(await orders(phone)).toBe(2);
    a.store.wake(); await quiet();
    await order(a, 2, 3); await quiet();
    expect(await orders(phone)).toBe(2);
  });

  it('go on the next device: the laptop has what the phone sent when it was put away', async () => {
    const a = await phone.page();
    await a.save('auto', 2); await order(a, 2, 1); await start(a, 2);
    a.store.leaving(); await quiet();
    const b = await laptop.page();
    expect(await b.see(), 'Continue opens the first').toEqual(['auto t2', `${START_OF_TURN} t2`]);
    expect((await b.store.load('auto')).state).toMatchObject({ orders: 1 });
    await order(b, 2, 2); b.store.leaving(); await quiet();
    expect([await orders(laptop), a.asked, b.asked]).toEqual([2, [], []]);
  });

  it('the start of the turn is never first, whatever the clocks say', async () => {
    const a = await laptop.page();
    await order(a, 2, 1);
    await a.save('start', 2, { name: START_OF_TURN, savedAt: new Date(w.time + 1e9).toISOString() });
    await quiet();
    expect(await a.see()).toEqual(['auto t2', `${START_OF_TURN} t2`]);
    expect(await (await phone.page()).see()).toEqual(['auto t2', `${START_OF_TURN} t2`]);
  });

  it('loading the start of the turn and playing on takes the place of the orders, not of the start', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await order(a, 2, 1); await start(a, 2); await quiet();
    const b = await phone.page();
    await b.see();
    await b.store.load('start');
    await order(b, 2, 7); b.store.leaving(); await quiet();
    expect([await orders(phone), (await stored()).map(x => x.split(' r')[0]), b.asked]).toEqual([7, [`${START_OF_TURN} t2`, 'auto t2'], []]);
  });

  it('a save opened from the orders does not write the start of the next turn over them', async () => {
    const a = await laptop.page();
    await order(a, 2, 1); await quiet();
    await a.store.load('auto');
    laptop.signal = 'off'; // Nothing is on its way while the test looks: the list sends what waits.
    await Promise.all([order(a, 2, 2), start(a, 2)]); await quiet();
    expect(await a.see()).toEqual(['auto t2 waiting', `${START_OF_TURN} t2 waiting`]);
    expect([(await a.store.load('auto')).state, (await a.store.load('start')).state]).toEqual([{ turn: 2, seed: 1, orders: 2 }, { turn: 2, seed: 1 }]);
    laptop.signal = 'on'; a.store.wake(); await quiet();
    expect([await orders(laptop), await stored(), a.asked]).toEqual([2, [`${START_OF_TURN} t2 r1`, 'auto t2 r2'], []]);
  });

  it('two devices from the same start: one question, about the orders, and one start', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await order(a, 1, 1); await start(a, 1); await a.save('auto', 2); await quiet();
    const b = await phone.page();
    await b.see(); await b.store.load('auto');
    phone.signal = 'off';
    await order(b, 2, 5); await start(b, 2);
    await order(a, 2, 9); await start(a, 2); a.store.leaving(); await quiet();
    phone.signal = 'on';
    b.store.wake(); await quiet();
    expect([b.asked.length, (await stored()).filter(x => x.startsWith(START_OF_TURN)).length]).toEqual([1, 1]);
    // An order of the last seconds is kept while he reads the question. His answer still holds.
    await order(b, 2, 6);
    b.give!('theirs'); await quiet();
    expect([b.asked.length, await orders(phone), (await b.store.load('auto')).state]).toEqual([1, 9, expect.objectContaining({ orders: 9 })]);
  });

  it('two devices with different starts keep both, without a question of its own', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await start(a, 1); await quiet();
    const b = await phone.page();
    await b.see(); await b.store.load('auto');
    phone.signal = 'off'; await start(b, 2, 77);
    await start(a, 3); await quiet();
    phone.signal = 'on'; b.store.wake(); await quiet();
    expect([b.asked, (await stored()).filter(x => x.startsWith(START_OF_TURN)).map(x => x.split(' ').at(-2))]).toEqual([[], ['t2', 't3']]);
    await start(b, 4); await quiet();
    expect((await stored()).filter(x => x.startsWith(START_OF_TURN)).map(x => x.split(' ').at(-2)), 'and each goes on in its own').toEqual(['t3', 't4']);
  });

  it('a long evening without a signal, after an answer that was lost: no question about himself', async () => {
    const a = await phone.page();
    await a.save('auto', 1); await quiet();
    phone.signal = 'lost';
    await a.save('auto', 2); await quiet(); // Arrived. The answer did not.
    phone.signal = 'off';
    for (let n = 1; n <= 250; n++) await order(a, 2, n);
    await quiet();
    expect((JSON.parse([...phone.disk.m].find(([k]) => k.endsWith('.auto'))![1]) as { past: string[] }).past.length).toBeLessThan(120);
    phone.signal = 'on';
    a.store.wake(); await quiet();
    expect([a.asked, await orders(phone)]).toEqual([[], 250]);
  });

  it('a slow answer is not followed by one sending after the other', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await quiet();
    const real = laptop.fetch.bind(laptop);
    const held: (() => void)[] = [];
    laptop.fetch = async (u, i) => { if (i.method === 'PUT') await new Promise<void>(r => { held.push(r); }); return real(u, i); };
    await a.save('auto', 2); await quiet();
    expect(held.length, 'the end of the turn is on its way').toBe(1);
    await order(a, 2, 1);
    held[0]!(); await quiet();
    laptop.fetch = real;
    expect([held.length, a.timers.length], 'his order waits for its time').toEqual([1, 1]);
    expect(await orders(laptop)).toBeUndefined();
    a.store.leaving(); await quiet();
    expect(await orders(laptop)).toBe(1);
  });

  it('signed out in between: they stay here, and go when he signs in again', async () => {
    const a = await laptop.page();
    await a.save('auto', 2); await quiet();
    await order(a, 2, 4);
    await laptop.browser.send('POST', '/api/signout');
    a.timers.shift()!(); await quiet();
    expect(await a.store.list()).toMatchObject([{ waiting: true, note: 'Not signed in.' }]);
    await laptop.signIn(ann);
    await laptop.page();
    expect(await orders(laptop)).toBe(4);
  });

  it('no room left on the server for the start of the turn: his orders are sent all the same', async () => {
    const a = await laptop.page(), rows = (await (await boss.send('GET', '/api/admin/players')).json()) as PlayerRow[], id = rows.find(r => r.email === ann.email)!.id;
    await a.save('auto', 1); await quiet();
    const summary = JSON.stringify(saveOf('x', 1, 0).summary);
    await w.db.batch(Array.from({ length: SAVES_MAX - 1 }, (_, i) => w.db.prepare("INSERT INTO saves VALUES (?1, ?2, 'c', 'auto', NULL, 1, 1, '2026-01-01T00:00:00.000Z', 1, ?3, NULL, '{}')").bind(id, `n${i}`, summary)));
    await order(a, 1, 1); await start(a, 1); a.store.leaving(); await quiet();
    expect(await orders(laptop)).toBe(1);
    expect((await a.store.list()).find(l => l.id === 'start')).toMatchObject({ waiting: true, note: expect.stringContaining('200 saves') });
  });
});

describe('two windows on one device', () => {
  it('play the same campaign: each gets a save of its own, and nothing is lost', async () => {
    const a = await laptop.page();
    await a.save('auto', 5); await quiet();
    const b = await laptop.page();
    await a.store.load('auto'); await b.store.load('auto');
    await a.save('auto', 6); await quiet();
    await b.save('auto', 6, { summary: { faction: 'basin', turn: 6, regions: 9, won: 0, lost: 0 } });
    await a.save('auto', 7); await b.save('auto', 7, { summary: { faction: 'basin', turn: 7, regions: 9, won: 0, lost: 0 } });
    await quiet();
    expect((await a.store.list()).map(l => l.summary.regions).sort()).toEqual([5, 9]);
    expect([(await stored()).length, a.asked, b.asked]).toEqual([2, [], []]);
  });

  it('sending the same save at once is one save, and no question', async () => {
    const a = await laptop.page(), b = await laptop.page();
    laptop.signal = 'off';
    await a.save('auto', 1); await a.save('auto', 2); await quiet();
    laptop.signal = 'on';
    a.store.wake(); b.store.wake(); await quiet();
    expect([await stored(), await a.see(), await b.see(), a.asked, b.asked]).toEqual([['auto t2 r1'], ['auto t2'], ['auto t2'], [], []]);
  });

  it('both ask about two devices: one answer counts, the second window does nothing', async () => {
    const p = await phone.page();
    await p.save('auto', 1); await quiet();
    const a = await laptop.page(), b = await laptop.page();
    await a.store.load('auto');
    laptop.signal = 'off'; await a.save('auto', 2); laptop.signal = 'on';
    await p.save('auto', 3); await quiet();
    a.store.wake(); b.store.wake(); await quiet();
    expect([a.asked.length, b.asked.length]).toEqual([1, 1]);
    a.give!('both'); await quiet();
    const after = await stored();
    b.give!('theirs'); await quiet();
    expect([await stored(), after.length]).toEqual([after, 2]);
  });
});

describe('an older save that is played on', () => {
  it('does not take the place of the newer automatic save', async () => {
    const a = await laptop.page();
    await a.save('auto', 3); await a.save('north', 3, { kind: 'named', name: 'North' }); await a.save('auto', 10); await quiet();
    await a.store.load('north');
    await a.save('auto', 4); await a.save('auto', 5); await quiet();
    expect((await a.see()).map(x => x.split(' ')[1]).sort()).toEqual(['t10', 't3', 't5']);
    expect((await stored()).length).toBe(3);
    // The one from turn 10 goes on in its own place, though the page names the newest one of its kind.
    const newest = (await a.store.list()).find(l => l.kind === 'auto')!;
    expect([newest.summary.turn, newest.id === 'auto']).toEqual([10, true]);
    const other = (await a.store.list()).find(l => l.summary.turn === 5)!;
    await a.store.load(other.id);
    await a.save('auto', 6); await quiet();
    expect((await a.see()).map(x => x.split(' ')[1]).sort()).toEqual(['t10', 't3', 't6']);
  });

  it('an ordinary evening leaves one automatic save and one before a battle', async () => {
    let turn = 1;
    for (const d of [laptop, phone, laptop, phone]) {
      const p = await d.page(), last = (await p.store.list())[0];
      if (last) await p.store.load(last.id);
      for (let i = 0; i < 3; i++) { await p.save('auto', ++turn); if (i === 1) await p.save('battle', turn, { kind: 'battle' }); }
      await quiet();
      expect(p.asked).toEqual([]);
    }
    expect((await stored()).map(x => x.replace(/ r\d+$/, ''))).toEqual(['auto t13', 'battle t12']);
  });

  it('a named save is replaced when the player was shown it, and kept when it changed since', async () => {
    const a = await laptop.page(), b = await phone.page();
    await a.save('n', 1, { kind: 'named', name: 'North' }); await quiet();
    await b.store.list();
    await b.save('n', 2, { kind: 'named', name: 'North' }); await quiet();
    expect([await stored(), b.asked]).toEqual([['North t2 r2'], []]);
    const c = await phone.page();
    await b.save('n', 3, { kind: 'named', name: 'North' });
    await c.save('n', 9, { kind: 'named', name: 'North' }); await quiet(); // This page never showed it.
    expect(await stored()).toEqual(['North t3 r3', 'North t9 r1']);
  });
});

describe('two people on one browser', () => {
  it('neither sees, sends or deletes the other\'s saves, and each finds his own again', async () => {
    const a = await laptop.page();
    laptop.signal = 'off';
    await a.save('auto', 4);
    laptop.signal = 'on';
    // Bob signs in from another tab. Ann's page is still open and tries to send with his cookie.
    await laptop.signIn(bob);
    a.store.wake(); await quiet();
    await a.save('auto', 5); await quiet();
    expect(await stored()).toEqual([]);
    expect((await a.store.list())[0]).toMatchObject({ waiting: true, note: 'Somebody else is signed in on this browser now.' });
    const b = await laptop.page();
    expect(await b.see()).toEqual([]);
    await expect(b.store.load('auto')).rejects.toThrow();
    await b.save('auto', 1); await quiet(); // Even with the same id.
    expect([await b.see(), await stored()]).toEqual([['auto t1'], ['auto t1 r1']]);
    laptop.signal = 'off';
    expect(await (await laptop.page()).see(), 'without a signal it is Bob, not Ann').toEqual(['auto t1']);
    laptop.signal = 'on';
    await laptop.signIn(ann);
    const again = await laptop.page();
    expect([await again.see(), await stored()]).toEqual([['auto t5'], ['auto t5 r1']]);
  });

  it('after signing out nothing is shown, not even without a signal, and what waited is sent at the next sign-in', async () => {
    const a = await laptop.page();
    laptop.signal = 'off'; await a.save('auto', 2); laptop.signal = 'on';
    await laptop.browser.send('POST', '/api/signout');
    expect(await a.store.me()).toEqual({ status: 'out' });
    expect(await a.see()).toEqual([]);
    laptop.signal = 'off';
    await expect(laptop.open().store.me()).rejects.toThrow();
    laptop.signal = 'on';
    await laptop.signIn(ann);
    await laptop.page();
    expect(await stored()).toEqual(['auto t2 r1']);
  });

  it('a sign-in that ran out while playing: the saves stay here and say why', async () => {
    const a = await laptop.page();
    w.time += 31 * 24 * 3600 * 1000;
    await a.save('auto', 1); await quiet();
    expect(await a.store.list()).toMatchObject([{ waiting: true, note: 'Not signed in.' }]);
    expect(a.timers.length, 'it does not knock on a closed door').toBe(0);
  });

  it('a removed player keeps what he has here, sends nothing, and it goes on when he is let in again', async () => {
    const a = await laptop.page();
    await a.save('auto', 1); await quiet();
    await setStatus(ann.email, 'removed');
    await a.save('auto', 2); await quiet();
    expect(await a.store.list()).toMatchObject([{ waiting: true, note: 'Your account may not do this.' }]);
    expect(await a.store.me()).toEqual({ status: 'removed', name: 'Ann' });
    laptop.signal = 'off';
    await expect(laptop.open().store.me(), 'and is not remembered as a player').rejects.toThrow();
    laptop.signal = 'on';
    await setStatus(ann.email, 'player');
    const b = await laptop.page();
    expect([await b.see(), await stored()]).toEqual([['auto t2'], ['auto t2 r2']]);
  });
});

describe('a browser with no room, or that refuses storage', () => {
  it('drops copies the server has, the oldest first, and never one that waits', async () => {
    const a = await laptop.page();
    for (let i = 1; i <= 4; i++) await a.save(`s${i}`, i, { campaign: `c${i}` });
    await quiet();
    laptop.signal = 'off';
    await a.save('wait', 5, { campaign: 'c5' });
    laptop.disk.fill(50);
    await a.save('new', 6, { campaign: 'c6' });
    await quiet();
    const here = [...laptop.disk.m.keys()].map(k => k.split('.').at(-1));
    expect(here).toEqual(expect.arrayContaining(['wait', 'new', 's4']));
    expect(here).not.toContain('s1');
    laptop.signal = 'on';
    w.time += 20_000;
    expect((await a.store.list()).length).toBe(6);
    expect(await turnOf(a, 's1')).toBe(1);
  });

  it('counts as saved once the server has it, and says so when nobody has', async () => {
    laptop.disk.blocked = true;
    const a = await laptop.page();
    await a.save('auto', 1);
    expect(await stored()).toEqual(['auto t1 r1']);
    laptop.signal = 'off';
    await expect(a.save('auto', 2)).rejects.toThrow(NOWHERE);
    expect((await a.see())).toEqual(['auto t2 waiting']);
    laptop.signal = 'on';
    a.store.wake(); await quiet();
    expect(await stored()).toEqual(['auto t2 r2']);
  });
});

describe('what the server does not take', () => {
  it('too large: it stays here with the reason, others go on, and a smaller one is sent', async () => {
    const a = await laptop.page();
    await a.save('auto', 1, { state: { turn: 1, pad: 'x'.repeat(600_000) } as never });
    await a.save('b', 1, { campaign: 'c2' }); await quiet();
    a.store.wake(); await quiet();
    expect((await a.store.list()).find(l => l.id === 'auto')).toMatchObject({ waiting: true, note: expect.stringContaining('too large') });
    expect([await stored(), laptop.sent.filter(x => x === 'PUT /api/saves/auto').length]).toEqual([['b t1 r1'], 1]);
    await a.save('auto', 2); await quiet();
    expect(await stored()).toEqual(['auto t2 r1', 'b t1 r1']);
  });

  it('too many: it is sent once an old one is deleted', async () => {
    const a = await laptop.page(), rows = (await (await boss.send('GET', '/api/admin/players')).json()) as PlayerRow[], id = rows.find(r => r.email === ann.email)!.id;
    const summary = JSON.stringify(saveOf('x', 1, 0).summary);
    await w.db.batch(Array.from({ length: SAVES_MAX }, (_, i) => w.db.prepare("INSERT INTO saves VALUES (?1, ?2, 'c', 'auto', NULL, 1, 1, '2026-01-01T00:00:00.000Z', 1, ?3, NULL, '{}')").bind(id, `n${i}`, summary)));
    await a.save('auto', 1); await quiet();
    expect((await a.store.list())[0]).toMatchObject({ id: 'auto', note: expect.stringContaining('200 saves') });
    await a.store.remove('n7'); await quiet();
    expect((await a.store.list())[0]).toMatchObject({ id: 'auto', waiting: false });
  });

  it('a save from a newer version of the game is listed, refused with a plain reason, and left as it is', async () => {
    const newer = { ...saveOf('auto', 9, w.time), format: 99, rev: 0, stamp: 'n' } as SentFile;
    await phone.browser.send('PUT', '/api/saves/auto', newer);
    const a = await laptop.page();
    expect(await a.see()).toEqual(['auto t9']);
    await expect(a.store.load('auto')).rejects.toThrow(TOO_NEW);
    expect(await (await phone.browser.send('GET', '/api/saves/auto')).json()).toMatchObject({ format: 99, rev: 1 });
  });
});

describe('a PR preview, and a site whose sign-in is not set up', () => {
  const PREVIEW = { ASSETS: { fetch: async () => new Response() }, ROME_MODE: 'test' };
  /** A device on a preview's address. */
  const preview = () => {
    const d = new Device(w, w.browser());
    w.env = PREVIEW as never;
    d.fetch = async (url, init) => { d.sent.push(`${init.method} ${url}`); return (await import('../../worker/index')).handleApi(new Request(`http://localhost${url}`, { method: init.method }), w.env, w.deps); };
    return d;
  };

  it('keeps saves in the browser, shows none as waiting, and sends nothing', async () => {
    const d = preview(), p = d.open();
    expect(await p.store.me()).toEqual({ status: 'test', name: 'Test player' });
    await p.save('auto', 1); await p.save('auto', 2); await p.save('n', 2, { kind: 'named', name: 'North' });
    p.store.wake(); await quiet();
    const q = await d.page();
    expect(await q.see()).toEqual(['auto t2', 'North t2'].sort((x, y) => (x < y ? 1 : -1)));
    expect(await turnOf(q, 'auto')).toBe(2);
    await q.store.remove('auto');
    expect(await p.see()).toEqual(['North t2']);
    expect(d.sent.filter(x => x !== 'GET /api/me')).toEqual([]);
    expect(await w.db.prepare('SELECT COUNT(*) n FROM saves').first()).toEqual({ n: 0 });
    d.disk.fill(0);
    await expect(p.save('auto', 3)).rejects.toThrow(NO_ROOM);
  });

  it('not set up: saves are kept here too, and nothing is sent', async () => {
    w.env = { ...w.env, DB: undefined };
    const p = laptop.open();
    laptop.disk.m.clear();
    await expect(p.store.me()).rejects.toThrow(/not set up/);
    await p.save('auto', 1); await quiet();
    expect(await p.see()).toEqual(['auto t1']);
    expect(laptop.sent).toEqual(['GET /api/me']);
  });

  it('the saves of the old store are all there, can be played on, and leave the old place only when they arrived', async () => {
    const d = preview();
    d.putOld(saveOf('auto', 7, w.time), saveOf('n', 5, w.time, { kind: 'named', name: 'Eric\'s test' }));
    const p = await d.page();
    expect(await p.see()).toEqual(['auto t7', 'Eric\'s test t5']);
    expect(d.disk.getItem(OLD_KEY)).toBeNull();
    expect((await p.store.load('n')).state).toEqual({ turn: 5, seed: 1 });
    await p.store.load('auto'); await p.save('auto', 8);
    expect(await (await d.page()).see()).toEqual(['auto t8', 'Eric\'s test t5']);
  });

  it('old saves with no room to move stay where they were, are listed all the same, and move later', async () => {
    const d = preview();
    d.putOld(saveOf('auto', 7, w.time), saveOf('b', 5, w.time, { campaign: 'c2' }));
    d.disk.fill(10);
    const old = d.disk.getItem(OLD_KEY);
    expect(await (await d.page()).see()).toEqual(['auto t7', 'b t5']);
    expect(d.disk.getItem(OLD_KEY)).toBe(old);
    d.disk.room = 5e6;
    expect(await (await d.page()).see()).toEqual(['auto t7', 'b t5']);
    expect(d.disk.getItem(OLD_KEY)).toBeNull();
  });

  it('what is not a save is left alone, and an old tab that saves on takes nothing away', async () => {
    const d = preview();
    for (const junk of ['not json', '{"a":1}']) { d.disk.setItem(OLD_KEY, junk); expect(await (await d.page()).see()).toEqual([]); expect(d.disk.getItem(OLD_KEY)).toBe(junk); }
    d.disk.setItem(OLD_KEY, JSON.stringify([{ id: 'x' }, { ...saveOf('auto', 1, w.time), rev: 0 }]));
    const p = await d.page();
    expect([await p.see(), d.disk.getItem(OLD_KEY)]).toEqual([['auto t1'], '[{"id":"x"}]']);
    await p.store.load('auto'); await p.save('auto', 2);
    d.putOld(saveOf('auto', 3, w.time));
    expect((await (await d.page()).see()).map(x => x.split(' ')[1])).toEqual(['t3', 't2']);
  });

  it('on the live site they go to the first player who signs in, once, and are sent', async () => {
    laptop.putOld(saveOf('auto', 7, w.time));
    const a = await laptop.page();
    expect([await a.see(), await stored(), laptop.disk.getItem(OLD_KEY)]).toEqual([['auto t7'], ['auto t7 r1'], null]);
    await laptop.signIn(bob);
    expect(await (await laptop.page()).see()).toEqual([]);
  });
});
