// Shared helpers for the merge-gate tests. Owned by the Lead so no worker agent can loosen a gate.
import { createHash } from 'node:crypto';
import { SIM } from '../../src/shared/sim-api.js';

// Runs a full AI-vs-AI battle from a seed. Returns the final state and timing.
export function runBattle(seed, maxSeconds = 900) {
  const S = SIM.init({ seed });
  S.aiSides = [true, true];
  S.started = true;
  let steps = 0;
  const t0 = performance.now();
  while (!SIM.S.over && SIM.S.t < maxSeconds) { SIM.step(SIM.DT); steps++; }
  return { S: SIM.S, steps, msPerStep: (performance.now() - t0) / steps };
}

// Fingerprint of the battle state. Any difference in any soldier changes it.
export function stateHash(S) {
  const h = createHash('sha256');
  const f = new Float64Array(1);
  const put = v => { f[0] = v; h.update(new Uint8Array(f.buffer)); };
  put(S.t); put(S.winner);
  for (const u of S.units) { h.update(u.state + '|'); put(u.n); }
  for (const s of S.soldiers) { put(s.x); put(s.z); h.update(s.alive ? '1' : '0'); }
  return h.digest('hex');
}

export { SIM };
