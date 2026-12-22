// Gate: the committed hex grids match the contract in src/shared/hexmap.ts.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { HEX_SIZES_MILES, type HexGridFile } from '../../src/shared/hexmap';

for (const miles of HEX_SIZES_MILES) {
  it(`data/hex/grid-${miles}mi.json follows rome-hex-grid/1`, () => {
    const f = JSON.parse(readFileSync(`data/hex/grid-${miles}mi.json`, 'utf8')) as HexGridFile;
    expect(f.meta.format).toBe('rome-hex-grid/1');
    expect(f.meta.hexMiles).toBe(miles);
    expect(f.hexes.length).toBe(f.meta.counts.hexes_in_file);
    const ids = new Set<string>();
    for (const h of f.hexes) {
      expect(h.id).toBe(`${h.q},${h.r}`);
      ids.add(h.id);
      for (const k of ['col', 'row', 'lat', 'lon', 'land', 'ocean', 'other'] as const) expect(typeof h[k]).toBe('number');
      expect(typeof h.coast).toBe('boolean');
      expect(Math.abs(h.land + h.ocean - 1)).toBeLessThan(0.001);
      for (const s of Object.keys(h.states)) expect(['CA', 'OR', 'WA', 'NV', 'ID']).toContain(s);
      if (h.regions !== undefined) {
        let sum = 0;
        for (const [k, v] of Object.entries(h.regions)) { expect(['VI', 'EB']).toContain(k); expect(v).toBeGreaterThan(0); sum += v ?? 0; }
        expect(sum).toBeLessThanOrEqual(h.other + 0.001); // region land is part of other
      }
    }
    expect(ids.size).toBe(f.hexes.length);
  });
}

import type { HexTerrainFile, HeightmapMeta, HexGridFile as Grid } from '../../src/shared/hexmap';

const CLASSES = ['plains', 'hills', 'mountains', 'forest', 'scrub', 'marsh', 'lake'];

for (const miles of HEX_SIZES_MILES) {
  it(`data/hex/terrain-${miles}mi.json follows rome-hex-terrain/1 and matches its grid`, () => {
    const t = JSON.parse(readFileSync(`data/hex/terrain-${miles}mi.json`, 'utf8')) as HexTerrainFile;
    const g = JSON.parse(readFileSync(`data/hex/grid-${miles}mi.json`, 'utf8')) as Grid;
    expect(t.meta.format).toBe('rome-hex-terrain/1');
    expect(t.meta.hexMiles).toBe(miles);
    expect(t.hexes.map(h => h.id)).toEqual(g.hexes.map(h => h.id));
    t.hexes.forEach((h, i) => {
      for (const k of ['elevMean', 'elevMin', 'elevMax', 'elevSd', 'slopeMean'] as const) expect(typeof h[k]).toBe('number');
      expect(h.elevMin).toBeLessThanOrEqual(h.elevMax);
      if (h.override !== undefined) { expect(typeof h.override).toBe('string'); expect(typeof h.impassable).toBe('boolean'); }
      let sum = 0;
      for (const [c, v] of Object.entries(h.terrain)) { expect(CLASSES).toContain(c); sum += v ?? 0; }
      expect(Math.abs(sum - (g.hexes[i]?.land ?? -1))).toBeLessThan(0.02);
    });
  });
}

it('data/hex/heightmap.json follows rome-heightmap/1', () => {
  const m = JSON.parse(readFileSync('data/hex/heightmap.json', 'utf8')) as HeightmapMeta;
  expect(m.format).toBe('rome-heightmap/1');
  expect(m.file).toBe('heightmap.png');
  expect(m.boundsM).toHaveLength(4);
  expect(m.width * m.cellM).toBeCloseTo(m.boundsM[2] - m.boundsM[0], 0);
  expect(m.height * m.cellM).toBeCloseTo(m.boundsM[3] - m.boundsM[1], 0);
  const g = JSON.parse(readFileSync('data/hex/grid-15mi.json', 'utf8')) as Grid;
  // #179: Vancouver Island south of 49 N is in every grid as region VI.
  expect(g.hexes.some(h => (h.regions?.VI ?? 0) > 0.5)).toBe(true);
  // #234: so is the land west of the Wasatch and north of the Colorado, as region EB.
  expect(g.hexes.some(h => (h.regions?.EB ?? 0) > 0.99)).toBe(true);
  expect(m.projection).toBe(g.meta.projection);
});

import type { LakesFile } from '../../src/shared/hexmap';

