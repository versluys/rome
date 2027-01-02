// Metal by ship (#316): the cheaper of road and sea, voyages, enemy fleets, winter, and what the player is told. Then the
// real map: tin still comes to Tallas over the desert.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fitMen } from '../../src/campaign/armies';
import { createCampaign } from '../../src/campaign';
import { caravansOf, waysBySea } from '../../src/campaign/caravans';
import { holderOf } from '../../src/campaign/places';
import { BATCH, BATCH_COIN, FREIGHT_PER_COIN, LOAD } from '../../src/campaign/rules';
import { FACTIONS, type CampaignFleet, type CampaignState, type CampaignWorld, type Caravan, type Economy } from '../../src/shared/campaign';
import type { FactionCode, WaterKind } from '../../src/shared/hexmap';
import { fed, Game, mainOnly, put, realWorld, reload, row, small, warlike } from './world';
import { land, run } from './tin';

warlike('never');
const end = { kind: 'endTurn' } as const;
const eco = (s: CampaignState, c: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const on = (g: Game): readonly Caravan[] => g.s.economy!.caravans ?? [];
const told = (g: Game) => g.events.filter(e => e.kind === 'caravan').map(e => e.text);
const fleet = (id: number, faction: FactionCode, hex: string): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 800, ships: [{ id: id + 1, t: 'span', name: `Ship ${id}`, hull: 100 }] });
const float = (g: Game, ...all: CampaignFleet[]): Game => { g.s = { ...g.s, nextId: Math.max(g.s.nextId, 5000), fleets: all }; return g; };

/**
 * Almadena's tin at 0,0 and its harbor West at 2,0. Tallas's harbor East in its seat at 40,0, and its copper at 44,0. Sea
 * from 0,-1 to 45,-3 before both. `road`: a road all the way as well.
 */
