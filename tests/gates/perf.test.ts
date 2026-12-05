// Gate: the simulation must leave room for rendering on a phone.
// Budget: average sim step under 2 ms on the CI runner. A phone is roughly 3 to 4 times slower,
// and a 30 Hz tick at 60 fps leaves about 16 ms per frame for everything.
import { expect, it } from 'vitest';
import { runBattle } from './harness';

const BUDGET_MS = 2;

it(`average sim step under ${BUDGET_MS} ms`, () => {
  runBattle(5); // warm up the JIT
  const { msPerStep } = runBattle(7);
  console.log(`sim step: ${msPerStep.toFixed(3)} ms`);
  expect(msPerStep, `${msPerStep.toFixed(3)} ms per step`).toBeLessThan(BUDGET_MS);
});
