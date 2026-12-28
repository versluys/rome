// Fleets and harbors on the page (#316). The real map and the real engine, and a page that only writes down what it is
// told: an enemy fleet out of sight leaves no trace, one seen roughly gets no number, and every order is one press.
import { fleetCards, hurt, lookFleets, reportWords, seaAim, seaAimWords, wearOn, type OwnFleet } from './sea';
import { describe, expect, it, vi } from 'vitest';
import { createCampaign } from '../../campaign';
import type { CampaignEvent, CampaignFleet, CampaignState, SeaApi } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { neighbours } from '../../shared/march';
import { armyOf, mainOnly, put, realWorld } from '../../../tests/campaign/world';
import type { ArmiesInput } from '../map/army';
import { smallState, type PanelState } from '../map/army/panel';
import { CampaignArmies } from './armies';
import { film } from './film';
import { look } from './seen';

const page = vi.hoisted(() => ({ badge: null as { id: string; x: number; y: number } | null, said: [] as string[], tags: new Map<string, string>(), panel: null as unknown, flags: [] as { goal: boolean; storm?: string }[], lit: [] as string[], next: null as { label: string; waiting: boolean } | null, cards: [] as string[], marks: [] as { id: string; gate?: string }[], squalls: 0, fights: 0, strips: 0, times: [] as number[], drawn: new Map<string, boolean>() }));
vi.mock('../map/army/panel', async real => ({ ...await real<object>(), ArmyPanel: class {
  boxes = [];
  addTag(id: string): void { page.tags.set(id, ''); }
  dropTag(id: string): void { page.tags.delete(id); }
  nameTag(id: string, t: string): void { page.tags.set(id, t); page.said.push(t); }
  show(s: unknown): void { page.panel = s; page.said.push(JSON.stringify(s)); }
  setFlags(f: { goal: boolean; storm?: string }[]): void { page.flags = f; }
  topAt(): null { return null; } tagAt(): undefined { return undefined; }
  rest(at: { text: string } | null): void { if (at) page.said.push(at.text); }
  setTurn(): void {} setButton(): void {} setNext(n: { label: string; waiting: boolean } | null): void { page.next = n; } update(): void {}
} }));
vi.mock('../map/layers/march', () => ({ MarchLayer: class { setReach(h: Iterable<string> | null): void { page.lit = h ? [...h] : []; } setWay(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/held', () => ({ HeldLayer: class { show(): void {} setZoom(): void {} } }));
vi.mock('../map/layers/fog', () => ({ FogLayer: class { show(): void {} update(): boolean { return false; } setVisible(): void {} } }));
vi.mock('../map/layers/harbor-marks', () => ({ HarborMarks: class { boxes = []; set(m: { id: string }[]): void { page.marks = m; } setVisible(): void {} update(): void {} hit(x: number, y: number, touch: boolean) { const b = page.badge; return b && Math.hypot(b.x - x, b.y - y) < (touch ? 24 : 15) ? { id: b.id } : null; } } }));
vi.mock('./sea-report', () => ({ SeaReports: class { add(b: { hex: string }): void { page.cards.push(b.hex); } clear(): void { page.cards = []; } update(): void {} } }));
vi.mock('./squall', () => ({ Squall: class { constructor() { page.squalls++; } put(): void {} gone(): void { page.squalls--; } } }));

vi.mock('./sea-caption', () => ({ SeaCaption: class { constructor() { page.strips++; } set(): void {} gone(): void { page.strips--; } } }));
// The figures, without 3D: whether each is shown, and the battles that are drawn.
vi.mock('../map/layers/armies', () => ({ armyMaker: async () => Object.assign(
  (_: string, ship?: object) => { const id = `${ship ? 'ship' : 'army'}${page.drawn.size}`; return { hasMan: !ship, selected: false, wear: 100, warm: () => undefined, trim: () => undefined, setVisible: (on: boolean) => { page.drawn.set(id, on); }, update: () => undefined, dispose: () => { page.drawn.delete(id); } }; },
  { fight: async () => { page.fights++; return { hidden: new Set<number>(), wind: () => undefined, stand: () => ({ x: 0, z: 0, facing: 0, hull: 100, clock: 0 }), draw: (t: number) => { page.times.push(t); }, prepare: () => false, settle: () => undefined, leave: () => { page.fights--; return []; } }; } }) }));

const world = realWorld(), full = createCampaign(world), api = full as typeof full & { sea: SeaApi };
/** One army a side, plenty of men and coin, and the fleets of the scene. */
const scene = (turn: number, ...fleets: CampaignFleet[]): CampaignState => {
  const s = mainOnly(api.newGame({ seed: 3, faction: 'valley', heir: 'livara' })), e = s.economy!;
  return { ...s, turn, nextId: 9000, fleets, economy: { ...e, men: Object.fromEntries(Object.keys(e.men).map(r => [r, 3000])), treasury: Object.fromEntries(Object.keys(e.treasury).map(f => [f, { coin: 9000, grain: 9000 }])) as typeof e.treasury } };
};
const fleet = (id: number, faction: FactionCode, hex: string, t: string, n: number, more: Partial<CampaignFleet> = {}): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, ships: Array.from({ length: n }, (_, i) => ({ id: id * 10 + i, t, name: `Testport ${t} ${i}`, hull: 100 })), ...more });
/** Moraga's harbor in the Golden Gate, open sea outside it, and a coast in the north. */
const GATE = '-28,29', SEA = '-33,31', NORTH = '-39,-40', BEHIND = '-26,-26';

function open(start: CampaignState, o: { api?: object; touch?: boolean } = {}) {
  Object.assign(page, { said: [], panel: null, flags: [], lit: [], cards: [], marks: [], squalls: 0, fights: 0, strips: 0, times: [] }); page.tags.clear(); page.drawn.clear();
  vi.stubGlobal('window', { devicePixelRatio: 1 }); vi.stubGlobal('document', { hidden: false });
  let s = start;
  const orders: object[] = [], told: CampaignEvent[] = [], touch = !!o.touch;
  const camera = { apply: () => undefined, dist: 100, tx: 0, tz: 0, cam: { fov: 0.8 }, minDist: 50, maxDist: 900, nearest: null, tiltDeg: 60, tiltAt: () => 1.1, toScreen: (x: number, y: number, z: number) => ({ x: x * 40, y: -z * 40 - y * 4 }), groundAt: () => null, panBy: () => undefined };
  const armies = new CampaignArmies({
    ctx: { groundY: () => 0, toWorld: () => [0, 0], isSea: () => false }, camera, root: { clientWidth: 1440, clientHeight: 900, classList: { add: () => undefined, remove: () => undefined }, querySelector: () => null, getBoundingClientRect: () => ({ top: 0, left: 0 }) }, touch, small: touch,
    grid: world.grid, network: { regions: world.regions, roads: world.roads, riverHexes: world.rivers }, terrain: world.terrain, movement: world.movement,
    isLand: () => true, lakeAt: () => undefined, beside: (x: number, z: number) => [x, z], mark: () => undefined, onSeason: () => undefined, gone: new AbortController().signal,
    water: { wet: () => true, rivers: [], ports: [] },
  } as unknown as ArmiesInput, (o.api ?? api) as typeof full, { state: () => s, march: () => undefined, halt: () => undefined, city: () => undefined, endTurn: () => undefined, tell: e => { told.push(e); }, order: x => { orders.push(x); } });
  const at = (hex: string): [number, number] => { const [x, z] = armies.ground.net.centre(hex); return [x * 40, -z * 40]; };
  const play = async (events: readonly CampaignEvent[], after: CampaignState, each?: () => void): Promise<void> => {
    s = after;
    let over = false;
    void armies.play(events, after).then(() => { over = true; });
    for (let i = 0; i < 4000 && !over; i++) { each?.(); armies.update(0.05); await new Promise(f => setImmediate(f)); }
    expect(over).toBe(true);
  };
  return {
    armies, orders, told, play, panel: () => page.panel as PanelState | null, facts: () => ((page.panel as PanelState).facts ?? []).map(f => f.text), acts: () => ((page.panel as PanelState).acts ?? []).map(a => a.label),
    point: (hex: string) => armies.hover(...at(hex), { id: hex } as never), press: (hex: string) => armies.tap(...at(hex), { id: hex } as never, touch),
  };
}
const done = (s: CampaignState, o: Parameters<typeof full.apply>[1]) => { const r = api.apply(s, o); if (!r.ok) throw new Error(r.reason); return r; };
/** Fleet 900 sails at another. The battle is his, so it waits in the state and no event tells of it (#379). Then he has it settled. */
const attack = (s: CampaignState, to: string) => {
  const sailed = done(s, { kind: 'sail', fleet: 900, to });
  expect(sailed.state.seaBattle).toMatchObject({ attacker: 900, hex: to }); expect(sailed.events.some(e => e.kind === 'seaBattle')).toBe(false);
  const settled = done(sailed.state, { kind: 'seaBattle' });
  expect(settled.state.seaBattle).toBeUndefined();
  return { sailed, settled };
};

describe('a campaign without ships', () => {
  it('has nothing of ships on the page when the engine has none', () => {
    const { sea: _, ...land } = api, m = open(scene(1), { api: land });
    m.press(GATE);
    expect(page.marks).toEqual([]);
    expect(m.acts()).not.toContain('Harbor');
  });
  it('counts his armies as before', () => { open(scene(1)); expect(page.next).toMatchObject({ label: '1 army not moved', waiting: true }); });
});

describe('the fog over the water', () => {
  const near = '-33,28';
  it('a fleet out of sight leaves no trace', () => {
    const own = fleet(900, 'valley', GATE, 'span', 2), show = (s: CampaignState) => {
      const m = open(s), out: unknown[] = [];
      m.armies.qa.fleet(900);
      for (const hex of [NORTH, ...neighbours(NORTH)]) { m.point(hex); out.push(page.panel, [...page.lit], page.flags); }
      return JSON.stringify([out, [...page.tags], page.said, page.next]);
    };
    const s = scene(1, own, fleet(901, 'cascadia', NORTH, 'fin', 6));
    expect(api.sea.fleets(s).has(901)).toBe(false);
    expect(show(s)).toBe(show(scene(1, own)));
  });
  it('one seen roughly gets no number and no kind, wherever he looks', () => {
    const s = scene(1, fleet(900, 'valley', GATE, 'span', 2), fleet(901, 'cascadia', near, 'fin', 7));
    expect(api.sea.fleets(s).get(901)!.detail).toBe('rough');
    const m = open(s);
    expect(page.tags.get('f901')).toBe(`Fleet 901\n${api.sea.fleets(s).get(901)!.size}`);
    m.armies.qa.fleet(901);
    m.armies.qa.fleet(900); m.point(near);
    expect(m.panel()!.title).toBe('Attack the Fleet 901');
    expect(page.said.join()).not.toMatch(/7 squadrons|Fin Boats|Testport fin/);
  });
});

describe('a harbor', () => {
  it('is picked by a finger on its sign, though the man beside it is within reach, who is picked on himself; with him picked a tap is an order to him', () => {
    const s = scene(1), port = [...api.sea!.harbors(s).values()].find(h => h.id === 'san-francisco-bay')!, me = s.armies.find(a => a.faction === 'valley')!, m = open({ ...s, fleets: [], armies: [{ ...me, hex: port.hex }] }, { touch: true });
    const [x, z] = m.armies.ground.stand(port.hex), foot = [x * 40, -z * 40] as const, tap = (dx: number) => m.armies.tap(foot[0] + dx, foot[1] - 4, { id: port.hex } as never, true);
    page.badge = { id: port.id, x: foot[0] - 36, y: foot[1] - 4 };
    tap(-36); expect(m.armies.qa.state().selected).toBeNull(); expect(m.panel()!.name).toBe('San Francisco Bay harbor');
    tap(0); expect(m.armies.qa.state().selected).toBe(me.id);
    tap(-36); expect(m.armies.qa.state().selected).toBe(me.id);
    page.badge = null;
  });
  it('builds with one press, and says why not when it cannot', () => {
    const s = scene(1), m = open(s);
    m.armies.qa.harbor('san-francisco-bay');
    expect(m.panel()!.name).toBe('San Francisco Bay harbor');
    m.armies.panel.onAct('build:span');
    expect(m.orders).toEqual([{ kind: 'build', harbor: 'san-francisco-bay', t: 'span' }]);
    const poor = { ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, valley: { coin: 10, grain: 500 } } } }, p = open(poor);
    p.armies.qa.harbor('san-francisco-bay');
    expect(p.acts()).not.toContain('Build Span Galleys');
    expect(p.panel()!.lines.join()).toContain('it costs 540 coin, and you have 10');
  });
  it('marks both mouths with their names', () => { open(scene(1)); expect(page.marks.map(m => m.gate).filter(Boolean).sort()).toEqual(['Golden Gate', 'Mouth of the Columbia']); });
});

describe('sailing', () => {
  const s = scene(1, fleet(900, 'valley', GATE, 'span', 2));
  it('with a mouse one press sails, and with a finger the second', () => {
    const m = open(s); m.armies.qa.fleet(900); m.point(SEA);
    expect(m.facts()[0]).toMatch(/^Arrives this turn, \d/);
    m.press(SEA);
    expect(m.orders).toEqual([{ kind: 'sail', fleet: 900, to: SEA }]);
    const t = open(s, { touch: true }); t.armies.qa.fleet(900); t.press(SEA);
    expect(t.orders).toEqual([]);
    expect(t.panel()!.march).toBe('Sail');
    t.press(SEA);
    expect(t.orders).toHaveLength(1);
  });
  it('keeps the reach lit while he looks at a way', () => { const m = open(s); m.armies.qa.fleet(900); const lit = page.lit.length; expect(lit).toBeGreaterThan(100); m.point(SEA); expect(page.lit).toHaveLength(lit); });
  it('is refused at a mouth in the words of the engine', () => {
    const m = open(scene(1, fleet(900, 'valley', '-33,-24', 'span', 1))); m.armies.qa.fleet(900); m.point(BEHIND);
    expect(m.panel()).toMatchObject({ title: 'No way there', blocked: true, lines: ['Morivik holds the mouth of the Columbia, and lets nobody else through.'] });
    m.press(BEHIND);
    expect(m.orders).toEqual([]);
  });
  it('shows a flag for each turn of a far voyage, the storm of its winter turn, and Stop on the way', () => {
    const far = scene(3, fleet(900, 'valley', SEA, 'span', 1, { left: 2280 })), plan = api.sea.plan(far, 900, NORTH)!, m = open(far);
    m.armies.qa.fleet(900); m.point(NORTH);
    expect(plan.stops).toHaveLength(2);
    expect(page.flags.map(f => [f.goal, f.storm])).toEqual([[false, undefined], [true, `Storm ${plan.storms![1]}%`]]);
    expect(m.facts()).toContain(`Storm danger: ${plan.storms![1]}% on turn 2`);
    const under = open(done(far, { kind: 'sail', fleet: 900, to: NORTH }).state); under.armies.qa.fleet(900);
    expect(under.panel()!.stop).toBe(true);
  });
  it('joins a fleet of his that he holds or Shift-clicks', () => {
    const m = open(scene(1, fleet(900, 'valley', '-31,27', 'span', 2), fleet(901, 'valley', SEA, 'span', 1)));
    m.armies.qa.fleet(900);
    const u = m.armies.qa.ships().at.find(f => f.id === 901)!;
    m.armies.hold(u.pos[0] * 40, -u.pos[1] * 40, false);
    expect(m.orders).toEqual([{ kind: 'sail', fleet: 900, to: SEA }]);
  });
});

describe('aboard and ashore', () => {
  const s0 = scene(1, fleet(900, 'valley', GATE, 'span', 6)), me = armyOf(s0, 'valley'), s = put(s0, me.id, { hex: GATE });
  it('goes aboard with one press, and as many as find room when not all do', () => {
    const m = open(s); m.armies.qa.select(me.id);
    m.armies.panel.onAct(`embark:${me.id}:900`);
    expect(m.orders).toEqual([{ kind: 'embark', army: me.id, fleet: 900 }]);
    const tight = open({ ...s, fleets: [fleet(900, 'valley', GATE, 'span', 1)] }); tight.armies.qa.fleet(900);
    const some = tight.acts().find(a => /^Take \d+ men aboard$/.test(a));
    expect(some).toBeDefined();
    expect(tight.panel()!.lines.join()).toMatch(/find room/);
    tight.armies.panel.onAct(`embark:${me.id}:900`);
    const o = tight.orders[0] as { units: number[] }, went = me.units.filter(u => o.units.includes(u.id)).reduce((n, u) => n + u.men, 0);
    expect(went).toBeLessThanOrEqual(200); expect(some).toContain(String(went));
    done({ ...s, fleets: [fleet(900, 'valley', GATE, 'span', 1)] }, o as never);
  });
  it('sends the units he picked, and says when they are too many', () => {
    const m = open({ ...s, fleets: [fleet(900, 'valley', GATE, 'span', 1)] }), one = me.units[1]!; m.armies.qa.select(me.id);
    m.armies.panel.onUnit(one.id);
    m.armies.panel.onAct(`embark:${me.id}:900`);
    expect(m.orders).toEqual([{ kind: 'embark', army: me.id, fleet: 900, units: [one.id] }]);
    for (const u of me.units.slice(2)) m.armies.panel.onUnit(u.id);
    expect(m.acts().join()).not.toContain('aboard');
    expect(m.panel()!.lines.join()).toMatch(/room for 200 men/);
  });
  it('shows exactly the hexes where the engine lets it ashore, and lands with a press on one', () => {
    const on = done(s, { kind: 'embark', army: me.id, fleet: 900 }).state, m = open(on), can = [GATE, ...neighbours(GATE)].filter(to => api.apply(on, { kind: 'land', fleet: 900, to }).ok);
    m.armies.qa.fleet(900); m.armies.panel.onAct('ashore');
    expect([...page.lit].sort()).toEqual([...can].sort());
    m.point('-28,30'); m.press('-28,30');
    expect(m.orders).toEqual([{ kind: 'land', fleet: 900, to: '-28,30' }]);
  });
  it('calls a landing that is an attack by its name, with the odds, on a screen with a mouse and on a phone (#316)', () => {
    const HARBOR = '-16,49', TOWN = 'town:cuyler-harbor', on = done(s, { kind: 'embark', army: me.id, fleet: 900 }).state, men = me.units.reduce((n, u) => n + u.men, 0);
    const held: CampaignState = { ...on, fleets: on.fleets!.map(f => ({ ...f, hex: '-17,49', left: 2400, army: { ...f.army!, hex: '-17,49', left: 2400 } })), relations: { ...on.relations, 'southland|valley': { stance: 'war', since: 1 } }, towns: { ...on.towns, 'cuyler-harbor': 'southland' }, founded: { 'cuyler-harbor': { by: 'southland', ready: 1 } }, garrisons: { ...on.garrisons, [TOWN]: [{ id: 8999, t: 'heavy', name: 'Guard', men: 80 }] } };
    const m = open(held); m.armies.qa.fleet(900); m.point(HARBOR);
    expect(m.panel()).toMatchObject({ title: 'Storm Cuyler', help: 'Click to attack.' });
    expect(m.facts()).toEqual([`${men.toLocaleString('en-US')} men against 80`, 'Straight from the ships']);
    m.press(HARBOR);
    expect(m.orders).toEqual([{ kind: 'land', fleet: 900, to: HARBOR }]);
    const spent = open({ ...held, fleets: held.fleets!.map(f => ({ ...f, army: { ...f.army!, left: 0 } })) }); spent.armies.qa.fleet(900);
    expect(spent.panel()!.lines).toEqual(['Too little of the season is left to go ashore. They can do it next turn.']); // and not that the sea is no ground
    const phone = open(held, { touch: true }); phone.armies.qa.fleet(900); phone.armies.panel.onAct('ashore'); phone.press(HARBOR);
    expect(phone.panel()).toMatchObject({ title: 'Storm Cuyler', march: 'Attack' });
    expect(phone.orders).toEqual([]);
  });
  it('does not tell him that his own army comes into sight when it lands', async () => {
    const on = done(s, { kind: 'embark', army: me.id, fleet: 900 }).state, r = done(on, { kind: 'land', fleet: 900, to: '-28,30' }), m = open(on);
    await m.play(r.events, r.state);
    expect(m.told.map(e => e.text).join()).toContain('goes ashore');
    expect(m.told.filter(e => e.kind === 'spotted' && e.army === me.id)).toEqual([]);
    expect(m.armies.qa.state().figures).toHaveLength(r.state.armies.filter(a => api.sight(r.state).has(a.id)).length);
  });
});

describe('with one of his own picked, a press on the map is an order to it (Eric, Dec 25)', () => {
  const s0 = scene(1, fleet(900, 'valley', GATE, 'span', 6)), me = armyOf(s0, 'valley'), NEAR = '-26,31', two = { ...me, id: 8000, name: 'army', captain: 'Captain Two', hex: NEAR, units: me.units.slice(1, 3).map((u, i) => ({ ...u, id: 8100 + i })) };
  const s = done({ ...s0, armies: [...s0.armies.map(a => (a.id === me.id ? { ...a, hex: '-27,30' } : a)), two] }, { kind: 'tax', level: 'high' }).state, sel = (m: ReturnType<typeof open>) => m.armies.qa.state().selected;
  for (const touch of [true, false]) it(`${touch ? 'a finger: the first press shows it, the second' : 'a mouse: one press'} joins another army or goes aboard`, () => {
    const m = open(s, { touch }); m.armies.qa.select(me.id);
    m.press(NEAR);
    if (touch) { expect(m.panel()!.title).toMatch(/^Join /); expect(m.panel()!.march).toBe('Join'); expect(m.orders).toEqual([]); m.press(NEAR); }
    expect(m.orders).toEqual([{ kind: 'gather', into: 8000, armies: [me.id] }]);
    expect(sel(m)).toBe(me.id);
    m.orders.length = 0; m.press(GATE);
    if (touch) { expect(m.panel()!).toMatchObject({ title: 'Go aboard the Fleet 900', march: 'Go aboard' }); m.armies.panel.onMarch(); }
    expect(m.orders).toEqual([{ kind: 'embark', army: me.id, fleet: 900 }]);
    expect(sel(m)).toBe(me.id);
  });
  it('a fleet calls an army aboard', () => {
    const m = open(s, { touch: true }); m.armies.qa.fleet(900);
    m.press(NEAR);
    expect(m.panel()!.march).toBe('Take aboard');
    m.press(NEAR);
    expect(m.orders).toEqual([{ kind: 'embark', army: 8000, fleet: 900 }]);
  });
  it('is let go by Deselect only: not by a press on itself, its own ground, a city or the open sea', () => {
    const m = open(s, { touch: true }); m.armies.qa.select(me.id);
    for (const hex of ['-27,30', NEAR, SEA, '-24,30', '-27,30']) { m.press(hex); expect(sel(m)).toBe(me.id); expect(m.panel()!.held).toBe(true); }
    m.armies.panel.onClose();
    expect(sel(m)).toBeNull();
    m.press(NEAR);
    expect(sel(m)).toBe(8000);
  });
  it('a way that was looked at is not ordered by a press on something else', () => {
    const m = open(s, { touch: true }); m.armies.qa.select(me.id);
    m.press(NEAR); m.press(GATE); m.press(NEAR); m.press('-27,30');
    expect(m.orders).toEqual([]);
    expect(m.panel()!.title).toBeUndefined();
  });
});

describe('winter at sea', () => {
  const out = fleet(900, 'valley', '-31,27', 'span', 3);
  it('reminds him of a fleet that lies out, and not of one in harbor or in summer', () => {
    open(scene(4, out)); expect(page.next!.label).toBe('1 army not moved\n1 fleet in danger');
    open(scene(4, { ...out, hex: GATE })); expect(page.next!.label).toBe('1 army not moved');
    open(scene(2, out)); expect(page.next!.label).toBe('1 army not moved');
  });
  /** The first campaign of many in which the storm does what the scene needs. */
  const luck = (s: CampaignState, want: (after: CampaignState) => boolean) => { for (let k = 0; k < 600; k++) { const t = { ...s, rng: (s.rng + k * 7919) >>> 0 }, r = api.apply(t, { kind: 'sail', fleet: 900, to: '-38,10' }); if (r.ok && want(r.state)) return { s: t, r }; } throw new Error('no such luck'); };
  const frail = { ...out, ships: out.ships.map(x => ({ ...x, hull: 5 })) };

  it('sails first, then is lost: it goes down, its tag goes, and nothing of it is left', async () => {
    const { s, r } = luck(scene(4, frail), a => !a.fleets?.some(f => f.id === 900)), shots = film(r.events, [], r.state, look(api, r.state), s);
    expect(shots.map(x => x.do)).toEqual(['sail', 'tell', 'storm']);
    expect(shots[2]).toEqual({ do: 'storm', fleet: 900, sinks: true });
    const m = open(s); let most = 0;
    m.armies.qa.fleet(900);
    await m.play(r.events, r.state, () => { most = Math.max(most, page.squalls); });
    expect(most).toBe(1);
    expect([page.squalls, page.tags.has('f900'), m.armies.qa.ships().at]).toEqual([0, false, []]);
    expect(m.told.map(e => e.text).join()).toContain('is lost in a winter storm');
  });
  it('is shaken and sails on when it lives through it, and Skip ends that too', async () => {
    const { s, r } = luck(scene(4, out), a => a.fleets?.some(f => f.id === 900 && f.ships.some(x => x.hull < 100)) ?? false);
    expect(film(r.events, [], r.state, look(api, r.state), s).filter(x => x.do === 'storm')).toEqual([{ do: 'storm', fleet: 900 }]);
    const m = open(s);
    await m.play(r.events, r.state, () => m.armies.skip());
    expect(page.squalls).toBe(0);
    expect(m.armies.qa.ships().at).toMatchObject([{ id: 900, hex: '-38,10' }]);
  });
  it('does not take a fleet for lost that joined another after the storm', () => {
    const { s, r } = luck(scene(4, out, fleet(901, 'valley', '-38,10', 'span', 1)), a => !a.fleets?.some(f => f.id === 900) && a.fleets!.find(f => f.id === 901)!.ships.some(x => x.hull < 100));
    expect(JSON.stringify(film(r.events, [], r.state, look(api, r.state), s))).not.toContain('"sinks"');
  });
});

describe('an attack on a phone', () => {
  it('says on the small panel who is stronger and whether the enemy will fight', () => {
    const m = open(scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'southland', '-33,28', 'sunbeak', 3)), { touch: true });
    m.armies.qa.fleet(900); m.press('-33,28');
    const small = smallState(m.panel()!).facts!.map(f => f.text);
    expect(small[0]).toMatch(/^6 squadrons against /);
    expect(small[1]).toMatch(/^(Will fight|Will slip away|May fight or slip away)$/);
    expect(small).toHaveLength(2);
  });
  it('shows the odds before the button of an offer attacks, and with a mouse attacks at once', () => {
    const s = scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'southland', '-33,28', 'sunbeak', 3)), m = open(s, { touch: true });
    m.armies.qa.fleet(900);
    expect(m.acts()).toContain('Attack the Fleet 901');
    m.armies.panel.onAct('sail:901');
    expect(m.orders).toEqual([]);
    expect(m.armies.qa.ships().look).toBe('-33,28');
    expect(m.facts()[0]).toMatch(/^6 squadrons against /);
    m.armies.qa.go();
    expect(m.orders).toEqual([{ kind: 'sail', fleet: 900, to: '-33,28' }]);
    const d = open(s); d.armies.qa.fleet(900); d.armies.panel.onAct('sail:901');
    expect(d.orders).toHaveLength(1);
  });
});

