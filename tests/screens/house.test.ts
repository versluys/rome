// The panels of a city and of the realm (#306), on the real engine: what they show, that an order reaches it and
// the page follows, refusals, and that nothing explains itself on the page.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { sortOffers } from '../../src/screens/city';
import { House } from '../../src/screens/house';
import { around, holdings, num, signed, sum } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import type { CampaignState, CampaignView, HouseOrder } from '../../src/shared/campaign';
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
  const game = { page: null as unknown as Page, answer: 'yes' as 'yes' | null, drawn: [] as string[] };
  const view = {
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s) },
    keep: (o: HouseOrder) => { const r = api.apply(s, o); if (!r.ok) return r.reason; given.push(o); s = r.state; return true; },
  } as unknown as CampaignView;
  const house = new House({
    view: () => view, show: (p, key) => { game.page = p; game.drawn.push('show'); keys.push(key); }, again: p => { game.page = p; game.drawn.push('again'); }, leave: () => { game.drawn.push('leave'); },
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
    expect(g.text().match(/A town trains only River Marines/g)).toHaveLength(1);
    expect(g.t().all('tr')).toHaveLength(2); // the head and the one it trains
    g.house.open(SMALL);
    expect(g.t().all('tr')).toEqual([]);
    expect(g.text().match(/too small to train anybody/g)).toHaveLength(1);
    expect(g.text()).not.toContain('In training');
  });

  it('keeps every row when all are refused for one reason, so that nothing moves under the finger', () => {
    const o = { coin: 1, men: 1, grain: 1, turns: 1 }, full = [{ ...o, t: 'heavy', ok: 'Full.' }, { ...o, t: 'archer', ok: 'Full.' }];
    expect(sortOffers(full)).toMatchObject({ rows: full, notes: ['Full.'] });
    expect(sortOffers([...full, { ...o, t: 'skirm', ok: true }]).notes).toEqual(['Heavy Infantry, Archers: Full.']);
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
      // Why an order is refused.
      /^([A-Z][\w ,]+: )?(It takes \d+ men, and the region has \d+\.|It costs \d+ coin, and you have \d+\.|It takes \d+ bronze, and \w+ can draw on \d+\.|Only a larger city trains them\.|A town trains only [\w ]+\.|\w+ (is too small to train anybody|can train no more at a time)\.)$/];
    for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) {
      const g = table(f, s => (f === 'southland' ? purse(s, f, 1000, 50) : s)), all = holdings(g.view, f), names = new Set<string>(['Aquilar', 'Tallas', 'Almadena', 'Morivik']);
      for (const x of all) { names.add(x.at.name); for (const u of x.at.garrison?.units ?? []) names.add(u.name); for (const l of [...x.city.coin, ...x.city.grain]) names.add(l.label); }
      for (const l of [...api.realm(g.state()).coin, ...api.realm(g.state()).grain]) names.add(l.label);
      const check = () => { for (const e of g.t().all()) { const own = e.kids.filter(k => typeof k === 'string').join('').trimEnd(); if (!own || names.has(own.trim()) || e.tag === 'th') continue; expect(allowed.some(r => r.test(own) || r.test(`${own} `)), `${f}: "${own}"`).toBe(true); } };
      g.house.open(null); check();
      for (const x of all) { g.house.open(x.at.id); check(); }
      g.house.open(all[0]!.at.id);
      await g.press('train:skirm'); names.add(`${all[0]!.at.name} Skirmishers`); check();
      await g.press('purse'); check();
    }
  });

  it('has an explanation behind every line of the accounts and every column', () => {
    const g = table('valley');
    g.house.open(SEAT);
    const tips = g.t().all().map(e => e.attrs['data-tip'] ?? '').join('\n');
    const c = api.city(g.state(), SEAT)!;
    for (const l of [...c.coin, ...c.grain]) expect(tips).toContain(l.tip);
    for (const t of ['Paid once', 'eats every turn', 'joins the garrison', 'the coin does not', 'guard the place']) expect(tips).toContain(t);
  });
});
