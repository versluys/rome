// Ships (#316): building, voyages, going aboard and ashore, passage at the mouths, sea battles and the stewards' ships.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { layDown, navy, seaPost } from '../../src/campaign/admirals';
import { readLand } from '../../src/campaign/land';
import { REFIT, SEA_STROKE, STEWARD_FLEET, STORM, SUMMER_WIND } from '../../src/campaign/rules';
import { clash } from '../../src/campaign/seabattle';
import { paceOf, roomOf, SHIP_LIST, SHIPS, worthOf } from '../../src/campaign/ships';
import { chart, holds, mayEnter, price } from '../../src/campaign/water';
import { exposed, stormOdds } from '../../src/campaign/weather';
import { FACTIONS, type CampaignFleet, type CampaignState, type CampaignUnit, type Ship } from '../../src/shared/campaign';
import type { FactionCode, WaterKind } from '../../src/shared/hexmap';
import { count, fed, Game, mainOnly, put, realWorld, reload, row, small, type Small } from './world';

const foot = (id: number, n: number): CampaignUnit[] => Array.from({ length: Math.ceil(n / 100) }, (_, i) => ({ id: id + i, t: 'warband', name: `Foot ${i}`, men: Math.min(100, n - i * 100) }));
const ships = (id: number, t: string, n: number, hull = 100): Ship[] => Array.from({ length: n }, (_, i) => ({ id: id + i, t, name: `${t} ${id + i}`, hull }));
const fleet = (id: number, faction: FactionCode, hex: string, t: string, n: number, more: Partial<CampaignFleet> = {}): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, ships: ships(id + 1, t, n), ...more });
const float = (g: Game, ...all: CampaignFleet[]): Game => { g.s = { ...g.s, nextId: Math.max(g.s.nextId, 5000), fleets: [...(g.s.fleets ?? []), ...all].sort((a, b) => a.id - b.id) }; return g; };
const rich = (s: CampaignState, coin = 100_000): CampaignState => ({ ...fed(s), economy: { ...fed(s).economy!, men: Object.fromEntries(Object.keys(s.economy!.men).map(r => [r, 5000])), treasury: Object.fromEntries(FACTIONS.map(f => [f, { coin, grain: 100_000 }])) as never } });
const ship = (g: Game, id: number): CampaignFleet => g.s.fleets!.find(f => f.id === id)!;

/**
 * A coast 40 hexes long with two rows of sea before it: Morivik's seat and harbor `west` at 0,0, Aquilar's `east` at
 * 39,0, Morivik's town Cove with the harbor `cove` at 10,0. The land behind it is dry.
 */
const sea = (n: number, r: number, kind: WaterKind): Record<string, WaterKind> => Object.fromEntries(row(n, r).map(h => [h, kind]));
const COAST: Small = {
  hexes: [...row(40), ...row(40, 1)], seats: { cascadia: '0,0', valley: '39,0' }, water: { ...sea(40, 0, 'coastal'), ...sea(42, -1, 'coastal'), ...sea(43, -2, 'open') },
  towns: [{ id: 'cove', name: 'Cove', hex: '10,0' }], harbors: [{ id: 'west', hex: '0,0' }, { id: 'east', hex: '39,0' }, { id: 'cove', hex: '10,0', quality: 'poor', town: 'cove' }], rules: { allowance: 24 },
};
const game = (o: Partial<Small> = {}, faction: FactionCode = 'cascadia'): Game => { const api = createCampaign(small({ ...COAST, ...o })); return new Game(api, rich(mainOnly(api.newGame({ seed: 5, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })))); };
const end = (g: Game): Game => g.do({ kind: 'endTurn' });

describe('building', () => {
  it('takes coin and men at once, and the ship is afloat in the harbor when its time is up', () => {
    const g = game(), { coin } = g.s.economy!.treasury.cascadia, men = g.s.economy!.men['r-cascadia']!;
    g.do({ kind: 'build', harbor: 'west', t: 'fin' });
    expect(coin - g.s.economy!.treasury.cascadia.coin).toBe(SHIPS.fin!.coin);
    expect(men - g.s.economy!.men['r-cascadia']!).toBe(SHIPS.fin!.men);
    expect(g.s.fleets).toBeUndefined();
    g.do({ kind: 'build', harbor: 'west', t: 'fin' });
    expect(g.no({ kind: 'build', harbor: 'west', t: 'fin' })).toBe('Port west can build no more at a time.');
    end(g);
    expect(g.s.shipyards!.some(b => b.faction === 'cascadia')).toBe(false);
    expect(g.s.fleets).toHaveLength(1);
    expect(g.s.fleets![0]).toMatchObject({ faction: 'cascadia', hex: '0,0', left: 2400, name: 'Morivik fleet' });
    expect(g.s.fleets![0]!.ships.map(x => x.name)).toEqual(['Port west Fin Boats', 'Port west Fin Boats 2']);
    expect(g.text).toContain('are afloat');
  });

  it('is refused in words', () => {
    const g = game();
    expect(g.no({ kind: 'build', harbor: 'nowhere', t: 'fin' })).toBe('There is no such harbor.');
    expect(g.no({ kind: 'build', harbor: 'east', t: 'fin' })).toBe('Port east is not yours.');
    expect(game({}, 'valley').no({ kind: 'build', harbor: 'cove', t: 'span' })).toBe('There is no such harbor.'); // not found yet
    expect(g.no({ kind: 'build', harbor: 'west', t: 'sunbeak' })).toBe('Nobody there knows how to build those ships.');
    const poor = { ...g.s, economy: { ...g.s.economy!, treasury: { ...g.s.economy!.treasury, cascadia: { coin: 100, grain: 1000 } } } };
    expect(new Game(g.api, poor).no({ kind: 'build', harbor: 'west', t: 'fin' })).toBe('It costs 460 coin, and you have 100.');
    float(g, fleet(900, 'valley', '1,-1', 'span', 1));
    expect(g.no({ kind: 'build', harbor: 'west', t: 'fin' })).toBe('An enemy lies before the harbor.');
  });

  it('a ship on the stocks is lost with its harbor', () => {
    const g = game();
    g.do({ kind: 'build', harbor: 'cove', t: 'fin' });
    g.s = { ...g.s, towns: { cove: 'valley' } };
    end(g);
    expect(g.s.fleets).toBeUndefined();
    expect(g.s.shipyards!.some(b => b.faction === 'cascadia')).toBe(false);
    expect(g.text).toContain('lost with their harbor');
  });

  it('crews eat, a harbor of its own mends a fleet, and the open sea does not', () => {
    const g = float(game(), fleet(900, 'cascadia', '0,0', 'fin', 4, { ships: ships(901, 'fin', 4, 20) }), fleet(950, 'cascadia', '5,-1', 'fin', 1, { ships: ships(951, 'fin', 1, 20) }));
    expect(g.api.realm(g.s).grain.find(x => x.label === 'Ships')!.amount).toBe(-30);
    end(g);
    expect(ship(g, 900).ships.map(x => x.hull)).toEqual([20, 20, 20, 20].map(x => x + REFIT));
    expect(ship(g, 950).ships[0]!.hull).toBe(20);
  });
});

