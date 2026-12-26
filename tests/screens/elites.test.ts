// The elites on the panels (#359), on the real engine: the card in a city and what is missing, one for each general, the wreath
// wherever one of them stands, what the supply chain is for, and the horse archers once the engine offers them.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { typeOf } from '../../src/campaign/armies';
import { ELITES } from '../../src/campaign/rules';
import { TYPES } from '../../src/data/units';
import { loreOf, metalOf } from '../../src/screens/elites';
import { House } from '../../src/screens/house';
import { unitLabel } from '../../src/screens/household';
import { pageNodes, type Page } from '../../src/screens/page';
import type { Built, CampaignState, CampaignUnit, CampaignView, CityView, Goods, HouseOrder } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), READY = ['valley', 'southland', 'cascadia'] as const;
const SMITHY: Built = { barracks: 2, range: 1, stables: 2, forge: 2 }, FULL: Goods = { iron: 20, bronze: 30, arms: 30, armor: 30 };
interface Camp { readonly army?: readonly string[]; readonly inside?: readonly string[]; readonly goods?: Goods; readonly built?: Built; readonly coin?: number; readonly city?: (c: CityView) => CityView }
/** The army of a general in a capital of his, with these units in it and inside. "G" is a general. */
function table(faction: FactionCode, { army = ['G'], inside = [], goods = FULL, built = SMITHY, coin = 4000, city = c => c }: Camp = {}) {
  const s0 = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }), e = s0.economy!, places = [...api.places(s0).values()];
  const main = s0.armies.find(a => a.faction === faction && a.units.some(u => typeOf(u.t).cls === 'cap'))!, G = main.units.find(u => typeOf(u.t).cls === 'cap')!.t, seat = places.find(p => p.hex === main.hex && p.faction === faction)!;
  let id = s0.nextId;
  const unit = (t: string): CampaignUnit => ({ id: id++, t: t === 'G' ? G : t, name: t === 'G' ? `General ${['Theron', 'Sorrel', 'Vance', 'Marek'][id % 4]}` : `${typeOf(t).label} ${id}`, men: typeOf(t === 'G' ? G : t).men });
  const units = army.map(unit), stand = inside.map(unit);
  let s: CampaignState = { ...s0, nextId: id + 1, armies: s0.armies.filter(a => a.id !== main.id || units.length).map(a => (a.id === main.id ? { ...a, units, name: units[0]!.t === G ? `army of ${units[0]!.name}` : a.name } : a)), garrisons: { ...s0.garrisons, [seat.id]: stand },
    economy: { ...e, treasury: { ...e.treasury, [faction]: { coin, grain: 5000 } }, built: { ...e.built, [seat.id]: built }, stores: { ...e.stores, [seat.id]: goods } } };
  const given: HouseOrder[] = [], keys: (string | undefined)[] = [], game = { page: null as unknown as Page, left: 0 };
  const view = {
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => { const c = api.city(s, p); return c && city(c); }, places: () => api.places(s), forces: () => api.forces!(s), trade: { caravans: () => api.trade!.caravans(s), roads: () => api.trade!.roads(s), buying: () => api.trade!.buying(s), idle: () => api.trade!.idle(s), partners: () => api.trade!.partners(s), chain: () => api.trade!.chain!(s) } },
    keep: (o: HouseOrder) => { const r = api.apply(s, o); if (!r.ok) return r.reason; given.push(o); s = r.state; return true; },
  } as unknown as CampaignView;
  const house = new House({ view: () => view, show: (p, key) => { game.page = p; keys.push(key); }, again: p => { game.page = p; }, leave: () => { game.left++; }, ask: async () => 'yes' });
  const root = (): FakeEl => whole(pageNodes(game.page, () => undefined)), key = (k: string) => root().all('button').find(b => b.attrs['data-k'] === k);
  const press = async (k: string) => { const b = key(k); if (!b) throw new Error(`no ${k}`); if (b.disabled) throw new Error(`${k} is off`); b.fire('click'); await settle(); };
  const has = (cls: string): FakeEl[] => root().all().filter(e => (e.attrs.class ?? e.className).split(' ').includes(cls));
  return { seat, stand, units, game, house, given, keys, root, key, press, has, text: () => root().textContent, state: () => s, end: () => { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); s = r.state; } };
}
const offerOf = (g: ReturnType<typeof table>, f: FactionCode) => api.city(g.state(), g.seat.id)!.offers.find(o => o.t === ELITES[f])!;

