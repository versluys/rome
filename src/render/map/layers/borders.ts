// Border layer: the five states' borders and coastline as crisp lines, from the same us-atlas file
// the pipeline used. An arc shared by two of the five states is a state line; any other arc of a
// five-state outline is a coast or an outer border.
import { CreateLineSystem } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { Boundaries } from '../data';
import { decodeArcs, decodeTopo } from '../topo';
import { COLORS, FIVE_FIPS, GROUP, type MapContext, type MapLayer } from './layer';

/** Height above the ground, km, so borders sit over the hex lines in the same group. */
const LIFT = 0.4;

export class BorderLayer implements MapLayer {
  private readonly meshes: LinesMesh[] = [];

  constructor(ctx: MapContext, bounds: Boundaries) {
    const arcs = decodeArcs(bounds.states);
    const states = decodeTopo(bounds.states, 'states', arcs);
    const five = new Map<number, number>(); // arc -> number of five-state outlines using it
    const any = new Map<number, number>();  // arc -> number of state outlines using it
    for (const s of states) for (const a of s.arcs) {
      any.set(a, (any.get(a) ?? 0) + 1);
      if (FIVE_FIPS[s.id]) five.set(a, (five.get(a) ?? 0) + 1);
    }
    const inner: Vector3[][] = [], outer: Vector3[][] = [];
    for (const [a, n] of five) {
      const line = arcs[a]!.map(([lon, lat]) => { const [x, z] = ctx.toWorld(lon, lat); return new Vector3(x, LIFT, z); });
      (n >= 2 || (any.get(a) ?? 0) >= 2 ? inner : outer).push(line);
    }
    this.add(ctx, 'mapStateLines', inner, COLORS.stateLine);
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
