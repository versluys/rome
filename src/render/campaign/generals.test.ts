// The generals inside cities (#341): the flags the map is told to fly, the words behind one, and the way from the window
// with all of his armies to one of them. The real engine and map, and a page that only writes down what it is told.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignFleet, CampaignState, ForceView } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { neighbours } from '../../shared/march';
import { armyOf, mainOnly, put, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import type { PanelState } from '../map/army/panel';
import type { PlaceMark } from '../map/layers/labels';
import { CampaignArmies } from './armies';
import { insideWords, lookPlaces } from './seen';

const page = vi.hoisted(() => ({ panel: null as unknown, rest: null as { text: string } | null }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class { boxes = []; addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {} show(s: unknown): void { page.panel = s; } topAt(): null { return null; } tagAt(): undefined { return undefined; } rest(at: { text: string } | null): void { page.rest = at; } } }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(): void {} setVisible(): void {} update(): void {} hit(): null { return null; } } }));
vi.mock('./sea-report', () => ({ SeaReports: class { add(): void {} clear(): void {} update(): void {} } }));
vi.mock('./squall', () => ({ Squall: class { put(): void {} gone(): void {} } }));

const world = realWorld(), api = createCampaign(world), seat = (f: FactionCode) => world.regions.regions.find(r => r.seat && r.faction === f)!;
const fresh = (): CampaignState => mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' }));
/** Generals inside a place, with a unit of foot. */
const inside = (s: CampaignState, id: string, f: FactionCode, ...names: string[]): CampaignState => {
  const general = armyOf(s, f).units[0]!, n = s.nextId;
  return { ...s, nextId: n + names.length + 1, garrisons: { ...s.garrisons, [id]: [...names.map((name, i) => ({ ...general, id: n + i, name })), { id: n + names.length, t: 'heavy', name: 'Guards', men: 80 }] } };
};
const home = seat('valley'), city = `capital:${home.id}`;

function open(start: CampaignState, water = false) {
  page.panel = null; page.rest = null;
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = start, marks: ReadonlyMap<string, PlaceMark> = new Map(), flag: string | undefined;
  const flown: (number | undefined)[] = [];
  const camera = { apply: () => undefined, dist: 1500, tx: 900, tz: 900, minDist: 60, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), project: () => false, groundAt: () => ({ x: camera.tx, z: camera.tz }), panBy: (x: number, z: number) => { camera.tx += x; camera.tz += z; } };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 1440, clientHeight: 900 }, touch: false, small: false,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal,
    onPlaces: (m: ReadonlyMap<string, PlaceMark>) => { marks = m; flown.push(m.get(city)?.generals); }, flagAt: () => flag && { hex: flag, box: [10, 20, 30, 40] }, ...(water && { water: { wet: () => true, rivers: [], ports: [] } }),
  } as unknown as ArmiesInput, api, { state: () => s, march: () => undefined, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: () => undefined, order: () => undefined });
  return { armies, camera, flown, stars: (id = city) => marks.get(id)?.generals, over: (hex?: string) => { flag = hex; return armies.hover(20, 30, undefined); }, panel: () => page.panel as PanelState | null,
    give: async (o: Parameters<typeof api.apply>[1]) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); s = r.state; await armies.play(r.events, s); } };
}

describe('the flags with a star', () => {
  it('are as many as there are generals inside, and none for one who stands in the city with his army', () => {
    const s = put(fresh(), armyOf(fresh(), 'valley').id, { hex: home.hex });
    expect(open(s).stars()).toBeUndefined();
    expect(open(inside(s, city, 'valley', 'General Aelia')).stars()).toBe(1);
    expect(open(inside(s, city, 'valley', 'General Aelia', 'General Brutia', 'General Celio', 'General Dario')).stars()).toBe(4);
  });
  it('follow him in and out, with the news of it', async () => {
    const s = put(fresh(), armyOf(fresh(), 'valley').id, { hex: home.hex }), a = armyOf(s, 'valley'), m = open(s), lead = a.units[0]!.id;
    await m.give({ kind: 'garrison', army: a.id, units: a.units.map(u => u.id) });
    expect(m.stars()).toBe(1);
    expect(m.flown.slice(0, 2)).toEqual([undefined, 1]);
    await m.give({ kind: 'endTurn' });
    await m.give({ kind: 'muster', place: city, units: [lead] });
    expect(m.stars()).toBeUndefined();
  });
  it('of another faction fly only where he can count who is inside', () => {
    const theirs = seat('southland'), id = `capital:${theirs.id}`, s = inside(fresh(), id, 'southland', 'General Bahram');
    expect(open(s).stars(id)).toBeUndefined();
    const near = put(put(s, armyOf(s, 'southland').id, { hex: '-5,19' }), armyOf(s, 'valley').id, { hex: neighbours(theirs.hex).find(h => world.regions.regions.some(r => r.hexes.includes(h)))! });
    expect(lookPlaces(api, near).get(id)!.inside).toBe('full');
    expect(open(near).stars(id)).toBe(1);
    // Every hex at some distance: as soon as he only guesses the size, the flag is not there.
    for (const r of world.regions.regions.filter(x => x.faction === 'southland')) { const t = put(s, armyOf(s, 'valley').id, { hex: r.hex }), sees = lookPlaces(api, t).get(id)!.inside; if (r.hex !== theirs.hex) expect(open(t).stars(id)).toBe(sees === 'full' ? 1 : undefined); }
  });
  it('say who is inside when the mouse is on one, and stop saying it when it has gone on', () => {
    const s = inside(fresh(), city, 'valley', 'General Aelia'), m = open(s);
    expect(m.over(home.hex)).toBe(true);
    expect(page.rest?.text).toBe('General Aelia is in the city.');
    m.over(); expect(page.rest).toBeNull();
    const two = lookPlaces(api, inside(s, 'town:sutter', 'valley', 'General Aelia', 'General Brutia', 'General Celio')).get('town:sutter')!;
    expect(insideWords(two)).toBe('General Aelia, General Brutia and General Celio are in the town.');
    expect(insideWords({ ...two, units: [] })).toBe('');
  });
  it('are pressed for the city, also with an army right beside', () => {
    const s = put(inside(fresh(), city, 'valley', 'General Aelia'), armyOf(fresh(), 'valley').id, { hex: home.hex }), m = open(s);
    m.over(home.hex);
    expect(m.armies.tap(20, 30, undefined, true)).toBe(true);
    expect(m.armies.qa.state()).toMatchObject({ place: city, selected: null });
  });
});

