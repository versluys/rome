// Caravans that go part of their way by sea (#316): the real map, the real engine, and a page that only writes down what it
// is told. At sea one is a ship, the ways by sea are shown with the roads, and what becomes of it is told in words.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignFleet, CampaignState, CaravanView, SeaApi, ShipView, TradeApi, TradeRoad } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { stepKey } from '../../shared/march';
import { mainOnly, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import type { PanelState } from '../map/army/panel';
import { CampaignArmies } from './armies';
import { film } from './film';
import { harborWords } from './sea';
import { look } from './seen';
import { bySea, caravanTip, caravanWords, fateWords, legsOf, roadFacts, seaMap, seaPlace } from './tin-road';

interface Drawn { grow: number; ashore?: number; sea: boolean; boat?: { x: number; z: number; grow: number; sink: number; way: number } }
const page = vi.hoisted(() => ({ panel: null as unknown, said: [] as string[], land: [] as object[], ships: [] as object[], lines: [] as { state: string; sea?: true }[], squalls: 0 }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class {
  boxes = [];
  addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {}
  show(s: unknown): void { page.panel = s; page.said.push(JSON.stringify(s)); }
  topAt(): null { return null; } tagAt(): undefined { return undefined; }
  rest(at: { text: string } | null): void { if (at) page.said.push(at.text); }
} }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(): void {} setVisible(): void {} update(): void {} hit(): null { return null; } } }));
vi.mock('./sea-report', () => ({ SeaReports: class { add(): void {} clear(): void {} update(): void {} } }));
vi.mock('./squall', () => ({ Squall: class { constructor() { page.squalls++; } put(): void {} gone(): void { page.squalls--; } } }));
vi.mock('../map/layers/armies', () => ({ armyMaker: async () => {
  const keep = (to: 'land' | 'ships') => async () => ({ visible: true, draw: (t: { boat?: object }[]) => { page[to] = t.map(x => ({ ...x, ...(x.boat && { boat: { ...x.boat } }) })); } });
  return Object.assign(() => ({ hasMan: true, selected: false, wear: 100, setVisible: () => undefined, update: () => undefined, dispose: () => undefined }), { caravans: keep('land'), traders: keep('ships'), roads: async () => ({ show: (l: typeof page.lines) => { page.lines = l; }, setZoom: () => undefined, setVisible: () => undefined }) });
} }));

const world = realWorld(), full = createCampaign(world), api = full as typeof full & { sea: SeaApi; trade: TradeApi }, end = { kind: 'endTurn' } as const, ID = 9100;
/** From Aquilar's copper to Almadena, or from Morivik's: all hexes, and the harbors where it goes aboard and ashore. */
let ways: Record<'valley' | 'cascadia', { hexes: string[]; load: number; land: number }>;
const start = (player: FactionCode): CampaignState => mainOnly(api.newGame({ seed: 3, faction: player, ...(player === 'valley' && { heir: 'livara' as const }) }));
beforeAll(() => {
  const all = api.sea.lanes!(start('southland')), way = (f: string) => { const l = all.find(x => x.id.includes(f))!, hexes = [...l.hexes].reverse(), [a, b] = l.ship!.map(h => hexes.indexOf(h)).sort((x, y) => x - y); return { hexes, load: a!, land: b! }; };
  ways = { valley: way('valley'), cascadia: way('cascadia') };
});
/** One load of 6 copper for Bernardino. `k`: how many hexes after its harbor, or before. */
const scene = (player: FactionCode, k: number, o: { from?: 'valley' | 'cascadia'; turn?: number; fleets?: (w: readonly string[]) => CampaignFleet[] } = {}): CampaignState => {
  const from = o.from ?? 'valley', { hexes, load, land } = ways[from], i = load + k, s = start(player), e = s.economy!;
  return { ...s, turn: o.turn ?? 2, nextId: 20000, fleets: o.fleets?.(hexes.slice(i)) ?? [], economy: { ...e, treasury: Object.fromEntries(Object.keys(e.treasury).map(f => [f, { coin: 9000, grain: 9000 }])) as typeof e.treasury,
    caravans: [{ id: ID, from, to: 'southland', load: { copper: 6 }, start: from === 'valley' ? 'capital:gabriel' : 'capital:rainier', goal: 'capital:bernardino', hex: hexes[i]!, way: hexes.slice(i + 1), paid: 60, ...(i <= load ? { ship: [hexes[load]!, hexes[land]!] } : i < land && { ship: [hexes[land]!] }) }] } } as CampaignState;
};
const fleet = (id: number, faction: FactionCode, hex: string, t: string): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 800, ships: [1, 2, 3].map(i => ({ id: id * 10 + i, t, name: `Ship ${i}`, hull: 100 })) });

