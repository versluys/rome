// The ground the player sees and has seen: the fog's own rule for every hex, kept small, in one form.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { readLand } from '../../src/campaign/land';
import { SIGHT_ARMY } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, Game, mainOnly, put, realWorld, reload, row, small } from './world';

const world = realWorld(), api = createCampaign(world), hexes = world.grid.hexes.map(h => h.id), capitals = world.regions.regions.map(r => r.hex);
const fresh = (faction: FactionCode): CampaignState => api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const older = (s: CampaignState): CampaignState => { const { explored: _, ...rest } = s; return rest; };
const union = (...all: Iterable<string>[]): Set<string> => new Set(all.flatMap(x => [...x]));

describe('the ground in sight', () => {
  it('is every hex of the map where another faction\'s army would not be hidden, and no other', () => {
    for (const faction of FACTIONS) {
      const s = mainOnly(fresh(faction)), foe = armyOf(s, FACTIONS.find(f => f !== faction)!), { sight } = api.ground(s);
      // One made-up army in every hex, and `sight` says which of them he sees.
      const scouts = hexes.map((hex, i): CampaignArmy => ({ ...foe, id: 1000 + i, hex, units: [] })), seen = api.sight({ ...s, armies: [...mainOnly(s).armies.filter(a => a.faction === faction), ...scouts] });
      expect(sight).toEqual(new Set(scouts.filter(a => seen.has(a.id)).map(a => a.hex)));
      expect(sight.size).toBeGreaterThan(400);
      expect(sight.size).toBeLessThan(hexes.length * 0.6); // Tallas's land is half the map
    }
  });
});

describe('the ground he knows', () => {
  it('is at first what he sees and the capital of every region', () => {
    for (const faction of FACTIONS) {
      const s = fresh(faction), { sight, known } = api.ground(s);
      expect(known).toEqual(union(sight, capitals));
      expect(capitals.some(h => !sight.has(h))).toBe(true);
      // Towns are still to be found.
      expect(world.settlements.towns.some(t => !known.has(t.hex))).toBe(true);
    }
  });

  it('grows with every hex walked through, and nothing is forgotten when the army has gone on', () => {
    const s = older(mainOnly(fresh('southland'))), me = armyOf(s, 'southland'), goal = armyOf(s, 'valley').hex, g = new Game(api, { ...s, turn: 2 });
    g.do({ kind: 'march', army: me.id, to: goal });
    const walked = g.events.flatMap(e => (e.army === me.id ? e.path ?? [] : [])), { sight, known } = api.ground(g.s), from = walked.map(h => api.groundFrom({ ...s, regions: g.s.regions, towns: g.s.towns }, me.id, h).sight); // it took what stood empty on its way
    expect(new Set(walked).size).toBeGreaterThan(8);
    expect(known).toEqual(union(...from, capitals));
    expect(sight).toEqual(from.at(-1));
    expect([...from[0]!].some(h => !sight.has(h))).toBe(true); // out of sight again, and still known
    g.do({ kind: 'endTurn' });
    for (const h of known) expect(api.ground(g.s).known.has(h)).toBe(true);
  });

  it('grows with the ground his army is chased over or beaten back to', () => {
    const o = { hexes: row(80), seats: { valley: '79,0', basin: '0,0', cascadia: '43,0' }, rules: { allowance: 30 } }, lane = createCampaign(small(o));
    const s0 = put({ ...mainOnly(lane.newGame({ seed: 1, faction: 'basin' })), turn: 2 }, 2, { hex: '40,0' });
    const small_ = put(s0, 2, { units: [{ ...s0.armies[1]!.units[1]!, men: 20 }] }), g = new Game(lane, { ...small_, regions: { ...small_.regions, 'r-valley': 'cascadia' } }); // he stands in Morivik's land, and its army comes for him
    g.do({ kind: 'endTurn' });
    const end = +g.army('basin').hex.split(',')[0]!;
    expect(end).toBeLessThan(33);
    expect(lane.ground(g.s).known).toEqual(union(row(SIGHT_ARMY + 1), Array.from({ length: 40 + SIGHT_ARMY - (end - SIGHT_ARMY) + 1 }, (_, i) => `${end - SIGHT_ARMY + i},0`), ['43,0', '79,0'])); // where he started, the way he fled, the capitals
  });

  it('from another hex is the sight from there and all he knew before', () => {
    const s = fresh('basin'), me = armyOf(s, 'basin'), to = armyOf(s, 'cascadia').hex, there = api.groundFrom(s, me.id, to);
    expect(there.sight).toEqual(api.ground(put(s, me.id, { hex: to })).sight);
    expect(there.known).toEqual(union(api.ground(s).known, there.sight));
    expect(api.groundFrom(s, me.id, me.hex)).toEqual(api.ground(s));
    // An army that is not his moves nobody's eyes, and one that is not there neither.
    for (const id of [armyOf(s, 'cascadia').id, 9999]) expect(api.groundFrom(s, id, to)).toEqual(api.ground(s));
  });

  it('starts from what he sees now in an older save, and plays on from there', () => {
    const now = fresh('southland'), old = older(now), me = armyOf(old, 'southland');
    expect(api.ground(old)).toEqual(api.ground(now));
    expect(api.groundFrom(old, me.id, capitals[0]!)).toEqual(api.groundFrom(now, me.id, capitals[0]!));
    for (const o of [{ kind: 'endTurn' }, { kind: 'march', army: me.id, to: [...api.reach(old, me.id).keys()].at(-1)! }] as const) {
      const a = api.apply(old, o), b = api.apply(now, o);
      if (!a.ok || !b.ok) throw new Error('refused');
      expect(a.state.explored).toEqual(b.state.explored);
      expect(api.hash(a.state)).toBe(api.hash(b.state));
    }
    expect(old).not.toHaveProperty('explored');
  });
});