describe('the elite in a city', () => {
  it('has a card apart from the table, with a picture, two sentences and all it takes, and trains with one press', async () => {
    for (const f of READY) {
      const g = table(f), t = ELITES[f], lore = loreOf(t)!;
      g.house.open(g.seat.id);
      const [card] = g.has('elite'), o = offerOf(g, f), says = card!.textContent;
      expect(o.ok).toBe(true);
      expect(g.has('train')[0]!.textContent).not.toContain(unitLabel(t));
      for (const x of [unitLabel(t), lore.is, lore.loses, lore.saying, `${o.coin} coin`, `${o.men} men`, `${o.grain} grain a turn`, `${o.turns} turns`, ...Object.entries(metalOf(t)).map(([g, n]) => `${n} ${g}`)]) expect(says).toContain(x);
      expect(g.has('portrait')).toHaveLength(1);
      await g.press(`train:${t}`);
      expect(g.given).toEqual([{ kind: 'recruit', place: g.seat.id, t }]);
      // In training it wears the wreath, and the card folds and tells why there is no second one.
      expect(g.has('laurel')).toHaveLength(1);
      expect(g.key('elite:open')!.attrs['aria-expanded']).toBe('false');
      expect(g.key('elite:way')!.textContent).toBe(`${g.seat.name} trains one elite unit at a time.`);
      await g.press('elite:way');
      expect(g.keys.at(-1)).toBe('training');
    }
  });
  it('knows every elite there is: a picture and a word for each', () => {
    for (const t of Object.values(TYPES)) expect(!!loreOf(t.key)).toBe('elite' in t);
  });
  it('shows the one thing that is missing, and leads to it', async () => {
    const dry = table('southland', { goods: { iron: 1 } }), way = async (g: ReturnType<typeof table>, why: RegExp): Promise<void> => { g.house.open(g.seat.id); expect(g.key('elite:way')!.textContent).toMatch(why); expect(g.key('elite:way')!.textContent).toBe(String(offerOf(g, g.state().player).ok)); await g.press('elite:way'); };
    await way(table('valley', { built: { ...SMITHY, forge: 1 } }), /^It takes a forge of level 2, and \w+ has level 1\.$/);
    const forge = table('valley', { built: { barracks: 2 } });
    await way(forge, /^It takes a forge of level 2, and \w+ has none\.$/);
    expect(forge.keys.at(-1)).toBe('building:forge');
    await way(dry, /^It takes \d+ arms, and \w+ can draw on none\.$/);
    expect(dry.game.page.title).toMatch(/^Arsenal/);
    dry.house.back();
    expect([dry.game.page.title, dry.keys.at(-1)]).toEqual([dry.seat.name, 'elite:way']);
    const poor = table('southland', { coin: 10 });
    await way(poor, /^It costs \d+ coin, and you have 10\.$/);
    expect(poor.game.page.cls).not.toContain('place');
    const waits = table('southland', { army: ['G', 'al_sealed'], inside: ['al_sealed'] });
    await way(waits, /still wait for a general\.$/);
    expect(waits.game.page).toMatchObject({ title: 'Your armies', backLabel: `Back to ${waits.seat.name}` });
  });
  it('unfolds and folds as he likes, and stays so in the next city', async () => {
    const g = table('cascadia', { built: { forge: 1 } });
    g.house.open(g.seat.id);
    expect(g.text()).not.toContain(loreOf('hc_mourned')!.saying);
    await g.press('elite:open');
    expect(g.text()).toContain(loreOf('hc_mourned')!.saying);
    await g.press('after');
    expect(g.text()).toContain(loreOf('hc_mourned')!.saying);
  });
  it('is one line in a town, which leads to the capital', async () => {
    const g = table('southland'), town = [...api.places(g.state()).values()].find(p => p.kind === 'town' && p.faction === 'southland' && g.state().regions[p.region] === 'southland')!, lord = [...api.places(g.state()).values()].find(p => p.kind === 'capital' && p.region === town.region)!;
    g.house.open(town.id);
    expect(g.has('elite')).toEqual([]);
    expect(g.key('elite')!.textContent).toBe(`${unitLabel('al_sealed')}Only a capital can train them.`);
    await g.press('elite');
    expect(g.game.page.title).toBe(lord.name);
  });
});

describe('one for each general', () => {
  it('tells who leads one and who has room, in his armies and in a city', async () => {
    const g = table('southland', { army: ['G', 'al_sealed', 'al_palm'], inside: ['G', 'al_palm'] });
    g.house.open(g.seat.id);
    expect(g.key('elite:generals')!.textContent).toBe('1 of 2 generals leads one');
    await g.press('elite:generals');
    const [leads, room] = [g.units[0]!.name, g.stand[0]!.name].map(n => g.key(`general:${n}`)!);
    expect(leads!.textContent).toMatch(/Sealed Men$/); expect(leads!.attrs['aria-label']).toContain('leads the Sealed Men');
    expect(room!.textContent).toMatch(/Room for an elite$/);
    g.house.back();
    expect(g.keys.at(-1)).toBe('elite:generals');
  });
  it('sends one that waits to the general at the gate with one press', async () => {
    const g = table('southland', { army: ['G', 'al_palm'], inside: ['al_sealed', 'al_palm'] });
    g.house.open(g.seat.id);
    expect(g.has('awaits')[0]!.textContent).toContain('The Sealed Men wait for a general.');
    expect(g.key('inside:fetch')!.textContent).toBe(`Send to ${g.units[0]!.name}`);
    await g.press('inside:fetch');
    expect(g.given).toEqual([{ kind: 'muster', place: g.seat.id, units: [g.stand[0]!.id] }]);
    expect(g.state().armies.find(a => a.faction === 'southland' && a.units.some(u => u.id === g.stand[0]!.id))!.units).toHaveLength(3);
    expect(g.game.left).toBe(1);
  });
  it('says under the button why one cannot go, and nothing on top, until he picks others', async () => {
    const g = table('southland', { army: ['G', 'al_sealed'], inside: ['al_sealed', 'al_palm'] });
    g.house.open(g.seat.id);
    expect(g.key('inside:fetch')).toBeUndefined();
    await g.press(`pick:${g.stand[0]!.id}`);
    expect(g.key('sendout')!.textContent).toBe('Send out 1 unit to a general');
    await g.press('sendout');
    expect(g.has('refused').map(e => e.textContent)).toEqual([`The Sealed Men follow only a general. Bring one with room for them to ${g.seat.name}.`]);
    expect(g.has('trouble')).toEqual([]);
    await g.press(`pick:${g.stand[1]!.id}`);
    expect(g.has('refused')).toEqual([]);
    await g.press('inside:generals');
    expect(g.game.page.title).toBe('Your armies');
  });
  it('marks an elite whose general is gone', () => {
    const g = table('southland', { army: ['al_sealed', 'al_palm'], inside: ['al_sealed'] });
    g.house.armies();
    expect(g.has('alone').map(e => e.textContent).sort()).toEqual(['No general leads the Sealed Men', 'The Sealed Men wait for a general']);
  });
});