describe('a sea battle', () => {
  it('waits when the ships that sail have played their path, and once it is settled puts a card where it was', async () => {
    const s = scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'southland', '-33,28', 'sunbeak', 3)), { sailed, settled: r } = attack(s, '-33,28'), hexes = new Set<string>(), m = open(s);
    const at = r.events.find(e => e.kind === 'seaBattle')!;
    await m.play(sailed.events, sailed.state, () => { hexes.add(m.armies.qa.ships().at.find(f => f.id === 900)?.hex ?? ''); });
    expect(page.cards).toEqual([]); expect(m.armies.qa.ships().at.map(f => f.id)).toEqual([900, 901]);
    await m.play(r.events, r.state);
    expect(page.cards).toEqual([at.sea!.hex]);
    expect(m.told).not.toContain(at); // the card says it, and once is enough
    expect(hexes.size).toBeGreaterThan(1);
  });
  it('a side without a ship left goes down', () => {
    // Of the same speed, so it cannot slip away.
    const wreck = { ships: [{ id: 1, t: 'span', name: 'x', hull: 1 }] }, s = scene(1, fleet(900, 'valley', '-31,29', 'span', 8), fleet(901, 'southland', '-33,28', 'span', 1, wreck)), r = attack(s, '-33,28').settled;
    expect(r.events.find(e => e.sea)?.sea?.sides[1]).toMatchObject({ fleet: 901, ships: 1, sunk: 1 });
    // Its film shows it go down. A report without a film, as in an older save, has the plain sinking after its card.
    const e = r.events.find(e => e.sea)!, bare = r.events.map(x => { if (!x.sea) return x; const { film: _, ...sea } = x.sea; return { ...x, sea }; });
    const shots = film(r.events, [], r.state, look(api, r.state), s), old = film(bare, [], r.state, look(api, r.state), s).filter(x => x.do !== 'sail');
    expect(shots).toContainEqual({ do: 'fight', event: e, gone: [901] });
    expect(shots.map(x => x.do).filter(x => x === 'fight' || x === 'tell' || x === 'sink')).toEqual(['fight', 'tell']);
    expect(old.map(x => x.do)).toEqual(['tell', 'sink']);
  });
});

