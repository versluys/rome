// Ships (#316): building, voyages, going aboard and ashore, passage at the mouths, sea battles and the stewards' ships.
import { afterEach, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { layDown, navy, seaPost } from '../../src/campaign/admirals';
import { buildable, canBuild } from '../../src/campaign/fleets';
import { readLand } from '../../src/campaign/land';
import { PRIZE_HULL, REFIT, SEA_OWN, SEA_STROKE, STEWARD_FLEET, STORM, SUMMER_WIND } from '../../src/campaign/rules';
import { clash } from '../../src/campaign/seabattle';
import { CRAFT } from '../../src/naval/ships';
import { paceOf, roomOf, SHIP_LIST, SHIPS, worthOf } from '../../src/campaign/ships';
import { chart, holds, mayEnter, price } from '../../src/campaign/water';
import { exposed, stormOdds } from '../../src/campaign/weather';
import { FACTIONS, type CampaignFleet, type CampaignState, type CampaignUnit, type Ship } from '../../src/shared/campaign';
import type { FactionCode, WaterKind } from '../../src/shared/hexmap';
import { count, fed, Game, mainOnly, put, realWorld, reload, row, small, warlike, type Small } from './world';

/** A scene without wars does not end them for the next one. */
afterEach(() => warlike('middle'));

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
    const g = game(), { coin } = g.s.economy!.treasury.cascadia!, men = g.s.economy!.men['r-cascadia']!;
    g.do({ kind: 'build', harbor: 'west', t: 'fin' });
    expect(coin - g.s.economy!.treasury.cascadia!.coin).toBe(SHIPS.fin!.coin);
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

  describe('the run for harbor', () => {
    const run = (g: Game) => g.api.sea!.refuge!(g.s, 900);
    it('names the harbor or the sheltered water, and the way is the one the order takes', () => {
      const g = lone('14,-1'), r = run(g)!;
      expect(r).toMatchObject({ to: '10,0', name: 'Port cove' });
      expect(r.plan).toEqual(g.api.sea!.plan(g.s, 900, '10,0'));
      expect(r.plan.storms![0]).toBeLessThan(g.api.sea!.storm!(g.s, 900) / 5);
      g.do({ kind: 'sail', fleet: 900, to: r.to });
      expect(ship(g, 900).hex).toBe('10,0');
      expect(run(g)).toBeNull(); // it lies safe
      const bay = (hex: string) => run(at(float(game({ water: { ...COAST.water, [hex]: 'sheltered' } }), fleet(900, 'cascadia', '14,-1', 'span', 3))));
      expect(bay('16,0')).toMatchObject({ to: '16,0', name: 'the sheltered water in the Seat cascadia region' });
      expect(bay('17,0')!.to).toBe('10,0'); // of two that are as safe, a harbor of his own, where ships are mended
    });

    it('is not the nearest one when the way to that is longer out at sea', () => {
      // Cove is 6 hexes away over the sea. East lies a bay whose harbor is 12 away, but only 3 of those are out at sea.
      const water = { ...sea(20, -1, 'coastal'), '10,0': 'coastal', ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`${20 + i},-1`, 'sheltered'])), '29,0': 'sheltered' } as Record<string, WaterKind>;
      const g = at(float(game({ water, towns: [{ id: 'cove', name: 'Cove', hex: '10,0' }], harbors: [{ id: 'cove', hex: '10,0', town: 'cove' }, { id: 'far', hex: '29,0' }] }), fleet(900, 'cascadia', '16,-1', 'span', 3)));
      const cost = (to: string): number => g.api.sea!.reach(g.s, 900).get(to)!, { to, plan } = run(g)!;
      expect(to).toBe('29,0');
      expect(cost(to)).toBeGreaterThan(cost('10,0'));
      expect(plan.storms![0]).toBeLessThan(g.api.sea!.plan(g.s, 900, '10,0')!.storms![0]!);
    });

    it('may take more than one turn, and the goal is kept', () => {
      const g = at(float(game({ rules: { allowance: 1 } }), fleet(900, 'cascadia', '20,-1', 'span', 3, { left: 100 }))), r = run(g)!;
      expect(r.to).toBe('10,0');
      expect(r.plan.stops.length).toBeGreaterThan(1);
      g.do({ kind: 'sail', fleet: 900, to: r.to });
      expect(g.s.fleets?.find(f => f.id === 900)?.goal ?? '10,0').toBe('10,0');
    });

    it('no other place he can sail to is safer, wherever the fleet lies on the real map', () => {
      const api = createCampaign(realWorld()), l = readLand(realWorld()), s0 = api.newGame({ seed: 3, faction: 'cascadia' }), out = [...l.water.kinds.keys()].filter(h => exposed(l, h)), calm = (x: readonly number[] = []): number => x.reduce((n, y) => n * (1 - y / 100), 1);
      for (let i = 0; i < out.length; i += 97) for (const left of [2400, 200]) {
        const s: CampaignState = { ...s0, turn: WINTER, nextId: 5000, fleets: [fleet(900, 'cascadia', out[i]!, 'fin', 2, { left })] }, r = api.sea!.refuge!(s, 900)!;
        expect(exposed(l, r.to)).toBe(false);
        expect(r.plan).toEqual(api.sea!.plan(s, 900, r.to));
        for (const p of l.water.ports) { const way = api.sea!.harbors(s).some(h => h.hex === p.hex) && api.sea!.plan(s, 900, p.hex); if (way && way.hexes.at(-1) === p.hex) expect(calm(r.plan.storms), `${out[i]} to ${p.name}`).toBeGreaterThanOrEqual(calm(way.storms) - 1e-9); }
      }
    });

    it('speaks only of what he knows, and is no answer for others', () => {
      const g = lone('14,-1'), hide = (s: CampaignState): CampaignState => ({ ...s, regions: { ...s.regions, 'r-cascadia': 'valley' }, towns: { cove: 'cascadia' }, armies: s.armies.filter(a => a.faction !== 'cascadia') });
      const alone: CampaignState = { ...hide(g.s), fleets: [fleet(900, 'cascadia', '34,-1', 'span', 3)] }, with950: CampaignState = { ...alone, fleets: [...alone.fleets!, fleet(950, 'valley', '18,-1', 'span', 9)] };
      expect(g.api.sea!.fleets(with950).has(950)).toBe(false);
      expect(g.api.sea!.refuge!(with950, 900)).toEqual(g.api.sea!.refuge!(alone, 900)); // a fleet he cannot see changes nothing
      const seen: CampaignState = { ...g.s, fleets: [...g.s.fleets!, fleet(950, 'valley', '11,-1', 'span', 9)] };
      expect(g.api.sea!.refuge!(seen, 900)?.to).not.toBe('10,0'); // one he sees bars the way
      expect(g.api.sea!.refuge!(seen, 950)).toBeNull();
      // A harbor he has not found is not offered, though it is nearer than his own: Aquilar has never seen the Nook.
      const nook = (faction: FactionCode) => at(float(game({ harbors: [...COAST.harbors!.filter(h => h.id !== 'cove'), { id: 'nook', hex: '8,0' }] }, faction), fleet(900, faction, '22,-1', 'span', 3))), far = nook('valley');
      expect(far.api.sea!.harbors(far.s).some(h => h.id === 'nook')).toBe(false);
      expect(run(far)!.name).toBe('Port east');
      expect(run(nook('cascadia'))!.name).toBe('Port nook');
    });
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

  const sent = (more: object = {}) => (g: Game): object => ({ kind: 'embark', army: g.army('cascadia').id, fleet: 900, ...more });

  it('is refused without room, at sea, and for units that are not its own', () => {
    const g = carried(), no = (s: CampaignState, more: object = {}): string => { const h = new Game(g.api, s); return h.no(sent(more)(g) as never); };
    expect(no({ ...g.s, fleets: [fleet(900, 'cascadia', '0,0', 'fin', 3)] })).toBe('The Fleet 900 has room for 480 men. The army of Captain Brennic has 600.');
    expect(no({ ...g.s, fleets: [fleet(900, 'cascadia', '4,-1', 'fin', 10)] })).toBe('The Fleet 900 lies at sea, where no army can walk. Bring it to a harbor or a coast first.');
    expect(no({ ...g.s, fleets: [fleet(900, 'cascadia', '0,0', 'fin', 4, { army: { ...g.army('cascadia'), id: 4000, units: foot(4001, 100) } })] })).toBe('The Fleet 900 has room for 640 men, and 100 are aboard already. The army of Captain Brennic has 600.');
    expect(no(g.s, { units: [1] })).toContain('Not all of those units');
    expect(no(g.s, { units: [] })).toBe('Pick at least one unit.');
    expect(g.no({ kind: 'land', fleet: 900, to: '0,0' })).toBe('The Fleet 900 carries no army.');
  });

  it('a part of it goes aboard and the others stay, and a second group joins the men aboard (Eric, Dec 25)', () => {
    const g = carried(), id = g.army('cascadia').id, two = [...foot(700, 300), ...foot(720, 250)];
    g.s = put({ ...g.s, fleets: [fleet(900, 'cascadia', '0,0', 'fin', 3)] }, id, { units: two });
    const all = g.army('cascadia').units.map(u => u.id), first = all.slice(0, 1), men = (ids: readonly number[]): number => two.filter(u => ids.includes(u.id)).reduce((n, u) => n + u.men, 0);
    g.do({ kind: 'embark', army: id, fleet: 900, units: first });
    expect(ship(g, 900).army!.units.map(u => u.id)).toEqual(first);
    expect(g.s.armies.find(a => a.id === id)!.units.map(u => u.id)).toEqual(all.slice(1));
    const next = all.slice(1, 2);
    g.do({ kind: 'embark', army: id, fleet: 900, units: next });
    expect(ship(g, 900).army!.units.map(u => u.id)).toEqual([...first, ...next]);
    expect(count(ship(g, 900).army!)).toBe(men([...first, ...next]));
    expect(g.text).toContain('and joins the army of');
    expect(new Set([...g.s.armies.filter(a => a.faction === 'cascadia'), ship(g, 900).army!].flatMap(a => a.units).map(u => u.id)).size).toBe(all.length);
  });

  it('marches to a fleet in another hex and goes aboard when it is there', () => {
    const g = carried(), id = g.army('cascadia').id;
    g.s = put(g.s, id, { hex: '2,0' });
    g.do({ kind: 'embark', army: id, fleet: 900 });
    expect(g.s.armies.some(a => a.id === id)).toBe(false);
    expect(ship(g, 900).army!.id).toBe(id);
    const far = carried();
    far.s = put(far.s, id, { hex: '3,0', left: 100 });
    far.do({ kind: 'embark', army: id, fleet: 900 });
    expect(far.s.armies.find(a => a.id === id)).toMatchObject({ boards: 900 });
    end(far);
    expect(ship(far, 900).army!.id).toBe(id);
  });

  it('waits beside the fleet with too little of the season left, and goes aboard next turn unless it is told otherwise', () => {
    const g = carried(), id = g.army('cascadia').id;
    g.s = put(g.s, id, { left: 99 });
    g.do({ kind: 'embark', army: id, fleet: 900 });
    expect(g.s.armies.find(a => a.id === id)).toMatchObject({ hex: '0,0', left: 99, boards: 900 });
    expect(g.text).toContain('goes aboard next turn');
    const waits = g.s;
    end(g);
    expect(ship(g, 900)).toMatchObject({ left: 2300, army: { id, left: 2300 } });
    const stop = new Game(g.api, waits);
    stop.do({ kind: 'halt', army: id });
    end(stop);
    expect(stop.s.armies.find(a => a.id === id)!.boards).toBeUndefined();
    const gone = new Game(g.api, waits);
    gone.do({ kind: 'sail', fleet: 900, to: '30,0' });
    expect(gone.s.armies.find(a => a.id === id)!.boards).toBeUndefined();
    expect(ship(gone, 900).army).toBeUndefined();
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

  it('is the same for the same seed, and nearly always costs both sides', () => {
    expect(fight(11)).toEqual(fight(11));
    const all = Array.from({ length: 200 }, (_, i) => fight(i * 7919));
    expect(new Set(all.map(c => JSON.stringify(c))).size).toBeGreaterThan(190);
    for (const i of [0, 1] as const) expect(all.filter(c => worthOf({ ships: c.fleets[i] }) < [3 * SHIPS.sunbeak!.coin, 6 * SHIPS.fin!.coin][i]! * 100).length).toBeGreaterThan(150);
    expect(all.every(c => c.fleets.flat().every(x => Number.isSafeInteger(x.hull) && x.hull > 0))).toBe(true);
  });

  const wins = (a: Ship[], b: Ship[]): number => Array.from({ length: 400 }, (_, i) => clash({ ships: a }, { ships: b }, i * 7919 + 1).winner).filter(w => w === 0).length / 4;
  const won = (a: string, n: number, b: string, m: number): number => wins(ships(1, a, n), ships(50, b, m));

  it('is won about as often as the same battle fought in src/naval (#379)', () => {
    // How many of a hundred the first won with the computer on both sides, 200 battles for each line: settling/sea.ts measures them again. With the ships, and the flight of a beaten fleet, of the evening of Dec 28.
    const FOUGHT = [['span', 4, 'sunbeak', 4, 0], ['span', 4, 'sunbeak', 3, 11], ['span', 5, 'sunbeak', 3, 47], ['span', 8, 'sunbeak', 5, 31], ['span', 3, 'sunbeak', 2, 21], ['span', 4, 'sunbeak', 2, 92], ['fin', 4, 'sunbeak', 3, 3], ['fin', 6, 'sunbeak', 3, 49], ['fin', 8, 'sunbeak', 4, 36], ['fin', 4, 'span', 4, 36], ['fin', 6, 'span', 6, 52], ['fin', 7, 'span', 7, 42], ['fin', 4, 'span', 3, 76], ['sunbeak', 8, 'span', 6, 100]] as const;
    for (const [a, n, b, m, fought] of FOUGHT) expect(Math.abs(won(a, n, b, m) - fought), `${n} ${a} against ${m} ${b}`).toBeLessThan(20);
    expect(won('fin', 10, 'fin', 10)).toBeGreaterThan(40); expect(won('fin', 10, 'fin', 10)).toBeLessThan(60);
    expect(won('fin', 20, 'fin', 10)).toBeGreaterThan(95);
  });

  it('knows the Sunbeak as the battle has her: a strong hull, more marines and a high deck (#379)', () => {
    const { hull, men, climb } = CRAFT.sunbeak;
    expect(SEA_OWN).toEqual({ sunbeak: { hull, held: Math.floor(SHIPS.sunbeak!.marines / climb) } }); expect(men).toBe(2 * SHIPS.sunbeak!.marines);
    for (const t of ['span', 'fin'] as const) expect(CRAFT[t], t).toMatchObject({ hull: SHIPS[t]!.hull, men: 2 * SHIPS[t]!.marines, climb: 1 });
  });

  it('is hardly ever a draw', () => {
    for (const [a, n, b, m] of [['sunbeak', 4, 'fin', 8], ['sunbeak', 8, 'sunbeak', 8], ['fin', 8, 'fin', 8]] as const) expect(Array.from({ length: 300 }, (_, i) => clash({ ships: ships(1, a, n) }, { ships: ships(50, b, m) }, i * 7919 + 1)).filter(c => c.winner === -1).length, `${n} ${a} against ${m} ${b}`).toBeLessThan(9);
  });

  it('a bigger or a fresher fleet never does worse, also with more squadrons than the played battle takes', () => {
    // The same dice for both, and 3 in 100 for what they cannot tell.
    for (const [a, b] of [['span', 'sunbeak'], ['fin', 'span'], ['sunbeak', 'fin']] as const) {
      for (const n of [6, 7, 8, 9, 10]) expect(won(a, n + 1, b, 8), `${n + 1} ${a}`).toBeGreaterThanOrEqual(won(a, n, b, 8) - 3);
      for (const hull of [20, 40, 60, 80]) expect(wins(ships(1, a, 5, hull + 20), ships(50, b, 5)), `${a} at ${hull + 20}`).toBeGreaterThanOrEqual(wins(ships(1, a, 5, hull), ships(50, b, 5)) - 3);
    }
  });

  it('goes each navy its own way: the ram wins the charge, the marines what comes after it', () => {
    // Coin's worth one whole squadron destroys in a round, for each coin it cost, by the rule with a luck of 100, between as many of each.
    const hit = (a: string, b: string, charge: boolean): number => { const me = SHIPS[a]!, of = SHIPS[b]!, he = { hull: of.hull, marines: of.marines, ...(SEA_OWN[b] && { hull: SEA_OWN[b].hull, marines: SEA_OWN[b].held }) }; return Math.min(100, (SEA_STROKE.ram * (charge ? 1 : SEA_STROKE.later / 100) * me.ram) / he.hull + (charge ? 0 : (SEA_STROKE.board * me.marines ** 3) / 100 / he.marines)); };
    const does = (a: string, b: string, charge: boolean): number => ((SEA_STROKE.lands + SEA_STROKE.quick * (SHIPS[a]!.speed - SHIPS[b]!.speed)) * hit(a, b, charge) * SHIPS[b]!.coin) / SHIPS[a]!.coin;
    expect(does('sunbeak', 'span', true)).toBeGreaterThan(2 * does('span', 'sunbeak', true));
    expect(does('span', 'sunbeak', false)).toBeGreaterThan(does('sunbeak', 'span', false));
    // A Span Galley that gets hold of a Fin Boat takes nearly all of it. One alone does not take a Sunbeak any more (Dec 28), whose deck is high: it needs others beside it.
    expect(hit('span', 'fin', false)).toBeGreaterThan(95);
    expect(hit('span', 'sunbeak', false)).toBeGreaterThan(25); expect(hit('span', 'sunbeak', false)).toBeLessThan(50);
    // A Fin Boat strikes four times as often, and does little each time.
    expect(hit('fin', 'span', false)).toBeLessThan(25);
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
    // Her ram sinks Span Galleys. Fought she takes hardly any of them, and settled too.
    expect(taken('sunbeak', 'span')).toBeLessThan(0.1);
  });

  it('names the harbor a beaten fleet of his runs to', () => {
    const g = float(game(), fleet(900, 'cascadia', '14,-1', 'fin', 4), fleet(950, 'valley', '16,-1', 'span', 6)); g.do({ kind: 'sail', fleet: 900, to: '16,-1' });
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
    expect(r.ok && r.state.seaBattle?.defenders).toEqual([950]); // it waits for him (#379)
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
      expect(now?.ships.length ?? 0).toBe(a.ships - a.sunk + (a.prizes ?? 0));
      expect(foe?.ships.length ?? 0).toBe(d.ships - d.sunk + (d.prizes ?? 0));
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

describe('a fleet that is split', () => {
  const ids = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i), WINTER = 4;
  const alone = (n = 5, more: Partial<CampaignFleet> = {}, t = 'fin', hex = '20,-1'): Game => float(game(), fleet(900, 'cascadia', hex, t, n, more));
  /** Every squadron of a fleet on its own, by the order. */
  const single = (g: Game, id: number): Game => { for (const x of ship(g, id).ships.slice(1)) g.do({ kind: 'detach', fleet: id, ships: [x.id] }); return g; };

  it('is two fleets in the same hex, with the season it has left and not a point more', () => {
    const g = alone(5, { left: 700, goal: '30,-1' }), before = g.s;
    g.do({ kind: 'detach', fleet: 900, ships: [902, 904] });
    expect(g.s.fleets).toEqual([{ ...ship({ s: before } as Game, 900), ships: [901, 903, 905].map(id => ({ id, t: 'fin', name: `fin ${id}`, hull: 100 })) }, { id: 5000, faction: 'cascadia', name: 'Morivik fleet', hex: '20,-1', left: 700, ships: [902, 904].map(id => ({ id, t: 'fin', name: `fin ${id}`, hull: 100 })) }]);
    expect(g.events).toEqual([{ kind: 'sailed', hex: '20,-1', fleet: 5000, text: '2 squadrons leave the Fleet 900. The Morivik fleet lies beside it.' }]);
    expect([...g.api.sea!.reach(g.s, 5000)]).toEqual([...g.api.sea!.reach(before, 900)]);
    expect(g.api.sea!.storm!({ ...g.s, turn: WINTER }, 5000)).toBe(g.api.sea!.storm!({ ...before, turn: WINTER }, 900));
    // The same lookouts in the same place see the same, and the same crews eat the same.
    expect(g.api.ground(g.s)).toEqual(g.api.ground(before));
    expect(g.api.realm(g.s).grain).toEqual(g.api.realm(before).grain);
    expect(g.api.hash(new Game(g.api, reload(before)).do({ kind: 'detach', fleet: 900, ships: [902, 904] }).s)).toBe(g.api.hash(g.s));
  });

  it('is refused in words', () => {
    const g = alone(3), army = { ...g.army('cascadia'), units: foot(700, 330) };
    float(g, fleet(950, 'valley', '22,-1', 'span', 2));
    expect(g.no({ kind: 'detach', fleet: 900, ships: [] })).toBe('Pick at least one squadron.');
    expect(g.no({ kind: 'detach', fleet: 900, ships: [901, 901] })).toBe('Not all of those squadrons are in the Fleet 900.');
    expect(g.no({ kind: 'detach', fleet: 900, ships: [951] })).toBe('Not all of those squadrons are in the Fleet 900.');
    expect(g.no({ kind: 'detach', fleet: 900, ships: [901, 902, 903] })).toBe('At least one squadron has to stay with the Fleet 900.');
    expect(g.no({ kind: 'detach', fleet: 950, ships: [951] })).toContain('is not yours to command');
    expect(g.no({ kind: 'detach', fleet: 1, ships: [951] })).toBe('That fleet is no more.');
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.id !== army.id), fleets: g.s.fleets!.map(f => (f.id === 900 ? { ...f, army } : f)) };
    expect(g.no({ kind: 'detach', fleet: 900, ships: [901] })).toBe('The army of Captain Brennic aboard has 330 men, and the squadrons that stay have room for 320.');
  });

  it('leaves the army aboard with the old fleet, and both sail their own way', () => {
    const g = alone(5), army = { ...g.army('cascadia'), units: foot(700, 330) };
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.id !== army.id), fleets: g.s.fleets!.map(f => ({ ...f, army })) };
    g.do({ kind: 'detach', fleet: 900, ships: [901, 902] }).do({ kind: 'sail', fleet: 5000, to: '25,-1' });
    expect(count(ship(g, 900).army!)).toBe(330);
    expect(ship(g, 5000)).toMatchObject({ hex: '25,-1', left: 2400 - 5 * 17 });
    expect(ship(g, 5000).army).toBeUndefined();
    expect(ship(g, 900)).toMatchObject({ hex: '20,-1', left: 2400 });
  });

  it('joins again with the order to sail where it lies, and nobody wins a point by it', () => {
    const g = alone(5, { left: 700 }), before = g.s;
    g.do({ kind: 'detach', fleet: 900, ships: [902, 904] }).do({ kind: 'sail', fleet: 5000, to: '20,-1' });
    expect(g.s.fleets).toEqual(before.fleets);
    expect(g.text).toBe('The Morivik fleet joins the Fleet 900.');
    // Out and back: together they are as tired as the part that has sailed, whoever joins whom.
    g.do({ kind: 'detach', fleet: 900, ships: [902] }).do({ kind: 'sail', fleet: 5001, to: '25,-1' }).do({ kind: 'sail', fleet: 5001, to: '20,-1' });
    expect(g.s.fleets).toEqual([{ ...before.fleets![0]!, left: 700 - 10 * 17 }]);
  });

  it('a new squadron joins the part in its harbor that is not about to sail, the oldest first', () => {
    const lay = (goal: boolean): Game => { const g = alone(3, {}, 'fin', '0,0').do({ kind: 'detach', fleet: 900, ships: [902] }).do({ kind: 'detach', fleet: 900, ships: [903] }); if (goal) g.s = { ...g.s, fleets: g.s.fleets!.map(f => (f.id === 900 ? { ...f, goal: '1,0' } : f)) }; return g.do({ kind: 'build', harbor: 'west', t: 'fin' }).do({ kind: 'endTurn' }); };
    const sizes = (g: Game): number[] => [900, 5000, 5001].map(id => ship(g, id).ships.length);
    expect(sizes(lay(false))).toEqual([2, 1, 1]);
    expect(sizes(lay(true))).toEqual([1, 2, 1]);
  });

  describe('dodges no storm', () => {
    const RUNS = Array.from({ length: 400 }, (_, i) => i * 7919 + 1);
    const winter = (g: Game, rng: number): Game => { g.s = { ...g.s, turn: WINTER, rng }; return g; };
    const hull = (g: Game, some?: readonly number[]): number => (g.s.fleets ?? []).flatMap(f => f.ships).reduce((n, x) => n + (!some || some.includes(x.id) ? x.hull : 0), 0);

    it('a fleet that lets one squadron spend the season for all is struck as often as one that waited', () => {
      // 901 sails out and back until nothing of the season is left. The others join it, and have nothing left to lie out there with.
      const play = (trick: boolean, rng: number): Game => {
        const g = winter(alone(5, {}, 'sunbeak'), rng), old = (id: number): boolean => !!g.s.fleets?.some(f => f.id === id);
        for (const far of trick ? [10, 10, 10, 10, 8] : []) {
          const id = g.s.nextId;
          if (!old(900) || ship(g, 900).ships.length < 2 || !ship(g, 900).ships.some(x => x.id === 901)) break;
          g.do({ kind: 'detach', fleet: 900, ships: [901] });
          for (const to of [`${20 + far},-1`, '20,-1']) if (old(id)) g.do({ kind: 'sail', fleet: id, to });
        }
        return end(g);
      };
      const hit = (trick: boolean): number => RUNS.slice(0, 200).filter(rng => hull(play(trick, rng), ids(902, 4)) < 400).length / 200, [waited, tricked] = [hit(false), hit(true)];
      expect(Math.abs(waited - STORM.percent / 100)).toBeLessThan(0.1);
      expect(tricked).toBeGreaterThan(0.38); // the same danger in five parts comes to 47 in 100
    });

    it('two that join are both as old as the one that sailed: the other has waited out at sea', () => {
      const met = RUNS.map(rng => { const g = winter(float(game(), fleet(900, 'cascadia', '20,-1', 'sunbeak', 4), fleet(950, 'cascadia', '20,-1', 'sunbeak', 1, { left: 0 })), rng); return g.do({ kind: 'sail', fleet: 950, to: '20,-1' }); });
      const share = met.filter(g => hull(g, ids(901, 4)) < 400).length / RUNS.length;
      expect(Math.abs(share - STORM.percent / 100)).toBeLessThan(0.08);
      expect(met.every(g => hull(g, [951]) === 100 && g.s.fleets!.length === 1 && g.s.fleets![0]!.left === 0)).toBe(true);
      const safe = winter(float(game(), fleet(900, 'cascadia', '0,0', 'sunbeak', 4), fleet(950, 'cascadia', '0,0', 'sunbeak', 1, { left: 0 })), 1), { rng } = safe.s;
      expect(safe.do({ kind: 'sail', fleet: 950, to: '0,0' }).s.rng).toBe(rng);
    });

    it('in single squadrons it loses as much as in one piece, lying out there and on a voyage', () => {
      const runs = RUNS.slice(0, 200), lost = (split: boolean, sails: boolean): number => runs.reduce((n, rng) => { const g = winter(alone(6, { left: sails ? 1000 : 2400 }, 'fin', '4,-1'), rng); if (split) single(g, 900); if (sails) for (const { id } of [...g.s.fleets!]) g.do({ kind: 'sail', fleet: id, to: '38,-1' }); else end(g); return n + 600 - hull(g); }, 0) / (600 * runs.length);
      for (const sails of [false, true]) { const [one, many] = [lost(false, sails), lost(true, sails)]; expect(one).toBeGreaterThan(0.05); expect(Math.abs(one - many)).toBeLessThan(0.06); }
    });

    it('fleets that lie in one hex have one weather: the storm takes them all or none', () => {
      const struck = RUNS.map(rng => { const g = end(single(winter(alone(5, {}, 'sunbeak'), rng), 900)); return ids(901, 5).filter(id => hull(g, [id]) < 100).length; });
      expect(new Set(struck)).toEqual(new Set([0, 5]));
      expect(Math.abs(struck.filter(n => n).length / RUNS.length - STORM.percent / 100)).toBeLessThan(0.08);
    });
  });

  describe('is caught like a whole one', () => {
    /** The player is Aquilar with a fleet at 18,-1, and Morivik's lies at 22,-1. */
    const hunt = (mine: number, his: number, seed: number, split: boolean, t = 'fin'): Game => {
      const g = float(game({}, 'valley'), fleet(900, 'valley', '18,-1', 'span', mine), fleet(950, 'cascadia', '22,-1', t, his));
      g.s = { ...g.s, rng: seed, nextId: 6000, ...(split && { fleets: [ship(g, 900), ...ship(g, 950).ships.map((x, i) => ({ ...ship(g, 950), id: i ? 5000 + i : 950, name: `Part ${i}`, ships: [x] }))] }) };
      return g;
    };
    const afloat = (g: Game, f: FactionCode): Ship[] => g.s.fleets!.filter(x => x.faction === f).flatMap(x => x.ships).sort((a, b) => a.id - b.id);

    it('those in one hex fight as one: the same dice, the same battle', () => {
      for (let seed = 0; seed < 40; seed++) {
        const [whole, parts] = [false, true].map(split => hunt(5, 6, seed, split).do({ kind: 'sail', fleet: 900, to: '22,-1' })) as [Game, Game], [a, b] = [whole, parts].map(g => g.events.find(e => e.kind === 'seaBattle')!.sea!) as [NonNullable<typeof whole.events[number]['sea']>, NonNullable<typeof whole.events[number]['sea']>];
        expect(b.film).toEqual(a.film);
        expect([a.sides.map(x => x.fleets), b.sides.map(x => x.fleets)]).toEqual([[undefined, undefined], [undefined, [950, 5001, 5002, 5003, 5004, 5005]]]); // every fleet that fought is told
        expect([b.winner, b.rounds, b.sides.map(x => [x.ships, x.sunk])]).toEqual([a.winner, a.rounds, a.sides.map(x => [x.ships, x.sunk])]);
        for (const f of ['valley', 'cascadia'] as const) expect(afloat(parts, f)).toEqual(afloat(whole, f));
        expect(new Set(parts.s.fleets!.filter(f => f.faction === 'cascadia').map(f => f.hex)).size).toBeLessThanOrEqual(1); // beaten, they run together
        expect([parts.s.won, parts.s.lost]).toEqual([whole.s.won, whole.s.lost]);
      }
      expect(hunt(5, 3, 1, true).do({ kind: 'sail', fleet: 900, to: '22,-1' }).text).toContain('The Part 0, the Part 1 and the Part 2 are too fast for the Fleet 900 and slip away to a harbor.');
      expect(hunt(5, 6, 1, true).do({ kind: 'sail', fleet: 900, to: '22,-1' }).text).toContain('The Part 1, the Part 2, the Part 3, the Part 4 and the Part 5 fight beside the Part 0.');
    });

    it('single squadrons do not slip away from a fleet that all of them together would have to fight', () => {
      expect(hunt(6, 8, 1, true).do({ kind: 'sail', fleet: 900, to: '22,-1' }).events.some(e => e.kind === 'seaBattle')).toBe(true);
    });

    it('attacks in waves are worse than one attack of all, so nobody splits to strike more often', () => {
      const does = (parts: readonly number[]): number => { let lost = 0, sunk = 0; for (let i = 0; i < 200; i++) { let foe = ships(500, 'span', 8), n = i * 7919; for (const p of parts) { if (!foe.length) break; const { fleets } = clash({ ships: ships(1, 'sunbeak', p) }, { ships: foe }, n += 104729); lost += p * SHIPS.sunbeak!.coin * 100 - worthOf({ ships: fleets[0] }); sunk += worthOf({ ships: foe }) - worthOf({ ships: fleets[1] }); foe = [...fleets[1]]; } } return sunk / lost; };
      const one = does([5]);
      expect(does([3, 2])).toBeLessThan(0.75 * one);
      expect(does([1, 1, 1, 1, 1])).toBeLessThan(0.5 * one);
    });

    it('each part loses the men who were on its own squadrons', () => {
      let drowned = 0;
      for (let seed = 0; seed < 20; seed++) {
        const g = hunt(8, 6, seed, true, 'sunbeak'), aboard = (id: number, n: number) => ({ ...game().army('cascadia'), id, units: [{ id: id + 1, t: 'warband', name: 'Foot', men: n }] });
        g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'cascadia'), nextId: 8000, fleets: g.s.fleets!.map(f => (f.id === 950 ? { ...f, army: aboard(7000, 90) } : f.id === 5001 ? { ...f, army: aboard(7100, 95) } : f)) };
        g.do({ kind: 'sail', fleet: 900, to: '22,-1' });
        const { sides: [, d] } = g.events.find(e => e.kind === 'seaBattle')!.sea!, left = [950, 5001].map(id => g.s.fleets!.find(f => f.id === id)?.army).reduce((n, a) => n + (a ? count(a) : 0), 0);
        expect(d.aboard).toBe(185);
        if (g.s.fleets!.some(f => f.faction === 'cascadia')) expect(left).toBe(185 - d.drowned);
        drowned += d.drowned;
      }
      expect(drowned).toBeGreaterThan(0);
    });

    it('parts that guard each other can be attacked, one hex after the other', () => {
      // In a dead end two hexes wide, every hex beside one part is guarded by the other as well.
      const world = { water: { '9,0': 'coastal', '10,0': 'coastal', '10,-1': 'coastal', ...sea(9, 0, 'coastal') } as Record<string, WaterKind>, harbors: [{ id: 'west', hex: '0,0' }], towns: [] };
      const g = float(game(world), fleet(900, 'cascadia', '4,0', 'fin', 5), fleet(950, 'valley', '10,0', 'span', 1), fleet(960, 'valley', '10,-1', 'span', 1)), reach = g.api.sea!.reach(g.s, 900);
      expect([reach.has('10,0'), reach.has('10,-1')]).toEqual([true, true]);
      expect(g.api.sea!.plan(g.s, 900, '10,0')!.hexes.at(-1)).toBe('9,0');
      expect(reach.has('9,0')).toBe(false); // it goes there to fight and for nothing else
      g.do({ kind: 'sail', fleet: 900, to: '10,0' });
      expect(g.events.some(e => e.kind === 'seaBattle')).toBe(true);
    });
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

  it('Sunbeaks take bronze from the stores the harbor can draw on, and are refused without it', () => {
    const store = (s: CampaignState, bronze: number): CampaignState => ({ ...s, economy: { ...s.economy!, stores: { 'capital:bernardino': { bronze } } } }), need = SHIPS.sunbeak!.bronze!;
    const g = new Game(api, store(rich(start('southland')), need + 3)), build = { kind: 'build', harbor: 'san-diego-bay', t: 'sunbeak' } as const, offer = () => api.sea!.harbors(g.s).find(h => h.id === 'san-diego-bay')!.offers![0]!;
    expect(offer()).toMatchObject({ t: 'sunbeak', bronze: need, ok: true });
    g.do(build);
    expect(g.s.economy!.stores).toEqual({ 'capital:bernardino': { bronze: 3 } });
    expect(offer().ok).toBe(`It takes ${need} bronze, and Coronado can draw on 3.`);
    expect(g.no(build)).toBe(offer().ok);
    // An island no road reaches is told of the men it lacks first: bronze would not help it.
    const few = store(rich(start('southland')), 40);
    expect(new Game(api, { ...few, economy: { ...few.economy!, men: { ...few.economy!.men, avalon: 100 } } }).no({ kind: 'build', harbor: 'avalon', t: 'sunbeak' })).toBe('It takes 120 men, and the region has 100.');
    // The others' ships need none.
    for (const t of ['fin', 'span']) expect(SHIPS[t]!.bronze).toBeUndefined();
  });

  it('a navy of Sunbeaks brings copper over the sea, and without one hardly any comes', () => {
    warlike('never'); // nobody makes war on a player who only builds (#342), this is about copper
    /** Loads for Almadena by sea in five years, when its player lays down so many squadrons a year. */
    const loads = (each: number): number => {
      const g = new Game(api, start('southland')), seen = new Set<number>();
      for (let i = 0; i < 20; i++) {
        g.s = { ...g.s, economy: { ...fed(g.s).economy!, treasury: { ...fed(g.s).economy!.treasury, southland: { coin: 5000, grain: 100_000 } } } };
        if (i % 4 === 0) for (let k = 0; k < each; k++) if (api.sea!.harbors(g.s).find(h => h.id === 'san-diego-bay')!.offers![0]!.ok === true) g.do({ kind: 'build', harbor: 'san-diego-bay', t: 'sunbeak' });
        end(g);
        for (const c of g.s.economy!.caravans ?? []) if (c.to === 'southland' && c.ship) seen.add(c.id);
      }
      return seen.size;
    };
    expect(loads(0)).toBeLessThanOrEqual(2);
    expect(loads(1)).toBeGreaterThanOrEqual(6);
  });

  /** A campaign in which `f` has taken a region with all its towns, and no foe stands about. */
  const taken = (f: FactionCode, region: string, bronze: Record<string, number> = {}): CampaignState => {
    const s = start(f), given = Object.fromEntries(l.places.filter(x => x.region === region && x.key).map(x => [x.key, f])), e = { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { coin: 9000, grain: 9000 } }, stores: Object.fromEntries(Object.entries(bronze).map(([id, n]) => [id, { bronze: n }])) };
    return { ...s, regions: { ...s.regions, [region]: f }, towns: { ...s.towns, ...given }, armies: s.armies.filter(a => a.faction === f), economy: e };
  };
  it('a harbor builds the ships of its people, whoever holds it (Eric, Dec 27)', () => {
    for (const p of l.water.ports) expect(buildable(p), p.name).toEqual(SHIP_LIST[p.home]);
    expect(buildable(port('avalon'))).toEqual(['sunbeak']);
    expect(canBuild(l, taken('basin', 'willapa'), port('columbia-mouth'), 'fin')).toBe(true);
    expect(canBuild(l, taken('southland', 'moraga'), port('san-francisco-bay'), 'sunbeak')).toBe('Nobody there knows how to build those ships.');
  });

  it('Morivik builds Sunbeaks in Avalon, with crew and bronze from its other harbors (Eric, Dec 27)', () => {
    const seattle = 'capital:adriatica', p = port('avalon'), poor = taken('cascadia', 'avalon'), s = taken('cascadia', 'avalon', { [seattle]: 20 }), men = s.economy!.men;
    expect(men.avalon).toBeLessThan(SHIPS.sunbeak!.men); // on its own it never could
    expect(canBuild(l, poor, p, 'sunbeak')).toBe('It takes 12 bronze, and Avalon and your other harbors can draw on 0.');
    expect(canBuild(l, { ...s, economy: { ...s.economy!, men: Object.fromEntries(Object.keys(men).map(r => [r, 1])) } }, p, 'sunbeak')).toContain('this region and those of your other harbors have');
    const g = new Game(api, s);
    g.do({ kind: 'build', harbor: 'avalon', t: 'sunbeak' });
    const after = g.s.economy!, sum = (m: Readonly<Record<string, number>>): number => Object.values(m).reduce((a, b) => a + b, 0);
    expect(sum(men) - sum(after.men)).toBe(SHIPS.sunbeak!.men);
    expect(after.men.avalon).toBe(0); // its own come first
    expect(Object.values(after.men).every(n => n >= 0)).toBe(true);
    expect(after.stores![seattle]!.bronze).toBe(8);
    expect(g.s.shipyards!.find(b => b.harbor === 'avalon')).toMatchObject({ faction: 'cascadia', t: 'sunbeak' });
    expect(api.sea!.harbors(g.s).find(h => h.id === 'avalon')).toMatchObject({ from: 'southland' });
  });

  it('a harbor that was his from the start gets no help from the others', () => {
    const s = start('valley'), p = port('san-luis-bay');
    expect(canBuild(l, { ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, valley: { coin: 9000, grain: 9000 } } } }, p, 'span')).toBe(`It takes 140 men, and the region has ${s.economy!.men[p.region]}.`);
    expect(api.sea!.harbors(s).filter(h => h.from)).toEqual([]);
  });

  it('the winner keeps the squadrons he took, as wrecks, and nobody keeps any after a draw (Eric, Dec 27)', () => {
    let kept = 0, draws = 0;
    for (let seed = 0; seed < 400; seed++) for (const [mine, his] of [['span', 'fin'], ['span', 'sunbeak'], ['sunbeak', 'fin']] as const) {
      const a = { ships: ships(1, mine, 5) }, b = { ships: ships(50, his, 5) }, { film, fleets, winner, prizes } = clash(a, b, seed * 7919);
      if (winner === -1) { draws++; expect(prizes).toEqual([]); continue; }
      const his_ = [a, b][winner ? 0 : 1]!.ships, took = film.taken.filter(([side]) => side !== winner).map(([, k]) => his_[k]!.id);
      expect(prizes.map(x => x.id).sort((x, y) => x - y)).toEqual(took.sort((x, y) => x - y));
      for (const p of prizes) { kept++; expect(p.hull).toBeGreaterThan(0); expect(p.hull).toBeLessThanOrEqual(PRIZE_HULL); expect(his_.find(x => x.id === p.id)).toMatchObject({ t: p.t, name: p.name }); expect(fleets.flat().some(x => x.id === p.id)).toBe(false); }
    }
    expect(kept).toBeGreaterThan(200);
    void draws;
  });

  it('what he takes sails with his own fleet from then on, and no squadron is in two places', () => {
    let kept = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const g = float(game({}, 'valley'), { ...fleet(900, 'valley', '20,-1', 'span', 4) }, fleet(950, 'cascadia', '22,-1', 'fin', 5));
      g.s = { ...g.s, rng: seed * 7919 };
      g.do({ kind: 'sail', fleet: 900, to: '22,-1' });
      const b = g.events.find(e => e.kind === 'seaBattle')?.sea; if (!b) continue;
      const all = g.s.fleets!.flatMap(f => f.ships.map(x => x.id)), won = b.winner === -1 ? undefined : b.sides[b.winner], lost = b.winner === -1 ? undefined : b.sides[b.winner ? 0 : 1];
      expect(new Set(all).size).toBe(all.length);
      if (!won?.prizes) { expect(g.s.fleets!.flatMap(f => f.ships.map(x => [f.faction, x.t].join())).filter(x => x === 'valley,fin' || x === 'cascadia,span')).toEqual([]); continue; }
      kept++;
      const mine = g.s.fleets!.find(f => f.id === won.fleet)!, other = mine.ships.filter(x => x.t !== (won.faction === 'valley' ? 'span' : 'fin'));
      expect(won.prizes).toBeLessThanOrEqual(lost!.sunk);
      expect(lost!.prizes).toBeUndefined();
      expect(other).toHaveLength(won.prizes);
      expect(mine.ships).toHaveLength(won.ships - won.sunk + won.prizes);
      for (const x of other) expect(x.hull).toBeLessThanOrEqual(PRIZE_HULL);
      expect(g.events.find(e => e.kind === 'seaBattle')!.text).toMatch(/ keeps (one squadron|\d+ squadrons|1 squadron) it has taken\.$/);
    }
    expect(kept).toBeGreaterThan(10);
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

  it('however a fleet is split and spread, one that reaches it whole finds a part to attack', () => {
    // Aquilar's squadrons on the water round San Francisco Bay and off the coast, one by one, in 120 random ways.
    let r = 7;
    const next = (n: number): number => { r = (Math.imul(r, 1103515245) + 12345) >>> 0; return (r >>> 8) % n; }, hexes = [...l.water.kinds.keys()].filter(h => !l.placeAt.has(h));
    const s0 = start('cascadia');
    let looked = 0, crowded = 0;
    for (let i = 0; i < 120; i++) {
      const near = [hexes[next(hexes.length)]!];
      for (const h of near) if (near.length < 8) near.push(...(l.water.steps.get(h) ?? []).map(x => x.to).filter(x => !near.includes(x) && !l.placeAt.has(x)));
      const camp = near.slice(0, 8), from = [...chart(l.water, camp[0]!, { faction: 'cascadia', speed: 100, season: 'summer' }, h => mayEnter(l.water, s0, 'cascadia', h)).cost.keys()].filter(h => !camp.includes(h) && camp.every(c => !l.water.steps.get(c)!.some(x => x.to === h))).at(20 + next(20));
      if (!from) continue;
      const at = Array.from({ length: 5 }, () => camp[next(camp.length)]!), me = fleet(4000, 'cascadia', from, 'fin', 12), fits = (all: CampaignFleet[]): number[] => { const s = { ...s0, fleets: [me, ...all] }, reach = api.sea!.reach(s, 4000), seen = api.sea!.fleets(s); return all.filter(f => seen.has(f.id) && reach.has(f.hex)).map(f => f.id); };
      if (!at.every(h => fits([fleet(4100, 'valley', h, 'span', 5)]).length)) continue; // whole, it can be attacked in each of these hexes
      looked++;
      if (new Set(at).size < 5) crowded++;
      expect(fits(at.map((h, k) => fleet(4100 + 10 * k, 'valley', h, 'span', 1))).length, `${from} at ${at.join(' ')}`).toBeGreaterThan(0);
    }
    expect(looked).toBeGreaterThan(50);
    expect(crowded).toBeGreaterThan(20);
  });

  it('a part that leaves a mouth he has lost is out for good, like a whole fleet', () => {
    const g = float(new Game(api, give(start('cascadia'), 'basin')), fleet(4000, 'cascadia', river.hex, 'fin', 3)), out = l.water.steps.get(river.hex)!.map(x => x.to), sea = out.find(h => !river.inside.has(h))!, up = out.find(h => river.inside.has(h))!;
    g.do({ kind: 'detach', fleet: 4000, ships: [4001] }).do({ kind: 'detach', fleet: 4000, ships: [4002] });
    g.do({ kind: 'sail', fleet: 5000, to: sea }).do({ kind: 'sail', fleet: 5001, to: up });
    for (const id of [5000, 5001]) expect(g.no({ kind: 'sail', fleet: id, to: river.hex })).toBe('Tallas holds the mouth of the Columbia, and lets nobody else through.');
    expect(g.no({ kind: 'sail', fleet: 5000, to: up })).toBe('Tallas holds the mouth of the Columbia, and lets nobody else through.');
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
      for (let i = 0; i < 8; i++) { end(g); while (g.s.battle) g.fight(0, [0.9, 0.5]); } // a steward may attack him (#326)
      expect('fleets' in g.s || 'shipyards' in g.s).toBe(false);
    });

    it('build up to what the player has, but for Tallas, keep their ships in one harbor, and stay on their side of the mouths', () => {
      warlike('never'); // Tallas would take the mouth of the Columbia from a player who only looks on (#342), and this is about ships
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

    it('are not lured by a strong fleet that lies there in single squadrons', () => {
      const g = float(new Game(api, start('cascadia')), fleet(4000, 'cascadia', '-31,31', 'fin', 12), fleet(4100, 'valley', port('san-francisco-bay').hex, 'span', 3));
      for (let id = 4002; id < 4013; id++) g.do({ kind: 'detach', fleet: 4000, ships: [id] });
      end(g);
      expect(g.events.some(e => e.kind === 'seaBattle' || /too fast/.test(e.text))).toBe(false);
      expect(ship(g, 4100).hex).toBe(port('san-francisco-bay').hex);
    });
  });

  it('a campaign with ships repeats exactly, saved or not, for every faction, and a turn stays quick', () => {
    let worst = 0;
    for (const faction of FACTIONS) {
      const play = (saved: boolean): string => {
        const home: Record<FactionCode, string> = { valley: 'san-francisco-bay', basin: 'lewiston', southland: 'san-diego-bay', cascadia: 'elliott-bay' }, aims = ['-31,31', '3,49', '-34,-30', '-37,0', '-10,46'];
        const s0 = rich(start(faction), 8000), me = s0.armies.find(a => a.faction === faction)!, t = (SHIP_LIST[faction][0] ?? 'fin');
        // Into a mouth goes only who holds it when he sails: an army may take it from him later in the same turn. Out of it a fleet may always go.
        const side = new Map<number, string>(), sides = (s: CampaignState, before: CampaignState): void => { for (const f of s.fleets ?? []) for (const p of [river, bay]) { const key = f.id * 2 + (p === river ? 0 : 1), now = f.hex === p.hex ? 'mouth' : p.inside.has(f.hex) ? 'in' : 'out', was = side.get(key) ?? now; if (was !== now && was !== 'mouth' && ![before, s].some(x => holds(x, p.port) === f.faction)) throw new Error(`${f.name} got from ${was} to ${now} at ${p.name}`); side.set(key, now); } };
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
          const at = performance.now(), before = g.s;
          end(g);
          worst = Math.max(worst, performance.now() - at);
          sides(g.s, before);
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
