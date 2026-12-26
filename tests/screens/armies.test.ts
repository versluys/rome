// The window with all the player's armies (#341), on the real engine: what it says of each force, the way to the map and
// to a city and back, and that it stands when the map offers less.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { kinds } from '../../src/screens/armies';
import { House } from '../../src/screens/house';
import { pageNodes, type Page } from '../../src/screens/page';
import type { CampaignArmy, CampaignFleet, CampaignState, CampaignUnit, CampaignView, ForceView } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { realWorld } from '../campaign/world';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), SEAT = 'capital:gabriel', EMPTY = 'town:orleans';
interface Offers { readonly forces?: boolean; readonly show?: boolean }
function table(change: (s: CampaignState) => CampaignState = s => s, { forces = true, show = true }: Offers = {}, faction: FactionCode = 'valley') {
  const s = change(api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) }));
  let page = null as unknown as Page;
  const did: string[] = [], shown: Pick<ForceView, 'kind' | 'id' | 'hex'>[] = [], keys: (string | undefined)[] = [];
  const view = {
    state: () => s, books: { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s), ...(forces && { forces: () => api.forces!(s) }) }, keep: () => true,
    ...(show && { showForce: (f: ForceView) => { did.push('map'); shown.push(f); } }),
  } as unknown as CampaignView;
  const house = new House({ view: () => view, show: (p, key) => { page = p; did.push('show'); keys.push(key); }, again: p => { page = p; did.push('again'); }, leave: () => { did.push('leave'); }, ask: async () => null });
  // The nodes are kept until the page is drawn anew, as in the browser.
  let last: Page | null = null, root = null as unknown as FakeEl;
  const t = (): FakeEl => { if (last !== page) { last = page; root = whole(pageNodes(page, () => house.back())); } return root; };
  const key = (k: string) => t().all('button').find(b => b.attrs['data-k'] === k);
  const press = async (k: string) => { const b = key(k); if (!b) throw new Error(`no ${k}`); b.fire('click'); await settle(); };
  /** The card with this heading. */
  const card = (name: string): FakeEl => { const c = t().all('li').find(e => e.all('h3').some(x => x.textContent.startsWith(name))); if (!c) throw new Error(`no card ${name}`); return c; };
  const section = (k: string): FakeEl => t().all('section').find(e => e.all('h2').some(x => x.attrs['data-k'] === k))!;
  return { house, did, shown, keys, t, key, press, card, section, state: () => s, page: () => page };
}

const unit = (id: number, t: string, name: string, men: number): CampaignUnit => ({ id, t, name, men });
const army = (s: CampaignState, id: number, more: Partial<CampaignArmy>): CampaignArmy => ({ ...s.armies.find(a => a.faction === s.player)!, id, ...more });
const mine = (s: CampaignState, armies: readonly CampaignArmy[], fleets?: readonly CampaignFleet[]): CampaignState => ({ ...s, armies: [...s.armies.filter(a => a.faction !== s.player), ...armies], ...(fleets && { fleets }) });
/** One hurt army under a general that makes a stand, one under a captain that is marching, and one aboard a fleet. */
function late(s: CampaignState): CampaignState {
  const at = (id: string) => api.places(s).get(id)!.hex, full = s.armies[0]!.left, water = api.sea!.harbors(s).find(h => h.faction === s.player)!.hex;
  const hurt = army(s, 9001, { hex: at('capital:yuba'), left: 0, stand: true, units: [unit(9002, 'rr_legate', 'General Aurelio', 16), unit(9003, 'heavy', 'Legion I', 80), unit(9004, 'heavy', 'Legion II', 20), unit(9005, 'archer', 'Bowmen', 60)] });
  const walks = army(s, 9010, { hex: at('capital:tejon'), left: full / 2, goal: at('capital:fresno'), captain: 'Captain Valerio', units: [unit(9011, 'skirm', 'Javelins', 40)] });
  const sails = army(s, 9020, { captain: 'Captain Serrano', units: [unit(9021, 'rr_marine', 'Marines', 80)] });
  const fleet: CampaignFleet = { id: 9030, faction: s.player, name: 'Aquilar fleet', hex: water, left: full, ships: [{ id: 9031, t: 'span', name: 'Solano Span Galleys 1', hull: 100 }, { id: 9032, t: 'span', name: 'Solano Span Galleys 2', hull: 40 }], army: sails };
  const two = [unit(9040, 'rr_legate', 'General Cassor', 16), unit(9041, 'rr_legate', 'General Tavian', 16)];
  return { ...mine(s, [hurt, walks], [fleet]), nextId: 9100, garrisons: { ...s.garrisons, [SEAT]: [...two, ...s.garrisons![SEAT]!] } };
}

