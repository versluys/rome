// The panels of a city and of the realm (#306), on the real engine: what they show, that an order reaches it and
// the page follows, refusals, and that nothing explains itself on the page.
import type { SideId } from '../../src/shared/campaign';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TYPES } from '../../src/data/units';
import { createCampaign } from '../../src/campaign';
import { sortOffers } from '../../src/screens/city';
import { loreOf } from '../../src/screens/elites';
import { House } from '../../src/screens/house';
import { around, holdings, num, signed, sum } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import { gainOf } from '../../src/screens/roads';
import { BUILDINGS, type CampaignState, type CampaignView, type HouseOrder, type TaxLevel } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld());
/** A campaign with the panels over it. `t` is the page that is showing. */
function table(faction: FactionCode, change: (s: CampaignState) => CampaignState = s => s) {
  let s = change(api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) }));
  const given: HouseOrder[] = [], asked: string[] = [], keys: (string | undefined)[] = [];
  const game = { page: null as unknown as Page, answer: 'yes' as 'yes' | null, drawn: [] as string[], seen: [] as string[] };
  const view = {
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s), standing: () => api.standing!(s) },
    keep: (o: HouseOrder) => { const r = api.apply(s, o); if (!r.ok) return r.reason; given.push(o); s = r.state; return true; },
  } as unknown as CampaignView;
  const house = new House({
    view: () => view, show: (p, key) => { game.page = p; game.drawn.push('show'); keys.push(key); }, again: (p, see) => { game.page = p; game.drawn.push('again'); if (see) game.seen.push(see); }, leave: () => { game.drawn.push('leave'); },
    ask: async q => { asked.push(q.title); return game.answer; },
  });
  const t = (): FakeEl => whole(pageNodes(game.page, () => undefined));
  const press = async (key: string) => { const b = t().all('button').find(x => x.attrs['data-k'] === key); if (!b) throw new Error(`no ${key}`); if (b.disabled) throw new Error(`${key} is off`); b.fire('click'); await settle(); };
  const text = () => t().all().map(e => e.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | ');
  return { game, view, house, given, asked, keys, t, press, text, state: () => s, set: (n: CampaignState) => { s = n; }, turn: () => { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); s = r.state; } };
}
const SEAT = 'capital:gabriel', TOWN = 'town:sutter', SMALL = 'town:orleans';
const purse = (s: CampaignState, f: SideId, coin: number, grain: number): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { coin, grain } } } });

