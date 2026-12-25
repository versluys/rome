// Marching over the turns: allowance, far goals, snow, and agreement with what the map does today.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { FACTIONS, seasonOf } from '../../src/shared/campaign';
import type { SnowPass } from '../../src/shared/hexmap';
import { marchHexes, marchMap, neighbours, reach as sharedReach } from '../../src/shared/march';
import { Marches } from '../../src/render/map/army/march';
import { armyOf, count, Game, mainOnly, put, realWorld, reload, row, small } from './world';

const DONNER: SnowPass = { name: 'Donner', ft: 7088, lineFt: 6990, hexes: ['3,0', '4,0'] };
const game = (o: Parameters<typeof small>[0], turn = 2) => { const api = createCampaign(small(o)); return new Game(api, { ...api.newGame({ seed: 1, faction: 'basin' }), turn }); };

describe('marching on flat ground, 4 points a turn', () => {
  it('pays for the steps, keeps the far goal, and walks on when the turn ends', () => {
    const g = game({ hexes: row(12), seats: { basin: '0,0' }, towns: [{ id: 't', name: 'Farfield', hex: '9,0' }] }), id = g.army('basin').id;
    expect(g.api.plan(g.s, id, '9,0')).toEqual({ hexes: row(10), stops: [4, 8, 9] });
    g.do({ kind: 'march', army: id, to: '9,0' });
    expect(g.army('basin')).toMatchObject({ hex: '4,0', left: 0, goal: '9,0' });
    expect(g.events).toMatchObject([{ kind: 'marched', path: row(5), text: 'The army of General Theron marches toward Farfield and stops in the Seat basin region.' }]);
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '8,0', left: 0, goal: '9,0' });
    expect(g.events.map(e => e.kind)).toEqual(['turn', 'marched']);
    g.do({ kind: 'endTurn' }); // winter: a step costs 1.35
    expect(g.army('basin')).toMatchObject({ hex: '9,0', left: 265 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.text).toContain('The army of General Theron arrives at Farfield.');
  });

  it('halt drops the goal, and a rested army with no goal stays put', () => {
    const g = game({ hexes: row(12), seats: { basin: '0,0' } }), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '9,0' });
    expect(g.text).toBe('The army of General Theron is on the march in the Seat basin region.');
    g.do({ kind: 'halt', army: id }).do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '4,0', left: 400 });
    expect(g.no({ kind: 'halt', army: id })).toBe('The army of General Theron has no march to stop.');
  });

  it('waits a turn when the next step costs more than it has left', () => {
    const g = game({ hexes: row(5), seats: { basin: '0,0' } }), id = g.army('basin').id;
    g.s = put(g.s, id, { left: 50 });
    expect(g.api.plan(g.s, id, '2,0')!.stops).toEqual([0, 2]);
    g.do({ kind: 'march', army: id, to: '2,0' });
    expect(g.army('basin')).toMatchObject({ hex: '0,0', left: 50, goal: '2,0' });
    expect(g.text).toContain('sets out for the Seat basin region next turn');
    g.do({ kind: 'endTurn' });
    expect(g.army('basin').hex).toBe('2,0');
  });

  it('a step dearer than a whole turn takes a whole turn, and only a rested army starts it', () => {
    const g = game({ hexes: row(3), seats: { basin: '0,0' }, parts: { '1,0': { slope: 10 } } }), id = g.army('basin').id;
    expect(g.api.reach(g.s, id).get('1,0')).toBeCloseTo(6);
    expect(g.api.plan(g.s, id, '2,0')!.stops).toEqual([1, 2]);
    g.do({ kind: 'march', army: id, to: '2,0' });
    expect(g.army('basin')).toMatchObject({ hex: '1,0', left: 0, goal: '2,0' });
    g.s = put(g.s, id, { hex: '0,0', left: 399 });
    expect([...g.api.reach(g.s, id).keys()]).toEqual(['0,0']);
  });

  it('never gains allowance by marching in pieces, or by saving in between', () => {
    const parts = Object.fromEntries(row(9).map((h, i) => [h, { slope: 0.0137 * (i + 1) }])), o = { hexes: row(9), seats: { basin: '0,0' }, parts, rules: { allowance: 12 } };
    const whole = game(o), steps = game(o), saved = game(o), id = whole.army('basin').id;
    whole.do({ kind: 'march', army: id, to: '7,0' });
    for (let q = 1; q <= 7; q++) for (const g of [steps, saved]) { g.do({ kind: 'march', army: id, to: `${q},0` }); if (g === saved) g.s = reload(g.s); }
    expect(saved.s).toEqual(steps.s);
    const lost = whole.army('basin').left - steps.army('basin').left;
    expect(lost).toBeGreaterThanOrEqual(0);
    expect(lost).toBeLessThanOrEqual(7); // at most a hundredth for each order
  });

  it('says in plain words why it will not go', () => {
    const g = game({ hexes: [...row(6), '9,9'], seats: { basin: '0,0', valley: '5,0' }, high: ['3,0'] }), id = g.army('basin').id;
    expect(g.no({ kind: 'march', army: id, to: '0,0' })).toBe('The army of General Theron already stands there.');
    expect(g.no({ kind: 'march', army: id, to: '3,0' })).toBe('That ground is too high for an army to cross.');
    expect(g.no({ kind: 'march', army: id, to: '40,0' })).toBe('That is off the edge of the map.');
    expect(g.no({ kind: 'march', army: id, to: '9,9' })).toBe('There is no way there by land.');
    expect(g.no({ kind: 'march', army: g.army('valley').id, to: '4,0' })).toBe('The Aquilar army of General Aurelio is not yours to command. You lead Tallas.');
    expect(g.no({ kind: 'march', army: 99, to: '1,0' })).toBe('That army is no more.');
    expect(g.no({ kind: 'battle', winner: 0, units: [[], []] })).toBe('There is no battle to settle.');
    expect(g.api.reach(g.s, 99).size).toBe(0);
    expect(g.api.plan(g.s, 99, '1,0')).toBeNull();
  });
});

