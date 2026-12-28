// The open campaign and its saves (issue #251), and the words made from them.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { Saves } from '../../src/saves/store';
import { START_OF_TURN } from '../../src/saves/wire';
import { KEEP_MOST_MS, KEEP_MS, NO_SAVE_EVEN_BEFORE, NO_SAVE_IN_BATTLE, Playing, randomId, type Clock } from '../../src/screens/play';
import { SAVE_NAME_MAX, dateText, recordText, saveName, saveTitle, seasonText, summaryOf, whoText } from '../../src/screens/words';
import { SAVE_FORMAT, type CampaignApi, type CampaignHost, type CampaignState, type HouseOrder, type OpenCampaign, type SaveStore } from '../../src/shared/campaign';
import { realWorld } from '../campaign/world';
import { FakeDisk } from '../saves/devices';

const api: CampaignApi = createCampaign(realWorld());

/** A map that ends turns on the real engine, and says it is fighting when told to. */
function table() {
  const disk = new FakeDisk(), time = { now: Date.parse('2026-12-26T10:00:00Z'), todo: null as null | { what: () => void; at: number }, leave: null as null | (() => void) };
  /** The real store, as in a PR preview: nothing is sent. */
  const page = (): SaveStore => new Saves({ disk, fetch: async () => new Response('{"status":"test"}'), nowMs: () => time.now, later: f => { const t = setTimeout(f, 0); return () => clearTimeout(t); } });
  const store = page(), saved: string[] = [], save = store.save.bind(store);
  store.save = s => { saved.push(`${s.name ?? s.kind} t${s.state.turn}`); return save(s); };
  const clock: Clock = {
    later: (what, ms) => { const mine = { what, at: time.now + ms }; time.todo = mine; return () => { if (time.todo === mine) time.todo = null; }; },
    leaving: f => { time.leave = f; return () => { time.leave = null; }; },
  };
  /** Lets time pass. */
  const wait = async (ms: number) => { time.now += ms; const { todo } = time; if (todo && todo.at <= time.now) { time.todo = null; todo.what(); } await new Promise(r => setTimeout(r, 0)); };
  const map = { s: null as unknown as CampaignState, host: null as unknown as CampaignHost, fighting: false, closed: 0, notes: [] as string[], rooms: 0 };
  const open: OpenCampaign = async (_root, start, host) => {
    Object.assign(map, { host, s: 'turn' in start ? start : api.newGame(start) });
    return { state: () => map.s, canSave: () => !map.fighting, books: { realm: () => api.realm(map.s), city: x => api.city(map.s, x), places: () => api.places(map.s) }, keep: () => true, pause: () => undefined, close: () => { map.closed++; } };
  };
  const room = () => { map.rooms++; return { remove: () => { map.rooms--; } } as unknown as HTMLElement; };
  const p = new Playing(store, async () => open, { room, menu: () => undefined, city: () => undefined, armies: () => undefined, treaties: () => undefined, news: () => undefined, ended: () => undefined, note: t => map.notes.push(t) }, () => new Date(time.now), clock);
  const turn = async (save = true) => { const r = api.apply(map.s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); map.s = r.state; map.host.changed(map.s, r.events); if (save) await map.host.save(map.s, 'auto'); time.now += 1000; };
  /** An order of his. Taxes will do: the state is another one afterwards. */
  const order = (o: HouseOrder = { kind: 'tax', level: api.realm(map.s).tax === 'high' ? 'low' : 'high' }) => { const r = api.apply(map.s, o); if (!r.ok) throw new Error(r.reason); map.s = r.state; map.host.changed(map.s, r.events); return map.s; };
  /** Title of each save and what is in it, newest first. */
  const list = async () => Promise.all((await page().list()).map(async m => ({ is: m.name ?? m.kind, id: m.id, hash: api.hash((await page().load(m.id)).state) })));
  const only = async (is: string) => { const all = (await list()).filter(x => x.is === is); expect(all.length, is).toBe(1); return all[0]!; };
  return { disk, store, map, p, turn, time, saved, order, wait, list, only };
}

