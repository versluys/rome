// The campaign's own random numbers. The state of the generator is one whole number kept in the campaign
// state, so a loaded save rolls on where it stopped. Mulberry32, whole-number math only, like src/sim/rng.ts.

/** The next number, 0 to 4294967295, and the state to keep. */
export function roll(rng: number): { value: number; rng: number } {
  const next = (rng + 0x6d2b79f5) >>> 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: (t ^ (t >>> 14)) >>> 0, rng: next };
}
