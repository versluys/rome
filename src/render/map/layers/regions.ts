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

const rgba = (hex: string, a: number): Rgba => { const c = Color3.FromHexString(hex); return [c.r, c.g, c.b, a]; };

export class RegionLayer implements MapLayer {
  private readonly mesh: Mesh;
  private readonly byHex = new Map<string, RegionRecord>();

  constructor(ctx: MapContext, grid: HexGridFile, file: RegionsFile) {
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
  }

  /** The region holding a hex. */
  at(hexId: string): RegionRecord | undefined { return this.byHex.get(hexId); }
  setVisible(on: boolean): void { this.mesh.setEnabled(on); }
  dispose(): void { this.mesh.material?.dispose(); this.mesh.dispose(); }
}
