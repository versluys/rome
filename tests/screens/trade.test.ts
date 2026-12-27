// The tin road in the panels (#257), on the real engine: stores, bronze as a cost, and trade in the realm.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { typeOf } from '../../src/campaign/armies';
import { House } from '../../src/screens/house';
import { num } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import { roadTitle } from '../../src/render/campaign/tin-road';
import { FACTION_NAMES, type CampaignState, type CampaignView, type Caravan, type Goods, type HouseOrder, type PlaceId } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), t = api.trade!, SEAT = 'capital:payette', GROOM = 'capital:groom';
/** A new campaign with coin enough, and the panels over it. `told`: whether the map hands over the book of trade. */
function table(faction: FactionCode, change: (s: CampaignState) => CampaignState = s => s, told = true) {
  let s = change(api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) })), page: Page | null = null;
  const given: HouseOrder[] = [], asked: string[] = [];
  const trade = { caravans: () => t.caravans(s), roads: () => t.roads(s), buying: () => t.buying(s), idle: () => t.idle(s), partners: () => t.partners(s) };
  const view = {
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s), ...(told && { trade }) },
    keep: (o: HouseOrder) => { const r = api.apply(s, o); if (!r.ok) return r.reason; given.push(o); s = r.state; return true; },
  } as unknown as CampaignView;
  const house = new House({ view: () => view, show: p => { page = p; }, again: p => { page = p; }, leave: () => undefined, ask: async q => { asked.push((q.body ?? []).join(' ')); return null; } });
  const root = (): FakeEl => whole(pageNodes(page!, () => undefined)), key = (k: string) => root().all().find(e => e.attrs['data-k'] === k);
  /** The panel that this heading is on, or none. */
  const panel = (k: string) => root().all('section').find(e => e.all().some(x => x.attrs['data-k'] === k));
  const tips = (k: string) => panel(k)!.all().map(e => e.attrs['data-tip'] ?? '').join('\n');
  const press = async (k: string, what = 'click') => { key(k)!.fire(what); await settle(); };
  return { house, given, asked, root, key, panel, tips, press, state: () => s, end: () => { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); s = r.state; } };
}
const eco = (s: CampaignState, c: Partial<NonNullable<CampaignState['economy']>>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const stores = (all: Record<PlaceId, Goods>) => (s: CampaignState) => eco(s, { stores: all });
const held = (s: CampaignState, ...r: string[]): CampaignState => ({ ...s, regions: { ...s.regions, ...Object.fromEntries(r.map(x => [x, 'valley' as const])) } });
const rich = (s: CampaignState): CampaignState => eco(s, { treasury: { ...s.economy!.treasury, basin: { coin: 5000, grain: 900 } } });
const cells = (e: FakeEl): string[][] => e.all('tr').map(r => r.kids.map(c => (c as FakeEl).textContent));

describe('a city and its metal', () => {
  it('shows bronze as a cost only for the types that need it', () => {
    const g = table('basin', rich);
    g.house.open(SEAT);
    const rows = cells(g.panel('train')!), c = api.city(g.state(), SEAT)!;
    expect(rows[0]!.slice(1, 6)).toEqual(['Coin', 'Bronze', 'Men', 'Grain', 'Turns']);
    const plain = c.offers.filter(o => !typeOf(o.t).elite); // the elite stands on its own card, with its bronze (elites.test.ts)
    expect(plain).toHaveLength(c.offers.length - 1);
    for (const o of plain) expect(rows.find(r => r[1] === num(o.coin))![2]).toBe(o.bronze ? num(o.bronze) : '');
    const none = table('valley');
    none.house.open('capital:gabriel');
    expect(cells(none.panel('train')!)[0]).not.toContain('Bronze');
    expect(none.panel('train')!.textContent).not.toMatch(/bronze/i);
  });

  it('says in the engine\'s words that bronze is short, and turns the button off', () => {
    const g = table('basin', s => stores({ [GROOM]: { bronze: 3 } })(rich(s)));
    g.house.open(GROOM);
    expect(g.panel('train')!.textContent).toContain('It takes 8 bronze, and Groom can draw on 3.');
    expect(g.key('train:cl_lance')!.disabled).toBe(true);
  });

  it('shows the stores: now, next turn, and what is on the road, with how long it takes', () => {
    const g = table('basin', rich);
    g.end();
    const [c] = [...t.caravans(g.state()).values()].filter(x => x.to === 'basin');
    expect(c).toBeDefined();
    const goal = [...api.places(g.state()).values()].find(p => p.hex === c!.way!.at(-1))!;
    g.house.open(goal.id);
    const view = api.city(g.state(), goal.id)!.stores!, rows = cells(g.panel('stores')!), tin = rows.find(r => r[0] === 'Tin')!;
    expect(rows).toHaveLength(view.length + 1);
    expect(tin[3]).toBe(`${c!.load!.tin} in ${c!.turns} turns`);
    // Without the book of trade it still says how much is coming.
    const plain = table('basin', () => g.state(), false);
    plain.house.open(goal.id);
    expect(cells(plain.panel('stores')!).find(r => r[0] === 'Tin')![3]).toBe(String(c!.load!.tin));
  });

  it('has no stores where there is no metal and nobody needs any, and empty ones where bronze is needed', () => {
    const morivik = table('cascadia', stores({}));
    for (const p of api.places(morivik.state()).values()) if (p.faction === 'cascadia' && !api.city(morivik.state(), p.id)!.stores) { morivik.house.open(p.id); expect(morivik.panel('stores')).toBeUndefined(); }
    const g = table('basin', stores({}));
    g.house.open('capital:lassen');
    expect(g.panel('stores')!.textContent).toBe('StoresEmpty');
    g.house.open('town:boise'); // too small to train anybody
    expect(g.panel('stores')).toBeUndefined();
  });

  it('makes up losses for bronze too, and warns before the bronze of a training is lost', async () => {
    const g = table('basin', s => { const n = rich(s); return { ...n, garrisons: { ...n.garrisons, [SEAT]: [{ id: 99999, t: 'cl_lance', name: 'Lances', men: 11 }] } }; });
    g.house.open(SEAT);
    const r = api.city(g.state(), SEAT)!.refill!;
    expect(r.bronze).toBeGreaterThan(0);
    expect(g.key('refill:all')!.textContent).toContain(`${num(r.coin)} coin, ${r.bronze} bronze, ${r.men} men`);
    await g.press('train:cl_lance');
    g.end();
    g.house.open(SEAT);
    await g.press(`training:${api.city(g.state(), SEAT)!.training[0]!.id}`);
    expect(g.asked).toEqual(['The men come back. The coin and the bronze do not.']);
  });
});

describe('trade in the panel of the realm', () => {
  it('has a row for each other faction: the price, or why there is none, and the roads in the words of the map', () => {
    const g = table('basin', rich);
    g.house.open(null);
    const text = g.panel('trade')!.textContent, all = t.partners(g.state());
    expect(all).toHaveLength(3);
    for (const p of all) {
      expect(text).toContain(FACTION_NAMES[p.faction]);
      if (p.why) expect(text).toContain(p.why); else for (const [good, coin] of Object.entries(p.prices)) expect(text).toMatch(new RegExp(`A load of [^.]*${good}: ${num(coin)} coin`));
    }
    for (const r of t.roads(g.state())) expect(text).toContain(`${roadTitle(r)}, ${r.turns} turns`);
    expect(g.tips('trade')).toContain('If it is cut\tThe next caravan takes the Owens road.');
  });

  it('sums up the stores of the whole realm', () => {
    const g = table('basin', stores({ [GROOM]: { copper: 10, bronze: 4 }, [SEAT]: { copper: 5 } }));
    g.house.open(null);
    expect(g.panel('trade')!.textContent).toMatch(/Stores15 copper \+\d+0 iron \+\d+4 bronze/);
  });

  it('says why a road is cut, and that nothing comes when all are', () => {
    const g = table('basin', s => held(rich(s), 'vegas'));
    g.house.open(null);
    expect(g.panel('trade')!.textContent).toContain('The Mojave road is cut. Aquilar holds Vegas.');
    expect(g.panel('trade')!.textContent).toContain('The Owens road: in use');
    expect(g.panel('trade')!.all('b').filter(b => b.className === 'flag')).toEqual([]);
    expect(g.tips('trade')).toContain('No metal comes or goes between you and Almadena.');
    const both = table('basin', s => held(rich(s), 'vegas', 'inyo'));
    both.house.open(null);
    expect(both.panel('trade')!.all('b').filter(b => b.className === 'flag').map(b => b.textContent)).toEqual(['The Mojave road is cut. Aquilar holds Vegas.', 'The Owens road is cut. Aquilar holds Inyo.']);
    expect(both.tips('trade')).toContain('All roads are cut\t');
  });

  it('lists his own caravans with their load, where they go and how long, and none of others', () => {
    const g = table('basin', rich);
    g.house.open(null);
    expect(g.panel('trade')!.textContent).toContain('On the roadNothing');
    g.end();
    const mine = [...t.caravans(g.state()).values()].find(c => c.to === 'basin')!, goal = [...api.places(g.state()).values()].find(p => p.hex === mine.way!.at(-1))!;
    g.house.open(null);
    expect(g.panel('trade')!.textContent).toContain(`${mine.load!.tin} tin from Almadena to ${goal.name}${mine.turns} turns`);
    // One of others, at the gates of his city: the map shows it, his accounts do not.
    const c: Caravan = { ...g.state().economy!.caravans![0]!, id: 8000, from: 'southland', to: 'valley', load: { tin: 2 }, hex: goal.hex };
    const o = table('basin', () => eco(g.state(), { caravans: [c] }));
    expect(t.caravans(o.state()).size).toBe(1);
    o.house.open(null);
    expect(o.panel('trade')!.textContent).toContain('On the roadNothing');
  });

  it('stops selling and buying with one press each, and starts again', async () => {
    const g = table('basin', rich);
    g.house.open(null);
    for (const [k, to] of [['trade:southland', 'southland'], ['trade:basin', 'basin']] as const) for (const open of [false, true]) {
      expect(g.key(k)!.checked).toBe(!open);
      await g.press(k, 'change');
      expect(g.given.at(-1)).toEqual({ kind: 'trade', to, open });
      expect(g.key(k)!.checked).toBe(open);
    }
    expect(t.buying(g.state())).toBe(true);
  });

  it('leaves out buying for a faction that needs no bronze, and all of it for one that has no road to anybody', async () => {
    const g = table('valley');
    g.house.open(null);
    expect(g.panel('trade')!.all('input').map(e => e.attrs['data-k'])).toEqual(['trade:southland', 'trade:basin', 'trade:cascadia']);
    expect(g.panel('trade')!.textContent).not.toMatch(/bronze|A load of/);
    const m = table('cascadia');
    m.house.open(null);
    expect(m.panel('trade')).toBeUndefined();
    const untold = table('basin', rich, false);
    untold.house.open(null);
    expect(untold.panel('trade')).toBeUndefined();
  });
});

describe('what explains is in a tooltip (#300)', () => {
  it('leaves names, numbers, states and the engine\'s reasons in both sections', () => {
    const faction = '(Aquilar|Tallas|Almadena|Morivik)', good = '(copper|tin|iron|bronze|arms|armor)', load = `\\d+ ${good}((, \\d+ ${good})* and \\d+ ${good})?`, road = 'The ([A-Z]\\w+ road|road (through|from) [A-Z]\\w+)';
    const allowed = [`(Trade|Stores|On the road|Buy metal|Sell|Nothing|Empty|Copper|Tin|Iron|Bronze|Arms|Armor|Now|Next turn|${faction})`, '[+\\u2212]?[\\d,]+', good, `${load}( from ${faction})? to [A-Z]\\w+`, '\\d+ turns?', 'Waits for the snow', '\\d+( in \\d+ turns?|, waits for the snow)?',
      `A load of ${good}: [\\d,]+ coin(, ${good}: [\\d,]+ coin)*`, 'The next caravan sets out when you end the turn\\.', `${road}: (in use|open, not in use), \\d+ turns?`, `${road} is cut\\. .+\\.`].map(r => new RegExp(`^${r}$`));
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) for (const change of [(s: CampaignState) => s, (s: CampaignState) => held(s, 'vegas'), (s: CampaignState) => held(s, 'vegas', 'inyo')]) {
      const g = table(f, change);
      for (let turn = 0; turn < 3; turn++) {
        if (turn) g.end();
        if (g.state().battle) break;
        const why = new Set([...t.partners(g.state()).map(p => p.why), t.idle(g.state())]), check = (e: FakeEl | undefined) => { for (const x of e?.all() ?? []) { const own = x.kids.filter(k => typeof k === 'string').join('').trim(); if (own && !why.has(own)) expect(allowed.some(r => r.test(own)), `${f}: "${own}"`).toBe(true); } };
        g.house.open(null); check(g.panel('trade'));
        for (const p of api.places(g.state()).values()) if (p.faction === f) { g.house.open(p.id); check(g.panel('stores')); }
      }
    }
  });
});
