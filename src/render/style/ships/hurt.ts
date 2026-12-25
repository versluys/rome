// What a sea fight does to a ship (#319): torn cloth, holes, scorched wood, broken spars. Owned by the Art
// agent. Everything is cut and colored in the shapes themselves, so a damaged ship needs no picture, no
// material and no shader of its own: the graphics card learns nothing new in the middle of a battle.
import { Geo, add, clamp, mix, mul, norm, smooth, sub, surface, TAU } from '../hero/geom';
import type { V3 } from '../hero/geom';

/** A number from 0 to 1 that is always the same for the same i: damage may not differ from one load to the next. */
export const dice = (i: number): number => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
/** Which of `n` things are lost, `share` of them, spread out. */
export const lost = (i: number, share: number, seed = 0): boolean => dice(i * 3.7 + seed * 11.3 + 0.5) < share;

// ---------- cloth ----------
/** Cloth is left where this is over 0, for a point of the sail (u and v run 0 to 1). */
export type Keep = (u: number, v: number) => number;
/** A ragged hole. */
export const hole = (u0: number, v0: number, ru: number, rv: number, seed: number): Keep => (u, v) => { const x = (u - u0) / ru, y = (v - v0) / rv, a = Math.atan2(y, x); return Math.hypot(x, y) - 1 - 0.20 * Math.sin(a * 3 + seed) - 0.14 * Math.sin(a * 5 + seed * 2.3); };
/** A rip that starts at one edge, wide there, and runs to a point. `along(u, v)` is 0 at the edge and 1 at the point, `across` the distance from its middle line. */
export const rip = (across: Keep, along: Keep, wide: number): Keep => (u, v) => Math.abs(across(u, v)) / wide - (1 - along(u, v));
/** An edge torn to rags: cloth is left while `depth` is under `at`, more or less. */
export const rags = (depth: Keep, across: Keep, at: number, jag: number, n: number, seed = 0): Keep => (u, v) => { const x = across(u, v) * n + seed, saw = Math.abs((x - Math.floor(x)) * 2 - 1), i = Math.floor(x); return (at + jag * (saw * 1.3 - 0.65 + (dice(i) - 0.5) * 0.7) - depth(u, v)) * 4; };
export const all = (...ks: Keep[]): Keep => (u, v) => Math.min(...ks.map(k => k(u, v)));

/** Cloth with holes: a grid of f, cut along the line where `keep` is 0, and dark along the cut. `spars` are the edges it hangs on: 0 is v = 0, 1 is u = 1, 2 is v = 1, 3 is u = 0. */
export function torn(g: Geo, nu: number, nv: number, f: (u: number, v: number) => V3, uv: (p: V3) => [number, number], col: (u: number, v: number) => V3, keep: Keep, spars: readonly number[]): void {
  const t = new Geo(), k: number[] = [];
  surface(t, nu, nv, f, { inside: false, uvFn: (u, v, p) => { k.push(keep(u, v)); return uv(p); }, col });
  const at = new Map<string, number>(), put = (i: number, j: number, s: number): number => { // a corner of the grid, or a point of the cut between two of them
    const key = i === j ? `${i}` : i < j ? `${i}-${j}` : `${j}-${i}`, had = at.get(key); if (had !== undefined) return had;
    const n = g.verts, dark = i === j ? 0.80 + 0.20 * smooth(0, 0.7, k[i]!) : 0.50;
    for (const [to, from, w] of [[g.pos, t.pos, 3], [g.nrm, t.nrm, 3], [g.uv, t.uv, 2]] as const) for (let q = 0; q < w; q++) to.push(mix(from[i * w + q]!, from[j * w + q]!, s));
    for (let q = 0; q < 3; q++) g.col.push(mix(t.col[i * 3 + q]!, t.col[j * 3 + q]!, s) * dark);
    at.set(key, n); return n;
  };
  const first = g.verts, from = g.idx.length;
  for (let o = 0; o < t.idx.length; o += 3) {
    const tri = [t.idx[o]!, t.idx[o + 1]!, t.idx[o + 2]!], out: number[] = [];
    tri.forEach((a, q) => { const b = tri[(q + 1) % 3]!, ka = k[a]!, kb = k[b]!; if (ka > 0) out.push(put(a, a, 0)); if (ka > 0 !== kb > 0) out.push(put(Math.min(a, b), Math.max(a, b), a < b ? ka / (ka - kb) : kb / (kb - ka))); });
    for (let q = 2; q < out.length; q++) g.idx.push(out[0]!, out[q - 1]!, out[q]!);
  }
  // a scrap that hangs on nothing falls: only the pieces that reach a spar stay
  const up = Array.from({ length: g.verts - first }, (_x, i) => i), root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; }, held = new Set<number>();
  for (let o = from; o < g.idx.length; o += 3) for (const q of [1, 2]) up[root(g.idx[o + q]! - first)] = root(g.idx[o]! - first);
  for (const [key, n] of at) { const i = Number(key); if (Number.isNaN(i)) continue; const x = i % (nu + 1), y = Math.floor(i / (nu + 1)); if (spars.some(s => (s === 0 ? y === 0 : s === 1 ? x === nu : s === 2 ? y === nv : x === 0))) held.add(root(n - first)); }
  const kept: number[] = []; for (let o = from; o < g.idx.length; o += 3) if (held.has(root(g.idx[o]! - first))) kept.push(g.idx[o]!, g.idx[o + 1]!, g.idx[o + 2]!);
  g.idx.length = from; for (const i of kept) g.idx.push(i);
}