it('data/hex/lakes.json follows rome-lakes/1', () => {
  const f = JSON.parse(readFileSync('data/hex/lakes.json', 'utf8')) as LakesFile;
  expect(f.meta.format).toBe('rome-lakes/1');
  const g = JSON.parse(readFileSync('data/hex/grid-15mi.json', 'utf8')) as HexGridFile;
  expect(f.meta.projection).toBe(g.meta.projection);
  const ids = new Set<string>();
  for (const l of f.lakes) {
    ids.add(l.id);
    expect(['modern', 'historic']).toContain(l.kind);
    expect(l.polygons.length).toBeGreaterThan(0);
    for (const poly of l.polygons) for (const ring of poly) {
      expect(ring.length).toBeGreaterThanOrEqual(4);
      expect(ring[0]).toEqual(ring[ring.length - 1]);
    }
    if (l.kind === 'historic') expect(l.source.length).toBeGreaterThan(0);
  }
  expect(ids.size).toBe(f.lakes.length);
  for (const w of ['Tulare', 'Owens']) expect(f.lakes.some(l => l.kind === 'historic' && (l.name ?? '').startsWith(w))).toBe(true);
});

// Spiral 2 (#189). The pipeline's PR lands after this contract, so each check waits for its file.
import { existsSync } from 'node:fs';
import { HEX_MILES, type PeaksFile, type RegionsFile, type RoadsFile } from '../../src/shared/hexmap';

const REGIONS = `data/hex/regions-${HEX_MILES}mi.json`, ROADS = `data/hex/roads-${HEX_MILES}mi.json`, PEAKS = 'data/hex/peaks.json';
const read = <T>(p: string) => JSON.parse(readFileSync(p, 'utf8')) as T;
const FACTIONS = ['valley', 'southland', 'cascadia', 'basin'];

it.skipIf(!existsSync(REGIONS))('regions follow rome-regions/1 and cover every playable land hex once', () => {
  const f = read<RegionsFile>(REGIONS), g = read<HexGridFile>(`data/hex/grid-${HEX_MILES}mi.json`);
  expect(f.meta.format).toBe('rome-regions/1');
  expect(f.meta.projection).toBe(g.meta.projection);
  const want = g.hexes.filter(h => Object.keys(h.states).length || h.regions).map(h => h.id).sort();
  expect(f.regions.flatMap(r => r.hexes).sort()).toEqual(want);
  const ids = new Set(f.regions.map(r => r.id));
  expect(ids.size).toBe(f.regions.length);
  for (const r of f.regions) {
    expect(r.hexes).toContain(r.hex);
    for (const n of r.neighbours) expect(ids.has(n)).toBe(true);
  }
  for (const c of [...f.regions, ...f.candidates]) {
    expect(FACTIONS).toContain(c.faction);
    expect(['eric', 'suggested']).toContain(c.named);
    expect(c.name.length).toBeGreaterThan(0);
  }
  for (const c of f.candidates) expect(ids.has(c.id)).toBe(false);
  const seats = f.regions.filter(r => r.seat).map(r => r.faction).sort();
  if (seats.length) expect(seats).toEqual([...FACTIONS].sort());
});

it.skipIf(!existsSync(ROADS))('roads follow rome-roads/1, join capitals and stay on passable hexes', () => {
  const f = read<RoadsFile>(ROADS), reg = read<RegionsFile>(REGIONS);
  expect(f.meta.format).toBe('rome-roads/1');
  const shut = new Set(read<HexTerrainFile>(`data/hex/terrain-${HEX_MILES}mi.json`).hexes.filter(t => t.impassable).map(t => t.id));
  const hexOf = new Map(reg.regions.map(r => [r.id, r.hex]));
  for (const r of f.roads) {
    expect([r.hexes[0], r.hexes[r.hexes.length - 1]]).toEqual([hexOf.get(r.from), hexOf.get(r.to)]);
    expect(['dirt', 'paved']).toContain(r.surface);
    for (const y of r.ferries ?? []) { expect(r.hexes).toContain(y.hex); expect(y.km).toBeGreaterThan(0); }
    r.hexes.forEach((h, i) => {
      expect(shut.has(h)).toBe(false);
      if (!i) return;
      const [q0, r0] = r.hexes[i - 1]!.split(',').map(Number) as [number, number], [q1, r1] = h.split(',').map(Number) as [number, number];
      const dq = q1 - q0, dr = r1 - r0;
      expect((Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2).toBe(1);
    });
  }
  for (const t of f.tracks) expect(t.points.length).toBeGreaterThanOrEqual(2);
});

it.skipIf(!existsSync(PEAKS))('peaks follow rome-peaks/1', () => {
  const f = read<PeaksFile>(PEAKS);
  expect(f.meta.format).toBe('rome-peaks/1');
  expect(new Set(f.peaks.map(p => p.id)).size).toBe(f.peaks.length);
  for (const p of f.peaks) {
    expect([1, 2]).toContain(p.tier);
    expect(Math.abs(p.elevFt * 0.3048 - p.elevM)).toBeLessThan(1);
  }
});

// Spiral 3 (#204). The pipeline's PR lands after this contract, so each check waits for its file.
import type { RiverHexesFile, RiversFile } from '../../src/shared/hexmap';

const RIVERS = 'data/hex/rivers.json', RIVER_HEXES = `data/hex/rivers-${HEX_MILES}mi.json`;
const touch = (a: string, b: string) => {
  const [q0, r0] = a.split(',').map(Number) as [number, number], [q1, r1] = b.split(',').map(Number) as [number, number], dq = q1 - q0, dr = r1 - r0;
  return Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr) === 2;
};
const step = (a: string, b: string) => [a, b].sort().join('|');

