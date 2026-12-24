// Capitals and towns: taking them, fighting for them, and where the losers go.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { FACTIONS, type CampaignState, type CampaignUnit } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, count, Game, mainOnly, put, realWorld, reload, row, small, type Small } from './world';

/** Talassa at the left end, in summer: a step costs 1. Hood has two towns. Nobody else is about, unless `foe` says where. */
const spot = (o: Partial<Small> = {}, foe?: string): Game => {
  const api = createCampaign(small({
    hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 },
    more: [{ name: 'Fort', faction: 'basin', hex: '3,0' }, { name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }, { name: 'Rogue', faction: 'cascadia', hex: '14,0', hexes: ['13,0', '15,0', '16,0'] }],
    towns: [{ id: 'mill', name: 'Mill', hex: '7,0', region: 'r-Hood' }, { id: 'inn', name: 'Inn', hex: '10,0', region: 'r-Hood' }], ...o,
  })), s = { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn: 2 };
  return new Game(api, { ...s, armies: s.armies.filter(a => a.faction === 'basin' || (foe && a.faction === 'cascadia')).map(a => (a.faction === 'cascadia' ? { ...a, hex: foe! } : a)), nextId: 500 });
};
const men = (us: readonly CampaignUnit[] | undefined): number => (us ?? []).reduce((n, u) => n + u.men, 0);
let ids = 200;
/** So many men inside a place, in units of up to 80. */
const inside = (s: CampaignState, place: string, n: number): CampaignState => ({ ...s, garrisons: { ...s.garrisons, [place]: Array.from({ length: Math.ceil(n / 80) }, (_, i) => ({ id: ids++ % 290 + 200, t: 'heavy', name: `Foot ${i}`, men: Math.min(80, n - i * 80) })) } });
const HOOD = 'capital:r-Hood', ROGUE = 'capital:r-Rogue';

describe('an empty place', () => {
  it('is taken by marching in. A capital brings the region and its empty towns with it', () => {
    const g = spot(), id = g.army('basin').id;
    expect(g.api.canTake(g.s, id, HOOD)).toBe(true);
    // Through the town on the way, which he takes in passing.
    g.do({ kind: 'march', army: id, to: '8,0' });
    expect(g.s.regions['r-Hood']).toBe('basin');
    expect(g.s.towns).toEqual({ mill: 'basin', inn: 'basin' });
    expect(g.army('basin')).toMatchObject({ hex: '8,0', left: 2200 });
    expect(g.events.filter(e => e.kind === 'taken')).toEqual([
      { kind: 'taken', hex: '7,0', place: 'town:mill', army: id, text: 'Talassa takes Mill.' },
      { kind: 'taken', hex: '8,0', place: HOOD, army: id, text: 'Talassa takes Hood, and the region with it. Inn falls too.' },
    ]);
    expect(g.api.places(g.s).get(HOOD)).toMatchObject({ faction: 'basin', garrison: { detail: 'full', size: 'nobody', units: [] } });
    expect(g.api.canTake(g.s, id, HOOD)).toBe('Hood is yours already.');
    expect(g.api.summary(g.s).regions).toBe(3);
  });

  it('a town is only a town', () => {
    const g = spot().do({ kind: 'march', army: 2, to: '7,0' });
    expect(g.s.towns).toEqual({ mill: 'basin', inn: 'cascadia' });
    expect(g.s.regions['r-Hood']).toBe('cascadia');
  });

  it('a town with a garrison, or with an army of its own in it, holds out when the capital falls', () => {
    for (const [g, why] of [[spot(), 'garrison'], [spot({}, '10,0'), 'army']] as const) {
      if (why === 'garrison') g.s = inside(g.s, 'town:inn', 20);
      g.do({ kind: 'march', army: 2, to: '8,0' });
      expect(g.s.regions['r-Hood']).toBe('basin');
      expect(g.s.towns).toEqual({ mill: 'basin', inn: 'cascadia' });
      expect(g.text).toContain('Talassa takes Hood, and the region with it. Inn holds out.');
    }
  });
});

