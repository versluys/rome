// Gate: the marching rules, on small made-up ground and on the committed map.
import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { HEX_MILES, type HexGridFile, type HexTerrainFile, type MovementFile, type RegionsFile, type RiverHexesFile, type RoadsFile } from '../../src/shared/hexmap';
import { findPath, INTERIM_RULES, marchHexes, marchMap, reach, snowbound, stepCost, stepKey, turnStops, type MarchInput } from '../../src/shared/march';

const row = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `${i},0`, parts: {} }));
const base: MarchInput = { hexes: row(6), roads: [], rivers: { blocked: [], slow: [], crossings: [] }, rules: INTERIM_RULES };
const summer = { season: 'summer' } as const;

it('flat open ground costs 1 a hex, a road less, a river more, a big river everything', () => {
  expect(findPath(marchMap(base), '0,0', '5,0', summer)!.total).toBeCloseTo(5);
  const road = marchMap({ ...base, roads: [{ id: 'a-b', from: 'a', to: 'b', surface: 'dirt', class: 'major', miles: 50, hexes: ['0,0', '1,0', '2,0'] }] });
  expect(stepCost(road, '1,0', '0,0', summer)).toBeCloseTo(INTERIM_RULES.road.dirt.summer);
  expect(stepCost(road, '2,0', '3,0', summer)).toBe(1);
  const slow = marchMap({ ...base, rivers: { ...base.rivers, slow: [{ a: '1,0', b: '0,0', river: 'x' }] } });
  expect(stepCost(slow, '0,0', '1,0', summer)).toBeCloseTo(1 + INTERIM_RULES.slowRiver);
  const wall = marchMap({ ...base, rivers: { ...base.rivers, blocked: [{ a: '2,0', b: '3,0', river: 'x' }] } });
  expect(stepCost(wall, '3,0', '2,0', summer)).toBe(Infinity);
  expect(findPath(wall, '0,0', '5,0', summer)).toBeNull();
  expect(findPath(marchMap({ ...base, straits: [['2,0', '3,0']] }), '0,0', '5,0', summer)).toBeNull();
});

it('snow closes a pass in winter to those outside it, and lets out those caught on it', () => {
  const m = marchMap({ ...base, snow: [{ name: 'Donner', ft: 7088, lineFt: 6992, hexes: ['2,0', '3,0'] }] }), winter = { season: 'winter' } as const;
  expect(findPath(m, '0,0', '5,0', winter)).toBeNull();
  expect(findPath(m, '0,0', '5,0', summer)).not.toBeNull();
  expect(findPath(m, '2,0', '5,0', winter)).not.toBeNull();
  expect(findPath(m, '2,0', '0,0', winter)).not.toBeNull();
  expect(snowbound(m, '2,0', 'winter')).toBe('Donner');
  expect(snowbound(m, '2,0', 'autumn')).toBeUndefined();
});

it('traits ease one part, reach stops at the budget, and turns split a long path', () => {
  const m = marchMap({ ...base, hexes: row(6).map(h => ({ ...h, parts: { forest: 1 } })) });
  expect(stepCost(m, '0,0', '1,0', { season: 'summer', faction: 'cascadia' })).toBeLessThan(stepCost(m, '0,0', '1,0', { season: 'summer', faction: 'valley' }));
  expect([...reach(m, '0,0', 4, summer).keys()].sort()).toEqual(['0,0', '1,0', '2,0']);
  const p = findPath(m, '0,0', '5,0', summer)!;
  expect(turnStops(p, 4, 4)).toEqual([2, 4, 5]);
  expect(turnStops(p, 0, 1)).toEqual([0, 1, 2, 3, 4, 5]); // each step costs more than a turn, and still gets there
  expect(turnStops(p, 1, 1)[0]).toBe(1); // a fresh army takes such a step at once, or it would wait forever
});

const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}`, 'utf8')) as T;
const MOVE = `movement-${HEX_MILES}mi.json`;
it('on the real map every road can be marched, end to end', () => {
  const grid = read<HexGridFile>(`grid-${HEX_MILES}mi.json`), terrain = new Map(read<HexTerrainFile>(`terrain-${HEX_MILES}mi.json`).hexes.map(t => [t.id, t]));
  const mv = existsSync(`data/hex/${MOVE}`) ? read<MovementFile>(MOVE) : undefined, roads = read<RoadsFile>(`roads-${HEX_MILES}mi.json`).roads;
  const playable = grid.hexes.filter(h => Object.keys(h.states).length || h.regions).map(h => h.id);
  const m = marchMap({ hexes: marchHexes(playable, terrain, mv && new Map(mv.hexes.map(h => [h.id, h]))), roads, rivers: read<RiverHexesFile>(`rivers-${HEX_MILES}mi.json`), rules: mv?.rules ?? INTERIM_RULES, straits: mv?.meta.straits, snow: mv?.snow });
  const broken = roads.flatMap(r => r.hexes.slice(1).map((h, i) => [r.id, r.hexes[i]!, h] as const)).filter(([, a, b]) => !Number.isFinite(stepCost(m, a, b, summer)));
  expect(broken).toEqual([]);
  expect(m.road.has(stepKey(roads[0]!.hexes[0]!, roads[0]!.hexes[1]!))).toBe(true);
  // San Diego to Seattle, the length of the map.
  const at = new Map(read<RegionsFile>(`regions-${HEX_MILES}mi.json`).regions.map(r => [r.id, r.hex]));
  const p = findPath(m, at.get('coronado')!, at.get('adriatica')!, summer)!, turns = turnStops(p, m.rules.allowance, m.rules.allowance).length;
  console.log(`march: Coronado to Adriatica ${p.hexes.length - 1} hexes, cost ${p.total.toFixed(1)}, ${turns} turns${mv ? '' : ' (interim rules)'}`);
  if (mv?.snow) {
    // Winter shuts Donner, and the way round is much longer. No capital is cut off.
    const cost = (a: string, b: string, season: 'summer' | 'winter') => findPath(m, at.get(a)!, at.get(b)!, { season })!.total;
    expect(cost('gabriel', 'lahontan', 'winter')).toBeGreaterThan(cost('gabriel', 'lahontan', 'summer') * 2);
    const ways = (season: 'summer' | 'winter') => { const r = reach(m, at.get('gabriel')!, 1e9, { season }); return [...at.values()].filter(h => r.has(h)).length; };
    expect(ways('winter')).toBe(ways('summer'));
  }
  // Nobody walks to Vancouver Island.
  if (mv?.meta.straits) expect(findPath(m, at.get('adriatica')!, at.get('victoria')!, summer)).toBeNull();
  if (mv) { expect(turns).toBeGreaterThanOrEqual(5); expect(turns).toBeLessThanOrEqual(8); }
});