async function open(from: CampaignState, touch = false) {
  Object.assign(page, { panel: null, said: [], land: [], ships: [], lines: [], squalls: 0 });
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = from;
  const told: CampaignEvent[] = [], orders: object[] = [], screen = (x: number, y: number, z: number) => ({ x: x * 4 + 4000, y: 4000 - z * 4 - y * 2 });
  const camera = { apply: () => undefined, dist: 100, tx: 0, tz: 0, cam: { fov: 0.8 }, minDist: 50, maxDist: 900, nearest: null, tiltDeg: 60, tiltAt: () => 1.1, toScreen: screen, project: (x: number, y: number, z: number, o: object) => { Object.assign(o, screen(x, y, z)); return true; }, groundAt: () => null, panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 9000, clientHeight: 9000, classList: { add: () => undefined, remove: () => undefined }, querySelector: () => null, getBoundingClientRect: () => ({ top: 0, left: 0 }) }, touch, small: touch,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal, water: { wet: () => true, rivers: world.rivers.navigable ?? [], ports: [] },
  } as unknown as ArmiesInput, api, { state: () => s, march: () => undefined, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: e => { told.push(e); }, order: o => { orders.push(o); } });
  await armies.load();
  const tick = async (n = 1, each?: () => void): Promise<void> => { for (let i = 0; i < n; i++) { if (armies.update(0.05)) armies.pose(0.05); each?.(); await new Promise(f => setImmediate(f)); } };
  await tick(3);
  const at = () => armies.qa.caravans().at.find(x => x.id === ID), body = (): [number, number] => { armies.boxes(); const b = at()!.box; return [(b[0]! + b[2]!) / 2, (b[1]! + b[3]!) / 2]; };
  return { armies, told, orders, tick, at, body, ship: () => (page.ships as Drawn[])[0], cart: () => (page.land as Drawn[])[0], panel: () => page.panel as PanelState | null, facts: () => ((page.panel as PanelState).facts ?? []).map(f => f.text),
    turn: async (each?: () => void) => { const r = api.apply(s, end); if (!r.ok) throw new Error(r.reason); s = r.state; let over = false; void armies.play(r.events, r.state).then(() => { over = true; }); let n = 0; while (!over && n++ < 2000) await tick(1, each); expect(over).toBe(true); return r; } };
}

