// Gate: same seed and same orders must produce the identical battle.
// Multiplayer depends on this, so it blocks every merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runBattle, stateHash } from './harness.js';

test('same seed gives an identical battle', () => {
  const a = stateHash(runBattle(1234).S);
  const b = stateHash(runBattle(1234).S);
  assert.equal(a, b);
});

test('different seeds give different battles', () => {
  assert.notEqual(stateHash(runBattle(1).S), stateHash(runBattle(2).S));
});

test('no Math.random in the simulation outside the seed fallback', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  for (const f of readdirSync('src/sim')) {
    if (f === 'rng.js') continue;
    assert.ok(!readFileSync(`src/sim/${f}`, 'utf8').includes('Math.random'), `Math.random found in src/sim/${f}`);
  }
});
