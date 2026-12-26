// Mines: colors, sizes and where the pieces stand (issue #238).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeightmapMeta, Ore, RegionsFile, ResourcesFile, RiversFile, RoadsFile, SettlementsFile } from '../../../shared/hexmap';
import { Heightfield } from '../heightfield';
import { hexAt } from '../hexmath';
import { decodeGreyPng } from '../png16';
import { ORE_COLOR } from '../surveys';
import { ROOM, type MinePart } from './kit';
import { clash, floorOf, layout, VIEWS, type Site } from './layout';
import { findMine, MINE_KIT, mineLayout, mineRadius, minesOf, type MinePlace } from './mines';
import { landSite, placesOf } from './places';
import { rgb } from './solid';

const flat: Site = { groundY: () => 0, dry: () => true, road: () => Infinity };
const mine = (o: Partial<MinePlace> = {}): MinePlace => ({ id: 'm', x: 0, z: 0, ore: 'copper', major: true, held: true, style: 'basin', ...o });
const ORES = Object.keys(ORE_COLOR) as Ore[];
const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}`, 'utf8')) as T;

describe('mines', () => {
  it('has sound parts, and five ore colors that stand well apart', () => {
    for (const p of Object.keys(MINE_KIT) as MinePart[]) { const g = MINE_KIT[p](); expect([...g.positions, ...g.normals].every(Number.isFinite), p).toBe(true); expect(g.indices.length / 3, p).toBeLessThan(400); expect(ROOM[p]).toBeDefined(); }
    for (const a of ORES) for (const b of ORES) if (a < b) { const p = rgb(ORE_COLOR[a]), q = rgb(ORE_COLOR[b]); expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${a} and ${b}`).toBeGreaterThan(0.3); }
  });
  it('is whole for every ore, larger when major and when held, with heaps in the ore color', () => {
    for (const ore of ORES) for (const v of VIEWS) {
      const l = mineLayout(mine({ ore }), flat, v), s = l.items.filter(i => i.part !== 'seam' && i.part !== 'vein');
      expect(l.whole, ore).toBe(true);
      expect(l.items.filter(i => i.part === 'heap').every(i => i.tint!.join() === rgb(ORE_COLOR[ore]).join())).toBe(true);
      for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) expect(clash(s[i]!, s[j]!), `${ore}: ${s[i]!.part} and ${s[j]!.part}`).toBe(false);
      expect(mineLayout(mine({ ore, major: false }), flat, v).items.length).toBeLessThan(l.items.length);
    }
    expect(mineRadius(mine({ major: false }))).toBeLessThan(mineRadius(mine()) * 0.7);
    expect(mineRadius(mine({ held: false })) / mineRadius(mine())).toBeCloseTo(0.6);
  });
  it('is told from the others by its works, not by color alone (#359)', () => {
    const works = ORES.map(ore => [...new Set(mineLayout(mine({ ore }), flat).items.map(i => i.part))].sort().join());
    expect(new Set(works).size).toBe(ORES.length);
    expect(mineLayout(mine({ ore: 'iron' }), flat).items.some(i => i.part === 'bloom')).toBe(true);
  });
  it('stands at the edge of a town in its hex, outside its wall', () => {
    const m = findMine(mine({ x: 1, beside: { x: 0, z: 0, r: 4.8 } }), flat, () => true), d = Math.hypot(m.x, m.z);
    expect(d).toBeGreaterThan(4.8 + mineRadius(m) * 0.8); expect(d).toBeLessThan(4.8 + mineRadius(m) * 1.6);
    const near = mine({ x: 5 }), takes = mineLayout(near, flat).takes, hit = (x: number, z: number) => takes.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);
    const town = layout({ id: 'c', x: 0, z: 0, size: 4, style: 'valley' }, { ...flat, taken: hit, outside: hit });
    for (const [x, z] of town.wall) expect(hit(x, z)).toBe(false);
    for (const i of town.items) if (i.part !== 'wall') expect(hit(i.x, i.z), i.part).toBe(false);
  });
  it('finds firm dry ground in its own hex for every site on the map', async () => {
    const hf = new Heightfield(read<HeightmapMeta>('heightmap.json'), await decodeGreyPng(readFileSync('data/hex/heightmap.png').buffer as ArrayBuffer), 4), regions = read<RegionsFile>('regions-10mi.json'), towns = read<SettlementsFile>('settlements-10mi.json'), R = read<{ meta: { radiusM: number } }>('grid-10mi.json').meta.radiusM;
    const site = landSite((x, z) => hf.yAt(x, z), (x, z) => hf.isSea(x, z), read<RoadsFile>('roads-10mi.json'), read<RiversFile>('rivers.json')), hex = (x: number, z: number) => hexAt(x * 1000, z * 1000, R).join();
    for (const m of minesOf(read<ResourcesFile>('resources-10mi.json').ores, regions, towns.towns, placesOf(towns, regions, 9291.5519))) {
      const home = hex(m.x, m.z), at = findMine(m, site, (x, z) => hex(x, z) === home);
      expect(hex(at.x, at.z), m.id).toBe(home);
      const l = mineLayout(at, site);
      expect(l.items.some(i => i.part === 'cut' || i.part === 'adit'), `${m.id} has its works`).toBe(true);
      expect(l.items.some(i => i.part === 'heap'), `${m.id} has a heap`).toBe(true);
      for (const i of l.items) for (const c of floorOf(i)) expect(site.dry(...c), `${m.id}: ${i.part} is dry`).toBe(true);
    }
  }, 60000);
});
