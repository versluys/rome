// The panels of a city and of the realm (#306), on the real engine: what they show, that an order reaches it and
// the page follows, refusals, and that nothing explains itself on the page.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TYPES } from '../../src/data/units';
import { createCampaign } from '../../src/campaign';
import { sortOffers } from '../../src/screens/city';
import { House } from '../../src/screens/house';
import { around, holdings, num, signed, sum } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import { BUILDINGS, type CampaignState, type CampaignView, type HouseOrder } from '../../src/shared/campaign';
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
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s) },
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
const purse = (s: CampaignState, f: FactionCode, coin: number, grain: number): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { coin, grain } } } });

describe('the panel of a city', () => {
  it('shows what it can train, its men, who is inside and what it brings, in the engine\'s numbers', () => {
    const g = table('valley');
    g.house.open(SEAT);
    const c = api.city(g.state(), SEAT)!, text = g.text();
    expect(g.game.page.title).toBe('Gabriel');
    for (const o of c.offers) for (const n of [o.coin, o.men, o.grain, o.turns]) expect(text).toContain(num(n));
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
        expect(c.buildings!.map(b => b.building)).toEqual([...BUILDINGS]);
        for (const b of c.buildings!) {
          const text = card(g, b.building).textContent, go = button(g, `building:erect:${b.building}`);
          expect(text).toContain(b.does);
          expect(card(g, b.building).all('i').filter(e => e.className === 'full')).toHaveLength(b.level);
          expect(!!go).toBe(!!b.next);
          if (b.next) { expect(text).toContain(`Level ${b.next.level} ${b.next.does}`); expect(go!.textContent).toBe(`Build${num(b.next.coin)} coin${b.next.turns} turns`); expect(go!.disabled).toBe(b.next.ok !== true); if (b.next.ok !== true) expect(g.text()).toContain(b.next.ok); }
        }
        expect(g.text()).toContain(` of ${c.room!.most}`);
      }
    }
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
    const allowed = [/^Back to map$/, /^[\u2039\u203a]$/, /^(Capital|Town in the [A-Z]\w+ region)$/, /^(Pick units to send out|Send out \d+ units? under a (captain|general)|Pick all|Pick none)$/, /^(Train|Cancel|Send home|Make up losses|Low|Normal|High)$/, /^(In training|Men to recruit|Losses|Inside|Next turn|Cities|Towns|Taxes|Buy grain|Coin|Men|Grain|Turns|Stores|Empty|Copper|Tin|Bronze)$/,
      /^[+\u2212]?[\d,]+( (coin|men|grain))?$/, /^ (coin|grain) $/, /^ of [\d,]+,  next turn$/, /^\d+ of \d+ free$/, /^None free$/, /^\d+ slots? free$/, /^\d+ can train now$/, /^None can train now$/, /^Ready in \d+ turns?$/, /^Training [\w ,;]+ turns?$/, /^Next that can train: \w+$/,
      /^\d+ grain, all (that fits|you can pay)$/, /^[\d,]+ coin, \d+ men$/, /^([A-Z][\w ]+, )?\d+( of \d+)? men$/, /^Nobody guards it\.$/, /^Your granaries are full\.$/, /^The grain runs out at the end of this turn\. \d+ men will leave\.$/, /^Buy the \d+ grain that is missing$/,
      // Buildings (#352): names, how many levels, and what the engine says of them.
      /^(Buildings|Barracks|Range|Stables|Market|Granary|Shipyard|Build|Stop)$/, /^\d+ can build now$/, /^ of \d+$/, /^\d+ coin$/, /^\d+ turns?$/, /^Level \d$/, /^(Barracks|Range|Stables|Market|Granary|Shipyard), level \d$/, /^Building [a-z]+, \d+ turns?$/, /^Level \d is ready in \d+ turns?\.$/,
      /^Room for \d+ more\. What you build stays\.$/, /^It goes no higher\.$/, /^[A-Z][\w ]+ (has no harbor|is a town, and only a capital builds higher)\.$/, /^Only a capital can train [A-Z][\w ,]+\.$/, /^It would train nobody more for you\.$/, /^ ?(Trains [A-Z][\w ,]+\.|Brings \d+ more coin a turn\.|Stores \d+ more grain\.|Builds 1 more squadron at a time in [A-Z][\w ,]+\.)$/, /^\w+ builds one thing at a time, and is at work on its [a-z]+\.$/,
      // Why an order is refused.
      /^([A-Z][\w ,]+: )?(It takes \d+ men, and the region has \d+\.|It costs \d+ coin, and you have \d+\.|It takes \d+ bronze, and \w+ can draw on \d+\.|It takes (a range|barracks|stables), and [\w ]+ has none\.|It takes (barracks|stables) of level 2, and [\w ]+ has (none|level 1)\.|Only a capital can train them\.|\w+ can train no more at a time\.)$/];
    const units = new Set<string>(Object.values(TYPES).map(t => t.label));
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) {
      const g = table(f, s => (f === 'southland' ? purse(s, f, 1000, 50) : s)), all = holdings(g.view, f), names = new Set<string>(['Aquilar', 'Tallas', 'Almadena', 'Morivik']);
      for (const x of all) { names.add(x.at.name); for (const u of x.at.garrison?.units ?? []) names.add(u.name); for (const l of [...x.city.coin, ...x.city.grain]) names.add(l.label); }
      for (const l of [...api.realm(g.state()).coin, ...api.realm(g.state()).grain]) names.add(l.label);
      const check = () => { for (const e of g.t().all()) { const own = e.kids.filter(k => typeof k === 'string').join('').trimEnd(); if (!own || names.has(own.trim()) || e.tag === 'th' || own.split(', ').every(x => units.has(x))) continue; expect(allowed.some(r => r.test(own) || r.test(`${own} `)), `${f}: "${own}"`).toBe(true); } };
      g.house.open(null); check();
      for (const x of all) { g.house.open(x.at.id); check(); }
      g.house.open(all[0]!.at.id);
      await g.press('train:skirm'); names.add(`${all[0]!.at.name} Skirmishers`); check();
      await g.press('building:erect:market'); check();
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
