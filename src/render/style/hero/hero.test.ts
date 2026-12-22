// Headless checks for the north star soldiers (issue #73). Owned by the Art agent.
// The models are built without Babylon, so geometry can be counted and checked in Node.
import { describe, expect, it } from 'vitest';
import { buildRepublic } from './republic';
import { buildClans } from './clans';
import { buildSouthland } from './southland';
import { buildBasin } from './basin';
import type { Model } from './model';

function check(m: Model): void {
  for (const { geo } of m.parts.values()) {
    expect(geo.pos.length).toBe(geo.nrm.length);
    expect(geo.uv.length / 2).toBe(geo.verts);
    expect(geo.col.length / 3).toBe(geo.verts);
    for (const k of geo.idx) expect(k < geo.verts).toBe(true);
    for (const x of geo.pos) if (!Number.isFinite(x)) throw new Error('non-finite vertex');
    for (let i = 0; i < geo.nrm.length; i += 3) {
      const l = Math.hypot(geo.nrm[i]!, geo.nrm[i + 1]!, geo.nrm[i + 2]!);
      if (Math.abs(l - 1) > 1e-3) throw new Error(`normal length ${l}`);
    }
  }
}

describe('north star soldiers', () => {
  for (const [name, build] of [['River Republic heavy infantryman', buildRepublic], ['Highland Clans Torcbearer', buildClans], ['Southland armoured guardsman', buildSouthland], ['Basin Ward Shield', buildBasin]] as const) {
    it(`${name}: hero detail is far above the battle soldier, and valid`, () => {
      const hero = build(1);
      expect(hero.tris).toBeGreaterThan(150_000);
      check(hero);
      // he stands on the ground and is about 1.8 m tall without the crest
      let minY = Infinity, maxY = -Infinity;
      for (const p of hero.parts.values()) for (let i = 1; i < p.geo.pos.length; i += 3) { minY = Math.min(minY, p.geo.pos[i]!); maxY = Math.max(maxY, p.geo.pos[i]!); }
      expect(minY).toBeGreaterThan(-0.02);
      expect(minY).toBeLessThan(0.02);
      expect(maxY).toBeGreaterThan(1.8);
    });
    it(`${name}: lower levels of detail are cheaper`, () => {
      const near = build(0.3), mid = build(0.12);
      check(mid);
      expect(near.tris).toBeLessThan(40_000);
      expect(mid.tris).toBeLessThan(near.tris);
    });
  }
});