describe('a voyage', () => {
  it('costs what the movement file says, by the speed of the slowest ship', () => {
    const cost = (t: string): number => { const g = float(game(), fleet(900, 'cascadia', '0,0', t, 1)); g.do({ kind: 'sail', fleet: 900, to: '20,0' }); expect(ship(g, 900).hex).toBe('20,0'); return 2400 - ship(g, 900).left; };
    expect(cost('span')).toBe(20 * 25); // 0.1 a hex in the rules of the small world, at 40 in 100 of the pace
    expect(cost('fin')).toBe(20 * 17); // at 60 in 100: 16.7, rounded up for each step
    expect(cost('sunbeak')).toBe(20 * 25);
  });

  it('goes on over several turns, and stops when it is told to', () => {
    const g = float(game({ rules: { allowance: 1 } }), fleet(900, 'cascadia', '0,-1', 'span', 1, { left: 100 }));
    expect(g.api.sea!.plan(g.s, 900, '25,-1')!.stops).toEqual([4, 8, 12, 16, 20, 24, 25]);
    g.do({ kind: 'sail', fleet: 900, to: '25,-1' });
    expect(ship(g, 900)).toMatchObject({ hex: '4,-1', left: 0, goal: '25,-1' });
    end(g);
    expect(ship(g, 900)).toMatchObject({ hex: '8,-1', goal: '25,-1' });
    g.do({ kind: 'sail', fleet: 900, to: '8,-1' });
    expect(ship(g, 900).goal).toBeUndefined();
    end(g);
    expect(ship(g, 900).hex).toBe('8,-1');
  });

  it('is refused on dry land, and into a town that others hold', () => {
    const g = float(game(), fleet(900, 'cascadia', '0,0', 'fin', 1));
    expect(g.no({ kind: 'sail', fleet: 900, to: '5,1' })).toBe('There is no water there for a ship.');
    expect(g.no({ kind: 'sail', fleet: 900, to: '39,0' })).toContain('is not yours. Sail to a hex beside it.');
    expect(g.api.sea!.reach(g.s, 900).has('39,0')).toBe(false);
    expect(g.api.sea!.reach(g.s, 900).has('38,0')).toBe(true);
    expect(g.no({ kind: 'sail', fleet: 1, to: '5,0' })).toBe('That fleet is no more.');
  });

  it('every hex in reach is one the order gets to, at that price', () => {
    const g = float(game({ rules: { allowance: 1 } }), fleet(900, 'cascadia', '0,0', 'fin', 1, { left: 100 }), fleet(950, 'valley', '5,-1', 'span', 1));
    for (const [hex, cost] of g.api.sea!.reach(g.s, 900)) {
      if (hex === '0,0' || hex === '5,-1') continue;
      const one = new Game(g.api, g.s).do({ kind: 'sail', fleet: 900, to: hex });
      expect(ship(one, 900)).toMatchObject({ hex, left: 100 - cost });
    }
    expect(g.api.sea!.reach(g.s, 900).has('5,-1')).toBe(true); // to attack it
    expect(g.api.sea!.reach(g.s, 900).has('4,-1')).toBe(false); // the water it guards
  });

  it('two fleets of one side become one when one sails to the other', () => {
    const g = float(game(), fleet(900, 'cascadia', '0,0', 'fin', 2), fleet(950, 'cascadia', '4,0', 'fin', 1));
    g.do({ kind: 'sail', fleet: 900, to: '4,0' });
    expect(g.s.fleets).toHaveLength(1);
    expect(ship(g, 950).ships).toHaveLength(3);
  });
});

