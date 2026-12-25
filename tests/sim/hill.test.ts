// The computer with charging troops on a hill (#319): it waits until he is on the slope, its riders do not, and then the whole line runs down together.
import { describe, expect, it } from 'vitest';
import { ARMIES } from '../../src/data/units';
import type { ArmySpec, Ground, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { HOLD_ARCHERS, HOLD_RUN } from '../../src/sim/battle';

interface Inner extends Unit { engaged: boolean; high: number; loose: boolean; fire: number; order: { kind: string; target?: Unit } }
interface Mind { high?: boolean; engage?: boolean }
const units = () => SIM.S.units as unknown as Inner[];
const mind = (sd: 0 | 1) => (SIM.S as unknown as { ai: Mind[] }).ai[sd]!;
/** A round hill 18 m high under the southern army, the Clans on it, the Republic below. */
const hill = (): Ground => {
  const n = 129, height: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i * 5 - 320, z = 320 - j * 5; height.push(Math.round(1800 * Math.max(0, 1 - (x * x + (z + 110) ** 2) / 130 ** 2))); }
  return { n, cell: 5, height };
};
const at = (a: ArmySpec, s: number): ArmySpec => ({ ...a, units: a.units.map(u => ({ ...u, z: s * Math.abs(u.z) })) });
const begin = (seed: number) => { SIM.init({ seed, ground: hill(), armies: [at(ARMIES[1], -1), at(ARMIES[0], 1)] }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start(); };
const of = (sd: number, cls: string) => units().filter(u => u.side === sd && u.T.cls === cls && u.state === 'ready');
const dist = (a: Unit, b: Unit) => Math.hypot(a.mx - b.mx, a.mz - b.mz);

describe('the Clans of the computer on a hill (#319)', () => {
  for (const seed of [100, 101]) it(`wait on it in open order, send their riders at his archers, and charge down together, seed ${seed}`, () => {
    begin(seed);
    let rode = false, open = false, held = 0, near = 1e9, behind = 1e9;
    while (!SIM.S.over && SIM.S.t < 160) {
      SIM.step(); const A = mind(0); if (SIM.S.t < 35) continue;
      if (A.engage) break;
      expect(A.high).toBe(true); held = SIM.S.t; // the hold does not end because the ground in front of one unit dips
      const foot = of(0, 'inf'); rode ||= of(0, 'cav').some(u => u.order.kind === 'attack' && !!u.order.target!.T.mis); open ||= foot.some(u => u.loose);
      if (SIM.S.t > 48) behind = Math.min(behind, ...of(0, 'archer').map(a => foot.reduce((z, u) => z + u.mz / foot.length, 0) - a.mz));
      near = Math.min(...foot.flatMap(u => units().filter(f => f.side === 1 && f.state === 'ready' && !f.T.mis).map(f => dist(u, f))));
    }
    expect(held).toBeGreaterThan(45); expect(rode).toBe(true); expect(open).toBe(true);
    expect(near).toBeLessThan(HOLD_RUN + 12); // it was the enemy on the slope who set them off
    if (behind < 1e9) expect(behind).toBeLessThan(HOLD_ARCHERS + 12);
    while (SIM.S.t < held + 6) SIM.step();
    const foot = of(0, 'inf'); expect(foot.filter(u => u.order.kind === 'attack')).toHaveLength(foot.length); expect(foot.some(u => u.loose)).toBe(false);
  });
});
