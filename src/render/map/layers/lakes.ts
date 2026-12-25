// Lake layer (spiral 1b): the pipeline's real shorelines (data/hex/lakes.json) drawn as flat water.
//
// Each lake gets one water level: the published level for a restored (historic) lake, and for a
// modern lake the lowest heightmap cell inside it (the elevation model reads the water surface).
// The relief is carved down to that level under and just around each lake, so the flat water
// sits on the ground instead of being cut by the 2 km relief cells along its shore. Every lake is
// triangulated once into a mesh per water color (alkaline lakes paler), and the relief
// texture carries the same shoreline as a darker rim (see relief.ts).
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { LakeRecord, LakesFile } from '../../../shared/hexmap';
import type { Heightfield } from '../heightfield';
import { crossings, inRings, triangulate, type Pt } from '../triangulate';
import { GROUP, type MapContext, type MapLayer } from './layer';

/** Water colors (draft; Art may restyle). Historic lakes look like any other water. */
export const LAKE_COLOR = '#41708f';
export const ALKALINE_COLOR = '#7ea4b4';
export const SHORE_COLOR = '#22394a';
/** Islands smaller than this (square metres) are left out of the water mesh. */
const MIN_ISLAND_M2 = 1e6;
/** Water sits this far (world km, already exaggerated) above its carved bed. */
const WATER_LIFT = 0.03;

export interface LakeShape {
  rec: LakeRecord;
  /** Water level, metres above sea level. */
  levelM: number;
  /** Bounding box in projected metres: west, south, east, north. */
  box: [number, number, number, number];
}

/**
 * Choose each lake's level and carve the heightfield to it. Must run before any layer reads ground
 * heights. `bandPx` is how many heightmap cells around the shore are lowered (the relief mesh's
 * vertex step, so its triangles never rise inside the shoreline).
 */
export function prepareLakes(file: LakesFile, hf: Heightfield, bandPx: number): LakeShape[] {
  const shapes: LakeShape[] = [];
  const cellM = hf.meta.cellM, [west, , , north] = hf.meta.boundsM;
  const W = hf.width, H = hf.height;
  // Pixel i, j covers x in [west + i cell, ...), y in (north - (j + 1) cell, north - j cell].
  const px = (x: number) => Math.floor((x - west) / cellM), py = (y: number) => Math.floor((north - y) / cellM);
  for (const rec of file.lakes) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const poly of rec.polygons) for (const [x, y] of poly[0]!) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const i0 = Math.max(0, px(x0) - bandPx - 1), i1 = Math.min(W - 1, px(x1) + bandPx + 1);
    const j0 = Math.max(0, py(y1) - bandPx - 1), j1 = Math.min(H - 1, py(y0) + bandPx + 1);
    if (i0 > i1 || j0 > j1) continue; // off the heightmap
    const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
    const inside = new Uint8Array(bw * bh), seed = new Uint8Array(bw * bh);
    let minInside = Infinity;
    for (let j = j0; j <= j1; j++) {
      const cy = north - (j + 0.5) * cellM;
      if (cy < y0 || cy > y1) continue;
      for (const poly of rec.polygons) {
        const cuts = crossings(cy, poly as Pt[][]);
        if (cuts.length) for (let i = i0, k = 0; i <= i1; i++) {
          const cx = west + (i + 0.5) * cellM;
          while (k < cuts.length && cuts[k]! <= cx) k++;
          if (cx < x0 || cx > x1 || !((cuts.length - k) % 2)) continue;
          const o = (j - j0) * bw + (i - i0);
          inside[o] = 1; seed[o] = 1;
          if (!hf.sea[j * W + i]) minInside = Math.min(minInside, hf.metres[j * W + i]!);
        }
      }
    }
    // Cells holding a shore point count too, so lakes narrower than a cell are carved.
    let minShore = Infinity;
    for (const poly of rec.polygons) for (const [x, y] of poly[0]!) {
      const i = px(x), j = py(y);
      if (i < i0 || i > i1 || j < j0 || j > j1) continue;
      seed[(j - j0) * bw + (i - i0)] = 1;
      if (!hf.sea[j * W + i]) minShore = Math.min(minShore, hf.metres[j * W + i]!);
    }
    const levelM = rec.levelM ?? (Number.isFinite(minInside) ? minInside : Number.isFinite(minShore) ? minShore : 0);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const g = j * W + i;
      if (hf.sea[g]) continue;
      const o = (j - j0) * bw + (i - i0);
      if (inside[o]) { hf.metres[g] = levelM; continue; }
      let near = false;
      for (let dj = -bandPx; dj <= bandPx && !near; dj++) for (let di = -bandPx; di <= bandPx; di++) {
        const ii = i - i0 + di, jj = j - j0 + dj;
        if (ii >= 0 && jj >= 0 && ii < bw && jj < bh && seed[jj * bw + ii]) { near = true; break; }
      }
      if (near) hf.metres[g] = Math.min(hf.metres[g]!, levelM);
    }
    shapes.push({ rec, levelM, box: [x0, y0, x1, y1] });
  }
  return shapes;
}

export class LakeLayer implements MapLayer {
  private readonly meshes: Mesh[] = [];
  readonly triangles: number;

  constructor(ctx: MapContext, private readonly shapes: LakeShape[], exaggeration: number) {
    // Two meshes, one per water color: alkaline lakes are paler.
    let tris = 0;
    for (const alkaline of [false, true]) {
      const positions: number[] = [], indices: number[] = [];
      for (const s of shapes) {
        if ((s.rec.class === 'alkaline') !== alkaline) continue;
        const y = (s.levelM / 1000) * exaggeration + WATER_LIFT;
        for (const poly of s.rec.polygons) {
          const t = triangulate(poly as Pt[][], MIN_ISLAND_M2);
          const base = positions.length / 3;
          for (const [x, z] of t.points) positions.push(x / 1000, y, z / 1000);
          // Triangles come counter-clockwise seen from above; Babylon's front face wants clockwise.
          for (let k = 0; k < t.indices.length; k += 3) indices.push(base + t.indices[k]!, base + t.indices[k + 2]!, base + t.indices[k + 1]!);
        }
      }
      if (!indices.length) continue;
      tris += indices.length / 3;
      const mesh = new Mesh(alkaline ? 'mapLakesAlkaline' : 'mapLakes', ctx.scene);
      const vd = new VertexData();
      vd.positions = positions; vd.indices = indices;
      vd.applyToMesh(mesh);
      const mat = new StandardMaterial(`${mesh.name}Mat`, ctx.scene);
      mat.disableLighting = true;
      mat.emissiveColor = Color3.FromHexString(alkaline ? ALKALINE_COLOR : LAKE_COLOR);
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.zOffset = -2;
      mat.backFaceCulling = false;
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.renderingGroupId = GROUP.ground;
      mesh.freezeWorldMatrix();
      this.meshes.push(mesh);
    }
    this.triangles = tris;
  }

  /** The lake under world x, z (km), if any. */
  lakeAt(x: number, z: number): LakeShape | undefined {
    const X = x * 1000, Y = z * 1000;
    for (const s of this.shapes) {
      const [x0, y0, x1, y1] = s.box;
      if (X < x0 || X > x1 || Y < y0 || Y > y1) continue;
      if (s.rec.polygons.some(p => inRings(X, Y, p as Pt[][]))) return s;
    }
    return undefined;
  }

  setVisible(on: boolean): void { for (const m of this.meshes) m.setEnabled(on); }
  dispose(): void { for (const m of this.meshes) { m.material?.dispose(); m.dispose(); } }
}
