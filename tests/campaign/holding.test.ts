// The ground an army holds: a march ends in the first hex of it, and goes on only by attacking or turning away.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart, readLand } from '../../src/campaign/land';
import { FACTIONS, type CampaignArmy, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours, stepCost } from '../../src/shared/march';
import { armyOf, Game, mainOnly, put, realWorld, row, small, type Small } from './world';

const disc = (n: number): string[] => { const out: string[] = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) if (Math.abs(q + r) <= n) out.push(`${q},${r}`); return out; };
/** Tallas plays, in summer: a step costs 1. The land is its own, so that no steward comes for it. */
const game = (o: Small): Game => { const api = createCampaign(small(o)); return new Game(api, { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn: 2 }); };
const field = (o: Partial<Small> = {}): Game => game({ hexes: disc(12), seats: { basin: '-6,0', cascadia: '0,0' }, rules: { allowance: 24 }, ...o });
const few = (g: Game, f: FactionCode, men: number): void => { const a = g.army(f); g.s = put(g.s, a.id, { units: [{ ...a.units[1]!, men }] }); };

describe('the ground an army holds', () => {
  it('is its own hex and the six around it, for every size of army, and only against its enemies', () => {
    const g = field(), id = g.army('basin').id, foe = g.army('cascadia').id, held = new Map(['0,0', ...neighbours('0,0')].map(h => [h, foe]));
    expect(new Map([...g.api.holds(g.s, id)].sort())).toEqual(new Map([...held].sort()));
    few(g, 'cascadia', 3);
    expect(g.api.holds(g.s, id).size).toBe(7);
    // Of another faction's army nothing is told, and there is nothing to hold against oneself.
    expect(g.api.holds(g.s, foe).size).toBe(0);
    expect(g.api.holds(put(g.s, foe, { faction: 'basin' }), id).size).toBe(0);
  });

  it('does not reach across a river or a cliff that the army could not step over', () => {
    const g = field({ blocked: [['0,0', '1,0']], high: ['0,1'] }), held = g.api.holds(g.s, g.army('basin').id);
    expect(held.has('1,0')).toBe(false);
    expect(held.has('0,1')).toBe(false);
    expect(held.size).toBe(5);
    // So an army walks past on the other bank.
    const bank = game({ hexes: [...row(12), ...Array.from({ length: 12 }, (_, i) => `${i},1`)], seats: { basin: '0,0', cascadia: '6,1' }, blocked: [...row(12).flatMap((h, i): [string, string][] => [[h, `${i},1`], ...(i ? [[h, `${i - 1},1`] as [string, string]] : [])])], rules: { allowance: 24 } });
    expect(bank.do({ kind: 'march', army: bank.army('basin').id, to: '11,0' }).army('basin').hex).toBe('11,0');
  });

  it('is known only of armies in sight', () => {
    const g = game({ hexes: row(40), seats: { basin: '0,0', cascadia: '39,0' } }), id = g.army('basin').id, foe = g.army('cascadia').id, at = (hex: string) => g.api.holds(put({ ...g.s, regions: { ...g.s.regions, 'r-basin': 'valley' } }, foe, { hex }), id).size;
    expect([at('12,0'), at('13,0')]).toEqual([3, 0]);
  });
});

