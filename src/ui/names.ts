// Two units of one name in an army (#397): armies that have joined may both bring a "Legion I".
/** Names as they are shown side by side, so that no two are the same: "Legion I", "Legion I (2)". The battle calls the units the same (src/campaign/battles.ts). */
export function apart(names: readonly string[]): string[] {
  const times = new Map<string, number>();
  return names.map(n => { const k = (times.get(n) ?? 0) + 1; times.set(n, k); return k > 1 ? `${n} (${k})` : n; });
}
