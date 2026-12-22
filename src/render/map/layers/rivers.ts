// River layer (issue #204): rivers as strips laid on the relief, as wide as their flow. A big river,
// the kind an army cannot wade (Eric, Dec 21), is deep blue with a pale edge; a smaller one, which only
// slows an army, is a thin lighter line. Seas and lakes are painted in the ground, so strips stop there.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { RiversFile } from '../../../shared/hexmap';
import { addRibbon, type Ribbon, type Row } from '../ribbon';
import { cutRiver, halfKm } from '../rivers';
import { GROUP, skipBuildings, type MapContext, type MapLayer } from './layer';

const LIFT_KM = 0.14;
/** How far a river's edges may climb its banks, km of drawn height. */
const CLIMB_KM = 0.4;
/** Strips are grouped into squares this size, so the engine skips those out of view. */
const CHUNK_KM = 260;
const BIG: Row[] = [
  { at: -1.4, color: [0.8, 0.78, 0.6, 0] }, { at: -1.08, color: [0.84, 0.82, 0.66, 0.75] }, { at: -0.9, color: [0.2, 0.4, 0.52, 1] },
  { at: 0, color: [0.13, 0.31, 0.45, 1] },
  { at: 0.9, color: [0.2, 0.4, 0.52, 1] }, { at: 1.08, color: [0.84, 0.82, 0.66, 0.75] }, { at: 1.4, color: [0.8, 0.78, 0.6, 0] },
];
const SMALL: Row[] = [{ at: -1.3, color: [0.24, 0.42, 0.5, 0] }, { at: -0.6, color: [0.28, 0.49, 0.6, 0.95] }, { at: 0.6, color: [0.28, 0.49, 0.6, 0.95] }, { at: 1.3, color: [0.24, 0.42, 0.5, 0] }];
/** Three drawings: zoomOut up to `until`, smallest flow drawn, widening, and spacing of the points (km). */
const LEVELS = [{ until: 0.42, min: 0, widen: 1, step: 0.5 }, { until: 0.66, min: 400, widen: 1.7, step: 1.6 }, { until: 9, min: 1000, widen: 3.2, step: 3 }];

export class RiverLayer implements MapLayer {
  private readonly levels: (Mesh[] | null)[] = LEVELS.map(() => null);
  private readonly mat: StandardMaterial;
  private level = LEVELS.length - 1;
  private visible = true;

  constructor(private readonly ctx: MapContext, private readonly file: RiversFile, private readonly bigCfs: number, private readonly wet: (x: number, z: number) => boolean) {
    const mat = this.mat = new StandardMaterial('mapRiverMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    skipBuildings(mat);
    mat.zOffset = -3; // over the ground, under the roads
    this.show();
  }

  private build(level: number): Mesh[] {
    const { min, widen, step } = LEVELS[level]!, chunks = new Map<string, Ribbon>();
    // Small rivers first, so a big one covers the mouths of those that join it.
    for (const r of [...this.file.rivers].reverse()) {
      if (r.cfs < min) continue;
      for (const run of cutRiver(r, { min, big: this.bigCfs, step, wet: this.wet, piece: CHUNK_KM / 3 })) {
        const [x, z] = run.line[0]!, key = `${run.big ? 1 : 0},${Math.floor(x / CHUNK_KM)},${Math.floor(z / CHUNK_KM)}`;
        let c = chunks.get(key);
        if (!c) chunks.set(key, c = { positions: [], colors: [], indices: [] });
        addRibbon(c, run.line, run.big ? BIG : SMALL, i => halfKm(run.cfs[i]!) * widen, this.ctx.groundY, LIFT_KM * widen, CLIMB_KM * widen);
      }
    }
    return [...chunks].map(([key, c]) => {
      const mesh = new Mesh(`mapRivers${level}:${key}`, this.ctx.scene), vd = new VertexData();
      vd.positions = c.positions; vd.colors = c.colors; vd.indices = c.indices;
      vd.applyToMesh(mesh);
      mesh.hasVertexAlpha = true;
      mesh.material = this.mat;
      mesh.isPickable = false;
      mesh.renderingGroupId = GROUP.ground;
      mesh.alphaIndex = key.startsWith('1') ? 1 : 0;
      mesh.freezeWorldMatrix();
      return mesh;
    });
  }

  /** 0 = closest, 1 = whole map. */
  setZoom(zoomOut: number): void {
    const n = LEVELS.findIndex(l => zoomOut <= l.until);
    if (n !== this.level) { this.level = n; this.show(); }
  }
  private show(): void {
    if (this.visible) this.levels[this.level] ??= this.build(this.level); // built when first seen
    this.levels.forEach((ms, i) => ms?.forEach(m => m.setEnabled(this.visible && i === this.level)));
  }
  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void { for (const ms of this.levels) ms?.forEach(m => m.dispose()); this.mat.dispose(); }
}