describe('the pieces of a way', () => {
  const way = ['a', 'b', 'c', 'd', 'e'];
  it('are cut where it goes aboard and where it comes ashore', () => {
    expect(legsOf(way, ['b', 'd'])).toEqual([{ sea: false, hexes: ['a', 'b'] }, { sea: true, hexes: ['b', 'c', 'd'] }, { sea: false, hexes: ['d', 'e'] }]);
    expect(legsOf(way, ['a', 'e'])).toEqual([{ sea: true, hexes: way }]);
    expect(legsOf(way, ['d'], true)).toEqual([{ sea: true, hexes: ['a', 'b', 'c', 'd'] }, { sea: false, hexes: ['d', 'e'] }]);
    expect(legsOf(way, undefined)).toEqual([{ sea: false, hexes: way }]);
    // Only as far as the turn goes: to the harbor, and not yet out of it.
    expect(legsOf(['a', 'b'], ['b', 'd'])).toEqual([{ sea: false, hexes: ['a', 'b'] }]);
  });
  it("of somebody else's are the shortest he can have seen: by road, aboard only in a harbor, by water", () => {
    const row = (n: number, r: number): string[] => Array.from({ length: n }, (_, i) => `${i},${r}`), road = new Map([[stepKey('0,0', '1,0'), 1]]), sea = seaMap(new Set([...row(6, -1), '1,0']), [{ hexes: ['5,-1', '6,-1', '7,-1'] }], new Set(['1,0']));
    const legs = bySea(road, sea, '0,0', false, '7,-1', true, () => true)!;
    expect(legs.map(l => l.sea)).toEqual([false, true]);
    expect(legs[0]!.hexes).toEqual(['0,0', '1,0']); expect(legs[1]!.hexes[0]).toBe('1,0'); expect(legs[1]!.hexes.slice(-3)).toEqual(['5,-1', '6,-1', '7,-1']);
    expect(bySea(road, sea, '0,0', false, '7,-1', true, h => h !== '6,-1')).toBeNull();
    expect(bySea(road, seaMap(new Set(row(6, -1)), [], new Set()), '0,0', false, '5,-1', true, () => true)).toBeNull();
  });
});

describe('the words', () => {
  const c: CaravanView = { id: 1, from: 'valley', to: 'southland', hex: 'x', mine: true, load: { copper: 6 }, way: ['h'], ship: ['h'], turns: 2, afloat: true };
  const texts = (v: CaravanView): string[] => caravanWords(v, 'Now on the open sea', 'Bernardino', [], false, h => `Port ${h}`).facts!.map(f => f.text);
  it('name the ship, its load, for whom, and how long still', () => {
    expect(caravanWords(c, '', 'Bernardino', [], false).name).toBe('Trade ship of Aquilar');
    expect(texts(c)).toEqual(['6 copper', 'From Aquilar to Bernardino', '2 turns left', 'Lands at Port h', 'Now on the open sea']);
    expect(caravanTip(c, 'Bernardino')).toBe('Trade ship of Aquilar\n6 copper for Bernardino, 2 turns left');
  });
  it('say that it waits for spring, and the harbors it goes by', () => {
    const { afloat: _, ...land } = c, waits: CaravanView = { ...land, ship: ['g', 'h'], waits: true };
    expect(texts(waits)).toEqual(['6 copper', 'From Aquilar to Bernardino', 'Waits for spring', '2 turns left', 'By ship from Port g to Port h', 'Now on the open sea']);
    expect(caravanTip(waits, undefined)).toBe('Caravan of Aquilar\n6 copper for Almadena, waits for spring, 2 turns left');
  });
  it('do not say what is not known', () => {
    const v: CaravanView = { id: 1, from: 'valley', to: 'southland', hex: 'x', mine: false, afloat: true };
    expect(texts({ ...v })).toEqual(['Load not in sight', 'From Aquilar to Bernardino', 'Now on the open sea']);
    expect(caravanTip(v, undefined)).toBe('Trade ship of Aquilar\nMetal for Almadena');
  });
  it('say what became of it', () => {
    expect(fateWords(c, 'sunk')).toEqual({ title: 'Trade ship lost', text: 'With 6 copper aboard' });
    expect(fateWords(c, 'raided')).toEqual({ title: 'Trade ship taken', text: 'You take 6 copper' });
    expect(fateWords({ load: { tin: 4 } }, 'taken')).toEqual({ title: 'Caravan taken', text: '4 tin lost' });
  });
  it('say where on the water it is', () => { expect(['the open sea', 'the sea off the Carmel region', 'the Carmel region', 'San Pedro Bay harbor'].map(seaPlace)).toEqual(['Now on the open sea', 'Now on the sea off the Carmel region', 'Now on the water of the Carmel region', 'Now at San Pedro Bay harbor']); });
  it('tell of a way by sea that ships wait for spring', () => {
    const r: TradeRoad = { id: 'a:sea', name: 'the sea way to the Solano region', between: ['southland', 'valley'], hexes: ['a', 'b'], turns: 2, price: 39, used: true, ship: ['a', 'b'] };
    expect(roadFacts([r]).facts[0]).toMatchObject({ text: 'The sea way to the Solano region: in use', tip: expect.stringContaining('waits in harbor for spring') });
  });
});

