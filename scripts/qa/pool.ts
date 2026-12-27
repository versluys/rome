// Work for several processes at once: whoever is done takes the next piece, so that no core waits for the slowest.
export async function pool<T>(pieces: number, atOnce: number, run: (piece: number) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(pieces, atOnce) }, async () => { while (next < pieces) { const i = next++; out[i] = await run(i); } }));
  return out;
}
/** Pieces for each worker. More even it out better, and each costs a second to start. */
export const PIECES = 5;