describe('winter at sea', () => {
  const WINTER = 4, at = (g: Game, turn = WINTER, rng = 1): Game => { g.s = { ...g.s, turn, rng }; return g; };
  const lone = (hex: string, t = 'span', n = 3, more: Partial<CampaignFleet> = {}, rng = 1): Game => at(float(game(), fleet(900, 'cascadia', hex, t, n, more)), WINTER, rng);
  const RUNS = Array.from({ length: 400 }, (_, i) => i * 7919 + 1), hull = (g: Game): number => (g.s.fleets?.find(f => f.id === 900)?.ships ?? []).reduce((n, x) => n + x.hull, 0);

  it('is safe in every harbor, whoever holds it, and in every other season', () => {
    for (const rng of RUNS.slice(0, 60)) {
      expect(hull(end(lone('0,0', 'span', 3, {}, rng)))).toBe(300);
      for (const turn of [1, 2, 3]) expect(hull(end(at(lone('20,-1'), turn, rng)))).toBe(300);
    }
    expect(lone('0,0').api.sea!.storm!(lone('0,0').s, 900)).toBe(0);
    expect(at(lone('20,-1'), 1).api.sea!.storm!(at(lone('20,-1'), 1).s, 900)).toBe(0);
  });

  it('a whole winter out there meets a storm as often as the odds he was told', () => {
    const g = lone('20,-1');
    expect(g.api.sea!.storm!(g.s, 900)).toBe(STORM.percent);
    const hit = RUNS.filter(rng => hull(end(lone('20,-1', 'span', 3, {}, rng))) < 300).length;
    expect(Math.abs(hit / RUNS.length - STORM.percent / 100)).toBeLessThan(0.08);
  });

  it('many short orders are as dangerous as one long one', () => {
    const hits = (legs: readonly string[]): number => RUNS.filter(rng => { const g = lone('0,-1', 'span', 3, {}, rng); for (const to of legs) if (g.s.fleets?.some(f => f.id === 900)) g.do({ kind: 'sail', fleet: 900, to }); return hull(g) < 300; }).length / RUNS.length;
    const one = hits(['36,-1']), many = hits(Array.from({ length: 36 }, (_, i) => `${i + 1},-1`));
    expect(one).toBeGreaterThan(0.15); // 36 hexes are 9 of the 24 points of the season: 22 in 100
    expect(Math.abs(many - one)).toBeLessThan(0.08);
    expect(lone('0,0').api.sea!.plan(lone('0,0').s, 900, '1,0')!.storms![0]).toBeGreaterThan(0);
  });

  it('the plan tells the danger of each turn, and only when there is any', () => {
    const g = lone('0,0'), plan = (to: string) => g.api.sea!.plan(g.s, 900, to)!;
    expect(plan('10,0').storms).toEqual([Math.floor((STORM.percent * 9 * 25) / 2400)]); // nine hexes of sea into the harbor of Cove
    expect(plan('20,0').storms).toEqual([STORM.percent - Math.ceil((STORM.percent * 25) / 2400)]); // he passes Cove, and lies out there for the rest of the season
    expect(at(lone('0,0'), 1).api.sea!.plan(at(lone('0,0'), 1).s, 900, '20,0')).not.toHaveProperty('storms');
    // Autumn is calm, but the voyage runs into winter, and is told so when he gives the order.
    const slow = at(float(game({ rules: { allowance: 2 } }), fleet(900, 'cascadia', '0,-1', 'span', 1, { left: 200 })), 3), { stops, storms } = slow.api.sea!.plan(slow.s, 900, '20,-1')!;
    expect(stops).toEqual([8, 16, 20]);
    expect(storms).toEqual([0, STORM.percent, 0]);
  });

  it('a storm on the way strikes light ships hardest, and sinks a sturdy one only when it is damaged', () => {
    const left = (t: string, h = 100): number[] => RUNS.map(rng => { const g = lone('20,-1', t, 4, { ships: ships(901, t, 4, h) }, rng); end(g); return g.s.fleets?.find(f => f.id === 900)?.ships.length ?? 0; });
    const lost = (t: string, h?: number): number => left(t, h).reduce((n, x) => n + 4 - x, 0) / (4 * RUNS.length);
    expect(lost('sunbeak')).toBe(0);
    expect(lost('span')).toBeGreaterThan(0.02);
    expect(lost('fin')).toBeGreaterThan(2 * lost('span'));
    expect(lost('sunbeak', 40)).toBeGreaterThan(0.1);
  });

  it('men aboard drown with their ships, a fleet can be lost with all of them, and the news tells it', () => {
    const army = (g: Game) => { const { goal: _, ...a } = g.army('cascadia'); return { ...a, units: foot(700, 600) }; }, seen = { some: false, all: false };
    for (const rng of RUNS) {
      const g = game(), a = army(g); g.s = { ...g.s, armies: g.s.armies.filter(x => x.id !== a.id) };
      at(float(g, fleet(900, 'cascadia', '20,-1', 'fin', 4, { ships: ships(901, 'fin', 4, 60), army: a })), WINTER, rng); end(g);
      const f = g.s.fleets?.find(x => x.id === 900), alive = f?.army ? count(f.army) : 0;
      expect(alive).toBeLessThanOrEqual(f ? roomOf(f) : 0);
      expect(alive).toBe(600 - (f ? Math.ceil((600 * (4 - f.ships.length)) / 4) : 600));
      if (f && f.ships.length < 4) { seen.some = true; expect(g.text).toContain(`It loses ${4 - f.ships.length} of 4 squadrons, and ${600 - alive} men aboard drown. The others are damaged.`); }
      if (!f) { seen.all = true; expect(g.text).toMatch(/The Fleet 900 is lost in a winter storm .*, and 600 men aboard drown\./); }
    }
    expect(seen).toEqual({ some: true, all: true });
  });

  it('a fleet that is lost on its way neither arrives nor attacks', () => {
    const run = (rng: number): Game => { const g = at(float(game(), fleet(900, 'cascadia', '0,-1', 'fin', 1, { ships: ships(901, 'fin', 1, 5) }), fleet(950, 'valley', '38,-1', 'span', 1)), WINTER, rng); g.do({ kind: 'sail', fleet: 900, to: '36,-1' }); return g; };
    const gone = RUNS.map(run).filter(g => !g.s.fleets!.some(f => f.id === 900));
    expect(gone.length).toBeGreaterThan(0);
    for (const g of gone) { expect(g.text).toContain('is lost in a winter storm'); expect(g.text).not.toContain('arrives'); expect(ship(g, 950).ships[0]!.hull).toBe(100); }
  });

  it('the same order from the same state brings the same storm', () => {
    for (const rng of RUNS.slice(0, 20)) expect(end(lone('20,-1', 'fin', 3, {}, rng)).s).toEqual(end(lone('20,-1', 'fin', 3, {}, rng)).s);
  });
});

