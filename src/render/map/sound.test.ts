// Sound never tells what the player cannot see (#340). Real turns of the real campaign, with armies, fleets and
// caravans of everybody on their way, and a page that draws nothing: what the map lends to sound is only what he sees.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignFleet, CampaignState, SeaApi, TradeApi } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { neighbours } from '../../shared/march';
import { realWorld } from '../../../tests/campaign/world';
import { CampaignArmies } from '../campaign/armies';
import type { ArmiesInput } from './army';
import type { MapCamera } from './camera';
import { CODE } from './ground';
import type { MapFiles } from './index';
import { hexCenter } from './hexmath';
import { coverOf, landOf, mapView, nearest } from './sound';

vi.mock('./army/panel', async real => ({ ...await real<object>(), ArmyPanel: class { boxes = []; addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {} show(): void {} topAt(): null { return null; } tagAt(): undefined { return undefined; } rest(): void {} } }));
vi.mock('./layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('./layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('./layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('./layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(): void {} setVisible(): void {} update(): void {} hit(): null { return null; } } }));
vi.mock('../campaign/sea-report', () => ({ SeaReports: class { add(): void {} clear(): void {} update(): void {} } }));
vi.mock('../campaign/squall', () => ({ Squall: class { put(): void {} gone(): void {} } }));
vi.mock('../campaign/sea-caption', () => ({ SeaCaption: class { set(): void {} gone(): void {} } }));
vi.mock('./layers/armies', () => ({ armyMaker: async () => Object.assign(
  () => ({ hasMan: true, selected: false, wear: 100, warm: () => undefined, trim: () => undefined, setVisible: () => undefined, update: () => undefined, dispose: () => undefined }),
  { caravans: async () => ({ visible: true, draw: () => undefined }), roads: async () => ({ show: () => undefined, setZoom: () => undefined, setVisible: () => undefined }), fight: async () => ({ hidden: new Set<number>(), wind: () => undefined, stand: () => ({ x: 0, z: 0, facing: 0, hull: 100, clock: 0 }), draw: () => undefined, prepare: () => false, settle: () => undefined, leave: () => [] }) }) }));

const world = realWorld(), full = createCampaign(world), api = full as typeof full & { sea: SeaApi; trade: TradeApi };
const ground = { overview: { w: 4, h: 2, shade: new Uint8Array(8), cover: new Uint8Array([CODE.sea, CODE.pine, CODE.scrub, CODE.ice, CODE.shallow, CODE.mixed, CODE.grass, CODE.lake]) }, index: { originM: [-1000, 500] } };
const files = { ground, hf: { metresAt: () => 0, yAt: () => 0 }, movement: world.movement, networkGrid: { meta: { radiusM: 9291 }, hexes: [] }, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers, rivers: { rivers: [] } } } as unknown as MapFiles;

const near = (a: readonly number[], hex: string, R: number): boolean => { const [q, r] = hex.split(',').map(Number) as [number, number], c = hexCenter(q, r, R); return Math.hypot(a[0]! - c[0] / 1000, a[1]! - c[1] / 1000) < 30; };

/** Six seasons of a player's campaign, his army marching a hex in each: who was heard, who moved unseen, and who was heard and should not have been. */
async function turns(player: 'southland' | 'valley') {
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  const fleet = (id: number, faction: FactionCode, hex: string, goal: string): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, goal, ships: [{ id: id * 10, t: 'fin', name: `Test ${id}`, hull: 100 }] } as CampaignFleet);
  let s: CampaignState = api.newGame({ seed: 4, faction: player, ...(player === 'valley' && { heir: 'livara' as const }) });
  // His own fleet, and one far in the north that he does not see.
  s = { ...s, nextId: s.nextId + 9000, fleets: [fleet(s.nextId + 800, player, '-28,29', '-33,31'), fleet(s.nextId + 801, 'cascadia', '-39,-40', '-41,-36')] };
  const camera = { apply: () => undefined, dist: 100, tx: 0, tz: 0, cam: { fov: 0.8 }, minDist: 50, maxDist: 900, nearest: null, tiltDeg: 60, tiltAt: () => 1.1, toScreen: (x: number, _: number, z: number) => ({ x, y: -z }), project: (x: number, _: number, z: number, o: object) => { Object.assign(o, { x, y: -z }); return true; }, groundAt: () => null, panBy: () => undefined };
  const root = { clientWidth: 1440, clientHeight: 900, classList: { add: () => undefined, remove: () => undefined }, querySelector: (q: string) => (q === 'canvas' ? { clientWidth: 1440, clientHeight: 900 } : null), getBoundingClientRect: () => ({ top: 0, left: 0 }) };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root, touch: false, small: false,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, onSight: () => undefined, gone: new AbortController().signal, water: { wet: () => true, rivers: [], ports: [] },
  } as unknown as ArmiesInput, full, { state: () => s, march: () => undefined, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: () => undefined, order: () => undefined });
  await armies.load();
  const view = mapView(files, camera as unknown as MapCamera, { root: root as unknown as HTMLElement, state: () => s, places: () => api.places(s).values(), armies }), R = world.grid.meta.radiusM;
  const heard = { army: 0, fleet: 0, caravan: 0 }, unseen = { army: 0, fleet: 0, caravan: 0 }, wrong: string[] = [];
  let before: number[] = []; // he does not wait for a caravan: one that walks out of his sight may still be on its way when he gives the next order
  for (let n = 0; n < 12; n++) {
    const was = s, mine = s.armies.find(a => a.faction === player)!, to = neighbours(mine.hex).find(h => api.plan(s, mine.id, h));
    const order = s.battle ? api.settling!(s)!.order : n % 2 || !to ? { kind: 'endTurn' as const } : { kind: 'march' as const, army: mine.id, to };
    const r = api.apply(s, order); if (!r.ok) throw new Error(r.reason);
    s = r.state;
    // Every hex where he sees an army or a fleet, before, after, or by what he is told on the way. A caravan he sees
    // may have set out in this very turn from a city far behind, so of these it is which one, not where.
    const seen = { army: new Set<string>(), fleet: new Set<string>() };
    for (const t of [was, s]) {
      for (const a of t.armies) if (api.sight(t).has(a.id)) seen.army.add(a.hex);
      for (const f of t.fleets ?? []) if (api.sea.fleets(t).has(f.id)) seen.fleet.add(f.hex);
    }
    for (const e of r.events) for (const h of [...(e.path ?? []), ...(e.hex ? [e.hex] : [])]) for (const k of ['army', 'fleet'] as const) if (e[k] !== undefined) seen[k].add(h);
    for (const a of s.armies) { const b = was.armies.find(x => x.id === a.id); if (b && b.hex !== a.hex && !api.sight(was).has(a.id) && !api.sight(s).has(a.id)) unseen.army++; }
    for (const f of s.fleets ?? []) { const b = was.fleets?.find(x => x.id === f.id); if (b && b.hex !== f.hex && !api.sea.fleets(was).has(f.id) && !api.sea.fleets(s).has(f.id)) unseen.fleet++; }
    const known = new Set([...before, ...api.trade.caravans(was).keys(), ...api.trade.caravans(s).keys()]); for (const c of s.economy?.caravans ?? []) if (!known.has(c.id)) unseen.caravan++;
    let over = false; void armies.play(r.events, s).then(() => { over = true; });
    for (let k = 0, rest = 60; k < 6000 && rest; k++) {
      if (over) rest--;
      armies.update(0.05); await new Promise(f => setImmediate(f));
      for (const c of armies.qa.caravans().at) if (!known.has(c.id)) wrong.push(`turn ${was.turn}: caravan ${c.id}`);
      for (const m of view.moving()) { heard[m.kind]++; if (m.kind !== 'caravan' && k % 5 === 0 && ![...seen[m.kind]].some(h => near([m.x, m.z], h, R))) wrong.push(`turn ${was.turn}: ${m.kind} at ${m.x.toFixed(0)}, ${m.z.toFixed(0)}`); }
    }
    expect(over).toBe(true); before = [...api.trade.caravans(was).keys()];
  }
  return { heard, unseen, wrong };
}

