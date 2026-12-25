// The roads that metal takes (#257), while the player looks at a caravan or at one of his trading cities. Silver, as tin
// is, so that they are not taken for a march, which is gold: the road in use is one unbroken line, one that is open but
// not in use is dots, and one that is cut is red pieces with a hole where it is cut. So they are told apart without color.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { addRibbon, type Ribbon, type Row } from '../ribbon';
import { pointAt, type Pt, type Route } from '../army/route';
import { GROUP, type MapContext } from './layer';

export interface RoadLine {
  readonly route: Route;
  /** `way`: what a picked caravan still has before it. */ readonly state: 'used' | 'open' | 'cut' | 'way';
  /** Where it is cut, km along it. */ readonly at?: number;
}
const line = (r: number, g: number, b: number, a: number, core: number): Row[] => [
  { at: -core - 0.9, color: [0.07, 0.07, 0.1, 0] }, { at: -core - 0.3, color: [0.07, 0.07, 0.1, 0.8 * a] }, { at: -core, color: [r, g, b, a] },
  { at: core, color: [r, g, b, a] }, { at: core + 0.3, color: [0.07, 0.07, 0.1, 0.8 * a] }, { at: core + 0.9, color: [0.07, 0.07, 0.1, 0] },
];
const LOOK: Readonly<Record<RoadLine['state'], readonly Row[]>> = { used: line(0.8, 0.88, 0.96, 0.95, 0.6), way: line(1, 1, 1, 1, 0.95), open: line(0.8, 0.88, 0.96, 0.75, 0.6), cut: line(0.98, 0.42, 0.2, 0.95, 0.7) };
/** Length of a piece and of the gap after it, in half widths. */
const PIECE = { open: [1.6, 3], cut: [6, 4.5] } as const;
/** Half of the hole in a road that is cut, in half widths. */
export const HOLE = 10;

export class TradeRoadLayer {
  private lines: readonly RoadLine[] = [];
  private readonly meshes: Mesh[] = [];
  private readonly mats: readonly [StandardMaterial, StandardMaterial];
  /** Half the width of a line now, km. */ half = 0;
  private visible = true;

  constructor(private readonly ctx: MapContext) {
    const mat = (name: string, zOffset: number, alpha: number): StandardMaterial => {
      const m = new StandardMaterial(name, ctx.scene);
      m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.backFaceCulling = false; m.zOffset = zOffset; m.alpha = alpha;
      return m;
    };
    this.mats = [mat('mapTradeMat', -7, 1), mat('mapTradeGhostMat', 0, 0.28)]; // on the ground, and faint through hills
  }

  show(lines: readonly RoadLine[]): void {
    if (!lines.length && !this.lines.length) return;
    this.lines = lines;
    this.build();
  }
  setVisible(on: boolean): void { this.visible = on; for (const m of this.meshes) m.setEnabled(on); }
  /** The lines keep their width on the screen: `dist` is the camera's distance. */
  setZoom(dist: number): void {
    const half = Math.min(4, Math.max(0.28, dist * 0.0022)) * (this.ctx.small ? 1.35 : 1);
    if (half > this.half * 1.25 || half < this.half * 0.8) { this.half = half; this.build(); }
  }

  private build(): void {
    for (const m of this.meshes) m.dispose();
    this.meshes.length = 0;
    const h = this.half, out: Ribbon = { positions: [], colors: [], indices: [] };
    if (!h) return;
    for (const { route: r, state, at } of this.lines) {
      const end = r.cum[r.cum.length - 1]!, lay = (from: number, to: number): void => {
        const n = Math.max(1, Math.ceil((to - from) / Math.max(0.8, h * 0.9))), pts: Pt[] = [];
        for (let i = 0; i <= n; i++) pts.push(pointAt(r, from + ((to - from) * i) / n));
        addRibbon(out, pts, LOOK[state], () => h, this.ctx.groundY, 0.25 + h * 0.3);
      };
      if (state === 'used' || state === 'way') { if (end > 0.5) lay(0, end); continue; }
      const [piece, gap] = PIECE[state], every = (piece + gap) * h;
      for (let s = 0; s < end; s += every) { const to = Math.min(end, s + piece * h); if (at === undefined || to < at - HOLE * h || s > at + HOLE * h) lay(s, to); }
    }
    if (!out.indices.length) return;
    this.mats.forEach((mat, i) => {
      const m = new Mesh(i ? 'mapTradeGhost' : 'mapTrade', this.ctx.scene), vd = new VertexData();
      vd.positions = out.positions; vd.colors = out.colors; vd.indices = out.indices;
      vd.applyToMesh(m);
      m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; m.renderingGroupId = i ? GROUP.lines : GROUP.ground; m.alphaIndex = 30;
      m.freezeWorldMatrix(); m.setEnabled(this.visible);
      this.meshes.push(m);
    });
  }
}
