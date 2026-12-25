// The shape of the real ground as it is drawn (#229). No drawing in here.
//
// The battle square is the sim's ground: SIM.H at every point of a grid 2.5 m apart. Around it lies the rest of the
// field, shrunk by the same factor, in a coarser grid that meets the square's edge point for point. Past the field's own
// edge the land goes on as its mirror image, which has no seam, until the haze hides it.
//
// `at` gives the height of the drawn triangle under (x, z), not of the sim's surface, so that feet, shadows and rings
// lie on what is seen. The two differ by a few centimetres where units can go. Where they cannot, crags are added.
import type { BattlefieldRecord, FieldCover } from '../../shared/hexmap';
import { coverAt, heightAt, noise, type FieldGround } from '../field/ground';

export type HeightFn = (x: number, z: number) => number;
type Box = BattlefieldRecord['box'];

/** From the battle to the field: metres east and north of the field's middle. `k` real metres to one of the battle's. */
export interface Placing { readonly k: number; readonly s: number; readonly c: number; readonly x: number; readonly y: number }
export function placing(box: Box, half: number): Placing { const a = (box.facing * Math.PI) / 180; return { k: box.sizeM / (2 * half), s: Math.sin(a), c: Math.cos(a), x: box.x, y: box.y }; }
export const toField = (p: Placing, x: number, z: number): [number, number] => [p.x + p.k * (x * p.c + z * p.s), p.y + p.k * (z * p.c - x * p.s)];
export const fromField = (p: Placing, e: number, o: number): [number, number] => { const a = (e - p.x) / p.k, b = (o - p.y) / p.k; return [a * p.c - b * p.s, a * p.s + b * p.c]; };
/** A place past the field's edge, folded back into it. */
export function fold(v: number, half: number): number { const w = 4 * half, t = (((v + half) % w) + w) % w; return (t > w / 2 ? w - t : t) - half; }

/** The field's land and cover anywhere in the battle's own metres. */
export interface Around { readonly place: Placing; readonly H: HeightFn; cover(x: number, z: number): FieldCover }
export function around(g: FieldGround, covers: readonly FieldCover[], box: Box, half: number): Around {
  const place = placing(box, half), at = (x: number, z: number): [number, number] => { const [e, o] = toField(place, x, z); return [fold(e, g.half), fold(o, g.half)]; };
  return { place, H: (x, z) => heightAt(g, ...at(x, z)) / place.k, cover: (x, z) => covers[coverAt(g, ...at(x, z))] ?? 'grass' };
}

/** A square ring of grid points: `n` cells a side, `cell` metres each, with a hole where the finer one lies. */
export interface Level { readonly half: number; readonly cell: number; readonly n: number; readonly h: Float32Array }
export interface Land {
  readonly levels: readonly Level[];
  /** The height of the drawn ground. */ readonly at: HeightFn;
}
/** Half the width and the cell of each level, from the square outward. Each cell is a whole number of the finer ones. */
export const LEVELS: readonly (readonly [number, number])[] = [[320, 2.5], [640, 5], [1600, 20]], LEVELS_SMALL: typeof LEVELS = [[320, 2.5], [640, 10], [1600, 40]];
/** How far crags stand out of ground no formation can enter, metres. */
const CRAG = 1.3;

