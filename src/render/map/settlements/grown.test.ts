// Cities that have grown or built in a campaign (#352): the old quarters stay, the new ones come round them, and nothing stands on anything else.
import { describe, expect, it } from 'vitest';
import type { FactionCode, SettlementSize } from '../../../shared/hexmap';
import { CRAFTS, craftShape, isCraft } from './crafts';
import { altered, cityLayout, clearing, keyOf, type CityLife, type Craft } from './grown';
import { slipLayout } from './harbor';
import type { CraftPart } from './kit';
import { clash, layout, VIEWS, type Item, type Place, type Site } from './layout';

/** Flat land with a road along x = 0. */
const site: Site = { groundY: () => 0, dry: () => true, road: x => Math.abs(x) };
const PEOPLES: readonly FactionCode[] = ['valley', 'southland', 'cascadia', 'basin'];
const city = (style: FactionCode, born: SettlementSize, size: SettlementSize, life?: CityLife): Place => ({ id: `capital:${style}`, x: 0, z: 0, size, style, ...(born < size && { born }), ...(life && { city: life }) });
const ALL: Readonly<Partial<Record<Craft, 1 | 2>>> = { barracks: 2, range: 1, stables: 2, market: 2, granary: 2, foundry: 2, forge: 2 };
const homes = (l: readonly Item[]): Item[] => l.filter(i => ['hut', 'house', 'house2'].includes(i.part));
const crafts = (l: readonly Item[]): Item[] => l.filter(i => isCraft(i.part));

describe('a place that has not changed', () => {
  it('is laid out as it always was', () => {
    for (const s of [1, 2, 3, 4, 5] as const) { const p = city('valley', s, s); expect(altered(p)).toBe(false); expect(cityLayout(p, site)).toEqual(layout(p, site)); }
  });
});

describe('a place that has grown', () => {
  it('has more homes, is wider, and looks the same whenever it is drawn', () => {
    for (const style of PEOPLES) for (const view of [0, 1, 2]) for (const [a, b] of [[1, 2], [2, 3], [3, 4], [4, 5]] as const) {
      const was = layout(city(style, a, a), site, VIEWS[view]), now = cityLayout(city(style, a, b), site, VIEWS[view]), at = `${style} ${a} to ${b}, view ${view}`;
      expect(homes(now.items).length, at).toBeGreaterThan(homes(was.items).length);
      expect(now.radius, at).toBeGreaterThan(was.radius * 0.9); // a wall draws a town together
      expect(cityLayout(city(style, a, b), site, VIEWS[view]), at).toEqual(now);
    }
  });
  it('keeps houses it had where they were, also where great buildings take the middle', () => {
    for (const style of PEOPLES) for (const a of [1, 2, 3, 4] as const) {
      const was = homes(layout(city(style, a, a), site).items), now = new Set(cityLayout(city(style, a, (a + 1) as SettlementSize), site).items.map(keyOf));
      expect(was.filter(i => now.has(keyOf(i))).length, `${style} ${a}`).toBeGreaterThan(was.length * 0.25);
    }
  });
  it('gets its wall at size 4, and clears the trees round it', () => {
    const p = city('basin', 3, 4), l = cityLayout(p, site); expect(l.wall.length).toBeGreaterThan(0); expect(l.items.some(i => i.part === 'gate')).toBe(true);
    expect(clearing(p, l).some(([x, z, r]) => x === 0 && z === 0 && r > 4.8)).toBe(true); expect(clearing(city('basin', 4, 4), l)).toEqual([]);
  });
  it('has no wall through ground that is taken', () => {
    const sheds: Site = { ...site, taken: (x, z) => Math.hypot(x - 4.5, z + 3) < 1 }, l = cityLayout(city('valley', 4, 5), sheds);
    for (const [x, z] of l.wall) expect(sheds.taken!(x, z)).toBe(false);
    for (const i of l.items) if (i.part === 'tower') expect(sheds.taken!(i.x, i.z)).toBe(false);
  });
});

describe('what it has built', () => {
  it('stands there in every view, on no house, no hall, no wall and no other building', () => {
    for (const style of PEOPLES) for (const view of [0, 1, 2]) for (const s of [3, 4, 5] as const) {
      const l = cityLayout(city(style, s, s, { stands: ALL }), site, VIEWS[view]), has = new Set(crafts(l.items).map(i => i.part)), at = `${style} ${s}, view ${view}`;
      for (const p of ['barracks', 'barracks2', 'range', 'stables', 'stables2', 'stalls', 'stalls2', 'granary', 'granary2', 'foundry', 'foundry2', 'forge', 'forge2'] as const) expect(has, `${p}, ${at}`).toContain(p);
      for (const c of crafts(l.items)) for (const o of l.items) if (!o.to && !isCraft(o.part) && o.part !== 'plant') expect(clash(c, o), `${c.part} on ${o.part}, ${at}`).toBe(false);
    }
  });
  it('stays where it is when another building comes, and the houses round it too', () => {
    const one = cityLayout(city('valley', 4, 4, { stands: { barracks: 1 } }), site), two = cityLayout(city('valley', 4, 4, { stands: { barracks: 1, market: 1 } }), site), had = one.items.find(i => i.part === 'barracks')!;
    expect(two.items.map(keyOf)).toContain(keyOf(had));
  });
  it('has its smiths outside, at one of its sides, larger than the rest and under a chimney above the roofs (#359)', () => {
    for (const style of PEOPLES) for (const view of [0, 1, 2]) for (const s of [1, 2, 3, 4, 5] as const) for (const c of ['forge', 'foundry'] as const) {
      const l = cityLayout(city(style, s, s, { stands: { [c]: 1 } }), site, VIEWS[view]), i = l.items.find(x => x.part === c)!, at = `${c}, ${style} ${s}, view ${view}`, far = Math.hypot(i.x, i.z);
      expect(i, at).toBeDefined(); expect(l.yards?.length, at).toBe(1);
      for (const h of homes(l.items)) expect(Math.hypot(h.x, h.z), at).toBeLessThan(far + 0.5 * VIEWS[view]!.grow);
      if (c === 'forge') expect(Math.abs(i.z) / far, `${at}: not behind the city`).toBeLessThan(0.75);
      const top = (part: 'forge' | 'foundry' | 'barracks'): number => Math.max(...craftShape(style, part).positions.filter((_, k) => k % 3 === 1));
      expect(top('forge')).toBeGreaterThan(top('barracks') * 1.1);
    }
  });
  it('is never before the wall, where the name of the place is', () => {
    for (const style of PEOPLES) { const l = cityLayout(city(style, 5, 5, { stands: ALL }), site), r = Math.max(...l.wall.map(([x, z]) => Math.hypot(x, z))); for (const c of crafts(l.items)) if (Math.hypot(c.x, c.z) > r) expect(c.z / Math.hypot(c.x, c.z), `${style} ${c.part}`).toBeGreaterThan(-0.79); }
  });
});

