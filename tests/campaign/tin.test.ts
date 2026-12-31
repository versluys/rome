// The tin road on the real map (#257, #246): seeded campaigns, and arming men out of the stores.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TYPES } from '../../src/data/units';
import { createCampaign } from '../../src/campaign';
import { costOf } from '../../src/campaign/armies';
import { roster } from '../../src/campaign/recruit';
import { FACTIONS, type CampaignApi, type CampaignState, type CampaignWorld, type Economy, type SaveFile } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, Game, put, realWorld, reload, warlike } from './world';
import { block, goods, inTraining, land, run, sum, unitsOf } from './tin';

warlike('never'); // the roads and stores by themselves, without a battle; what the wars do to the tin road is in wars.test.ts

const api = createCampaign(realWorld()), end = { kind: 'endTurn' } as const;
const fresh = (faction: FactionCode, seed = 1): Game => new Game(api, api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }));
const eco = (s: CampaignState, c: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
const seat = (f: FactionCode): string => land.posts[f][0]!.id;
const roads = api.trade!.roads(fresh('basin').s), [mojave, owens] = roads as [typeof roads[number], typeof roads[number]];
const middle = (r: { hexes: readonly string[] }): string => r.hexes[Math.floor(r.hexes.length * 0.55)]!;

describe('the desert', () => {
  it('has two roads for tin, the Mojave road the cheaper', () => {
    expect(roads.map(r => [r.name, r.used, r.cut])).toEqual([['the Mojave road', true, undefined], ['the Owens road', false, undefined]]);
    expect(owens.price).toBeGreaterThan(mojave.price);
  });

  const cuts = { open: [], mojave: [middle(mojave)], owens: [middle(owens)], both: [middle(mojave), middle(owens)] };
  const played = Object.fromEntries(Object.entries(cuts).map(([k, hexes]) => [k, [1, 2, 3].map(seed => run(api, { seed, turns: 24, wear: 6, each: g => { if (hexes.length) block(g, hexes); } }))])) as unknown as Record<keyof typeof cuts, ReturnType<typeof run>[]>;
  const each = (k: keyof typeof cuts): number => sum(played[k].map(r => sum(r.tally.paid))) / sum(played[k].map(r => sum(r.tally.tin)));

  it('open: Tallas goes on arming its lances and its phalanx, year after year', () => {
    for (const { tally } of played.open) for (const year of [0, 8, 16]) expect(sum(tally.trained.slice(year, year + 8))).toBeGreaterThan(2);
  });
  it('one cut: tin still comes, by the other road, and costs more when it was the cheaper that was cut', () => {
    for (const k of ['mojave', 'owens'] as const) for (const { tally } of played[k]) expect(sum(tally.tin)).toBeGreaterThan(20);
    expect(each('mojave')).toBeGreaterThan(each('open'));
    for (const { tally } of played.mojave) for (const w of tally.ways) expect(w).not.toContain(middle(mojave));
  });
  it('both cut: no tin, and when the stores are gone no more lances', () => {
    for (const { g, tally } of played.both) {
      expect(sum(tally.tin)).toBe(0);
      expect(sum(tally.trained.slice(0, 6))).toBeGreaterThan(0);
      expect(sum(tally.trained.slice(6))).toBe(0);
      expect(goods(g.s, 'basin', 'bronze')).toBeLessThan(8);
    }
  });
  it('both cut in the fourth year: what lies in the stores arms a few more, and then none', () => {
    for (const seed of [1, 2, 3]) {
      const { tally } = run(api, { seed, turns: 32, wear: 3, each: g => { if (g.s.turn >= 13) block(g, cuts.both); } });
      console.log(`both cut on turn 13, seed ${seed}: lances begun by turn ${tally.trained.join('')}`);
      expect(sum(tally.trained.slice(12))).toBeGreaterThan(0);
      expect(sum(tally.trained.slice(20))).toBe(0);
    }
  });
  it('prints what the runs showed', () => {
    for (const k of Object.keys(cuts) as (keyof typeof cuts)[]) console.log(`${k}: ${played[k].map(({ g, tally }) => `lances ${sum(tally.trained)} (${tally.trained.join('')}), tin ${sum(tally.tin)}, coin ${sum(tally.paid)}, ${g.s.economy!.treasury.basin!.coin} left`).join(' | ')}; ${each(k).toFixed(1)} coin a tin`);
  });
  it('no tin for Tallas goes by water, and no metal through the land of others: every step of a caravan without a ship is on a road in the land of its buyer or its seller', () => {
    const on = new Set(realWorld().roads.roads.flatMap(r => r.hexes));
    for (const player of ['valley', 'cascadia'] as const) run(api, { seed: 4, player, turns: 24, wear: 4, each: g => { for (const c of g.s.economy!.caravans ?? []) if (c.to === 'basin' || !c.ship) for (const h of [c.hex, ...c.way]) { expect(c.ship).toBeUndefined(); expect(on.has(h) || (c.to !== 'basin' && land.water.portAt.has(h))).toBe(true); expect([c.from, c.to]).toContain(g.s.regions[land.regionOf.get(h)!]); } } });
  });
  it('a player who holds Vegas and Inyo shuts it, and the list of roads says who does', () => {
    const g = fresh('basin'), s = { ...g.s, regions: { ...g.s.regions, vegas: 'valley' as const, inyo: 'valley' as const } };
    expect(api.trade!.roads(s).filter(r => r.between.includes('southland')).map(r => r.cut)).toEqual(['Aquilar holds Vegas.', 'Aquilar holds Inyo.']);
    // And where: on the road, in the land that is lost.
    for (const r of api.trade!.roads(s).filter(x => x.cut)) { expect(r.hexes).toContain(r.cutAt); expect((s.regions as Record<string, string>)[land.regionOf.get(r.cutAt!)!]).toBe('valley'); }
    expect(api.trade!.partners(s).find(p => p.faction === 'southland')!.prices).toEqual({});
  });
  it('Tallas breaks free by taking Vegas: Almadena sells it nothing more, and the small mine is its own', () => {
    const g = fresh('basin');
    // His army stands there, and Almadena has none left to take it back with.
    g.s = { ...g.s, regions: { ...g.s.regions, vegas: 'basin' }, garrisons: {}, armies: g.s.armies.filter(a => a.faction !== 'southland') };
    g.s = put(g.s, armyOf(g.s, 'basin').id, { hex: land.placeById.get('capital:vegas')!.hex });
    g.s = eco(g.s, { treasury: { ...g.s.economy!.treasury, basin: { coin: 5000, grain: 250 }, southland: { coin: 0, grain: 0 } }, stores: { 'capital:groom': { copper: 12 } } });
    expect(api.trade!.partners(g.s).find(p => p.faction === 'southland')!.buys).toBe(false);
    for (let i = 0; i < 8; i++) g.do(end);
    expect((g.s.economy!.caravans ?? []).every(c => c.to !== 'basin' || c.from === 'basin')).toBe(true);
    expect(goods(g.s, 'basin', 'bronze')).toBeGreaterThan(0);
  });
});

describe('it binds both sides', () => {
  /** Almadena is the player here, with coin enough: its steward cannot feed new horse with these rules or without them. */
  it('Almadena arms its Kiln Riders with copper it has to buy, and has no more of them without', () => {
    const riders = (shut: Economy['shut']): number => {
      const g = fresh('southland'), order = { kind: 'recruit', place: seat('southland'), t: 'al_kiln' } as const;
      let n = 0;
      for (let i = 0; i < 24; i++) {
        g.s = eco(g.s, { shut, men: { ...g.s.economy!.men, coronado: 400 }, treasury: { ...g.s.economy!.treasury, southland: { coin: 5000, grain: 250 } } });
        if (api.apply(g.s, order).ok) { g.do(order); n++; }
        g.do(end);
      }
      return n;
    };
    const open = riders({}), shut = riders({ valley: ['southland'], basin: ['southland'], cascadia: ['southland'] });
    console.log(`Kiln Riders in 24 turns: ${open} with copper, ${shut} without`);
    expect(shut).toBe(1); // the stores of the start
    expect(open).toBeGreaterThan(shut + 3);
  });
});

describe('arming men', () => {
  it('takes bronze from the city, then from the nearest it is joined to, and a stop in the same turn gives it back', () => {
    const g = fresh('basin'), place = seat('basin'), far = land.places.find(p => p.key === 'groom')!.id, order = { kind: 'recruit', place, t: 'cl_lance' } as const;
    g.s = eco(g.s, { treasury: { ...g.s.economy!.treasury, basin: { coin: 5000, grain: 250 } }, stores: { [place]: { bronze: 5 }, [far]: { bronze: 5 } } });
    expect(api.city(g.s, place)!.offers.find(o => o.t === 'cl_lance')).toMatchObject({ bronze: 8, ok: true });
    g.do(order);
    expect(g.s.economy!.stores).toEqual({ [far]: { bronze: 2 } });
    expect(g.no(order)).toBe(`It takes 8 bronze, and Payette can draw on 2.`);
    expect(inTraining(g.s, 'basin', 'cl_lance')).toBe(1);
    g.do({ kind: 'cancel', training: g.s.economy!.training.at(-1)!.id });
    expect(goods(g.s, 'basin', 'bronze')).toBe(10);
    // A city cut off from the others draws on nothing but its own.
    const alone = { ...g.s, regions: { ...g.s.regions, ...Object.fromEntries(['clearwater', 'portneuf', 'tonopah', 'wallowa', 'lamore'].map(r => [r, 'valley' as FactionCode])) } };
    expect(new Game(api, eco(alone, { stores: { [far]: { bronze: 40 } } })).no(order)).toBe('It takes 8 bronze, and Payette can draw on 0.');
  });
  it('making up losses takes the same share, rounded up, and as far as it goes', () => {
    const g = fresh('basin'), place = seat('basin'), a = armyOf(g.s, 'basin'), ward = a.units.find(u => u.t === 'cl_ward')!;
    // The list has one unit of lances; a second takes the place of a phalanx, so that the bronze has to be shared.
    const units26 = a.units.map(u => (u.t === 'cl_lance' || u === ward ? { ...u, t: 'cl_lance', men: 26 } : u)), lances = units26.filter(u => u.t === 'cl_lance');
    const worn = put(g.s, a.id, { units: units26 }), rich = { treasury: { ...g.s.economy!.treasury, basin: { coin: 5000, grain: 250 } } }, full = new Game(api, eco(worn, { ...rich, stores: { [place]: { bronze: 20 } } })), poor = new Game(api, eco(worn, { ...rich, stores: { [place]: { bronze: 4 } } }));
    const units = lances.map(u => u.id), order = { kind: 'refill', place, units } as const;
    // 10 of 36 men are 2.2 bronze, so 3 for each unit.
    expect(api.city(full.s, place)!.refill).toMatchObject({ bronze: 6 });
    full.do(order); expect(goods(full.s, 'basin', 'bronze')).toBe(14);
    poor.do(order); expect(goods(poor.s, 'basin', 'bronze')).toBe(0);
    expect(armyOf(poor.s, 'basin').units.filter(u => u.t === 'cl_lance').map(u => u.men)).toEqual([36, 30]);
    expect(new Game(api, eco(worn, { ...rich, stores: {} })).no(order)).toBe('It takes 6 bronze, and Payette can draw on none.');
  });
  it('nobody else needs any', () => {
    for (const f of FACTIONS) { const g = fresh(f); for (const o of api.city(g.s, seat(f))!.offers) expect(o.bronze).toBe(costOf(o.t).bronze); }
    // An elite takes some besides (#359), and only behind a forge of level 2.
    expect(FACTIONS.filter(f => api.city(fresh(f).s, seat(f))!.offers.some(o => o.bronze && roster(f).includes(o.t)))).toEqual(['basin', 'southland']);
  });
});

describe('the books', () => {
  it('say to the coin what the end of the turn does, with metal bought and sold', () => {
    for (const faction of ['basin', 'southland'] as const) {
      const g = fresh(faction);
      let metal = 0;
      for (let i = 0; i < 14; i++) {
        if (i % 3 === 0) g.s = eco(g.s, { stores: Object.fromEntries(Object.entries(g.s.economy!.stores!).map(([k, v]) => [k, { ...v, bronze: undefined }]).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]).filter(([, v]) => Object.keys(v as object).length)) as Economy['stores'] });
        const r = api.realm(g.s), before = g.s.economy!.treasury[faction]!.coin;
        metal += r.coin.filter(l => /Metal/.test(l.label)).length;
        g.do(end);
        expect(g.s.economy!.treasury[faction]!.coin).toBe(before + sum(r.coin.map(l => l.amount)));
      }
      expect(metal).toBeGreaterThan(3);
    }
  });
});

