import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARMIES, TYPES } from '../../../data/units';
import { decode, FOOT_TRIS, RIDER_TRIS } from './format';
import { buildFigure, figureFor, FIGURES, troop } from './roster';

const file = readFileSync('assets/troops/troops.bin');
const data = decode(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);

describe('troop figures (#201)', () => {
  it('has a baked figure for every unit both armies field, on its own side', () => {
    ARMIES.forEach((a, side) => { for (const u of a.units) { const T = TYPES[u.t as keyof typeof TYPES], id = figureFor(T.key, T.cls, side as 0 | 1); expect(data[id], u.t).toBeDefined(); expect(troop(id).side).toBe(side); expect(!!troop(id).horse).toBe('mounted' in T); } });
  });
  it('keeps every level inside its triangle budget and on the ground', () => {
    for (const id of FIGURES) {
      const want = troop(id).horse ? RIDER_TRIS : FOOT_TRIS, lods = data[id]!;
      expect(lods.length).toBe(3);
      lods.forEach((m, k) => {
        const v = m.pos.length / 3; let lo = 9, hi = -9;
        for (let i = 1; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]!); hi = Math.max(hi, m.pos[i]!); }
        expect(m.idx.length / 3, `${id} level ${k}`).toBeLessThanOrEqual(want[k]! * 1.25); expect(m.idx.length / 3).toBeGreaterThan(want[k]! * 0.5);
        expect(Math.max(...m.idx)).toBeLessThan(v); expect(m.col.length).toBe(v * 4);
        expect(lo, `${id} feet`).toBeGreaterThan(-0.2); expect(lo).toBeLessThan(0.06); expect(hi).toBeGreaterThan(1.7); expect(hi).toBeLessThan(3.9);
      });
    }
  });
  it('builds without a browser and without holes in the numbers', () => {
    for (const id of ['heavy', 'hc_riders'] as const) for (const p of buildFigure(id, 0.15).parts.values()) { expect(p.geo.pos.every(Number.isFinite), `${id} ${p.mat}`).toBe(true); expect(p.geo.nrm.every(Number.isFinite), `${id} ${p.mat}`).toBe(true); }
  });
});
