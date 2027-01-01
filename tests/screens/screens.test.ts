// What the screens offer and refuse (issue #251).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { contrast } from '../../src/render/hud/faction-colors';
import { choices, mayPlay, readWho, says, type Who } from '../../src/screens/access';
import { AdminApi } from '../../src/screens/admin-api';
import { conflictChoices } from '../../src/screens/conflict';
import { loadPage } from '../../src/screens/load';
import { LOOK } from '../../src/screens/look';
import { menuPage } from '../../src/screens/menu';
import { missing, newGamePage } from '../../src/screens/new-game';
import { actions, playersPage } from '../../src/screens/players';
import { settingsPage } from '../../src/screens/settings';
import { SIGN_IN, titleNodes } from '../../src/screens/title';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, type Me, type PlayerRow, type SaveMeta } from '../../src/shared/campaign';
import { FakeEl, fakePage, settle, whole } from './fake-page';

const EVIL = '<img src=x onerror=alert(1)>';
const meta = (o: Partial<SaveMeta> = {}): SaveMeta => ({ id: 'a', campaign: 'c', kind: 'auto', format: 1, rev: 0, savedAt: '2026-12-22T12:00:00Z', summary: { faction: 'valley', heir: 'livara', turn: 6, regions: 14, won: 1, lost: 0 }, ...o });

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

describe('title', () => {
  const title = (who: Who, latest?: SaveMeta): FakeEl => whole(titleNodes({ who, latest, savesStayHere: false, pick: () => undefined }));

  it('offers a campaign to a player, an admin and a preview, and to nobody else', () => {
    for (const status of ['player', 'admin', 'test'] as const) {
      expect(choices({ status }, true).slice(0, 3)).toEqual(['continue', 'new', 'load']);
      expect(choices({ status }, false)).not.toContain('continue');
      expect(mayPlay({ status })).toBe(true);
    }
    for (const status of ['checking', 'out', 'waiting', 'removed', 'unavailable'] as const) {
      expect(choices({ status }, true).filter(c => ['continue', 'new', 'load'].includes(c))).toEqual([]);
      expect(mayPlay({ status })).toBe(false);
    }
  });

  it('burns three fires, and the fourth once he has won', () => {
    const fires = (lit?: boolean): number => ((titleNodes({ who: { status: 'test' }, lit, savesStayHere: false, pick: () => undefined })[0] as unknown as FakeEl).kids[0] as FakeEl).kids.length;
    expect([fires(), fires(false), fires(true)]).toEqual([3, 3, 4]);
  });

  it('offers the players page only to an admin, and settings to everyone', () => {
    for (const status of ['checking', 'out', 'waiting', 'removed', 'player', 'admin', 'test', 'unavailable'] as const) {
      expect(choices({ status }, true).includes('players')).toBe(status === 'admin');
      expect(choices({ status }, true)).toContain('settings');
      expect(says({ status }).text).not.toBe('');
    }
  });

  it('signs in and comes back to the game, and says first what the admin will see', () => {
    const t = title({ status: 'out' }), a = t.all('a').find(x => x.textContent === 'Sign in with Google')!;
    expect(a.attrs.href).toBe('/api/signin?back=%2F');
    expect(SIGN_IN).toBe(a.attrs.href);
    // What the admin sees is said before he signs in, and the details of the summary are behind its mark (#300).
    expect(t.textContent).toContain('The admin sees your name, your email and a summary of your campaign.');
    const tips = t.all().map(x => x.attrs['data-tip'] ?? '').join();
    for (const word of ['Faction', 'heir', 'turn', 'regions', 'battles won and lost', 'last played']) expect(tips).toContain(word);
  });

  it('always leads to the battle, the battlefields and the map, with no sign-in', () => {
    for (const status of ['out', 'removed', 'unavailable', 'player'] as const)
      expect(title({ status }).all('a').map(a => a.attrs.href).filter(h => h !== SIGN_IN)).toEqual(['/battle', '/?view=field', '/?view=map']);
  });

  it('takes an answer it does not know as no answer', () => {
    expect(readWho({ status: 'emperor' } as unknown as Me).status).toBe('unavailable');
    expect(readWho(null as unknown as Me).status).toBe('unavailable');
    expect(readWho({ status: 'admin', name: 'E' })).toEqual({ status: 'admin', name: 'E' });
  });
});

