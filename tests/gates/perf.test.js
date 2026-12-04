// Gate: the simulation must leave room for rendering on a phone.
// Budget: average sim step under 2 ms on the CI runner (a phone is roughly 3-4x slower,
// and a 30 Hz tick at 60 fps leaves about 16 ms per frame for everything).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBattle } from './harness.js';

const BUDGET_MS = 2;

test(`average sim step under ${BUDGET_MS} ms`, () => {
  runBattle(5); // warm up the JIT
  const { msPerStep } = runBattle(7);
  assert.ok(msPerStep < BUDGET_MS, `${msPerStep.toFixed(3)} ms per step`);
});
