// The way through the panel to a new town (#316): the button, who stays, the confirm, and what cannot be pressed meanwhile.
// The real engine and map, and a page that only writes down what it is told.
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import { FOUND } from '../../campaign/rules';
import type { CampaignOrder, CampaignState } from '../../shared/campaign';
import { armyOf, mainOnly, put, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import { sideHtml, wordsHtml, type PanelState } from '../map/army/panel';
import { CampaignArmies } from './armies';

const page = vi.hoisted(() => ({ panel: null as unknown, rest: null as { text: string } | null }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class { boxes = []; addTag(): void {} dropTag(): void {} nameTag(): void {} setFlags(): void {} setTurn(): void {} setButton(): void {} setNext(): void {} update(): void {} show(s: unknown): void { page.panel = s; } topAt(): null { return null; } tagAt(): undefined { return undefined; } rest(at: { text: string } | null): void { page.rest = at; } } }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(): void {} setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(): void {} setVisible(): void {} update(): void {} hit(): null { return null; } } }));
vi.mock('./sea-report', () => ({ SeaReports: class { add(): void {} clear(): void {} update(): void {} } }));
vi.mock('./squall', () => ({ Squall: class { put(): void {} gone(): void {} } }));

const world = realWorld(), api = createCampaign(world), SITE = '-31,26';
const start = (coin = 1000): CampaignState => { const s = mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' })), t = put(s, armyOf(s, 'valley').id, { hex: SITE }); return { ...t, economy: { ...t.economy!, treasury: { ...t.economy!.treasury, valley: { coin, grain: 900 } } } }; };

function open(s0: CampaignState) {
  page.panel = null;
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = s0;
  const orders: CampaignOrder[] = [], camera = { apply: () => undefined, dist: 1500, tx: 0, tz: 0, minDist: 60, cam: { fov: 0.8 }, toScreen: (x: number, y: number, z: number) => ({ x: x * 4, y: -z * 4 - y * 4 }), project: () => false, groundAt: () => ({ x: 0, z: 0 }), panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 844, clientHeight: 390 }, touch: true, small: true,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal, onPlaces: () => undefined, flagAt: () => undefined,
  } as unknown as ArmiesInput, api, { state: () => s, march: () => { throw new Error('nobody was sent anywhere'); }, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: () => undefined, order: o => { orders.push(o as CampaignOrder); } });
  armies.qa.select(armyOf(s, 'valley').id);
  return { armies, orders, panel: () => page.panel as PanelState, labels: () => ((page.panel as PanelState).acts ?? []).map(a => a.label), act: (id: string) => armies.qa.act(id), give: async (o: CampaignOrder) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); s = r.state; await armies.play(r.events, s); } };
}

describe('founding a town from the panel', () => {
  const id = armyOf(start(), 'valley').id, ask = `found:${id}`;
  it('asks who stays, with the least of them picked, and gives the order only at the confirm', async () => {
    const m = open(start());
    expect(m.labels()).toContain('Found a town');
    m.act(ask);
    expect(m.labels()).toEqual(['Found Bodega', 'Cancel']); expect(m.panel().roster).not.toContain('General Aurelio<'); expect(m.panel().picked!.size).toBeGreaterThan(0);
    // Open on a phone whatever he had it at, with no other button beside these two.
    expect(sideHtml(m.panel(), true, true).match(/<button/g)).toHaveLength(2); expect(wordsHtml(m.panel())).toContain('for good');
    expect(m.orders).toEqual([]);
    m.act('settle');
    expect(m.orders).toMatchObject([{ kind: 'found', army: id }]);
    await m.give(m.orders[0]!);
    expect(m.panel().facts!.map(f => f.text)).toContain(`Bodega stands in ${FOUND.turns} turns`); expect(m.labels()).not.toContain('Found a town');
  });
  it('sends nobody away while he picks, and Cancel gives the army back', () => {
    const m = open(start());
    m.act(ask); m.armies.tap(100, 100, undefined, true); m.act('settle'); expect(m.orders).toHaveLength(1);
    m.act('unsettle');
    expect(m.panel().asks).toBeUndefined(); expect(m.panel().picked?.size ?? 0).toBe(0); expect(m.labels()).toContain('Found a town');
    m.act('settle'); expect(m.orders).toHaveLength(1); // there is nothing to confirm any more
  });
  it('says why not in the engine\'s words, with only a way back', () => {
    const m = open(start(10));
    m.act(ask);
    expect(m.panel().lines).toEqual([`A town costs ${FOUND.coin} coin, and you have 10.`]); expect(m.labels()).toEqual(['Cancel']);
    m.act('settle'); expect(m.orders).toEqual([]);
  });
});