describe('an army and a fleet', () => {
  const carried = (): Game => { const g = float(game(), fleet(900, 'cascadia', '0,0', 'fin', 10)); g.s = put(g.s, g.army('cascadia').id, { units: foot(700, 600) }); return g; };

  it('go aboard, sail and go ashore, and the season is spent once for both', () => {
    const g = carried(), id = g.army('cascadia').id;
    g.do({ kind: 'embark', army: id, fleet: 900 });
    expect(g.s.armies.some(a => a.id === id)).toBe(false);
    expect(ship(g, 900)).toMatchObject({ left: 2300, army: { id, left: 2300 } }); // a harbor of its own: 1 point
    g.do({ kind: 'sail', fleet: 900, to: '30,0' });
    expect(ship(g, 900)).toMatchObject({ left: 2300 - 510, army: { left: 2300 - 510 } });
    g.do({ kind: 'land', fleet: 900, to: '30,0' });
    expect(g.events.filter(e => e.kind === 'spotted')).toEqual([]); // his own army does not come into sight
    expect(g.s.armies.find(a => a.id === id)).toMatchObject({ hex: '30,0', left: 1790 - 300, faction: 'cascadia' }); // an open shore: 3 points
    expect(ship(g, 900).army).toBeUndefined();
    expect(count(g.army('cascadia'))).toBe(600);
  });

  it('is refused without room, without time, in another place, and with an army aboard', () => {
    const g = carried(), id = g.army('cascadia').id, no = (s: CampaignState): string => new Game(g.api, s).no({ kind: 'embark', army: id, fleet: 900 });
    expect(no({ ...g.s, fleets: [fleet(900, 'cascadia', '0,0', 'fin', 3)] })).toBe('The Fleet 900 has room for 480 men. The Morivik army has 600.');
    expect(no(put(g.s, id, { left: 99 }))).toContain('Too little of the season is left');
    expect(no(put(g.s, id, { hex: '1,0' }))).toContain('not in the same place');
    expect(no({ ...g.s, fleets: [fleet(900, 'cascadia', '0,0', 'fin', 10, { army: { ...g.army('cascadia'), id: 4000, units: foot(4001, 10) } })] })).toContain('aboard the Fleet 900 already');
    expect(g.no({ kind: 'land', fleet: 900, to: '0,0' })).toBe('The Fleet 900 carries no army.');
  });

  it('takes an empty town from the sea, and not one with men in it or beside an enemy\'s army in the hex', () => {
    const api = createCampaign(small(COAST)), s = rich(mainOnly(api.newGame({ seed: 5, faction: 'valley', heir: 'tavian' }))), me = s.armies.find(a => a.faction === 'valley')!;
    const g = float(new Game(api, { ...s, armies: s.armies.filter(a => a !== me) }), fleet(900, 'valley', '10,-1', 'span', 10, { army: { ...me, left: 2400 } }));
    const held = new Game(api, { ...g.s, garrisons: { 'town:cove': foot(3000, 20) } });
    expect(held.no({ kind: 'land', fleet: 900, to: '10,0' })).toBe('Cove is defended. Go ashore beside it, and attack from there.');
    const met = new Game(api, put(g.s, g.army('cascadia').id, { hex: '10,0' }));
    expect(met.no({ kind: 'land', fleet: 900, to: '10,0' })).toContain('stands there. Go ashore beside it.');
    expect(g.no({ kind: 'land', fleet: 900, to: '14,0' })).toContain('or right beside it');
    expect(g.no({ kind: 'land', fleet: 900, to: '11,-1' })).toContain('open sea');
    g.do({ kind: 'land', fleet: 900, to: '10,0' });
    expect(g.s.towns.cove).toBe('valley');
    expect(g.text).toContain('Aquilar takes Cove.');
  });

  it('eats aboard, goes hungry aboard, and is rested with everybody else', () => {
    const g = carried(), id = g.army('cascadia').id, eaten = g.api.realm(g.s).grain.find(x => x.label === 'Armies')!.amount;
    g.do({ kind: 'embark', army: id, fleet: 900 });
    expect(g.api.realm(g.s).grain.find(x => x.label === 'Armies')!.amount).toBe(eaten);
    end(g);
    expect(ship(g, 900)).toMatchObject({ left: 2400, army: { left: 2400 } });
    const world = small(COAST);
    world.resources.regions.forEach(r => { r.yields.grain = 0; });
    const api = createCampaign(world), hungry = new Game(api, { ...g.s, economy: { ...g.s.economy!, treasury: { ...g.s.economy!.treasury, cascadia: { coin: 0, grain: 0 } } } }), lost = api.realm(hungry.s).starving;
    expect(lost).toBeGreaterThan(200);
    end(hungry);
    expect(count(ship(hungry, 900).army!)).toBe(600 - lost);
  });
});

