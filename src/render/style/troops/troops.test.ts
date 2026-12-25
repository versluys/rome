import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ARMIES, TYPES } from '../../../data/units';
import { readBaked } from './baked';
import { FOOT_TRIS, RIDER_TRIS } from './format';
import { buildFigure, figureFor, FIGURES, troop } from './roster';
import type { FactionId } from '../types';

const data = readBaked();

describe('troop figures (#201)', () => {
  it('has one file for each figure, and none that nobody draws (#319)', () => {
    expect(readdirSync('assets/troops').filter(f => f.endsWith('.bin')).sort()).toEqual(FIGURES.map(id => `troop-${id}.bin`).sort());
  });
  it('has a baked figure for every unit both armies field, on its own side', () => {
    ARMIES.forEach((a, side) => { for (const u of a.units) { const T = TYPES[u.t as keyof typeof TYPES], id = figureFor(T.key, T.cls, side as 0 | 1); expect(data[id], u.t).toBeDefined(); expect(troop(id).side).toBe(side); expect(!!troop(id).horse).toBe('mounted' in T); } });
  });
  it('gives each of the four factions its own men (#284)', () => {
    const own: Record<FactionId, readonly (readonly [string, string])[]> = {
      valley: [['heavy', 'inf'], ['rr_marine', 'inf'], ['rr_horse', 'cav'], ['rr_legate', 'cap']],
      cascadia: [['hc_torc', 'inf'], ['warband', 'inf'], ['hc_riders', 'cav'], ['hc_hearth', 'cap']],
      basin: [['cl_ward', 'inf'], ['cl_lance', 'cav'], ['ta_hinge', 'inf'], ['ta_levy', 'inf'], ['ta_dust', 'cav'], ['ta_manes', 'cap']],
      southland: [['al_axe', 'inf'], ['al_palm', 'inf'], ['al_quarry', 'inf'], ['al_shade', 'archer'], ['al_kiln', 'cav'], ['al_noon', 'cap']],
    };
    for (const [f, units] of Object.entries(own) as [FactionId, (typeof own)[FactionId]][]) for (const side of [0, 1] as const) {
      for (const [tk, cls] of units) { expect(figureFor(tk, cls, side, f)).toBe(tk); expect(data[tk], tk).toBeDefined(); expect(!!troop(tk as (typeof FIGURES)[number]).horse, tk).toBe(cls === 'cav' || cls === 'cap'); }
      // a type of another faction, or one nobody has drawn, still comes out in this faction's colors and on the right number of legs
      for (const [tk, cls] of [...Object.values(own).flat(), ['archer', 'archer'], ['skirm', 'skirm'], ['nobody', 'inf'], ['nobody', 'cav']] as const) { const t = troop(figureFor(tk, cls, side, f)); expect(t.faction, `${tk} for ${f}`).toBe(f); expect(!!t.horse, `${tk} for ${f}`).toBe(cls === 'cav' || cls === 'cap'); }
    }
  });
  it('goes by side when no faction is given, as before', () => {
    expect([figureFor('heavy', 'inf', 0), figureFor('hc_torc', 'inf', 1), figureFor('archer', 'archer', 0), figureFor('archer', 'archer', 1), figureFor('x', 'cav', 0), figureFor('toString', 'inf', 1)]).toEqual(['heavy', 'hc_torc', 'rr_archer', 'hc_archer', 'rr_horse', 'warband']);
  });
  it('stores a recolored figure as colors only', () => {
    for (const id of FIGURES) { const like = troop(id).like; if (!like) continue; data[id]!.forEach((m, k) => { const o = data[like]![k]!; expect(m.pos).toBe(o.pos); expect(m.idx).toBe(o.idx); expect(m.col.length).toBe(o.col.length); expect(m.col).not.toEqual(o.col); }); }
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
    for (const id of ['heavy', 'hc_riders', 'cl_ward', 'ta_manes', 'al_axe', 'al_kiln'] as const) for (const p of buildFigure(id, 0.15).parts.values()) { expect(p.geo.pos.every(Number.isFinite), `${id} ${p.mat}`).toBe(true); expect(p.geo.nrm.every(Number.isFinite), `${id} ${p.mat}`).toBe(true); }
  });
});