describe('new game', () => {
  it('asks Aquilar alone for an heir', () => {
    expect(missing({})).toMatch(/faction/);
    expect(missing({ faction: 'valley' })).toMatch(/heir/);
    expect(missing({ faction: 'valley', heir: 'cassor' })).toBeNull();
    for (const f of FACTIONS.filter(x => x !== 'valley')) expect(missing({ faction: f })).toBeNull();
  });

  it('begins only when everything is picked, and drops an heir picked for another faction', async () => {
    const asked: unknown[] = [];
    const p = newGamePage(async (...a) => { asked.push(a); }), t = whole([...p.body, p.foot]);
    for (const f of FACTIONS) expect(t.textContent).toContain(FACTION_NAMES[f]);
    const pick = (v: string) => t.all('input').find(i => i.attrs.value === v)!.fire('change'), begin = t.button('Begin');
    expect(begin.disabled).toBe(true);
    pick('valley');
    expect(begin.disabled).toBe(true);
    begin.fire('click');
    pick('tavian');
    expect(begin.disabled).toBe(false);
    begin.fire('click');
    pick('basin');
    begin.fire('click');
    await settle();
    expect(asked).toEqual([['valley', 'tavian'], ['basin', undefined]]);
  });

  it('says why a campaign did not start', async () => {
    const p = newGamePage(() => Promise.reject(new Error('The map files could not be loaded.'))), t = whole([...p.body, p.foot]);
    t.all('input').find(i => i.attrs.value === 'basin')!.fire('change');
    t.button('Begin').fire('click');
    await settle();
    expect(t.textContent).toContain('The map files could not be loaded.');
  });
});

describe('two devices', () => {
  it('lets the player pick mine, theirs or both, and leads with the one that loses nothing', () => {
    for (const playing of [true, false]) expect(conflictChoices(playing).map(c => c.value)).toEqual(['both', 'mine', 'theirs']);
    expect(conflictChoices(true).find(c => c.value === 'theirs')!.says).toMatch(/title/);
  });
});

describe('menu', () => {
  const menu = (refusal: string | null, save: (n: string) => Promise<boolean> = async () => true): FakeEl => whole(menuPage({ refusal: () => refusal, save, go: () => undefined }).body);

  it('has no way to save during a battle, and says why', () => {
    const t = menu('There is no saving during a battle.');
    expect(t.textContent).toContain('There is no saving during a battle.');
    expect(t.all('form')).toEqual([]);
    expect(t.all('button').map(b => b.textContent)).toEqual(['Load', 'Settings', 'Leave to the title']);
  });

  it('refuses an empty name, and shows what the store says when it fails', async () => {
    const asked: string[] = [], t = menu(null, async n => { asked.push(n); throw new Error('No room left.'); });
    t.all('form')[0]!.fire('submit');
    await settle();
    expect(asked).toEqual([]);
    expect(t.textContent).toContain('Give the save a name first.');
    t.all('input')[0]!.value = '  Before   the ford ';
    t.all('form')[0]!.fire('submit');
    await settle();
    expect(asked).toEqual(['Before the ford']);
    expect(t.textContent).toContain('No room left.');
  });
});

describe('settings', () => {
  it('changes the settings the battle already has', () => {
    const did: unknown[] = [], t = whole(settingsPage('Back', { profile: 'touch', edgeScroll: true, setProfile: p => did.push(p), setEdgeScroll: on => did.push(on) }).body);
    const [desktop, touch, edge] = t.all('input');
    expect([desktop!.attrs.checked, touch!.attrs.checked, edge!.attrs.checked]).toEqual([undefined, '', '']);
    desktop!.fire('change');
    edge!.fire('change'); // The fake box is not ticked.
    expect(did).toEqual(['desktop', false]);
  });
});

