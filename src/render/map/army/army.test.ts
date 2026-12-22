import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INTERIM_RULES, findPath, marchHexes, marchMap, reach, stepKey, turnStops } from '../../../shared/march';
import type { HexGridFile, HexTerrainFile, MovementFile, RegionsFile, RiverHexesFile, RoadsFile } from '../../../shared/hexmap';
import { Marches, type Army } from './march';
import { buildRoute, facingAt, onFerry, pointAt, RoadNet, slice, type Pt, type Route } from './route';
import { MarchWords } from './words';

const json = <T>(f: string) => JSON.parse(readFileSync(new URL(`../../../../data/hex/${f}`, import.meta.url), 'utf8')) as T;
const grid = json<HexGridFile>('grid-10mi.json'), terrain = new Map(json<HexTerrainFile>('terrain-10mi.json').hexes.map(t => [t.id, t])), regions = json<RegionsFile>('regions-10mi.json').regions, roads = json<RoadsFile>('roads-10mi.json'), rivers = json<RiverHexesFile>('rivers-10mi.json');
const map = marchMap({ hexes: marchHexes(regions.flatMap(r => r.hexes), terrain), roads: roads.roads, rivers, rules: INTERIM_RULES });
const net = new RoadNet(roads.tracks, grid.meta.radiusM);
const crossings = new Map(rivers.crossings.flatMap(c => c.steps.map(([a, b]) => [stepKey(a, b), { at: [c.xy[0] / 1000, c.xy[1] / 1000] as Pt, ferry: c.kind === 'ferry' }] as const)));
const route = (hexes: string[], start?: Pt): Route => buildRoute(net, { hexes, start: start ?? net.centre(hexes[0]!), spot: h => net.centre(h), onRoad: (a, b) => map.road.has(stepKey(a, b)), crossing: (a, b) => crossings.get(stepKey(a, b)) });
const capital = (id: string) => regions.find(r => r.id === id)!;
const length = (r: Route) => r.cum[r.cum.length - 1]!;
const who = { season: 'spring', faction: 'valley' } as const;
const army = (at: string): Army => ({ code: 'valley', name: 'Aquilar army', at, left: map.rules.allowance, plan: null });

describe('the line an army walks', () => {
  it('follows every road at the length of its own track', () => {
    for (const r of roads.roads) {
      const a = capital(r.from).xy, w = route(r.hexes, [a[0] / 1000, a[1] / 1000]);
      expect(length(w) / (r.miles * 1.609344), r.id).toBeGreaterThan(0.9);
      expect(length(w) / (r.miles * 1.609344), r.id).toBeLessThan(1.15);
    }
  });
  it('gives each hex a standing place on the line, in order, and never jumps', () => {
    for (const to of ['yuba', 'coronado', 'payette', 'adriatica', 'victoria']) {
      const p = findPath(map, capital('gabriel').hex, capital(to).hex, who)!, w = route(p.hexes);
      expect(w.marks).toHaveLength(p.hexes.length);
      w.marks.forEach((m, i) => { if (i) expect(m).toBeGreaterThanOrEqual(w.marks[i - 1]!); });
      expect(w.marks[w.marks.length - 1]).toBeCloseTo(length(w));
      for (let i = 1; i < w.pts.length; i++) expect(Math.hypot(w.pts[i]![0] - w.pts[i - 1]![0], w.pts[i]![1] - w.pts[i - 1]![1])).toBeLessThan(1.01);
      // Each stop lies in its hex or just over the edge.
      p.hexes.forEach((h, i) => { const [x, z] = pointAt(w, w.marks[i]!), [cx, cz] = net.centre(h); expect(Math.hypot(x - cx, z - cz), `${to} ${h}`).toBeLessThan(14); });
    }
  });
  it('rides the ferry where the road does, and only there', () => {
    const r = roads.roads.find(x => x.id === 'adriatica-rainier')!, w = route(r.hexes);
    expect(w.wet).toHaveLength(1);
    const [a, b] = w.wet[0]!;
    expect(onFerry(w, (a + b) / 2)).toBe(true);
    expect(onFerry(w, a - 1)).toBe(false);
    expect(Math.hypot(pointAt(w, (a + b) / 2)[0] - -345.5, pointAt(w, (a + b) / 2)[1] - 818.2)).toBeLessThan(2);
  });
  it('cuts and faces along the way', () => {
    const w = route(['0,0', '1,0', '2,0']), half = length(w) / 2;
    expect(slice(w, 0, half)[0]).toEqual(w.pts[0]);
    expect(pointAt(w, -5)).toEqual(w.pts[0]);
    const f = facingAt(w, half, 3);
    expect(f).toBeGreaterThan(0); // q grows eastward
    expect(f).toBeLessThan(Math.PI);
  });
});

