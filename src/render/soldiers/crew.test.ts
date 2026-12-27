import { describe, expect, it } from 'vitest';
import type { SoldierView } from '../sim-view';
import { motionTable } from '../style/troops/motion';
import { Crew } from './crew';

const M = motionTable('rr_bolts'), DT = 1 / 30;
const man = (x: object): SoldierView => ({ state: 'form', mcd: 7, u: { engaged: false }, ...x }) as unknown as SoldierView;
/** Which action these rows belong to. */
const doing = (r: number): string => (Object.entries(M.at).find(([, [a, n]]) => r >= a && r < a + n) ?? ['walk'])[0];

describe('a man with a machine (#359)', () => {
  it('stands behind it, is thrown back when he shoots, winds it and lays the next bolt before the sim lets him shoot again', () => {
    const c = new Crew(1), seen: string[] = [], s = man({ mcd: 5.4 }); expect(doing(c.frame(0, s, M, DT, 0, false)!.a)).toBe('aim');
    for (let t = 0; t < 5.4; t += DT) { const p = c.frame(0, s, M, DT, 0, t === 0)!, d = doing(p.a); expect(doing(p.b)).toBe(d); expect(p.k).toBeGreaterThanOrEqual(0); expect(p.k).toBeLessThan(1); if (seen[seen.length - 1] !== d) seen.push(d); }
    expect(seen).toEqual(['shoot', 'wind', 'aim']);
  });
  it('takes it on his back to walk and sets it down when he stands', () => {
    const c = new Crew(1), s = man({}), run = (v: number, secs: number): void => { for (let t = 0; t < secs; t += DT) c.frame(0, s, M, DT, v, false); };
    run(0, 0.5); expect(c.planted(0)).toBe(true); run(2, 1.5); expect(c.planted(0)).toBe(false); expect(c.frame(0, s, M, DT, 2, false)).toBeNull();
    run(0, 0.5); expect(doing(c.frame(0, s, M, DT, 0, false)!.a)).toBe('plant'); run(0, 1.2); expect(doing(c.frame(0, s, M, DT, 0, false)!.a)).toBe('wind');
  });
  it('follows the sim where it says how far the machines are set up, and drops his when the enemy is on him', () => {
    const c = new Crew(1), u = { engaged: false, rested: 1 }, s = man({ u }); c.frame(0, s, M, DT, 0, false);
    for (let k = 0; k < 90; k++) { u.rested = Math.max(0, u.rested - DT / 3); c.frame(0, s, M, DT, 0, false); if (k === 30) expect(c.planted(0), 'still on its post while he unloads it').toBe(true); }
    expect(c.frame(0, s, M, DT, 0, false)).toBeNull(); u.rested = 0.01; for (let k = 0; k < 60; k++) { u.rested += DT / 5; c.frame(0, s, M, DT, 0, false); } expect(c.planted(0)).toBe(true);
    u.engaged = true; u.rested = 0; for (let k = 0; k < 12; k++) c.frame(0, s, M, DT, 0, false); expect(c.frame(0, s, M, DT, 0, false)).toBeNull();
  });
});