describe('players', () => {
  const row = (o: Partial<PlayerRow>): PlayerRow => ({ id: 'p1', email: 'one@example.com', status: 'waiting', ...o });
  const server = (rows: PlayerRow[], fail?: string) => {
    const asked: string[] = [];
    const told = async (s: string) => { asked.push(s); if (fail) throw new Error(fail); };
    return { asked, players: async () => { asked.push('list'); return rows; }, add: (e: string) => told(`add ${e}`), set: (id: string, s: string) => told(`${s} ${id}`), deleteSaves: (id: string) => told(`delete ${id}`) };
  };

  it('offers what fits each status, and asks before anything that takes something away', () => {
    expect(actions(row({})).map(a => a.do)).toEqual(['player', 'removed']);
    expect(actions(row({ status: 'player' })).map(a => [a.do, !!a.sure])).toEqual([['admin', true], ['removed', true]]);
    expect(actions(row({ status: 'admin' })).map(a => [a.do, !!a.sure])).toEqual([['removed', true]]);
    expect(actions(row({ status: 'removed' })).map(a => a.do)).toEqual(['player']);
    expect(actions(row({ status: 'removed', summary: meta().summary })).map(a => [a.do, !!a.sure])).toEqual([['player', false], ['deleteSaves', true]]);
  });

  it('changes a player, then shows what the server has', async () => {
    const s = server([row({}), row({ id: 'p2', status: 'player', name: 'Two' })]), t = whole(playersPage(s, async () => null).body);
    await settle();
    t.button('Approve').fire('click');
    await settle();
    t.button('Remove').fire('click'); // The question is answered with no.
    await settle();
    expect(s.asked).toEqual(['list', 'player p1', 'list']);
  });

  it('shows the server\'s own words when it refuses', async () => {
    const t = whole(playersPage(server([row({ status: 'admin' })], 'He is the last admin. Make somebody else an admin first.'), async () => 'yes').body);
    await settle();
    t.button('Remove').fire('click');
    await settle();
    expect(t.textContent).toContain('He is the last admin.');
  });

  it('sends the contract\'s requests, never asks for a save, and passes refusals on', async () => {
    const sent: string[] = [];
    const api = new AdminApi(async (u, i) => { sent.push(`${i?.method} ${u} ${String(i?.body ?? '')}`.trim()); return new Response(u.endsWith('/saves') ? null : '[]', { status: u.endsWith('/saves') ? 204 : 200 }); });
    await api.players(); await api.add('a@b.co'); await api.set('p 1', 'removed'); await api.deleteSaves('p1'); await api.signOut();
    expect(sent).toEqual(['GET /api/admin/players', 'POST /api/admin/players {"email":"a@b.co"}', 'PUT /api/admin/players/p%201 {"status":"removed"}', 'DELETE /api/admin/players/p1/saves', 'POST /api/signout']);
    await expect(new AdminApi(async () => new Response('{"error":"Not signed in."}', { status: 401 })).players()).rejects.toThrow('Not signed in.');
    await expect(new AdminApi(async () => new Response('<h1>oops</h1>', { status: 502 })).players()).rejects.toThrow(/502/);
    await expect(new AdminApi(async () => { throw new TypeError('x'); }).players()).rejects.toThrow(/signal/);
  });
});

