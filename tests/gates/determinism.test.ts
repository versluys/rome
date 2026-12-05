// Gate: same seed and same orders must produce the identical battle, on any JS engine.
// Multiplayer depends on this, so it blocks every merge.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SIM, runBattle } from './harness';

const TICKS = 120 * 30; // two minutes of battle

describe('determinism gate', () => {
  it('same seed gives an identical battle', () => {
    expect(runBattle(1234).hash).toBe(runBattle(1234).hash);
  });

  it('different seeds give different battles', () => {
    expect(runBattle(1).hash).not.toBe(runBattle(2).hash);
  });

  it('a live battle with player orders and its replayed order log end identically', () => {
    SIM.init({ seed: 7 });
    SIM.start();
    for (let t = 0; t < TICKS; t++) {
      const mine = SIM.S.units.filter((u) => u.side === 0 && SIM.active(u));
      if (t === 90) SIM.orderMove(mine.slice(1, 4), -20, -60, false);
      if (t === 300) SIM.setRun(mine.slice(0, 2), true);
      if (t === 600) SIM.setAI(0, true);
      SIM.step(SIM.DT);
    }
    const liveHash = SIM.hash();
    const log = [...SIM.S.orderLog];
    expect(log.length).toBeGreaterThanOrEqual(4);
    SIM.replay({ seed: 7 }, log, SIM.S.tick);
    expect(SIM.hash()).toBe(liveHash);
  });

  it('sim source avoids calls that differ between engines', () => {
    const dir = join(__dirname, '../../src/sim');
    const banned = /Math\.random|Date\.now|performance\.now|Math\.(sin|cos|tan|atan2?|exp|log|pow|hypot)\b|\*\* ?\d/;
    for (const file of readdirSync(dir)) {
      const src = readFileSync(join(dir, file), 'utf8');
      expect(banned.test(src), `${file} uses a banned call`).toBe(false);
    }
  });
});