describe('a battle at sea he has fought himself (#379)', () => {
  const start = scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'southland', '-33,28', 'sunbeak', 3)), s = attack(start, '-33,28').sailed.state, setup = api.sea.battle!(s)!;
  /** He loses his first squadron, one ship of the second is hurt, and of the enemy nobody is left. */
  const played = { winner: 0 as const, ships: setup.sides.map((side, i) => side.squadrons.flatMap((x, k) => Array.from({ length: x.ships }, () => ({ squadron: x.id, hull: i || !k ? 0 : k === 1 ? 40 : 100 })))) as never };
  it('has its report and no film: the enemy goes down where he lay, and his fleet is as the battle left it', async () => {
    const r = done(s, { kind: 'seaBattle', played }), e = r.events.find(x => x.sea)!, m = open(s); await m.armies.load();
    expect(e.sea).toMatchObject({ played: true, rounds: 0 }); expect(e.sea!.film).toBeUndefined();
    expect(film(r.events, [], r.state, look(api, r.state), s).map(x => x.do).slice(0, 2)).toEqual(['tell', 'sink']);
    let films = 0;
    await m.play(r.events, r.state, () => { films = Math.max(films, page.fights, page.strips); });
    expect(films).toBe(0); expect(page.cards).toEqual([e.sea!.hex]);
    expect(m.armies.qa.ships().at.map(f => f.id)).toEqual([900]);
    m.armies.qa.fleet(900);
    expect(m.panel()!.note).toBe('5 squadrons of Span Galleys, 1 wrecked'); expect(m.panel()!.roster).toContain('<b>40</b>%');
    expect(reportWords(e.sea!)).toMatchObject({ how: 'You fought it', sides: [{ ships: '1 of 6 squadrons lost' }, { ships: '3 of 3 squadrons lost' }] });
  });
  it('is a fight or a chase before he sails, and both say what is true of it', () => {
    const his = (x: CampaignState) => lookFleets(api.sea, x).find(f => f.mine) as OwnFleet, foe = (x: CampaignState) => lookFleets(api.sea, x).find(f => !f.mine)!;
    expect(foe(start).detail).toBe('full'); // or he could not tell
    expect(seaAim(api, start, his(start), foe(start), true)).toBe('fights');
    const quick = scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'cascadia', '-33,28', 'fin', 2)), w = seaAimWords(his(quick), foe(quick), seaAim(api, quick, his(quick), foe(quick), true));
    expect([w.title, w.facts[1]!.text]).toEqual(['Chase the Fleet 901', 'Will slip away']);
    for (const aim of ['fights', 'unsure'] as const) expect(JSON.stringify(seaAimWords(his(start), foe(start), aim))).toMatch(/fight (the battle|it) yourself or have it settled/);
  });
});

