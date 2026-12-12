// Chased cavalry (issue #94): line cavalry with no foot left beside it, chased by slower foot, used
// to ride straight away every second until it was pinned in a corner of the field and cut down
// there. Now it never rides into the field edge, and once it is fresh it turns and charges the
// foot coming after it. Both sides AI-controlled, in QA matchup mode, as the matchup matrix runs.
import { describe, expect, it } from 'vitest';
import type { ArmySpec } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { CAV_EDGE } from '../../src/sim/battle';

interface Inner { mx: number; mz: number; state: string; charged: boolean; engaged: boolean; T: { key: string; cls: string } }
const inner = (u: unknown) => u as Inner;
const army = (t: string, x: number, z: number): ArmySpec => ({ name: t, captain: '', units: [{ t, n: SIM.TYPES[t]!.label, x, z }] });

/** Fights one cavalry unit against one foot unit; reports how close the riders came to the field edge and when they first charged. */
function chase(seed: number, cav: string, foot: string, cavAt: [number, number], footAt: [number, number], seconds: number) {
  SIM.init({ seed, matchup: true, armies: [army(foot, ...footAt), army(cav, ...cavAt)] });
  SIM.setAI(0, true);
  SIM.setAI(1, true);
  SIM.start();
  const c = () => inner(SIM.S.units.find((u) => inner(u).T.key === cav));
  let minEdge = Infinity, firstCharge = -1, contact = -1;
  while (!SIM.S.over && SIM.S.t < seconds) {
    SIM.step(SIM.DT);
    const u = c();
    if (u.state !== 'ready') continue;
    minEdge = Math.min(minEdge, SIM.HALF - Math.max(Math.abs(u.mx), Math.abs(u.mz)));
    if (firstCharge < 0 && u.charged) firstCharge = SIM.S.t;
    if (contact < 0 && u.engaged) contact = SIM.S.t;
  }
  return { minEdge, firstCharge, contact };
}

const SEEDS = [1, 2, 3, 4];

describe('chased cavalry (#94)', () => {
  it('Citizen Horse chased by River Marines stays in open ground and charges, in the matchup arena', () => {
    for (const seed of SEEDS) {
      const r = chase(seed, 'rr_horse', 'rr_marine', [0, 60], [0, -60], 150);
      // before #94 the riders ended about 30 m from the edge, pinned in a corner
      expect(r.minEdge).toBeGreaterThan(CAV_EDGE);
      // and they first met the Marines at the halt in that corner, without a charge
      expect(r.firstCharge).toBeGreaterThan(0);
      expect(r.firstCharge).toBeLessThanOrEqual(r.contact + 0.5);
    }
  });

  it('Clan Riders started near a corner do not back into it', () => {
    for (const seed of SEEDS) {
      const r = chase(seed, 'hc_riders', 'rr_marine', [230, 230], [150, 150], 120);
      expect(r.minEdge).toBeGreaterThan(CAV_EDGE - 10);
      expect(r.firstCharge).toBeGreaterThan(0);
    }
  });
});
