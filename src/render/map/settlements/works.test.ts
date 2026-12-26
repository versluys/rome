// Towns founded in a campaign (#316): where one is drawn, how it grows, and the lines about it on the card of a hex.
import { describe, expect, it } from 'vitest';
import type { FactionCode } from '../../../shared/hexmap';
import { realWorld } from '../../../../tests/campaign/world';
import { hexAt } from '../hexmath';
import { holdingRows } from '../holdings';
import { harborsOf } from './places';
import { clash, layout, RADIUS, VIEWS, type Place, type Site } from './layout';
import { townSpot, worksLayout, WORK_KIT, type NewTown } from './works';

/** Flat land north of z = 0, sea south of it, a road along z = 4. */
const site: Site = { groundY: () => 0, dry: (_, z) => z > 0, road: (_, z) => Math.abs(z - 4) };
const town = (style: FactionCode = 'valley', works?: Place['works']): Place => ({ id: 'town:new', x: 0, z: 3, size: 1, style, founded: true, color: '#c4473c', ...(works && { works }) });
const parts = (p: Place, view = 0): string[] => worksLayout(p, site, VIEWS[view]).items.map(i => i.part);

describe('a building site', () => {
  it('grows on the spots of the houses it will have, from stakes to roofs', () => {
    const homes = layout(town(), site).items.filter(i => i.part === 'house' || i.part === 'hut'), first = worksLayout(town('valley', { turns: 4 }), site).items.slice(0, homes.length + 1);
    for (const h of homes) expect(first.some(i => i.x === h.x && i.z === h.z)).toBe(true);
    const n = (turns: number, part: string) => parts(town('valley', { turns })).filter(p => p === part).length;
    for (const [a, b] of [[4, 3], [3, 2], [2, 1]] as const) { expect(n(b, 'plot')).toBeLessThanOrEqual(n(a, 'plot')); expect(n(b, 'shell') + n(b, 'house') + n(b, 'hut')).toBeGreaterThan(n(a, 'shell') + n(a, 'house') + n(a, 'hut')); }
  });
  it('has half a roof, tents, timber and its founder\'s flag from the first turn in every view, and nothing stands on anything else', () => {
    for (const view of [0, 1, 2]) for (const turns of [4, 3, 2, 1]) {
      const l = worksLayout(town('cascadia', { turns }), site, VIEWS[view]), has = l.items.map(i => i.part);
      for (const p of ['shell', 'cover', 'tent', 'band', 'lumber', 'hoist', 'pole', 'flag']) expect(has, `${p}, view ${view}, ${turns} turns`).toContain(p);
      const floor = l.items.filter(i => i.part !== 'cover' && i.part !== 'band' && i.part !== 'flag');
      for (const [k, a] of floor.entries()) { expect(site.dry(a.x, a.z)).toBe(true); for (const b of floor.slice(k + 1)) if ((a.part === 'tent' || a.part === 'lumber' || a.part === 'pole' || a.part === 'hoist') || b.part === 'tent') expect(clash(a, b), `${a.part} on ${b.part}`).toBe(false); }
    }
  });
  it('is charred posts and smoke when it has been burnt down', () => { const has = new Set(parts(town('basin', { turns: 2, burnt: true }))); expect([...has].sort()).toEqual(['char', 'smoke']); });
  it('is made of parts that have faces and stay small', () => { for (const [name, make] of Object.entries(WORK_KIT)) { const s = make(); expect(s.indices.length, name).toBeGreaterThan(0); expect(s.indices.length / 3, name).toBeLessThan(420); expect(s.positions.every(Number.isFinite), name).toBe(true); } });
});

describe('where it is drawn', () => {
  it('is dry ground of its own hex beside the quay, and on no village', () => {
    const inHex = (x: number, z: number) => Math.abs(x) < 8 && Math.abs(z) < 8, [x, z] = townSpot([0, 0.2], site, inHex);
    expect(inHex(x, z)).toBe(true); expect(z - RADIUS[1]).toBeGreaterThan(-0.3); expect(Math.hypot(x, z - 0.2)).toBeLessThan(4.5);
    const [a, b] = townSpot([0, 0.2], site, inHex, [[x, z, 2]]); expect(Math.hypot(a - x, b - z)).toBeGreaterThan(3);
  });
  it('is found again in the same place', () => expect(townSpot([0, 0.2], site, () => true)).toEqual(townSpot([0, 0.2], site, () => true)));
});

describe('the harbor of a founded town', () => {
  const w = realWorld(), port = w.movement.harbors.find(h => h.id === 'humboldt-bay')!, region = w.regions.regions.find(r => r.hexes.includes(port.hex))!;
  const t: NewTown = { id: port.id, name: 'Eureka', hex: port.hex, region: region.id, by: 'basin', size: 1 };
  const rows = (founded: readonly NewTown[]) => holdingRows({ settlements: w.settlements, regions: w.regions, movement: w.movement, resources: w.resources, founded });
  const line = (r: ReturnType<ReturnType<typeof rows>>, k: string) => r.find(x => x[0] === k)?.[1];
  it('is held by it on the card, and no more by the capital beside it. Not while it is being built', () => {
    expect(line(rows([])(port.hex), 'Harbor')).toContain(`Held by ${region.name}`); expect(line(rows([])(region.hex), 'Holds')).toContain(port.name);
    expect(rows([{ ...t, turns: 2 }])(port.hex)).toEqual(rows([])(port.hex));
    const now = rows([t]);
    expect(line(now(port.hex), 'Town')).toBe('Eureka'); expect(line(now(port.hex), 'Harbor')).toContain('Held by Eureka'); expect(line(now(region.hex), 'Holds') ?? '').not.toContain(port.name);
    expect(line(now(port.hex), 'Worth')).not.toMatch(/\d|NaN|undefined/);
  });
  it('has the look of its holder, and its landing does not move', () => {
    const before = harborsOf(w.movement.harbors, w.regions, w.settlements.towns), after = harborsOf(w.movement.harbors, w.regions, w.settlements.towns, [t]), at = (l: typeof before) => l.find(h => h.id === port.id)!;
    expect(at(after)).toEqual({ ...at(before), style: 'basin' }); expect(after.filter(h => h.id !== port.id)).toEqual(before.filter(h => h.id !== port.id));
    expect(hexAt(port.xy[0], port.xy[1], w.grid.meta.radiusM).join()).toBe(port.hex);
  });
});
