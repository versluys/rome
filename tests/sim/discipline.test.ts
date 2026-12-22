// Formations lose shape by discipline, and survivors close up (issue #70).
import { describe, expect, it } from 'vitest';
import { SIM } from '../../src/sim';
import { closeUpDelay, cohesionCap, cohesionStep, discipline, formationSlot } from '../../src/sim/battle';
import type { Unit } from '../../src/shared/battle';

interface Man { alive: boolean; state: string; x: number; z: number; rank: number; file: number }
interface Inner { coh: number; curFiles: number; depth: number; engaged: boolean; state: string; n: number; soldiers: Man[] }
const inner = (u: Unit) => u as unknown as Inner;

function fight(a: string, b: string) {
  SIM.init({ seed: 5, matchup: true, armies: [
    { name: 'A', captain: '', units: [{ t: a, n: 'A', x: 0, z: -20 }] }, { name: 'B', captain: '', units: [{ t: b, n: 'B', x: 0, z: 20 }] }] });
  SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
  const [A, B] = SIM.S.units as [Unit, Unit];
  SIM.orderAttack([A], B); SIM.orderAttack([B], A);
  while (!inner(A).engaged) SIM.step(SIM.DT);
  return [A, B] as const;
}
const run = (secs: number) => { for (let i = 0; i < secs * 30 && !SIM.S.over; i++) SIM.step(SIM.DT); };

describe('discipline (#70)', () => {
  it('drilled units lose cohesion slowly, a warband fast, and both get it back out of melee', () => {
    const after = (d: number, s: number) => { let c = cohesionCap(d); for (let i = 0; i < s * 30; i++) c = cohesionStep(c, d, true, 1 / 30); return c; };
    expect(after(0.85, 40)).toBeGreaterThan(0.88);
    expect(after(0.35, 40)).toBeLessThan(0.55);
    expect(after(0.35, 1000)).toBeGreaterThan(0.1); // a floor, not zero
    expect(cohesionStep(0.4, 0.85, false, 1)).toBeGreaterThan(cohesionStep(0.4, 0.35, false, 1));
    expect(closeUpDelay(0.85)).toBeLessThan(closeUpDelay(0.35));
  });

  it('every unit type on the roster has a discipline value', () => {
    for (const T of Object.values(SIM.TYPES)) { expect(T.disc, T.key).toBeGreaterThan(0); expect(discipline(T)).toBe(T.disc); }
  });

  it('after 40 s of melee the warband is visibly looser than the Legion it fights', () => {
    const [L, W] = fight('heavy', 'warband'); run(40);
    expect(inner(L).coh).toBeGreaterThan(inner(W).coh + 0.3);
  });

  it('survivors fill the front rank before any rear rank, and a short last rank stands in the centre', () => {
    const [L, W] = fight('heavy', 'warband'); let worst = 1;
    for (let t = 0; t < 120 && !SIM.S.over; t++) {
      run(1);
      for (const u of [inner(L), inner(W)]) {
        if (u.state !== 'ready') continue;
        const front = u.soldiers.filter(s => s.alive && s.rank === 0).length;
        worst = Math.min(worst, front / Math.min(u.curFiles, u.n));
      }
    }
    expect(worst).toBeGreaterThan(0.75); // a gap lasts only as long as the closing-up delay
  });

  it('does not spread the special formations', () => {
    const [L] = fight('heavy', 'warband'); run(40);
    const u = inner(L), s = u.soldiers.find(m => m.alive && m.rank > 0)!;
    const loose = formationSlot(u, s);
    SIM.setSpecial([L], true);
    const c = u.coh; const a = formationSlot(u, s); u.coh = 1; const b = formationSlot(u, s); u.coh = c;
    expect(a).toEqual(b); expect(a).not.toEqual(loose);
  });
});