describe('one of his forces, shown on the map', () => {
  const base = inside(fresh(), city, 'valley', 'General Aelia'), port = [...api.sea!.harbors(base).values()].find(h => h.faction === 'valley')!;
  const crew = { ...armyOf(base, 'valley'), id: base.nextId + 100, units: [{ id: base.nextId + 101, t: 'heavy', name: 'Guards', men: 80 }] };
  const fleet = { id: base.nextId + 200, faction: 'valley', name: 'Aquilar fleet', hex: port.hex, left: 0, ships: [{ id: base.nextId + 201, t: 'span', name: 'Carquinez Span Galleys', hull: 100 }], army: crew } as unknown as CampaignFleet;
  const s: CampaignState = { ...base, nextId: base.nextId + 300, fleets: [fleet] }, all = api.forces!(s);
  const go = (f: ForceView) => {
    const m = open(s, true);
    m.armies.showForce({ kind: f.kind, ...(f.id !== undefined && { id: f.id }), hex: f.hex });
    for (let i = 0; i < 200; i++) m.armies.update(0.05);
    const at = m.armies.ground.net.centre(f.hex);
    expect(Math.hypot(m.camera.tx - at[0], m.camera.tz - at[1]), f.name).toBeLessThan(40);
    expect(m.camera.dist).toBeLessThan(400);
    return m;
  };
  it('is picked as by a tap: an army, a fleet, and a city with who is inside', () => {
    const army = all.find(f => f.kind === 'army' && !f.aboard)!;
    expect(go(army).armies.qa.state().selected).toBe(army.id);
    expect(go(all.find(f => f.kind === 'fleet')!).armies.qa.ships().selected).toBe(fleet.id);
    const m = go(all.find(f => f.place === city)!);
    expect(m.armies.qa.state().place).toBe(city);
    expect(m.panel()!.roster).toContain('General Aelia');
  });
  it('is the fleet for an army aboard one', () => { expect(go(all.find(f => f.aboard)!).armies.qa.ships().selected).toBe(fleet.id); });
  it('leaves the camera where it is when that is near enough, and does nothing for one that is gone', () => {
    const m = open(s, true), army = all.find(f => f.kind === 'army' && !f.aboard)!;
    m.camera.dist = 120;
    m.armies.showForce({ kind: 'army', id: army.id!, hex: army.hex });
    for (let i = 0; i < 100; i++) m.armies.update(0.05);
    expect(m.camera.dist).toBe(120);
    const was = [m.camera.tx, m.camera.tz];
    m.armies.showForce({ kind: 'army', id: 999999, hex: army.hex });
    expect([m.camera.tx, m.camera.tz]).toEqual(was); expect(m.armies.qa.state().selected).toBe(army.id);
  });
  it('waits until the armies have walked', async () => {
    const m = open(s, true), army = all.find(f => f.kind === 'army' && !f.aboard)!, to = neighbours(army.hex).find(h => api.plan(s, army.id!, h))!, going = m.give({ kind: 'march', army: army.id!, to });
    m.armies.showForce({ kind: 'garrison', hex: home.hex });
    for (let i = 0; i < 20; i++) { m.armies.update(0.05); await new Promise(f => setImmediate(f)); }
    await going;
    expect(m.armies.qa.state().place).toBe(city);
  });
});