const RATES = { land: 52, sea: 1, riverUp: 10, riverDown: 5 };
const sea = (r: number, kind: WaterKind): Record<string, WaterKind> => Object.fromEntries(row(46, r).map(h => [h, kind]));
const world = (o: { road?: boolean; supply?: object } = {}): CampaignWorld => {
  const w = small({
    hexes: [...row(45), '0,30', '40,30'], seats: { southland: '0,0', basin: '40,0', valley: '0,30', cascadia: '40,30' }, more: [{ name: 'cu', faction: 'basin', hex: '44,0', hexes: ['41,0', '42,0', '43,0'] }],
    water: { '2,0': 'coastal', '40,0': 'coastal', ...sea(-1, 'coastal'), ...sea(-2, 'coastal'), ...sea(-3, 'open') }, harbors: [{ id: 'west', hex: '2,0' }, { id: 'east', hex: '40,0' }], rules: { allowance: 8 },
  }) as unknown as Record<string, any>;
  w.movement.meta.supply = o.supply ?? RATES;
  w.roads.roads = o.road ? [{ id: 'r', surface: 'dirt', hexes: row(45) }] : [{ id: 'a', surface: 'dirt', hexes: row(3) }, { id: 'b', surface: 'dirt', hexes: row(45).slice(40) }];
  w.resources.ores = [{ id: 'sn', ore: 'tin', size: 'major', name: 'Tin Hill', hex: '0,0' }, { id: 'cu', ore: 'copper', size: 'major', name: 'Copper Hill', hex: '44,0' }];
  for (const r of w.resources.regions) r.ores = r.id === 'r-southland' ? ['sn'] : r.id === 'r-cu' ? ['cu'] : [];
  return w as unknown as CampaignWorld;
};
const api = createCampaign(world());
/** Turn 1 is a spring: 0.8 a step on the road. A step at sea is 0.25, and it takes 1 to load and 1 to unload. */
const game = (faction: FactionCode, turn = 1, engine = api): Game => {
  const s0: CampaignState = { ...mainOnly(engine.newGame({ seed: 5, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), turn, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } };
  return new Game(engine, eco(fed(s0), { shut: { basin: ['southland'] }, treasury: Object.fromEntries(Object.entries(fed(s0).economy!.treasury).map(([f, t]) => [f, { ...t, coin: 3000 }])) as unknown as Economy['treasury'], stores: { 'capital:r-southland': { tin: 20 }, 'capital:r-cu': { copper: 30 } } }));
};
/** What a full load of tin costs Tallas: `points` of marching and `hexes` by sea. */
const cost = (points: number, hexes: number): number => LOAD[1] * BATCH_COIN + Math.ceil((LOAD[1] * BATCH.tin * (points * 52 + hexes)) / FREIGHT_PER_COIN);
const price = (g: Game): number | undefined => g.api.trade!.partners(g.s).find(p => p.faction === 'southland')!.prices.tin;

describe('by road or by sea', () => {
  it('a caravan goes by ship where there is no road, for the freight of the movement file', () => {
    const g = game('basin');
    // 2 steps to West and 4 on from East by road, a point in each harbor, and 39 hexes of sea.
    expect(price(g)).toBe(cost(6 * 0.8 + 2, 39));
    g.do(end);
    expect(on(g)[0]).toMatchObject({ from: 'southland', to: 'basin', hex: '0,0', ship: ['2,0', '40,0'], paid: cost(6 * 0.8 + 2, 39) });
    expect(on(g)[0]!.way).toHaveLength(2 + 39 + 4);
    expect(told(g)).toEqual([`A caravan with 4 tin sets out from Seat southland for cu. It costs ${cost(6.8, 39)} coin. It goes by ship from a harbor in the Seat southland region to Port east.`]);
  });
  it('takes the road when the road is cheaper, and the sea when that is, by the price alone', () => {
    const ways = (supply: object) => { const g = game('basin', 1, createCampaign(world({ road: true, supply }))), p = price(g); g.do(end); return { p, ship: !!on(g)[0]!.ship }; };
    expect(ways(RATES)).toEqual({ p: cost(6.8, 39), ship: true });
    // By road 44 steps of 0.8.
    expect(ways({ ...RATES, sea: 60 })).toEqual({ p: cost(44 * 0.8, 0), ship: false });
    expect(ways({ land: 52 })).toEqual({ p: cost(44 * 0.8, 0), ship: false });
  });
  it('is the same whether Tallas is played or not', () => {
    const [a, b] = [game('basin').do(end), game('valley').do(end)].map(g => { const { id: _, ...c } = on(g)[0]!; return c; });
    expect(a).toEqual(b);
  });
  it('needs a harbor of the seller and one of the buyer', () => {
    const g = game('basin');
    for (const [region, to] of [['r-southland', 'valley'], ['r-basin', 'valley']] as const) expect(price(new Game(api, { ...g.s, regions: { ...g.s.regions, [region]: to } }))).toBeUndefined();
  });
  it('is in the list of ways, with its harbors, and is the one in use when it is the cheapest', () => {
    const list = (supply: object) => { const t = createCampaign(world({ road: true, supply })), { s } = game('basin'); return [t.sea!.lanes!(s), t.trade!.roads(s)] as const; }, [[lane], [road]] = list(RATES);
    expect(lane).toMatchObject({ name: 'the sea way between Seat southland and Seat basin', used: true, ship: ['2,0', '40,0'], turns: 2 });
    expect(road).toMatchObject({ used: false }); expect(road).not.toHaveProperty('ship');
    expect(lane!.price).toBeLessThan(road!.price);
    expect(list({ ...RATES, sea: 60 }).map(x => x.map(r => r.used))).toEqual([[false], [true]]);
    expect(list({ land: 52 }).map(x => x.map(r => r.used))).toEqual([[], [true]]);
  });
});

describe('a voyage', () => {
  it('goes on hex by hex, takes as long as he is told, and the seller has his coin when it is there', () => {
    const g = game('basin').do(end), { id } = on(g)[0]!, view = () => api.trade!.caravans(g.s).get(id)!;
    expect(view()).toMatchObject({ hex: '0,0', ship: ['2,0', '40,0'], turns: 2 }); expect(view()).not.toHaveProperty('afloat');
    // Summer: 1.2 on the road, 1 to load, and 5.8 at sea are 23 hexes.
    g.do(end);
    expect(view()).toMatchObject({ mine: true, afloat: true, ship: ['40,0'], turns: 1 });
    expect(view().way).toHaveLength(45 - 25);
    expect(told(g)).not.toContain('A caravan brings 4 tin to cu.');
    const had = g.s.economy!.treasury.southland!.coin;
    g.do(end);
    expect(on(g).some(c => c.id === id)).toBe(false);
    expect(told(g)).toContain('A caravan brings 4 tin to cu.');
    expect(g.s.economy!.treasury.southland!.coin).toBeGreaterThanOrEqual(had + LOAD[1] * BATCH_COIN);
  });
  it('a loaded save plays on the same', () => {
    const a = game('basin'), b = game('basin');
    for (let i = 0; i < 12; i++) { a.do(end); b.s = reload(b.s); b.do(end); }
    expect(api.hash(a.s)).toBe(api.hash(b.s));
  });
  it('finds another way when its harbor is lost, or turns back and the buyer has his coin again', () => {
    const g = game('basin').do(end).do(end), c = on(g)[0]!, before = g.s.economy!.treasury.basin!.coin;
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-basin': 'valley' } };
    g.do(end);
    expect(on(g).some(x => x.id === c.id)).toBe(false);
    expect(told(g)[0]).toBe(`The ship with 4 tin finds no open way off the r-southland region and turns back. You have your ${c.paid} coin again.`.replace('r-southland', 'Seat southland'));
    expect(g.s.economy!.treasury.basin!.coin).toBeGreaterThanOrEqual(before + c.paid!);
  });
});

describe('an enemy fleet', () => {
  /** The ship is 23 hexes out. */
  const scene = (faction: FactionCode): { g: Game; id: number; at: string; ahead: string } => { const g = game(faction).do(end).do(end), c = on(g)[0]!; return { g, id: c.id, at: c.hex, ahead: c.way[4]! }; };
  it('takes the ship that comes into the water it guards, and the load goes to its nearest city', () => {
    const { g, id, ahead } = scene('valley');
    float(g, fleet(900, 'valley', ahead)).do(end);
    expect(on(g).some(c => c.id === id)).toBe(false);
    expect(told(g)[0]).toMatch(/^The Fleet 900 takes a ship of Almadena bound for Tallas .+\. Its 4 tin goes to Seat valley\.$/);
    expect(g.s.economy!.stores!['capital:r-valley']!.tin).toBe(4);
  });
  it('leaves it alone when neither of them is the player, or when a fleet of the seller or the buyer guards the same water', () => {
    for (const own of ['southland', 'basin'] as const) {
      const { g, id, ahead } = scene('valley'), [q, r] = ahead.split(',').map(Number) as [number, number];
      float(g, fleet(900, 'valley', `${q},${r - 1}`), fleet(950, own, ahead)).do(end);
      expect(g.s.economy!.stores!['capital:r-valley']?.tin).toBeUndefined();
      expect(told(g)).toEqual([]);
      expect(on(g).some(c => c.id === id)).toBe(false); // it is there
    }
    const { g, ahead } = scene('valley');
    float(g, fleet(900, 'cascadia', ahead)).do(end);
    expect(g.s.economy!.stores!['capital:r-cascadia']?.tin).toBeUndefined();
  });
  it('is gone round by the next one, and one that closes the sea keeps it in harbor', () => {
    const g = float(game('valley'), fleet(900, 'valley', '20,-1')).do(end);
    expect(on(g)[0]!.way.some(h => ['20,-1', '19,-1', '21,-1', '20,-2', '21,-2'].includes(h))).toBe(false);
    const shut = float(game('valley'), fleet(900, 'valley', '20,-2')).do(end);
    expect(on(shut)).toEqual([]);
  });
  it('that he does not see gives itself away only when it takes his ship, and then not by name', () => {
    const { g, ahead } = scene('basin'), [q] = ahead.split(',').map(Number) as [number, number], far = `${q},-3`;
    // His own army is far off, and his land ends at 40,0.
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'basin') };
    const s0 = { ...g.s, nextId: 5000 }, hidden = float(new Game(api, s0), fleet(900, 'cascadia', ahead)).s, hiddenFar = float(new Game(api, s0), fleet(900, 'cascadia', far)).s;
    const all = (s: CampaignState) => [api.trade!.partners(s), api.trade!.roads(s), api.sea!.lanes!(s), [...api.trade!.caravans(s)], api.realm(s), api.city(s, 'capital:r-cu')];
    expect(api.sea!.fleets(hidden).size).toBe(0);
    expect(all(hidden)).toEqual(all(s0)); expect(all(hiddenFar)).toEqual(all(s0));
    expect(told(new Game(api, hidden).do(end))[0]).toMatch(/^The ship with 4 tin for cu is taken (off|in) the [^.]+ region\.$/);
  });
  it('an army on the shore does not touch a ship, nor a fleet a caravan on the road', () => {
    const { g, id } = scene('valley'), army = g.army('valley').id;
    g.s = put(g.s, army, { hex: '30,0' }); g.do(end);
    expect(on(g).some(c => c.id === id)).toBe(false); expect(told(g)).toEqual([]);
    const early = game('valley').do(end);
    float(early, fleet(900, 'valley', '45,-3')).do(end);
    expect(on(early)[0]!.ship).toEqual(['40,0']);
  });
});

