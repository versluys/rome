// Gate: an AI-vs-AI battle starts, fights, and ends with a result inside 15 minutes of game time.
import { expect, it } from 'vitest';
import { runBattle } from './harness';

for (const seed of [11, 22, 33]) {
  it(`battle with seed ${seed} reaches a result`, () => {
    const { S } = runBattle(seed);
    expect(S.over, `battle still running at ${S.t.toFixed(0)} s`).toBe(true);
    expect(S.soldiers.filter((s) => !s.alive).length, 'nobody died, so the armies never fought').toBeGreaterThan(0);
  });
}
