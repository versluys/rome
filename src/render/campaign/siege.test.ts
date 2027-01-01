// The way into a walled city (#373): the question he is asked, the camp, what is ready, what he leaves behind, and who lies before his own cities.
// The real engine and map, and a page that only writes down what it is told.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignOrder, CampaignState, SiegeEngine } from '../../shared/campaign';
import type { FactionCode, HexRecord } from '../../shared/hexmap';
import { neighbours } from '../../shared/march';
import { armyOf, mainOnly, put, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import type { PanelState } from '../map/army/panel';
import { CampaignArmies } from './armies';
import { setupOf } from './fight';
import { look, lookPlaces } from './seen';
import { armedWith, before, campsOf, gateWords, threats } from './siege';
import { SIEGE } from '../../campaign/rules';
import { STARVES } from './siege';

const page = vi.hoisted(() => ({ panel: null as unknown, rest: null as { text: string } | null }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class { boxes = []; addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {} show(s: unknown): void { page.panel = s; } topAt(): null { return null; } tagAt(): undefined { return undefined; } rest(at: { text: string } | null): void { page.rest = at; } } }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(): void {} setVisible(): void {} update(): void {} hit(): null { return null; } } }));
vi.mock('./sea-report', () => ({ SeaReports: class { add(): void {} clear(): void {} update(): void {} } }));
vi.mock('./squall', () => ({ Squall: class { put(): void {} gone(): void {} } }));

const world = realWorld(), api = createCampaign(world), SEAT = 'capital:payette', game = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }), fresh: CampaignState = { ...mainOnly(game), garrisons: game.garrisons };
const CITY = api.places(fresh).get(SEAT)!.hex, SPOT = neighbours(CITY).find(h => api.plan(put(fresh, armyOf(fresh, 'valley').id, { hex: h }), armyOf(fresh, 'valley').id, CITY)?.hexes.length === 2)!, id = armyOf(fresh, 'valley').id;
/** His army stands beside the walled seat of Tallas, at war with everybody, and theirs is far away. `camp`: what it has built. */
const start = (hex = SPOT, camp?: { builds: SiegeEngine; ready: number }): CampaignState => {
  const { relations: _, ...s } = put(fresh, id, { hex, ...(camp && { camp: { place: SEAT, ...camp } }) });
  return { ...s, armies: s.armies.filter(a => a.faction === 'valley') };
};
const at = (hex: string): HexRecord => ({ id: hex }) as HexRecord;
const cards = (p: PanelState): string[] => [...(p.roster ?? '').matchAll(/class="way (\w+)"(?: data-act="([^"]*)")?/g)].map(m => `${m[1]} ${m[2] ?? ''}`.trim());

/** Whose tents are under the finger. */
let camp: number | undefined;
function open(s0: CampaignState) {
  camp = undefined;
  page.panel = null;
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = s0;
  const orders: CampaignOrder[] = [], camera = { apply: () => undefined, dist: 1500, tx: 0, tz: 0, minDist: 60, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), project: () => false, groundAt: () => ({ x: 0, z: 0 }), panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 844, clientHeight: 390 }, touch: true, small: true,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal, onPlaces: () => undefined, flagAt: () => undefined, campAt: () => camp,
  } as unknown as ArmiesInput, api, { state: () => s, march: (army, to) => { orders.push({ kind: 'march', army, to }); }, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: () => undefined, order: o => { orders.push(o as CampaignOrder); } });
  armies.qa.select(armyOf(s, s.player).id);
  return { armies, orders, panel: () => page.panel as PanelState, labels: () => ((page.panel as PanelState).acts ?? []).map(a => a.label), act: (id: string) => armies.qa.act(id), give: async (o: CampaignOrder) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); s = r.state; await armies.play(r.events, s); } };
}

