// Polygon triangulation for the lake layer: ear clipping, with holes (islands) joined to the outer
// ring by bridge edges first (Eberly, "Triangulation by Ear Clipping", 2002). Babylon's own polygon
// builder needs the earcut package, which this project does not ship; lakes are a few thousand
// points, triangulated once at load, so the simple O(n^2) method is plenty.

export type Pt = [number, number];

/** Twice the signed area: positive when the ring runs counter-clockwise (x east, y north). */
export function signedArea2(ring: Pt[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j]![0] - ring[i]![0]) * (ring[j]![1] + ring[i]![1]);
  return a;
}

const cross = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

function inTriangle(p: Pt, a: Pt, b: Pt, c: Pt): boolean {
  return cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
}

/** Drop the closing point and repeated points. */
function clean(ring: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of ring) { const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p); }
  while (out.length > 1 && out[0]![0] === out[out.length - 1]![0] && out[0]![1] === out[out.length - 1]![1]) out.pop();
  return out;
}

/** Join one hole (clockwise) into the outer ring (counter-clockwise) through a mutually visible pair. */
function bridge(outer: Pt[], hole: Pt[]): Pt[] {
  let mi = 0;
  for (let i = 1; i < hole.length; i++) if (hole[i]![0] > hole[mi]![0]) mi = i;
  const M = hole[mi]!;
  // Ray from M toward +x: the nearest outer edge it hits.
  let best = Infinity, bi = -1, ix = 0;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    if ((a[1] > M[1]) === (b[1] > M[1])) continue;
    const x = a[0] + ((M[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
    if (x >= M[0] && x - M[0] < best) { best = x - M[0]; bi = i; ix = x; }
  }
  if (bi < 0) return outer; // hole outside the ring: ignore it
  const a = outer[bi]!, b = outer[(bi + 1) % outer.length]!;
  let pi = a[0] > b[0] ? bi : (bi + 1) % outer.length;
  const P = outer[pi]!, I: Pt = [ix, M[1]];
  // A reflex vertex inside triangle M, I, P would block the view: take the one with the smallest angle.
  let bestAng = Infinity;
  for (let i = 0; i < outer.length; i++) {
    const v = outer[i]!;
    if (i === pi) continue;
    const prev = outer[(i - 1 + outer.length) % outer.length]!, next = outer[(i + 1) % outer.length]!;
    if (cross(prev, v, next) > 0) continue; // convex
    const tri = M[1] < P[1] ? inTriangle(v, M, I, P) : inTriangle(v, M, P, I);
    if (!tri || v[0] < M[0]) continue;
    const ang = Math.abs(Math.atan2(v[1] - M[1], v[0] - M[0]));
    if (ang < bestAng) { bestAng = ang; pi = i; }
  }
  const out = outer.slice(0, pi + 1);
  for (let k = 0; k <= hole.length; k++) out.push(hole[(mi + k) % hole.length]!);
  out.push(outer[pi]!);
  for (let i = pi + 1; i < outer.length; i++) out.push(outer[i]!);
  return out;
}

/**
 * Triangulate a polygon given as rings (outer first, then holes; any winding, closed or not).
 * Holes smaller than `minHoleArea` are dropped: the historic shorelines come from a 250 m raster and
 * carry many one-cell islands that touch each other, which this simple bridging cannot join safely.
 * Returns the points used and triangle indices into them, counter-clockwise seen from above.
 */
export function triangulate(rings: Pt[][], minHoleArea = 0): { points: Pt[]; indices: number[] } {
  let outer = clean(rings[0] ?? []);
  if (outer.length < 3) return { points: [], indices: [] };
  if (signedArea2(outer) < 0) outer.reverse();
  const holes = rings.slice(1).map(clean).filter(h => h.length >= 3 && Math.abs(signedArea2(h)) / 2 >= minHoleArea).map(h => (signedArea2(h) > 0 ? h.reverse() : h));
  holes.sort((h1, h2) => Math.max(...h2.map(p => p[0])) - Math.max(...h1.map(p => p[0])));
  for (const h of holes) outer = bridge(outer, h);

  const points = outer, n = points.length, indices: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(i);
  let miss = 0;
  let i = 0;
  while (idx.length > 3) {
    const m = idx.length;
    const ia = idx[(i - 1 + m) % m]!, ib = idx[i % m]!, ic = idx[(i + 1) % m]!;
    const a = points[ia]!, b = points[ib]!, c = points[ic]!;
    let ear = cross(a, b, c) > 0;
    if (ear) {
      for (let k = 0; k < m && ear; k++) {
        const v = idx[k]!;
        if (v === ia || v === ib || v === ic) continue;
        const p = points[v]!;
        if ((p[0] === a[0] && p[1] === a[1]) || (p[0] === b[0] && p[1] === b[1]) || (p[0] === c[0] && p[1] === c[1])) continue;
        if (inTriangle(p, a, b, c)) ear = false;
      }
    }
    // After a full lap without an ear the rest is degenerate: clip anyway so the loop ends.
    if (ear || miss > m) {
      if (cross(a, b, c) > 0) indices.push(ia, ib, ic);
      idx.splice(i % m, 1);
      i = Math.max(0, (i % m) - 1);
      miss = 0;
    } else { i = (i + 1) % m; miss++; }
  }
  if (idx.length === 3 && cross(points[idx[0]!]!, points[idx[1]!]!, points[idx[2]!]!) > 0) indices.push(idx[0]!, idx[1]!, idx[2]!);
  return { points, indices };
}

/** Even-odd point in polygon over all rings. */
export function inRings(x: number, y: number, rings: Pt[][]): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!, b = ring[j]!;
      if ((a[1] > y) !== (b[1] > y) && x < a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) inside = !inside;
    }
  }
  return inside;
}

/** Where a line from west to east at this y crosses the rings, in order. A point on it is inside when an odd number of them lies east of it: the same answer as `inRings`, for a whole row at once. */
export function crossings(y: number, rings: Pt[][]): number[] {
  const out: number[] = [];
  for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > y) !== (b[1] > y)) out.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
  }
  return out.sort((p, q) => p - q);
}