describe('nothing hidden shows', () => {
  it('a hidden army on the road, and hidden caravans of others, change no answer', () => {
    const g = fresh('basin').do(end), foe = armyOf(g.s, 'valley'), hexes = [middle(mojave), middle(owens)];
    const ask = (s: CampaignState) => [api.trade!.partners(s), api.trade!.roads(s), [...api.trade!.caravans(s)], api.realm(s), api.city(s, seat('basin')), api.city(s, 'capital:groom')];
    for (const hex of hexes) {
      const s = put(g.s, foe.id, { hex });
      expect(api.sight(s).has(foe.id)).toBe(false);
      expect(ask(s)).toEqual(ask(g.s));
    }
    const lone: CampaignState = eco(g.s, { caravans: [...(g.s.economy!.caravans ?? []), { id: 70_000, from: 'valley', to: 'southland', load: { copper: 6 }, start: seat('valley'), goal: 'capital:antelope', hex: '-14,34', way: ['-14,35', '-13,35'], paid: 90 }] });
    expect(api.trade!.caravans(lone).has(70_000)).toBe(false);
    expect(ask(lone)).toEqual(ask(g.s));
    const told = (s: CampaignState) => { const r = api.apply({ ...s, nextId: 80_000 }, end); return r.ok && r.events; };
    expect(told(lone)).toEqual(told(g.s));
  });
});