// ---------- wood ----------
/** A flat, ragged patch: dark in the middle and `rim` at its edge. `f(a, r)` gives its points, a round it from 0 to 1 and r from the middle, and `n` the way it faces. */
export function patch(g: Geo, f: (x: number, y: number) => V3, n: V3, sides: number, seed: number, middle: V3, rim: V3): void {
  const base = g.verts, put = (p: V3, c: V3): void => { g.pos.push(...p); g.nrm.push(...n); g.uv.push(0, 0); g.col.push(...c); };
  put(f(0, 0), middle);
  for (let i = 0; i < sides; i++) { const a = (i / sides) * TAU, r = (i % 2 ? 0.66 : 1) * (0.82 + 0.36 * dice(i + seed)); put(f(Math.cos(a) * r, Math.sin(a) * r), rim); }
  const P = (i: number): V3 => [g.pos[i * 3]!, g.pos[i * 3 + 1]!, g.pos[i * 3 + 2]!], a = sub(P(base + 1), P(base)), b = sub(P(base + 2), P(base));
  const face = a[0] * (b[1] * n[2] - b[2] * n[1]) + a[1] * (b[2] * n[0] - b[0] * n[2]) + a[2] * (b[0] * n[1] - b[1] * n[0]); // which way round the engine sees it from n
  for (let i = 0; i < sides; i++) { const p = base + 1 + i, q = base + 1 + (i + 1) % sides; if (face > 0) g.idx.push(base, q, p); else g.idx.push(base, p, q); }
}
export const CHAR: V3 = [0.055, 0.042, 0.035];
/** Darken what is painted already round some places: scorched or wet wood. `k` is how dark, 0 to 1. */
export function burn(g: Geo, marks: readonly (readonly [x: number, y: number, z: number, r: number, k: number])[]): void {
  for (let i = 0; i < g.verts; i++) {
    let left = 1; const x = g.pos[i * 3]!, y = g.pos[i * 3 + 1]!, z = g.pos[i * 3 + 2]!;
    for (const [mx, my, mz, r, k] of marks) { const d = Math.hypot(x - mx, y - my, z - mz) / r + 0.10 * Math.sin(x * 5.1 + z * 3.3); left *= 1 - k * (1 - smooth(0.45, 1.05, d)); }
    if (left < 1) { const c = left, w = 0.10 * (1 - left); g.col[i * 3] = clamp(g.col[i * 3]! * c + w * 0.55); g.col[i * 3 + 1] = clamp(g.col[i * 3 + 1]! * c + w * 0.45); g.col[i * 3 + 2] = clamp(g.col[i * 3 + 2]! * c + w * 0.40); }
  }
}
/** The splinters at the end of a broken spar, by the tool that draws a spike. */
export function splinters(put: (a: V3, b: V3, r: number) => void, end: V3, dir: V3, r: number, n: number): void {
  const d = norm(dir), side = norm(Math.abs(d[1]) > 0.7 ? [1, 0, 0.3] : [0, 1, 0.2]);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, o: V3 = add(end, [Math.cos(a) * r * 0.5 * (1 - Math.abs(d[0])), Math.sin(a) * r * 0.5 * (1 - Math.abs(d[1])), Math.sin(a) * r * 0.5 * (1 - Math.abs(d[2]))]); put(sub(o, mul(d, r)), add(o, add(mul(d, r * (2.2 + 3.4 * dice(i + r * 10))), mul(side, r * (dice(i + 7) - 0.5) * 2))), r * 0.62); }
}