/** `H`: the sim's ground inside the square. `steep`: where no formation can stand. */
export function shapeLand(H: HeightFn, steep: (x: number, z: number) => boolean, out: Around, plan = LEVELS): Land {
  const levels = plan.map(([half, cell], l): Level => {
    const n = Math.round((2 * half) / cell), h = new Float32Array((n + 1) * (n + 1)), hole = l ? plan[l - 1]![0] : 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const x = i * cell - half, z = j * cell - half, m = Math.max(Math.abs(x), Math.abs(z));
      if (l && m < hole) continue; // under the finer level
      h[j * (n + 1) + i] = l && m > plan[0]![0] ? out.H(x, z) : H(x, z);
    }
    return { half, cell, n, h };
  });
  // Rock stands out of the ground where nobody walks in ranks, and lies flush with it everywhere else.
  const top = levels[0]!, w = top.n + 1, mask = new Uint8Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) mask[j * w + i] = steep(i * top.cell - top.half, j * top.cell - top.half) ? 1 : 0;
  for (let j = 3; j < w - 3; j++) for (let i = 3; i < w - 3; i++) {
    const k = j * w + i;
    let deepIn = true; for (let b = -2; b <= 2 && deepIn; b++) for (let a = -2; a <= 2; a++) if (!mask[k + b * w + a]) { deepIn = false; break; }
    if (!deepIn) continue;
    const x = i * top.cell, z = j * top.cell;
    top.h[k]! += CRAG * Math.max(0, noise(x, z, 9, 61) * 0.7 + noise(x, z, 4, 62) * 0.5 - 0.35);
  }
  // The rim of each level lies on the lines of the next one, so no gap opens between them.
  for (let l = 0; l + 1 < levels.length; l++) {
    const a = levels[l]!, b = levels[l + 1]!, step = Math.round(b.cell / a.cell), W = a.n + 1, rim = (p: (k: number) => number): void => { for (let k = 0; k <= a.n; k++) { const r = k % step; if (r) a.h[p(k)] = a.h[p(k - r)]! + (a.h[p(k - r + step)]! - a.h[p(k - r)]!) * (r / step); } };
    rim(k => k); rim(k => a.n * W + k); rim(k => k * W); rim(k => k * W + a.n);
    // and the coarse level has the same points there
    const off = Math.round((b.half - a.half) / b.cell), m = a.n / step, B = b.n + 1;
    for (let k = 0; k <= m; k++) for (const [i, j] of [[k, 0], [k, m], [0, k], [m, k]] as const) b.h[(off + j) * B + off + i] = a.h[j * step * W + i * step]!;
  }
  const at: HeightFn = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    let l = 0; while (l < levels.length - 1 && m > levels[l]!.half) l++;
    const { half, cell, n, h } = levels[l]!, u = Math.min(n - 1e-6, Math.max(0, (x + half) / cell)), v = Math.min(n - 1e-6, Math.max(0, (z + half) / cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * (n + 1) + i, W = n + 1;
    const p = h[k]!, q = h[k + 1]!, r = h[k + W]!, s = h[k + W + 1]!;
    // the same two triangles as in `triangles`: cut from the south-west to the north-east corner
    return a > b ? p + (q - p) * a + (s - q) * b : p + (s - r) * a + (r - p) * b;
  };
  return { levels, at };
}

/** The whole land as one list of triangles. */
export function triangles(land: Land): { positions: Float32Array; indices: Uint32Array } {
  let nv = 0, nt = 0;
  for (const l of land.levels) { nv += (l.n + 1) ** 2; nt += l.n * l.n * 2; }
  const positions = new Float32Array(nv * 3), indices = new Uint32Array(nt * 3);
  let p = 0, q = 0, base = 0;
  land.levels.forEach((l, li) => {
    const W = l.n + 1, hole = li ? land.levels[li - 1]!.half : 0;
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { positions[p++] = i * l.cell - l.half; positions[p++] = l.h[j * W + i]!; positions[p++] = j * l.cell - l.half; }
    for (let j = 0; j < l.n; j++) for (let i = 0; i < l.n; i++) {
      if (hole && Math.max(Math.abs((i + 0.5) * l.cell - l.half), Math.abs((j + 0.5) * l.cell - l.half)) < hole) continue;
      const a = base + j * W + i, b = a + 1, c = a + W, d = c + 1;
      indices[q++] = a; indices[q++] = b; indices[q++] = d; indices[q++] = a; indices[q++] = d; indices[q++] = c;
    }
    base += W * W;
  });
  return { positions, indices: indices.subarray(0, q) };
}

/** Where a ray from (ox, oy, oz) along (dx, dy, dz) meets the ground, as metres along it, or -1 within `far`. */
export function strike(H: HeightFn, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far = 2500): number {
  let t = 0, gap = oy - H(ox, oz), before = 0;
  if (gap <= 0) return -1;
  while (t < far) {
    before = t;
    t += Math.max(0.6, Math.min(12, gap * 0.45), t * 0.004);
    gap = oy + dy * t - H(ox + dx * t, oz + dz * t);
    if (gap > 0) { if (dy >= 0 && gap > 400) return -1; continue; }
    for (let k = 0; k < 14; k++) { const m = (before + t) / 2; if (oy + dy * m > H(ox + dx * m, oz + dz * m)) before = m; else t = m; }
    return t;
  }
  return -1;
}