describe('a march at held ground', () => {
  it('ends in the first hex of it when the way round is long, keeps what is left and drops the goal', () => {
    // A lane three hexes wide: he holds all of it.
    const lane = (n: number) => Array.from({ length: n }, (_, i) => [`${i - 2},0`, `${i - 2},1`, `${i - 2},-1`]).flat();
    const g = field({ hexes: lane(30), seats: { basin: '0,0', cascadia: '10,0' } }), id = g.army('basin').id, foe = g.army('cascadia').id, p = g.api.plan(g.s, id, '20,0')!;
    expect(p.blockedBy).toBe(foe);
    expect(p.hexes).toHaveLength(10);
    expect(apart(p.hexes.at(-1)!, '10,0')).toBe(1);
    g.do({ kind: 'march', army: id, to: '20,0' });
    const me = g.army('basin');
    expect(me).toMatchObject({ hex: p.hexes.at(-1), left: 1500 });
    expect(me).not.toHaveProperty('goal');
    expect(g.s.battle).toBeUndefined();
    expect(g.text).toMatch(/The Morivik army of General Torvald is in its way\.$/);
    // From there the far goal is refused, the attack is one step, and going back is free.
    expect(g.api.plan(g.s, id, '20,0')).toBeNull();
    expect(g.no({ kind: 'march', army: id, to: '20,0' })).toBe('The Morivik army of General Torvald bars the way at Seat cascadia. Attack it, or march another way.');
    expect(new Game(g.api, g.s).do({ kind: 'march', army: id, to: '5,0' }).army('basin').left).toBe(1500 - 400);
    g.do({ kind: 'march', army: id, to: '10,0' });
    expect(g.s.battle).toMatchObject({ attacker: id, defender: foe });
  });

  it('straight from one held hex into another ends the turn, so that nobody creeps past in one', () => {
    const g = field(), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '-1,0' });
    expect(g.army('basin')).toMatchObject({ hex: '-1,0', left: 1900 });
    const creep = new Game(g.api, g.s).do({ kind: 'march', army: id, to: '0,-1' });
    expect(creep.army('basin')).toMatchObject({ hex: '0,-1', left: 0 });
    // Out and round costs what it costs.
    expect(g.do({ kind: 'march', army: id, to: '-2,0' }).army('basin').left).toBe(1800);
  });

  it('goes round when that costs half a turn more or less, or still gets there this turn, and else does not', () => {
    // A wall of high ground with him in the gap, and another gap `far` hexes up.
    const wall = (far: number, allowance: number) => game({ hexes: disc(16), seats: { basin: '-3,0', cascadia: '0,0' }, high: disc(16).filter(h => h.startsWith('0,') && !['0,0', `0,${far}`].includes(h)), rules: { allowance } });
    const len = (far: number, allowance: number) => { const g = wall(far, allowance), p = g.api.plan(g.s, g.army('basin').id, '3,0')!; return [p.hexes.length - 1, p.blockedBy !== undefined]; };
    expect(len(3, 8)).toEqual([9, false]); // straight through is 6
    expect(len(4, 8)).toEqual([2, true]); // 11
    expect(len(4, 11)).toEqual([11, false]);
  });

  it('at the enemy himself goes in and attacks with one order, also past the edge of what he holds', () => {
    const g = field().do({ kind: 'march', army: 1, to: '0,0' });
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'met']);
    expect(g.s.battle).toMatchObject({ hex: '0,0' });
    expect(g.army('basin')).toMatchObject({ hex: '-1,0', left: 0 });
  });

  it('is stopped by an army nobody had seen when it is met, and nothing gives him away before', () => {
    const g = game({ hexes: row(60), seats: { basin: '0,0', cascadia: '20,0', valley: '59,0' }, rules: { allowance: 40 } });
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-basin': 'valley' }, armies: g.s.armies.filter(a => a.faction !== 'valley') };
    const id = g.army('basin').id, hidden = { ...g.s, armies: g.s.armies.filter(a => a.id === id) };
    expect(g.api.plan(g.s, id, '40,0')).toEqual(g.api.plan(hidden, id, '40,0'));
    expect([...g.api.reach(g.s, id)]).toEqual([...g.api.reach(hidden, id)]);
    g.do({ kind: 'march', army: id, to: '40,0' });
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'spotted', 'marched']);
    expect(g.army('basin')).toMatchObject({ hex: '19,0', left: 2100 });
  });

  it('of another faction is stopped by the player\'s armies the same way', () => {
    const g = field({ hexes: row(20), seats: { cascadia: '0,0', basin: '10,0', valley: '19,0' } }), foe = g.army('cascadia').id;
    few(g, 'basin', 40);
    g.s = put({ ...g.s, armies: g.s.armies.filter(a => a.faction !== 'valley') }, foe, { goal: '15,0' });
    // He is in its land, and a small army: its steward goes for him instead. Without that it stops beside him.
    g.s = { ...g.s, armies: g.s.armies.map(a => (a.id === foe ? { ...a, name: 'Morivik scouting party' } : a)) };
    g.do({ kind: 'endTurn' });
    expect(g.army('cascadia').hex).toBe('9,0');
    expect(g.army('basin').hex).toBe('10,0');
  });
});