describe('winter', () => {
  it('is over when he hears that a load reached its harbor in the winter', () => {
    const g = game('basin', 3).do(end); g.do(end);
    expect(g.events.map(e => e.text)).toContain('Spring of year 2 begins.');
    expect(told(g)).toContain('The caravan with 4 tin has reached its harbor in the Seat southland region. The winter is over, and its ship can sail.');
  });
  it('a ship waits in harbor when winter would find it at sea, and sails in spring', () => {
    // It sets out in summer. In autumn it reaches West, and two turns at sea would end in winter.
    const g = game('basin', 2).do(end), { id } = on(g)[0]!, view = () => api.trade!.caravans(g.s).get(id)!;
    expect(view().turns).toBe(4);
    g.do(end);
    expect(view()).toMatchObject({ hex: '2,0', ship: ['2,0', '40,0'], waits: true, turns: 3 });
    expect(told(g)).toContain('The caravan with 4 tin waits in the Seat southland region until the winter is over. Its ship sails in spring.');
    g.do(end); expect(view()).toMatchObject({ hex: '2,0' }); expect(view()).not.toHaveProperty('waits');
    g.do(end); expect(view()).toMatchObject({ afloat: true });
    g.do(end); expect(on(g).some(c => c.id === id)).toBe(false);
  });
  it('a storm can sink one that is out at sea all the same, and the accounts do not say so before', () => {
    const { s } = game('basin').do(end).do(end), c = s.economy!.caravans![0]!, tries = 400;
    let sunk = 0;
    for (let rng = 1; rng <= tries; rng++) {
      const g = new Game(api, { ...s, turn: 4, rng: rng * 7919 }), said = api.realm(g.s).coin;
      expect(said).toEqual(api.realm({ ...s, turn: 4 }).coin);
      g.do(end);
      const left = on(g).find(x => x.id === c.id), lost = g.events.find(e => e.kind === 'caravan' && e.fate === 'sunk');
      if (lost) { sunk++; expect(lost.text).toMatch(/^The ship with 4 tin for cu is lost in a winter storm /); }
      // One that lives through it is ashore, on the road to the smiths.
      expect(left && !left.ship).toBe(lost ? undefined : true);
    }
    // Some 15 hexes at sea are 3.75 of 8 points: 28 storms in a hundred, and 11 ships in 101 do not live through one.
    expect(sunk).toBeGreaterThan(2); expect(sunk).toBeLessThan(30);
    // In summer nobody throws dice for it.
    const { caravans: _, ...bare } = s.economy!, summer = new Game(api, { ...s, turn: 2 }).do(end);
    expect(summer.s.rng).toBe(new Game(api, { ...s, turn: 2, economy: bare }).do(end).s.rng);
  });
});