describe('a place with a garrison', () => {
  it('has to be fought, however small it is, and has the men who are in it on side 1', () => {
    const g = spot();
    g.s = inside(g.s, HOOD, 5);
    expect(g.api.canTake(g.s, 2, HOOD)).toBe(true);
    expect([...g.api.reach(g.s, 2).keys()]).toEqual(row(9)); // up to it and not past it
    expect(g.api.holds(g.s, 2).size).toBe(0); // it holds no ground but its own hex
    const rng = g.s.rng;
    g.do({ kind: 'march', army: 2, to: '8,0' });
    expect(g.s.battle).toMatchObject({ attacker: 2, defender: 0, place: HOOD, hex: '8,0' });
    expect(g.s.rng).not.toBe(rng);
    expect(g.army('basin')).toMatchObject({ hex: '7,0', left: 0 });
    expect(g.events.at(-1)).toMatchObject({ kind: 'met', place: HOOD, text: 'The Talassa army attacks the garrison of Hood.' });
    expect(g.no({ kind: 'endTurn' })).toBe('A garrison is under attack. Settle that battle first.');
    const sides = g.api.battleArmies(g.s)!;
    expect(sides[1]).toMatchObject({ name: 'Morivik', captain: '' });
    expect(sides[1].units.map(u => u.men)).toEqual([5]);
    expect(g.api.places(reload(g.s)).get(HOOD)!.garrison!.detail).toBe('full');
  });

  it('that loses gives the place up, and the men left run to the next capital of their side', () => {
    const g = spot();
    g.s = inside(inside(g.s, HOOD, 160), ROGUE, 80);
    g.do({ kind: 'march', army: 2, to: '8,0' }).fight(0, [0.9, 0], [0, 0.5]);
    expect(g.army('basin').hex).toBe('8,0');
    expect(g.s.regions['r-Hood']).toBe('basin');
    expect(g.s.garrisons![HOOD]).toBeUndefined();
    expect(men(g.s.garrisons![ROGUE])).toBe(80 + 40);
    expect([g.s.won, g.s.lost]).toEqual([1, 0]);
    expect(g.events.map(e => [e.kind, e.place])).toEqual([['battle', HOOD], ['sheltered', ROGUE], ['marched', undefined], ['taken', HOOD]]);
    expect(g.events[0]!.text).toBe('The Talassa army beats the garrison of Hood. The Talassa army loses 58 men, the garrison of Hood 120 men.');
    expect(g.events[1]).toMatchObject({ path: ['8,0', '9,0', '10,0', '11,0', '12,0', '13,0', '14,0'], text: 'The garrison of Hood flees to Rogue and joins the garrison.' });
  });

  it('is lost with its men when there is no other capital, or none that is safe', () => {
    const alone = spot({ more: [{ name: 'Hood', faction: 'cascadia', hex: '8,0' }], towns: [], seats: { valley: '59,0', basin: '0,0', cascadia: '9,0' } }), beset = spot();
    alone.s = { ...inside(alone.s, HOOD, 80), regions: { ...alone.s.regions, 'r-cascadia': 'valley' } };
    beset.s = inside(beset.s, HOOD, 80);
    const twin = { ...beset.army('basin'), id: 90, name: 'Twin', hex: '13,0', units: [{ id: 91, t: 'heavy', name: 'Foot', men: 80 }] };
    beset.s = { ...beset.s, armies: [...beset.s.armies, twin], regions: { ...beset.s.regions, 'r-cascadia': 'valley' } };
    for (const g of [alone, beset]) {
      g.do({ kind: 'march', army: 2, to: '8,0' }).fight(0, [1, 0.5]);
      expect(g.text).toContain('The garrison of Hood has nowhere to go and scatters.');
      expect(g.s.garrisons).toEqual({});
      expect(g.s.regions['r-Hood']).toBe('basin');
    }
  });

  it('that wins keeps the place, and the beaten attacker runs', () => {
    const g = spot();
    g.s = inside(g.s, HOOD, 240);
    g.do({ kind: 'march', army: 2, to: '8,0' }).fight(1, [0.4, 0.8]);
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    expect(men(g.s.garrisons![HOOD])).toBe(192);
    // 7,0 is a town he took on the way, in a region that is not his: he runs 8 to 10 hexes, or as far as there is.
    expect(g.events.map(e => e.kind)).toEqual(['battle', 'slipped']);
    expect(g.army('basin').hex).toBe('0,0');
    const draw = spot();
    draw.s = inside(draw.s, HOOD, 240);
    draw.do({ kind: 'march', army: 2, to: '8,0' }).fight(-1, [0.4, 0.8]);
    expect(draw.army('basin').hex).toBe('7,0');
    expect(draw.s.regions['r-Hood']).toBe('cascadia');
  });

  it('cannot be attacked by an army three times smaller, which is told no more than it sees', () => {
    const g = spot();
    g.s = put(inside(g.s, HOOD, 240), 2, { units: [{ ...g.army('basin').units[1]!, t: 'heavy', men: 80 }] });
    const ask = (hex: string) => g.api.canTake(put(g.s, 2, { hex }), 2, HOOD);
    expect(ask('6,0')).toBe('The garrison of Hood has 240 men. The Talassa army has 80, far too few to attack it.');
    expect(ask('0,0')).toBe('The Talassa army is far too small to attack a host the size of the garrison of Hood.');
    expect(g.api.canTake({ ...g.s, regions: { ...g.s.regions, 'r-Fort': 'valley', 'r-basin': 'valley' }, armies: g.s.armies.map(a => ({ ...a, hex: '25,0' })) }, 2, HOOD)).toBe(true); // out of sight
    expect(g.no({ kind: 'march', army: 2, to: '8,0' })).toBe('The Talassa army is far too small to attack a host the size of the garrison of Hood.');
    expect(g.api.reach(g.s, 2).has('8,0')).toBe(false);
  });

  it('stands behind the army before it: that one is fought first, and the winner stays outside', () => {
    const g = spot({}, '8,0');
    g.s = inside(g.s, HOOD, 80);
    g.do({ kind: 'march', army: 2, to: '8,0' });
    expect(g.s.battle).toMatchObject({ defender: g.army('cascadia').id });
    expect(g.s.battle).not.toHaveProperty('place');
    g.fight(0, [0.9, 0.5]);
    expect(g.army('basin').hex).toBe('7,0');
    expect(g.army('cascadia')).toBeUndefined(); // home, so into the next capital
    expect(men(g.s.garrisons![ROGUE])).toBeGreaterThan(200);
    expect(g.s.regions['r-Hood']).toBe('cascadia');
    // Far smaller, the army runs, and the same order goes on to the garrison.
    const weak = spot({}, '8,0');
    weak.s = put(inside(weak.s, HOOD, 80), weak.army('cascadia').id, { units: [weak.army('cascadia').units[2]!] });
    weak.do({ kind: 'march', army: 2, to: '8,0' });
    expect(weak.events.map(e => e.kind)).toEqual(['sheltered', 'marched', 'taken', 'met']); // Mill on the way
    expect(weak.s.battle).toMatchObject({ defender: 0, place: HOOD });
  });

  it('is gone round like held ground, and ends the way in the hex before it when that is far', () => {
    const lane = spot();
    lane.s = inside(lane.s, HOOD, 80);
    expect(lane.api.plan(lane.s, 2, '12,0')).toEqual({ hexes: row(8), stops: [7], blockedAt: HOOD });
    lane.do({ kind: 'march', army: 2, to: '12,0' });
    expect(lane.army('basin')).toMatchObject({ hex: '7,0', left: 2300 });
    expect(lane.text).toContain('The garrison of Hood is in its way.');
    expect(lane.no({ kind: 'march', army: 2, to: '12,0' })).toBe('The garrison of Hood bars the way at Hood. Attack it, or march another way.');
    const wide = spot({ hexes: [...row(60), ...row(60, 1)] });
    wide.s = inside(wide.s, HOOD, 80);
    expect(wide.do({ kind: 'march', army: 2, to: '12,0' }).army('basin').hex).toBe('12,0');
  });

  it('of the player\'s is not in the way of his own armies, and stays out of the fight of an army before it', () => {
    const g = spot({}, '9,0');
    g.s = put({ ...inside(g.s, 'capital:r-Fort', 80), turn: 1 }, g.army('cascadia').id, { hex: '6,0' });
    expect(g.do({ kind: 'march', army: 2, to: '3,0' }).army('basin').hex).toBe('3,0');
    g.s = put(g.s, g.army('cascadia').id, { goal: '3,0', name: 'Morivik scouting party' });
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toMatchObject({ defender: 2 });
    expect(g.api.battleArmies(g.s)![1].units).toHaveLength(g.army('basin').units.length);
  });
});

