import { describe, expect, it } from 'vitest';
import { readBaked } from './baked';
import { ACTIONS, FOOT_SPEEDS, HORSE_SPEEDS, motionTable, SHOTS, STEPS } from './motion';
import type { MotionTable } from './motion';
import { B, CREW_BONES, MACHINE, MAN_BONES, rigOf } from './rig';
import { buildFigure, FIGURES, troop } from './roster';
import type { FigureId } from './roster';
import type { V3 } from './shapes';

const data = readBaked();
const tables = new Map<FigureId, MotionTable>(FIGURES.map(id => [id, motionTable(id)]));
const at = (T: MotionTable, row: number, b: number, p: V3): V3 => { const o = (row * T.bones + b) * 12, d = T.data; return [0, 4, 8].map(k => d[o + k]! * p[0] + d[o + k + 1]! * p[1] + d[o + k + 2]! * p[2] + d[o + k + 3]!) as unknown as V3; };
/** Lowest and highest point of a body in one frame, at the far level of detail. A shield, a weapon or a cloak may stand on edge or lie under him. */
function reach(id: FigureId, row: number): [number, number] {
  const T = tables.get(id)!, m = data[id]![2]!; let lo = 9, hi = -9;
  for (let v = 0; v < m.pos.length / 3; v++) { const held = m.bone[v * 4]!; if (held === B.handR || held === B.handL || held === B.prop1 || held === B.prop2 || (T.bones === CREW_BONES && held >= MAN_BONES)) continue; const p: V3 = [m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!]; let y = 0; for (let j = 0; j < 3; j++) { const w = m.wgt[v * 4 + j]! / 255; if (w) y += w * at(T, row, m.bone[v * 4 + j]!, p)[1]; } lo = Math.min(lo, y); hi = Math.max(hi, y); }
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
      const under = id === 'ta_whistle' ? -0.36 : -0.2; // his bow case, his quiver and the tail on his cap hang behind him, and he lies on them
      for (const a of mt ? ['fallL', 'fallR'] as const : ['dieBack', 'dieFront', 'dieSide', 'dieSpin', ...(id === 'rr_bolts' ? ['dieMachine'] as const : [])] as const) { const r = T.at[a]!, [lo, hi] = reach(id, r[0] + r[1] - 1); expect(lo, `${id} ${a}`).toBeGreaterThan(under); expect(lo, `${id} ${a}`).toBeLessThan(0.08); expect(hi, `${id} ${a}`).toBeLessThan(0.75); } }
  });
  it('levels the phalanx spears, and swings an axe from above down (#284)', () => {
    const tilt = (id: FigureId, row: number): number => { const T = tables.get(id)!, R = rigOf(id), c = R.handR.c, a = at(T, row, B.handR, c), b = at(T, row, B.handR, [c[0] + R.handR.g[0], c[1] + R.handR.g[1], c[2] + R.handR.g[2]]); return b[1] - a[1]; }; // how far the shaft points up: 1 is upright
    expect(Math.abs(tilt('cl_ward', tables.get('cl_ward')!.at.guard![0]))).toBeLessThan(0.3);
    const [r, n] = tables.get('al_axe')!.at.strikeA!, h = ACTIONS.strikeA.hit / ACTIONS.strikeA.s;
    expect(tilt('al_axe', r)).toBeGreaterThan(0.8); expect(tilt('al_axe', r + Math.round(h * (n - 1)))).toBeLessThan(0.45); expect(tilt('al_axe', r + Math.round((h + 0.14) * (n - 1)))).toBeLessThan(0);
  });
  it('lets the campaign map fold the weapon away: all of it is on its own bone, and nothing else is (#284)', () => {
    for (const id of ['heavy', 'hc_torc', 'cl_ward', 'al_axe'] as const) {
      const R = rigOf(id), c = R.handR.c, off = (p: ArrayLike<number>, i: number): number => Math.hypot(p[i]! - c[0], p[i + 1]! - c[1], p[i + 2]! - c[2]);
      for (const part of buildFigure(id, 0.3).parts.values()) { expect(part.bone as string, `${id}: ${part.mat} built on the hand`).not.toBe('handR'); if ((part.bone as string) === 'prop1') expect(part.mat, `${id} weapon`).not.toBe('skin'); }
      data[id]!.forEach((m, k) => { let far = 0, n = 0;
        for (let v = 0; v < m.pos.length / 3; v++) { const b = m.bone[v * 4]!; if (b === B.handR) expect(off(m.pos, v * 3), `${id} level ${k}: something longer than a hand is on the hand`).toBeLessThan(0.2); if (b === B.prop1) { n++; far = Math.max(far, off(m.pos, v * 3)); expect(m.wgt[v * 4], `${id} level ${k}`).toBe(255); } }
        if (k < 2) { expect(n, `${id} level ${k}`).toBeGreaterThan(8); expect(far, `${id} level ${k}`).toBeGreaterThan(0.5); } }); // the far level drops most weapons
      // the weapon never leaves the hand, except the Legionary's javelin once the lines close
      const T = tables.get(id)!; for (let r = 0; r < T.rows; r++) { const p = at(T, r, B.prop1, c), h = at(T, r, B.handR, c); expect(Math.hypot(p[0] - h[0], p[1] - h[1], p[2] - h[2])).toBeLessThan(1e-4); if (id !== 'heavy') expect(T.data[(r * T.bones + B.prop1) * 12 + 5]).toBeCloseTo(T.data[(r * T.bones + B.handR) * 12 + 5]!, 5); }
    }
  });
  it('keeps every weapon out of the ground on guard and in a blow, and lays the lances level (#284)', () => {
    for (const id of FIGURES) { const T = tables.get(id)!, R = rigOf(id), m = data[id]![0]!; if (R.weapon === 'bow') continue;
      for (const a of ['guard', 'strikeA', 'strikeB'] as const) { const [r, n] = T.at[a]!; let lo = 9;
        for (let v = 0; v < m.pos.length / 3; v++) { const b = m.bone[v * 4]!; if (b !== B.prop1 && (b !== B.prop2 || R.cloak)) continue; const p: V3 = [m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!]; for (let i = 0; i < n; i++) lo = Math.min(lo, at(T, r + i, b, p)[1]); }
        expect(lo, `${id} ${a}`).toBeGreaterThan(-0.05); }
      if (R.stance === 'rideLance') for (const a of ['guard', 'strikeA', 'strikeB'] as const) { const [r, n] = T.at[a]!, row = r + Math.round(ACTIONS[a].hit / ACTIONS[a].s * (n - 1)), c = R.handR.c, g = R.handR.g, down = -Math.asin(at(T, row, B.prop1, [c[0] + g[0], c[1] + g[1], c[2] + g[2]])[1] - at(T, row, B.prop1, c)[1]) * 180 / Math.PI; expect(Math.abs(down), `${id} ${a}: degrees off level`).toBeLessThan(15); } }
  });
  it('puts a blow at its furthest reach at the moment it lands', () => {
    for (const id of ['heavy', 'warband', 'hc_torc', 'cl_ward', 'ta_hinge', 'al_axe', 'al_quarry'] as const) { const T = tables.get(id)!, R = rigOf(id), [r, n] = T.at.strikeA!; let best = 0, z = -9; for (let i = 0; i < n; i++) { const q = at(T, r + i, B.handR, R.handR.c)[2]; if (q > z) { z = q; best = i; } } expect(Math.abs(best / (n - 1) - ACTIONS.strikeA.hit / ACTIONS.strikeA.s)).toBeLessThan(0.12); expect(z).toBeGreaterThan(0.5); }
  });
  it('gives the slow weapons of the elites time to rise, and lands them when the table says (#359)', () => {
    for (const id of ['al_sealed', 'hc_mourned'] as const) {
      const T = tables.get(id)!, R = rigOf(id), [r, n] = T.at.strikeA!, at = (row: number): [number, number] => { const o = (r + row) * T.bones * 12 + B.prop1 * 12, d = T.data, p = [0, 1, 2].map(i => R.handR.c[i]! + 0.6 * R.handR.g[i]!); return [d[o + 4]! * p[0]! + d[o + 5]! * p[1]! + d[o + 6]! * p[2]! + d[o + 7]!, d[o + 8]! * p[0]! + d[o + 9]! * p[1]! + d[o + 10]! * p[2]! + d[o + 11]!]; };
      expect(T.time.strikeA.hit, id).toBeGreaterThan(0.5); let top = 0, hi = -9; for (let i = 0; i < n; i++) { const y = at(i)[0]; if (y > hi) { hi = y; top = i; } }
      const hit = Math.round(T.time.strikeA.hit / T.time.strikeA.s * (n - 1)); expect(hi, `${id} over his head`).toBeGreaterThan(1.95); expect(top, id).toBeLessThan(hit); expect(at(hit)[1], `${id} reaches ahead`).toBeGreaterThan(0.9); expect(at(hit)[0], id).toBeLessThan(1.4);
    }
  });
  it('keeps both fists of the Mourned on the club, walking, running and striking', () => {
    const T = tables.get('hc_mourned')!, R = rigOf('hc_mourned'), grip = (o: number, b: number, c: readonly number[]): number[] => [0, 1, 2].map(i => { const q = o + b * 12 + i * 4, d = T.data; return d[q]! * c[0]! + d[q + 1]! * c[1]! + d[q + 2]! * c[2]! + d[q + 3]!; });
    const rows = [...Array.from({ length: T.speeds.length * STEPS }, (_, i) => i), ...(['guard', 'strikeA', 'strikeB', 'block'] as const).flatMap(a => Array.from({ length: T.at[a]![1] }, (_, i) => T.at[a]![0] + i))];
    for (const row of rows) { const o = row * T.bones * 12, l = grip(o, B.handL, R.handL.c), c = grip(o, B.prop1, R.handL.c); expect(Math.hypot(l[0]! - c[0]!, l[1]! - c[1]!, l[2]! - c[2]!), `row ${row}`).toBeLessThan(0.05); }
  });
  it('lets a horse archer shoot any way, with the arrow on the string and the bow in his fist (#359)', () => {
    const T = tables.get('ta_whistle')!, R = rigOf('ta_whistle');
    for (const [a, deg] of Object.entries(SHOTS) as [keyof typeof SHOTS, number][]) {
      const [r, n] = T.at[a]!, row = r + Math.floor((ACTIONS[a].hit / ACTIONS[a].s) * (n - 1)) - 1, bow = at(T, row, B.handL, R.handL.c), nock = at(T, row, B.prop1, R.nock), tail = at(T, row, B.prop2, [0, 1, 2].map(i => R.handR.c[i]! - 0.12 * R.handR.g[i]!) as unknown as V3), d: V3 = [bow[0] - nock[0], bow[1] - nock[1], bow[2] - nock[2]];
      const off = Math.atan2(d[0], d[2]) * 180 / Math.PI - deg; expect(Math.abs(off - 360 * Math.round(off / 360)), `${a} goes its way`).toBeLessThan(14); expect(Math.hypot(...d), `${a} is drawn`).toBeGreaterThan(0.40);
      expect(Math.hypot(tail[0] - nock[0], tail[1] - nock[1], tail[2] - nock[2]), a).toBeLessThan(0.03); const fist = at(T, row, B.handR, R.handR.c); expect(Math.hypot(fist[0] - nock[0], fist[1] - nock[1], fist[2] - nock[2]), `${a} fist on the string`).toBeLessThan(0.08);
    }
  });
  it('keeps the bolt shooter on its post and his hands on the windlass', () => {
    const T = tables.get('rr_bolts')!, R = rigOf('rr_bolts'), post: V3 = [0, 1.0, 0.62];
    for (const a of ['aim', 'wind', 'shoot'] as const) { const [r, n] = T.at[a]!; for (let i = 0; i < n; i++) { const p = at(T, r + i, B.prop1, post), q = at(T, r + i, MACHINE.post, post); expect(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), `${a} ${i}`).toBeLessThan(0.11); } }
    const [r, n] = T.at.wind!; for (let i = 6; i < n * 0.75; i++) for (const [b, c, s] of [[B.handR, R.handR.c, 1], [B.handL, R.handL.c, -1]] as const) { const h = at(T, r + i, b, c), k = at(T, r + i, MACHINE.crank, [s * 0.235, 1.10 + s * 0.135, 0.14]); expect(Math.hypot(h[0] - k[0], h[1] - k[1], h[2] - k[2]), `frame ${i}`).toBeLessThan(0.05); }
  });
});
