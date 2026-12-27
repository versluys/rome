// The stone wall of a capital (#202): it takes the place of the wall that stood there, or takes in a whole city that had none.
import { describe, expect, it } from 'vitest';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import { cityLayout, type CityLife } from './grown';
import { clash, VIEWS, type Item, type Place, type Site } from './layout';
import { isStone, stoneShape } from './stone';

const site: Site = { groundY: () => 0, dry: () => true, road: x => Math.abs(x) };
const PEOPLES: readonly FactionCode[] = ['valley', 'southland', 'cascadia', 'basin'], SIZES: readonly SettlementSize[] = [2, 3, 4, 5];
const city = (style: FactionCode, size: SettlementSize, life?: CityLife): Place => ({ id: `capital:${style}`, x: 0, z: 0, size, style, ...(life && { city: life }) });
const parts = (l: readonly Item[], ...of: string[]): Item[] => l.filter(i => of.includes(i.part));
const bySide = (line: readonly (readonly [number, number])[], x: number, z: number): boolean => {
  let inside = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) { const [ax, az] = line[i]!, [bx, bz] = line[j]!; if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside; }
  return inside;
};

describe('the stone wall of a capital', () => {
  it('has a gate, towers and a wall between them in every view, and nothing of an older wall', () => {
    for (const style of PEOPLES) for (const view of [0, 1, 2]) for (const s of SIZES) {
      const l = cityLayout(city(style, s, { walled: true }), site, VIEWS[view]).items, at = `${style} ${s}, view ${view}`;
      expect([1, 2], at).toContain(parts(l, 'portal').length); // one for each side the road leaves on
      expect(parts(l, 'bastion').length, at).toBeGreaterThan(3);
      expect(parts(l, 'rampart').length, at).toBeGreaterThan(parts(l, 'bastion').length - 1);
      expect(parts(l, 'wall', 'tower', 'gate'), at).toEqual([]);
    }
  });
  it('takes in every house of a city that had no wall, and stands on none of them', () => {
    for (const style of PEOPLES) for (const s of [2, 3] as const) {
      const l = cityLayout(city(style, s, { walled: true }), site), homes = parts(l.items, 'hut', 'house', 'house2'), bare = parts(cityLayout(city(style, s), site).items, 'hut', 'house', 'house2');
      expect(homes.length).toBe(bare.length);
      for (const h of homes) { expect(bySide(l.wall, h.x, h.z), `${style} ${s}`).toBe(true); for (const t of parts(l.items, 'bastion', 'portal')) expect(clash(h, t)).toBe(false); }
    }
  });
  it('goes round what he builds later without moving, so nothing jumps', () => {
    for (const style of PEOPLES) {
      const line = (stands: CityLife['stands']): string => JSON.stringify(parts(cityLayout(city(style, 3, { walled: true, ...(stands && { stands }) }), site).items, 'rampart', 'bastion', 'portal'));
      expect(line({ barracks: 1, market: 1 })).toBe(line(undefined));
    }
  });
  it('goes up from the gate round to the back, more of it every turn, with the old wall standing until then', () => {
    const at = (s: SettlementSize, turns: number): readonly Item[] => cityLayout(city('basin', s, { work: { building: 'wall', level: 1, turns } }), site).items;
    for (const s of SIZES) {
      const n = [4, 3, 2, 1].map(t => parts(at(s, t), 'course', 'bastion', 'portal', 'scaffold').length);
      for (let i = 1; i < n.length; i++) expect(n[i]!, `size ${s}`).toBeGreaterThanOrEqual(n[i - 1]!);
      expect(n[3]!).toBeGreaterThan(n[0]!);
      expect(parts(at(s, 4), 'scaffold').length).toBeGreaterThan(0);
      expect(parts(at(s, 4), 'wall').length > 0).toBe(s >= 4);
    }
  });
  it('stays out of the water', () => {
    const lake: Site = { ...site, dry: x => x < 3 };
    for (const i of parts(cityLayout(city('cascadia', 3, { walled: true }), lake).items, 'bastion', 'portal')) expect(i.x).toBeLessThan(3);
  });
  it('is taller than the houses, and has a shape for every people', () => {
    for (const f of PEOPLES) for (const p of ['rampart', 'bastion', 'portal'] as const) { expect(isStone(p)).toBe(true); const s = stoneShape(f, p); expect(Math.max(...s.positions.filter((_, i) => i % 3 === 1))).toBeGreaterThan(1); expect(s.positions.every(Number.isFinite)).toBe(true); }
    expect(isStone('wall')).toBe(false);
  });
});
