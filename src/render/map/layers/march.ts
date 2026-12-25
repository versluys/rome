// What a selected army sees on the ground (#219): the hexes it can reach this turn, washed pale with
// an outline, and the way to the hex pointed at, as dashes on the ground. Later turns are paler.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { SubMesh } from '@babylonjs/core/Meshes/subMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { addRibbon, resample, type Ribbon, type Row } from '../ribbon';
import { chainEdges, onLand, type Edge } from '../smooth';
import { pointAt, type Route } from '../army/route';
import { GROUP, type MapContext } from './layer';

/** Over water the wash is thin and cool, so that the winter waves show through it: they are what he decides by (#319). The line around it says how far. */
const WATER = [0.72, 0.9, 1, 0.12] as const;
const FILL = [1, 0.98, 0.82, 0.3] as const, SHORE = [1, 0.86, 0.3, 0.42] as const;
const EDGE: Row[] = [
  { at: -2.6, color: [1, 0.93, 0.62, 0] }, { at: -1, color: [1, 0.93, 0.62, 0.35] }, { at: -0.7, color: [1, 0.96, 0.76, 0.95] },
  { at: 0.7, color: [1, 0.96, 0.76, 0.95] }, { at: 1, color: [0.16, 0.1, 0.03, 0.6] }, { at: 1.8, color: [0.16, 0.1, 0.03, 0] },
];
const dash = (r: number, g: number, b: number, a: number): Row[] => [
  { at: -1.7, color: [0.1, 0.05, 0.02, 0] }, { at: -1.05, color: [0.1, 0.05, 0.02, 0.85 * a] }, { at: -0.8, color: [r, g, b, a] },
  { at: 0.8, color: [r, g, b, a] }, { at: 1.05, color: [0.1, 0.05, 0.02, 0.85 * a] }, { at: 1.7, color: [0.1, 0.05, 0.02, 0] },
];
const NOW = dash(1, 0.86, 0.36, 1), LATER = dash(0.93, 0.9, 0.82, 0.72);
/** Points across one dash, the same for all, so the dashes behind the army can be dropped by number. */
const DASH_PTS = 5, DASH_INDICES = (DASH_PTS - 1) * (NOW.length - 1) * 6;

export class MarchLayer {
  private fill: Mesh | null = null;
  private edge: Mesh | null = null;
  private rim: [number, number][][] = [];
  private readonly way: Mesh[] = []; // on the ground, and faint through hills
  private readonly mats: Record<'fill' | 'line' | 'ghost', StandardMaterial>;
  private route: Route | null = null;
  private from = 0; private now = 0; private every = 1; private half = 0; private dashes = 0;

  constructor(private readonly ctx: MapContext, private readonly radiusM: number) {
    const mat = (name: string, zOffset: number, alpha = 1) => {
      const m = new StandardMaterial(name, ctx.scene);
      m.disableLighting = true;
      m.emissiveColor = Color3.White(); m.diffuseColor = Color3.Black(); m.specularColor = Color3.Black();
      m.backFaceCulling = false;
      m.zOffset = zOffset; m.alpha = alpha;
      return m;
    };
    this.mats = { fill: mat('mapReachMat', -3), line: mat('mapWayMat', -8), ghost: mat('mapWayGhostMat', 0, 0.3) };
  }

  private mesh(name: string, r: Ribbon, mat: StandardMaterial, group: number, alphaIndex: number): Mesh {
    const m = new Mesh(name, this.ctx.scene), vd = new VertexData();
    vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices;
    vd.applyToMesh(m);
    m.hasVertexAlpha = true; m.material = mat; m.isPickable = false; m.renderingGroupId = group; m.alphaIndex = alphaIndex;
    m.freezeWorldMatrix();
    return m;
  }