describe('winter on a pass', () => {
  const o = { hexes: row(8), seats: { basin: '0,0' as string }, snow: [DONNER], rules: { allowance: 3 } };
  it('takes 15% of an army caught there, once, and lets it march out', () => {
    const g = game({ ...o, seats: { basin: '0,0' } }, 3), id = g.army('basin').id, before = g.army('basin');
    g.do({ kind: 'march', army: id, to: '3,0' }).do({ kind: 'endTurn' });
    const after = g.army('basin');
    after.units.forEach((u, i) => expect(u.men).toBe(before.units[i]!.men - Math.round(before.units[i]!.men * 0.15)));
    expect(g.text).toContain(`Winter catches the army of General Theron on Donner Pass. It loses ${count(before) - count(after)} men and can still march out.`);
    g.do({ kind: 'march', army: id, to: '5,0' }).do({ kind: 'endTurn' });
    expect(count(g.army('basin'))).toBe(count(after));
  });

  it('closes the way, and an army with a goal beyond it waits for spring and then goes on', () => {
    const g = game(o, 3), id = g.army('basin').id;
    g.s = put(g.s, id, { hex: '1,0', left: 100 });
    g.do({ kind: 'march', army: id, to: '6,0' });
    expect(g.army('basin')).toMatchObject({ hex: '2,0', goal: '6,0' });
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '2,0', left: 300, goal: '6,0' });
    expect(g.text).toContain('Snow closes Donner Pass in winter, and there is no other way.');
    expect(g.no({ kind: 'march', army: id, to: '3,0' })).toBe('Snow closes Donner Pass in winter. It opens in spring.');
    g.do({ kind: 'endTurn' });
    expect(g.army('basin').hex).toBe('4,0');
  });
});

describe('on the real map', () => {
  const world = realWorld(), api = createCampaign(world);
  const map = marchMap({ hexes: marchHexes(world.regions.regions.flatMap(r => r.hexes), new Map(world.terrain.hexes.map(t => [t.id, t])), new Map(world.movement.hexes.map(h => [h.id, h]))), roads: world.roads.roads, rivers: world.rivers, rules: world.movement.rules, straits: world.movement.meta.straits, snow: world.movement.snow });

  it('marches from capital to capital hex for hex and turn for turn as the map does today', () => {
    const seats = new Map(FACTIONS.map(f => [f, world.regions.regions.find(r => r.seat && r.faction === f)!.hex]));
    for (const faction of FACTIONS) for (const to of FACTIONS) {
      if (to === faction) continue;
      const s0 = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
      // Alone on the map, because today's map knows no enemies. All of it is his, so nobody raises any either.
      const all = <T extends object>(o: T): T => Object.fromEntries(Object.keys(o).map(k => [k, faction])) as T, g = new Game(api, { ...s0, regions: all(s0.regions), towns: all(s0.towns), armies: s0.armies.filter(a => a.faction === faction), garrisons: {} }), id = g.s.armies[0]!.id, goal = seats.get(to)!;
      const m = new Marches(map, [{ code: faction, name: '', at: g.s.armies[0]!.hex, left: map.rules.allowance, plan: null }]), a = m.armies[0]!;
      const go = () => { if (a.plan) { const n = m.thisTurn(a, a.plan); if (n) m.arrive(a, a.plan, n, true); } };
      a.plan = m.planTo(a, goal);
      expect(api.plan(g.s, id, goal)).toEqual({ hexes: a.plan!.path.hexes, stops: a.plan!.stops });
      go();
      g.do({ kind: 'march', army: id, to: goal });
      for (let t = 0; t < 12 && a.plan; t++) {
        expect(g.s.armies[0]!.hex).toBe(a.at);
        expect(Math.abs(g.s.armies[0]!.left / 100 - a.left)).toBeLessThan(0.0101);
        m.endTurn(); go();
        g.do({ kind: 'endTurn' });
      }
      expect(g.s.armies[0]!.hex).toBe(goal);
    }
  });

  it('can march to exactly the hexes it says are in reach, in every season', () => {
    for (const turn of [1, 2, 3, 4]) for (const faction of FACTIONS) {
      const s = { ...mainOnly(api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), turn }, a = armyOf(s, faction), near = api.reach(s, a.id);
      expect(near.size).toBeGreaterThan(20);
      expect([...sharedReach(map, a.hex, map.rules.allowance, { season: seasonOf(turn), faction })].every(([h, c]) => near.get(h) === c)).toBe(true);
      const hexes = [...near.keys()], edge = new Set(hexes.flatMap(neighbours).filter(h => !near.has(h)));
      for (const to of [...hexes.filter((_, i) => i % 9 === 0), ...[...edge].filter((_, i) => i % 6 === 0)]) {
        if (to === a.hex) continue;
        const r = api.apply(s, { kind: 'march', army: a.id, to });
        if (near.has(to)) {
          expect(r.ok).toBe(true);
          if (r.ok) { expect(armyOf(r.state, faction).hex).toBe(to); expect(armyOf(r.state, faction).left).toBe(Math.max(0, a.left - Math.ceil(near.get(to)! * 100 - 1e-6))); }
        } else if (r.ok) expect(armyOf(r.state, faction)).toMatchObject({ goal: to });
      }
    }
  });
});
