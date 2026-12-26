// A figure for men so far off that they are ten pixels high or less (#369): made from the far figure of the baked troops by
// drawing its points together, a cell at a time, until few triangles are left. Every point follows one bone, so the
// graphics chip has a third of the work for each as well. Only big battles use it (CrowdView.farther).
import type { Scene } from '@babylonjs/core/scene';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { LODS, troopMesh } from '../style/troops/load';
import { B } from '../style/troops/rig';
import { troop, type FigureId } from '../style/troops/roster';

/** Most triangles, on foot and mounted. The far figure of the baked troops has 560 and 960. */
export const FAR_TRIS = [110, 240] as const;

interface Points { readonly pos: ArrayLike<number>; readonly nrm: ArrayLike<number>; readonly col: ArrayLike<number>; readonly bone: ArrayLike<number>; readonly wgt: ArrayLike<number>; readonly idx: ArrayLike<number> }
interface Lump { x: number; y: number; z: number; nx: number; ny: number; nz: number; c: [number, number, number, number]; n: number; bones: Map<number, number> }

/** The figure with all points in one cell of `cell` metres made one, and the triangles that are left. */
export function lumped(m: Points, cell: number): { pos: number[]; nrm: number[]; col: number[]; bone: number[]; idx: number[] } {
  // A point counts for as much as the faces around it: a shield is two triangles and its rim twenty, and it is the shield one sees from afar.
  const area = new Float64Array(m.pos.length / 3).fill(1e-9), side = (a: number, b: number, k: number): number => m.pos[b * 3 + k]! - m.pos[a * 3 + k]!;
  for (let t = 0; t < m.idx.length; t += 3) {
    const [a, b, c] = [m.idx[t]!, m.idx[t + 1]!, m.idx[t + 2]!], [ux, uy, uz] = [side(a, b, 0), side(a, b, 1), side(a, b, 2)], [vx, vy, vz] = [side(a, c, 0), side(a, c, 1), side(a, c, 2)];
    const w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); area[a]! += w; area[b]! += w; area[c]! += w;
  }
  const of: number[] = [], ids = new Map<string, number>(), lumps: Lump[] = [];
  for (let i = 0; i < m.pos.length / 3; i++) {
    const [x, y, z] = [0, 1, 2].map(k => m.pos[i * 3 + k]!) as [number, number, number], key = `${m.bone[i * 4]! < B.hBody},${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`; // a rider keeps his own color, apart from his horse's
   
    let id = ids.get(key); if (id === undefined) { id = lumps.length; ids.set(key, id); lumps.push({ x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, c: [0, 0, 0, 0], n: 0, bones: new Map() }); }
    of.push(id); const l = lumps[id]!, w = area[i]!;
    l.x += x * w; l.y += y * w; l.z += z * w; l.nx += m.nrm[i * 3]! * w; l.ny += m.nrm[i * 3 + 1]! * w; l.nz += m.nrm[i * 3 + 2]! * w; for (let k = 0; k < 4; k++) l.c[k]! += m.col[i * 4 + k]! * w; l.n += w;
    for (let k = 0; k < 3; k++) l.bones.set(m.bone[i * 4 + k]!, (l.bones.get(m.bone[i * 4 + k]!) ?? 0) + m.wgt[i * 4 + k]!);
  }
  const seen = new Set<string>(), idx: number[] = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = of[m.idx[t]!]!, b = of[m.idx[t + 1]!]!, c = of[m.idx[t + 2]!]!; if (a === b || b === c || a === c) continue;
    const key = a < b && a < c ? `${a},${b},${c}` : b < c ? `${b},${c},${a}` : `${c},${a},${b}`; if (seen.has(key)) continue;
    seen.add(key); idx.push(a, b, c);
  }
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], bone: number[] = [];
  for (const l of lumps) {
    const q = Math.hypot(l.nx, l.ny, l.nz) || 1; pos.push(l.x / l.n, l.y / l.n, l.z / l.n); nrm.push(l.nx / q, l.ny / q, l.nz / q); col.push(...l.c.map(v => v / l.n));
    bone.push([...l.bones].sort((p, r) => r[1] - p[1])[0]![0], 0, 0, 0);
  }
  return { pos, nrm, col, bone, idx };
}

/** The figure for men far off, facing +z with feet at y = 0, ready for thin instances like troopMesh(). */
export function farMesh(scene: Scene, id: FigureId): Mesh {
  const base = troopMesh(scene, id, LODS - 1), get = (k: string): ArrayLike<number> => base.getVerticesData(k)!, m = { pos: get('position'), nrm: get('normal'), col: get('color'), bone: get('bone'), wgt: get('wgt'), idx: base.getIndices()! }, most = FAR_TRIS[troop(id).horse ? 1 : 0];
  let cell = 0.1, f = lumped(m, cell); while (f.idx.length / 3 > most) { cell *= 1.12; f = lumped(m, cell); }
  base.dispose();
  const out = new Mesh(`troop-${id}-${LODS}`, scene), vd = new VertexData(), n = f.pos.length / 3, w = new Float32Array(n * 4); for (let i = 0; i < n; i++) w[i * 4] = 1;
  vd.positions = f.pos; vd.normals = f.nrm; vd.colors = f.col; vd.indices = f.idx; vd.applyToMesh(out);
  out.setVerticesData('bone', Float32Array.from(f.bone), false, 4); out.setVerticesData('wgt', w, false, 4);
  out.hasVertexAlpha = false; out.isPickable = false; out.alwaysSelectAsActiveMesh = true;
  return out;
}
