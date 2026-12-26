// The open campaign and its saves (issue #251), and the words made from them.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { NO_SAVE_EVEN_BEFORE, NO_SAVE_IN_BATTLE, Playing, randomId } from '../../src/screens/play';
import { BrowserStore } from '../../src/screens/standin/store';
import { SAVE_NAME_MAX, dateText, recordText, saveName, saveTitle, seasonText, summaryOf, whoText } from '../../src/screens/words';
import { SAVE_FORMAT, type CampaignApi, type CampaignHost, type CampaignState, type OpenCampaign, type SaveStore } from '../../src/shared/campaign';
import { realWorld } from '../campaign/world';

const shelf = (): Pick<Storage, 'getItem' | 'setItem'> & { full: boolean } => { const m = new Map<string, string>(); return { full: false, getItem: k => m.get(k) ?? null, setItem(k, v) { if (this.full) throw new Error('quota'); m.set(k, v); } }; };
const api: CampaignApi = createCampaign(realWorld());

/** A map that ends turns on the real engine, and says it is fighting when told to. */
function table() {
  const disk = shelf(), store: SaveStore = new BrowserStore(disk, async () => new Response('{"status":"test"}'));
  const map = { s: null as unknown as CampaignState, host: null as unknown as CampaignHost, fighting: false, closed: 0, notes: [] as string[], rooms: 0 };
  const open: OpenCampaign = async (_root, start, host) => {
    Object.assign(map, { host, s: 'turn' in start ? start : api.newGame(start) });
    return { state: () => map.s, canSave: () => !map.fighting, books: { realm: () => api.realm(map.s), city: x => api.city(map.s, x), places: () => api.places(map.s) }, keep: () => true, pause: () => undefined, close: () => { map.closed++; } };
  };
  const room = () => { map.rooms++; return { remove: () => { map.rooms--; } } as unknown as HTMLElement; };
  const p = new Playing(store, async () => open, { room, menu: () => undefined, city: () => undefined, armies: () => undefined, note: t => map.notes.push(t) });
  const turn = async (save = true) => { const r = api.apply(map.s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); map.s = r.state; if (save) await map.host.save(map.s, 'auto'); };
  return { disk, store, map, p, turn };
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
    disk.full = true;
    await map.host.save(map.s, 'battle');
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
    disk.full = true;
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
    const p = new Playing(table().store, async () => async () => { throw new Error('No map.'); }, { room: () => { rooms++; return { remove: () => { rooms--; } } as unknown as HTMLElement; }, menu: () => undefined, city: () => undefined, armies: () => undefined, note: () => undefined });
    await expect(p.begin({ seed: 1, faction: 'basin' })).rejects.toThrow('No map.');
    expect([p.on, rooms]).toEqual([false, 0]);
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
    expect(saveTitle({ kind: 'battle' } as never)).toBe('Just before a battle');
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
