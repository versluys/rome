// Region borders (issue #189): a thin line along the hex edges where two regions meet, in the
// holder's color, laid on the relief. Borders between factions are heavier. These are the game's
// provinces, not modern state lines, which the map never draws.
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { FactionCode, HexGridFile, RegionRecord, RegionsFile } from '../../../shared/hexmap';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { addRibbon, resample, type Rgba, type Ribbon } from '../ribbon';
import { GROUP, type MapContext, type MapLayer } from './layer';

/** Draft map colors, after the leading or trim color of each army (ROADMAP, colors option A). */
export const FACTION_COLORS: Record<FactionCode, string> = { valley: '#c4473c', southland: '#f2c53d', cascadia: '#4f9a5c', basin: '#35b3b0' };
export const FACTION_NAMES: Record<FactionCode, string> = { valley: 'Valley', southland: 'Southland', cascadia: 'Cascadia', basin: 'Basin and Plateau' };

const REGION_HALF_KM = 0.45, FACTION_HALF_KM = 0.95, LIFT_KM = 0.35;
/** Pieces this long (km), under the heightmap's 500 m pixel, so a border hugs steep ground. */
const STEP_KM = 0.4;

/**
 * Faction border as a blade of light (Eric, Dec 21, trial): it stands straight up from the ground and
 * fades to nothing at one fixed altitude, so its top is level whatever the ground does below it.
 */
const BLADE_TOP_KM = 27;
/**
 * Opacity at the ground. Each edge has two sheets in the same place, the far holder's color behind the
 * near holder's; together they let half the light through (1 - 0.62 x 0.8 = 0.5).
 */
const BLADE_NEAR = 0.38, BLADE_FAR = 0.2;
/** Heights up the blade (0 ground, 1 top) and how strong the glow is there. */
const BLADE_ROWS = [[0, 1], [0.1, 0.86], [0.25, 0.62], [0.45, 0.36], [0.7, 0.13], [1, 0]] as const;