describe('running home', () => {
  /** Morivik's army in Hood's land, 35 men, with Talassa beside it. */
  const caught = (o: Partial<Small> = {}, at = '9,0'): Game => { const g = spot(o, at), a = g.army('cascadia'); g.s = put(g.s, a.id, { units: [{ ...a.units[2]!, men: 35 }] }); return g; };

  it('an army caught in its own land goes to the nearest capital with no enemy in it or beside it', () => {
    const g = caught().do({ kind: 'march', army: 2, to: '9,0' });
    // He stands in Hood, so Rogue it is.
    expect(g.army('cascadia')).toBeUndefined();
    expect(men(g.s.garrisons![ROGUE])).toBe(35);
    expect(g.events.find(e => e.kind === 'sheltered')).toMatchObject({ place: ROGUE, hex: '14,0', text: 'The Morivik army is far outnumbered by the Talassa army. It flees to Rogue and joins the garrison.' });
    // With somebody beside Rogue it goes on to its seat.
    const far = caught();
    far.s = { ...far.s, armies: [...far.s.armies, { ...far.army('basin'), id: 90, name: 'Twin', hex: '14,1', units: [{ id: 91, t: 'heavy', name: 'Foot', men: 80 }] }] };
    const world = caught({ hexes: [...row(60), ...row(60, 1)] });
    world.s = far.s;
    world.do({ kind: 'march', army: 2, to: '9,0' });
    expect(men(world.s.garrisons!['capital:r-cascadia'])).toBe(35);
  });

  it('any distance in one go, but only where it could march: with no capital in reach it runs 8 to 10 hexes', () => {
    // A cut in the lane beyond Hood's land. In winter a pass does the same.
    for (const o of [{ blocked: [['11,0', '12,0']] as [string, string][] }, { snow: [{ name: 'Donner', ft: 7088, lineFt: 6990, hexes: ['12,0'] }] }]) {
      const g = caught(o);
      g.s = { ...g.s, turn: 4 };
      g.do({ kind: 'march', army: 2, to: '9,0' });
      expect(g.army('cascadia')).toBeDefined();
      expect(g.events.some(e => e.kind === 'slipped')).toBe(true);
      expect(g.s.garrisons).toEqual({});
    }
  });

  it('his own army does the same, and he can call the men out again', () => {
    const g = spot({}, '6,0'), a = g.army('basin');
    g.s = put(put(g.s, 2, { hex: '3,0', units: [{ ...a.units[1]!, men: 35 }] }), g.army('cascadia').id, { goal: '3,0', name: 'Morivik scouting party' });
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toBeUndefined();
    expect(g.events.find(e => e.kind === 'sheltered')).toMatchObject({ army: 2, place: 'capital:r-basin' });
    // It is far too small a garrison to stop anybody, but the steward does not go for a capital that was always his.
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toBeUndefined();
    const inside_ = g.s.garrisons!['capital:r-basin']!;
    g.do({ kind: 'muster', place: 'capital:r-basin', units: inside_.map(u => u.id) });
    expect(count(g.army('basin'))).toBe(35);
  });

  it('is told only as far as he saw it, and never into which capital when he did not see it get there', () => {
    const g = caught();
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Rogue': 'valley' } }; // the seat, 31 hexes off, is the only one left
    g.do({ kind: 'march', army: 2, to: '9,0' });
    expect(men(g.s.garrisons!['capital:r-cascadia'])).toBe(35);
    const e = g.events.find(x => x.kind === 'slipped')!;
    expect(e).toMatchObject({ path: Array.from({ length: 12 }, (_, i) => `${9 + i},0`), text: 'The Morivik army is far outnumbered by the Talassa army. It slips away out of sight.' });
    expect(e).not.toHaveProperty('place');
    expect(JSON.stringify(g.events)).not.toMatch(/garrison|Seat cascadia/);
  });
});