  /** Light up these hexes, or none. An army's end at the coast. `sea`: a fleet's end there from the other side, and on a river the whole hex is lit. `shore`: where an army can go ashore, brighter, because those are few and there is one to choose. */
  setReach(ids: Iterable<string> | null, kind: 'land' | 'sea' | 'shore' = 'land'): void {
    const sea = kind === 'sea', tint = kind === 'shore' ? SHORE : sea ? WATER : FILL;
    this.fill?.dispose(); this.fill = null; this.rim = [];
    if (!ids) { this.outline(); return; }
    const inside = new Set(ids), R = this.radiusM, y = this.ctx.groundY, fine = this.ctx.small ? 5 : 9, { isSea } = this.ctx;
    const f: Ribbon = { positions: [], colors: [], indices: [] }, edges: Edge[] = [];
    for (const id of inside) {
      const [q, r] = id.split(',').map(Number) as [number, number], [cx, cy] = hexCenter(q, r, R), cs = hexCorners(cx, cy, R).map(([a, b]): [number, number] => [a / 1000, b / 1000]), c: [number, number] = [cx / 1000, cy / 1000];
      // A fleet reaches a thousand hexes and more, and most are flat water: those take one triangle a side.
      const wet = sea ? [c, ...cs, ...cs.map((a): [number, number] => [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2])].filter(p => isSea(...p)).length : 0, n = wet === 13 ? 1 : fine;
      const lit = !sea ? (x: number, z: number) => !isSea(x, z) : wet && wet < 13 ? isSea : () => true;
      // Six wedges, each cut into small triangles that follow the ground.
      for (let k = 0; k < 6; k++) {
        const a = cs[k]!, b = cs[(k + 1) % 6]!, base = f.positions.length / 3, at = (i: number, j: number) => base + (i * (i + 1)) / 2 + j;
        for (let i = 0; i <= n; i++) for (let j = 0; j <= i; j++) {
          const u = (i - j) / n, v = j / n, x = c[0] + (a[0] - c[0]) * u + (b[0] - c[0]) * v, z = c[1] + (a[1] - c[1]) * u + (b[1] - c[1]) * v;
          f.positions.push(x, y(x, z) + 0.2, z); f.colors.push(...tint);
          // Each triangle is washed only when its place is on the right side of the coast.
          if (i < n && lit(x, z)) { f.indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1)); if (j < i) f.indices.push(at(i, j), at(i + 1, j + 1), at(i, j + 1)); }
        }
        const an = (Math.PI / 3) * k + Math.PI / 6, d = R * Math.sqrt(3);
        if (!inside.has(hexAt(cx + d * Math.cos(an), cy + d * Math.sin(an), R).join(','))) edges.push({ a, b, left: 'in', right: 'out' });
      }
    }
    this.fill = this.mesh('mapReach', f, this.mats.fill, GROUP.ground, 3);
    this.rim = chainEdges(edges).flatMap(c => (sea ? [resample(c.line, 1)] : onLand(resample(c.line, 1), isSea, 3)));
    this.outline();
  }

  /** The line around the reach, wider from afar like the dashes. */
  private outline(): void {
    this.edge?.dispose(); this.edge = null;
    if (!this.rim.length) return;
    const e: Ribbon = { positions: [], colors: [], indices: [] }, half = Math.max(0.3, this.half * 0.55);
    for (const l of this.rim) addRibbon(e, l, EDGE, () => half, this.ctx.groundY, 0.25 + half * 0.2);
    this.edge = this.mesh('mapReachEdge', e, this.mats.line, GROUP.ground, 4);
  }

  /** Show the way from `from` km on, bright up to `now` km, where this turn ends. Null hides it. */
  setWay(route: Route | null, from = 0, now = 0): void {
    this.route = route; this.from = from; this.now = now;
    this.build();
  }

  /** Dashes keep their size on the screen: `dist` is the camera's distance. */
  setZoom(dist: number): void {
    const half = Math.min(4.5, Math.max(0.3, dist * 0.0026)) * (this.ctx.small ? 1.35 : 1);
    if (half > this.half * 1.25 || half < this.half * 0.8) { this.half = half; if (this.route) this.build(); this.outline(); }
  }

  private build(): void {
    for (const m of this.way) m.dispose();
    this.way.length = 0;
    const r = this.route, end = r ? r.cum[r.cum.length - 1]! : 0;
    if (!r || end - this.from < 0.5) return;
    const out: Ribbon = { positions: [], colors: [], indices: [] };
    this.every = this.half * 7;
    this.dashes = Math.max(1, Math.floor((end - this.from) / this.every));
    this.every = (end - this.from) / this.dashes;
    for (let k = 0; k < this.dashes; k++) {
      const s = this.from + (k + 0.25) * this.every, l = this.every * 0.6;
      const line = Array.from({ length: DASH_PTS }, (_, i) => pointAt(r, s + (l * i) / (DASH_PTS - 1)));
      addRibbon(out, line, s < this.now ? NOW : LATER, () => this.half * (s < this.now ? 1 : 0.8), this.ctx.groundY, 0.25 + this.half * 0.3);
    }
    this.way.push(this.mesh('mapWay', out, this.mats.line, GROUP.ground, 40), this.mesh('mapWayGhost', out, this.mats.ghost, GROUP.lines, 40));
  }

  /** The army is `s` km along: drop the dashes it has passed. */
  walked(s: number): void {
    const n = Math.min(this.dashes, Math.max(0, Math.ceil((s - this.from) / this.every - 0.25)));
    for (const m of this.way) {
      const sub = m.subMeshes[0] as SubMesh | undefined;
      if (!sub) continue;
      // A part of a mesh needs its own bounds, or Babylon cannot sort it.
      sub.setBoundingInfo(m.getBoundingInfo());
      sub.indexStart = n * DASH_INDICES; sub.indexCount = (this.dashes - n) * DASH_INDICES;
      m.setEnabled(n < this.dashes);
    }
  }
}