const econ = (s: CampaignState, c: Partial<NonNullable<CampaignState['economy']>>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const tax = (s: CampaignState, level: TaxLevel): CampaignState => econ(s, { taxes: { ...s.economy!.taxes, [s.player]: level } });
/** Every region of his is full, with so many good turns, and there is coin and bread. */
const prosper = (s: CampaignState, good = 4, coin = 5000): CampaignState => {
  const mine = [...api.places(s).values()].filter(p => p.faction === s.player && s.regions[p.region] === s.player);
  return purse(econ(s, { men: { ...s.economy!.men, ...Object.fromEntries(mine.map(p => [p.region, api.city(s, p.id)!.men.most])) }, good: Object.fromEntries(mine.map(p => [p.region, good])) }), s.player, coin, 900);
};
/** Nobody but the player is on the map, so nobody comes. */
const alone = (s: CampaignState): CampaignState => ({ ...s, armies: s.armies.filter(a => a.faction === s.player) });

describe('the panel of a city', () => {
  it('shows what it can train, its men, who is inside and what it brings, in the engine\'s numbers', () => {
    const g = table('valley');
    g.house.open(SEAT);
    const c = api.city(g.state(), SEAT)!, text = g.text();
    expect(g.game.page.title).toBe('Gabriel');
    // Whoever lacks a building here has no row, only the reason.
    for (const o of c.offers) if (o.lacks) expect(text).toContain(String(o.ok)); else for (const n of [o.coin, o.men, o.grain, o.turns]) expect(text).toContain(num(n));
    for (const l of [...c.coin, ...c.grain]) { expect(text).toContain(l.label); expect(text).toContain(signed(l.amount)); }
    expect(text).toContain(`${signed(c.men.grows)}`);
    expect(text).toContain(`3 of ${c.slots} free`);
    for (const u of api.places(g.state()).get(SEAT)!.garrison!.units!) expect(text).toContain(u.name);
    // Coin and grain stay in the bar at the top, with the way back.
    expect(g.t().kids[0]).toMatchObject({ tag: 'header' });
    expect((g.t().kids[0] as FakeEl).textContent).toMatch(/Back to map.*1,000 coin.*grain/);
  });

  it('sends picked units out under a captain, and shows the map again', async () => {
    const g = table('valley');
    g.house.open(SEAT);
    expect(g.text()).toContain('Pick units to send out');
    const [a, b] = api.places(g.state()).get(SEAT)!.garrison!.units!;
    await g.press(`pick:${a!.id}`);
    await g.press(`pick:${b!.id}`);
    expect(g.text()).toContain('Send out 2 units under a captain');
    await g.press('sendout');
    expect(g.given).toEqual([{ kind: 'muster', place: SEAT, units: [a!.id, b!.id] }]);
    expect(g.game.drawn.at(-1)).toBe('leave');
    const army = g.state().armies.find(x => x.units.some(u => u.id === a!.id))!;
    expect(army.left).toBeGreaterThan(0); // rested men march at once
    expect(api.leader(army)).toMatch(/^Captain \S+$/);
  });

  it('trains, and cancels at once in the same turn, and asks when the coin would be lost', async () => {
    const g = table('valley');
    g.house.open(SEAT);
    await g.press('train:heavy');
    expect(g.given).toEqual([{ kind: 'recruit', place: SEAT, t: 'heavy' }]);
    expect(g.game.drawn).toEqual(['show', 'again']); // drawn anew in place, so scroll and keyboard stay
    expect(g.text()).toContain('Gabriel Heavy Infantry');
    expect(g.text()).toContain('Ready in 3 turns');
    expect(g.text()).toContain('2 of 3 free');
    const id = api.city(g.state(), SEAT)!.training[0]!.id;
    await g.press(`training:${id}`);
    expect(g.asked).toEqual([]);
    expect(api.realm(g.state()).treasury.coin).toBe(1000);
    await g.press('train:heavy');
    g.turn();
    g.house.open(SEAT);
    const later = api.city(g.state(), SEAT)!.training[0]!.id;
    g.game.answer = null;
    await g.press(`training:${later}`);
    expect(g.asked).toEqual(['Stop training the Gabriel Heavy Infantry?']);
    expect(api.city(g.state(), SEAT)!.training).toHaveLength(1);
    g.game.answer = 'yes';
    await g.press(`training:${later}`);
    expect(api.city(g.state(), SEAT)!.training).toHaveLength(0);
  });

  it('turns a button off and says why in the engine\'s words, once when it is the same for several', async () => {
    const g = table('valley', s => purse(s, 'valley', 200, 500));
    g.house.open(SEAT);
    expect(g.t().all('button').find(b => b.attrs['data-k'] === 'train:heavy')!.disabled).toBe(true);
    expect(g.text()).toContain('It costs 595 coin, and you have 200.');
    await expect(g.press('train:heavy')).rejects.toThrow('off');
    g.house.open(TOWN);
    expect(g.text().match(/It takes a range, and Sutter has none\./g)).toHaveLength(1); // for two types
    expect(g.text()).toContain('Heavy Infantry: Only a capital can train them.');
    expect(g.t().all('tr')).toHaveLength(2); // the head and the one it trains
    g.house.open(SMALL);
    expect(g.t().all('tr')).toEqual([]);
    for (const why of ['It takes a range, and Orleans has none.', 'It takes barracks, and Orleans has none.', 'It takes stables, and Orleans has none.', 'Heavy Infantry: Only a capital can train them.']) expect(g.text().split(why)).toHaveLength(2);
    expect(g.text()).not.toContain('In training');
  });

  it('keeps every row when all are refused for one reason, so that nothing moves under the finger', () => {
    const o = { coin: 1, men: 1, grain: 1, turns: 1 }, full = [{ ...o, t: 'heavy', ok: 'Full.' }, { ...o, t: 'archer', ok: 'Full.' }];
    expect(sortOffers(full)).toMatchObject({ rows: full, notes: [{ who: '', why: 'Full.' }] });
    expect(sortOffers([...full, { ...o, t: 'skirm', ok: true }]).notes).toEqual([{ who: 'Heavy Infantry, Archers', why: 'Full.', building: null }]);
    // The last slot is taken, and one type lacks a building besides: the rows of the others still stay.
    const some = sortOffers([...full, { ...o, t: 'rr_horse', ok: 'It takes stables, and Carmel has none.', lacks: { building: 'stables', level: 1, here: true } }]);
    expect(some.rows).toEqual(full);
    expect(some.notes).toEqual([{ who: '', why: 'Full.', building: null }, { who: 'Citizen Horse', why: 'It takes stables, and Carmel has none.', building: 'stables' }]);
  });

  it('makes up losses for the price it shows', async () => {
    const hurt = (s: CampaignState): CampaignState => ({ ...s, garrisons: { ...s.garrisons, [SEAT]: s.garrisons![SEAT]!.map(u => ({ ...u, men: u.men - 10 })) } });
    const g = table('valley', hurt);
    g.house.open(SEAT);
    const r = api.city(g.state(), SEAT)!.refill!;
    expect(g.text()).toContain(`${num(r.coin)} coin, ${num(r.men)} men`);
    await g.press('refill:all');
    expect(api.city(g.state(), SEAT)!.refill).toBeNull();
    expect(api.realm(g.state()).treasury.coin).toBe(1000 - r.coin);
    expect(g.t().all('button').some(b => b.attrs['data-k'] === 'refill:all')).toBe(false);
  });

  it('sends men home only after a yes', async () => {
    const g = table('valley'), units = () => api.places(g.state()).get(SEAT)!.garrison!.units!, u = units()[0]!;
    g.house.open(SEAT);
    g.game.answer = null;
    await g.press(`inside:${u.id}`);
    expect(g.given).toEqual([]);
    g.game.answer = 'yes';
    await g.press(`inside:${u.id}`);
    expect(g.asked).toEqual([`Send the ${u.name} home?`, `Send the ${u.name} home?`]);
    expect(units().some(x => x.id === u.id)).toBe(false);
  });

  it('walks round all his cities in one order that no order changes, and to the next that can train', async () => {
    const g = table('valley'), all = holdings(g.view, 'valley'), names = all.map(x => x.at.id);
    expect(all.length).toBe([...api.places(g.state()).values()].filter(p => p.faction === 'valley').length);
    expect(names[0]).toBe(SEAT);
    g.house.open(SEAT);
    for (let i = 1; i <= names.length; i++) { await g.press('after'); expect(g.game.page.title).toBe(all[i % names.length]!.at.name); }
    expect(g.keys[g.keys.length - 1]).toBe('after'); // the keyboard stays on the arrow
    await g.press('train:skirm');
    expect(holdings(g.view, 'valley').map(x => x.at.id)).toEqual(names);
    await g.press('training:next');
    expect(g.game.page.title).toBe(around(all, SEAT).free!.at.name);
    await g.press('before');
    expect(g.game.page.title).toBe('Gabriel');
    await g.press('purse');
    expect(g.game.page.title).toBe('Aquilar');
  });
});

describe('the roads of a capital (#306)', () => {
  const CITY = 'capital:clearwater', row = (g: ReturnType<typeof table>, id: string) => g.t().all('li').find(e => e.attrs['data-k'] === `roads:${id}`)!;
  const rich = (s: CampaignState): CampaignState => purse(s, 'basin', 9000, 900);

  it('shows every road, the nearest first, with where it goes, how far, the price, and what a march on it takes', () => {
    const g = table('basin', rich);
    g.house.open(CITY);
    const { roads } = api.city(g.state(), CITY)!;
    expect(roads!.length).toBeGreaterThan(1);
    expect(g.t().all('li').filter(e => /\broad\b/.test(e.className)).map(e => e.attrs['data-k'])).toEqual(roads!.map(r => `roads:${r.id}`));
    for (const r of roads!) {
      const text = row(g, r.id).textContent, gain = gainOf(r.next!.saves)!;
      for (const x of [r.to, `${r.miles} miles`, `${num(r.next!.coin)} coin`, `${r.next!.turns} turns`, gain.now, gain.then]) expect(text).toContain(x);
      expect(r.next!.saves).toContain(`${gain.then} of a turn's march in summer, not ${gain.now},`);
    }
    expect(g.text()).toContain(' of 3 paved | 0');
  });
  it('says for each road that he cannot have why, and has no button that can be pressed', () => {
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) {
      const g = table(f);
      for (const x of holdings(g.view, f)) for (const r of (g.house.open(x.at.id), x.city.roads ?? [])) {
        const pave = row(g, r.id).all('button')[0]!;
        expect(pave.disabled).toBe(r.next!.ok !== true);
        if (r.next!.ok !== true) expect(row(g, r.id).textContent).toContain(r.next!.ok);
      }
    }
  });
  it('has one paved, and gives it up in the same turn for all of the coin and later only after a yes', async () => {
    const g = table('basin', rich), id = api.city(g.state(), CITY)!.roads![0]!.id, coin = () => g.state().economy!.treasury.basin!.coin;
    g.house.open(CITY);
    await g.press(`roads:pave:${id}`);
    expect(g.given).toEqual([{ kind: 'pave', road: id }]);
    expect(row(g, id).textContent).toContain('Paved in 2 turns');
    await g.press(`roads:stop:${id}`);
    expect(g.asked).toEqual([]);
    expect(coin()).toBe(9000);
    await g.press(`roads:pave:${id}`);
    g.turn(); g.house.open(CITY);
    g.game.answer = null;
    await g.press(`roads:stop:${id}`);
    expect(g.asked).toEqual(['Stop paving the road to Palouse?']);
    expect(row(g, id).textContent).toContain('Paved in 1 turn');
    g.game.answer = 'yes';
    await g.press(`roads:stop:${id}`);
    expect(row(g, id).textContent).toContain('Pave');
    await g.press(`roads:pave:${id}`);
    g.turn(); g.turn(); g.house.open(CITY);
    expect(row(g, id).className).toContain('stands');
    expect(row(g, id).all('button')).toEqual([]);
    expect(g.text()).toContain(' of 3 paved | 1');
  });
  it('has none for a town', () => {
    const g = table('valley');
    g.house.open(TOWN);
    expect(g.text()).not.toContain('Roads');
  });
});

