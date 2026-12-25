// Where the camera goes in the film of a sea battle (#319): near enough to see the ships fight, and never so near that one
// of them is cut off by the edge of the window or lies under the strip below. Plain sums without 3D, so it is tested by
// itself. sea-show.ts moves the map's camera along it.
//
// The map's camera looks north and down: `dist` km from the point on the ground in the middle of the window, `tilt` radians
// from straight down.

/** Something that must be in the picture: east, north and up, km. */
export type Point = readonly [x: number, z: number, y: number];
export interface Shot { readonly x: number; readonly z: number; readonly dist: number }
export interface Lens {
  readonly w: number; readonly h: number; /** Height of the picture, radians. */ readonly fov: number;
  /** The camera leans less when it is far out. */ readonly tilt: (dist: number) => number;
}
/** Left, top, right and bottom of the part of the window that is free, px. */
export type Free = readonly [number, number, number, number];

/** The nearest view, but no nearer than `near`, with every point in the free part of the window, and as much room on one side as on the other. */
export function frame(points: readonly Point[], lens: Lens, free: Free, near: number, far: number): Shot {
  const F = lens.h / 2 / Math.tan(lens.fov / 2), up = lens.h / 2 - free[1], down = lens.h / 2 - free[3], left = free[0] - lens.w / 2, right = free[2] - lens.w / 2;
  const look = (dist: number): { fits: boolean; shot: Shot } => {
    const a = lens.tilt(dist), c = Math.cos(a), s = Math.sin(a);
    // For each point the middle of the picture may lie from here to there, first north and south, then east and west.
    let from = -Infinity, to = Infinity;
    for (const [, z, y] of points) { from = Math.max(from, z - (up * dist - y * (up * c + s * F)) / (c * F - up * s)); to = Math.min(to, z - (down * dist - y * (down * c + s * F)) / (c * F - down * s)); }
    // As far from the upper edge as from the lower one.
    for (let i = 0; i < 18 && from < to; i++) {
      const mid = (from + to) / 2; let top = -Infinity, low = Infinity;
      for (const [, z, y] of points) { const v = (F * (y * s + (z - mid) * c)) / (dist + (z - mid) * s - y * c); top = Math.max(top, v); low = Math.min(low, v); }
      if (up - top < low - down) from = mid; else to = mid;
    }
    const mz = (from + to) / 2;
    let west = -Infinity, east = Infinity;
    for (const [x, z, y] of points) { const deep = (dist + (z - mz) * s - y * c) / F; west = Math.max(west, x - right * deep); east = Math.min(east, x - left * deep); }
    return { fits: from <= to + 1e-6 && west <= east, shot: { x: (west + east) / 2, z: mz, dist } };
  };
  let lo = near, hi = Math.max(near, far);
  if (look(lo).fits) return look(lo).shot;
  for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (look(mid).fits) hi = mid; else lo = mid; }
  return look(hi).shot;
}

/** A shot at a moment, seconds. */
export interface Key { readonly t: number; readonly shot: Shot }
/** From shot to shot without a stop on the way: it sets out gently from the first and comes to rest at the last. */
export function fly(keys: readonly Key[], t: number): Shot {
  const last = keys.length - 1, first = keys[0]!;
  if (t <= first.t || !last) return first.shot;
  if (t >= keys[last]!.t) return keys[last]!.shot;
  let i = 0; while (t > keys[i + 1]!.t) i++;
  const a = keys[i]!, b = keys[i + 1]!, d = b.t - a.t, u = (t - a.t) / d;
  const along = (get: (s: Shot) => number): number => {
    const step = (k: number): number => (get(keys[k + 1]!.shot) - get(keys[k]!.shot)) / (keys[k + 1]!.t - keys[k]!.t);
    // Never faster than lets it keep between the two, so it does not swing past a shot and back.
    const slope = (k: number): number => { if (k <= 0 || k >= last) return 0; const p = step(k - 1), q = step(k); return p * q <= 0 ? 0 : (2 * p * q) / (p + q); };
    const p = get(a.shot), q = get(b.shot);
    return (2 * u ** 3 - 3 * u ** 2 + 1) * p + (u ** 3 - 2 * u ** 2 + u) * d * slope(i) + (3 * u ** 2 - 2 * u ** 3) * q + (u ** 3 - u ** 2) * d * slope(i + 1);
  };
  return { x: along(s => s.x), z: along(s => s.z), dist: Math.exp(along(s => Math.log(s.dist))) };
}