describe('a sea battle', () => {
  const fight = (seed: number) => clash({ ships: ships(1, 'sunbeak', 3) }, { ships: ships(50, 'fin', 6) }, seed);

  it('is the same for the same seed, and costs both sides', () => {
    expect(fight(11)).toEqual(fight(11));
    const all = Array.from({ length: 200 }, (_, i) => fight(i * 7919));
    expect(new Set(all.map(c => JSON.stringify(c))).size).toBeGreaterThan(190);
    for (const i of [0, 1] as const) expect(all.filter(c => worthOf({ ships: c.fleets[i] }) < [3 * SHIPS.sunbeak!.coin, 6 * SHIPS.fin!.coin][i]! * 100).length).toBeGreaterThan(190);
    expect(all.every(c => c.fleets.flat().every(x => Number.isSafeInteger(x.hull) && x.hull > 0))).toBe(true);
  });

  it('is about even for the same coin in any two kinds of ship', () => {
    const wins = (a: string, n: number, b: string, m: number): number => Array.from({ length: 400 }, (_, i) => clash({ ships: ships(1, a, n) }, { ships: ships(50, b, m) }, i * 7919 + 1).winner).filter(w => w === 0).length / 4;
    for (const share of [wins('sunbeak', 5, 'span', 8), wins('sunbeak', 5, 'fin', 9), wins('sunbeak', 10, 'fin', 19), wins('span', 11, 'fin', 13), wins('fin', 10, 'fin', 10)]) { expect(share).toBeGreaterThan(35); expect(share).toBeLessThan(65); }
    expect(wins('fin', 20, 'fin', 10)).toBeGreaterThan(95);
  });

  it('goes each navy its own way: the ram wins the charge, the marines what comes after it', () => {
    // Coin's worth one squadron destroys in a round, for each coin it cost, by the rule with average luck.
    const does = (a: string, b: string, charge: boolean): number => { const me = SHIPS[a]!, he = SHIPS[b]!; return ((SEA_STROKE.lands + SEA_STROKE.quick * (me.speed - he.speed)) * Math.min(100, (SEA_STROKE.ram * (charge ? 1 : SEA_STROKE.later / 100) * me.ram) / he.hull + (charge ? 0 : (SEA_STROKE.board * me.marines) / he.marines)) * he.coin) / me.coin; };
    expect(does('sunbeak', 'span', true)).toBeGreaterThan(2 * does('span', 'sunbeak', true));
    expect(does('span', 'sunbeak', false)).toBeGreaterThan(1.3 * does('sunbeak', 'span', false));
    expect(does('span', 'fin', false)).toBeGreaterThan(1.3 * does('fin', 'span', false));
  });

  it('the film shows every squadron after every round, and ends with what the battle left', () => {
    let pursued = 0;
    for (let seed = 0; seed < 300; seed++) for (const [mine, his] of [['span', 'fin'], ['fin', 'sunbeak'], ['sunbeak', 'span']] as const) {
      const a = { ships: ships(1, mine, 4, 1 + (seed % 100)) }, b = { ships: ships(50, his, 6) }, { film, fleets, rounds, winner } = clash(a, b, seed * 7919), last = film.hulls.at(-1)!;
      expect(film.ships).toEqual([a.ships.map(x => x.t), b.ships.map(x => x.t)]);
      expect(film.hulls[0]).toEqual([a.ships.map(x => x.hull), b.ships.map(x => x.hull)]);
      // One picture more when the winner is faster and strikes whoever runs.
      expect([rounds + 1, rounds + 2]).toContain(film.hulls.length);
      if (film.hulls.length === rounds + 2) { pursued++; expect(film.hulls.at(-1)![winner as 0 | 1]).toEqual(film.hulls.at(-2)![winner as 0 | 1]); }
      for (const i of [0, 1] as const) {
        // By id, so that a squadron keeps its place when one before it is lost.
        expect(last[i]).toEqual([a, b][i]!.ships.map(x => fleets[i].find(y => y.id === x.id)?.hull ?? 0));
        for (let n = 1; n < film.hulls.length; n++) film.hulls[n]![i].forEach((h, k) => expect(h).toBeLessThanOrEqual(film.hulls[n - 1]![i][k]!));
      }
      for (const [i, k] of film.taken) expect(last[i][k]).toBe(0);
      expect(new Set(film.taken.map(String)).size).toBe(film.taken.length);
    }
    expect(pursued).toBeGreaterThan(0);
  });

  it('Aquilar takes ships and Almadena sinks them, and nobody boards in the charge', () => {
    const taken = (by: string, of: string): number => { let all = 0, lost = 0; for (let i = 0; i < 300; i++) { const { film } = clash({ ships: ships(1, by, 8) }, { ships: ships(50, of, 8) }, i * 7919); lost += film.hulls.at(-1)![1].filter(h => !h).length; all += film.taken.filter(([side]) => side === 1).length; for (const [side, k] of film.taken) expect(film.hulls[1]![side][k]).toBeGreaterThan(0); } return all / lost; };
    expect(taken('span', 'fin')).toBeGreaterThan(0.6);
    expect(taken('sunbeak', 'span')).toBeLessThan(0.2);
  });

  it('names the harbor a beaten fleet of his runs to', () => {
    const g = float(game(), fleet(900, 'cascadia', '14,-1', 'fin', 3), fleet(950, 'valley', '16,-1', 'span', 6)); g.do({ kind: 'sail', fleet: 900, to: '16,-1' });
    expect(g.text).toContain('beats off the Fleet 900'); expect(ship(g, 900).hex).toBe('10,0');
    expect(g.text).toContain('The Fleet 900 runs to Port cove and lies in harbor there.');
  });

  it('Morivik outruns: at sea a slower fleet that is worth more does not catch it, and in its harbor it does', () => {
    const meet = (hex: string, mine: number, his: number, t = 'span'): Game => { const g = float(game({}, 'valley'), fleet(900, 'valley', '20,-1', t, mine, { left: 2400 }), fleet(950, 'cascadia', hex, 'fin', his)); return g.do({ kind: 'sail', fleet: 900, to: hex }); };
    const ran = meet('22,-1', 6, 3);
    expect(ran.events.some(e => e.kind === 'seaBattle')).toBe(false);
    expect(ran.text).toContain('is too fast for the Fleet 900 and slips away to a harbor.');
    expect(ship(ran, 950)).toMatchObject({ hex: '10,0', left: 0, ships: ships(951, 'fin', 3) });
    expect(ship(ran, 900).left).toBe(0);
    expect(ran.s.won + ran.s.lost).toBe(0);
    expect(meet('22,-1', 3, 6).events.some(e => e.kind === 'seaBattle')).toBe(true); // worth more itself, it stands
    expect(meet('22,-1', 6, 3, 'fin').events.some(e => e.kind === 'seaBattle')).toBe(true); // no slower than it
    const caught = float(game({}, 'valley'), fleet(900, 'valley', '12,-1', 'span', 6), fleet(950, 'cascadia', '10,0', 'fin', 3));
    expect(caught.api.sea!.fleets(caught.s).has(950)).toBe(true);
    const r = caught.api.apply(caught.s, { kind: 'sail', fleet: 900, to: '10,0' });
    expect(r.ok && r.events.some(e => e.kind === 'seaBattle')).toBe(true);
  });

  const war = (mine: number, his: number): Game => {
    const g = game(), army = { ...g.army('cascadia'), units: foot(700, 480), left: 2400 };
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'cascadia') };
    return float(g, fleet(900, 'cascadia', '0,0', 'fin', mine, { army }), fleet(950, 'valley', '9,-1', 'span', his));
  };
  it('is fought when a fleet sails at one in sight, told in numbers that add up, and drowns men who are aboard', () => {
    let drowned = 0;
    for (let seed = 0; seed < 12; seed++) {
      const g = war(7, 5);
      g.s = { ...g.s, rng: seed };
      const twin = new Game(g.api, reload(g.s));
      g.do({ kind: 'sail', fleet: 900, to: '9,-1' });
      expect(g.api.hash(twin.do({ kind: 'sail', fleet: 900, to: '9,-1' }).s)).toBe(g.api.hash(g.s));
      const { sea } = g.events.find(e => e.kind === 'seaBattle')!, [a, d] = sea!.sides, now = g.s.fleets?.find(f => f.id === 900), foe = g.s.fleets?.find(f => f.id === 950);
      expect([a.fleet, d.fleet, a.ships, d.ships, a.aboard, d.aboard]).toEqual([900, 950, 7, 5, 480, 0]);
      expect(now?.ships.length ?? 0).toBe(a.ships - a.sunk);
      expect(foe?.ships.length ?? 0).toBe(d.ships - d.sunk);
      expect(now?.army ? count(now.army) : 0).toBe(a.aboard - a.drowned);
      if (a.sunk) expect(a.drowned).toBe(Math.ceil((480 * a.sunk) / 7));
      drowned += a.drowned;
      expect(g.s.won + g.s.lost).toBe(sea!.winner === -1 ? 0 : 1);
      // Whoever lost is in a harbor of his own, and the attacker sails no farther this turn.
      if (sea!.winner === 0 && foe) expect(foe.hex).toBe('39,0');
      if (sea!.winner === 1 && now) expect(['0,0', '10,0']).toContain(now.hex);
      if (now) expect(now.left).toBe(0);
      expect(g.s.battle).toBeUndefined();
      expect(sea!.film!.hulls.at(-1)!.map(x => x.filter(h => !h).length)).toEqual([a.sunk, d.sunk]);
      expect(JSON.stringify(g.s)).not.toMatch(/film|hulls/); // the report goes to the screen and is in no save
    }
    expect(drowned).toBeGreaterThan(0);
  });

  it('a beaten fleet with no harbor to run to is lost', () => {
    const g = war(20, 1);
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-valley': 'cascadia' } };
    g.do({ kind: 'sail', fleet: 900, to: '9,-1' });
    expect(g.s.fleets!.map(f => f.id)).toEqual([900]);
  });
});