describe('the buildings of a city (#352)', () => {
  const CARMEL = 'capital:carmel', built = (s: CampaignState, id: string, b: object): CampaignState => ({ ...s, economy: { ...s.economy!, built: { ...s.economy!.built, [id]: b } } });
  const card = (g: ReturnType<typeof table>, b: string) => g.t().all('li').find(e => e.attrs['data-k'] === `building:${b}`)!;
  const button = (g: ReturnType<typeof table>, key: string) => g.t().all('button').find(e => e.attrs['data-k'] === key);
  const picked = (g: ReturnType<typeof table>) => g.t().all('li').filter(e => /\bon\b/.test(e.className)).map(e => e.attrs['data-k']);

  it('shows all six in the engine\'s words, with the price of the next level or none', () => {
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) {
      const g = table(f);
      for (const x of holdings(g.view, f)) {
        g.house.open(x.at.id);
        const c = api.city(g.state(), x.at.id)!;
        expect(c.buildings!.map(b => b.building)).toEqual(BUILDINGS.filter(b => b !== 'wall' || x.at.kind === 'capital'));
        for (const b of c.buildings!) {
          const text = card(g, b.building).textContent, go = button(g, `building:erect:${b.building}`);
          expect(text).toContain(b.does);
          expect(card(g, b.building).all('i').filter(e => e.className === 'full')).toHaveLength(b.level);
          expect(!!go).toBe(!!b.next);
          if (b.next) { expect(text).toContain(b.building === 'wall' ? b.next.does : `Level ${b.next.level} ${b.next.does}`); expect(go!.textContent).toBe(`Build${num(b.next.coin)} coin${b.next.turns} turns`); expect(go!.disabled).toBe(b.next.ok !== true); if (b.next.ok !== true) expect(g.text()).toContain(b.next.ok); }
        }
        expect(g.text()).toContain(` of ${c.room!.most}`);
      }
    }
  });

  it('lets a city that is full build its wall, and counts no room for it', async () => {
    const full = { barracks: 2, range: 1, stables: 2, market: 2, granary: 1 }, g = table('valley', s => built(purse(s, 'valley', 5000, 900), CARMEL, full));
    g.house.open(CARMEL);
    const { used, most } = api.city(g.state(), CARMEL)!.room!, fires = () => g.t().all('span').find(e => e.className === 'stones')!.kids.map(k => (k as FakeEl).className);
    expect(used).toBeGreaterThanOrEqual(most);
    // The one reason of all the others stands once over the list, and the wall can be pressed.
    expect(g.text().match(/has no room for more\./g)).toHaveLength(1);
    expect(g.text()).not.toContain('Room for');
    await g.press('building:erect:wall');
    expect(api.city(g.state(), CARMEL)!.work!.building).toBe('wall');
    expect(fires()).not.toContain('up');
    expect(g.text()).toContain('Stone wall');
  });
  it('begins a level, stops it at once for all of the coin, and later only after a yes', async () => {
    const g = table('valley');
    g.house.open(CARMEL);
    await g.press('building:erect:barracks');
    expect(g.given).toEqual([{ kind: 'erect', place: CARMEL, building: 'barracks' }]);
    expect(g.game.seen).toEqual(['building']); // what goes up is in sight
    expect(g.text()).toContain('Barracks, level 2 | Ready in 3 turns');
    expect(g.text().match(/builds one thing at a time/g)).toHaveLength(1); // for four others
    expect(button(g, 'building:erect:barracks')).toBeUndefined();
    await g.press('building:stop');
    expect(g.asked).toEqual([]);
    expect(api.realm(g.state()).treasury.coin).toBe(1000);
    await g.press('building:erect:barracks');
    g.turn();
    g.house.open(CARMEL);
    g.game.answer = null;
    await g.press('building:stop');
    expect(g.asked).toEqual(['Stop building the barracks?']);
    expect(api.city(g.state(), CARMEL)!.work).toMatchObject({ turnsLeft: 2 });
    g.game.answer = 'yes';
    const { coin } = api.realm(g.state()).treasury;
    await g.press('building:stop');
    expect(api.city(g.state(), CARMEL)!.work).toBeNull();
    expect(api.realm(g.state()).treasury.coin).toBe(coin);
  });

  it('leads from a type that lacks a building to that building, and trains it once that stands', async () => {
    const g = table('valley');
    g.house.open(CARMEL);
    expect(button(g, 'train:heavy')).toBeUndefined();
    await g.press('train:needs:Heavy Infantry');
    expect(g.keys.at(-1)).toBe('building:barracks');
    expect(picked(g)).toEqual(['building:barracks']);
    await g.press('building:erect:barracks');
    expect(button(g, 'train:needs:Heavy Infantry')!.textContent).toContain('Level 2 is ready in 3 turns.');
    for (let n = 0; n < 3; n++) g.turn();
    g.house.open(CARMEL);
    await g.press('train:heavy');
    expect(api.city(g.state(), CARMEL)!.training.map(t => t.t)).toEqual(['heavy']);
  });

  it('is told of a building exactly when the refusal names one', () => {
    let named = 0;
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) for (const coin of [0, 5000]) {
      const g = table(f, s => purse(s, f, coin, 500));
      for (const x of holdings(g.view, f)) for (const s of [g.state(), built(g.state(), x.at.id, {})]) for (const o of api.city(s, x.at.id)!.offers) {
        const b = o.lacks?.here && o.lacks.building;
        // The only sentences without one are about coin, men, bronze, or a town.
        if (o.lacks && !o.lacks.here) expect(o.ok).toMatch(/^Only a capital/); else if (b) { named++; expect(o.ok).toMatch(new RegExp(`^It takes (a )?${b}( of level 2)?, and `)); } else if (o.ok !== true) expect(o.ok).toMatch(/\d.*\d/);
      }
    }
    expect(named).toBeGreaterThan(100);
  });

  it('opens the first one he can build, the one he taps, and none while something goes up', async () => {
    const g = table('valley');
    g.house.open(CARMEL);
    expect(picked(g)).toEqual(['building:barracks']);
    await g.press('building:tile:market');
    expect(picked(g)).toEqual(['building:market']);
    expect(g.game.seen).toEqual(['building:market']);
    await g.press('building:erect:market');
    expect(picked(g)).toEqual([]);
    await g.press('after');
    expect(picked(g)).toEqual(['building:barracks']); // a new city starts afresh
  });

  it('says once that there is no room, and nothing of choosing then', () => {
    const g = table('valley', s => built(s, CARMEL, { barracks: 2, range: 1, stables: 1, market: 1 }));
    g.house.open(CARMEL);
    expect(g.text().match(/Carmel has no room for more\./g)).toHaveLength(1);
    expect(g.text()).not.toContain('Room for');
  });

  it('stays the panel it was when the engine tells of no buildings', () => {
    const g = table('valley'), old = g.view.books.city;
    (g.view.books as { city: unknown }).city = (p: string) => { const { buildings: _, room: __, work: ___, ...c } = old(p)!; return c; };
    g.house.open(CARMEL);
    expect(g.text()).not.toContain('Buildings');
    expect(g.text()).toContain('Heavy Infantry: It takes barracks of level 2, and Carmel has level 1.');
  });

  it('lists in the realm where something could go up, the largest first, and leads to its buildings', async () => {
    const g = table('valley'), chips = () => g.t().all('button').filter(b => b.attrs['data-k']?.startsWith('idle:')).map(b => b.attrs['data-k']!.slice(5));
    g.house.open(null);
    const { idle } = api.realm(g.state());
    expect(chips()).toEqual(idle!.slice(0, 6));
    expect(g.t().all('span').filter(e => e.attrs['aria-label'] === 'can build')).toHaveLength(idle!.length);
    await g.press(`idle:${SEAT}`);
    expect(g.game.page.title).toBe('Gabriel');
    expect(g.keys.at(-1)).toBe('building');
    await g.press('building:erect:market');
    await g.press('purse');
    expect(chips()).not.toContain(SEAT);
    expect(g.text()).toContain('Building market, 3 turns');
    g.set(purse(g.state(), 'valley', 0, 500));
    g.house.open(null);
    expect(chips()).toEqual([]);
    expect(g.text()).not.toContain('can build now'); // nothing to do, so nothing is said
  });
});