describe('what he knows of places', () => {
  const world = realWorld(), api = createCampaign(world), fresh = (faction: FactionCode) => api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });

  it('every capital and every town he has found, whose they are, and a garrison only as far as he sees it', () => {
    for (const faction of FACTIONS) {
      const s = fresh(faction), all = api.places(s), { known, sight } = api.ground(s);
      expect([...all.values()].filter(p => p.kind === 'capital').map(p => p.region)).toEqual(world.regions.regions.map(r => r.id));
      expect([...all.values()].filter(p => p.kind === 'town').map(p => p.id)).toEqual(world.settlements.towns.filter(t => known.has(t.hex)).map(t => `town:${t.id}`));
      let rough = 0;
      for (const p of all.values()) {
        const mine = p.faction === faction, units = s.garrisons![p.id] ?? [];
        expect(p.faction).toBe(s.regions[p.region]);
        if (mine) expect(p.garrison).toMatchObject({ detail: 'full', units });
        else if (!sight.has(p.hex)) expect(p).not.toHaveProperty('garrison');
        else if (p.garrison!.detail === 'rough') { rough++; expect(p.garrison).not.toHaveProperty('units'); expect(p.garrison!.size).not.toMatch(/\d/); }
      }
      expect(rough).toBeGreaterThan(0);
    }
  });

  it('two states that differ only in garrisons he cannot see give the same answers', () => {
    for (const faction of FACTIONS) {
      const s = fresh(faction), views = api.places(s), bare = { ...s, garrisons: Object.fromEntries(Object.entries(s.garrisons!).filter(([id]) => views.get(id)?.garrison)) }, mine = s.armies.filter(a => a.faction === faction).map(a => a.id);
      expect(Object.keys(bare.garrisons).length).toBeLessThan(Object.keys(s.garrisons!).length - 10);
      expect([...api.places(s)]).toEqual([...api.places(bare)]);
      expect([...api.sight(s)]).toEqual([...api.sight(bare)]);
      const turned = [s, bare].map(x => { const r = api.apply(x, { kind: 'endTurn' }); return r.ok && r.events; });
      expect(turned[0]).toEqual(turned[1]);
      for (const id of mine) {
        expect([...api.reach(s, id)]).toEqual([...api.reach(bare, id)]);
        expect([...api.holds(s, id)]).toEqual([...api.holds(bare, id)]);
        for (const p of views.values()) {
          expect(api.canTake(s, id, p.id)).toBe(api.canTake(bare, id, p.id));
          expect(api.plan(s, id, p.hex)).toEqual(api.plan(bare, id, p.hex));
        }
        for (const t of world.settlements.towns) if (!views.has(`town:${t.id}`)) expect(api.canTake(s, id, `town:${t.id}`)).toBe('There is no such place.');
      }
    }
  }, 60_000);

  it('news and refusals never name a town he has not found', () => {
    for (const faction of FACTIONS) {
      const s = mainOnly(fresh(faction)), id = armyOf(s, faction).id;
      const { known } = api.ground(s), hidden_ = world.settlements.towns.filter(t => !known.has(t.hex));
      for (const [i, t] of hidden_.entries()) {
        for (const turn of i % 4 ? [] : [1, 4]) {
          const r = api.apply({ ...s, turn }, { kind: 'march', army: id, to: t.hex }), said = r.ok ? r.events.map(e => e.text) : [r.reason];
          if (r.ok && api.ground(r.state).known.has(t.hex)) continue;
          for (const x of said) expect(x).not.toMatch(new RegExp(`\\b(at|to|toward|for|takes) ${t.name}\\b(?! [A-Z])`));
          if (r.ok) expect(said.join(' ')).toMatch(/region|open country|Pass| at /);
        }
      }
      // With a goal it cannot reach because of snow, at the end of a turn.
      const hidden = world.settlements.towns.find(t => !api.ground(s).known.has(t.hex))!, r = api.apply({ ...put(s, id, { goal: hidden.hex }), turn: 3 }, { kind: 'endTurn' });
      if (r.ok && !api.ground(r.state).known.has(hidden.hex)) for (const e of r.events) expect(e.text).not.toContain(hidden.name);
    }
  }, 60_000);

  it('no two capitals or towns share a hex, so an army\'s hex says which place it is in; the engine refuses a map where they do', () => {
    const hexes = [...world.regions.regions.map(r => r.hex), ...world.settlements.towns.map(t => t.hex)];
    expect(new Set(hexes).size).toBe(hexes.length);
    expect(() => spot({ towns: [{ id: 'x', name: 'Twin', hex: '8,0', region: 'r-Hood' }] })).toThrow('Twin and Hood stand in the same hex.');
  });

  it('a save of spiral 0, with no garrisons, plays on: every place stands empty', () => {
    const { garrisons: _, ...old } = fresh('valley'), id = armyOf(old, 'valley').id, g = new Game(api, old);
    expect([...api.places(old).values()].every(p => !p.garrison || p.garrison.size === 'nobody')).toBe(true);
    const lahontan = world.regions.regions.find(r => r.faction === 'basin' && api.plan(old, id, r.hex)!.stops.length <= 2)!;
    while (g.s.regions[lahontan.id] !== 'valley') { if (g.s.battle) g.fight(0, [1, 0.5]); else if (!g.army('valley').goal && g.army('valley').hex !== lahontan.hex) g.do({ kind: 'march', army: id, to: lahontan.hex }); else g.do({ kind: 'endTurn' }); expect(g.s.turn).toBeLessThan(9); }
    expect(api.hash(reload(g.s))).toBe(api.hash(g.s));
  });
});