describe('the city that makes the throne his again (#427)', () => {
  const story = api.newGame({ seed: 3, faction: 'valley', heir: 'tavian', story: true }), gabriel = api.places(story).get('capital:gabriel')!, me = armyOf(story, 'tavian').id;
  const war = (hex: string): CampaignState => { const { relations: _, ...s } = put(story, me, { hex }); return s; }, beside = neighbours(gabriel.hex).find(h => api.plan(war(h), me, gabriel.hex)?.hexes.length === 2)!;
  const by = (yielded: CampaignState['yielded']): CampaignState => { const s = war(beside); return { ...s, armies: s.armies.filter(a => a.id === me), ...(yielded && { yielded }) }; };
  const said = (s: CampaignState) => open(s).panel().facts?.find(f => f.text === 'Claims the throne');
  it('is said in red before he marches on it, and only to whoever gave the throne up', () => {
    expect(said(by({ tavian: 'livara' }))).toMatchObject({ bad: true, tip: expect.stringContaining('That is war with Livara from the next turn on') as string });
    expect(said(by(undefined))).toBeUndefined(); expect(said(by({ livara: 'tavian' }))).toBeUndefined();
  });
});

describe('breaking into a walled city', () => {
  it('asks how at a tap on the city, sends nobody before he has picked, and Cancel gives the army back', () => {
    const m = open(start());
    m.armies.tap(-999, -999, at(CITY), true);
    expect(m.panel()).toMatchObject({ title: 'Break into Payette', asks: true });
    expect(cards(m.panel())).toEqual(['warm camp:ram', 'warm camp:roof', `warm go:${CITY}`]);
    expect(m.panel().facts!.map(f => f.text)).toContain('The gate is shut');
    for (const o of api.camps!(start(), id, SEAT)!) expect(m.panel().roster).toContain(o.does);
    m.armies.tap(-999, -999, at('0,0'), true);
    expect(m.orders).toEqual([]);
    m.act('unsiege');
    expect(m.panel().asks).toBeUndefined(); expect(m.labels()).toContain('Break into Payette');
  });
  it('gives the order to build, says how long, and then attacks with it', async () => {
    const m = open(start());
    m.act('siege'); m.act('camp:ram');
    expect(m.orders).toEqual([{ kind: 'camp', army: id, place: SEAT, builds: 'ram' }]);
    await m.give(m.orders[0]!);
    expect(m.panel().state!.text).toBe('Builds a ram, 1 turn'); expect(m.panel().state!.hot).toBeUndefined();
    m.act('siege');
    expect(cards(m.panel())[0]).toBe('busy');
    m.act('unsiege');
    await m.give({ kind: 'endTurn' }); m.armies.qa.select(id);
    expect(m.panel().state).toMatchObject({ text: 'The ram is ready', hot: true }); expect(m.labels()[0]).toBe('Attack with the ram');
    m.armies.tap(-999, -999, at(CITY), true);
    expect(cards(m.panel())[0]).toBe(`hot go:${CITY}`); expect(cards(m.panel())).toHaveLength(2); // no storm with axes any more
    m.act(`go:${CITY}`);
    expect(m.orders.at(-1)).toEqual({ kind: 'march', army: id, to: CITY });
  });
  it('picks the army that camps there at a tap on its tents, and with an army picked the tap is an order to it', () => {
    const m = open(start(SPOT, { builds: 'ram', ready: 1 })), away = at('0,0');
    m.armies.qa.select(null); m.armies.tap(-999, -999, away, true); expect(m.armies.qa.state().selected).toBeNull();
    camp = id; expect(m.armies.tap(-999, -999, away, true)).toBe(true); expect(m.armies.qa.state().selected).toBe(id);
    m.armies.tap(-999, -999, away, true); expect(m.armies.qa.state().selected).toBe(id); expect(m.panel().title).not.toBe('General Livara');
  });
  it('from farther off shows why nothing can be built yet, and marches up beside it', () => {
    const far = neighbours(SPOT).find(h => !neighbours(CITY).includes(h) && h !== CITY && api.plan(put(start(), id, { hex: h }), id, CITY)?.hexes.length === 3)!, m = open(start(far));
    m.armies.tap(-999, -999, at(CITY), true);
    expect(cards(m.panel()).slice(0, 2)).toEqual(['off', 'off']); expect(m.panel().roster).toContain('has to stand beside Payette');
    const up = m.panel().acts!.find(a => a.label === 'March up to it')!;
    expect(neighbours(CITY)).toContain(up.id.slice(3));
  });
  it('gives the engine\'s words when he is at peace with them', () => {
    const m = open({ ...start(), relations: {} });
    m.armies.tap(-999, -999, at(CITY), true);
    expect(cards(m.panel())).toEqual(['off', 'off', 'off']); expect(m.panel().roster).toContain('You are at peace with Tallas.');
  });
  it('says what hunger does to the city, as the rule has it', () => {
    expect(SIEGE.hunger).toBe(10); expect(STARVES).toContain('about one man in ten');
  });
  it('asks nothing at a city without a wall of stone, or with nobody in it', () => {
    const empty = open({ ...start(), garrisons: { ...start().garrisons, [SEAT]: [] } });
    empty.armies.tap(-999, -999, at(CITY), true);
    expect(empty.panel().asks).toBeUndefined();
    const s = start(), open_ = [...api.places(s).values()].find(p => p.kind === 'capital' && !p.walled && p.faction !== 'valley')!, m = open(s);
    m.armies.tap(-999, -999, at(open_.hex), true);
    expect(m.panel().asks).toBeUndefined();
  });
  it('warns that a march away leaves the ram behind', () => {
    const m = open(start(SPOT, { builds: 'ram', ready: 1 })), away = neighbours(SPOT).find(h => h !== CITY && api.plan(start(), id, h))!;
    m.armies.tap(-999, -999, at(away), true);
    expect(m.panel().facts).toContainEqual(expect.objectContaining({ text: 'Leaves the ram behind', bad: true }));
  });
});