describe('the fog', () => {
  it("others' ships are seen as armies are, and one that is not seen is in no answer", () => {
    const g = game('valley').do(end).do(end), c = on(g)[0]!, see = (hex: string) => api.trade!.caravans(put(g.s, g.army('valley').id, { hex })).get(c.id), [q] = c.hex.split(',').map(Number) as [number, number];
    expect(see(`${q},0`)).toMatchObject({ afloat: true, load: { tin: 4 }, mine: false }); expect(see(`${q},0`)).not.toHaveProperty('ship');
    expect(see(`${q + 8},0`)).toMatchObject({ afloat: true }); expect(see(`${q + 8},0`)).not.toHaveProperty('load');
    expect(see('0,30')).toBeUndefined();
    const { caravans: _, ...bare } = g.s.economy!;
    expect(api.realm(g.s)).toEqual(api.realm({ ...g.s, economy: bare }));
  });
});

describe('on the real map', () => {
  const real = createCampaign(realWorld()), fresh = (faction: FactionCode, seed = 1): CampaignState => real.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
  const tins = land.places.filter(p => ['bernardino', 'indio', 'vegas', 'antelope'].includes(p.key) && p.kind === 'capital'), coppers = land.places.filter(p => p.home === 'basin');
  const byWater = (s: CampaignState, from: FactionCode, to = 'basin' as FactionCode) => tins.flatMap(p => { const by = waysBySea(land, s, { from, to })?.overland(p.hex); return coppers.flatMap(x => by?.(x.hex) ?? []); });

  it('no tin comes to Tallas by water while others hold the Columbia mouth, whoever sells it and whoever plays', () => {
    for (const player of FACTIONS) for (const holder of ['cascadia', 'valley'] as const) {
      const s = { ...fresh(player), towns: { ...fresh(player).towns, astoria: holder } };
      expect(byWater(s, 'southland')).toEqual([]);
      expect(real.sea!.lanes!({ ...s, player: 'basin' }).filter(r => r.between.includes('southland'))).toEqual([]);
    }
    const on = new Set(realWorld().roads.roads.flatMap(r => r.hexes));
    for (const player of ['valley', 'cascadia'] as const) for (const seed of [1, 2]) {
      let loads = 0;
      run(real, { seed, player, turns: 30, wear: 4, each: g => { for (const c of caravansOf(g.s)) if (c.load.tin && c.to === 'basin') { loads++; expect(c.ship).toBeUndefined(); for (const h of [c.hex, ...c.way]) expect(on.has(h)).toBe(true); } } });
      expect(loads).toBeGreaterThan(5);
    }
  });
  it('with the mouth in its hands Tallas has a way by Lewiston, and it closes again with the mouth', () => {
    const s0 = fresh('basin'), s = { ...s0, towns: { ...s0.towns, astoria: 'basin' as const } }, ways = byWater(s, 'southland');
    expect(ways.length).toBeGreaterThan(0);
    for (const w of ways) { expect(w.ship[1]).toBe(land.water.ports.find(p => p.id === 'lewiston')!.hex); expect(w.hexes()).toContain(land.water.passages.find(p => p.id === 'columbia')!.hex); }
    // A ship on its way up when Morivik takes the mouth back turns round, and the tin is not lost.
    const w = ways[0]!, start = tins.find(p => p.key === 'bernardino')!, hexes = w.hexes(), k = hexes.indexOf(w.ship[0]!) + 20;
    const c: Caravan = { id: 9000, from: 'southland', to: 'basin', load: { tin: 4 }, start: start.id, goal: land.placeAt.get(hexes.at(-1)!)!.id, hex: hexes[k]!, way: hexes.slice(k + 1), ship: [w.ship[1]!], paid: 90 };
    const go = (state: CampaignState) => { const r = real.apply({ ...eco(state, { caravans: [c] }), nextId: 9100, turn: 2 }, end); if (!r.ok) throw new Error(r.reason); return r.events.filter(e => e.caravan === 9000).map(e => e.fate); };
    expect(go(s)).toEqual([]); expect(go(s0)).toEqual(['turns back']);
  });
  it('ships keep to the water between their harbors, and into a mouth goes only one whose seller or buyer holds it', () => {
    let ships = 0;
    for (const player of ['southland', 'valley'] as const) {
      const g = new Game(real, fresh(player)), roads = new Set(realWorld().roads.roads.flatMap(r => r.hexes));
      for (let i = 0; i < 24; i++) {
        // Almadena has used up its bronze, so that it goes on sending for copper.
        g.s = eco(g.s, { stores: Object.fromEntries(Object.entries(g.s.economy!.stores!).flatMap(([k, { bronze: _, ...v }]) => (Object.keys(v).length ? [[k, v]] : []))), treasury: { ...g.s.economy!.treasury, southland: { coin: 3000, grain: 250 } } });
        g.do(end);
        for (const c of on(g)) if (c.ship?.length === 2) {
          ships++;
          const all = [c.hex, ...c.way], a = all.indexOf(c.ship[0]!), b = all.indexOf(c.ship[1]!);
          expect(a).toBeGreaterThanOrEqual(0); expect(b).toBeGreaterThan(a);
          for (let k = a; k < b; k++) expect(land.water.steps.get(all[k]!)!.some(x => x.to === all[k + 1])).toBe(true);
          for (const h of [...all.slice(0, a), ...all.slice(b + 1)]) expect(roads.has(h) || land.water.portAt.has(h)).toBe(true);
          for (const p of land.water.passages) if (all.slice(a, b + 1).includes(p.hex)) expect([c.from, c.to]).toContain(holderOf(g.s, p.port.town ?? land.placeAt.get(p.hex)!));
        }
        if (g.s.battle) break;
      }
    }
    expect(ships).toBeGreaterThan(10);
  });
  it('a voyage takes as many turns as the player is told when it sets out', () => {
    const g = new Game(real, fresh('southland')), due = new Map<number, number>(), came = new Map<number, number>();
    for (let i = 0; i < 24 && !g.s.battle; i++) {
      g.s = eco(g.s, { stores: Object.fromEntries(Object.entries(g.s.economy!.stores!).flatMap(([k, { bronze: _, ...v }]) => (Object.keys(v).length ? [[k, v]] : []))), treasury: { ...g.s.economy!.treasury, southland: { coin: 3000, grain: 250 } } });
      const had = new Set(on(g).map(c => c.id));
      g.do(end);
      for (const [id, v] of real.trade!.caravans(g.s)) if (v.ship && !had.has(id)) due.set(id, g.s.turn + v.turns!);
      for (const id of due.keys()) if (!came.has(id) && !on(g).some(c => c.id === id)) came.set(id, g.s.turn);
    }
    expect(came.size).toBeGreaterThan(3);
    for (const [id, turn] of came) expect(turn).toBe(due.get(id));
  });
  it('a save from before trade ships, with caravans on the road, opens, and they go on as they would have', () => {
    const { state, then } = JSON.parse(readFileSync('tests/campaign/old/caravans.json', 'utf8')) as { state: CampaignState; then: [number, string, number][][] }, ids = state.economy!.caravans!.map(c => c.id);
    expect(ids.length).toBeGreaterThan(1);
    expect(real.open!(state)).toEqual({ ...fitMen(state), renamed: [] }); // a unit with more men than its type has today is cut to fit (#326)
    const g = new Game(real, state);
    for (const was of then) { g.do(end); expect(on(g).filter(c => ids.includes(c.id)).map(c => [c.id, c.hex, c.way.length])).toEqual(was); }
  });
});
