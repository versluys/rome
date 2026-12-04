// Gate: an AI-vs-AI battle starts, fights, and ends with a winner inside 15 minutes of game time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBattle } from './harness.js';

for (const seed of [11, 22, 33]) {
  test(`battle with seed ${seed} reaches a result`, () => {
    const { S } = runBattle(seed);
    assert.ok(S.over, `battle still running at ${S.t.toFixed(0)} s`);
    const losses = S.soldiers.filter(s => !s.alive).length;
    assert.ok(losses > 0, 'nobody died, so the armies never fought');
  });
}
