// Border layer: the land edge of the play area as a crisp line, from the
// same us-atlas file the pipeline used. An arc shared by two of the five states is a state line and
// is not drawn (Eric, Dec 21: no state lines). An arc shared with another state, or on
// the Canadian or Mexican border, is the play area's outer edge. The 49th parallel across Vancouver Island closes the edge there.
// In the east it is the Wasatch crest and the Colorado River (Eric, Dec 22, #234), not the lines of Nevada and Idaho.
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { Boundaries } from '../data';
import eastEdge from '../../../../pipeline/east-edge.json';
import { decodeArcs, decodeTopo } from '../topo';
import { COLORS, FIVE_FIPS, GROUP, VI_BOX, type MapContext, type MapLayer } from './layer';

/** Where the 49th parallel crosses Vancouver Island and the Gulf Islands (west coast to the Strait of Georgia), degrees. */
const VI_NORTH_EDGE: [number, number] = [-125.85, -123.55];

/** Height above the ground, km, so borders sit over the hex lines in the same group. */
const LIFT = 0.4;
/** Longest segment (km) before a border line is split so it follows the relief. */
const MAX_SEG_KM = 2;

export class BorderLayer implements MapLayer {
  private readonly meshes: LinesMesh[] = [];

  constructor(ctx: MapContext, bounds: Boundaries) {
    const arcs = decodeArcs(bounds.states);
    const states = decodeTopo(bounds.states, 'states', arcs);
    const five = new Map<number, number>(); // arc -> number of five-state outlines using it
    for (const s of states) for (const a of s.arcs) if (FIVE_FIPS[s.id]) five.set(a, (five.get(a) ?? 0) + 1);
    const outer: Vector3[][] = [];
    const drape = (pts: Iterable<[number, number]>): Vector3[] => {
      const line: Vector3[] = [];
      let prev: [number, number] | null = null;
      for (const [lon, lat] of pts) {
        const [x, z] = ctx.toWorld(lon, lat);
        if (prev) {
          const n = Math.ceil(Math.hypot(x - prev[0], z - prev[1]) / MAX_SEG_KM);
          for (let i = 1; i < n; i++) {
            const px = prev[0] + ((x - prev[0]) * i) / n, pz = prev[1] + ((z - prev[1]) * i) / n;
            line.push(new Vector3(px, ctx.groundY(px, pz) + LIFT, pz));
          }
        }
        line.push(new Vector3(x, ctx.groundY(x, z) + LIFT, z));
        prev = [x, z];
      }
      return line;
    };
    // Coasts are left out (issue #189): the ground tiles carry a much finer shoreline than this outline.
    const users = new Map<number, number>();
    for (const s of states) for (const a of s.arcs) users.set(a, (users.get(a) ?? 0) + 1);
    /** On the 49th parallel, or the straight line of the Mexican border from the Pacific to the Colorado River. */
    const foreign = ([lon, lat]: [number, number]) => lat > 48.985 || (lon > -117.13 && lon < -114.7 && Math.abs(lat - (32.534 + ((lon + 117.12) * 0.184) / 2.4)) < 0.03);
    /** The lines of Nevada and Idaho that now run through the map, and the Colorado above Hoover Dam, which the traced edge draws. */
    const inside = ([lon, lat]: [number, number]) => lat > 36.01 && lat < 42.02 && lon > -114.76 && lon < -111.03;
    for (const [a, n] of five) {
      if (n > 1) continue;
      const pts = arcs[a]! as [number, number][];
      let run: [number, number][] = [];
      const flush = () => { if (run.length > 1) outer.push(drape(run)); run = []; };
      const shared = (users.get(a) ?? 0) > 1;
      for (const p of pts) { if (shared ? !inside(p) : foreign(p)) run.push(p); else flush(); }
      flush();
    }
    const north: [number, number][] = [];
    for (let k = 0; k <= 40; k++) north.push([VI_NORTH_EDGE[0] + ((VI_NORTH_EDGE[1] - VI_NORTH_EDGE[0]) * k) / 40, VI_BOX.north]);
    outer.push(drape(north));
    outer.push(drape(eastEdge.points as [number, number][]));
    this.add(ctx, 'mapCoastLines', outer, COLORS.coastLine);
  }

  private add(ctx: MapContext, name: string, lines: Vector3[][], color: string): void {
    if (!lines.length) return;
    const m = CreateLineSystem(name, { lines }, ctx.scene);
    m.color = Color3.FromHexString(color);
    m.isPickable = false;
    m.renderingGroupId = GROUP.lines;
    this.meshes.push(m);
  }

  setVisible(on: boolean): void { for (const m of this.meshes) m.setEnabled(on); }
  dispose(): void { for (const m of this.meshes) m.dispose(); this.meshes.length = 0; }
}