describe('text stays text', () => {
  const plain = (t: FakeEl): void => { expect(t.textContent).toContain(EVIL); expect(t.all('img')).toEqual([]); };

  it('a name that looks like HTML is only words, on every page that shows one', async () => {
    plain(whole(titleNodes({ who: { status: 'player', name: EVIL }, savesStayHere: false, pick: () => undefined })));
    plain(whole(loadPage([{ ...meta({ kind: 'named', name: EVIL }), waiting: true }], 'Back', false, { load: () => undefined, remove: () => undefined }).body));
    const row: PlayerRow = { id: 'x', name: EVIL, email: `${EVIL}@example.com`, status: 'waiting' };
    const t = whole(playersPage({ players: async () => [row], add: async () => null, set: async () => { throw new Error(EVIL); }, deleteSaves: async () => null }, async () => 'yes').body);
    await settle();
    plain(t);
    t.button('Approve').fire('click');
    await settle();
    plain(t);
  });

  it('no screen writes HTML, and no screen spells out a faction, an heir or the name of the game', () => {
    const names = new RegExp(`\\b(${[...Object.values(FACTION_NAMES), ...Object.values(HEIR_NAMES), 'Sierra'].join('|')})\\b`);
    for (const f of readdirSync('src/screens', { recursive: true, encoding: 'utf8' }).filter(x => x.endsWith('.ts'))) {
      const code = readFileSync(join('src/screens', f), 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, '').replace(/\/\*\*?.*?\*\//g, '');
      expect(code, f).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|DOMParser|document\.write|createContextualFragment/);
      expect(code.match(names)?.[0], f).toBeUndefined();
      expect(readFileSync(join('src/screens', f), 'utf8'), f).not.toMatch(/\u2014/);
    }
  });
});

describe('colors', () => {
  it('every text reads at 4.5 to 1 or better on every ground it is put on', () => {
    const { coin, panel, raised, text, quiet, gold, light, ember } = LOOK;
    // Ember never sits on the raised ground: at 4.2 to 1 it is too weak there, so a danger button fills up instead.
    for (const ground of [coin, panel, raised]) for (const ink of [text, quiet, gold, light, ...(ground === raised ? [] : [ember])]) expect(contrast(ink, ground), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
    for (const button of [gold, light, ember]) expect(contrast(coin, button)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('what explains is behind a mark (#300)', () => {
  /** Every text of a page that is not in a heading, a button, a link or a label. */
  const lines = (t: FakeEl): string[] => t.all('p').map(x => x.textContent).filter(Boolean);
  const tips = (t: FakeEl): string => t.all().map(x => x.attrs['data-tip'] ?? '').filter(Boolean).join('\n');
  const none = (): void => undefined;

  it('leaves only states on the title, the settings, the load page and the menu', async () => {
    const states = new Set<string>(), said: string[] = [];
    for (const status of ['checking', 'out', 'waiting', 'removed', 'player', 'admin', 'test', 'unavailable'] as const) for (const savesStayHere of [true, false]) { const t = whole(titleNodes({ who: { status }, savesStayHere, pick: none })); for (const l of lines(t)) states.add(l); said.push(tips(t)); }
    const players = whole(playersPage({ players: async () => [], add: none, set: none, deleteSaves: none } as never, async () => null).body);
    await settle();
    for (const p of [settingsPage('x', { profile: 'desktop', edgeScroll: true, setProfile: none, setEdgeScroll: none }), loadPage([], 'x', true, { load: none, remove: none }), menuPage({ refusal: () => null, save: async () => true, go: none })]) { const t = whole(p.body); for (const l of lines(t)) states.add(l); said.push(tips(t)); }
    for (const l of lines(players)) states.add(l);
    said.push(tips(players));
    expect([...states].sort()).toEqual(['Land of Fire and Gold', 'Looking up your sign-in.', 'Nobody is on the list yet.', 'Saves stay in this browser.', 'Sign-in is not available yet, or there is no signal.', 'The admin sees your name, your email and a summary of your campaign.', 'There are no saves yet.',
      'This is a preview. Saves stay in this browser.', 'You are signed in, but not let in yet.', 'You are signed in, but this account may not play the campaign.', 'You are signed in.']);
    const all = said.join('\n');
    for (const t of ['Back button brings you back here', 'They do not follow you to another device', 'New game appears here', 'kept until the admin deletes them', 'works without it', 'start or load a campaign', 'The wheel zooms|the wheel zooms', 'as a finger does', 'edge of the window', 'Touch works either way', 'at the end of every turn', 'just before each battle', 'a Google account', 'Before the march north'])
      expect(t.split('|').some(x => all.includes(x)), t).toBe(true);
  });
});