describe('how a city grows (#352)', () => {
  it('the picture of the city belongs to it alone: no other rule paints over it (Eric missed it on Dec 27)', () => {
    const page = readFileSync('src/screens/screens.css', 'utf8') + readFileSync('src/screens/firelight.css', 'utf8'), rules = [...page.replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(([, who]) => /\.sky\b/.test(who!));
    expect(rules.length).toBeGreaterThan(1); expect(rules.filter(([, , what]) => /background/.test(what!)).map(([, who]) => who!.trim())).toEqual(['.sierra .sky']);
    expect(rules.filter(([, , what]) => /position|z-index/.test(what!))).toEqual([]);
    expect(readFileSync('src/screens/title.ts', 'utf8')).not.toMatch(/class: 'sky/);
  });
  const CARMEL = 'capital:carmel', FRESNO = 'capital:fresno';
  type Table = ReturnType<typeof table>;
  const button = (g: Table, key: string) => g.t().all('button').find(e => e.attrs['data-k'] === key);
  const panel = (g: Table) => g.t().all('section').find(e => /\bgrow\b/.test(e.className))!;
  const flames = (g: Table) => panel(g).all('span').filter(e => /^flames/.test(e.className)).map(e => [e.all('i').filter(i => i.className === 'full').length, e.all('i').length]);
  const growth = (g: Table, id = CARMEL) => api.city(g.state(), id)!.growth!;
  const coin = (g: Table) => api.realm(g.state()).treasury.coin;

  it('shows the size, the next one and its price, and the three wants, in the engine\'s words', () => {
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) for (const level of ['low', 'normal', 'high'] as const) {
      const g = table(f, s => tax(s, level));
      for (const x of holdings(g.view, f)) {
        g.house.open(x.at.id);
        const v = growth(g, x.at.id), text = panel(g).textContent;
        expect(g.game.page.under).toContain(`, size ${v.size}`);
        expect(text).toContain(`Size ${v.size}`);
        expect(!!button(g, 'growth:grow')).toBe(!!v.next);
        if (!v.next) { expect(flames(g)).toEqual([]); expect(text).toMatch(/No (city|town) grows larger than this\.$/); continue; }
        for (const d of v.next.does) expect(text).toContain(d);
        for (const w of v.wants) if (w.ok !== true) expect(text.split(w.ok)).toHaveLength(2); // once, not under the button again
        expect(button(g, 'growth:grow')!.textContent).toBe(`Grow${num(v.next.coin)} coin${v.next.turns} turns`);
        expect(button(g, 'growth:grow')!.disabled).toBe(v.next.ok !== true);
        expect(flames(g)).toEqual([[v.good.turns, v.good.of]]);
        // The way to the taxes stands beside too few men, unless they are low already.
        expect(!!button(g, 'growth:taxes')).toBe(level !== 'low' && v.wants[0]!.ok !== true);
      }
    }
  });

  it('lights a flame for every good turn, and warns when this one would put them out', async () => {
    const g = table('valley', s => alone(prosper(s, 0)));
    for (let n = 0; n < 3; n++) { g.house.open(CARMEL); expect(flames(g)).toEqual([[n, 4]]); g.turn(); }
    g.house.open(CARMEL);
    expect(panel(g).textContent).toContain('3 of 4 good turns in a row');
    expect(g.text()).not.toContain('starts again');
    g.set(econ(g.state(), { men: { ...g.state().economy!.men, carmel: 10 } }));
    g.house.open(CARMEL);
    expect(panel(g).textContent).toContain('The region has 10 men to recruit');
    expect(panel(g).textContent).toContain('If the turn ends like this, the count starts again.');
    await g.press('growth:taxes');
    expect([g.game.page.title, g.keys.at(-1)]).toEqual(['Aquilar', 'tax']);
    g.turn();
    g.house.open(CARMEL);
    expect(flames(g)).toEqual([[0, 4]]);
    expect(g.text()).not.toContain('starts again'); // there is nothing to lose
  });

  it('grows with one press, and stops in the same turn for all of the coin', async () => {
    const g = table('valley', prosper);
    g.house.open(CARMEL);
    expect(button(g, 'building:growth')!.textContent).toBe('Can grow');
    const { next } = growth(g);
    await g.press('growth:grow');
    expect(g.given).toEqual([{ kind: 'grow', place: CARMEL }]);
    expect(coin(g)).toBe(5000 - next!.coin);
    expect(g.game.seen).toEqual(['building']); // what goes on stands over the buildings
    expect(g.text()).toContain(`Growing to size 4 | Ready in ${next!.turns} turns`);
    expect(button(g, 'growth:grow')).toBeUndefined();
    await g.press('building:stop');
    expect(g.asked).toEqual([]);
    expect(g.given.at(-1)).toEqual({ kind: 'abandon', place: CARMEL });
    expect(coin(g)).toBe(5000);
    expect(growth(g)).toMatchObject({ now: null, next: { ok: true } });
  });

  it('asks before it stops later, and names the coin that is lost', async () => {
    const g = table('valley', s => alone(prosper(s)));
    g.house.open(CARMEL);
    await g.press('growth:grow');
    g.turn();
    g.house.open(CARMEL);
    expect(g.text()).toContain('Ready in 3 turns');
    const had = coin(g), ask = (g.house as unknown as { ui: { ask(q: { title: string; body?: unknown[] }): Promise<'yes' | null> } }).ui, bodies: unknown[] = [], old = ask.ask;
    ask.ask = async q => { bodies.push(...(q.body ?? [])); return old(q); };
    g.game.answer = null;
    await g.press('building:stop');
    expect(g.asked).toEqual(['Stop the growth of Carmel?']);
    expect(bodies).toEqual(['The 800 coin you paid does not come back.']);
    expect(growth(g).now).not.toBeNull();
    g.game.answer = 'yes';
    await g.press('building:stop');
    expect(growth(g).now).toBeNull();
    expect(coin(g)).toBe(had);
  });

  it('has grown after its turns, with a larger picture and a new next size', async () => {
    const g = table('valley', s => alone(prosper(s)));
    g.house.open(CARMEL);
    await g.press('growth:grow');
    const sky = () => panel(g).all('span').find(e => e.className === 'sky')!.attrs.style!, burns = sky();
    for (let n = 0; n < 4; n++) g.turn();
    g.house.open(CARMEL);
    expect(growth(g).size).toBe(4);
    expect(g.game.page.under).toBe('Capital, size 4');
    expect(sky()).not.toBe(burns);
    expect(button(g, 'growth:grow')!.textContent).toContain('2,500 coin');
  });

  it('waits while something is built, and nothing is built while it grows', async () => {
    const g = table('valley', prosper);
    g.house.open(CARMEL);
    await g.press('building:erect:barracks');
    expect(button(g, 'growth:grow')!.disabled).toBe(true);
    expect(g.text().match(/Carmel is at work on its barracks\. It can grow after that\./g)).toHaveLength(1);
    expect(button(g, 'building:growth')).toBeUndefined(); // the row makes room for what goes up
    await g.press('building:stop');
    await g.press('growth:grow');
    for (const b of api.city(g.state(), CARMEL)!.buildings!) if (b.next) expect(button(g, `building:erect:${b.building}`)!.disabled).toBe(true);
    expect(g.text().match(/Carmel is growing, and nothing else goes up there meanwhile\./g)).toHaveLength(1);
    expect(g.text()).not.toContain('Room for');
  });

  it('names the enemy who holds it up, but not in the turn it begins', async () => {
    const g = table('valley', s => alone(prosper(s))), foe = api.newGame({ seed: 7, faction: 'basin' }).armies.find(a => a.faction === 'basin')!;
    g.house.open(CARMEL);
    await g.press('growth:grow');
    // Outside his gate, where he sees it.
    const [q, r] = api.places(g.state()).get(CARMEL)!.hex.split(',').map(Number) as [number, number], come = (s: CampaignState): CampaignState => ({ ...s, armies: [...s.armies, { ...foe, hex: `${q},${r + 1}` }] });
    const was = g.state();
    g.set(come(was)); g.house.open(CARMEL);
    const said = growth(g).wants.find(w => w.want === 'peace')!.ok;
    expect(said).toMatch(/stands in the region\.$/);
    expect(g.text()).not.toContain('nothing grows');
    g.set(was); g.turn(); g.set(come(g.state())); g.house.open(CARMEL);
    expect(g.text()).toContain(`${said} Until they leave, nothing grows.`);
  });

  it('says that coin is short, once everything else is there', () => {
    const g = table('valley', s => prosper(s, 4, 500));
    g.house.open(CARMEL);
    // Once for growing, and once for the wall, which happens to cost as much.
    expect(g.text().match(/It costs 800 coin, and you have 500\./g)).toHaveLength(2);
  });

  it('counts no turns for a town in the land of others, and asks for bread and peace only', async () => {
    const g = table('valley', s => { const { region } = api.places(s).get(TOWN)!; return prosper(alone({ ...s, towns: { ...s.towns, sutter: 'valley' }, regions: { ...s.regions, [region]: 'basin' } })); });
    g.house.open(TOWN);
    expect(growth(g, TOWN)).toMatchObject({ good: { turns: 0, of: 0 }, next: { ok: true } });
    expect(g.game.page.under).toBe('Town, size 2');
    expect(panel(g).textContent).not.toMatch(/of 0|good turns|men/);
    expect(panel(g).textContent).toContain('All are fedNo enemy near');
    expect(flames(g)).toEqual([]);
    await g.press('growth:grow');
    expect(growth(g, TOWN).now).toMatchObject({ size: 3 });
  });

  it('says in a few words that a place grows no more', () => {
    const g = table('valley', s => econ(prosper(s), { sizes: { 'town:sutter': 3 } }));
    for (const [id, says] of [[SEAT, 'No city grows larger than this.'], [TOWN, 'No town grows larger than this.']] as const) {
      g.house.open(id);
      expect(panel(g).textContent).toContain(says);
      for (const k of ['growth:grow', 'building:growth']) expect(button(g, k)).toBeUndefined();
    }
  });

  it('leads from its row among the buildings to the panel, and keeps what he picked', async () => {
    const g = table('valley');
    g.house.open(CARMEL);
    const [u] = api.places(g.state()).get(CARMEL)!.garrison!.units!;
    await g.press(`pick:${u!.id}`);
    await g.press('building:growth');
    expect(g.keys.at(-1)).toBe('growth');
    expect(g.text()).toContain('Send out 1 unit');
  });

  it('stays the panel it was when the engine tells of no growth', () => {
    const g = table('valley'), old = g.view.books.city;
    (g.view.books as { city: unknown }).city = (p: string) => { const { growth: _, ...c } = old(p)!; return c; };
    g.house.open(CARMEL);
    expect(panel(g)).toBeUndefined();
    expect(g.game.page.under).toBe('Capital');
    g.house.open(null);
    expect(g.text()).toContain('can build');
  });

  it('lists in the realm who can grow, before those that can build, and never more than six', async () => {
    const g = table('valley'), chips = () => g.t().all('button').filter(b => /^(idle|grow):/.test(b.attrs['data-k'] ?? '')).map(b => b.attrs['data-k']!);
    g.set(econ(prosper(g.state()), { good: { carmel: 4, fresno: 4 } }));
    g.house.open(null);
    const { idle } = api.realm(g.state()), can = idle!.filter(p => growth(g, p).next?.ok === true);
    expect(can.slice(0, 2)).toEqual([CARMEL, FRESNO]);
    expect(g.text()).toContain(`${can.length} can grow, ${idle!.length} can build`);
    expect(chips()).toEqual([...can.slice(0, 3).map(p => `grow:${p}`), ...idle!.filter(p => !can.slice(0, 3).includes(p)).slice(0, 6 - Math.min(3, can.length)).map(p => `idle:${p}`)]);
    expect(chips()).toHaveLength(6);
    expect(g.t().all('span').filter(e => e.attrs['aria-label'] === 'can grow')).toHaveLength(can.length);
    await g.press(`grow:${CARMEL}`);
    expect([g.game.page.title, g.keys.at(-1)]).toEqual(['Carmel', 'growth']);
    await g.press('growth:grow');
    await g.press('purse');
    expect(chips()).not.toContain(`grow:${CARMEL}`);
    expect(chips()).not.toContain(`idle:${CARMEL}`);
    expect(g.text()).toContain('Growing to size 4, 4 turns');
  });

  it('explains good turns behind the mark', () => {
    const g = table('valley');
    g.house.open(CARMEL);
    const tips = g.t().all().map(e => e.attrs['data-tip'] ?? '').join('\n');
    for (const t of ['After 4 of them in a row', 'One bad turn starts the count again', 'when a turn ends', 'It keeps its size']) expect(tips).toContain(t);
  });
});

describe('the panel of the realm', () => {
  it('changes taxes with one press, and shows what each brings', async () => {
    const g = table('basin');
    g.house.open(null);
    const { taxes } = api.realm(g.state());
    for (const x of Object.values(taxes)) { expect(g.text()).toContain(`${signed(x.coin)} coin`); expect(g.text()).toContain(`${signed(x.men)} men`); }
    await g.press('tax:normal');
    expect(g.given).toEqual([]);
    await g.press('tax:high');
    expect(api.realm(g.state()).tax).toBe('high');
    expect(g.t().all('button').filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.attrs['data-k'])).toEqual(['tax:high']);
  });

  it('lists every city, and marks those that can train now', async () => {
    const g = table('basin');
    g.house.open(null);
    const rows = () => g.t().all('button').filter(b => b.attrs['data-k']?.startsWith('cities:')), all = holdings(g.view, 'basin');
    expect(rows()).toHaveLength(all.length);
    expect(g.text()).toContain(`${all.filter(x => x.can).length} can train now`);
    await g.press('cities:capital:payette');
    await g.press('train:archer');
    await g.press('purse');
    expect(rows()[0]!.textContent).toMatch(/Payette.*2 slots freeTraining Archers, 1 turn/);
    g.set(purse(g.state(), 'basin', 0, 500));
    g.house.open(null);
    expect(g.text()).toContain('None can train now');
  });

  it('buys grain at the shown price, as much as fits, and says the engine\'s words when it does not', async () => {
    const g = table('southland', s => purse(s, 'southland', 5000, 900));
    g.house.open(null);
    const { room } = g.view.books.realm();
    expect(room).toBeGreaterThan(0);
    expect(g.given).toEqual([]); // asking changes nothing
    await g.press('grain:50');
    expect(api.realm(g.state()).treasury).toEqual({ coin: 4850, grain: 950 });
    await g.press('grain:most');
    expect(api.realm(g.state()).treasury.grain).toBe(900 + room!);
    expect(g.text()).toContain('Your granaries are full.');
    g.set(purse(g.state(), 'southland', 10, 100));
    g.house.open(null);
    await g.press('grain:50');
    expect(g.t().all('p').filter(p => p.attrs.role === 'alert').map(p => p.textContent)).toEqual(['50 grain costs 150 coin, and you have 10.']);
    await g.press('tax:low');
    expect(g.t().all('p').filter(p => p.attrs.role === 'alert')).toEqual([]); // an old refusal goes with the next order
  });

  it('warns of hunger with how many, and one press buys what is missing', async () => {
    const g = table('southland', s => purse(s, 'southland', 1000, 50));
    g.house.open(null);
    const { starving } = api.realm(g.state());
    expect(starving).toBeGreaterThan(0);
    expect(g.text()).toContain(`${num(starving)} men will leave.`);
    // In the bar stands what the turn really takes, though the store itself only goes to 0.
    expect((g.t().kids[0] as FakeEl).textContent).toContain(`50 grain ${signed(sum(api.realm(g.state()).grain.filter(l => l.label !== 'Missing')))}`);
    await g.press('grain:short');
    expect(api.realm(g.state()).starving).toBe(0);
    expect(g.text()).not.toContain('will leave');
    expect(sum(api.realm(g.state()).grain) + api.realm(g.state()).treasury.grain).toBe(0);
  });
});