describe('what the map lends to sound', () => {
  it('has nobody he cannot see, though many move unseen', async () => {
    // Almadena sends the tin and sees all of its caravans. Aquilar sees none of them.
    const heard = { army: 0, fleet: 0, caravan: 0 }, unseen = { army: 0, fleet: 0, caravan: 0 };
    for (const player of ['southland', 'valley'] as const) { const r = await turns(player); expect(r.wrong.slice(0, 5)).toEqual([]); for (const k of ['army', 'fleet', 'caravan'] as const) { heard[k] += r.heard[k]; unseen[k] += r.unseen[k]; } }
    for (const k of ['army', 'fleet', 'caravan'] as const) { expect(heard[k], `${k} heard`).toBeGreaterThan(0); expect(unseen[k], `${k} unseen`).toBeGreaterThan(0); }
    vi.unstubAllGlobals();
  }, 120_000);
  it('hears a caravan on the road, and none once it is a trade ship at sea', () => {
    const at = [{ pos: [1, 2], walking: true, grow: 1, sea: false }, { pos: [3, 4], walking: true, grow: 1, sea: true }], qa = { state: () => ({ at: [] }), ships: () => ({ at: [] }), caravans: () => ({ at }) };
    const view = mapView(files, {} as MapCamera, { root: { querySelector: () => ({}) } as unknown as HTMLElement, state: () => ({}) as CampaignState, places: () => [], armies: { walking: false, film: 0, qa } });
    expect([...view.moving()]).toEqual([{ kind: 'caravan', x: 1, z: 2 }]);
  });
  it('says what lies at a point, and beyond the picture it is sea in the west and land in the east', () => {
    const at = coverOf(files);
    expect([[-0.75, 0.25], [-0.25, 0.25], [0.25, 0.25], [0.75, 0.25], [-0.75, -0.25], [-0.25, -0.25], [0.25, -0.25], [-900, 0], [900, 0]].map(([x, z]) => at(x!, z!))).toEqual(['sea', 'forest', 'dry', 'snow', 'sea', 'forest', 'open', 'sea', 'open']);
  });
  it('finds the nearest of many points as a plain search does', () => {
    const pts = Array.from({ length: 400 }, (_, i) => [((i * 7919) % 900) - 450, ((i * 104729) % 800) - 400] as const), find = nearest(pts);
    for (let i = 0; i < 200; i++) { const x = ((i * 31) % 1000) - 500, z = ((i * 57) % 900) - 450, d = Math.min(...pts.map(p => Math.hypot(p[0] - x, p[1] - z))); expect(find(x, z)).toBeCloseTo(d <= 96 ? d : Infinity, 9); }
    expect(nearest([])(0, 0)).toBe(Infinity);
  });
});

describe('whose homeland is in view (#403)', () => {
  it('every capital stands in the land of its people, whoever holds it, and the open sea is nobody\'s', () => {
    const land = landOf(files); for (const r of world.regions.regions) expect(land(r.xy[0] / 1000, r.xy[1] / 1000)).toBe(r.faction);
    expect(new Set(world.regions.regions.map(r => r.faction)).size).toBe(4); expect(land(-3000, 0)).toBeNull();
  });
});
