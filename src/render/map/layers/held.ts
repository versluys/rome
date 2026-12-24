// The ground that enemy armies in sight hold against the player's picked army (#297): a march ends in the first of
// these hexes. Slanted stripes in the color of whoever holds them and a dashed line around, so it is told from the
// reach (pale all over, with an unbroken line) without its color.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { addRibbon, resample, type Ribbon, type Rgba } from '../ribbon';
import { chainEdges, onLand, type Edge } from '../smooth';
import { GROUP, type MapContext } from './layer';

const WASH = 0.14;
/** Steps along each side of a hex: enough that the wash follows the ground. */
const CUT = 6;
/** Length of a dash and of the gap after it, in half widths of the line. */
const DASH = 9, GAP = 4;
/** Km between two stripes. */
const STRIPE_KM = 3.6;
const rgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export class HeldLayer {
  private wash: Mesh | null = null; private line: Mesh | null = null;
  private rims: { line: [number, number][]; color: string }[] = []; private stripes: { line: [number, number][]; color: string }[] = [];
  private half = 0;
  private readonly mats: readonly [StandardMaterial, StandardMaterial];

  constructor(private readonly ctx: MapContext, private readonly radiusM: number) {
    this.mats = (['mapHeldMat', 'mapHeldLineMat'] as const).map((name, i) => {
      const m = new StandardMaterial(name, ctx.scene);
      m.disableLighting = true; m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.backFaceCulling = false; m.zOffset = i ? -7 : -4;
      return m;
    }) as [StandardMaterial, StandardMaterial];
  }

  private mesh(name: string, r: Ribbon, mat: StandardMaterial, alphaIndex: number): Mesh | null {
    if (!r.indices.length) return null;
    const m = new Mesh(name, this.ctx.scene), vd = new VertexData();
    vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices;
    vd.applyToMesh(m);
    m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; m.renderingGroupId = GROUP.ground; m.alphaIndex = alphaIndex;
    m.freezeWorldMatrix();
    return m;
  }

  /** Hexes and who holds each: `by` is one holder, `color` his faction's. */
  show(held: ReadonlyMap<string, { readonly by: string; readonly color: string }>): void {
    this.wash?.dispose(); this.wash = null; this.rims = []; this.stripes = [];
    const R = this.radiusM, { groundY, isSea } = this.ctx, fill: Ribbon = { positions: [], colors: [], indices: [] }, edges: Edge[] = [], colors = new Map<string, string>();
    for (const [id, { by, color }] of held) {
      colors.set(by, color);
      const [q, r] = id.split(',').map(Number) as [number, number], [cx, cy] = hexCenter(q, r, R), cs = hexCorners(cx / 1000, cy / 1000, R / 1000), c = rgb(color);
      // Lines from south-west to north-east, cut at the edge of the hex. They run on from one hex into the next.
      const of = (p: readonly [number, number]) => p[0] - p[1], [lo, hi] = [Math.min(...cs.map(of)), Math.max(...cs.map(of))], step = STRIPE_KM * Math.SQRT2;
      for (let n = Math.ceil(lo / step); n * step < hi; n++) {
        const ends = cs.flatMap((p, k): [number, number][] => { const o = cs[(k + 1) % 6]!, u = of(p) - n * step, v = of(o) - n * step; return u < 0 === v < 0 ? [] : [[p[0] + ((o[0] - p[0]) * u) / (u - v), p[1] + ((o[1] - p[1]) * u) / (u - v)]]; });
        if (ends.length === 2) this.stripes.push(...onLand(resample(ends, 1), isSea, 0).map(line => ({ line, color })));
      }
      for (let k = 0; k < 6; k++) {
        const a = cs[k]!, b = cs[(k + 1) % 6]!, base = fill.positions.length / 3, at = (i: number, j: number) => base + (i * (i + 1)) / 2 + j;
        for (let i = 0; i <= CUT; i++) for (let j = 0; j <= i; j++) {
          const u = (i - j) / CUT, v = j / CUT, x = cx / 1000 + (a[0] - cx / 1000) * u + (b[0] - cx / 1000) * v, z = cy / 1000 + (a[1] - cy / 1000) * u + (b[1] - cy / 1000) * v;
          fill.positions.push(x, groundY(x, z) + 0.22, z); fill.colors.push(...c, WASH);
          if (i < CUT && !isSea(x, z)) { fill.indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1)); if (j < i) fill.indices.push(at(i, j), at(i + 1, j + 1), at(i, j + 1)); }
        }
        const an = (Math.PI / 3) * k + Math.PI / 6, d = R * Math.sqrt(3), next = held.get(hexAt(cx + d * Math.cos(an), cy + d * Math.sin(an), R).join(','))?.by;
        // Between two holders the line is drawn once, for the first of them.
        if (next !== by && (next === undefined || by < next)) edges.push({ a, b, left: by, right: next ?? '~' });
      }
    }
    this.wash = this.mesh('mapHeld', fill, this.mats[0], 5);
    // The ends of an edge name its holder: `left` is always one of them, since '~' comes last.
    this.rims = chainEdges(edges).flatMap(c => onLand(resample(c.line, 0.5), isSea, 3).map(line => ({ line, color: colors.get(c.left) ?? '#ffffff' })));
    this.outline();
  }

  /** The dashes keep their size on the screen: `dist` is the camera's distance. */
  setZoom(dist: number): void {
    const half = Math.min(3.2, Math.max(0.28, dist * 0.0019)) * (this.ctx.small ? 1.35 : 1);
    if (half > this.half * 1.25 || half < this.half * 0.8) { this.half = half; this.outline(); }
  }

  private outline(): void {
    this.line?.dispose(); this.line = null;
    const out: Ribbon = { positions: [], colors: [], indices: [] }, h = this.half;
    if (!h) return;
    for (const { line, color } of this.stripes) {
      const c = rgb(color);
      addRibbon(out, line, [{ at: -1.6, color: [0.06, 0.04, 0.03, 0.5] }, { at: -1, color: [...c, 0.8] }, { at: 1, color: [...c, 0.8] }, { at: 1.6, color: [0.06, 0.04, 0.03, 0.5] }], () => Math.min(0.6, h * 0.5), this.ctx.groundY, 0.26 + h * 0.15);
    }
    for (const { line, color } of this.rims) {
      const c = rgb(color), rows = ([[-1.5, [0.06, 0.04, 0.03, 0]], [-1.1, [0.06, 0.04, 0.03, 0.8]], [-0.8, [...c, 1]], [0.8, [...c, 1]], [1.1, [0.06, 0.04, 0.03, 0.8]], [1.5, [0.06, 0.04, 0.03, 0]]] as const).map(([at, color]) => ({ at, color: color as Rgba }));
      let s = 0, dash: [number, number][] = [];
      const lay = () => { if (dash.length > 1) addRibbon(out, dash, rows, () => h, this.ctx.groundY, 0.3 + h * 0.2); dash = []; };
      line.forEach((p, i) => {
        if (i) s += Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]);
        if (s % ((DASH + GAP) * h) < DASH * h) dash.push(p); else lay();
      });
      lay();
    }
    this.line = this.mesh('mapHeldLine', out, this.mats[1], 6);
  }
}