describe('works', () => {
  it('begin with plots and end with roofs, and the city stands meanwhile', () => {
    for (const style of PEOPLES) {
      const now = layout(city(style, 3, 3), site).items.map(keyOf), at = (turns: number) => cityLayout(city(style, 3, 3, { grows: { size: 4, turns } }), site).items;
      for (const turns of [4, 3, 2, 1]) { const has = new Set(at(turns).map(keyOf)); expect(now.every(k => has.has(k))).toBe(true); expect(at(turns).some(i => i.part === 'limekiln')).toBe(true); }
      const n = (turns: number, part: string) => at(turns).filter(i => i.part === part).length;
      expect(n(1, 'course')).toBeGreaterThan(n(4, 'course')); expect(homes(at(1)).length).toBeGreaterThan(homes(at(4)).length); expect(n(4, 'plot')).toBeGreaterThan(n(1, 'plot'));
    }
  });
  it('of a building are on the spot where it will stand', () => {
    const done = cityLayout(city('valley', 4, 4, { stands: { granary: 1 } }), site).items.find(i => i.part === 'granary')!, near = cityLayout(city('valley', 4, 4, { work: { building: 'granary', level: 1, turns: 1 } }), site).items;
    expect(near.some(i => i.part === 'scaffold' && Math.hypot(i.x - done.x, i.z - done.z) < 0.01)).toBe(true); expect(near.some(i => i.part === 'granary')).toBe(false);
    const more = cityLayout(city('valley', 4, 4, { stands: { granary: 1 }, work: { building: 'granary', level: 2, turns: 2 } }), site).items; expect(more.some(i => i.part === 'granary')).toBe(true); expect(more.some(i => i.part === 'granary2')).toBe(false);
  });
});

describe('a sacked city', () => {
  it('burns where its buildings were, or in some of its houses when he does not know them', () => {
    const known = cityLayout(city('southland', 4, 4, { burnt: ['market'] }), site).items; expect(known.some(i => i.part === 'char')).toBe(true); expect(known.some(i => i.part === 'stalls')).toBe(false);
    const all = layout(city('southland', 4, 4), site).items, some = cityLayout(city('southland', 4, 4, { burnt: [] }), site).items, n = some.filter(i => i.part === 'char').length;
    expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(5); expect(homes(some).length).toBe(homes(all).length - n);
  });
});

describe('a shipyard', () => {
  /** Sea south of z = 0, the quay at the shore. */
  const shore = { ...site, road: () => 99, dry: (_: number, z: number) => z > 0, wet: (_: number, z: number) => z < -0.1 }, quay = { x: 0, z: 0.1, dx: 0, dz: -1, run: 6 };
  it('is one slip on dry ground at the water, clear of what is there', () => {
    for (const v of VIEWS) { const shed: Item = { part: 'shed', x: 1.5 * v.grow, z: 1 * v.grow, turn: 0, scale: v.grow, tone: 0 }, l = slipLayout(quay, shore, v, [shed])!; expect(l.map(i => i.part)).toEqual(['slip']); expect(shore.dry(l[0]!.x, l[0]!.z)).toBe(true); expect(clash(l[0]!, shed)).toBe(false); }
  });
  it('is works before and ashes after, and nothing where no shore has room', () => {
    expect(slipLayout(quay, shore, VIEWS[0]!, [], { turns: 1 })!.map(i => i.part)).toEqual(['scaffold']); expect(slipLayout(quay, shore, VIEWS[0]!, [], { burnt: true })!.map(i => i.part)).toContain('smoke');
    expect(slipLayout(quay, { ...shore, dry: () => false }, VIEWS[0]!, [])).toBeNull();
  });
});

describe('the shapes', () => {
  it('have faces, stay small, and differ from people to people', () => {
    for (const part of CRAFTS as readonly CraftPart[]) {
      const all = PEOPLES.map(f => craftShape(f, part));
      for (const s of all) { expect(s.indices.length, part).toBeGreaterThan(0); expect(s.indices.length / 3, part).toBeLessThan(1200); expect([...s.positions, ...s.normals].every(Number.isFinite), part).toBe(true); expect(Math.max(...s.indices)).toBeLessThan(s.positions.length / 3); }
      expect(new Set(all.map(s => JSON.stringify(s.colors))).size, part).toBeGreaterThan(part.startsWith('fo') ? 3 : 1);
    }
  });
});