describe('the open campaign', () => {
  it('is saved from its first moment, and every turn goes into the same save', async () => {
    const { store, p, turn } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    const [first] = await store.list();
    expect(first).toMatchObject({ kind: 'auto', format: SAVE_FORMAT, summary: { faction: 'basin', turn: 1 } });
    await turn(); await turn();
    const all = await store.list();
    expect(all.length).toBe(1);
    expect(all[0]).toMatchObject({ id: first!.id, summary: { turn: 3 } });
  });

  it('plays on from a loaded save exactly as if it had never been left', async () => {
    const a = table();
    await a.p.begin({ seed: 7, faction: 'valley', heir: 'livara' });
    await a.turn();
    const id = (await a.store.list())[0]!.id;
    a.p.close();
    await a.p.resume(id);
    await a.turn();
    const b = table();
    await b.p.begin({ seed: 7, faction: 'valley', heir: 'livara' });
    await b.turn(); await b.turn();
    expect(api.hash(a.map.s)).toBe(api.hash(b.map.s));
    expect((await a.store.list()).length).toBe(1); // The loaded campaign goes on writing to its own save.
  });

  it('refuses to save during a battle and says why', async () => {
    const { map, p, store, disk } = table();
    await p.begin({ seed: 1, faction: 'cascadia' });
    expect(p.refusal()).toBeNull();
    await map.host.save(map.s, 'battle');
    map.fighting = true;
    expect(p.refusal()).toBe(NO_SAVE_IN_BATTLE);
    expect(p.unsaved()).toBe(true);
    await expect(p.saveAs('Mid battle')).rejects.toThrow(NO_SAVE_IN_BATTLE);
    await p.keepForLeaving();
    expect((await store.list()).map(m => m.kind).sort()).toEqual(['auto', 'battle']);
    disk.fill(0); disk.blocked = true;
    await map.host.save({ ...map.s }, 'battle');
    expect(p.refusal()).toBe(NO_SAVE_EVEN_BEFORE);
  });

  it('knows a named save by its campaign, and replaces it only when told to', async () => {
    const { p, store } = table();
    await p.begin({ seed: 1, faction: 'basin' });
    await p.saveAs('North');
    const old = await p.named('North');
    expect(old?.kind).toBe('named');
    await p.saveAs('North', old!.id);
    expect((await store.list()).filter(m => m.kind === 'named').length).toBe(1);
    await p.begin({ seed: 2, faction: 'basin' });
    expect(await p.named('North')).toBeUndefined();
  });

  it('keeps what was done since the last save when the player leaves', async () => {
    const { p, store, turn } = table();
    await p.begin({ seed: 1, faction: 'basin' });
    expect(p.unsaved()).toBe(false);
    await turn(false);
    expect(p.unsaved()).toBe(true);
    await p.keepForLeaving();
    expect(p.unsaved()).toBe(false);
    expect((await store.list())[0]!.summary.turn).toBe(2);
  });

  it('tells the player when a save fails, and lets the map go on', async () => {
    const { p, disk, map, turn } = table();
    await p.begin({ seed: 1, faction: 'basin' });
    disk.fill(0);
    await turn();
    expect(map.notes.join()).toMatch(/could not be saved/);
    await expect(p.keepForLeaving()).rejects.toThrow(/no room/);
  });

  it('closes the old map before a new one opens, and hears nothing more from it', async () => {
    const { p, map, store } = table();
    await p.begin({ seed: 1, faction: 'basin' });
    const { host, s } = map, before = (await store.list()).length;
    await p.begin({ seed: 2, faction: 'cascadia' });
    expect([map.closed, map.rooms]).toEqual([1, 1]);
    await host.save({ ...s, turn: 9 }, 'auto');
    const all = await store.list();
    expect(all.length).toBe(before + 1);
    expect(all.some(m => m.summary.turn === 9)).toBe(false);
  });

  it('leaves nothing behind when the map does not open', async () => {
    let rooms = 0;
    const p = new Playing(table().store, async () => async () => { throw new Error('No map.'); }, { room: () => { rooms++; return { remove: () => { rooms--; } } as unknown as HTMLElement; }, menu: () => undefined, city: () => undefined, armies: () => undefined, treaties: () => undefined, news: () => undefined, ended: () => undefined, note: () => undefined });
    await expect(p.begin({ seed: 1, faction: 'basin' })).rejects.toThrow('No map.');
    expect([p.on, rooms]).toEqual([false, 0]);
  });
});