describe('what explains is in a tooltip (#300)', () => {
  it('leaves names, numbers, states and reasons on both pages', async () => {
    // Every text, with numbers and names taken out. A new sentence on a page has to be added here, or go into a tooltip.
    const allowed = [/^Back to map$/, /^[\u2039\u203a]$/, /^(Capital, size \d|Town, size \d(, in the [A-Z]\w+ region)?)$/, /^(Pick units to send out|Send out \d+ units? under a (captain|general)|Pick all|Pick none)$/, /^(Train|Cancel|Send home|Make up losses|Low|Normal|High)$/, /^(In training|Men to recruit|Losses|Inside|Next turn|Cities|Towns|Taxes|Buy grain|Coin|Men|Grain|Turns|Stores|Empty|Copper|Tin|Iron|Bronze|Arms|Armor)$/,
      /^[+\u2212]?[\d,]+( (coin|men|grain))?$/, /^ (coin|grain) $/, /^ of [\d,]+,  next turn$/, /^\d+ of \d+ free$/, /^None free$/, /^\d+ slots? free$/, /^\d+ can train now$/, /^None can train now$/, /^Ready in \d+ turns?$/, /^Training [\w ,;]+ turns?$/, /^Next that can train: \w+$/,
      /^\d+ grain, all (that fits|you can pay)$/, /^[\d,]+ coin, \d+ men$/, /^([A-Z][\w ]+, )?\d+( of \d+)? men$/, /^Nobody guards it\.$/, /^Your granaries are full\.$/, /^The grain runs out at the end of this turn\. \d+ men will leave\.$/, /^Buy the \d+ grain that is missing$/,
      // Buildings (#352): names, how many levels, and what the engine says of them. "With" stands before the switches for arms and armor (#359).
      /^With$/, /^(Buildings|Barracks|Range|Stables|Market|Granary|Shipyard|Build|Stop)$/, /^ of \d+$/, /^\d+ coin$/, /^\d+ turns?$/, /^Level \d$/, /^(Barracks|Range|Stables|Market|Granary|Shipyard), level \d$/, /^Building [a-z]+, \d+ turns?$/, /^Level \d is ready in \d+ turns?\.$/,
      /^Room for \d+ more\. What you build stays\.$/, /^It goes no higher\.$/, /^[A-Z][\w ]+ (has no harbor|is a town, and only a capital builds higher)\.$/, /^Only a capital can train [A-Z][\w ,]+\.$/, /^It would train nobody more for you\.$/, /^ ?(Trains [A-Z][\w ,]+\.|Brings \d+ more coin a turn\.|Stores \d+ more grain\.|Builds 1 more squadron at a time in [A-Z][\w ,]+\.)$/, /^\w+ builds one thing at a time, and is at work on its [a-z]+\.$/,
      // The wall (#202), which has no levels, and the roads (#306): how far, whether paved, and what a march on it takes.
      /^Stone wall$/, /^ ?Shuts its gate to an enemy, who has to break in\.$/, /^Roads$/, /^ of \d+ paved$/, /^\d+ miles?$/, /^\d+%$/, /^\d+% of a march$/, /^Pave$/, /^Paved( in \d+ turns?)?$/, /^Both ends have to be yours, and [A-Z]\w+ holds [A-Z][\w ]+\.$/,
      // Growing (#352): how big, the good turns, what goes well or not, and what a size brings, in the engine's sentences.
      /^(Growth|Grow|Build and grow|Can grow|Taxes)$/, /^(Size \d|Growing to size \d(, \d+ turns?)?)$/, /^ of \d+ good turns in a row$/, /^(Enough men|All are fed|No enemy near)$/, /^(\d+ can grow, )?\d+ can build$/, /^No (city|town) grows larger than this\.$/, /^If the turn ends like this, the count starts again\.$/,
      /^The region has \d+ men to recruit, and it takes \d+\.( At low taxes \d+ are enough\.| At high taxes it holds no more than \d+\.)?$/, /^Your people are \d+ grain short this turn\.$/, /^The region holds \d+ more men\.$/, /^Trains \d units at a time\.$/, /^Has room for \d more levels? of buildings\.$/,
      /^\w+ is growing, and nothing else goes up there meanwhile\.$/, /^\w+ is at work on its [a-z]+\. It can grow after that\.$/,
      // Foundry and forge (#359): what they make, and why they stand still.
      /^(Foundry|Forge)$/, /^(Foundry|Forge), level \d$/, /^ ?Makes (up to \d+ bronze a turn out of copper and tin|arms of iron, up to \d+ arms a turn|armor of iron and bronze too, up to \d+ pieces a turn)\.$/, /^Next turn  out of \d+ [a-z]+( and \d+ [a-z]+)?\.$/, /^\d+ (copper|tin|iron|bronze|arms|armor)( and \d+ armor)?$/,
      // How the campaign ends (#344): names and states.
      /^(Victory|Regions|Eliminated|Nobody yet|Or your own goal|Yours|Held by [A-Z]\w+|\w+, your seat|\d+ of \d+|Columbia Mouth)$/,
      // Arming those who stand there.
      /^Arm the men$/, /^\d+ units?$/, /^\d+ can be armed$/, /^(Arms|Armor) for (all \d+|\d+ of \d+)$/, /^\d+ (arms|armor), \d+ coin$/, /^For all: It takes \d+ (arms|armor), and \w+ can draw on \d+\.$/, /^Show \d+ more$/, /^(Armor for |Arms for |\d+ more units?\. )?[A-Z][\w ]+: It takes \d+ (arms|armor), and \w+ can draw on (none|\d+)\.$/,
      // The elites: who they are, and how many generals lead one.
      /^With level \d it trains the [A-Z][\w ]+\.$/, /^(Your general|\d+ of \d+ generals?|All your generals) (has room for|leads?) one$/, /^ (coin|bronze|arms|armor|men|grain a turn|turns)$/,
      // Why an order is refused.
      /^([A-Z][\w ,]+: )?(It takes \d+ men, and the region has \d+\.|It costs \d+ coin, and you have \d+\.|It takes \d+ (bronze|copper|tin|iron|arms|armor)( for \d+ (bronze|arms|armor))?, and \w+ can draw on (none|\d+)\.|It takes (a range|barracks|stables), and [\w ]+ has none\.|It takes (barracks|stables) of level 2, and [\w ]+ has (none|level 1)\.|It takes a forge of level 2, and [\w ]+ has (none|level 1)\.|Only a capital can train them\.|\w+ can train no more at a time\.)$/];
    const units = new Set<string>(Object.values(TYPES).map(t => t.label)), lore = Object.values(TYPES).flatMap(t => { const l = loreOf(t.key); return l ? [l.is, l.loses, l.saying] : []; });
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) {
      const g = table(f, s => (f === 'southland' ? purse(s, f, 1000, 50) : s)), all = holdings(g.view, f), names = new Set<string>(['Aquilar', 'Tallas', 'Almadena', 'Morivik', ...lore]);
      for (const x of all) { names.add(x.at.name); for (const road of x.city.roads ?? []) names.add(road.to); for (const u of x.at.garrison?.units ?? []) names.add(u.name); for (const l of [...x.city.coin, ...x.city.grain]) names.add(l.label); }
      for (const l of [...api.realm(g.state()).coin, ...api.realm(g.state()).grain]) names.add(l.label);
      const check = () => { for (const e of g.t().all()) { const own = e.kids.filter(k => typeof k === 'string').join('').trimEnd(); if (!own || names.has(own.trim()) || e.tag === 'th' || own.split(', ').every(x => units.has(x))) continue; expect(allowed.some(r => r.test(own) || r.test(`${own} `)), `${f}: "${own}"`).toBe(true); } };
      g.house.open(null); check();
      for (const x of all) { g.house.open(x.at.id); check(); }
      g.house.open(all[0]!.at.id);
      await g.press('train:skirm'); names.add(`${all[0]!.at.name} Skirmishers`); check();
      await g.press('building:erect:market'); check();
      await g.press('purse'); check();
      for (const level of ['high', 'normal'] as const) { g.set(prosper(tax(g.state(), level))); for (const l of api.realm(g.state()).coin) names.add(l.label); for (const x of all) { g.house.open(x.at.id); check(); } g.house.open(null); check(); }
      const able = holdings(g.view, f).find(x => x.city.growth?.next?.ok === true)!;
      g.house.open(able.at.id); await g.press('growth:grow'); check();
      await g.press('purse'); check();
    }
  });

  it('has an explanation behind every line of the accounts and every column', () => {
    const g = table('valley');
    g.house.open(SEAT);
    const tips = g.t().all().map(e => e.attrs['data-tip'] ?? '').join('\n');
    const c = api.city(g.state(), SEAT)!;
    for (const l of [...c.coin, ...c.grain]) expect(tips).toContain(l.tip);
    for (const t of ['Paid once', 'eats every turn', 'joins the garrison', 'the coin does not', 'guard the place', 'Each level takes one place', 'one level lower', 'Later it does not']) expect(tips).toContain(t);
  });
});

describe('going to war with whoever holds the city that makes the throne his again (#427)', () => {
  it('says what taking it would mean, and only to whoever gave the throne up', async () => {
    const s = api.newGame({ seed: 3, faction: 'valley', heir: 'tavian', story: true }), d = api.diplomacy!, bodies: string[] = [];
    const ask = async (x: CampaignState, on: SideId): Promise<string> => {
      const view = { state: () => x, books: { diplomacy: { relations: () => d.relations(x) } } } as unknown as CampaignView;
      const house = new House({ view: () => view, show: () => undefined, again: () => undefined, leave: () => undefined, ask: async q => { bodies.push((q.body ?? []).join(' ')); return null; } });
      await (house as unknown as { war(r: unknown): Promise<void> }).war(d.relations(x).find(r => r.faction === on));
      return bodies.at(-1)!;
    };
    const gave: CampaignState = { ...s, yielded: { tavian: 'livara' } }, line = 'If you take Gabriel, you claim the throne again. That is war with Livara too, and a broken word.';
    expect(await ask(gave, 'council')).toBe(`It begins next turn. ${line}`); expect(await ask(s, 'council')).toBe('It begins next turn.'); expect(await ask(gave, 'southland')).not.toContain(line);
  });
});