describe('camps on the map', () => {
  /** Tallas looks on. */
  const seen = (hex: string, faction: FactionCode = 'basin'): CampaignState => ({ ...start(hex, { builds: 'ram', ready: 3 }), player: faction });
  it('shows his own with what it builds and how long, and those of others only as he sees them', () => {
    const own = start(SPOT, { builds: 'roof', ready: 2 });
    expect(campsOf(look(api, own))).toEqual([{ id, hex: SPOT, by: 'valley', place: SEAT, works: { builds: 'roof', turns: 1 } }]);
    const s = seen(SPOT), sight = api.sight(s).get(id)!, [c] = campsOf(look(api, s));
    expect(c).toMatchObject({ id, place: SEAT }); expect(!!c!.works).toBe(sight.detail === 'full');
    const hidden = seen('-20,22');
    expect(api.sight(hidden).has(id)).toBe(false); expect(campsOf(look(api, hidden))).toEqual([]);
  });
  it('warns him on the card of his city, and nobody on the card of another\'s', () => {
    const s = seen(SPOT), army = look(api, s), mine = lookPlaces(api, s).get(SEAT)!;
    expect(before(army, SEAT)).toHaveLength(1); expect(threats(army, mine)).toMatchObject([{ bad: true }]);
    expect(threats(army, { ...mine, mine: false })).toEqual([]);
  });
});

describe('a battle at a shut gate', () => {
  it('goes into the battle with what the attacker brings, and the card says so', () => {
    const r = api.apply(start(SPOT, { builds: 'ram', ready: 1 }), { kind: 'march', army: id, to: CITY });
    if (!r.ok) throw new Error(r.reason);
    const setup = setupOf(api, r.state, 'Payette', { menu: () => undefined, decided: () => undefined, leave: () => undefined } as never);
    expect(r.state.battle!.siege).toMatchObject({ ram: true });
    expect(setup.config().siege).toEqual(r.state.battle!.siege); expect(setup.campaign!.sides[0].stand).toContain('Brings a ram.'); expect(setup.campaign!.sides[1].stand).toContain('The gate is shut.');
  });
  it('says what they bring, from both sides of the wall', () => {
    expect(gateWords({ gate: 600, ram: true }, true).text).toBe('The gate is shut. You bring a ram.');
    expect(gateWords({ gate: 600, roof: true }, false).text).toBe('Your gate is shut. They bring a sappers’ roof.');
    expect(gateWords({ gate: 600 }, true).text).toBe('The gate is shut. You have only axes.');
    expect(armedWith({ gate: 600 })).toBe('Has only axes.');
  });
});