it.skipIf(!existsSync(RIVERS))('rivers follow rome-rivers/1', () => {
  const f = read<RiversFile>(RIVERS);
  expect(f.meta.format).toBe('rome-rivers/1');
  const ids = new Set(f.rivers.map(r => r.id));
  expect(ids.size).toBe(f.rivers.length);
  for (const r of f.rivers) {
    expect(r.points.length).toBeGreaterThanOrEqual(2);
    expect(r.flow[0]![0]).toBe(0);
    r.flow.forEach(([k, cfs], i) => {
      expect(k).toBeLessThan(r.points.length);
      if (i) { expect(k).toBeGreaterThan(r.flow[i - 1]![0]); expect(cfs).toBeGreaterThanOrEqual(r.flow[i - 1]![1]); }
    });
    expect(r.cfs).toBe(r.flow[r.flow.length - 1]![1]);
    if (r.into !== undefined) expect(ids.has(r.into)).toBe(true);
  }
});

it.skipIf(!existsSync(RIVER_HEXES))('river hexes follow rome-river-hexes/1, and roads cross big rivers only at crossings', () => {
  const f = read<RiverHexesFile>(RIVER_HEXES), roads = read<RoadsFile>(ROADS).roads;
  expect(f.meta.format).toBe('rome-river-hexes/1');
  for (const s of [...f.blocked, ...f.slow]) expect(touch(s.a, s.b)).toBe(true);
  const blocked = new Set(f.blocked.map(s => step(s.a, s.b)));
  for (const s of f.slow) expect(blocked.has(step(s.a, s.b))).toBe(false);
  for (const r of roads) r.hexes.forEach((h, i) => { if (i) expect(blocked.has(step(r.hexes[i - 1]!, h))).toBe(false); });
  const names = new Set(roads.map(r => r.id));
  for (const c of f.crossings) {
    expect(['ford', 'ferry']).toContain(c.kind);
    expect(c.steps.length).toBeGreaterThan(0);
    for (const [a, b] of c.steps) { expect(touch(a, b)).toBe(true); expect(blocked.has(step(a, b))).toBe(false); }
    for (const r of c.roads) expect(names.has(r)).toBe(true);
    expect(!!c.wild).toBe(c.roads.length === 0);
  }
  for (const n of f.navigable) n.hexes.forEach((h, i) => { if (i) expect(touch(n.hexes[i - 1]!, h)).toBe(true); });
  for (const w of f.water) { expect(w.near).toBeGreaterThanOrEqual(0); expect(w.near).toBeLessThanOrEqual(1); }
});

// Spirals 4 to 6. Each check waits for its file.
import type { BattlefieldsFile, SettlementsFile, BattleTagsFile, MovementFile, ResourcesFile } from '../../src/shared/hexmap';
const RES = `data/hex/resources-${HEX_MILES}mi.json`, MOV = `data/hex/movement-${HEX_MILES}mi.json`, FIELDS = 'data/hex/battlefields/index.json', TAGS = `data/hex/battle-tags-${HEX_MILES}mi.json`;
const playableIds = () => new Set(read<HexGridFile>(`data/hex/grid-${HEX_MILES}mi.json`).hexes.filter(h => Object.keys(h.states).length || h.regions).map(h => h.id));
const enterable = () => { const p = playableIds(); for (const t of read<HexTerrainFile>(`data/hex/terrain-${HEX_MILES}mi.json`).hexes) if (t.impassable) p.delete(t.id); return p; };

it.skipIf(!existsSync(RES))('resources follow rome-resources/1', () => {
  const f = read<ResourcesFile>(RES), land = playableIds(), regions = read<RegionsFile>(REGIONS).regions;
  expect(f.meta.format).toBe('rome-resources/1');
  expect(new Set(f.hexes.map(h => h.id)).size).toBe(f.hexes.length);
  for (const h of f.hexes) {
    expect(land.has(h.id)).toBe(true);
    for (const v of Object.values(h.yields)) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThan(0); expect(v).toBeLessThanOrEqual(100); }
  }
  const ores = new Set(f.ores.map(o => o.id));
  expect(ores.size).toBe(f.ores.length);
  for (const o of f.ores) { expect(land.has(o.hex)).toBe(true); expect(o.source.length).toBeGreaterThan(3); }
  expect(f.regions.map(r => r.id).sort()).toEqual(regions.map(r => r.id).sort());
  expect(f.regions.flatMap(r => r.ores).sort()).toEqual([...ores].sort());
  for (const c of f.claims) { expect(c.share).toBeGreaterThanOrEqual(0); expect(c.share).toBeLessThanOrEqual(1); expect(c.note.length).toBeGreaterThan(10); }
});

