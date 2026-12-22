// Road layer (issue #189): the tracks between regional capitals, drawn as Eric asked, in the manner
// of the campaign roads in Rome: Total War: narrow beaten-earth tracks that wind with the ground,
// pale down the middle and darker at worn, uneven edges. Colors and drawing are our own. Paved
// roads (a later campaign upgrade) will be greyer and even-edged.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { RoadsFile } from '../../../shared/hexmap';
import { addRibbon, resample, type Ribbon, type Row } from '../ribbon';
import { GROUP, skipBuildings, type MapContext, type MapLayer } from './layer';

/** Half width of a road, km: a map symbol, far wider than a real road. */
const HALF_KM = 0.95;
/** The strip widens by this factor when the whole map is in view, so roads still read. */
const FAR_WIDEN = 2.4;
const STEP_KM = 0.7;
const LIFT_KM = 0.12;
/** Edge to edge: a soft dark verge, the worn track, two faint wheel ruts either side of a pale crown. */
const DIRT: Row[] = [
  { at: -1.45, color: [0.23, 0.16, 0.09, 0] },
  { at: -1.0, color: [0.27, 0.19, 0.11, 0.8] },
  { at: -0.72, color: [0.74, 0.6, 0.4, 1] },
  { at: -0.36, color: [0.66, 0.52, 0.34, 1] },
  { at: 0, color: [0.86, 0.74, 0.53, 1] },
  { at: 0.36, color: [0.66, 0.52, 0.34, 1] },
  { at: 0.72, color: [0.74, 0.6, 0.4, 1] },
  { at: 1.0, color: [0.27, 0.19, 0.11, 0.8] },
  { at: 1.45, color: [0.23, 0.16, 0.09, 0] },
];

const FERRY: Row[] = [{ at: -1.5, color: [0.12, 0.2, 0.27, 0.7] }, { at: -1, color: [0.95, 0.9, 0.76, 1] }, { at: 1, color: [0.95, 0.9, 0.76, 1] }, { at: 1.5, color: [0.12, 0.2, 0.27, 0.7] }];

/** A small repeatable wobble, 0 to 1, so edges look worn (no randomness between visits). */
const wobble = (x: number, z: number) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

export class RoadLayer implements MapLayer {
  private readonly levels: Mesh[] = [];
  private far = true;
  private visible = true;

  constructor(private readonly ctx: MapContext, file: RoadsFile) {
    const mat = new StandardMaterial('mapRoadMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.zOffset = -4;
    skipBuildings(mat);
    // Two widths: close in, and the whole map.
    for (const w of [1, FAR_WIDEN]) {
      const r: Ribbon = { positions: [], colors: [], indices: [] };
      for (const t of file.tracks) {
        if (t.ferry) {
          // A ferry: pale dashes from landing to landing.
          const [a, b] = [t.points[0]!, t.points[t.points.length - 1]!], km = Math.hypot(b[0] - a[0], b[1] - a[1]) / 1000, n = Math.max(3, Math.round(km / (0.5 * w)));
          for (let k = 0; k < n; k++) {
            const at = (f: number): [number, number] => [(a[0] + (b[0] - a[0]) * f) / 1000, (a[1] + (b[1] - a[1]) * f) / 1000];
            addRibbon(r, [at((k + 0.2) / n), at((k + 0.8) / n)], FERRY, () => 0.45 * w, ctx.groundY, LIFT_KM * w * 1.5);
          }
          continue;
        }
        const line = resample(t.points.map(([x, y]) => [x / 1000, y / 1000] as const), STEP_KM * Math.sqrt(w));
        addRibbon(r, line, DIRT, i => HALF_KM * w * (0.86 + 0.28 * wobble(line[i]![0], line[i]![1])), ctx.groundY, LIFT_KM * w * 1.5);
      }
      const mesh = new Mesh(`mapRoads${w}`, ctx.scene);
      const vd = new VertexData();
      vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices;
      vd.applyToMesh(mesh);
      mesh.hasVertexAlpha = true;
      mesh.material = mat;
      mesh.isPickable = false;
      mesh.renderingGroupId = GROUP.ground; // with the ground, so a ridge hides the road behind it
      mesh.alphaIndex = 2;
      mesh.freezeWorldMatrix();
      this.levels.push(mesh);
    }
    this.show();
  }

  /** 0 = closest, 1 = whole map. */
  setZoom(zoomOut: number): void { this.far = zoomOut > 0.62; this.show(); }
  private show(): void { this.levels.forEach((m, i) => m.setEnabled(this.visible && (i === 1) === this.far)); }
  setVisible(on: boolean): void { this.visible = on; this.show(); }
  dispose(): void { this.levels[0]?.material?.dispose(); for (const m of this.levels) m.dispose(); }
}
