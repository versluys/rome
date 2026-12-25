// Hex layer: the selected grid's outlines, with sea hexes (no share in the five states)
// outlined in a paler blue, plus the hover and selection highlights.
import { CreateLineSystem, CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { LinesMesh } from '@babylonjs/core/Meshes/linesMesh';
import type { HexGridFile, HexRecord } from '../../../shared/hexmap';
import type { Rect } from '../camera';
import { hexAt, hexCenter, hexCorners } from '../hexmath';
import { GROUP, regionShare, skipBuildings, type MapContext, type MapLayer } from './layer';

const LAND_LINE = Color3.FromHexString('#3b3122');
const SEA_LINE = Color3.FromHexString('#9db6c8');
/** How strong the lines on the water are, and on the dark swell of a winter sea (#319), where white crests run under them. */
const SEA_ALPHA = 0.22, WINTER_ALPHA = 0.4;

/** Pieces each hex edge is split into so it follows the relief. */
const EDGE_PIECES = 10;

/** A hex is drawn as sea when it holds no playable land: none of the five states and no region (Vancouver Island). */
export const isSeaHex = (h: HexRecord) => Object.keys(h.states).length === 0 && regionShare(h) === 0;

export class HexLayer implements MapLayer {
  private readonly meshes: Mesh[] = [];
  private readonly byId = new Map<string, HexRecord>();
  private readonly radiusKm: number;
  private hover: LinesMesh | null = null;
  private selected: LinesMesh | null = null;
  private landLines: LinesMesh | null = null; private seaLines: LinesMesh | null = null;
  /** The parts of the land's outlines that run over the sea. They are brown like the rest, and pale over the dark water of winter. */
  private shoreLines: LinesMesh | null = null;
  private winter = false; private zoomOut = 1;
  /** World extent of the hex centres, for the camera's pan limits. */
  readonly bounds: Rect;
  readonly spacingKm: number;

  constructor(private readonly ctx: MapContext, readonly grid: HexGridFile) {
    const R = grid.meta.radiusM;
    this.radiusKm = R / 1000;
    this.spacingKm = (R * Math.sqrt(3)) / 1000;
    const b: Rect = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
    for (const h of grid.hexes) {
      this.byId.set(h.id, h);
      const [x, z] = this.centre(h);
      b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minZ = Math.min(b.minZ, z); b.maxZ = Math.max(b.maxZ, z);
    }
    this.bounds = b;

    // Shared edges are drawn once (land wins), so semi-transparent lines do not double up.
    const seen = new Set<string>();
    const land: Vector3[][] = [], sea: Vector3[][] = [], shore: Vector3[][] = [];
    const sorted = [...grid.hexes].sort((a, c) => Number(isSeaHex(a)) - Number(isSeaHex(c)));
    for (const h of sorted) {
      const [cx, cz] = this.centre(h);
      const cs = hexCorners(cx, cz, this.radiusKm);
      for (let i = 0; i < 6; i++) {
        const p = cs[i]!, q = cs[(i + 1) % 6]!;
        const key = `${Math.round((p[0] + q[0]) * 50)},${Math.round((p[1] + q[1]) * 50)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const line = this.draped(p, q, 0.1);
        if (isSeaHex(h)) { sea.push(line); continue; }
        for (let a = 0, b = 1; b < line.length; b++) {
          const wet = (k: number): boolean => ctx.isSea((line[k - 1]!.x + line[k]!.x) / 2, (line[k - 1]!.z + line[k]!.z) / 2);
          if (b === line.length - 1 || wet(b) !== wet(b + 1)) { (wet(b) ? shore : land).push(line.slice(a, b + 1)); a = b; }
        }
      }
    }
    this.seaLines = this.lines('mapHexSea', sea, SEA_LINE, SEA_ALPHA);
    this.landLines = this.lines('mapHexLand', land, LAND_LINE, 0.55);
    this.shoreLines = this.lines('mapHexShore', shore, LAND_LINE, 0.55);
  }

  /** A straight edge from p to q, split into pieces that sit on the relief `lift` km up. */
  private draped(p: [number, number], q: [number, number], lift: number): Vector3[] {
    const out: Vector3[] = [];
    for (let i = 0; i <= EDGE_PIECES; i++) {
      const x = p[0] + ((q[0] - p[0]) * i) / EDGE_PIECES, z = p[1] + ((q[1] - p[1]) * i) / EDGE_PIECES;
      out.push(new Vector3(x, this.ctx.groundY(x, z) + lift, z));
    }
    return out;
  }

  /** World x, z of a hex centre. */
  centre(h: { q: number; r: number }): [number, number] {
    const [x, y] = hexCenter(h.q, h.r, this.grid.meta.radiusM);
    return [x / 1000, y / 1000];
  }

  /** The hex record at world x, z, if that hex is in the file. */
  hexAtWorld(x: number, z: number): HexRecord | undefined {
    const [q, r] = hexAt(x * 1000, z * 1000, this.grid.meta.radiusM);
    return this.byId.get(`${q},${r}`);
  }

  setHover(h: HexRecord | undefined): void {
    this.hover?.dispose();
    this.hover = h ? this.outline(h, '#f4ecd6', 0.9) : null;
  }

  setSelected(h: HexRecord | undefined): void {
    this.selected?.dispose();
    this.selected = h ? this.outline(h, '#ffcf5a', 1) : null;
  }

  private outline(h: HexRecord, color: string, alpha: number): LinesMesh {
    const [cx, cz] = this.centre(h);
    const cs = hexCorners(cx, cz, this.radiusKm * 0.96);
    const pts: Vector3[] = [];
    for (let i = 0; i < 6; i++) pts.push(...this.draped(cs[i]!, cs[(i + 1) % 6]!, 0.5).slice(i ? 1 : 0));
    const m = CreateLines('mapHexHi', { points: pts }, this.ctx.scene);
    m.color = Color3.FromHexString(color);
    m.alpha = alpha;
    m.isPickable = false;
    m.renderingGroupId = GROUP.highlight;
    skipBuildings(m.material);
    return m;
  }

  /**
   * Fade land outlines as the camera pulls back (`zoomOut` 0 = closest, 1 = whole map), so at the
   * whole-map view the relief reads through a dense 10 or 15-mile grid, and up close the hexes are crisp.
   */
  setZoomFade(zoomOut: number): void {
    const f = this.zoomOut = Math.min(1, Math.max(0, zoomOut)), land = 0.6 - 0.42 * f;
    if (this.landLines) this.landLines.alpha = land;
    if (this.shoreLines) this.shoreLines.alpha = this.winter ? WINTER_ALPHA : land;
  }
  private visible = true; private bare = false;
  /** No lines while the film of a battle runs. */
  setBare(on: boolean): void { if (on !== this.bare) { this.bare = on; this.setVisible(this.visible); } }
  /** The sea is dark and rough now, or calm again: its lines stay as easy to read. */
  setWinter(on: boolean): void {
    this.winter = on;
    if (this.seaLines) this.seaLines.alpha = on ? WINTER_ALPHA : SEA_ALPHA;
    if (this.shoreLines) this.shoreLines.color = on ? SEA_LINE : LAND_LINE;
    this.setZoomFade(this.zoomOut);
  }

  private lines(name: string, lines: Vector3[][], color: Color3, alpha: number): LinesMesh | null {
    if (!lines.length) return null;
    const m = CreateLineSystem(name, { lines }, this.ctx.scene);
    m.color = color;
    m.alpha = alpha;
    m.isPickable = false;
    m.renderingGroupId = GROUP.lines;
    skipBuildings(m.material);
    this.meshes.push(m);
    return m;
  }

  /** Look up a hex by id (used by the info panel). */
  get(id: string): HexRecord | undefined { return this.byId.get(id); }

  setVisible(on: boolean): void { this.visible = on; for (const m of this.meshes) m.setEnabled(on && !this.bare); }
  dispose(): void {
    this.setHover(undefined); this.setSelected(undefined);
    for (const m of this.meshes) { m.material?.dispose(); m.dispose(); }
    this.meshes.length = 0;
  }
}
