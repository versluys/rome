// Region borders (issue #189): smooth lines that follow the hexes only roughly (Eric, Dec 21), laid on
// the relief. Between factions the line is solid with each side in its holder's color, and a blade of
// light stands on it. These are the game's provinces, not modern state lines, which the map never draws.
import type { SideId } from '../../../shared/campaign';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { FactionCode, HexGridFile, RegionRecord, RegionsFile } from '../../../shared/hexmap';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { addRibbon, type Rgba, type Ribbon } from '../ribbon';
import { chainEdges, onLand, soften, type Edge, type Pt } from '../smooth';
import { GROUP, skipBuildings, type MapContext, type MapLayer } from './layer';

/** The settled names (Eric, Dec 21). The codes stay. */
export const FACTION_NAMES: Record<FactionCode, string> = { valley: 'Aquilar', southland: 'Almadena', cascadia: 'Morivik', basin: 'Tallas' };
/** Draft map colors, after the leading or trim color of each army (ROADMAP, colors option A). */
export const FACTION_COLORS: Record<FactionCode, string> = { valley: '#c4473c', southland: '#f2c53d', cascadia: '#4f9a5c', basin: '#35b3b0' };
/** The heirs of a divided Aquilar and its council, near to the colors of their banners (palettes.ts) and light enough for the map (#419). Cassor has Aquilar's red. */
const HEIR_COLORS: Readonly<Record<Exclude<SideId, FactionCode>, string>> = { tavian: '#3f6fe0', livara: '#d79bf5', cassor: '#c4473c', council: '#f3ecd8' };
const SIDE_COLORS: Readonly<Record<SideId, string>> = { ...FACTION_COLORS, ...HEIR_COLORS };
/** The map color of a side. */
export const mapColorOf = (side: SideId): string => SIDE_COLORS[side];
/** Whose a region is. Its record has the people who live there, for how things are built, and in a divided Aquilar also the heir (`by`). */
export const sideOf = (r: { readonly faction: FactionCode; readonly by?: SideId }): SideId => r.by ?? r.faction;

const REGION_HALF_KM = 0.4, FACTION_HALF_KM = 0.6, LIFT_KM = 0.3;
/** Pieces this long (km), under the ground's 500 m vertex spacing, so a border hugs steep ground. */
const STEP_KM = 0.4;
/** Rounds of smoothing: enough to lose the hex zigzag, few enough to stay within about half a hex of it. */
const SMOOTH = 14;
/**
 * The blade (Eric, Dec 21, trial): it stands straight up from the border and fades to nothing at one
 * fixed altitude, so its top is level whatever the ground does below. Half transparent at the ground.
 */
const BLADE_TOP_KM = 18, BLADE_ALPHA = 0.5;
/** Heights up the blade (0 ground, 1 top) and how strong the glow is there. */
const BLADE_ROWS = [[0, 1], [0.1, 0.84], [0.25, 0.58], [0.45, 0.32], [0.7, 0.11], [1, 0]] as const;

/** One sheet per border, in one color for the whole of it, so it never flickers between two. */
function bladeMesh(ctx: MapContext, sheets: { line: Pt[]; color: string }[], topKm: number): Mesh {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], m = BLADE_ROWS.length;
  // Short pieces, drawn north to south: the camera always faces north, so nearer glow lands on farther glow.
  const pieces = sheets.flatMap(s => { const out: { pts: Pt[]; c: Color3 }[] = [], c = Color3.FromHexString(s.color); for (let i = 0; i < s.line.length - 1; i += 12) out.push({ pts: s.line.slice(i, i + 13), c }); return out; });
  pieces.sort((p, q) => q.pts[0]![1] - p.pts[0]![1]);
  for (const { pts, c } of pieces) {
    const base = positions.length / 3;
    for (const [x, z] of pts) {
      const g = Math.min(ctx.groundY(x, z), topKm);
      for (const [h, k] of BLADE_ROWS) {
        positions.push(x, g + (topKm - g) * h - (h === 0 ? 0.3 : 0), z);
        colors.push(c.r, c.g, c.b, BLADE_ALPHA * k);
      }
    }
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < m - 1; k++) {
      const a = base + i * m + k, b = a + 1, d = a + m, e = d + 1;
      indices.push(a, b, d, b, e, d);
    }
  }
  const mesh = flatMesh(ctx, 'mapFactionBlade', { positions, colors, indices }, 0);
  mesh.alphaIndex = 5; // after the roads and region lines
  return mesh;
}

