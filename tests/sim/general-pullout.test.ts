// The general's guard hits and pulls out (issue #144). Before #144 the guard stayed in any melee it
// charged into until it was down to 6 of its 16 riders, so a general who charged the side of a
// warband locked with the Legion usually died there, and the side that lost its general first lost
// 19 of the 20 default AI battles (seeds 1 to 40, two army lists) where a general fell. Now it
// charges, pulls out after CAP_MELEE_MAX seconds unless the foe is wavering, and charges again.
import { describe, expect, it } from 'vitest';
import type { ArmySpec } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { CAP_MELEE_MAX, capPullOut } from '../../src/sim/battle';

interface Inner { mlabel: string; n: number; state: string; engaged: boolean; meleeT: number; order: { kind: string }; T: { cls: string } }
const inner = (u: unknown) => u as Inner;

const armies = (): [ArmySpec, ArmySpec] => [
  { name: 'A', captain: 'Legate Cassian', units: [
    { t: 'rr_legate', n: 'Legate Cassian', x: 0, z: -60 },
    { t: 'heavy', n: 'Legion I', x: 0, z: -20 }] },
  { name: 'B', captain: '', units: [{ t: 'hc_torc', n: 'Torcbearers', x: 0, z: 20 }] },
];

/** Legion against a warband, the Legate's guard on AI; reports the guard's fights and the general's fate. */
function fight(seed: number, seconds: number) {
  SIM.init({ seed, armies: armies() });
  SIM.setAI(0, true);
  SIM.setAI(1, true);
  SIM.start();
  const g = () => inner(SIM.S.units.find((u) => inner(u).T.cls === 'cap'));
  let longest = 0, holdT = 0, spells = 0, was = false, minN = 16;
  while (!SIM.S.over && SIM.S.t < seconds) {
    SIM.step(SIM.DT);
    const u = g();
    if (u.state !== 'ready') continue;
    if (u.engaged && !was) spells++;
    was = u.engaged;
    // against a wavering foe the guard stays in by design, so only count fights with a foe that holds
    const foe = inner(SIM.S.units.find((o) => inner(o).T.cls === 'inf' && o.side === 1));
    holdT = u.engaged && foe.state === 'ready' && foe.mlabel !== 'Wavering' ? holdT + SIM.DT : 0;
    longest = Math.max(longest, holdT);
    minN = Math.min(minN, u.n);
  }
  return { longest, spells, minN, capDead: (SIM.S as unknown as { capDead: boolean[] }).capDead[0] };
}

describe("general's guard pulls out (#144)", () => {
  it('capPullOut: out of a holding fight after the charge, in against a wavering foe', () => {
    expect(capPullOut(CAP_MELEE_MAX - 0.5, false, true, 30, 100)).toBe(false);
    expect(capPullOut(CAP_MELEE_MAX, false, true, 30, 100)).toBe(true);
    expect(capPullOut(CAP_MELEE_MAX + 10, false, false, 30, 100)).toBe(false);
    // it rides missile troops down instead of letting them shoot it as it rides away
    expect(capPullOut(CAP_MELEE_MAX + 10, false, true, 30, 40, true)).toBe(false);
    // riders: only out of a fight with riders who outweigh the guard by more than 5 to 4
    expect(capPullOut(CAP_MELEE_MAX, true, true, 30, 70)).toBe(true);
    expect(capPullOut(CAP_MELEE_MAX, true, true, 30, 30)).toBe(false);
  });

  it('charges the Torcbearers locked with the Legion, pulls out and charges again, and the general lives', () => {
    let recharged = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = fight(seed, 150);
      expect(r.spells).toBeGreaterThanOrEqual(1);
      if (r.spells >= 2) recharged++;
      // a few seconds of grace on top of the limit: the AI thinks once a second and the ride-out takes a moment
      expect(r.longest).toBeLessThan(CAP_MELEE_MAX + 3);
      expect(r.capDead).toBe(false);
    }
    // where the Torcbearers do not break under the first charge, the guard comes back for another
    expect(recharged).toBeGreaterThanOrEqual(3);
  });
});