describe('older campaigns', () => {
  it('a save from before the tin road starts with the stores of a new one, and plays on the same after loading', () => {
    const file = JSON.parse(readFileSync('tests/saves/old/format-1.json', 'utf8')) as SaveFile, a = new Game(api, file.state), b = new Game(api, file.state);
    expect(file.state.economy?.stores).toBeUndefined();
    for (let i = 0; i < 8; i++) { if (a.s.battle) break; a.do(end); b.s = reload(b.s); b.do(end); }
    expect(api.hash(a.s)).toBe(api.hash(b.s));
    expect(Object.keys(a.s.economy!.stores!).length).toBeGreaterThan(3);
    const { stores: _, caravans: __, ...bare } = fresh('basin').s.economy!, old = { ...fresh('basin').s, economy: bare };
    expect(api.trade!.partners(old)).toEqual(api.trade!.partners(fresh('basin').s));
    expect(api.apply(old, end)).toEqual(api.apply(fresh('basin').s, end));
  });
});

describe('the other factions (#246)', () => {
  /** Free freight: the movement file with nothing to pay for land. */
  const w = realWorld(), free: CampaignWorld = { ...w, movement: { ...w.movement, meta: { ...w.movement.meta, supply: { land: 0 } } } };
  const types = TYPES as unknown as Record<string, { cost: { bronze?: number } }>;
  /** Without the rules: nobody needs bronze, so nobody trades. */
  const without = <T>(f: () => T): T => { const had = ['cl_lance', 'al_kiln'].map(t => [t, types[t]!.cost] as const); try { for (const [t, c] of had) { const { bronze: _, ...cost } = c; types[t]!.cost = cost; } return f(); } finally { for (const [t, c] of had) types[t]!.cost = c; } };
  type Row = Record<FactionCode, { coin: number; men: number; regions: number }>;
  const at = (engine: CampaignApi, player: FactionCode, seed: number): Row => {
    const { s } = run(engine, { seed, player, turns: 40, wear: 5 }).g;
    return Object.fromEntries(FACTIONS.map(f => [f, { coin: s.economy!.treasury[f]!.coin, men: unitsOf(s, f).reduce((n, u) => n + u.men, 0), regions: Object.values(s.regions).filter(x => x === f).length }])) as Row;
  };
  it('nobody collapses with the rules on, and freight alone does not hold Tallas back', () => {
    for (const player of ['valley', 'cascadia'] as const) for (const seed of [1, 2]) {
      const on = at(api, player, seed), off = at(createCampaign(free), player, seed), none = without(() => at(api, player, seed));
      for (const f of FACTIONS) if (f !== player) {
        console.log(`${player} plays, seed ${seed}, ${f}: rules on ${JSON.stringify(on[f])}, freight free ${JSON.stringify(off[f])}, no bronze rule ${JSON.stringify(none[f])}`);
        expect(on[f].regions).toBe(none[f].regions);
        expect(on[f].men).toBeGreaterThan(none[f].men * 0.7);
        expect(on[f].coin).toBeGreaterThan(300);
      }
    }
  });
});
