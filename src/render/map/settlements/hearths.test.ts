// The fires of foundries and forges (#359): they are where the shapes have their mouths and chimneys, and smoke rises from there.
import { describe, expect, it } from 'vitest';
import { CRAFTS, craftShape } from './crafts';
import { billow, HEARTHS } from './hearths';
import { ROOM, type CraftPart } from './kit';

const PEOPLES = ['valley', 'southland', 'cascadia', 'basin'] as const, parts = Object.keys(HEARTHS) as CraftPart[];

describe('the fires', () => {
  it('are in both levels of a foundry and a forge, and in nothing else', () => { expect(parts.sort()).toEqual(CRAFTS.filter(p => /^fo(undry|rge)/.test(p)).sort()); });
  it('smoke from the top of a chimney of every people', () => {
    for (const p of parts) for (const f of PEOPLES) {
      const { positions: v } = craftShape(f, p);
      for (const { at: [x, y, z] } of HEARTHS[p]!.flues) {
        let top = -9; for (let i = 0; i < v.length; i += 3) if (Math.hypot(v[i]! - x, v[i + 2]! - z) < 0.36) top = Math.max(top, v[i + 1]!);
        expect(Math.abs(top - y), `${f} ${p}`).toBeLessThan(0.08);
      }
    }
  });
  it('glow within the yard', () => {
    for (const p of parts) for (const e of HEARTHS[p]!.embers) { expect(Math.abs(e.at[0]) + e.w * 0.6, p).toBeLessThan(ROOM[p][0] + 0.1); expect(e.at[2] - e.h, p).toBeGreaterThan(-ROOM[p][1] - 0.2); expect(e.at[1]).toBeGreaterThan(0); }
  });
});

describe('a billow', () => {
  it('rises, drifts east, grows paler, and is nothing at the end', () => {
    let was = billow(0, 1, 0);
    for (let t = 0.05; t <= 1; t += 0.05) { const b = billow(t, 1, 0); expect(b.y).toBeGreaterThan(was.y); expect(b.x).toBeGreaterThan(was.x); expect(b.pale).toBeGreaterThan(was.pale); expect(b.r).toBeGreaterThanOrEqual(0); was = b; }
    expect(billow(1, 1, 0).r).toBeCloseTo(0, 6); expect(billow(0.5, 1, 0).r).toBeGreaterThan(billow(0.02, 1, 0).r);
  });
});
