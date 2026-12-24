import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decode } from './format';
import { ACTIONS, FOOT_SPEEDS, HORSE_SPEEDS, motionTable, STEPS } from './motion';
import type { MotionTable } from './motion';
import { B, rigOf } from './rig';
import { FIGURES, troop } from './roster';
import type { FigureId } from './roster';
import type { V3 } from './shapes';

const file = readFileSync('assets/troops/troops.bin'), data = decode(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const tables = new Map<FigureId, MotionTable>(FIGURES.map(id => [id, motionTable(id)]));
const at = (T: MotionTable, row: number, b: number, p: V3): V3 => { const o = (row * T.bones + b) * 12, d = T.data; return [0, 4, 8].map(k => d[o + k]! * p[0] + d[o + k + 1]! * p[1] + d[o + k + 2]! * p[2] + d[o + k + 3]!) as unknown as V3; };
/** Lowest and highest point of a body in one frame, at the far level of detail. A shield, a weapon or a cloak may stand on edge or lie under him. */
function reach(id: FigureId, row: number): [number, number] {
  const T = tables.get(id)!, m = data[id]![2]!; let lo = 9, hi = -9;
  for (let v = 0; v < m.pos.length / 3; v++) { const held = m.bone[v * 4]!; if (held === B.handR || held === B.handL || held === B.prop1 || held === B.prop2) continue; const p: V3 = [m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!]; let y = 0; for (let j = 0; j < 3; j++) { const w = m.wgt[v * 4 + j]! / 255; if (w) y += w * at(T, row, m.bone[v * 4 + j]!, p)[1]; } lo = Math.min(lo, y); hi = Math.max(hi, y); }
  return [lo, hi];
}

describe('soldier motion (#207)', () => {
  it('has numbers everywhere, and weights that add up', () => {
    for (const id of FIGURES) { expect(tables.get(id)!.data.every(Number.isFinite), id).toBe(true); const T = tables.get(id)!; for (const m of data[id]!) for (let v = 0; v < m.wgt.length; v += 4) { expect(m.wgt[v]! + m.wgt[v + 1]! + m.wgt[v + 2]!).toBe(255); expect(Math.max(m.bone[v]!, m.bone[v + 1]!, m.bone[v + 2]!)).toBeLessThan(T.bones); } }
  });
  it('keeps a planted foot where it stands: it moves back exactly as fast as the man moves on', () => {
    const T = tables.get('rr_marine')!, R = rigOf('rr_marine');
    FOOT_SPEEDS.forEach((v, k) => { if (v < 0.4) return; const step = T.strides[k]! / STEPS; let slip = 0, n = 0;
      for (let i = 0; i < STEPS * 0.17; i++) { const a = at(T, k * STEPS + i, B.footR, R.legR.c), b = at(T, k * STEPS + i + 1, B.footR, R.legR.c); slip += Math.abs(a[2] - b[2] - step); n++; }
      expect(slip / n, `slide per frame at ${v} m/s`).toBeLessThan(0.012); });
  });
  it('keeps a planted hoof where it stands', () => {
    const T = tables.get('rr_horse')!, R = rigOf('rr_horse'), l = R.horse!.legs[3]!; // near hind lands at phase 0 at a walk and a trot
    HORSE_SPEEDS.forEach((v, k) => { if (v < 1 || v > 4.4) return; const step = T.strides[k]! / STEPS; for (let i = 1; i < STEPS * 0.2; i++) { const a = at(T, k * STEPS + i, B.hLegs + 11, l.c), b = at(T, k * STEPS + i + 1, B.hLegs + 11, l.c); expect(Math.abs(a[2] - b[2] - step), `${v} m/s`).toBeLessThan(0.02); } });
  });
  it('leaves the fallen lying on the ground, not in it or over it', () => {
    for (const id of FIGURES) { if (id === 'heavyT') continue; // the shield-roof figure never falls: the standing Legionary takes his place
      const T = tables.get(id)!, mt = !!troop(id).horse;
      for (const a of mt ? ['fallL', 'fallR'] as const : ['dieBack', 'dieFront', 'dieSide', 'dieSpin'] as const) { const r = T.at[a]!, [lo, hi] = reach(id, r[0] + r[1] - 1); expect(lo, `${id} ${a}`).toBeGreaterThan(-0.2); expect(lo, `${id} ${a}`).toBeLessThan(0.08); expect(hi, `${id} ${a}`).toBeLessThan(0.75); } }
  });
  it('levels the phalanx spears, and swings an axe from above down (#284)', () => {
    const tilt = (id: FigureId, row: number): number => { const T = tables.get(id)!, R = rigOf(id), c = R.handR.c, a = at(T, row, B.handR, c), b = at(T, row, B.handR, [c[0] + R.handR.g[0], c[1] + R.handR.g[1], c[2] + R.handR.g[2]]); return b[1] - a[1]; }; // how far the shaft points up: 1 is upright
    expect(Math.abs(tilt('cl_ward', tables.get('cl_ward')!.at.guard![0]))).toBeLessThan(0.3);
    const [r, n] = tables.get('al_axe')!.at.strikeA!, h = ACTIONS.strikeA.hit / ACTIONS.strikeA.s;
    expect(tilt('al_axe', r)).toBeGreaterThan(0.8); expect(tilt('al_axe', r + Math.round(h * (n - 1)))).toBeLessThan(0.45); expect(tilt('al_axe', r + Math.round((h + 0.14) * (n - 1)))).toBeLessThan(0);
  });
  it('puts a blow at its furthest reach at the moment it lands', () => {
    for (const id of ['heavy', 'warband', 'hc_torc', 'cl_ward', 'ta_hinge', 'al_axe', 'al_quarry'] as const) { const T = tables.get(id)!, R = rigOf(id), [r, n] = T.at.strikeA!; let best = 0, z = -9; for (let i = 0; i < n; i++) { const q = at(T, r + i, B.handR, R.handR.c)[2]; if (q > z) { z = q; best = i; } } expect(Math.abs(best / (n - 1) - ACTIONS.strikeA.hit / ACTIONS.strikeA.s)).toBeLessThan(0.12); expect(z).toBeGreaterThan(0.5); }
  });
});
