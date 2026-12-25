// Caravans on the page (#257). The real engine and a made-up road, and a page that only writes down what it is told:
// what becomes of one is read from the engine's own sentences, others' caravans do not get out of the fog, and a tap on
// an army is a tap on that army also when a caravan stands beside it.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignState, CampaignWorld, CaravanView, Economy, TradeApi, TradeRoad } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { stepKey } from '../../shared/march';
import { armyOf, fed, mainOnly, put, row, small } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import type { PanelState } from '../map/army/panel';
import { hexCenter } from '../map/hexmath';
import { CampaignArmies } from './armies';
import { packsOf } from './caravans';
import { film } from './film';
import { look } from './seen';
import { byRoad, caravanWords, fateOf, loadWords, roadFacts, roadsAt, roadsOf, walked, type Fate } from './tin-road';

const page = vi.hoisted(() => ({ panel: null as unknown, said: [] as string[], drawn: [] as object[][], lines: [] as { state: string; at?: number }[] }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class {
  boxes = [];
  addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {}
  show(s: unknown): void { page.panel = s; page.said.push(JSON.stringify(s)); }
  topAt(): null { return null; }
  rest(at: { text: string } | null): void { if (at) page.said.push(at.text); }
} }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/armies', () => ({ armyMaker: async () => Object.assign(
  () => ({ hasMan: true, selected: false, setVisible: () => undefined, update: () => undefined, dispose: () => undefined }),
  { caravans: async () => ({ visible: true, draw: (t: { grow: number }[]) => { page.drawn.push(t.map(x => ({ ...x }))); } }), roads: async () => ({ show: (l: { state: string; at?: number }[]) => { page.lines = l; }, setZoom: () => undefined, setVisible: () => undefined }) }) }));

const END = 40, R = 9291;
/** As in tests/campaign/caravans.test.ts: a road from Almadena's tin at 0,0 to Tallas's copper at 40,0. */
const world = (): CampaignWorld => {
  const w = small({ hexes: [...row(END + 1), ...row(END + 1, 1), ...row(END + 1, 2), '0,30', '40,30'], seats: { southland: '0,0', basin: `${END},0`, valley: '0,30', cascadia: '40,30' } }) as unknown as Record<string, any>;
  w.movement.meta.supply = { land: 52 };
  w.roads.roads = [{ id: 'r', surface: 'dirt', hexes: row(END + 1) }];
  w.resources.ores = [{ id: 'sn', ore: 'tin', size: 'major', name: 'Tin Hill', hex: '0,0' }, { id: 'cu', ore: 'copper', size: 'major', name: 'Copper Hill', hex: `${END},0` }];
  for (const r of w.resources.regions) r.ores = r.id === 'r-southland' ? ['sn'] : r.id === 'r-basin' ? ['cu'] : [];
  w.grid.meta = { radiusM: R };
  for (const r of w.regions.regions) { const [q, k] = r.hex.split(',').map(Number); r.xy = hexCenter(q, k, R); }
  return w as unknown as CampaignWorld;
};
const w = world(), full = createCampaign(w), api = full as typeof full & { trade: TradeApi }, end = { kind: 'endTurn' } as const;
/** One caravan of 4 tin on the road at `k`, bound for Tallas. */
const scene = (player: FactionCode, k = 4, more: Partial<Economy> = {}): CampaignState => {
  const s = { ...mainOnly(api.newGame({ seed: 5, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) })), turn: 2, nextId: 9000, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } };
  return { ...fed(s), economy: { ...fed(s).economy!, caravans: [{ id: 700, from: 'southland', to: 'basin', load: { tin: 4 }, start: 'capital:r-southland', goal: 'capital:r-basin', hex: `${k},0`, way: row(END + 1).slice(k + 1), paid: 40 }], shut: { basin: ['southland'], southland: ['basin'] }, ...more } } as CampaignState;
};
const stand = (s: CampaignState, f: FactionCode, hex: string): CampaignState => put(s, armyOf(s, f).id, { hex });
const run = (s: CampaignState) => { const r = api.apply(s, end); if (!r.ok) throw new Error(r.reason); return r; };
const fates = (e: readonly CampaignEvent[]) => e.flatMap(x => (x.kind === 'caravan' ? [fateOf(x)] : []));

