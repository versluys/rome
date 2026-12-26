import { describe, expect, it } from 'vitest';
import { ARMIES } from '../../src/data/units';
import { SIM } from '../../src/sim';

// The width of the field (`BattleConfig.half`, #369). Three armies side by side need more than 640 m.
const run = (half?: number): { hash: string; log: typeof SIM.S.orderLog; far: number } => {
  SIM.init({ seed: 11, armies: ARMIES, ...(half && { half }) }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
  let far = 0; for (let i = 0; i < 1500 && !SIM.S.over; i++) SIM.step();
  for (const u of SIM.S.units) far = Math.max(far, Math.abs(u.mx), Math.abs(u.mz));
  return { hash: SIM.hash(), log: [...SIM.S.orderLog], far };
};

describe('a field of another width (#369)', () => {
  it('is 640 m across when nobody asks, also after a wider battle', () => {
    const plain = run().hash; expect(SIM.HALF).toBe(320);
    run(540); expect(SIM.HALF).toBe(540);
    expect(run().hash).toBe(plain); expect(SIM.HALF).toBe(320); expect(run(320).hash).toBe(plain);
  });
  it('lets a unit walk where the smaller field ended, and a replay of it ends the same', () => {
    SIM.init({ seed: 3, armies: ARMIES, half: 540 }); SIM.start();
    const u = SIM.S.units.find(x => x.side === 0 && x.T.mounted && x.T.cls === 'cav')!; SIM.orderMove([u], 470, -110, true);
    for (let i = 0; i < 2400; i++) SIM.step();
    expect(u.mx).toBeGreaterThan(400);
    const end = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.replay({ seed: 3, armies: ARMIES, half: 540 }, log, ticks); expect(SIM.hash()).toBe(end);
  });
});