describe('turns', () => {
  it('walks what the allowance pays for, keeps the rest planned, and goes on next turn', () => {
    const from = capital('gabriel').hex, goal = capital('coronado').hex, g = new Marches(map, [army(from)]), a = g.armies[0]!, p = g.planTo(a, goal)!;
    expect(p.stops).toEqual(turnStops(p.path, a.left, map.rules.allowance));
    expect(p.stops.length).toBeGreaterThan(1);
    const n = g.thisTurn(a, p);
    g.arrive(a, p, n, true);
    expect(a.at).toBe(p.path.hexes[n]);
    expect(a.left).toBeCloseTo(map.rules.allowance - p.path.costs[n]!);
    expect(g.thisTurn(a, a.plan!)).toBe(0); // spent
    g.endTurn();
    expect(g.season).toBe('summer');
    expect(a.left).toBe(map.rules.allowance);
    let turns = 1;
    while (a.plan && turns++ < 20) { g.arrive(a, a.plan, g.thisTurn(a, a.plan), true); g.endTurn(); }
    expect(a.at).toBe(goal);
  });
  it('drops the plan when he is told to stop', () => {
    const g = new Marches(map, [army(capital('gabriel').hex)]), a = g.armies[0]!, p = g.planTo(a, capital('yuba').hex)!;
    g.arrive(a, p, 1, false);
    expect(a.plan).toBeNull();
    expect(a.at).toBe(p.path.hexes[1]);
  });
  it('lets a rested army take one step dearer than a turn', () => {
    const m = { ...map, rules: { ...map.rules, allowance: 0.2 } }, g = new Marches(m, [{ ...army(capital('gabriel').hex), left: 0.2 }]), a = g.armies[0]!, p = g.planTo(a, capital('yuba').hex)!;
    expect(g.thisTurn(a, p)).toBe(1);
    g.arrive(a, p, 1, true);
    expect(a.left).toBe(0);
    expect(g.thisTurn(a, a.plan!)).toBe(0);
  });
  it('reaches only hexes within the allowance', () => { for (const c of reach(map, capital('gabriel').hex, 18, who).values()) expect(c).toBeLessThanOrEqual(18 + 1e-9); });
});

describe('the panel in plain words', () => {
  const words = new MarchWords({ map, terrain, regions, rivers, roads: roads.roads, centre: h => net.centre(h), toWorld: (lon, lat) => [(lon + 118) * 85, (lat - 40) * 111] });
  const from = capital('gabriel').hex;
  it('adds its causes up to the cost of the way', () => {
    const p = findPath(map, from, capital('solano').hex, who)!, c = words.causes(p, who);
    expect(words.roadSteps(p)).toBeGreaterThan(0);
    expect(c.map(x => x.what)).toContain('the Sacramento ferry');
    // What is left after the causes is the plain 1 per hex, at the road's or the season's factor.
    const plain = p.hexes.slice(1).reduce((s, h, i) => { const r = map.road.get(stepKey(p.hexes[i]!, h)); return s + (r ? map.rules.road[r].spring : Math.min(1, map.rules.season.spring)); }, 0);
    expect(c.reduce((s, x) => s + x.cost, plain)).toBeCloseTo(p.total);
  });
  it('says what stops an army', () => {
    const high = regions.flatMap(r => r.hexes).find(h => terrain.get(h)!.impassable)!;
    expect(words.whyNot(high, from, who, { sea: false })).toMatch(/^Too high to cross\./);
    expect(words.whyNot('-99,0', from, who, { sea: true })).toMatch(/^Open sea/);
    expect(words.whyNot('99,0', from, who, { sea: false })).toMatch(/^Off the edge/);
    const cut = { ...map, blocked: new Set([...map.blocked, ...[...map.extra.keys()].filter(k => crossings.has(k))]) };
    const w2 = new MarchWords({ map: cut, terrain, regions, rivers, roads: roads.roads, centre: h => net.centre(h), toWorld: () => [0, 0] });
    expect(w2.whyNot(capital('coulee').hex, capital('umatilla').hex, who, { sea: false })).toMatch(/^The (Columbia|Snake) is in the way\. Nearest crossing: the \w+ near \w+\.$/);
  });
  it('explains a long way round a river', () => {
    const said = new Set<string>();
    for (const s of rivers.blocked) { const p = findPath(map, s.a, s.b, who), d = p && words.detour(p, who); if (d) said.add(d); }
    expect([...said].some(s => /is in the way, so he goes round by the (ford|ferry) near \w+\.$/.test(s))).toBe(true);
    for (const s of said) expect(s).not.toMatch(/undefined|\u2014/);
  });
});

describe('winter', () => {
  const mv = json<MovementFile>('movement-10mi.json'), donner = mv.snow!.find(p => p.name === 'Donner')!.hexes[0]!, from = capital('gabriel').hex;
  const cold = marchMap({ hexes: marchHexes(regions.flatMap(r => r.hexes), terrain, new Map(mv.hexes.map(h => [h.id, h]))), roads: roads.roads, rivers, rules: mv.rules, straits: mv.meta.straits, snow: mv.snow });
  const words = new MarchWords({ map: cold, terrain, regions, rivers, roads: roads.roads, centre: h => net.centre(h), toWorld: () => [0, 0] }), winter = { season: 'winter', faction: 'valley' } as const;
  it('catches an army on a closed pass once, then lets it out', () => {
    const g = new Marches(cold, [army(donner), army(from)]), [a, b] = g.armies as [Army, Army];
    g.endTurn(); g.endTurn();
    expect([g.season, a.caught, a.strength]).toEqual(['autumn', undefined, undefined]);
    g.endTurn();
    expect([g.season, a.caught, a.strength]).toEqual(['winter', 'Donner', 0.85]);
    expect(b.strength).toBeUndefined();
    expect(g.planTo(a, from)).not.toBeNull();
    expect(g.planTo(b, donner)).toBeNull();
    g.endTurn();
    expect([a.caught, a.strength]).toEqual([undefined, 0.85]);
  });
  it('says so in plain words', () => {
    expect(words.whyNot(donner, from, winter, { sea: false })).toBe('Snow closes Donner Pass in winter. It opens in spring.');
    expect(words.detour(findPath(cold, from, capital('lahontan').hex, winter)!, winter)).toBe('Snow closes Donner Pass in winter, so he goes round.');
    expect(words.detour(findPath(cold, from, capital('lahontan').hex, { ...winter, season: 'autumn' })!, { ...winter, season: 'autumn' })).toBeNull();
    expect(words.beforeWinter(donner, 'winter')).toBe('Snow closes Donner Pass next turn. An army caught there loses men.');
    expect(words.beforeWinter(donner, 'summer')).toBeNull();
  });
});