describe('the wreath', () => {
  it('stands on every row and card with an elite in it, and on no other', async () => {
    const g = table('cascadia', { army: ['G', 'hc_mourned', 'warband'], inside: ['hc_mourned', 'warband'] });
    g.house.armies();
    expect(g.has('kind').filter(e => e.all().some(x => x.className.includes('laurel'))).map(e => e.textContent)).toEqual(['1 The Mourned54 men']);
    expect(g.has('post').filter(e => e.all().some(x => x.className.includes('laurel')))).toHaveLength(1);
    const army = g.state().armies.find(a => a.faction === 'cascadia' && a.units.some(u => u.id === g.units[0]!.id))!;
    await g.press(`units:army:${army.id}`);
    expect(g.has('singles')[0]!.all('li').map(li => li.all().some(x => x.className.includes('laurel')))).toEqual([false, true, false]);
    g.house.open(g.seat.id);
    expect(g.has('who').filter(b => /^pick:/.test(b.attrs['data-k'] ?? '')).map(b => b.all().some(x => x.className.includes('laurel')))).toEqual([true, false]);
  });
});

describe('what the supply chain is for', () => {
  it('names the elite, what it takes of what he has, and the city that comes closest', async () => {
    const g = table('southland', { goods: { iron: 20, arms: 30, armor: 2 } });
    g.house.arsenal();
    const [goal] = g.has('goal');
    expect(goal!.textContent).toContain('Sealed Men4 arms 30 in store8 armor 2 in store');
    expect(goal!.textContent).toContain(String(offerOf(g, 'southland').ok));
    expect(g.has('short')).toHaveLength(1);
    expect(g.key('aimed')!.textContent).toBe('Sealed Men4 arms and 8 armor');
    await g.press('goal:city');
    expect([g.game.page.title, g.keys.at(-1), g.game.page.backLabel]).toEqual([g.seat.name, 'elite', 'Back to arsenal']);
    g.house.back();
    expect(g.keys.at(-1)).toBe('goal:city');
    const done = table('southland');
    done.house.arsenal();
    expect(done.key('aimed')!.textContent).toBe(`Sealed MenReady in ${done.seat.name}`);
  });
  it('leads from the gap for an elite to the card of the elite, and not to arming', async () => {
    const g = table('cascadia', { goods: { arms: 3 }, army: ['G'], inside: [] });
    g.house.arsenal();
    const n = api.trade!.chain!(g.state()).gaps.findIndex(x => / make one unit of /.test(x.text));
    expect(n).toBeGreaterThanOrEqual(0);
    await g.press(`gap:${n + 1}`);
    expect(g.keys.at(-1)).toBe('elite');
  });
});

describe('the horse archers', () => {
  it('show nowhere while the engine does not offer them', () => {
    const g = table('basin');
    g.house.open(g.seat.id);
    expect(g.has('elite')).toEqual([]); expect(g.key('elite')).toBeUndefined();
    g.house.armies();
    expect(g.has('leads')).toEqual([]);
    g.house.arsenal();
    expect(g.has('goal')).toEqual([]); expect(g.key('aimed')).toBeUndefined();
  });
  it('appear everywhere once it does', () => {
    const t = ELITES.basin, c = typeOf(t).cost!, g = table('basin', { city: v => ({ ...v, offers: [...v.offers, { t, coin: c.coin, men: c.manpower, grain: c.grain, bronze: c.bronze, turns: 4, ok: true as const }] }) });
    g.house.open(g.seat.id);
    expect(g.has('elite')[0]!.textContent).toContain('8 bronze');
    g.house.armies();
    expect(g.has('leads').length).toBeGreaterThan(0);
    g.house.arsenal();
    expect(g.has('goal')[0]!.textContent).toContain(unitLabel(t));
  });
});
