// The sheet of water over a river's bed (#229). It lies just above the ground in the water and dips under it at the
// bank, so the shore is where the two meet, and men in a ford stand in it to their shins.
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { toField, fold, type Around, type Land } from './shape';
import { shareOf, STREAM } from './paint';
import type { LandGround } from './site';

/** How deep the bed lies under the water, metres. */
export const DEEP = 0.34;

/** Triangles of the water, or null where there is none. */
export function waterSheet(land: Land, g: LandGround, out: Around): VertexData | null {
  const code = g.covers.indexOf('water'), { n, cell, half, cover, h } = g.field;
  if (code < 0 || !cover.includes(code)) return null;
  const soft = shareOf(cover, n, code, STREAM);
  // The river's own level: the lowest water within 40 m, so that the sheet does not climb a bluff the files call water.
  const low = Float32Array.from(h, (v, k) => (cover[k] === code ? v : 1e6)), R = 4;
  for (const step of [1, n]) { const from = low.slice(); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 1e6; const at = step === 1 ? i : j, k = j * n + i; for (let d = Math.max(-R, -at); d <= Math.min(R, n - 1 - at); d++) m = Math.min(m, from[k + d * step]!); low[k] = m; } }
  const cellOf = (x: number, z: number): number => { const [e, o] = toField(out.place, x, z); return Math.min(n - 1, Math.max(0, Math.floor((half - fold(o, half)) / cell))) * n + Math.min(n - 1, Math.max(0, Math.floor((fold(e, half) + half) / cell))); };
  const share = (x: number, z: number): number => {
    const [e, o] = toField(out.place, x, z), c = Math.min(n - 1.001, Math.max(0, (fold(e, half) + half) / cell - 0.5)), r = Math.min(n - 1.001, Math.max(0, (half - fold(o, half)) / cell - 0.5)), i = Math.floor(c), j = Math.floor(r), u = c - i, v = r - j, k = j * n + i;
    return (soft[k]! * (1 - u) + soft[k + 1]! * u) * (1 - v) + (soft[k + n]! * (1 - u) + soft[k + n + 1]! * u) * v;
  };
  const pos: number[] = [], idx: number[] = [];
  land.levels.forEach((l, li) => {
    // twice as coarse as the ground is enough for a level sheet
    const step = li ? 1 : 2, m = l.n / step, d = l.cell * step, hole = li ? land.levels[li - 1]!.half : 0, W = m + 1, w = new Float32Array(W * W), id = new Int32Array(W * W).fill(-1);
    for (let j = 0; j <= m; j++) for (let i = 0; i <= m; i++) { const x = i * d - l.half, z = j * d - l.half; if (Math.max(Math.abs(x), Math.abs(z)) >= hole) w[j * W + i] = share(x, z); }
    const vert = (i: number, j: number): number => {
      const k = j * W + i;
      if (id[k]! < 0) { const x = i * d - l.half, z = j * d - l.half, s = Math.max(-1, Math.min(1, (w[k]! - 0.4) * 5)); id[k] = pos.length / 3; pos.push(x, Math.min(land.at(x, z) + s * DEEP, low[cellOf(x, z)]! / out.place.k + 1.6), z); }
      return id[k]!;
    };
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
      if (hole && Math.max(Math.abs((i + 0.5) * d - l.half), Math.abs((j + 0.5) * d - l.half)) < hole) continue;
      const k = j * W + i; if (Math.max(w[k]!, w[k + 1]!, w[k + W]!, w[k + W + 1]!) < 0.2) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), e = vert(i + 1, j + 1);
      idx.push(a, b, e, a, e, c);
    }
  });
  if (!idx.length) return null;
  const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.normals = pos.map((_, i) => (i % 3 === 1 ? 1 : 0));
  return vd;
}