describe('the film of a battle (#319)', () => {
  const { sailed: { state: s }, settled: r } = attack(scene(1, fleet(900, 'valley', '-31,29', 'span', 6), fleet(901, 'southland', '-33,28', 'sunbeak', 3)), '-33,28');
  const show = async (each: (m: ReturnType<typeof open>) => void) => { const m = open(s); await m.armies.load(); await m.play(r.events, r.state, () => each(m)); for (let i = 0; i < 60; i++) m.armies.update(0.05); return m; }; // the ships go back to their places on the map after it
  it('runs to its end before the card comes, with the ships of the map out of the way, and leaves nothing behind', async () => {
    let early = 0, hidden = 0, most = 0;
    const m = await show(() => { if (page.fights) { most = Math.max(most, page.strips); if (page.cards.length) early++; if ([...page.drawn].filter(([id, on]) => id.startsWith('ship') && !on).length === 2) hidden++; } });
    expect([early, most, page.fights, page.strips]).toEqual([0, 1, 0, 0]);
    expect(hidden).toBeGreaterThan(50);
    expect(page.times[page.times.length - 1]).toBeGreaterThan(8);
    expect(page.cards).toHaveLength(1);
    expect([...page.drawn.values()].every(Boolean)).toBe(true);
    expect(m.armies.qa.ships().film).toBeNull();
  });
  it('is over at once with Skip, before it begins or in the middle, and then the card is there', async () => {
    for (const when of [() => true, () => page.times.length > 5]) {
      await show(m => { if (when()) m.armies.skip(); });
      expect(page.times.length).toBeLessThan(12);
      expect([page.fights, page.strips, page.cards.length]).toEqual([0, 0, 1]);
      expect([...page.drawn.values()].every(Boolean)).toBe(true);
    }
  });
  it('takes a fleet that helped and is lost down with the one it stood beside, and it does not come back', async () => {
    const { sailed: { state: both }, settled: won } = attack(scene(1, fleet(900, 'valley', '-31,29', 'span', 8), fleet(901, 'southland', '-33,28', 'sunbeak', 2), fleet(903, 'southland', '-33,28', 'sunbeak', 2)), '-33,28'), report = won.events.find(e => e.sea)!;
    expect(report.sea!.sides[1].fleets).toEqual([901, 903]);
    // The leading fleet lives, and the one beside it does not.
    const after = { ...won.state, fleets: [...won.state.fleets!.filter(f => f.id < 901), { ...both.fleets![1]!, hex: '-33,28' }] }, events = won.events.map(e => (e.sea ? { ...e, sea: { ...e.sea, sides: [e.sea.sides[0], { ...e.sea.sides[1], sunk: 2 }] as const } } : e));
    expect(film(events, [], after, look(api, after), both).find(x => x.do === 'fight')).toMatchObject({ gone: [903] });
    const m = open(both); await m.armies.load();
    const away: number[] = [], rest: number[][] = [];
    await m.play(events, after, () => { const on = [...page.drawn].filter(([id, x]) => id.startsWith('ship') && x).length; if (m.armies.qa.ships().film?.stage === 'fight') away.push(on); if (page.cards.length) rest.push(m.armies.qa.ships().at.map(x => x.id)); });
    expect(Math.max(...away)).toBe(0); // all three make room for the film
    for (const ids of rest) expect(ids).not.toContain(903);
  });
  it('counts the fleets of his own that helped, and none that comes through or fights again', () => {
    const his = scene(1, fleet(900, 'valley', '-33,28', 'span', 2), fleet(904, 'valley', '-33,28', 'span', 1), fleet(905, 'valley', '-33,28', 'span', 1), fleet(901, 'southland', '-31,29', 'sunbeak', 6)), e = r.events.find(e => e.sea)!;
    const hit = (sunk: number): CampaignEvent => ({ ...e, fleet: 901, sea: { ...e.sea!, winner: 0, sides: [{ ...e.sea!.sides[1], fleet: 901, sunk: 0 }, { ...e.sea!.sides[0], fleet: 900, fleets: [900, 904, 905], sunk }] } }), left = (...ids: number[]): CampaignState => ({ ...his, fleets: his.fleets!.filter(f => ids.includes(f.id)) });
    const gone = (events: CampaignEvent[], after: CampaignState): unknown[] => film(events, [], after, look(api, after), his).flatMap(x => (x.do === 'fight' ? [x.gone] : []));
    expect(gone([hit(2)], left(900, 901, 905))).toEqual([[904]]);
    expect(gone([hit(0)], left(900, 901, 905))).toEqual([[]]); // it has joined another fleet since: that is no loss
    expect(gone([hit(1), hit(3)], left(901))).toEqual([[], [900, 904, 905]]);
  });
  it('ends with the winner on the map again, his banner up, while the others are still away', async () => {
    const last: number[] = [];
    const m = await show(m => { if (m.armies.qa.ships().film?.stage === 'hold') last.push([...page.drawn].filter(([id, on]) => id.startsWith('ship') && on).length); });
    expect(last.length * 0.05).toBeGreaterThan(1); expect(last.length * 0.05).toBeLessThan(2.1);
    expect(new Set(last.slice(1))).toEqual(new Set([1]));
    expect(m.armies.film).toBe(0);
  });
  it('is not there for a report without one, and the card comes all the same', async () => {
    const m = open(s); await m.armies.load();
    await m.play(r.events.map(e => { if (!e.sea) return e; const { film: _, ...sea } = e.sea; return { ...e, sea }; }), r.state);
    expect([page.times.length, page.cards.length]).toEqual([0, 1]);
  });
});

