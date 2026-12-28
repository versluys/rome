// Archers who shoot steeply down hit whom they shoot at (HIGH_SHOT). Before, their arrows were looked at beside the bow and could hit nobody.
import { expect, it } from 'vitest';
import type { ArmySpec, Ground } from '../../src/shared/battle';
import { SIM } from '../../src/sim';

/** A shelf `high` metres up that ends in a cliff at z = -40, and level ground below it. Its ends slope down gently, so that it is part of the field. */
const shelf = (high: number): Ground => { const n = 129, height: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height.push(Math.round(100 * high * Math.max(0, Math.min(1, (-30 - (320 - j * 5)) / 10)) * Math.max(0, Math.min(1, (200 - Math.abs(i * 5 - 320)) / 80)))); return { n, cell: 5, height }; };
const line = (t: string, z: number): ArmySpec => ({ name: t, captain: '', stand: true, units: [-60, 0, 60].map(x => ({ t, n: `${t} ${x}`, x, z })) });
/** Men that three units of archers near the rim kill in 40 s, of three warbands that stand 50 m from them and do nothing. */
function killed(high: number): number {
  let sum = 0;
  for (const seed of [1, 2]) {
    SIM.init({ seed, ground: shelf(high), armies: [line('archer', -53), line('warband', -3)] }); SIM.setAI(0, false); SIM.setAI(1, false);
    const of = (k: number) => SIM.S.units.filter(u => u.side === k), bows = of(0), foe = of(1); SIM.start(); while (SIM.S.t < 40) SIM.step();
    for (const u of bows) expect(Math.abs(u.mz + 53)).toBeLessThan(5); sum += foe.reduce((n, u) => n + u.killed, 0);
  }
  return sum;
}
it('arrows shot down from a height hit as well as on the level', () => {
  const [level, above] = [killed(0), killed(8)]; console.log(`warriors killed at 50 m in twice 40 s: ${level} from the level, ${above} from 8 m above`);
  expect(level).toBeGreaterThan(0); expect(above).toBeGreaterThan(5); expect(above).toBeGreaterThan(level * 0.7); // it was 0 from above
});