describe('water that is guarded, and the fog', () => {
  // Three rows of water; a fleet in the middle one guards all three.
  it('a voyage goes round guarded water, or stops before it', () => {
    const wide = game({ water: { ...COAST.water, ...sea(44, -3, 'open'), ...sea(45, -4, 'open'), ...sea(46, -5, 'open') } }), narrow = game();
    for (const g of [wide, narrow]) float(g, fleet(900, 'cascadia', '0,0', 'fin', 1), fleet(950, 'valley', '8,-1', 'span', 3));
    wide.do({ kind: 'sail', fleet: 900, to: '20,0' });
    expect(ship(wide, 900).hex).toBe('20,0');
    expect(wide.events[0]!.path!.some(h => ['7,-1', '8,0', '9,-1', '8,-2', '9,-2', '7,0', '8,-1'].includes(h))).toBe(false);
    narrow.do({ kind: 'sail', fleet: 900, to: '20,0' });
    expect(narrow.text).toContain('The Fleet 950 is in its way.');
    expect(ship(narrow, 900).goal).toBeUndefined();
    expect(narrow.s.fleets).toHaveLength(2); // nobody told it to attack
    expect(narrow.no({ kind: 'sail', fleet: 900, to: '20,0' })).toContain('is in the way');
  });

  it('a hidden fleet is in no answer, stops a voyage when it is met, and is never attacked by a surprise', () => {
    const g = float(game(), fleet(900, 'cascadia', '0,0', 'fin', 5), fleet(950, 'valley', '30,-1', 'span', 1)), without: CampaignState = { ...g.s, fleets: g.s.fleets!.slice(0, 1) };
    // His land is the whole coast but one hex, so take it away to have fog there.
    const blind = (s: CampaignState): CampaignState => ({ ...s, regions: { ...s.regions, 'r-cascadia': 'valley' } });
    g.s = blind(g.s);
    expect([...g.api.sea!.fleets(g.s).keys()]).toEqual([900]);
    expect([...g.api.sea!.reach(g.s, 900)]).toEqual([...g.api.sea!.reach(blind(without), 900)]);
    expect(g.api.sea!.plan(g.s, 900, '30,-1')).toEqual(g.api.sea!.plan(blind(without), 900, '30,-1'));
    g.do({ kind: 'sail', fleet: 900, to: '30,-1' });
    expect(g.events.some(e => e.kind === 'seaBattle')).toBe(false);
    expect(ship(g, 900).hex).not.toBe('30,-1');
    expect(g.api.sea!.fleets(g.s).get(950)).toMatchObject({ detail: 'full', size: 'a ship or two', carries: false });
    g.do({ kind: 'sail', fleet: 900, to: '30,-1' });
    expect(g.events.some(e => e.kind === 'seaBattle')).toBe(true);
  });

  it('a fleet sees what an army would, and never gives away what another carries', () => {
    const g = float(game(), fleet(900, 'cascadia', '20,-1', 'fin', 1), fleet(950, 'valley', '23,-1', 'span', 1, { goal: '1,-1', army: { ...game().army('valley'), id: 960, units: foot(961, 50) } }));
    const seen = g.api.sea!.fleets(g.s).get(950)!;
    expect(seen).toMatchObject({ detail: 'full', carries: true });
    expect(JSON.stringify(seen)).not.toMatch(/goal|warband|"left"/);
  });
});

