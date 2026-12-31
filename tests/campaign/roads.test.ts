// Paved roads (#306): what it costs, who may, what is faster afterwards, what ends the work, and saves. On the real map, because the roads are there.
import type { SideId } from '../../src/shared/campaign';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { readLand } from '../../src/campaign/land';
import { trades } from '../../src/campaign/partners';
import { alongRoad, priceOfRoad } from '../../src/campaign/paving';
import { roadsFor } from '../../src/campaign/caravans';
import { PAVE, STEWARD_COIN, STEWARD_PAVES } from '../../src/campaign/rules';
import { FACTIONS, type CampaignState, type RoadView } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { findPath } from '../../src/shared/march';
import { fed, Game, put, realWorld, reload, warlike } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
warlike('never');
const ROAD = 'payette-portneuf', road = land.roads.find(r => r.id === ROAD)!, price = priceOfRoad(road);
const rich = (s: CampaignState, f: SideId, coin = 5000): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { ...s.economy!.treasury[f], coin } } } });
const start = (faction: FactionCode = 'basin'): Game => new Game(api, rich(api.newGame({ seed: 3, faction, peace: true, ...(faction === 'valley' && { heir: 'tavian' as const }) }), faction));
const viewOf = (g: Game, place = 'capital:payette', id = ROAD): RoadView => api.city(g.s, place)!.roads!.find(r => r.id === id)!;
const turns = (g: Game, n: number): Game => { for (let i = 0; i < n; i++) { g.s = fed(g.s); g.do({ kind: 'endTurn' }); if (g.s.battle) throw new Error('a battle nobody asked for'); } return g; };
const coinOf = (g: Game): number => g.s.economy!.treasury[g.s.player]!.coin;
STEWARD_PAVES.on = false;

describe('paving a road', () => {
  it('is priced by the mile, and the longer road takes longer', () => {
    for (const r of land.roads) expect(priceOfRoad(r)).toEqual({ coin: r.miles * PAVE.coin, turns: Math.max(PAVE.least, Math.ceil(r.miles / PAVE.miles)) });
    expect(price).toEqual({ coin: 831, turns: 3 });
  });

  it('takes the coin at once, and is done at the start of a turn, with one line of news', () => {
    const g = start(), had = coinOf(g);
    expect(api.paved!(g.s).size).toBe(0);
    expect(viewOf(g)).toMatchObject({ to: 'Portneuf', miles: road.miles, paved: false, next: { ...price, ok: true } });
    g.do({ kind: 'pave', road: ROAD });
    expect(coinOf(g)).toBe(had - price.coin);
    expect(viewOf(g)).toMatchObject({ paved: false, turnsLeft: price.turns, next: null });
    expect(viewOf(g, 'capital:portneuf')).toMatchObject({ to: 'Payette', turnsLeft: price.turns });
    expect(g.no({ kind: 'pave', road: ROAD })).toBe('It is being paved now.');
    turns(g, price.turns - 1);
    expect(api.paved!(g.s).size).toBe(0);
    turns(g, 1);
    expect([...api.paved!(g.s)]).toEqual([ROAD]);
    expect(g.events.filter(e => e.kind === 'road').map(e => e.text)).toEqual(['The road from Payette to Portneuf is paved.']);
    const done = viewOf(g);
    expect(done).toMatchObject({ paved: true, next: null });
    expect(done).not.toHaveProperty('turnsLeft');
    expect(g.no({ kind: 'pave', road: ROAD })).toBe('The road from Payette to Portneuf is paved.');
    turns(g, 2);
    expect(g.events.some(e => e.kind === 'road')).toBe(false);
  });

  it('given up in the same turn the coin comes back, later not', () => {
    const g = start(), had = coinOf(g);
    expect(g.no({ kind: 'pave', road: ROAD, stop: true })).toBe('Nobody is paving that road for you.');
    g.do({ kind: 'pave', road: ROAD }).do({ kind: 'pave', road: ROAD, stop: true });
    expect(coinOf(g)).toBe(had);
    expect(g.s.paving).toBeUndefined();
    turns(g.do({ kind: 'pave', road: ROAD }), 1);
    const later = coinOf(g);
    g.do({ kind: 'pave', road: ROAD, stop: true });
    expect(coinOf(g)).toBe(later);
    expect(g.s.paving).toBeUndefined();
  });

  it('is refused in words: no such road, an end that is not his, an enemy at the gate, too little coin', () => {
    const g = start();
    expect(g.no({ kind: 'pave', road: 'rome-ostia' })).toBe('There is no such road.');
    expect(g.no({ kind: 'pave', road: 'groom-inyo' })).toBe('Both ends have to be yours, and Almadena holds Inyo.');
    const foe = g.s.armies.find(a => a.faction === 'cascadia')!, near = road.hexes[1]!, { relations: _, ...war } = g.s;
    expect(new Game(api, put(war, foe.id, { hex: near })).no({ kind: 'pave', road: ROAD })).toBe('An enemy army stands at the gate of Payette.');
    expect(new Game(api, rich(g.s, 'basin', 830)).no({ kind: 'pave', road: ROAD })).toBe('It costs 831 coin, and you have 830.');
  });

  it('ends when either end is lost, and what is paved stays for whoever holds the land', () => {
    const g = start().do({ kind: 'pave', road: ROAD }), lost = new Game(api, { ...g.s, regions: { ...g.s.regions, portneuf: 'cascadia' } });
    turns(lost, 1);
    expect(lost.s.paving).toBeUndefined();
    expect(lost.text).toContain('The work on the road from Payette to Portneuf ends, because Portneuf is lost.');
    turns(g, price.turns);
    const taken = turns(new Game(api, { ...g.s, regions: { ...g.s.regions, portneuf: 'cascadia', payette: 'cascadia' } }), 2);
    expect(api.paved!(taken.s).has(ROAD)).toBe(true);
  });
});

