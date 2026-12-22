// Harbors find the real water's edge (issue #232): on made-up shores, a river, and the map's own coast.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { HeightmapMeta, MovementFile, RegionsFile, RiversFile, RoadsFile, SettlementsFile } from '../../../shared/hexmap';
import { Heightfield } from '../heightfield';
import { decodeGreyPng } from '../png16';
import { findLanding, harborLayout, type HarborPlace, type HarborSite } from './harbor';
import { floorOf, VIEWS } from './layout';
import { harborsOf, landSite } from './places';

const on = (wet: (x: number, z: number) => boolean): HarborSite => ({ groundY: () => 0, dry: (x, z) => !wet(x, z), wet, road: () => Infinity });
const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}`, 'utf8')) as T;

function check(h: HarborPlace, s: HarborSite): void {
  const l = findLanding(h, s);
  expect(l, `${h.id} finds a shore`).not.toBeNull();
  for (const v of VIEWS) {
    const { items } = harborLayout(h, l!, s, v), boards = items.filter(i => i.part === 'jetty');
    expect(items.some(i => i.part === 'shed'), `${h.id} has a shed`).toBe(true);
    expect(items.some(i => i.part === 'ship' || i.part === 'skiff'), `${h.id} has a boat`).toBe(true);
    expect(boards.some(i => s.wet(...i.to!)), `${h.id}: the jetty reaches the water`).toBe(true);
    for (const i of items) {
      if (i.part === 'shed' || i.part === 'beacon') for (const c of floorOf(i)) expect(s.dry(...c), `${h.id}: ${i.part} on land`).toBe(true);
      if (i.part === 'ship' || i.part === 'skiff') for (const c of floorOf(i)) expect(s.wet(...c), `${h.id}: ${i.part} on water`).toBe(true);
    }
  }
}

describe('harbors', () => {
  it('moves to the shore from inland or offshore, on a coast and on a river', () => {
    for (const x of [-4, 0, 5]) check({ id: `coast${x}`, x, z: 0, quality: 'great', style: 'valley' }, on(q => q > 1));
    for (const quality of ['good', 'poor'] as const) check({ id: `river-${quality}`, x: 3, z: 0, quality, style: 'basin' }, on((_x, z) => Math.abs(z) < 1.5));
    expect(findLanding({ x: 0, z: 0 }, on(() => false))).toBeNull();
  });

  it('puts a great harbor\'s jetty farther out than a poor one\'s', () => {
    const s = on(q => q > 1), far = (quality: HarborPlace['quality']) => { const h: HarborPlace = { id: 'q', x: 0, z: 0, quality, style: 'cascadia' }; return Math.max(...harborLayout(h, findLanding(h, s)!, s).items.filter(i => i.to).map(i => i.to![0])); };
    expect(far('great')).toBeGreaterThan(far('good')); expect(far('good')).toBeGreaterThan(far('poor'));
  });

  it('works for every harbor on the map', async () => {
    const hf = new Heightfield(read<HeightmapMeta>('heightmap.json'), await decodeGreyPng(readFileSync('data/hex/heightmap.png').buffer as ArrayBuffer), 4);
    const site = landSite((x, z) => hf.yAt(x, z), (x, z) => hf.isSea(x, z), read<RoadsFile>('roads-10mi.json'), read<RiversFile>('rivers.json'));
    const list = harborsOf(read<MovementFile>('movement-10mi.json').harbors, read<RegionsFile>('regions-10mi.json'), read<SettlementsFile>('settlements-10mi.json').towns);
    expect(list.length).toBeGreaterThan(0);
    for (const h of list) check(h, site);
  }, 60000);
});