describe('the real map', () => {
  const world = realWorld(), api = createCampaign(world), l = readLand(world), port = (id: string) => l.water.ports.find(p => p.id === id)!;
  const start = (faction: FactionCode): CampaignState => api.newGame({ seed: 3, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
  const from = (s: CampaignState, f: FactionCode, hex: string) => chart(l.water, hex, { faction: f, speed: 100, season: 'summer' }, h => mayEnter(l.water, s, f, h)).cost;
  const [river, bay] = ['columbia', 'golden-gate'].map(id => l.water.passages.find(p => p.id === id)!) as [typeof l.water.passages[number], typeof l.water.passages[number]];
  const give = (s: CampaignState, f: FactionCode): CampaignState => ({ ...s, towns: { ...s.towns, astoria: f } });

  it('Morivik holds the mouth of the Columbia at the start, and Aquilar the Golden Gate', () => {
    expect(api.sea!.passages(start('basin')).map(p => [p.id, p.holder])).toEqual([['columbia', 'cascadia'], ['golden-gate', 'valley']]);
    expect(l.water.ports).toHaveLength(world.movement.harbors.length);
    expect(river.inside.has(port('lewiston').hex)).toBe(true);
    expect(river.inside.has(port('multnomah').hex)).toBe(true);
    for (const id of ['sacramento', 'san-joaquin', 'feather']) for (const h of world.rivers.navigable.find(n => n.id === id)!.hexes) expect(bay.inside.has(h)).toBe(true);
  });

  it('there is no water round a mouth: with it closed nothing gets in or out, for anybody', () => {
    for (const p of [river, bay]) for (const side of [port('esquimalt').hex, [...p.inside][0]!]) {
      const all = chart(l.water, side, { faction: 'valley', speed: 100, season: 'summer' }, h => h !== p.hex).cost;
      expect([...all.keys()].filter(h => p.inside.has(h) !== p.inside.has(side))).toEqual([]);
    }
  });

  it('only the holder of a mouth passes, in both directions, and that changes with the town', () => {
    const s = start('basin'), out = port('san-diego-bay').hex, passes = (now: CampaignState, f: FactionCode): boolean[] => [from(now, f, out).has(port('lewiston').hex), from(now, f, port('lewiston').hex).has(out), from(now, f, out).has(port('carquinez').hex)];
    for (const f of FACTIONS) expect(passes(s, f), f).toEqual([f === 'cascadia', f === 'cascadia', f === 'valley']);
    for (const f of FACTIONS) expect(passes(give(s, 'basin'), f), f).toEqual([f === 'basin', f === 'basin', f === 'valley']);
    // Astoria holds out when its region falls, so the region alone opens nothing.
    expect(holds({ ...s, regions: { ...s.regions, willapa: 'basin' } }, river.port)).toBe('cascadia');
  });

  it('says who bars the way', () => {
    const g = float(new Game(api, start('southland')), fleet(900, 'southland', port('san-diego-bay').hex, 'sunbeak', 1));
    expect(g.no({ kind: 'sail', fleet: 900, to: '-27,-28' })).toBe('Morivik holds the mouth of the Columbia, and lets nobody else through.');
    expect(g.no({ kind: 'sail', fleet: 900, to: '-27,28' })).toBe('Aquilar holds the Golden Gate, and lets nobody else through.');
    expect(api.sea!.plan(g.s, 900, '-27,-28')).toBeNull();
  });

  it('tin still comes from Almadena: no ship brings it into the land of Tallas while others hold the mouth', () => {
    const s = start('basin'), of = (r: string): string => world.regions.regions.find(x => x.id === r)!.faction, tin = world.resources.ores.filter(o => o.ore === 'tin'), basin = new Set(world.regions.regions.filter(r => r.faction === 'basin').flatMap(r => r.hexes));
    expect(tin.length).toBeGreaterThan(0);
    for (const o of tin) expect(of(l.regionOf.get(o.hex)!), o.name).toBe('southland');
    // From every harbor outside the river, for Almadena who has it and Tallas who wants it, no water leads to a hex of Tallas.
    for (const f of ['southland', 'basin', 'valley'] as const) for (const p of l.water.ports) if (!river.inside.has(p.hex) && p !== river.port && (f === 'valley' || p !== bay.port) && !bay.inside.has(p.hex)) expect([...from(s, f, p.hex).keys()].filter(h => basin.has(h)), `${f} from ${p.id}`).toEqual([]);
    // With the mouth in its hands Tallas gets through, and Almadena still does not without its leave.
    expect(from(give(s, 'basin'), 'basin', port('san-diego-bay').hex).has(port('lewiston').hex)).toBe(true);
    expect([...from(give(s, 'basin'), 'southland', port('san-diego-bay').hex).keys()].filter(h => basin.has(h))).toEqual([]);
    // Nothing a ship does brings goods: an order changes nobody's coin or grain but for the price of a ship.
    const g = float(new Game(api, rich(start('southland'))), fleet(900, 'southland', port('san-diego-bay').hex, 'sunbeak', 8)), had = g.s.economy;
    g.do({ kind: 'sail', fleet: 900, to: '-33,-26' });
    expect(g.s.economy).toEqual(had);
  });

  it('Tallas builds nothing at Lewiston, and what the people there build in a harbor it has taken', () => {
    const s = rich(start('basin')), g = new Game(api, s);
    expect(g.no({ kind: 'build', harbor: 'lewiston', t: 'fin' })).toContain('has no shipwrights');
    g.s = { ...give(s, 'basin'), regions: { ...s.regions, willapa: 'basin' }, armies: s.armies.filter(a => a.faction === 'basin') };
    // Morivik has no coin here, or its new ships would be at the mouth in the same turn.
    g.s = { ...g.s, economy: { ...g.s.economy!, treasury: { ...g.s.economy!.treasury, cascadia: { coin: 0, grain: 9000 } } } };
    g.do({ kind: 'build', harbor: 'columbia-mouth', t: 'fin' });
    end(g);
    const [f] = g.s.fleets!.filter(x => x.faction === 'basin');
    g.do({ kind: 'sail', fleet: f!.id, to: port('lewiston').hex });
    expect(ship(g, f!.id).hex).toBe(port('lewiston').hex);
  });

  it('a voyage up a river costs more than one down, and Aquilar pays less', () => {
    const s = start('cascadia'), up = from(s, 'cascadia', river.hex).get(port('lewiston').hex)!, down = from(s, 'cascadia', port('lewiston').hex).get(river.hex)!, theirs = from(give(s, 'valley'), 'valley', river.hex).get(port('lewiston').hex)!;
    expect(up).toBeGreaterThan(2 * down);
    expect(theirs).toBeLessThan(up);
  });

  it('the coast from end to end takes every fleet two seasons (Eric, Dec 24)', () => {
    const outer = l.water.ports.filter(p => !l.water.passages.some(x => x.inside.has(p.hex)));
    for (const t of Object.keys(SHIPS)) {
      const speed = paceOf({ ships: ships(1, t, 1) }), far = Math.max(...outer.flatMap(a => { const { cost } = chart(l.water, a.hex, { faction: 'valley', speed, season: 'summer' }, () => true); return outer.map(b => cost.get(b.hex) ?? 0); }));
      expect(far).toBeGreaterThan(l.full);
      expect(far).toBeLessThanOrEqual(2 * l.full);
    }
  });

  it('storms strike on open and coastal water, never in a harbor, a bay or a river', () => {
    expect(l.water.ports.filter(p => exposed(l, p.hex))).toEqual([]);
    for (const h of [...river.inside, ...bay.inside]) expect(exposed(l, h)).toBe(false);
    for (const [h, k] of l.water.kinds) if (!l.water.portAt.has(h)) expect(exposed(l, h)).toBe(k !== 'sheltered');
    expect(['spring', 'summer', 'autumn'].map(x => stormOdds(l, x as 'spring', l.full))).toEqual([0, 0, 0]);
  });

  it('the summer wind is off, and would slow only ships that sail north at sea in summer', () => {
    expect(SUMMER_WIND.on).toBe(false);
    const cost = (north: boolean, season: 'summer' | 'winter', kind: 'open' | 'sheltered' | 'riverUp', on: boolean): number => price(l.water, { to: '', kind, north }, { faction: 'cascadia', speed: 100, season }, { on, percent: 150 });
    expect(cost(true, 'summer', 'open', false)).toBe(12);
    expect(cost(true, 'summer', 'open', true)).toBe(18);
    for (const x of [cost(false, 'summer', 'open', true), cost(true, 'winter', 'open', true)]) expect(x).toBe(12);
    expect(cost(true, 'summer', 'sheltered', true)).toBe(10);
    expect(cost(true, 'summer', 'riverUp', true)).toBe(18); // on a river they make twice their pace at sea
  });

  describe('the stewards', () => {
    it('build nothing while the player has no ship, and a campaign without ships has no trace of them', () => {
      const g = new Game(api, start('cascadia'));
      for (let i = 0; i < 8; i++) end(g);
      expect('fleets' in g.s || 'shipyards' in g.s).toBe(false);
    });

    it('build up to what the player has, but for Tallas, keep their ships in one harbor, and stay on their side of the mouths', () => {
      const g = float(new Game(api, start('cascadia')), fleet(4000, 'cascadia', port('elliott-bay').hex, 'fin', 8));
      const most = new Map<FactionCode, number>();
      for (let i = 0; i < 16; i++) { end(g); while (g.s.battle) g.fight(0, [0.9, 0.5]); for (const f of FACTIONS) most.set(f, Math.max(most.get(f) ?? 0, navy(g.s, f))); }
      expect(most.get('basin')).toBe(0);
      for (const f of ['valley', 'southland'] as const) {
        expect(most.get(f), f).toBeGreaterThan(0);
        expect(most.get(f), f).toBeLessThanOrEqual(Math.min(8 * SHIPS.fin!.coin, STEWARD_FLEET) * 100 + SHIPS[SHIP_LIST[f][0]!]!.coin * 100);
        const at = g.s.fleets!.filter(x => x.faction === f);
        expect(at.map(x => x.hex)).toEqual([seaPost(l, g.s, f)!.hex]);
      }
      expect(seaPost(l, g.s, 'valley')!.id).toBe('san-francisco-bay');
      expect(seaPost(l, g.s, 'southland')!.id).toBe('san-diego-bay');
      expect(seaPost(l, g.s, 'cascadia')!.id).toBe('columbia-mouth');
    });

    it('lay down nothing they cannot pay for', () => {
      const s = float(new Game(api, start('cascadia')), fleet(4000, 'cascadia', port('elliott-bay').hex, 'fin', 20)).s, broke = { ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, southland: { coin: 700, grain: 0 } } } };
      expect(layDown(l, broke, 'southland')).toBe(broke);
    });

    it('go for a fleet near their coast that they can beat, and leave a stronger one alone', () => {
      const play = (mine: number): Game => end(float(new Game(api, start('cascadia')), fleet(4000, 'cascadia', '-31,31', 'fin', mine), fleet(4100, 'valley', port('san-francisco-bay').hex, 'span', 3)));
      const small = play(2), weak = play(4), strong = play(12);
      expect(small.events.some(e => e.kind === 'seaBattle')).toBe(false);
      expect(small.text).toContain('is too fast for the Fleet 4100 and slips away.');
      expect(weak.events.find(e => e.kind === 'seaBattle')!.sea!.sides.map(x => x.fleet)).toEqual([4100, 4000]);
      expect(strong.events.some(e => e.kind === 'seaBattle')).toBe(false);
      expect(ship(strong, 4100).hex).toBe(port('san-francisco-bay').hex);
    });
  });

  it('a campaign with ships repeats exactly, saved or not, for every faction, and a turn stays quick', () => {
    let worst = 0;
    for (const faction of FACTIONS) {
      const play = (saved: boolean): string => {
        const home: Record<FactionCode, string> = { valley: 'san-francisco-bay', basin: 'lewiston', southland: 'san-diego-bay', cascadia: 'elliott-bay' }, aims = ['-31,31', '3,49', '-34,-30', '-37,0', '-10,46'];
        const s0 = rich(start(faction), 8000), me = s0.armies.find(a => a.faction === faction)!, t = (SHIP_LIST[faction][0] ?? 'fin');
        const side = new Map<number, string>(), sides = (s: CampaignState): void => { for (const f of s.fleets ?? []) for (const p of [river, bay]) { const key = f.id * 2 + (p === river ? 0 : 1), now = f.hex === p.hex ? 'mouth' : p.inside.has(f.hex) ? 'in' : 'out', was = side.get(key) ?? now; if (was !== now && holds(s, p.port) !== f.faction) throw new Error(`${f.name} got from ${was} to ${now} at ${p.name}`); side.set(key, now); } };
        const g = float(new Game(api, put(s0, me.id, { hex: port(home[faction]).hex })), fleet(4000, faction, port(home[faction]).hex, t, 12));
        for (let turn = 0; turn < 12; turn++) {
          if (saved) g.s = reload(g.s);
          const order = (o: Parameters<Game['do']>[0]): void => { if (api.apply(g.s, o).ok) g.do(o); };
          order({ kind: 'build', harbor: home[faction], t });
          for (const f of (g.s.fleets ?? []).filter(x => x.faction === faction)) {
            const near = g.s.armies.find(a => a.faction === faction && a.hex === f.hex);
            if (near) order({ kind: 'embark', army: near.id, fleet: f.id });
            const foe = [...api.sea!.fleets(g.s)].find(([, x]) => x.faction !== faction);
            order({ kind: 'sail', fleet: f.id, to: turn % 3 === 2 && foe ? foe[1].hex : aims[(turn + f.id) % aims.length]! });
            const now = g.s.fleets?.find(x => x.id === f.id);
            if (now?.army && turn % 3 === 1) { const shore = l.water.steps.get(now.hex)!.map(x => x.to).find(h => l.map.parts.has(h)); if (shore) order({ kind: 'land', fleet: now.id, to: shore }); }
          }
          const at = performance.now();
          end(g);
          worst = Math.max(worst, performance.now() - at);
          sides(g.s);
          for (let n = 0; g.s.battle; n++) { expect(n).toBeLessThan(20); g.fight(0, [0.9, 0.5]); }
        }
        return api.hash(g.s);
      };
      expect(play(true), faction).toBe(play(false));
    }
    console.log(`the longest end of turn with ships at sea: ${Math.round(worst)} ms`);
    expect(worst).toBeLessThan(2000);
  }, 120_000);

  it('every ship type is whole numbers, has a price, a crew and room, and each is built by one people', () => {
    for (const [t, x] of Object.entries(SHIPS)) { for (const n of [x.coin, x.men, x.turns, x.speed, x.hull, x.ram, x.marines, x.carries]) expect(Number.isSafeInteger(n) && n > 0).toBe(true); expect(FACTIONS.filter(f => SHIP_LIST[f].includes(t))).toHaveLength(1); expect(roomOf({ ships: ships(1, t, 2) })).toBe(2 * x.carries); }
    expect(api.sea!.ships().map(x => x.t).sort()).toEqual(Object.keys(SHIPS).sort());
    expect(SHIP_LIST.basin).toEqual([]);
  });
});