describe('a trade ship on the map', () => {
  it('is a ship at sea and a caravan on land', async () => {
    const m = await open(scene('southland', 12));
    expect(m.at()).toMatchObject({ sea: true, grow: 1 });
    expect(m.ship()!.boat).toMatchObject({ grow: 1 }); expect(m.cart()!.ashore).toBe(0);
    const n = await open(scene('southland', -4));
    expect(n.at()).toMatchObject({ sea: false }); expect(n.cart()!.ashore ?? 1).toBe(1);
  });
  it('goes aboard at the harbor without a gap: one of the two is always there', async () => {
    const m = await open(scene('southland', -2, { from: 'cascadia' })), seen: { sea: boolean; all: number }[] = [];
    const watch = (): void => { const c = m.cart(); if (c && m.at()) seen.push({ sea: m.at()!.sea, all: (c.ashore ?? 1) + (c.boat?.grow ?? 0) }); };
    await m.turn(watch); await m.tick(200, watch);
    expect(seen[0]!.sea).toBe(false); expect(seen.some(x => x.sea)).toBe(true);
    expect(Math.min(...seen.map(x => x.all))).toBeGreaterThan(0.5);
    expect(m.at()).toMatchObject({ sea: true, walking: false });
    const [x, z] = m.at()!.pos, [cx, cz] = m.armies.ground.net.centre(m.at()!.hex);
    expect(Math.hypot(x! - cx, z! - cz)).toBeLessThan(10);
    expect(m.ship()!.boat!.way).toBe(0); // and it lies still again
  });
  it("another's is there only where he sees it", async () => {
    const s = scene('valley', 20, { from: 'cascadia' });
    expect(api.trade.caravans(s).has(ID)).toBe(false);
    expect((await open(s)).at()).toBeUndefined();
    expect(page.said.join()).not.toMatch(/rade ship/);
    const t = scene('valley', 20, { from: 'cascadia', fleets: w => [fleet(950, 'valley', w[2]!, 'span')] }), n = await open(t);
    expect(n.at()).toMatchObject({ sea: true });
  });
  it('a tap opens its panel, with the way by sea among the roads', async () => {
    const m = await open(scene('southland', 12));
    m.armies.tap(...m.body(), { id: m.at()!.hex } as never, false);
    expect(m.panel()!.name).toBe('Trade ship of Aquilar');
    expect(m.facts()).toEqual(expect.arrayContaining(['6 copper', 'The sea way between Angeles and Solano: in use']));
    await m.tick(2);
    expect(page.lines.some(l => l.sea && l.state === 'used')).toBe(true); expect(page.lines.some(l => l.sea && l.state === 'way')).toBe(true); expect(page.lines.some(l => !l.sea && l.state === 'open')).toBe(true);
    m.armies.tap(...m.body(), { id: m.at()!.hex } as never, false);
    expect(m.panel()).toBeNull(); expect(page.lines).toEqual([]);
  });
  it('says at the mouse what it is, with nothing picked', async () => {
    const m = await open(scene('southland', 12));
    expect(m.armies.hover(...m.body(), { id: m.at()!.hex } as never)).toBe(true);
    expect(page.said.at(-1)).toMatch(/^Trade ship of Aquilar\n6 copper for Bernardino, \d turns? left$/);
  });
  it('is where the fleet he has picked sails to when he presses on it', async () => {
    for (const touch of [false, true]) {
      const s = scene('valley', 100, { from: 'cascadia', fleets: w => [fleet(950, 'valley', w[4]!, 'span')] }), m = await open(s, touch), { hex } = m.at()!;
      m.armies.qa.fleet(950);
      m.armies.tap(...m.body(), { id: 'elsewhere' } as never, touch);
      expect(m.facts()).toContain('Trade ship of Morivik here');
      if (touch) { expect(m.orders).toEqual([]); m.armies.tap(...m.body(), { id: 'elsewhere' } as never, touch); }
      expect(m.orders).toEqual([{ kind: 'sail', fleet: 950, to: hex }]);
    }
  });
  it('that an enemy fleet takes is seen to be taken, and is gone', async () => {
    const m = await open(scene('southland', 20, { fleets: w => [fleet(950, 'cascadia', w[8]!, 'fin')] })); let taken = false;
    const r = await m.turn(() => { taken ||= !!m.at()?.taken; });
    expect(r.events.map(e => e.fate)).toContain('taken');
    expect(taken).toBe(true); expect(m.at()).toBeUndefined();
  });
  it('that a storm sinks goes down in it, with its place in the film', async () => {
    let s = scene('southland', 12, { turn: 4 });
    for (let k = 1; ; k++) { const r = api.apply(s = { ...s, rng: k * 7919 }, end); if (r.ok && r.events.some(e => e.fate === 'sunk')) { expect(film(r.events, look(api, s), r.state, look(api, r.state), s).filter(x => x.do === 'seize')).toHaveLength(1); break; } if (k > 2000) throw new Error('no storm sinks it'); }
    const m = await open(s); let sink = 0, clouds = 0;
    await m.turn(() => { sink = Math.max(sink, m.ship()?.boat?.sink ?? 0); clouds = Math.max(clouds, page.squalls); });
    expect(sink).toBeGreaterThan(0.9); expect(clouds).toBe(1); expect(page.squalls).toBe(0);
    expect(m.at()).toBeUndefined();
  });
  it('Skip puts it where it belongs at once', async () => {
    const m = await open(scene('southland', 20, { fleets: w => [fleet(950, 'cascadia', w[8]!, 'fin')] })), going = m.turn();
    await m.tick(4); m.armies.skip(); await going;
    expect(m.at()).toBeUndefined();
  });
  it('lies beside a fleet in the same hex, not in it', async () => {
    const m = await open(scene('southland', 12, { fleets: w => [fleet(950, 'southland', w[0]!, 'sunbeak')] })), [x, z] = m.at()!.pos as [number, number], f = m.armies.qa.ships().at[0]!.pos, box = m.at()!.box;
    expect(m.at()!.hex).toBe(m.armies.qa.ships().at[0]!.hex);
    expect(Math.hypot(x - f[0]!, z - f[1]!)).toBeGreaterThan((box[2]! - box[0]!) / 4); // the page has 4 px to a km
  });
});

describe('what a warship costs', () => {
  const words = (player: FactionCode, t: string) => { const s = start(player), h = [...api.sea.harbors(s)].find(x => x.offers?.length)!, o = api.sea.ships().find(x => x.t === t)!; return harborWords({ ...h, offers: [{ ...o, ok: true } as ShipView & { ok: true }] }, s, undefined).state; };
  it('names the bronze between the coin and the men, in all three places, and where it comes from', () => {
    const o = api.sea.ships().find(x => x.t === 'sunbeak')!, w = words('southland', 'sunbeak'), price = `${o.coin} coin, ${o.bronze} bronze, ${o.men} men, ${o.turns} turns`;
    expect(o.bronze).toBeGreaterThan(0);
    expect(w.roster).toContain(price); expect(w.facts!.map(f => f.text)).toContain(`Sunbeaks: ${price}`);
    expect(w.acts![0]!.tip).toContain(`${o.coin} coin, ${o.bronze} bronze and ${o.men} men`); expect(w.acts![0]!.tip).toContain('out of the stores here');
    expect(w.help).toContain('bronze from your stores');
  });
  it('says nothing of bronze for ships that take none', () => { expect(JSON.stringify(words('valley', 'span'))).not.toMatch(/bronze/); });
});
