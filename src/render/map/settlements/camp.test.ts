// A camp before a walled city (#373): where it lies, and what stands in it.
import { describe, expect, it } from 'vitest';
import { CAMP_KIT, campLayout, campSpot, type CampWorks } from './camp';
import { clash, VIEWS, type Place, type Site } from './layout';

const site: Site = { groundY: () => 0, dry: () => true, road: () => 9 };
const camp = (works?: CampWorks): Place => ({ id: 'camp:1', x: 0, z: 0, size: 1, style: 'basin', color: '#22a3a1', camp: { face: [0, 1], ...(works && { works }) } });

describe('a camp', () => {
  it('has tents, a flag, and what is being built in front, first as a frame and then whole', () => {
    for (const view of VIEWS) for (const builds of ['ram', 'roof'] as const) {
      const at = (turns: number) => campLayout(camp({ builds, turns }), site, view).items;
      expect(at(1).map(i => i.part)).toEqual(expect.arrayContaining(['engine0', 'tent', 'flag'])); expect(at(1).some(i => i.part === builds)).toBe(false);
      expect(at(0).some(i => i.part === 'engine0')).toBe(false);
      const engine = at(0).find(i => i.part === builds)!; // toward the city
      for (const t of at(0)) if (t.part === 'tent') expect(engine.z).toBeGreaterThan(t.z);
    }
  });
  it('shows no engine when he cannot make out what they build', () => {
    expect(campLayout(camp(), site).items.some(i => ['engine0', 'ram', 'roof', 'hoist'].includes(i.part))).toBe(false);
  });
  it('stands on nothing twice', () => {
    const l = campLayout(camp({ builds: 'ram', turns: 1 }), site).items.filter(i => i.part !== 'band' && i.part !== 'flag');
    l.forEach((a, i) => l.slice(i + 1).forEach(b => expect(clash(a, b), `${a.part} on ${b.part}`).toBe(false)));
  });
  it('lies clear of the city, not behind it, and on dry ground', () => {
    for (const post of [[0, 16], [14, 8], [14, -8], [0, -16], [-14, -8], [-14, 8]] as const) {
      const [x, z] = campSpot(post, [0, 0], 6.6, { ...site, dry: x => x < 20 }, () => true), at = `army at ${post.join()}`;
      expect(Math.hypot(x, z), at).toBeGreaterThan(9); expect(x, at).toBeLessThan(20);
      expect(z > 0 && z < 15 && Math.abs(x) < 7, at).toBe(false);
    }
  });
  it('has a shape for every part', () => { for (const make of Object.values(CAMP_KIT)) expect(make().positions.every(Number.isFinite)).toBe(true); });
});
