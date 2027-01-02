// The shock of a charge on foot (#326): it hits hard once on contact and is spent, and a braced front, iron and a slope take from it.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { footShock, highCharge, MELEE_PACE, SHOCK_ARMOR, SHOCK_MAX } from '../../src/sim/battle';

const T = SIM.TYPES, SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const shock = (chg: number, armor: number, dotU = 1, form = 'line', guard = false) => footShock(chg, armor, dotU, form, guard);

describe('how hard a charge on foot hits', () => {
  it('follows the charge of the unit, up to a limit', () => {
    const at = (k: string) => shock(T[k]!.chg, T.rr_marine!.arm);
    expect(at('warband')).toBeGreaterThan(3); expect(at('warband')).toBeGreaterThan(at('al_quarry')); expect(at('al_quarry')).toBeGreaterThan(1);
    expect(at('heavy'), 'a charge of 5 walks into contact as before').toBeLessThan(MELEE_PACE);
    expect(shock(40, 0)).toBe(SHOCK_MAX);
  });
  it('is less against armor and nothing against the heaviest', () => {
    expect(shock(10, 2)).toBeGreaterThan(shock(10, 6)); expect(shock(10, 6)).toBeGreaterThan(shock(10, 9));
    expect(shock(10, SHOCK_ARMOR)).toBe(0); expect(shock(10, T.al_sealed!.arm)).toBe(0);
  });
  it('is blunted by a guarded front and more by a shield wall, but not from behind', () => {
    expect(shock(10, 6, 1, 'line', true)).toBeLessThan(shock(10, 6)); expect(shock(10, 6, 1, 'wall')).toBeLessThan(shock(10, 6, 1, 'line', true));
    expect(shock(10, 6, -1, 'wall')).toBe(shock(10, 6)); expect(shock(10, 6, 0, 'line', true)).toBe(shock(10, 6));
  });
  it('is lost up a steep slope and stronger down a gentle one', () => {
    expect(shock(10 * highCharge(-0.18), 6)).toBeLessThan(MELEE_PACE);
    expect(shock(9 * highCharge(0.1), 2)).toBeGreaterThan(shock(9, 2));
  });
});

/** Men of `foe` killed by attacker `t` in each 5 s after contact, on average. The foe stands and waits, `set` braces him. */
function killed(t: string, foe: string, set: () => void = () => {}): [number, number] {
  let first = 0, second = 0;
  for (const seed of SEEDS) {
    const a: ArmySlot[] = [{ t, n: 'A', x: 0, z: -30 }], b: ArmySlot[] = [{ t: foe, n: 'B', x: 0, z: 10 }];
    SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: b }] });
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
    const A = SIM.S.units[0] as Unit & { engaged: boolean }, B = SIM.S.units[1]!;
    set();
    SIM.orderAttack([A], B);
    while (!A.engaged && SIM.S.t < 60) SIM.step();
    expect(A.engaged).toBe(true);
    const t0 = SIM.S.t;
    while (SIM.S.t < t0 + 5) SIM.step();
    const n = B.killed; first += n;
    while (SIM.S.t < t0 + 10) SIM.step();
    second += B.killed - n;
  }
  return [first / SEEDS.length, second / SEEDS.length];
}

describe('a charge on foot in the battle', () => {
  it('kills on contact and then fades', () => {
    const [first, second] = killed('warband', 'heavy'), legion = killed('heavy', 'heavy');
    console.log(`men killed in the first and second 5 s: Warband ${first}, ${second}; Heavy Infantry ${legion.join(', ')}`);
    expect(first).toBeGreaterThan(5); // it was about 2 before #326
    expect(second).toBeLessThan(first / 2);
    expect(first).toBeGreaterThan(legion[0] * 2);
  });
  it('does less to men on guard and little to the points of a phalanx', () => {
    const open = killed('warband', 'heavy')[0], guard = killed('warband', 'heavy', () => SIM.setGuard([SIM.S.units[1]!], true))[0];
    const loose = killed('warband', 'cl_ward')[0], points = killed('warband', 'cl_ward', () => SIM.setSpecial([SIM.S.units[1]!], true))[0];
    console.log(`killed in 5 s: Heavy Infantry ${open}, on guard ${guard}; Ward Shields ${loose}, as a phalanx ${points}`);
    expect(guard).toBeLessThan(open); expect(points).toBeLessThan(loose / 2);
  });
});