describe('a hurt fleet on the map', () => {
  it('looks as whole as its squadrons are, and tells nothing of one he cannot make out', () => {
    const f = { id: 1, faction: 'valley', name: 'x', hex: SEA, size: '', detail: 'full', mine: false, carries: false } as const, ship = (t: string, hull: number) => ({ id: hull, t, name: '', hull });
    expect(wearOn({ ...f, ships: [ship('span', 100), ship('span', 40), ship('fin', 5)] })).toBe(70);
    expect(wearOn({ ...f, detail: 'rough' } as never)).toBe(100);
  });
});

describe('the short panel of a fleet', () => {
  const of = (...hulls: number[]) => hurt(hulls.map((hull, i) => ({ id: i, t: 'span', name: `S${i}`, hull })));
  it('tells how many squadrons are hurt, the worst kind only', () => {
    expect(of(100, 90)).toBe('');
    expect(of(100, 80, 51)).toBe(', 2 damaged');
    expect(of(13)).toBe(', 1 wrecked');
    expect(of(80, 50, 13)).toBe(', 2 wrecked');
  });
});

describe('splitting a fleet (#319)', () => {
  const own = fleet(900, 'valley', GATE, 'span', 3), s = scene(1, own);
  const cards = (m: ReturnType<typeof open>): string[] => [...m.panel()!.roster!.matchAll(/data-unit="(\d+)"/g)].map(x => x[1]!);
  it('is done with the cards and one button, by finger and by mouse, and he goes on with the new fleet', async () => {
    for (const touch of [false, true]) {
      const m = open(s, { touch }); m.armies.qa.fleet(900);
      expect(cards(m)).toEqual(['9000', '9001', '9002']);
      m.armies.qa.unit(9001); m.armies.qa.unit(9002);
      expect([...m.panel()!.picked!]).toEqual([9001, 9002]);
      expect(touch ? m.panel()!.note : m.facts()[0]).toBe('2 squadrons picked');
      expect(m.acts()).toEqual(['Split off', 'Pick all', 'Pick none']);
      m.armies.panel.onAct('detach');
      const order = { kind: 'detach', fleet: 900, ships: [9001, 9002] } as const;
      expect(m.orders).toEqual([order]);
      const r = done(s, order);
      await m.play(r.events, r.state);
      const made = r.state.fleets!.find(f => f.id !== 900)!;
      expect(m.armies.qa.ships().selected).toBe(made.id);
      expect(m.panel()!.name).toBe(made.name);
      expect(m.armies.qa.state().picks).toEqual([]);
    }
  });
  it('says why not when all are picked, or when those that stay cannot carry the army', () => {
    const m = open(s); m.armies.qa.fleet(900); m.armies.qa.act('all');
    expect(m.acts()).toEqual(['Pick none']);
    expect(m.panel()!.lines.join()).toMatch(/has to stay/);
    m.armies.back();
    expect(m.armies.qa.state().picks).toEqual([]);
    expect(m.armies.qa.ships().selected).toBe(900);
  });
  it('has nothing to pick in a fleet of one, or in a fleet that is not his', () => {
    const m = open(scene(1, fleet(900, 'valley', GATE, 'span', 1), fleet(901, 'southland', '-31,29', 'sunbeak', 3)));
    m.armies.qa.fleet(900); expect(cards(m)).toEqual([]);
    m.armies.qa.fleet(901); expect(m.panel()!.roster).toContain('Squadrons of'); expect(cards(m)).toEqual([]);
  });
  it('does not lose his cards when the mouse goes over the water', () => {
    const m = open(s); m.armies.qa.fleet(900); m.armies.qa.unit(9001); m.point(SEA);
    expect(m.panel()!.title).toBeUndefined();
    expect(m.acts()).toContain('Split off');
  });
});

