// Where ships of the map that lie close to each other are drawn (#319). A ship is drawn far larger than its hex, so two in one
// harbor have to lie apart to be seen, and none of them may lie on dry land for it. Plain sums, tested by themselves.
import type { Pt } from './route';

/**
 * Points of a ship, along it and north of it as shares of its half length, with what it costs when that point lies on land: the
 * middle most of all. North of it, because its side and its sail stand up in front of what is behind it.
 */
const HULL = [[0, 0, 10], [-0.45, 0, 5], [0.45, 0, 5], [-0.95, 0, 3], [0.95, 0, 3], [0, 0.4, 1.5], [-0.8, 0.35, 1.2], [0.8, 0.35, 1.2]] as const;
/** Ways to lie in a line, radians from east toward north, with what each costs: side by side across the window is the easiest to read. */
const LINES = [[0, 0], [0.45, 0.25], [-0.45, 0.25], [Math.PI / 2, 0.45], [0.95, 0.4], [-0.95, 0.4]] as const;
/** How far the whole line may move from where the ships really are, in rooms. */
const RINGS = [0, 0.35, 0.7, 1.05, 1.4, 1.9, 2.4] as const;

export interface Ship { readonly at: Pt; /** Radians from north toward east. */ readonly facing: number }
/**
 * A place for every ship: at least `room` km from the next one from east to west (less from north to south, where a ship is only
 * as deep as it is wide), as near as can be to where it is, with its hull, `half` km to each end, on the water.
 */
export function berths(ships: readonly Ship[], room: number, half: number, wet: (x: number, z: number) => boolean): Pt[] {
  const n = ships.length, mx = ships.reduce((s, p) => s + p.at[0], 0) / n, mz = ships.reduce((s, p) => s + p.at[1], 0) / n;
  let best: Pt[] = ships.map(s => [...s.at]), least = Infinity;
  for (const [turn, odd] of LINES) {
    const c = Math.cos(turn), s = Math.sin(turn), gap = room * (1 - 0.35 * Math.abs(s)), along = (p: Pt): number => (p[0] - mx) * c + (p[1] - mz) * s;
    // In the order in which they lie, pushed apart where they are too close, with the middle where it was.
    const order = ships.map((_, i) => i).sort((a, b) => along(ships[a]!.at) - along(ships[b]!.at) || a - b), t: number[] = [];
    order.forEach((i, k) => { const at = along(ships[i]!.at); t.push(k ? Math.max(at, t[k - 1]! + gap) : at); });
    const mid = t.reduce((a, b) => a + b, 0) / n, line: Pt[] = [];
    order.forEach((i, k) => { line[i] = [mx + (t[k]! - mid) * c, mz + (t[k]! - mid) * s]; });
    for (const r of RINGS) for (let k = 0; k < (r ? 12 : 1); k++) {
      const dx = r * room * Math.cos((k * Math.PI) / 6), dz = r * room * Math.sin((k * Math.PI) / 6);
      let cost = odd + r * 0.6;
      for (let i = 0; i < n && cost < least; i++) for (const [u, v, w] of HULL) { const f = ships[i]!.facing; if (!wet(line[i]![0] + dx + Math.sin(f) * u * half, line[i]![1] + dz + (Math.cos(f) * u + v) * half)) cost += w; }
      if (cost < least - 1e-9) { least = cost; best = line.map(([x, z]): Pt => [x + dx, z + dz]); }
    }
  }
  return best;
}