describe('what the news says became of a caravan', () => {
  const told = (s: CampaignState): (Fate | null)[] => fates(run(s).events);
  it('is read from the sentences the engine writes', () => {
    expect(told(scene('basin', 36))).toEqual(['arrives']);
    expect(told(scene('southland', 36))).toEqual(['arrives']);
    expect(told(stand(scene('basin', 10), 'valley', '16,1'))).toEqual(['taken']);
    expect(told(stand(scene('valley', 10), 'valley', '16,1'))).toEqual(['raided']);
  });
  it('also when one sets out, and when it turns back', () => {
    expect(told(scene('basin', 4, { caravans: [], shut: {}, stores: { 'capital:r-southland': { tin: 20 }, 'capital:r-basin': { copper: 30 } } } as Partial<Economy>))).toContain('sets out');
    const s = scene('basin', 10), lost = { ...s, regions: { ...s.regions, 'r-basin': 'valley' as const } };
    for (const f of fates(run(lost).events)) expect(f).toBe('turns back');
  });
  it('and other news is not of a caravan', () => { expect(fateOf({ kind: 'news', text: 'The city is taken by nobody.' } as never)).toBeNull(); });
  it('is a moment on the map only when one is taken', () => {
    const shots = (s: CampaignState) => { const r = run(s); return film(r.events, look(api, s), r.state, look(api, r.state), s).filter(x => x.do === 'seize').length; };
    expect(shots(stand(scene('basin', 10), 'valley', '16,1'))).toBe(1);
    expect(shots(scene('basin', 10))).toBe(0);
  });
});

describe('the way one has walked', () => {
  const own: CaravanView = { id: 1, from: 'southland', to: 'basin', hex: '2,0', mine: true, way: ['3,0', '4,0', '5,0'] };
  it('is the way it had, up to where it stands now', () => {
    expect(walked(own, '4,0')).toEqual(['2,0', '3,0', '4,0']);
    expect(walked(own, '2,0')).toEqual(['2,0']);
    expect(walked(own, '9,9')).toBeNull();
  });
  it('is for others the road, and only where he sees all of it', () => {
    const road = new Map(row(6).slice(1).map((h, i) => [stepKey(`${i},0`, h), 1]));
    expect(byRoad(road, '0,0', '3,0', () => true)).toEqual(['0,0', '1,0', '2,0', '3,0']);
    expect(byRoad(road, '0,0', '3,0', h => h !== '2,0')).toBeNull();
    expect(byRoad(road, '0,0', '0,3', () => true)).toBeNull();
  });
});

describe('the words', () => {
  const road = (o: Partial<TradeRoad>): TradeRoad => ({ id: 'a', name: 'the Mojave road', between: ['southland', 'basin'], hexes: ['0,0', '1,0'], turns: 2, price: 60, used: true, ...o });
  it('name the load, the way and the turns left', () => {
    const c: CaravanView = { id: 1, from: 'southland', to: 'basin', hex: '2,0', mine: true, load: { tin: 4 }, way: ['3,0'], turns: 1 };
    expect(caravanWords(c, 'Now at Vegas', 'Groom', [road({})], false)).toMatchObject({ name: 'Caravan of Almadena', facts: [{ text: '4 tin' }, { text: 'From Almadena to Groom' }, { text: '1 turn left' }, { text: 'Now at Vegas' }, { text: 'The Mojave road: in use' }], lines: [] });
    const { turns: _, ...snow } = c;
    expect(caravanWords(snow, 'Now at Vegas', 'Groom', [], false).facts!.map(f => f.text)).toContain('Waits for the snow');
  });
  it('do not say what is not known', () => {
    const facts = caravanWords({ id: 1, from: 'southland', to: 'basin', hex: '2,0', mine: false }, 'Now at Vegas', undefined, [], true).facts!.map(f => f.text);
    expect(facts).toEqual(['Load not in sight', 'From Almadena to Tallas', 'Now at Vegas']);
  });
  it('say why a road is cut', () => {
    expect(roadFacts([road({ used: false, cut: 'Aquilar holds Vegas.' }), road({ used: false, name: 'the Owens road' })])).toMatchObject({ facts: [{ text: 'The Owens road: open, not in use' }], lines: ['The Mojave road is cut. Aquilar holds Vegas.'] });
    expect(roadsAt([road({})], '1,0')).toHaveLength(1);
    expect(roadsOf([road({})], { from: 'basin', to: 'southland' })).toHaveLength(1);
    expect(roadsOf([road({})], { from: 'basin', to: 'valley' })).toHaveLength(0);
  });
  it('list a load of two metals, one on each animal', () => {
    expect(loadWords({ tin: 2, copper: 6 })).toBe('6 copper and 2 tin');
    expect(packsOf({ load: { tin: 2, copper: 6 } } as never)).toEqual(['copper', 'tin']);
    expect(packsOf({} as never)).toEqual(['hidden', 'hidden']);
  });
});