describe('what a paved road does', () => {
  const g = turns(start().do({ kind: 'pave', road: ROAD }), price.turns), l = land.of(g.s), [from, to] = [road.hexes[0]!, road.hexes.at(-1)!];

  it('a march, its plan and its reach are cheaper by the shared rule, and by what the panel said', () => {
    const { paving: _, ...dirt } = g.s, id = g.army('basin').id, at = (s: CampaignState) => put(s, id, { hex: from, left: l.full });
    expect(api.plan(at(g.s), id, to)!.stops.length).toBeLessThan(api.plan(at(dirt), id, to)!.stops.length);
    expect(api.reach(at(g.s), id).size).toBeGreaterThan(api.reach(at(dirt), id).size);
    const [now, then] = alongRoad(land, road, 'summer', 'basin');
    expect(viewOf(start())!.next!.saves).toContain(`${then}% of a turn's march in summer, not ${now}%`);
    expect(alongRoad(l, road, 'summer', 'basin')).toEqual([then, then]);
    expect(then).toBeLessThan(now);
  });

  it('caravans go by the paved road and pay less, and no other faction is anybody\'s partner for it', () => {
    const cost = (x: typeof l): number => findPath(roadsFor(x, g.s, { from: 'basin', to: 'basin' }), from, to, { season: 'winter' })!.total;
    expect(cost(l)).toBeLessThan(cost(land) * 0.7);
    const all = { ...g.s, paving: Object.fromEntries(land.roads.map(r => [r.id, { by: 'basin' as const, ready: 1 }])) };
    const fresh = readLand(world).of(all);
    for (const a of FACTIONS) for (const b of FACTIONS) if (a !== b) expect(trades(fresh, g.s, a, b)).toBe(trades(land, g.s, a, b));
  });

  it('the map is not built again as long as the same roads are paved', () => {
    expect(land.of(g.s).map).toBe(l.map);
    expect(land.of(reload({ ...g.s, turn: g.s.turn + 1 })).map).toBe(l.map);
    expect(land.of({ ...g.s, economy: { ...g.s.economy!, sizes: { 'capital:payette': 4 } } }).map).toBe(l.map);
    expect(land.of(start().s).map).toBe(land.map);
    expect(land.map.road.get([...land.map.road.keys()][0]!)).toBe('dirt');
  });

  it('a loaded save plays on the same', () => {
    const a = turns(new Game(api, start().do({ kind: 'pave', road: ROAD }).s), 1), b = new Game(createCampaign(world), reload(a.s));
    expect(api.hash(turns(a, 4).s)).toBe(api.hash(turns(b, 4).s));
  });
});

describe('the other factions', () => {
  it('pave toward their border post, only with coin they have too much of, one road at a time', () => {
    STEWARD_PAVES.on = true;
    try {
      const g = start('valley'), poor = turns(new Game(api, rich(g.s, 'basin', STEWARD_COIN.plenty)), 1);
      expect(Object.values(poor.s.paving ?? {}).filter(w => w.by === 'basin')).toEqual([]);
      g.s = rich(g.s, 'basin', 20_000);
      turns(g, 1);
      const works = Object.entries(g.s.paving ?? {}).filter(([, w]) => w.by === 'basin');
      expect(works).toHaveLength(1);
      expect(land.roads.find(r => r.id === works[0]![0])!.ends).toContain('payette');
      expect(g.events.some(e => e.kind === 'road')).toBe(false);
    } finally { STEWARD_PAVES.on = false; }
  });
});