/** An unlit, see-through mesh drawn with the ground, so hills hide what is behind them. */
function flatMesh(ctx: MapContext, name: string, r: Ribbon, zOffset: number): Mesh {
  const mesh = new Mesh(name, ctx.scene);
  const vd = new VertexData();
  vd.positions = r.positions; vd.colors = r.colors; vd.indices = r.indices;
  vd.applyToMesh(mesh);
  mesh.hasVertexAlpha = true;
  const mat = new StandardMaterial(`${name}Mat`, ctx.scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.backFaceCulling = false;
  mat.zOffset = zOffset;
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.renderingGroupId = GROUP.ground;
  mesh.freezeWorldMatrix();
  return mesh;
}

const rgba = (hex: string, a: number): Rgba => { const c = Color3.FromHexString(hex); return [c.r, c.g, c.b, a]; };

export class RegionLayer implements MapLayer {
  private readonly mesh: Mesh;
  private readonly blade: Mesh | null;
  private readonly byHex = new Map<string, RegionRecord>();

  /** `bladeTop`: altitude (drawn km) where the faction blade fades out, or null for the lines alone. */
  constructor(ctx: MapContext, grid: HexGridFile, file: RegionsFile, bladeTop: number | null = BLADE_TOP_KM) {
    const byId = new Map(file.regions.map(r => [r.id, r]));
    for (const r of file.regions) for (const h of r.hexes) this.byHex.set(h, r);
    const R = grid.meta.radiusM, edges: Edge[] = [];
    for (const [id, reg] of this.byHex) {
      const [q, r] = id.split(',').map(Number) as [number, number];
      const [cx, cy] = hexCenter(q, r, R), cs = hexCorners(cx, cy, R);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6, d = R * Math.sqrt(3);
        const [nq, nr] = hexAt(cx + d * Math.cos(a), cy + d * Math.sin(a), R);
        const other = this.byHex.get(`${nq},${nr}`);
        if (!other || other.id <= reg.id) continue; // each shared edge once; no line on the coast
        const p = cs[i]!, s = cs[(i + 1) % 6]!;
        // Corners run counter-clockwise, so this hex is on the left.
        edges.push({ a: [p[0] / 1000, p[1] / 1000], b: [s[0] / 1000, s[1] / 1000], left: reg.id, right: other.id });
      }
    }
    const chains = chainEdges(edges).flatMap(c => onLand(soften(c.line, SMOOTH, STEP_KM), ctx.isSea, 3).map(line => ({ line, left: sideOf(byId.get(c.left)!), right: sideOf(byId.get(c.right)!) })));

    const out: Ribbon = { positions: [], colors: [], indices: [] };
    const thin = rgba('#2a1c10', 0.75), clear = rgba('#2a1c10', 0), dark = rgba('#120b06', 0.9);
    const south = new Map<string, number>(); // faction pair -> how far its first holder lies to the south, summed along the border
    const pair = (a: SideId, b: SideId) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    for (const c of chains) {
      if (c.left === c.right) {
        addRibbon(out, c.line, [{ at: 1.5, color: clear }, { at: 0.7, color: thin }, { at: 0, color: thin }, { at: -0.7, color: thin }, { at: -1.5, color: clear }], () => REGION_HALF_KM, ctx.groundY, LIFT_KM);
        continue;
      }
      const l = rgba(mapColorOf(c.left), 1), r = rgba(mapColorOf(c.right), 1);
      addRibbon(out, c.line, [{ at: 1.35, color: dark }, { at: 1, color: l }, { at: 0.5, color: l }, { at: 0.08, color: l }, { at: -0.08, color: r }, { at: -0.5, color: r }, { at: -1, color: r }, { at: -1.35, color: dark }], () => FACTION_HALF_KM, ctx.groundY, LIFT_KM);
      // Travelling west (dx < 0), the left side is the south side.
      const dx = c.line[c.line.length - 1]![0] - c.line[0]![0], k = pair(c.left, c.right);
      south.set(k, (south.get(k) ?? 0) + (c.left < c.right ? -dx : dx));
    }
    this.mesh = flatMesh(ctx, 'mapRegions', out, -6);
    this.mesh.alphaIndex = 1;
    skipBuildings(this.mesh.material);
    // The camera looks north, so a border's blade takes the color of the holder on its southern side.
    const sheets = chains.filter(c => c.left !== c.right).map(c => {
      const [a, b] = c.left < c.right ? [c.left, c.right] : [c.right, c.left];
      return { line: c.line, color: mapColorOf((south.get(pair(a, b)) ?? 0) > 0 ? a : b) };
    });
    this.blade = bladeTop === null ? null : bladeMesh(ctx, sheets, bladeTop);
  }

  /** The region holding a hex. */
  at(hexId: string): RegionRecord | undefined { return this.byHex.get(hexId); }
  setVisible(on: boolean): void { this.mesh.setEnabled(on); this.blade?.setEnabled(on); }
  dispose(): void { for (const m of [this.mesh, this.blade]) { m?.material?.dispose(); m?.dispose(); } }
}