it('on the real map the hexes in reach are the ones a march gets to this turn, with enemies and garrisons all round', () => {
  const world = realWorld(), api = createCampaign(world), land = readLand(world), ground = [...land.map.parts.keys()];
  let n = 1, asked = 0, blocked = 0, creeps = 0;
  const next = (m: number) => { n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff; return (n >> 8) % m; };
  for (let trial = 0; trial < 12; trial++) {
    const faction = FACTIONS[trial % 4]!, s0 = api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }), me = armyOf(s0, faction), hex = trial < 4 ? me.hex : land.places[next(54)]!.hex;
    if (s0.regions[land.regionOf.get(hex)!] !== faction && s0.garrisons![land.placeAt.get(hex)!.id]) { delete (s0.garrisons as Record<string, unknown>)[land.placeAt.get(hex)!.id]; }
    // Four enemies within 8 hexes, all in sight.
    const near = ground.filter(h => apart(h, hex) <= 8 && h !== hex && !land.placeAt.has(h)), foe = armyOf(s0, FACTIONS.find(f => f !== faction)!), foes: CampaignArmy[] = [];
    for (let i = 0; i < 4 && near.length; i++) { const h = near[next(near.length)]!; if (!foes.some(f => f.hex === h)) foes.push({ ...foe, id: 1000 + 20 * i, name: `Foe ${i}`, hex: h, units: foe.units.slice(0, 1 + next(9)).map((u, k) => ({ ...u, id: 1001 + 20 * i + k })) }); }
    const all: CampaignState = { ...s0, turn: 1 + (trial % 4), nextId: 2000, armies: [{ ...me, hex }, ...foes] }, views = api.places(all);
    // Only the garrisons he sees. One he does not see comes to light on the way and may bend it.
    const s: CampaignState = { ...all, garrisons: Object.fromEntries(Object.entries(all.garrisons!).filter(([id]) => views.get(id)?.garrison)) }, near_ = api.reach(s, me.id), held = api.holds(s, me.id);
    for (const h of [...near_.keys(), ...ground.filter(x => !near_.has(x) && apart(x, hex) < 12 && next(4) === 0)]) {
      if (h === hex || next(3)) continue;
      asked++;
      const r = api.apply(s, { kind: 'march', army: me.id, to: h }), there = foes.some(f => f.hex === h), p = land.placeAt.get(h), inside = !!p && s.regions[p.region] !== faction && !!s.garrisons![p.id];
      if (!near_.has(h)) { if (r.ok) { expect(armyOf(r.state, faction)?.hex).not.toBe(h); expect(r.state.battle?.hex).not.toBe(h); } continue; }
      if (!r.ok) throw new Error(`${h} is in reach and refused: ${r.reason}`);
      const now = r.state.armies.find(a => a.id === me.id)!;
      if (r.state.battle) { expect(r.state.battle.hex).toBe(h); expect(there || inside).toBe(true); continue; }
      expect(now.hex).toBe(h);
      const cost = Math.ceil(near_.get(h)! * 100 - 1e-6);
      if (held.has(hex) && held.has(h) && !there) { creeps++; expect([0, me.left - cost]).toContain(now.left); } else expect(now.left).toBe(Math.max(0, me.left - cost));
      const walked = r.events.filter(e => e.army === me.id).flatMap(e => e.path ?? []);
      // Between the first hex and the last there is no held one, and every step can be taken.
      if (!there && !inside) for (const x of walked.slice(1, -1)) if (x !== h) expect(held.has(x)).toBe(false);
      walked.forEach((x, i) => { if (i && x !== walked[i - 1]) expect(Number.isFinite(stepCost(land.map, walked[i - 1]!, x, { season: 'summer', faction }))).toBe(true); });
      blocked += [...near_.keys()].some(x => held.has(x)) ? 1 : 0;
    }
  }
  expect(asked).toBeGreaterThan(500);
  expect(blocked).toBeGreaterThan(150);
  expect(creeps).toBeGreaterThan(0);
}, 60_000);