describe('run for harbor (#319)', () => {
  const out = fleet(900, 'valley', '-31,27', 'span', 3), s = scene(4, out);
  /** The engine with a refuge that this test made up: the way to the Golden Gate, with a danger on it. */
  const with_ = (refuge: SeaApi['refuge']): object => ({ ...api, sea: { ...api.sea, refuge } });
  const gate = (storm: number): SeaApi['refuge'] => (x, id) => { const plan = api.sea.plan(x, id, GATE)!; return { to: GATE, name: 'San Francisco Bay', plan: { ...plan, storms: plan.stops.map(() => storm) } }; };
  it('shows where to and the danger on the way before he presses, and one press sends it, by finger too', () => {
    for (const touch of [false, true]) {
      const m = open(s, { api: with_(gate(7)), touch }); m.armies.qa.fleet(900);
      expect(m.facts()[0]).toMatch(/^Storm danger: \d+% if it stays at sea$/);
      expect(m.facts().slice(1, 3)).toEqual(['San Francisco Bay: this turn', 'Storm on the way: 7%']);
      expect(page.flags).toMatchObject([{ goal: true, storm: 'Storm 7%' }]);
      const small = smallState(m.panel()!);
      expect(small.facts!.map(f => f.text)).toHaveLength(3);
      expect(small.acts!.find(a => a.main)!.label).toBe('Run for harbor');
      m.armies.panel.onAct('refuge');
      expect(m.orders).toEqual([{ kind: 'sail', fleet: 900, to: GATE }]);
    }
  });
  it('is not there when it is safe, and is said plainly when there is no harbor', () => {
    const calm = open(scene(4, { ...out, hex: GATE }), { api: with_(gate(7)) }); calm.armies.qa.fleet(900);
    expect(calm.acts()).not.toContain('Run for harbor');
    const lost = open(s, { api: with_(() => null) }); lost.armies.qa.fleet(900);
    expect(lost.panel()!.lines).toContain('There is no safe harbor it can run to.');
    const old = open(s, { api: with_(undefined) }); old.armies.qa.fleet(900);
    expect(old.acts()).not.toContain('Run for harbor');
  });
  it('is looked for once for a fleet, however often the panel is drawn', () => {
    let asked = 0;
    const m = open(s, { api: { ...api, sea: { ...api.sea, refuge: (x: CampaignState, id: number) => { asked++; return api.sea.refuge!(x, id); } } } });
    m.armies.qa.fleet(900);
    for (let k = 0; k < 5; k++) { m.armies.qa.fleet(900); }
    expect(asked).toBe(1);
  });
  it('takes the refuge of the engine as it is', () => {
    const r = api.sea.refuge!(s, 900)!, m = open(s); m.armies.qa.fleet(900);
    expect(m.facts()[1]).toContain(r.name);
    m.armies.panel.onAct('refuge');
    expect(m.orders).toEqual([{ kind: 'sail', fleet: 900, to: r.to }]);
    expect(api.apply(s, { kind: 'sail', fleet: 900, to: r.to }).ok).toBe(true);
  });
  it('the button beside End turn goes to the fleet in danger first, and then to the armies', () => {
    const m = open(s, { api: with_(gate(7)) });
    m.armies.next();
    expect(m.armies.qa.ships().selected).toBe(900);
    expect(m.acts()).toContain('Run for harbor');
    m.armies.next();
    expect(m.armies.qa.ships().selected).toBeNull();
    expect(m.armies.qa.state().selected).not.toBeNull();
  });
});