/** The map with a page that draws nothing. */
async function open(start: CampaignState, touch = false) {
  Object.assign(page, { panel: null, said: [], drawn: [], lines: [] });
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = start;
  const marches: string[] = [], told: CampaignEvent[] = [], screen = (x: number, y: number, z: number) => ({ x: x * 4 + 400, y: 400 - z * 4 - y * 2 });
  const camera = { apply: () => undefined, dist: 100, tx: 0, tz: 0, cam: { fov: 0.8 }, minDist: 50, tiltDeg: 60, toScreen: screen, project: (x: number, y: number, z: number, o: object) => { Object.assign(o, screen(x, y, z)); return true; }, groundAt: () => null, panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 9000, clientHeight: 900 }, touch, small: touch,
    grid: w.grid, network: { regions: w.regions, roads: w.roads, riverHexes: w.rivers }, terrain: w.terrain, movement: w.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal,
  } as unknown as ArmiesInput, api, { state: () => s, march: (_, to) => { marches.push(to); }, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: e => { told.push(e); }, order: () => undefined });
  await armies.load();
  const tick = async (n = 1): Promise<void> => { for (let i = 0; i < n; i++) { if (armies.update(0.05)) armies.pose(0.05); await new Promise(f => setImmediate(f)); } };
  await tick(3);
  const at = () => armies.qa.caravans().at, body = (id = 700): [number, number] => { const b = at().find(x => x.id === id)!.box; armies.boxes(); const c = at().find(x => x.id === id)!.box; void b; return [(c[0]! + c[2]!) / 2, (c[1]! + c[3]!) / 2]; };
  return { armies, marches, told, tick, at, body, panel: () => page.panel as PanelState | null, tap: (p: [number, number], hex: string) => armies.tap(...p, { id: hex } as never, touch),
    turn: async () => { const r = run(s); s = r.state; let over = false; void armies.play(r.events, r.state).then(() => { over = true; }); let n = 0; while (!over && n++ < 2000) await tick(); expect(over).toBe(true); return n * 0.05; } };
}

describe('caravans on the map', () => {
  it('one he paid for is there wherever it is, and another only where he sees it', async () => {
    expect((await open(scene('basin', 20))).at()).toMatchObject([{ id: 700, hex: '20,0' }]);
    const s = scene('valley', 20);
    expect((await open(s)).at()).toEqual([]);
    expect(page.said.join()).not.toMatch(/aravan/);
    expect((await open(stand(s, 'valley', '20,1'))).at()).toMatchObject([{ hex: '20,0' }]);
  });
  it('walks on when the turn ends, and he does not wait for it', async () => {
    const m = await open(scene('basin', 10));
    const [x] = m.at()[0]!.pos as [number, number], s = await m.turn();
    expect(s).toBeLessThan(1);
    expect(m.at()[0]).toMatchObject({ hex: '16,0', walking: true });
    await m.tick(20);
    const [half] = m.at()[0]!.pos as [number, number];
    expect(half).toBeGreaterThan(x!);
    await m.tick(200);
    expect(m.at()[0]).toMatchObject({ walking: false, grow: 1 });
    expect(m.at()[0]!.pos[0]).toBeGreaterThan(half!);
  });
  it('is gone from the map when it has come in, and when it is taken', async () => {
    const m = await open(scene('basin', 36));
    await m.turn(); await m.tick(200);
    expect(m.at()).toEqual([]);
    const n = await open(stand(scene('basin', 10), 'valley', '16,1')), s = await n.turn();
    expect(n.told.map(fateOf)).toContain('taken');
    expect(s).toBeGreaterThan(1); expect(s).toBeLessThan(6);
    expect(n.at()).toEqual([]);
  });
  it('Skip puts everything where it belongs at once', async () => {
    const m = await open(stand(scene('basin', 10), 'valley', '16,1')), going = m.turn();
    await m.tick(4); m.armies.skip();
    expect(await going).toBeLessThan(1.5);
    expect(m.at()).toEqual([]);
  });
  it('a tap opens its panel with its road on the map, and a second one closes both', async () => {
    const m = await open(scene('basin', 20));
    m.tap(m.body(), '20,0');
    expect(m.panel()).toMatchObject({ name: 'Caravan of Almadena', facts: expect.arrayContaining([expect.objectContaining({ text: '4 tin' })]) });
    await m.tick(2);
    expect(page.lines.map(l => l.state)).toContain('way');
    m.tap(m.body(), '20,0');
    expect(m.panel()).toBeNull(); expect(page.lines).toEqual([]);
    expect(m.armies.picked).toBe(false);
  });
  it('an army on the same hex wins the tap, and has a tab for the caravan', async () => {
    for (const touch of [false, true]) {
      const s = stand(scene('basin', 20), 'basin', '20,0'), m = await open(s, touch), id = armyOf(s, 'basin').id, pos = m.armies.qa.state().at.find(a => a.id === id)!.pos;
      m.tap([pos[0] * 4 + 400, 400 - pos[1] * 4 - 10], '20,0');
      expect(m.armies.qa.state().selected).toBe(id);
      expect(m.panel()!.tabs!.map(t => t.label)).toContain('Caravan, 4 tin');
      m.armies.panel.onTab('c:700');
      expect(m.armies.qa.caravans().selected).toBe(700);
      expect(m.panel()!.tabs).toHaveLength(2);
    }
  });
  it("another's caravan is a place to march to for the army he has picked", async () => {
    const s = stand(scene('valley', 20), 'valley', '18,0'), m = await open(s);
    m.armies.select(null); m.armies.qa.select(armyOf(s, 'valley').id);
    m.armies.hover(...m.body(), { id: '20,1' } as never);
    expect(m.panel()!.facts!.map(f => f.text).join()).toContain('Caravan of Almadena here');
    m.tap(m.body(), '20,1');
    expect(m.marches).toEqual(['20,0']);
  });
});