describe('the ground in a save', () => {
  it('is the same text for the same ground, whatever order it was found in', () => {
    const s1 = older(mainOnly(fresh('basin'))), s = { ...s1, armies: s1.armies.filter(a => a.faction === 'basin') }, me = armyOf(s, 'basin').id, stops = ['-10,10', '5,5', '-25,-30', '0,0'], land = readLand(world);
    const seen = (order: string[]) => order.reduce<CampaignState>((x, hex) => { const r = api.apply(put(x, me, { hex, left: 0 }), { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); return r.state; }, s).explored!;
    expect(stops.every(h => land.map.parts.has(h))).toBe(true);
    const one = seen(stops), other = seen([...stops].reverse());
    expect(JSON.stringify(other)).toBe(JSON.stringify(one));
    // As few runs as there can be: two of the same row never touch.
    const runs = one.map(x => x.split(',').map(Number) as [number, number, number]);
    runs.forEach(([r, a], i) => { if (i && runs[i - 1]![0] === r) expect(a).toBeGreaterThan(runs[i - 1]![2] + 1); });
    expect(union(runs.flatMap(([r, a, b]) => Array.from({ length: b - a + 1 }, (_, i) => `${a + i},${r}`)), capitals)).toEqual(api.ground({ ...s, explored: one }).known);
  });

  it('stays small with the whole map known, and runs that reach off the map do no harm', () => {
    const wide = Array.from({ length: 400 }, (_, i) => `${i - 200},-300,300`), r = api.apply({ ...fresh('basin'), explored: wide }, { kind: 'endTurn' });
    if (!r.ok) throw new Error(r.reason);
    expect(api.ground(r.state).known).toEqual(new Set(hexes));
    const bytes = JSON.stringify(r.state.explored).length;
    console.log(`the whole map known: ${r.state.explored!.length} runs, ${bytes} bytes, in a state of ${JSON.stringify(r.state).length}`);
    expect(bytes).toBeLessThan(4000);
    expect(reload(r.state)).toEqual(r.state);
  });

  it('is cheap enough to ask for every hex of a walk', () => {
    const s = { ...fresh('basin'), explored: Array.from({ length: 400 }, (_, i) => `${i - 200},-300,300`) }, me = armyOf(s, 'basin').id, times: number[] = [];
    for (let i = 0; i < 600; i++) { const t = performance.now(); api.groundFrom(s, me, hexes[i * 13]!); times.push(performance.now() - t); }
    const [median, slow] = [0.5, 0.95].map(p => times.slice(100).sort((a, b) => a - b)[Math.floor(500 * p)]!) as [number, number];
    console.log(`groundFrom, whole map known: median ${median.toFixed(2)} ms, 95 in 100 under ${slow.toFixed(2)} ms`);
    expect(median).toBeLessThan(8); // measured 1 to 2 ms; the rest is room for a slow build machine
  });
});

