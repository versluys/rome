// Seeded pseudo-random generator (mulberry32). Same seed, same sequence, on every machine.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Only used when no seed is given. Never call Math.random anywhere else in src/sim/.
export function randomSeed() {
  return (Math.random() * 4294967296) >>> 0;
}