describe('the window with all his armies', () => {
  it('counts everybody at the top', () => {
    const g = table(late);
    g.house.armies();
    const men = api.forces!(g.state()).flatMap(f => f.units).reduce((n, u) => n + u.men, 0), top = g.t().kids[0] as FakeEl;
    expect(top.textContent).toContain(`${men.toLocaleString('en-US')} men under arms`);
    expect(g.key('to:generals')!.textContent).toMatch(/^3 generals1 in the field, 2 in a city/);
    expect(g.key('to:armies')!.textContent).toMatch(/^3 armies1 aboard ship/);
    expect(g.key('to:fleets')!.textContent).toMatch(/^1 fleet2 squadrons/);
    expect(g.key('to:garrisons')!.textContent).toMatch(/^14 garrisons16 empty/);
  });

  it('goes to a section from the top', async () => {
    const g = table(late);
    g.house.armies();
    await g.press('to:garrisons');
    expect(g.t().all('h2').filter(e => e.scrolledTo).map(e => e.textContent)).toEqual(['Garrisons']);
  });

  it('lists every general first, in the field or in a city, and shows him on the map', async () => {
    const g = table(late);
    g.house.armies();
    const tiles = () => g.t().all('button').filter(b => b.className === 'general').map(b => b.textContent);
    expect(tiles()).toEqual(['General AurelioAt YubaLeads 176 of 236Room for an elite', expect.stringMatching(/^General CassorAt Gabriel\d+ men insideRoom for an elite$/), expect.stringMatching(/^General TavianAt Gabriel/)]);
    await g.press('general:General Tavian');
    expect(g.did.slice(-2)).toEqual(['leave', 'map']); // the window closes first
    expect(g.shown).toEqual([{ kind: 'garrison', hex: api.places(g.state()).get(SEAT)!.hex }]);
  });

  it('says everything of an army: who, where, whither, its march, its stand, its men and the kinds', () => {
    const g = table(late);
    g.house.armies();
    const hurt = g.card('General Aurelio').textContent, walks = g.card('Captain Valerio').textContent, sails = g.card('Captain Serrano').textContent;
    for (const t of ['At Yuba', '176 of 236 men', 'Hurt', 'No march left', 'Stands to fight', '2 Heavy Infantry100 of 160', '1 Archers60 men']) expect(hurt).toContain(t);
    for (const t of ['At Tejon, marches to Fresno', '40 men', 'March left 50%', '1 Skirmishers']) expect(walks).toContain(t);
    expect(walks).not.toMatch(/Hurt|Stands/);
    expect(sails).toContain('Aboard the Aquilar fleet');
    expect(sails).not.toContain('March left');
  });

  it('unfolds the single units and folds them again', async () => {
    const g = table(late);
    g.house.armies();
    expect(g.card('General Aurelio').textContent).not.toContain('Legion II');
    await g.press('units:army:9001');
    expect(g.did).toEqual(['show', 'again']);
    expect(g.key('units:army:9001')!.attrs['aria-expanded']).toBe('true');
    expect(g.card('General Aurelio').textContent).toContain('Legion II20/80 Mauled');
    await g.press('units:army:9001');
    expect(g.card('General Aurelio').textContent).not.toContain('Legion II');
  });

  it('shows a fleet with its ships, their state and who is aboard', async () => {
    const g = table(late);
    g.house.armies();
    const text = g.card('Aquilar fleet').textContent;
    for (const t of ['Carries Captain Serrano, 80 men', 'Voyage left 100%', '2 Span Galleys', 'Hulls 70%, damaged']) expect(text).toContain(t);
    await g.press('units:fleet:9030');
    expect(g.card('Aquilar fleet').textContent).toContain('Solano Span Galleys 240% Wrecked');
    await g.press('map:fleet:9030');
    expect(g.shown).toEqual([{ kind: 'fleet', id: 9030, hex: g.state().fleets![0]!.hex }]);
  });

  it('says how many men a fleet with nobody aboard can take', () => {
    const g = table(s => { const x = late(s), { army: _, ...empty } = x.fleets![0]!; return { ...x, fleets: [empty] }; });
    g.house.armies();
    expect(g.card('Aquilar fleet').textContent).toContain('Nobody aboard, room for 400 men');
  });

  it('shows who is inside each place, a capital before its towns, and empty towns together', async () => {
    const g = table(s => { const n = late(s), { 'capital:joaquin': _, ...rest } = n.garrisons!; return { ...n, garrisons: { ...rest, 'town:sutter': [unit(9050, 'heavy', 'Sutter Foot', 80)] } }; });
    g.house.armies();
    const rows = g.section('garrisons').all('li').map(e => e.all('h3')[0]!.textContent);
    expect(rows[0]).toBe('JoaquinCapital'); // a capital that nobody guards
    expect(rows.slice(1, 3)).toEqual(['GabrielCapital', 'SutterTown of Gabriel']);
    expect(g.card('Joaquin').textContent).toContain('Nobody guards it');
    expect(g.card('Gabriel').textContent).toMatch(/General CassorGeneral Tavian\d+ men: Legate's Horse 2, Heavy Infantry 2, Archers 2/);
    expect(g.section('garrisons').textContent).toContain('15 towns with nobody inside');
    expect(rows.some(r => r.startsWith('Orleans'))).toBe(false);
    expect(g.section('garrisons').textContent).toContain('Orleans');
    await g.press('empty');
    await g.press(`empty:${EMPTY}`);
    await g.press(`map:garrison:${EMPTY}`);
    expect(g.shown).toEqual([{ kind: 'garrison', hex: api.places(g.state()).get(EMPTY)!.hex }]);
  });

  it('opens a city and comes back to the window as he left it', async () => {
    const g = table(late);
    g.house.armies();
    await g.press('units:army:9001');
    await g.press(`city:${SEAT}`);
    expect(g.page()).toMatchObject({ title: 'Gabriel', backLabel: 'Back to armies' });
    await g.press('after'); // on to another city: the way back is the same
    await g.press('back');
    expect(g.page()).toMatchObject({ title: 'Your armies', backLabel: 'Back to map' });
    expect(g.keys.at(-1)).toBe(`city:${SEAT}`);
    expect(g.key('units:army:9001')!.attrs['aria-expanded']).toBe('true');
    await g.press('back');
    expect(g.did.at(-1)).toBe('leave');
    g.house.open(SEAT); // from the map again
    expect(g.page().backLabel).toBe('Back to map');
    await g.press('back');
    expect(g.did.at(-1)).toBe('leave');
  });

  it('opens from the panel of the realm', async () => {
    const g = table();
    g.house.open(null);
    await g.press('armies');
    expect(g.page().title).toBe('Your armies');
  });

  it('says in plain words that there is nobody', () => {
    const g = table(s => ({ ...mine(s, []), garrisons: {} }));
    g.house.armies();
    const text = g.t().textContent;
    for (const t of ['Nobody under arms', 'You have no general.', 'You have no army in the field.', 'You have no fleet.', 'Nobody is inside any of your cities.']) expect(text).toContain(t);
    const lost = table(s => ({ ...mine(s, []), garrisons: {}, regions: Object.fromEntries(Object.keys(s.regions).map(r => [r, 'basin' as const])), towns: Object.fromEntries(Object.keys(s.towns).map(t => [t, 'basin' as const])) }));
    lost.house.armies();
    expect(lost.t().textContent).toContain('You hold no city and no town.');
  });

  it('stands when the map cannot show a force, or tells of none', async () => {
    const g = table(late, { show: false });
    g.house.armies();
    expect(g.t().all('button').filter(b => b.attrs['data-k']?.startsWith('map:'))).toEqual([]);
    await g.press('general:General Aurelio'); // goes to his army in the window instead
    expect(g.card('General Aurelio').scrolledTo).toBe(1);
    expect(g.did).toEqual(['show']);
    const none = table(s => s, { forces: false });
    none.house.open(null);
    expect(none.key('armies')).toBeUndefined();
    none.house.armies();
    expect(none.t().textContent).toContain('The map does not tell of your armies.');
  });

  it('explains in tooltips and not on the page', () => {
    const g = table(late);
    g.house.armies();
    const text = g.t().textContent, tips = g.t().all().map(e => e.attrs['data-tip'] ?? '').join('\n');
    for (const t of ['More than a tenth', 'does not run from', 'With a capital goes its region']) { expect(text).not.toContain(t); expect(tips).toContain(t); }
  });
});

it('groups by kind in the order of the list', () => {
  expect(kinds([{ t: 'a' }, { t: 'b' }, { t: 'a' }]).map(k => [k.t, k.of.length])).toEqual([['a', 2], ['b', 1]]);
});