describe('fleets of several kinds (Eric, Dec 27)', () => {
  const types = new Map(createCampaign(realWorld()).sea!.ships().map(t => [t.t, t])), cards = (...kinds: string[]): string =>
    fleetCards({ id: 1, name: 'Morivik fleet', faction: 'cascadia', hex: '0,0', mine: true, detail: 'full', ships: kinds.map((t, i) => ({ id: i, t, name: `Avalon ${types.get(t)!.label} 2`, hull: 100 })) } as never, types)!;
  it('name the kind on the card, and in a fleet of one kind the harbor', () => {
    const names = (html: string): string[] => [...html.matchAll(/class="nm">([^<]*)</g)].map(m => m[1]!);
    expect(names(cards('fin', 'fin'))).toEqual(['Avalon 2', 'Avalon 2']);
    expect(names(cards('sunbeak', 'fin'))).toEqual(['Sunbeaks', 'Fin Boats']);
  });
  it('say in the report how many squadrons were captured', () => {
    const side = (faction: FactionCode, more: object) => ({ fleet: 1, faction, name: `${faction} fleet`, ships: 4, sunk: 2, aboard: 0, drowned: 0, ...more });
    const w = reportWords({ winner: 0, sides: [side('valley', { sunk: 0, prizes: 2 }), side('cascadia', {})] } as never);
    expect(w.sides.map(x => x.prizes)).toEqual(['2 squadrons captured', '']); expect(w.how).toBe('');
  });
});
