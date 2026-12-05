// Shared helpers for the merge-gate tests and QA scripts. Owned by the Lead so no worker agent can loosen a gate.
import { SIM } from '../../src/sim';

export { SIM };

/** Runs a full AI-vs-AI battle from a seed and returns the final state plus timing. */
export function runBattle(seed: number, maxSeconds = 900) {
  SIM.init({ seed });
  SIM.setAI(0, true);
  SIM.setAI(1, true);
  SIM.start();
  let steps = 0;
  const t0 = performance.now();
  while (!SIM.S.over && SIM.S.t < maxSeconds) { SIM.step(SIM.DT); steps++; }
  return { S: SIM.S, hash: SIM.hash(), steps, msPerStep: (performance.now() - t0) / steps };
}
