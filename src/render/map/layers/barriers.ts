// Barrier layer (issue #204): a red line on every hex edge an army cannot step across because of a big
// river. The gaps are the fords and ferries. Off until asked for, with the Barriers button.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { RiverStep } from '../../../shared/hexmap';
import { addRibbon, resample, type Ribbon, type Row } from '../ribbon';
import { sharedEdge } from '../rivers';
import { GROUP, type MapContext, type MapLayer } from './layer';

const RED: Row[] = [
  { at: -1.7, color: [0.12, 0.02, 0.02, 0] }, { at: -1, color: [0.2, 0.03, 0.03, 0.85] }, { at: -0.75, color: [0.93, 0.16, 0.12, 1] },
  { at: 0.75, color: [0.93, 0.16, 0.12, 1] }, { at: 1, color: [0.2, 0.03, 0.03, 0.85] }, { at: 1.7, color: [0.12, 0.02, 0.02, 0] },
];
const HALF_KM = 0.55;
/** Drawn wider from afar, so the lines still read with the whole map in view. */
const WIDEN = [1, 2, 5.5];

export class BarrierLayer implements MapLayer {
  private readonly levels: (Mesh | null)[] = WIDEN.map(() => null);
  private readonly mat: StandardMaterial;
  private level = WIDEN.length - 1;
  private visible = false;

  constructor(private readonly ctx: MapContext, private readonly steps: readonly RiverStep[], private readonly radiusKm: number) {
    const mat = this.mat = new StandardMaterial('mapBarrierMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.zOffset = -6; // over rivers and roads
  }

  private build(level: number): Mesh {
    const w = WIDEN[level]!, r: Ribbon = { positions: [], colors: [], indices: [] };
    for (const s of this.steps) addRibbon(r, resample(sharedEdge(s.a, s.b, this.radiusKm), 1), RED, () => HALF_KM * w, this.ctx.groundY, 0.2 * w);
    const mesh = new Mesh(`mapBarriers${level}`, this.ctx.scene), vd = new VertexData();
    vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices;
    vd.applyToMesh(mesh);
    mesh.hasVertexAlpha = true;
    mesh.material = this.mat;
    mesh.isPickable = false;
    // From afar the hex grid would paint over it, so there it draws with the grid's group, after it.
    mesh.renderingGroupId = level === WIDEN.length - 1 ? GROUP.lines : GROUP.ground;
    mesh.alphaIndex = 50;
    mesh.freezeWorldMatrix();
    return mesh;
  }

  /** 0 = closest, 1 = whole map. */
  setZoom(zoomOut: number): void {
    const n = zoomOut < 0.42 ? 0 : zoomOut < 0.7 ? 1 : 2;
    if (n !== this.level) { this.level = n; this.show(); }
  }
  private show(): void {
    if (this.visible) this.levels[this.level] ??= this.build(this.level); // built when first seen
    this.levels.forEach((m, i) => m?.setEnabled(this.visible && i === this.level));
  }
  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void { for (const m of this.levels) m?.dispose(); this.mat.dispose(); }
}