it.skipIf(!existsSync(MOV))('movement follows rome-movement/1 and prices every hex an army can enter', () => {
  const f = read<MovementFile>(MOV), by = new Map(f.hexes.map(h => [h.id, h])), grid = new Set(read<HexGridFile>(`data/hex/grid-${HEX_MILES}mi.json`).hexes.map(h => h.id));
  expect(f.meta.format).toBe('rome-movement/1');
  for (const h of f.hexes) { expect(grid.has(h.id)).toBe(true); for (const v of Object.values(h.parts ?? {})) expect(v).toBeGreaterThan(0); }
  const open = enterable(), missing = read<RoadsFile>(ROADS).roads.flatMap(r => r.hexes).filter(h => open.has(h) && !by.get(h)?.parts);
  expect(missing).toEqual([]);
  for (const s of ['spring', 'summer', 'autumn', 'winter'] as const) expect(f.rules.road.paved[s]).toBeLessThan(f.rules.road.dirt[s]);
  for (const h of f.harbors) expect(by.get(h.hex)?.water).toBeTruthy();
});

it.skipIf(!existsSync(FIELDS))('battlefields follow rome-battlefields/1 and their pictures exist', () => {
  const f = read<BattlefieldsFile>(FIELDS), open = enterable();
  expect(f.meta.format).toBe('rome-battlefields/1');
  for (const b of f.fields) {
    expect(open.has(b.hex)).toBe(true);
    for (const p of [b.height, b.coverMap]) {
      const png = readFileSync(`data/hex/battlefields/${p}`);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([b.sizeM / b.cellM, b.sizeM / b.cellM]);
    }
    expect(Math.max(Math.abs(b.box.x), Math.abs(b.box.y)) + b.box.sizeM / 2).toBeLessThanOrEqual(b.sizeM / 2);
  }
});

it.skipIf(!existsSync(TAGS))('every hex an army can enter has one to three battle maps', () => {
  const f = read<BattleTagsFile>(TAGS);
  expect(f.meta.format).toBe('rome-battle-tags/1');
  expect(f.hexes.map(h => h.id).sort()).toEqual([...enterable()].sort());
  for (const h of f.hexes) { expect(h.maps.length).toBeGreaterThanOrEqual(1); expect(h.maps.length).toBeLessThanOrEqual(3); }
});

const SETTLE = `data/hex/settlements-${HEX_MILES}mi.json`;
it.skipIf(!existsSync(SETTLE))('settlements follow rome-settlements/1: one to three towns a region, up to five in the largest, each worth taking', () => {
  const f = read<SettlementsFile>(SETTLE), open = enterable(), regions = read<RegionsFile>(REGIONS).regions;
  const harbors = new Set(read<MovementFile>(MOV).harbors.map(h => h.id)), ores = new Set(read<ResourcesFile>(RES).ores.map(o => o.id));
  expect(f.meta.format).toBe('rome-settlements/1');
  expect(Object.keys(f.capitals).sort()).toEqual(regions.map(r => r.id).sort());
  expect(new Set([...f.towns.map(t => t.id), ...regions.map(r => r.id)]).size).toBe(f.towns.length + regions.length);
  expect(new Set(f.towns.map(t => t.hex)).size).toBe(f.towns.length);
  for (const r of regions) {
    const mine = f.towns.filter(t => t.region === r.id), land = new Set(r.hexes);
    expect(mine.length, r.id).toBeGreaterThanOrEqual(1); expect(mine.length, r.id).toBeLessThanOrEqual(r.hexes.length > 300 ? 5 : 3);
    expect(mine.reduce((n, t) => n + t.share, 0), r.id).toBeLessThan(0.5);
    for (const t of mine) { expect(land.has(t.hex) && open.has(t.hex) && t.hex !== r.hex, t.id).toBe(true); expect(t.share, t.id).toBeGreaterThan(0); }
  }
  for (const t of f.towns) {
    expect(t.holds.length, t.id).toBeGreaterThan(0);
    for (const h of t.holds) if (h.kind === 'harbor' || h.kind === 'ore') expect((h.kind === 'ore' ? ores : harbors).has(h.id!), t.id).toBe(true);
  }
});