describe('his orders', () => {
  it('are kept some seconds after the last one, not for each, and Continue brings them back', async () => {
    const { p, order, wait, saved, list, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    saved.length = 0;
    for (let i = 0; i < 5; i++) { order(); await wait(1000); }
    expect(saved).toEqual([]);
    await wait(KEEP_MS);
    expect(saved).toEqual(['auto t1', `${START_OF_TURN} t1`]);
    expect((await list())[0]).toMatchObject({ is: 'auto', hash: api.hash(map.s) });
    order(); await wait(KEEP_MS);
    expect(saved.slice(2), 'the start of the turn is written once').toEqual(['auto t1']);
    await wait(60_000);
    expect(saved.length, 'and nothing when nothing happens').toBe(3);
  });

  it('are kept now and then when he never pauses', async () => {
    const { p, order, wait, saved } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    saved.length = 0;
    for (let ms = 0; ms <= KEEP_MOST_MS; ms += 1000) { order(); await wait(1000); }
    expect(saved.filter(x => x === 'auto t1').length).toBe(1);
  });

  it('are kept at once when the page goes, both saves, before anything is waited for', async () => {
    const { p, order, time, list, map, disk } = table(), title = () => [...disk.m.values()].map(v => (JSON.parse(v) as { meta: { name?: string; kind: string } }).meta).map(m => m.name ?? m.kind).sort();
    await p.begin({ seed: 7, faction: 'basin' });
    const before = api.hash(map.s);
    order();
    time.leave!();
    expect(title(), 'in the same breath').toEqual([START_OF_TURN, 'auto']);
    time.leave!(); // A phone says it twice: visibilitychange and pagehide.
    expect((await list()).map(x => [x.is, x.hash])).toEqual([['auto', api.hash(map.s)], [START_OF_TURN, before]]);
    p.close();
    expect(time.leave).toBeNull();
  });

  it('can be taken back by loading the start of the turn, and then go into the same two saves', async () => {
    const a = table();
    await a.p.begin({ seed: 7, faction: 'basin' });
    await a.turn();
    const start = api.hash(a.map.s);
    a.order(); await a.wait(KEEP_MS);
    const wrong = await a.only('auto');
    await a.p.resume((await a.only(START_OF_TURN)).id);
    expect(api.hash(a.map.s)).toBe(start);
    a.time.leave!();
    expect((await a.only('auto')).hash, 'looking changes nothing').toBe(wrong.hash);
    a.order({ kind: 'tax', level: 'low' }); await a.wait(KEEP_MS);
    expect(await a.only('auto')).toEqual({ is: 'auto', id: wrong.id, hash: api.hash(a.map.s) });
    expect((await a.only(START_OF_TURN)).hash).toBe(start);
  });

  it('after Continue in the middle of a turn, its start stays the start, and the next turn has its own', async () => {
    const { p, order, wait, turn, only, map, saved } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    const start = api.hash(map.s);
    order(); await wait(KEEP_MS);
    await p.resume((await only('auto')).id);
    order(); await wait(KEEP_MS);
    expect((await only(START_OF_TURN)).hash).toBe(start);
    await turn();
    const next = api.hash(map.s);
    expect((await only(START_OF_TURN)).hash, 'a turn without orders needs no second save').toBe(start);
    order(); await wait(KEEP_MS);
    expect((await only(START_OF_TURN)).hash).toBe(next);
    expect(saved.length).toBe(7);
  });

  it('a campaign from before there was a save of the start gets one with its first order', async () => {
    const { p, order, wait, only, store, list } = table(), s = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' });
    await store.save({ id: 'old', campaign: 'c', kind: 'auto', format: SAVE_FORMAT, savedAt: '2026-12-20T10:00:00.000Z', summary: summaryOf(s), state: s });
    await p.resume('old');
    order(); await wait(KEEP_MS);
    expect((await only('auto')).id).toBe('old');
    expect((await only(START_OF_TURN)).hash).toBe(api.hash(s));
    expect((await list()).length).toBe(2);
  });

  it('played on from an older save under a name: the newer saves stay', async () => {
    const { p, order, wait, turn, list, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    await p.saveAs('North');
    await turn(); order(); await wait(KEEP_MS);
    const newer = (await list()).filter(x => x.is !== 'North').map(x => x.hash);
    await p.resume((await list()).find(x => x.is === 'North')!.id);
    order(); await wait(KEEP_MS);
    const now = await list();
    expect(now[0]).toMatchObject({ is: 'auto', hash: api.hash(map.s) });
    expect(now.map(x => x.hash)).toEqual(expect.arrayContaining(newer));
    expect(now.length, 'North itself is the way back').toBe(4);
  });

  it('are never kept during a battle, and are in the save just before it', async () => {
    const { p, order, wait, time, saved, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    order();
    await map.host.save(map.s, 'battle');
    map.fighting = true;
    saved.length = 0;
    map.s = { ...map.s };
    await wait(KEEP_MOST_MS); time.leave!(); p.pause(true); await p.keepForLeaving();
    expect(saved).toEqual([]);
    map.fighting = false;
    map.s = { ...map.s, won: 1 }; map.host.changed(map.s, []); await map.host.save(map.s, 'auto');
    expect(saved, 'its start was kept with the save before the battle').toEqual(['auto t1']);
  });

  it.each(['battle', 'seaBattle'] as const)('a battle that the end of the turn brought belongs to the start of the next (%s)', async kind => {
    const { p, order, wait, only, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    const r = api.apply(map.s, { kind: 'endTurn' });
    if (!r.ok) throw new Error(r.reason);
    map.s = { ...r.state, [kind]: { hex: '0,0' } } as never; map.host.changed(map.s, []); await map.host.save(map.s, 'auto');
    await map.host.save(map.s, 'battle');
    const { [kind]: _, ...after } = map.s;
    map.s = { ...after, won: 1 } as CampaignState; map.host.changed(map.s, []); await map.host.save(map.s, 'auto');
    const start = api.hash(map.s);
    order(); await wait(KEEP_MS);
    expect((await only(START_OF_TURN)).hash).toBe(start);
  });

  it('that cannot be kept are told once, tried again, and only then is anything lost by loading', async () => {
    const { p, order, wait, disk, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    const { room } = disk;
    disk.fill(0); disk.blocked = true;
    for (let i = 0; i < 4; i++) { order(); await wait(KEEP_MS); }
    expect(map.notes.length).toBe(1);
    expect(map.notes[0]).toMatch(/^Your last orders could not be saved/);
    expect(p.unsaved()).toBe(true);
    disk.blocked = false; disk.room = room;
    order(); await wait(KEEP_MS);
    expect([p.unsaved(), map.notes.length]).toEqual([false, 1]);
  });

  it('are kept when the menu opens, so it asks nothing', async () => {
    const { p, order, only, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    order();
    expect(p.unsaved()).toBe(true);
    p.pause(true);
    await new Promise(r => setTimeout(r, 0));
    expect(p.unsaved()).toBe(false);
    expect((await only('auto')).hash).toBe(api.hash(map.s));
  });

  it('of the campaign that is open are kept before another save is opened', async () => {
    const { p, order, list, map } = table();
    await p.begin({ seed: 7, faction: 'basin' });
    const { id } = (await list())[0]!;
    await p.begin({ seed: 8, faction: 'cascadia' });
    const last = api.hash(order());
    await p.resume(id);
    expect(map.s.player).toBe('basin');
    expect((await list()).map(x => x.hash)).toContain(last);
  });
});

describe('words', () => {
  it('the summary is the engine\'s own', () => {
    let s = api.newGame({ seed: 3, faction: 'valley', heir: 'cassor' });
    expect(summaryOf(s)).toEqual(api.summary(s));
    s = { ...api.newGame({ seed: 3, faction: 'southland' }), won: 2, lost: 1, turn: 11 };
    expect(summaryOf(s)).toEqual(api.summary(s));
  });

  it('says a turn as a season and a year', () => {
    expect([1, 4, 5].map(seasonText)).toEqual(['Spring, year 1', 'Winter, year 1', 'Spring, year 2']);
    const s = { faction: 'valley', heir: 'livara', turn: 5, regions: 1, won: 1, lost: 0 } as const;
    expect(whoText(s)).toBe('Aquilar, heir Livara');
    expect(recordText(s)).toBe('1 region, 1 battle won, 0 lost');
    expect([{ kind: 'battle' }, { kind: 'auto' }, { kind: 'auto', name: START_OF_TURN }, { kind: 'named', name: 'North' }].map(m => saveTitle(m as never))).toEqual(['Just before a battle', 'Automatic save, your last orders', 'Automatic save, start of the turn', 'North']);
    expect(dateText('nonsense')).toBe('at an unknown time');
  });

  it('tidies a typed name', () => {
    expect(saveName(' North \n of\u202e Yuba ')).toEqual({ ok: true, name: 'North of Yuba' });
    expect(saveName(' \u200b ').ok).toBe(false);
    expect(saveName('x'.repeat(SAVE_NAME_MAX)).ok).toBe(true);
    expect(saveName('x'.repeat(SAVE_NAME_MAX + 1)).ok).toBe(false);
  });

  it('makes ids the server\'s addresses accept', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{32}$/);
    expect(randomId()).not.toBe(randomId());
  });
});