/** Vertical strips, one per side of each border edge, in that side's color. */
function bladeMesh(ctx: MapContext, edges: { line: [number, number][]; left: FactionCode; right: FactionCode }[], topKm: number): Mesh {
  const strips = edges.flatMap(e => ([[1, e.left], [-1, e.right]] as const).map(([side, f]) => {
    const [a, b] = [e.line[0]!, e.line[e.line.length - 1]!], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const near = ((b[0] - a[0]) / len) * side < 0; // this side's holder is to the south, toward the camera
    return { pts: e.line, color: Color3.FromHexString(FACTION_COLORS[f]), alpha: near ? BLADE_NEAR : BLADE_FAR, z: (a[1] + b[1]) / 2 - (near ? 0.01 : 0) };
  }));
  // The camera always faces north, so drawing north to south puts nearer glow over farther glow.
  strips.sort((p, q) => q.z - p.z);
  const positions: number[] = [], colors: number[] = [], indices: number[] = [], m = BLADE_ROWS.length;
  for (const s of strips) {
    const base = positions.length / 3;
    for (const [x, z] of s.pts) {
      const g = Math.min(ctx.groundY(x, z), topKm);
      for (const [h, k] of BLADE_ROWS) {
        positions.push(x, g + (topKm - g) * h - (h === 0 ? 0.3 : 0), z);
        const hot = h === 0 ? 0.15 : 0; // a touch lighter where it meets the ground
        colors.push(s.color.r + (1 - s.color.r) * hot, s.color.g + (1 - s.color.g) * hot, s.color.b + (1 - s.color.b) * hot, s.alpha * k);
      }
    }
    for (let i = 0; i < s.pts.length - 1; i++) for (let k = 0; k < m - 1; k++) {
      const a = base + i * m + k, b = a + 1, c = a + m, d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const mesh = new Mesh('mapFactionBlade', ctx.scene);
  const vd = new VertexData();
  vd.positions = positions; vd.colors = colors; vd.indices = indices;
  vd.applyToMesh(mesh);
  mesh.hasVertexAlpha = true;
  const mat = new StandardMaterial('mapFactionBladeMat', ctx.scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.backFaceCulling = false;
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.renderingGroupId = GROUP.ground;
  mesh.alphaIndex = 5; // after the roads and region lines
  mesh.freezeWorldMatrix();
  return mesh;
}

const rgba = (hex: string, a: number): Rgba => { const c = Color3.FromHexString(hex); return [c.r, c.g, c.b, a]; };

export class RegionLayer implements MapLayer {
  private readonly mesh: Mesh;
  private readonly blade: Mesh | null;
  private readonly byHex = new Map<string, RegionRecord>();

  /** `bladeTop`: altitude (drawn km) where the faction blade fades out, or null for flat two-color lines. */
  constructor(ctx: MapContext, grid: HexGridFile, file: RegionsFile, bladeTop: number | null = BLADE_TOP_KM) {
    const edges: { line: [number, number][]; left: FactionCode; right: FactionCode }[] = [];
    for (const r of file.regions) for (const h of r.hexes) this.byHex.set(h, r);
    const R = grid.meta.radiusM, out: Ribbon = { positions: [], colors: [], indices: [] };
    for (const [id, reg] of this.byHex) {
      const [q, r] = id.split(',').map(Number) as [number, number];
      const [cx, cy] = hexCenter(q, r, R), cs = hexCorners(cx, cy, R);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i + Math.PI / 6, d = R * Math.sqrt(3);
        const [nq, nr] = hexAt(cx + d * Math.cos(a), cy + d * Math.sin(a), R);
        const other = this.byHex.get(`${nq},${nr}`);
        if (!other || other.id <= reg.id) continue; // each shared edge once; no line on the coast
        const p = cs[i]!, s = cs[(i + 1) % 6]!;
        const line = resample([[p[0] / 1000, p[1] / 1000], [s[0] / 1000, s[1] / 1000]], STEP_KM);
        const split = other.faction !== reg.faction, half = split ? FACTION_HALF_KM : REGION_HALF_KM;
        if (split && bladeTop !== null) { edges.push({ line, left: reg.faction, right: other.faction }); continue; }
        // Left of the edge direction is this hex's side (corners run counter-clockwise).
        const mine = rgba(split ? FACTION_COLORS[reg.faction] : '#2a1c10', split ? 0.95 : 0.7), theirs = rgba(split ? FACTION_COLORS[other.faction] : '#2a1c10', split ? 0.95 : 0.7), mid = rgba('#1c120a', 0.95);
        addRibbon(out, line, split
          ? [{ at: 1, color: mine }, { at: 0.6, color: mine }, { at: 0.2, color: mine }, { at: 0.12, color: mid }, { at: -0.12, color: mid }, { at: -0.2, color: theirs }, { at: -0.6, color: theirs }, { at: -1, color: theirs }]
          : [{ at: 1, color: mine }, { at: 0, color: mine }, { at: -1, color: theirs }], () => half, ctx.groundY, LIFT_KM);
      }
    }
    const mesh = new Mesh('mapRegions', ctx.scene);
    const vd = new VertexData();
    vd.positions = out.positions; vd.colors = out.colors; vd.indices = out.indices;
    vd.applyToMesh(mesh);
    mesh.hasVertexAlpha = true;
    const mat = new StandardMaterial('mapRegionMat', ctx.scene);
    mat.disableLighting = true;
    mat.emissiveColor = Color3.White();
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    mat.zOffset = -6;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.renderingGroupId = GROUP.ground;
    mesh.alphaIndex = 1;
    mesh.freezeWorldMatrix();
    this.mesh = mesh;
    this.blade = bladeTop === null ? null : bladeMesh(ctx, edges, bladeTop);
  }

  /** The region holding a hex. */
  at(hexId: string): RegionRecord | undefined { return this.byHex.get(hexId); }
  setVisible(on: boolean): void { this.mesh.setEnabled(on); this.blade?.setEnabled(on); }
  dispose(): void { for (const m of [this.mesh, this.blade]) { m?.material?.dispose(); m?.dispose(); } }
}
