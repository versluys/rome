import { describe, expect, it } from 'vitest';
import type { SoldierView } from '../sim-view';
import { ACTIONS, motionTable, STEPS } from '../style/troops/motion';
import { Mover, shotFor } from './mover';

const M = motionTable('heavy'), A = motionTable('rr_archer');
const man = (o: object = {}): SoldierView => ({ vx: 0, vz: 0, a: 0, state: 'form', cd: 0, mcd: 0, lunge: 0, down: 0, surge: 0, rank: 0, target: null, u: { T: { mounted: false }, form: 'normal', order: { kind: 'none' } }, ...o }) as unknown as SoldierView;
const body = (motion = M) => ({ anim: new Float32Array(4), dirt: new Float32Array(4), size: new Float32Array([1]), motion });
const inAct = (row: number, r: readonly [number, number] | undefined): boolean => !!r && row >= r[0] && row < r[0] + r[1];
const none = { blow: (): void => {} }, DT = 1 / 60;

describe('what a man does with his body (#207)', () => {
  it('strides by the ground he covers, and stands still when he stops', () => {
    const m = new Mover(1), b = body(), s = man({ vz: 2.3 }); for (let i = 0; i < 60; i++) m.frame(0, s, b, DT, 0, none);
    const lv = Math.floor(b.anim[0]! / STEPS); expect(M.speeds[lv]).toBe(2.3); expect(b.anim[2]).toBe(0);
    const q = man(); for (let i = 0; i < 90; i++) m.frame(0, q, b, DT, 0, none); expect(b.anim[0]!).toBeLessThan(STEPS);
  });
  it('winds up so the blow lands when the sim strikes', () => {
    const m = new Mover(1), b = body(); let cd = 0.6, seen = -1;
    for (let i = 0; i < 60 && seen < 0; i++) { cd -= DT; const hit = cd <= 0; if (hit) { cd = 1.5; } m.frame(0, man({ state: 'fight', cd, lunge: hit ? 1 : 0 }), b, DT, 0, none); if (hit) seen = b.anim[1]!; }
    const a = inAct(seen, M.at.strikeA) ? 'strikeA' as const : 'strikeB' as const, [r, n] = M.at[a]!; expect(inAct(seen, M.at[a])).toBe(true);
    expect(Math.abs((seen - r) / n * ACTIONS[a].s - ACTIONS[a].hit)).toBeLessThan(0.08); expect(b.anim[2]).toBeGreaterThan(0.9);
  });
  it('the first three rows of a phalanx level their spears, and in a fight those behind the front thrust as well (Eric, Dec 25)', () => {
    const P = motionTable('cl_ward'), unit = (form: string, engaged: boolean): object => ({ T: { mounted: false }, form, engaged, order: { kind: 'none' } });
    const run = (rank: number, form: string, engaged: boolean, state = 'form'): { levelled: boolean; thrusts: number } => {
      const m = new Mover(1), b = body(P); let thrusts = 0, was = false;
      for (let i = 0; i < 600; i++) { m.frame(0, man({ rank, state, u: unit(form, engaged) }), b, DT, 0, none); const now = inAct(b.anim[1]!, P.at.strikeA); if (now && !was) thrusts++; was = now; }
      return { levelled: b.anim[2]! > 0.9, thrusts };
    };
    for (const rank of [0, 1, 2]) expect(run(rank, 'phalanx', false)).toEqual({ levelled: true, thrusts: 0 });
    for (const rank of [1, 2]) { const r = run(rank, 'phalanx', true); expect(r.levelled).toBe(true); expect(r.thrusts).toBeGreaterThan(2); expect(r.thrusts).toBeLessThan(7); }
    expect(run(3, 'phalanx', true)).toEqual({ levelled: false, thrusts: 0 });
    expect(run(1, 'normal', true)).toEqual({ levelled: false, thrusts: 0 });
    expect(run(1, 'phalanx', true, 'rout').levelled).toBe(false);
  });
  it('an archer holds his draw until the sim looses, and gives up without a target', () => {
    const m = new Mover(1), b = body(A); let mcd = 2; for (let i = 0; i < 125; i++) { mcd = Math.max(0.01, mcd - DT); m.frame(0, man({ mcd }), b, DT, 0, none); }
    expect(inAct(b.anim[1]!, A.at.shoot)).toBe(true); for (let i = 0; i < 80; i++) m.frame(0, man({ mcd }), b, DT, 0, none); expect(b.anim[2]).toBeLessThan(0.01);
  });
  it('is on the ground while knocked down and on his feet when it ends', () => {
    const m = new Mover(1), b = body(); let down = 1.6; expect(m.frame(0, man({ down, vz: -2 }), b, DT, 0, none)).toBe(true); expect(m.lying(0)).toBe(-1);
    for (; down > 0.9; down -= DT) m.frame(0, man({ down, vz: -2 }), b, DT, 0, none); expect(inAct(b.anim[1]!, M.at.dieBack)).toBe(true); expect(b.anim[3]).toBe(1);
    for (; down > 0; down -= DT) m.frame(0, man({ down }), b, DT, 0, none); expect(inAct(b.anim[1]!, M.at.riseBack)).toBe(true);
    for (let i = 0; i < 40; i++) m.frame(0, man(), b, DT, 0, none); expect(b.anim[3]).toBeLessThan(0.01);
  });
  it('gets muddier as he marches, never past the point where his colors are lost', () => {
    const m = new Mover(1), b = body(), s = man({ vz: 5 }); m.frame(0, s, b, DT, 0, none); const a = b.dirt[0]!; for (let i = 0; i < 20000; i++) m.frame(0, s, b, 0.1, 1, none); expect(b.dirt[0]!).toBeGreaterThan(a); expect(b.dirt[0]!).toBeLessThanOrEqual(0.6);
  });
  it('decides for 1,200 men well inside a frame', () => {
    const n = 1200, m = new Mover(n), b = { anim: new Float32Array(n * 4), dirt: new Float32Array(n * 4), size: new Float32Array(n).fill(1), motion: M }, s = man({ vz: 2, state: 'fight', cd: 0.5 });
    const t = performance.now(); for (let f = 0; f < 60; f++) for (let i = 0; i < n; i++) m.frame(i, s, b, DT, 0.2, none);
    const ms = (performance.now() - t) / 60; console.log(`1,200 men posed in ${ms.toFixed(2)} ms a frame`); expect(ms).toBeLessThan(8);
  });
  it('lets a horse archer shoot at a gallop, over the horse\'s tail if he must, and keeps the horse on its way (#359)', () => {
    const W = motionTable('ta_whistle'), m = new Mover(1, false, true), b = body(W); let mcd = 1.4;
    const u = { T: { mounted: true }, form: 'normal', order: { kind: 'attack' }, fireTarget: { mx: 0, mz: 0 } };
    for (let i = 0; i < 90; i++) { mcd -= DT; const loosed = mcd <= 0; if (loosed) mcd = 3.6; m.frame(0, man({ x: 2, z: 40 + i * DT * 8, vz: 8, a: loosed ? Math.PI : 0, mcd, u }), b, DT, 0, none); if (loosed) break; }
    expect(inAct(b.anim[1]!, W.at.shootB)).toBe(true); expect(b.anim[2]!).toBeGreaterThan(0.9); expect(b.anim[3]).toBe(0); expect(Math.abs(m.heading(0, man({ a: Math.PI })))).toBeLessThan(0.2);
    expect([0, -0.8, -1.6, 0.8, 1.6, 2.4, 3.1, -2.4].map(shotFor)).toEqual(['shootF', 'shootL1', 'shootL2', 'shootR1', 'shootR2', 'shootB', 'shootB', 'shootL3']);
  });
  it('tells the captain\'s call from a shot: he looses, the men who were drawing let down their bows (#359)', () => {
    const W = motionTable('ta_whistle'), u = { T: { mounted: true }, form: 'normal', order: null, fireTarget: { mx: 0, mz: 0 } };
    const run = (shotT: number): Float32Array => { const m = new Mover(1, false, true), b = body(W); for (let i = 0; i < 24; i++) m.frame(0, man({ z: 40, vz: 8, mcd: 1 - i * DT, u, shotT: -99, shotA: 0 }), b, DT, 0, none); m.frame(0, man({ z: 40, vz: 8, mcd: 3, u, shotT, shotA: Math.PI }), b, DT, 0, none); for (let i = 0; i < 12; i++) m.frame(0, man({ z: 40, vz: 8, mcd: 3 - i * DT, u, shotT, shotA: Math.PI }), b, DT, 0, none); return b.anim; };
    const his = run(5), theirs = run(-99); expect(inAct(his[1]!, W.at.shootB)).toBe(true); expect(his[2]!).toBeGreaterThan(0.9); expect(theirs[2]!).toBeLessThan(0.5);
  });
});
